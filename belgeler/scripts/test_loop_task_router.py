"""Run with python3 -m unittest discover -s belgeler/scripts -p test_loop_task_router.py."""

import json
import unittest

from loop_task_router import PathPolicy, plan_tasks


NOW = "2026-12-04T20:00:00Z"
HEAD = "a" * 40
BASE = "b" * 40
POLICY = PathPolicy(
    protected=("sunucu/crates/db/**", "web/e2e/visual/**", "web/scripts/gen-tokens.mjs"),
    hard=(".github/**", "adr/**", "**/.env", "**/.env.*", "**/CLAUDE.md"),
    dependency_files=frozenset({"package.json", "Cargo.lock"}),
)


def approved(**changes):
    return {
        "approval_hash": "1234567890ab",
        "body_hash": "1234567890ab",
        "deps": False,
        "comment_id": 42,
        "valid": True,
        **changes,
    }


def issue(number, owner="deepseek", **changes):
    return {
        "issue_number": number,
        "state": "open",
        "labels": [f"assigned-{owner}", "status:ready"],
        "prs": [],
        "path_set": [f"belgeler/task-{number}.md"],
        "dependencies_met": True,
        "claim_active": False,
        "quiet_time": False,
        **changes,
    }


def pr(number, **changes):
    return {
        "pr_number": number + 100,
        "state": "open",
        "head_sha": HEAD,
        "base_sha": BASE,
        "labels": [],
        "path_set": [f"belgeler/pr-{number}.md"],
        "fix_round": 0,
        "ci_head_sha": HEAD,
        "ci": "success",
        "acceptance_complete": True,
        "review_state": "pending",
        "mergeable": True,
        **changes,
    }


def page(*issues, more=False):
    return {"issues": list(issues), "has_next_page": more}


def plan(*pages, slots=10, **changes):
    return plan_tasks(list(pages), **{
        "global_paused": False,
        "policy": POLICY,
        "capacity": {actor: {"available_slots": slots, "quota_remaining": slots}
                     for actor in ("deepseek", "chatgpt", "claude")},
        "active_paths": [],
        "seen_keys": [],
        "observed_at": NOW,
        **changes,
    })


def selected(plan_result):
    return [item["task_id"] for item in plan_result["selected"]]


def reasons(plan_result):
    return {record["issue_number"]: record["dispatch_reason"] for record in plan_result["tasks"]}


def backlog(number):
    return issue(number, prs=[pr(number, ci="code_failure")])


