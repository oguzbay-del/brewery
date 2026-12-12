"""Fixtures for the pure task router (#1035). Run with unittest."""

from copy import deepcopy
import importlib.util
from pathlib import Path
import unittest

SPEC = importlib.util.spec_from_file_location(
    "task_router", Path(__file__).parents[1] / "task_router.py")
router = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(router)

H = "a" * 12


def task(n, owner="deepseek", cls="A", paths=None, reason="ready", **over):
    pr = None if reason == "ready" else 1000 + n
    t = {"schema_version": 1, "task_id": f"issue-{n}", "issue_number": n,
         "pr_number": pr, "class": cls, "owner": owner,
         "labels": sorted([f"assigned-{owner}", "status:ready"]),
         "paused": False, "approval": None,
         "path_set": paths or [f"belgeler/f{n}.md"],
         "dispatch_state": "candidate", "dispatch_reason": reason}
    t.update(over)
    return t


def approval(**over):
    a = {"valid": True, "approval_hash": H, "body_hash": H,
         "comment_id": 7, "deps": False}
    a.update(over)
    return a


def quota(slots=10, **over):
    q = {"paused": False, "owner_slots": {"deepseek": slots}}
    q.update(over)
    return q


def by_issue(decisions):
    return {d["issue_number"]: d for d in decisions}


def assigned(decisions):
    return [d["issue_number"] for d in decisions if d["dispatch_state"] == "candidate"]


class RouterTests(unittest.TestCase):
    def test_mixed_abc(self):
        tasks = [task(1, cls="A"), task(2, cls="B", paths=["web/src/a.ts"]),
                 task(3, cls="C", paths=["sunucu/crates/db/x.rs"]),
                 task(4, cls="C", paths=["sunucu/crates/engine/y.rs"],
                      approval=approval())]
        out = by_issue(router.route(tasks, quota()))
        self.assertEqual(out[1]["dispatch_state"], "candidate")
        self.assertEqual(out[2]["dispatch_state"], "candidate")
        self.assertEqual(out[3]["dispatch_reason"], "approval_missing")
        self.assertEqual(out[4]["dispatch_state"], "candidate")

    def test_c_approval_absent_expired_invalid(self):
        cases = {
            "approval_missing": [None, approval(comment_id=None),
                                 approval(approval_hash="zz")],
            "approval_stale": [approval(body_hash="b" * 12), approval(valid=False)],
        }
        for reason, approvals in cases.items():
            for ap in approvals:
                t = task(5, cls="C", paths=["altyapi/k8s/a.yaml"], approval=ap)
                d = router.route([t], quota())[0]
                self.assertEqual(d["dispatch_state"], "blocked")
                self.assertEqual(d["dispatch_reason"], reason)

    def test_c_approval_required_for_every_owner(self):
        t = task(5, owner="claude", cls="C", paths=["altyapi/k8s/a.yaml"])
        q = {"paused": False, "owner_slots": {"claude": 3}}
        self.assertEqual(assigned(router.route([t], q)), [])

    def test_dependency_needs_deps_approval(self):
        t = task(6, cls="C", paths=["web/package.json"], approval=approval())
        self.assertEqual(router.route([t], quota())[0]["dispatch_reason"],
                         "dependency_unapproved")
        t["approval"] = approval(deps=True)
        self.assertEqual(assigned(router.route([t], quota())), [6])
        t = task(7, paths=["web/package.json"])
        self.assertEqual(router.route([t], quota())[0]["dispatch_reason"],
                         "dependency_unapproved")

    def test_hard_path_never_to_deepseek(self):
        t = task(8, cls="C", paths=[".github/workflows/x.yml"], approval=approval())
        self.assertEqual(router.route([t], quota())[0]["dispatch_reason"], "hard_path")

    def test_kaptan_peer_routes_with_own_slots_and_same_hard_path_denial(self):
        q = {"paused": False, "owner_slots": {"deepseek": 0, "kaptan": 1}}
        t = task(81, owner="kaptan")
        self.assertEqual(assigned(router.route([t], q)), [81])
        out = router.route([task(82, owner="kaptan"), task(83, owner="kaptan")], q)
        self.assertEqual(assigned(out), [82])
        self.assertEqual(by_issue(out)[83]["dispatch_reason"], "capacity")
        hard = task(84, owner="kaptan", paths=[".github/workflows/x.yml"],
                    cls="C", approval=approval())
        self.assertEqual(router.route([hard], q)[0]["dispatch_reason"], "hard_path")

    def test_kaptan_owner_conflict_pause_and_overlap(self):
        t = task(85, owner="kaptan")
        t["owner"] = "deepseek"
        self.assertEqual(router.route([t], {"paused": False,
                         "owner_slots": {"deepseek": 1, "kaptan": 1}})[0]["dispatch_reason"],
                         "owner_mismatch")
        t = task(86, owner="kaptan")
        t["labels"] = sorted(t["labels"] + ["assigned-deepseek"])
        self.assertEqual(router.route([t], {"paused": False,
                         "owner_slots": {"kaptan": 1}})[0]["dispatch_reason"],
                         "multiple_owners")
        t = task(87, owner="kaptan")
        t["labels"] = sorted(t["labels"] + ["loop:pause"])
        self.assertEqual(router.route([t], {"paused": False,
                         "owner_slots": {"kaptan": 1}})[0]["dispatch_reason"], "paused")
        out = router.route([task(88, owner="kaptan", paths=["docs/shared/"]),
                            task(89, owner="kaptan", paths=["docs/shared/a.md"])],
                           {"paused": False, "owner_slots": {"kaptan": 2}})
        self.assertEqual(assigned(out), [88])
        self.assertEqual(by_issue(out)[89]["dispatch_reason"], "path_conflict")

    def test_duplicate_owners(self):
        t = task(9)
        t["labels"] = sorted(t["labels"] + ["assigned-chatgpt"])
        d = router.route([t], quota())[0]
        self.assertEqual((d["dispatch_state"], d["dispatch_reason"]),
                         ("blocked", "multiple_owners"))
        t = task(10, owner="chatgpt")
        t["owner"] = "deepseek"
        self.assertEqual(router.route([t], quota())[0]["dispatch_reason"],
                         "owner_mismatch")

    def test_duplicate_records_keep_first(self):
        out = router.route([task(11), task(11)], quota())
        self.assertEqual([d["dispatch_reason"] for d in out if d["issue_number"] == 11],
                         ["ready", "duplicate"])
        self.assertEqual(assigned(out), [11])

    def test_empty_queue_not_filled(self):
        self.assertEqual(router.route([], quota(33)), [])
        self.assertEqual(router.route_pages([[], []], quota(33)), [])

    def test_pagination(self):
        pages = [[task(1), task(2)], [task(3), task(2)], []]
        out = router.route_pages(pages, quota())
        self.assertEqual(sorted(assigned(out)), [1, 2, 3])
        self.assertEqual(len([d for d in out if d["dispatch_reason"] == "duplicate"]), 1)
        out = router.route_pages(pages, quota(), has_more=True)
        self.assertEqual(assigned(out), [])
        self.assertEqual(out[0]["dispatch_reason"], "read_error")
        self.assertEqual(assigned(router.route_pages([[task(1)], "x"], quota())), [])

    def test_missing_labels(self):
        t = task(12)
        t["labels"] = []
        self.assertEqual(router.route([t], quota())[0]["dispatch_reason"], "no_owner")
        t = task(13)
        t["labels"] = ["assigned-deepseek"]
        self.assertEqual(router.route([t], quota())[0]["dispatch_reason"], "read_error")
        t = task(14)
        del t["labels"]
        self.assertEqual(router.route([t], quota())[0]["dispatch_reason"], "read_error")
        t = task(15)
        t["labels"] = ["assigned-deepseek", "status:ready", "status:review"]
        self.assertEqual(router.route([t], quota())[0]["dispatch_reason"], "read_error")

    def test_split_70_30(self):
        back = [task(n, reason="ci_fix") for n in range(1, 11)]
        new = [task(n, reason="ready") for n in range(101, 111)]
        out = router.route(back + new, quota(10))
        lanes = [d["lane"] for d in out if d["dispatch_state"] == "candidate"]
        self.assertEqual((lanes.count("backlog"), lanes.count("new")), (7, 3))
        self.assertEqual([d["lane"] for d in out[:7]], ["backlog"] * 7)

    def test_redistribution_when_lane_short(self):
        back = [task(n, reason="review_ready") for n in range(1, 3)]
        new = [task(n) for n in range(101, 111)]
        lanes = [d["lane"] for d in router.route(back + new, quota(10))
                 if d["dispatch_state"] == "candidate"]
        self.assertEqual((lanes.count("backlog"), lanes.count("new")), (2, 8))
        back = [task(n, reason="merge_ready") for n in range(1, 11)]
        out = router.route(back + [task(101)], quota(10))
        lanes = [d["lane"] for d in out if d["dispatch_state"] == "candidate"]
        self.assertEqual((lanes.count("backlog"), lanes.count("new")), (9, 1))

    def test_max_new_caps_new_lane(self):
        out = router.route([task(n) for n in range(1, 6)], quota(10, max_new=2))
        self.assertEqual(len(assigned(out)), 2)
        self.assertEqual(by_issue(out)[5]["dispatch_reason"], "capacity")

    def test_exhausted_quota(self):
        tasks = [task(1), task(2, owner="chatgpt"), task(3, owner="chatgpt")]
        q = {"paused": False, "owner_slots": {"deepseek": 0, "chatgpt": 1}}
        out = by_issue(router.route(tasks, q))
        self.assertEqual(out[1]["dispatch_reason"], "capacity")
        self.assertEqual(out[2]["dispatch_state"], "candidate")
        self.assertEqual(out[3]["dispatch_reason"], "capacity")
        q["owner_slots"] = {}
        self.assertEqual(assigned(router.route(tasks, q)), [])

    def test_exhausted_owner_does_not_take_other_owner_slots(self):
        q = {"paused": False, "owner_slots": {"deepseek": 5}}
        self.assertEqual(assigned(router.route([task(2, owner="chatgpt")], q)), [])

    def test_pause(self):
        out = router.route([task(1), task(2)], quota(paused=True))
        self.assertEqual(assigned(out), [])
        self.assertTrue(all(d["dispatch_reason"] == "paused" for d in out))
        t = task(3, paused=True)
        self.assertEqual(router.route([t], quota())[0]["dispatch_reason"], "paused")
        t = task(4)
        t["labels"] = sorted(t["labels"] + ["loop:pause"])
        self.assertEqual(router.route([t], quota())[0]["dispatch_reason"], "paused")
        t = task(5)
        t["labels"] = sorted(t["labels"] + ["loop:needs-owner"])
        self.assertEqual(router.route([t], quota())[0]["dispatch_reason"], "needs_owner")

    def test_invalid_quota_blocks(self):
        for bad in (None, {}, {"paused": "no", "owner_slots": {}},
                    {"paused": False, "owner_slots": {"deepseek": -1}},
                    {"paused": False, "owner_slots": {"deepseek": True}}):
            out = router.route([task(1)], bad)
            self.assertEqual(assigned(out), [])
            self.assertEqual(out[0]["dispatch_reason"], "read_error")

    def test_overlapping_paths_serialize(self):
        tasks = [task(1, paths=["web/src/a.ts"]),
                 task(2, paths=["web/src/"]),
                 task(3, paths=["web/src/b.ts"]),
                 task(4, paths=["docs/x.md"])]
        out = router.route(tasks, quota())
        self.assertEqual(assigned(out), [1, 3, 4])
        self.assertEqual(by_issue(out)[2]["dispatch_reason"], "path_conflict")

    def test_active_task_locks_paths(self):
        running = task(1, paths=["web/src/a.ts"], dispatch_state="running")
        out = router.route([running, task(2, paths=["web/src/**"])], quota())
        self.assertEqual(assigned(out), [])
        self.assertEqual(by_issue(out)[1]["dispatch_reason"], "claim_active")
        self.assertEqual(by_issue(out)[2]["dispatch_reason"], "path_conflict")

    def test_conflict_frees_slot_for_next_task(self):
        tasks = [task(1, paths=["a/x"]), task(2, paths=["a/x"]), task(3, paths=["b/y"])]
        self.assertEqual(assigned(router.route(tasks, quota(2))), [1, 3])

    def test_terminal_states_ignored(self):
        t = task(1, dispatch_state="succeeded")
        self.assertEqual(router.route([t], quota()), [])

    def test_empty_path_set_and_bad_class(self):
        t = task(1)
        t["path_set"] = []
        self.assertEqual(router.route([t], quota())[0]["dispatch_reason"],
                         "empty_path_set")
        self.assertEqual(router.route([task(2, cls="D")], quota())[0]["dispatch_reason"],
                         "read_error")

    def test_deterministic_and_input_unchanged(self):
        tasks = [task(3), task(1), task(2, reason="ci_fix")]
        before = deepcopy(tasks)
        first = router.route(tasks, quota(2))
        self.assertEqual(first, router.route(list(reversed(tasks)), quota(2)))
        self.assertEqual(tasks, before)


if __name__ == "__main__":
    unittest.main()