class RouterTests(unittest.TestCase):
    def test_mixed_classes_use_strictest_path_and_shared_schema(self):
        result = plan(page(
            issue(1, path_set=["belgeler/readme.md", "web/src/A.tsx"]),
            issue(2, "chatgpt", path_set=["belgeler/a.py", "belgeler/b.py", "belgeler/a.py"]),
            issue(3, path_set=["sunucu/crates/db/tests/test_db.rs"], approval=approved()),
            issue(4, "claude", path_set=["web/e2e/visual/a.spec.ts"], approval=approved()),
        ))
        self.assertEqual([r["class"] for r in result["tasks"]], ["B", "A", "C", "C"])
        self.assertEqual(selected(result), ["issue-1", "issue-2", "issue-3", "issue-4"])
        self.assertEqual(result["tasks"][1], {
            "schema_version": 1, "task_id": "issue-2", "issue_number": 2,
            "pr_number": None, "class": "A", "owner": "chatgpt", "head_sha": None,
            "base_sha": None, "labels": ["assigned-chatgpt", "status:ready"],
            "paused": False, "approval": None, "path_set": ["belgeler/a.py", "belgeler/b.py"],
            "path_source": "issue_targets", "fix_round": 0, "dispatch_state": "candidate",
            "dispatch_reason": "ready", "run_id": None,
            "idempotency_key": "issue-2:none:dispatch:0", "observed_at": NOW,
        })
        json.dumps(result)

    def test_class_c_approval_absent_expired_or_invalid(self):
        paths = ["sunucu/crates/db/model.rs"]
        result = plan(page(
            issue(1, path_set=paths),
            issue(2, path_set=paths, approval=approved(body_hash="deadbeef1234")),
            issue(3, path_set=paths, approval=approved(valid=False)),
        ))
        self.assertEqual(reasons(result), {
            1: "approval_missing", 2: "approval_stale", 3: "approval_stale",
        })
        self.assertEqual(selected(result), [])
        self.assertFalse(result["tasks"][1]["approval"]["valid"])

    def test_class_c_deepseek_without_approval_is_missing(self):
        result = plan(page(issue(1, path_set=["sunucu/crates/db/model.rs"])))
        self.assertEqual(reasons(result), {1: "approval_missing"})
        self.assertEqual(selected(result), [])

    def test_class_c_claude_without_approval_is_not_skipped(self):
        result = plan(page(issue(1, "claude", path_set=["sunucu/crates/db/model.rs"])))
        self.assertEqual(reasons(result), {1: "ready"})

    def test_class_c_chatgpt_without_approval_is_not_skipped(self):
        result = plan(page(issue(1, "chatgpt", path_set=["sunucu/crates/db/model.rs"])))
        self.assertEqual(reasons(result), {1: "ready"})

    def test_approval_cannot_open_hard_paths_or_unapproved_dependencies(self):
        result = plan(page(
            issue(1, path_set=[".github/workflows/test.yml"], approval=approved(deps=True)),
            issue(2, path_set=["web/package.json"], approval=approved()),
            issue(3, path_set=["web/package-lock-test/package.json"], approval=approved(deps=True)),
            issue(4, "claude", path_set=[".env"], approval=approved(deps=True)),
        ))
        self.assertEqual(reasons(result), {
            1: "hard_path", 2: "dependency_unapproved", 3: "ready", 4: "hard_path",
        })
        self.assertEqual(selected(result), ["issue-3"])

    def test_duplicate_absent_and_conflicting_owners(self):
        result = plan(page(
            issue(1, labels=["assigned-claude", "assigned-deepseek", "status:ready"]),
            issue(2, labels=["status:ready"]),
            issue(3, prs=[pr(3, labels=["assigned-claude"])]),
            issue(4, labels=["assigned-unknown", "status:ready"]),
        ))
        self.assertEqual(reasons(result), {
            1: "multiple_owners", 2: "no_owner", 3: "owner_mismatch", 4: "owner_mismatch",
        })
        self.assertIsNone(result["tasks"][0]["owner"])

    def test_missing_labels_and_multiple_prs_fail_closed(self):
        result = plan(page(
            issue(1, labels=None),
            issue(2, prs=[pr(2, labels=None)]),
            issue(3, prs=[pr(3), pr(4)]),
            issue(4, state="closed"),
        ))
        self.assertEqual(set(reasons(result).values()), {"read_error"})
        self.assertEqual(selected(result), [])

    def test_empty_queue_does_not_fill_capacity(self):
        self.assertEqual(plan(page()), {"tasks": [], "selected": []})

    def test_pagination_deduplicates_and_is_deterministic(self):
        first, second, third = issue(1), issue(2), issue(3)
        result = plan(page(third, first, more=True), page(first, second))
        self.assertEqual(selected(result), ["issue-1", "issue-2", "issue-3"])
        self.assertEqual(result, plan(page(second, first, more=True), page(third)))

    def test_truncated_pages_and_conflicting_snapshots(self):
        first, second = issue(1), issue(2)
        self.assertEqual(reasons(plan(page(first, more=True))), {1: "read_error"})
        third = issue(1, labels=["assigned-chatgpt", "status:ready"])
        expected = plan(page(first, more=True), page(third, second))
        self.assertEqual(expected, plan(page(third, more=True), page(first, second)))
        self.assertEqual(reasons(expected), {1: "read_error", 2: "ready"})

    def test_backlog_and_new_work_split_70_30(self):
        result = plan(page(*(backlog(n) for n in range(1, 11)),
                           *(issue(n) for n in range(11, 21))))
        self.assertEqual(selected(result), [f"issue-{n}" for n in (*range(1, 8), 11, 12, 13)])
        self.assertEqual(reasons(result)[8], "capacity")

    def test_backlog_and_new_work_can_borrow_unused_slots(self):
        more_new = plan(page(backlog(1), *(issue(n) for n in range(2, 15))))
        more_backlog = plan(page(*(backlog(n) for n in range(1, 14)), issue(14)))
        self.assertEqual(len(selected(more_new)), 10)
        self.assertEqual(len(selected(more_backlog)), 10)
        self.assertIn("issue-14", selected(more_backlog))
        self.assertEqual(selected(plan(page(issue(1)))), ["issue-1"])

    def test_exhausted_or_unknown_quota_and_dispatch_limit(self):
        result = plan(page(issue(1), issue(2, "chatgpt"), issue(3, "claude")),
                      capacity={
                          "deepseek": {"available_slots": 9, "quota_remaining": 0},
                          "chatgpt": {"available_slots": 9, "quota_remaining": None},
                          "claude": {"available_slots": 2, "quota_remaining": 1},
                      })
        self.assertEqual(reasons(result), {1: "capacity", 2: "capacity", 3: "ready"})
        self.assertEqual(len(selected(plan(page(*(issue(n) for n in range(1, 50))), slots=50))), 33)

    def test_new_work_cap_does_not_discard_eligible_backlog(self):
        result = plan(page(*(issue(n) for n in range(1, 41)),
                           *(backlog(n) for n in range(41, 51))), slots=50)
        self.assertEqual(len(selected(result)), 43)
        self.assertEqual(sum(reasons(result)[n] == "ci_fix" for n in range(41, 51)), 10)

    def test_global_item_and_unverified_pause(self):
        first = issue(1)
        second = issue(2, prs=[pr(2, labels=["loop:needs-owner"])])
        self.assertEqual(reasons(plan(page(first), global_paused=True)), {1: "paused"})
        self.assertEqual(reasons(plan(page(first), global_paused=None)), {1: "read_error"})
        self.assertEqual(reasons(plan(page(first, second))), {1: "ready", 2: "needs_owner"})

    def test_locks_cover_exact_paths_directories_and_migration_numbers(self):
        result = plan(page(
            issue(1, path_set=["belgeler/task"]),
            issue(2, "chatgpt", path_set=["belgeler/task/details.md"]),
            issue(3, path_set=["belgeler/task"]),
            issue(4, path_set=["belgeler/task-other.md"]),
            issue(5, path_set=["sunucu/migrations/0260_task.sql"], approval=approved()),
            issue(6, path_set=["belgeler/active.md"]),
        ), active_paths=["sunucu/migrations/0260_other.sql", "belgeler/active.md"])
        self.assertEqual(selected(result), ["issue-1", "issue-4"])
        self.assertEqual(reasons(result), {
            1: "ready", 2: "path_conflict", 3: "path_conflict", 4: "ready",
            5: "migration_conflict", 6: "path_conflict",
        })

    def test_ci_fix_priority_idempotency_and_round_cap(self):
        result = plan(page(
            issue(1),
            issue(2, prs=[pr(2, ci="code_failure", fix_round=1)]),
            issue(3, prs=[pr(3, ci="code_failure", fix_round=2)]),
            issue(4, prs=[pr(4, ci="code_failure", ci_head_sha=BASE)]),
            backlog(5),
        ), seen_keys=["issue-5:aaaaaaa:ci-fix:0"])
        self.assertEqual(selected(result), ["issue-2", "issue-1"])
        self.assertEqual(reasons(result), {
            1: "ready", 2: "ci_fix", 3: "fix_round_cap", 4: "stale_head", 5: "duplicate",
        })
        record = result["tasks"][1]
        self.assertEqual(record["idempotency_key"], "issue-2:aaaaaaa:ci-fix:1")
        self.assertEqual(record["path_set"], ["belgeler/pr-2.md"])
        self.assertEqual(record["path_source"], "pr_diff")
        self.assertIsNone(record["run_id"])

    def test_dependencies_claims_and_unsafe_paths(self):
        result = plan(page(
            issue(1, dependencies_met=False),
            issue(2, claim_active=True),
            issue(3, quiet_time=True),
            issue(4, path_set=[]),
            issue(5, path_set=["web/src/../../.github/workflows/ci.yml"]),
            issue(6),
            issue(7, dependency_unlocked=True),
        ))
        self.assertEqual(reasons(result), {
            1: "dependency_open", 2: "claim_active", 3: "quiet_time",
            4: "empty_path_set", 5: "read_error", 6: "ready", 7: "ready",
        })
        self.assertEqual(selected(result), ["issue-7", "issue-6"])

    def test_review_uses_independent_actor_and_merge_is_advisory(self):
        result = plan(page(
            issue(1, "codex", prs=[pr(1)]),
            issue(2, "deepseek", prs=[pr(2, review_state="approved", reviewer="chatgpt",
                                       review_head_sha=HEAD)]),
            issue(3, "chatgpt", prs=[pr(3, review_state="approved", reviewer="codex",
                                      review_head_sha=HEAD)]),
            issue(4, "claude", approval=approved(), prs=[pr(
                4, path_set=["sunucu/crates/db/model.rs"], review_state="approved",
                reviewer="codex", review_head_sha=HEAD,
            )]),
        ))
        self.assertEqual(result["selected"], [
            {"task_id": "issue-1", "actor": "claude"},
            {"task_id": "issue-2", "actor": "chatgpt"},
            {"task_id": "issue-4", "actor": "claude"},
        ])
        self.assertEqual(reasons(result), {
            1: "review_ready", 2: "merge_ready", 3: "owner_mismatch", 4: "merge_ready",
        })
        self.assertEqual(result["tasks"][3]["dispatch_state"], "candidate")

    def test_approved_pr_with_unverified_mergeability_is_not_selected(self):
        result = plan(page(issue(1, prs=[pr(1, review_state="approved", reviewer="chatgpt",
                                           review_head_sha=HEAD, mergeable=None)])))
        self.assertEqual(reasons(result), {1: "read_error"})
        self.assertEqual(selected(result), [])

    def test_unverified_global_snapshot_never_selects_work(self):
        for changes in ({"active_paths": None}, {"seen_keys": None},
                        {"observed_at": "2026-12-04T20:00:00"}, {"policy": None}):
            with self.subTest(changes=changes):
                self.assertEqual(reasons(plan(page(issue(1)), **changes)), {1: "read_error"})

    def test_chatgpt_and_codex_share_capacity(self):
        result = plan(page(issue(1, "codex"), issue(2, "chatgpt")), slots=1)
        self.assertEqual(selected(result), ["issue-1"])
        self.assertEqual(reasons(result)[2], "capacity")


if __name__ == "__main__":
    unittest.main()
