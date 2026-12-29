import importlib.util
import hashlib
import json
import os
from pathlib import Path
from datetime import datetime, timedelta, timezone
import tempfile
import unittest
from unittest.mock import patch


class LiveClaimTests(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).resolve().parents[1] / "live_guard.py"
        spec = importlib.util.spec_from_file_location("test_live_guard_module", path)
        self.module = importlib.util.module_from_spec(spec)
        with patch.dict(os.environ, {"GH_REPO": "owner/repo", "TASK_NUMBER": "7",
                                     "TASK_BRANCH": "deepseek/issue-7", "TASK_ACTOR": "deepseek"}):
            spec.loader.exec_module(self.module)
        self.now = datetime.now(timezone.utc)

    def comment(self, comment_id, login, body, seconds=0):
        return {"id": comment_id, "user": {"login": login}, "body": body,
                "created_at": (self.now + timedelta(seconds=seconds)).isoformat()}

    def evaluate(self, comments, permissions):
        def fake_run(args, **kwargs):
            suffix = args[2].removeprefix("repos/owner/repo/")
            if suffix.startswith("issues/7/comments?"):
                payload = comments
            elif suffix.startswith("collaborators/"):
                payload = {"permission": permissions[suffix.split("/")[1]]}
            else:
                raise AssertionError(suffix)
            return type("Result", (), {"returncode": 0, "stdout": json.dumps(payload), "stderr": ""})()
        with patch.object(self.module.subprocess, "run", side_effect=fake_run):
            return self.module.has_claim(7)

    def test_forged_claim_by_no_write_user_ignored(self):
        comments = [self.comment(10, "intruder", "<!-- loop:v2 actor=chatgpt kind=claim ref=none round=1 -->")]
        self.assertFalse(self.evaluate(comments, {"intruder": "read"}))

    def test_unrelated_release_does_not_release_claim(self):
        claim = self.comment(10, "owner", "<!-- loop:v2 actor=chatgpt kind=claim ref=none round=1 -->")
        for login, actor, claim_id in [("intruder", "chatgpt", 10), ("owner", "claude", 10),
                                       ("owner", "chatgpt", 99), ("owner", "chatgpt", 100)]:
            release = self.comment(11, login, f"<!-- loop:v2 actor={actor} kind=release claim={claim_id} -->", 1)
            self.assertTrue(self.evaluate([claim, release], {"owner": "write"}))

    def test_same_login_actor_and_claim_release(self):
        claim = self.comment(10, "owner", "<!-- loop:v2 actor=chatgpt kind=claim ref=none round=1 -->")
        release = self.comment(11, "owner", "<!-- loop:v2 actor=chatgpt kind=release claim=10 -->", 1)
        self.assertFalse(self.evaluate([claim, release], {"owner": "write"}))

    def test_workflow_bot_lease_uses_run_not_collaborator_permission(self):
        comments = [self.comment(20, "github-actions[bot]", "<!-- coding-lease:v1 run=50 issue=7 -->")]
        for status, active in [("in_progress", True), ("completed", False)]:
            run = {"id": 50, "path": ".github/workflows/deepseek-agent.yml", "status": status}
            with patch.object(self.module, "pages", return_value=comments), patch.object(self.module, "api", return_value=run) as api:
                self.assertEqual(self.module.has_claim(7), active)
                api.assert_called_once_with("actions/runs/50")

    def test_unknown_bot_run_does_not_release_reservation(self):
        comments = [self.comment(20, "github-actions[bot]", "<!-- coding-lease:v1 run=50 issue=7 -->")]
        run = {"id": 50, "path": ".github/workflows/deepseek-agent.yml", "status": "unknown"}
        with patch.object(self.module, "pages", return_value=comments), patch.object(self.module, "api", return_value=run):
            with self.assertRaises(ValueError):
                self.module.has_claim(7)

    def test_paid_attempt_dedup_and_rounds_cannot_hop_providers(self):
        head, body = "a" * 40, "b" * 64
        marker = f"<!-- coding-attempt:v1 actor=kaptan head={head} body={body} -->"
        self.assertFalse(self.module.attempt_blocked([self.comment(1, "intruder", marker)], "kaptan", head, body))
        trusted = [self.comment(1, "github-actions[bot]", marker)]
        self.assertTrue(self.module.attempt_blocked(trusted, "kaptan", head, body))
        self.assertFalse(self.module.attempt_blocked(trusted, "kaptan", "c" * 40, body))
        trusted += [self.comment(i, "github-actions[bot]", marker.replace(head, str(i) * 40)) for i in (2, 3)]
        self.assertTrue(self.module.attempt_blocked(trusted, "deepseek", "d" * 40, body))

    def test_api_failure_codes_do_not_expose_github_output(self):
        for stderr, expected in [("HTTP 403 rate limit exceeded token=synthetic-private", "github_rate_limited"),
                                 ("HTTP 403 token=synthetic-private", "github_forbidden"),
                                 ("HTTP 404 token=synthetic-private", "github_not_found"),
                                 ("token=synthetic-private", "github_read_failed")]:
            result = type("Result", (), {"returncode": 1, "stdout": "secret", "stderr": stderr})()
            with patch.object(self.module.subprocess, "run", return_value=result):
                with self.assertRaisesRegex(ValueError, "^" + expected + "$") as error:
                    self.module.api("issues/7/comments")
            self.assertNotIn("synthetic-private", str(error.exception))

    def pr(self, number, branch, labels=()):
        return {"number": number, "head": {"ref": branch, "repo": {"full_name": "owner/repo"}},
                "labels": [{"name": label} for label in labels]}

    def source(self, path):
        number = int(path.split("/")[-1])
        return {"number": number, "state": "open", "labels": [{"name": "status:review"}], "body": "scope"}

    def test_review_only_overlap_does_not_block_but_active_claim_does(self):
        own = self.pr(10, "deepseek/issue-7")
        other = self.pr(11, "deepseek/issue-8", ["status:review"])
        files = [{"filename": "ios/Demleme/Screens/Shared.swift"}]
        candidate = {"number": 7, "state": "open", "is_pr": False,
                     "labels": ["assigned-deepseek", "status:ready"],
                     "targets": ["ios/Demleme/Screens/Shared.swift"], "claims": [],
                     "dependencies_done": True, "source_ready": True}
        with patch.object(self.module, "api", side_effect=self.source), patch.object(self.module, "has_claim", return_value=False), patch.object(self.module, "pages") as pages:
            reservations = self.module.pr_reservations([own, other], True)
            self.assertEqual(self.module.guard.select_tasks([candidate], reservations)["selected"], [candidate])
            pages.assert_not_called()
        with patch.object(self.module, "api", side_effect=self.source), patch.object(self.module, "has_claim", side_effect=lambda n: n == 11), patch.object(self.module, "pages", return_value=files), patch.object(self.module, "active_paths", return_value=["ios/Demleme/Screens/Shared.swift"]):
            reservations = self.module.pr_reservations([own, other], True)
            self.assertIn("ios/Demleme/Screens/Shared.swift", reservations)
            self.assertNotIn("ios/Demleme/Screens", reservations)
            result = self.module.guard.select_tasks([candidate], reservations)
            self.assertEqual(result["selected"], [])
            self.assertEqual(result["skips"][0]["reason"], "reserved path")
            # File lease: another file in the same folder is not blocked.
            sibling = dict(candidate, targets=["ios/Demleme/Screens/Other.swift"])
            self.assertEqual(self.module.guard.select_tasks([sibling], reservations)["selected"], [sibling])

    def test_active_status_reserves_and_unknown_scope_fails_closed(self):
        other = self.pr(11, "deepseek/issue-8", ["status:in-progress"])
        with patch.object(self.module, "api", side_effect=self.source), patch.object(self.module, "has_claim", return_value=False), patch.object(self.module, "pages", return_value=[]):
            with self.assertRaises(ValueError):
                self.module.pr_reservations([other], False)

    def test_duplicate_and_claimed_own_pr_are_rejected(self):
        own = self.pr(10, "deepseek/issue-7")
        with patch.object(self.module, "api", side_effect=self.source), patch.object(self.module, "has_claim", return_value=False):
            with self.assertRaises(ValueError):
                self.module.pr_reservations([own], False)
            with self.assertRaises(ValueError):
                self.module.pr_reservations([own, own], True)
        with patch.object(self.module, "api", side_effect=self.source), patch.object(self.module, "has_claim", return_value=True):
            with self.assertRaises(ValueError):
                self.module.pr_reservations([own], True)

    def test_source_claim_reserves_review_pr_scope(self):
        other = self.pr(11, "deepseek/issue-8", ["status:review"])
        with patch.object(self.module, "api", side_effect=self.source), patch.object(self.module, "has_claim", side_effect=lambda n: n == 8), patch.object(self.module, "pages", return_value=[{"filename": "ios/Demleme/Screens/Shared.swift"}]), patch.object(self.module, "active_paths", return_value=["ios/Demleme/Screens/New.swift"]):
            paths = self.module.pr_reservations([other], False)
            self.assertEqual(sorted(paths), ["ios/Demleme/Screens/New.swift", "ios/Demleme/Screens/Shared.swift"])

    def test_pr_without_file_list_fails_closed(self):
        with patch.object(self.module, "declared_scope", return_value=None), patch.object(self.module, "pages", return_value=[]):
            with self.assertRaises(ValueError):
                self.module.pr_reservations([self.pr(11, "feature/unknown")], False)

    def test_pr_without_scope_reserves_changed_files(self):
        files = [{"filename": "sunucu/crates/worker/tests/export.rs"}, {"filename": "web/src/a/b.ts"}]
        with patch.object(self.module, "declared_scope", return_value=None), patch.object(self.module, "pages", return_value=files):
            paths = self.module.pr_reservations([self.pr(11, "codex/unknown")], False)
        self.assertEqual(paths, ["sunucu/crates/worker/tests/export.rs", "web/src/a/b.ts"])

    def test_pr_root_file_does_not_stop_pickup(self):
        files = [{"filename": "AGENTS.md"}, {"filename": "web/src/a/b.ts"}]
        with patch.object(self.module, "declared_scope", return_value=None), patch.object(self.module, "pages", return_value=files):
            paths = self.module.pr_reservations([self.pr(11, "codex/unknown")], False)
        self.assertEqual(paths, ["web/src/a/b.ts"])

    def test_pr_without_scope_rejects_invalid_path(self):
        files = [{"filename": "../etc/passwd"}]
        with patch.object(self.module, "declared_scope", return_value=None), patch.object(self.module, "pages", return_value=files):
            with self.assertRaises(ValueError):
                self.module.pr_reservations([self.pr(11, "codex/unknown")], False)

    def declaration(self, item, mode, paths, **extra):
        data = {"repository": "owner/repo", "number": item["number"],
                "body_sha": hashlib.sha256(item["body"].encode()).hexdigest(),
                "mode": mode, "paths": paths, "source_issue": None, **extra}
        return "<!-- loop:v2 actor=chatgpt kind=scope ref=none round=1 -->\n<!-- coding-scope:v1 -->\n```json\n" + json.dumps(data) + "\n```"

    def test_scope_authentication_edit_and_body_binding(self):
        item = {"number": 8, "body": "current"}
        raw = self.declaration(item, "writer", ["ios/Demleme/Screens/A.swift"])
        comment = self.comment(1, "owner", raw)
        comment["updated_at"] = comment["created_at"]
        with patch.object(self.module, "pages", return_value=[comment]), patch.object(self.module, "api", return_value={"permission": "read"}):
            self.assertIsNone(self.module.declared_scope(item))
        with patch.object(self.module, "pages", return_value=[comment]), patch.object(self.module, "api", return_value={"permission": "write"}):
            self.assertEqual(self.module.declared_scope(item)["paths"], ["ios/Demleme/Screens/A.swift"])
            with self.assertRaises(ValueError):
                self.module.declared_scope({"number": 8, "body": "changed"})
            comment["updated_at"] = "2099-01-01T00:00:00Z"
            with self.assertRaises(ValueError):
                self.module.declared_scope(item)

    def test_declared_scopes_allow_coordinator_and_untemplated_writer(self):
        item = {"number": 8, "body": "no target template"}
        for mode, paths in [("coordination-only", []), ("writer", ["ios/Demleme/Screens/A.swift"])]:
            comment = self.comment(1, "owner", self.declaration(item, mode, paths))
            comment["updated_at"] = comment["created_at"]
            with patch.object(self.module, "pages", return_value=[comment]), patch.object(self.module, "api", return_value={"permission": "write"}):
                self.assertEqual(self.module.active_paths(item), paths)

    def test_latest_authorized_scope_does_not_fall_back_to_old_scope(self):
        item = {"number": 8, "body": "current"}
        old = self.comment(1, "owner", self.declaration(item, "coordination-only", []))
        new = self.comment(2, "owner", self.declaration({"number": 8, "body": "old"}, "coordination-only", []), 1)
        for c in (old, new):
            c["updated_at"] = c["created_at"]
        with patch.object(self.module, "pages", return_value=[old, new]), patch.object(self.module, "api", return_value={"permission": "write"}):
            with self.assertRaises(ValueError):
                self.module.declared_scope(item)

    def test_noncanonical_pr_declared_source_active_claim(self):
        other = self.pr(11, "feature/example", ["status:review"])
        declaration = {"mode": "writer", "source_issue": 8, "paths": ["ios/Demleme/Screens/A.swift"]}
        with patch.object(self.module, "declared_scope", return_value=declaration), patch.object(self.module, "api", side_effect=self.source), patch.object(self.module, "has_claim", side_effect=lambda n: n == 8), patch.object(self.module, "pages", return_value=[{"filename": "ios/Demleme/Screens/A.swift"}]):
            self.assertIn("ios/Demleme/Screens/A.swift", self.module.pr_reservations([other], False))

    def test_ready_issue_claim_reserves_scope_and_inactive_issue_is_skipped(self):
        ready = {"number": 8, "comments": 1, "labels": [{"name": "status:ready"}], "body": "scope"}
        inactive = {"number": 9, "comments": 0, "labels": [{"name": "status:ready"}], "body": "no template"}
        with patch.object(self.module, "has_claim", side_effect=lambda n: n == 8) as claims, patch.object(self.module, "active_paths", return_value=["ios/Demleme/Screens/A.swift"]) as paths:
            self.assertEqual(self.module.issue_reservations([ready, inactive]), ["ios/Demleme/Screens/A.swift"])
            claims.assert_called_once_with(8)
            paths.assert_called_once_with(ready)

    def test_unknown_claimed_issue_scope_fails_closed(self):
        issue = {"number": 8, "comments": 1, "labels": [{"name": "status:ready"}], "body": "unknown"}
        with patch.object(self.module, "has_claim", return_value=True), patch.object(self.module, "active_paths", side_effect=ValueError("unknown scope")):
            with self.assertRaises(ValueError):
                self.module.issue_reservations([issue])

    def test_untemplated_non_task_in_progress_issue_does_not_block_queue(self):
        # A review spec without the task template must not stop the whole queue.
        issue = {"number": 1500, "comments": 0, "body": "spec without template",
                 "labels": [{"name": "status:in-progress"}, {"name": "assigned-claude"}]}
        with patch.object(self.module, "has_claim", return_value=False), patch.object(self.module, "declared_scope", return_value=None), patch.object(self.module, "active_paths", side_effect=ValueError("template")) as paths:
            self.assertEqual(self.module.issue_reservations([issue]), [])
            paths.assert_not_called()

    def test_claimed_issue_of_another_actor_without_template_does_not_block_queue(self):
        issue = {"number": 997, "comments": 2, "body": "no template",
                 "labels": [{"name": "status:in-progress"}, {"name": "assigned-chatgpt"}]}
        with patch.object(self.module, "has_claim", return_value=True), patch.object(self.module, "declared_scope", return_value=None), patch.object(self.module, "targets", side_effect=ValueError("template")):
            self.assertEqual(self.module.issue_reservations([issue]), [])
        with patch.object(self.module, "has_claim", return_value=True), patch.object(self.module, "declared_scope", return_value=None), patch.object(self.module, "targets", return_value=["sunucu/crates/api/src/a.rs"]):
            self.assertEqual(self.module.issue_reservations([issue]), ["sunucu/crates/api/src/a.rs"])

    def test_task_issue_with_bad_template_still_fails_closed(self):
        issue = {"number": 9, "comments": 0, "body": "bad",
                 "labels": [{"name": "status:in-progress"}, {"name": "assigned-deepseek"}]}
        with patch.object(self.module, "has_claim", return_value=False), patch.object(self.module, "active_paths", side_effect=ValueError("template")):
            with self.assertRaises(ValueError):
                self.module.issue_reservations([issue])

    def test_binding_dependency_skips_coordinator(self):
        line = "Bağımlılık: route and catalog binding via #849 after PR #1070 and #1071 are merged."
        self.assertEqual(self.module.dependency_refs(line), ["1070", "1071"])

    def test_contract_dependency_skips_writer_epic(self):
        line = "Bağımlılık: contract change via #885; single writer."
        self.assertEqual(self.module.dependency_refs(line), [])

    def test_contract_writer_mention_keeps_api_dependency(self):
        line = "#885 (contract writer) until the contract is verified. API dependency: #1152 (preview)."
        self.assertEqual(self.module.dependency_refs(line), ["1152"])

    def test_coordination_epics_are_not_dependencies(self):
        line = "Depends on: #849, #850, #1152"
        self.assertEqual(self.module.dependency_refs(line), ["1152"])


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        path = Path(__file__).resolve().parents[1] / "live_guard.py"
        spec = importlib.util.spec_from_file_location("test_live_guard_snapshot", path)
        self.module = importlib.util.module_from_spec(spec)
        with patch.dict(os.environ, {"GH_REPO": "owner/repo", "TASK_NUMBER": "7",
                                     "TASK_BRANCH": "deepseek/issue-7", "TASK_ACTOR": "deepseek"}):
            spec.loader.exec_module(self.module)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.file = Path(self.tmp.name) / "snapshot.json"

    def write(self, age_minutes, responses, repo="owner/repo"):
        created = datetime.now(timezone.utc) - timedelta(minutes=age_minutes)
        self.file.write_text(json.dumps({"version": 1, "repo": repo, "created_at": created.isoformat(),
                                         "responses": responses}))

    def live(self, payload):
        calls = []

        def fake_run(args, **kwargs):
            calls.append(args[2])
            return type("Result", (), {"returncode": 0, "stdout": json.dumps(payload), "stderr": ""})()
        return calls, patch.object(self.module.subprocess, "run", side_effect=fake_run)

    def use(self):
        self.module.SNAPSHOT["responses"] = self.module.load_snapshot(str(self.file))

    def test_fresh_snapshot_answers_without_github_call(self):
        self.write(1, {"pulls/5/files?per_page=100&page=1": [{"filename": "a/b.txt"}]})
        self.use()
        calls, run = self.live([])
        with run:
            self.assertEqual(self.module.pages("pulls/5/files"), [{"filename": "a/b.txt"}])
        self.assertEqual(calls, [])

    def test_missing_path_falls_back_to_live_call(self):
        self.write(1, {})
        self.use()
        calls, run = self.live([{"filename": "c/d.txt"}])
        with run:
            self.assertEqual(self.module.pages("pulls/6/files"), [{"filename": "c/d.txt"}])
        self.assertEqual(len(calls), 1)

    def test_stale_snapshot_is_ignored(self):
        self.write(16, {"pulls/5/files?per_page=100&page=1": []})
        self.assertIsNone(self.module.load_snapshot(str(self.file)))
        self.use()
        calls, run = self.live([{"filename": "live/x.txt"}])
        with run:
            self.assertEqual(self.module.pages("pulls/5/files"), [{"filename": "live/x.txt"}])
        self.assertEqual(len(calls), 1)

    def test_absent_invalid_other_repo_and_future_snapshot_are_ignored(self):
        self.assertIsNone(self.module.load_snapshot(None))
        self.assertIsNone(self.module.load_snapshot(str(self.file)))
        self.file.write_text("not json")
        self.assertIsNone(self.module.load_snapshot(str(self.file)))
        self.write(1, {}, repo="other/repo")
        self.assertIsNone(self.module.load_snapshot(str(self.file)))
        self.write(-5, {})
        self.assertIsNone(self.module.load_snapshot(str(self.file)))

    def test_absent_snapshot_reads_live(self):
        self.use()
        calls, run = self.live({"id": 1})
        with run:
            self.assertEqual(self.module.api("issues/9"), {"id": 1})
        self.assertEqual(calls, ["repos/owner/repo/issues/9"])

    def test_run_status_own_issue_and_control_issue_stay_live(self):
        cached = {p: "old" for p in ["actions/runs/50", "issues/7", "issues/7/comments?per_page=100&page=1",
                                     "issues/344", "issues/9"]}
        self.write(1, cached)
        self.use()
        calls, run = self.live("new")
        with run:
            for path in ["actions/runs/50", "issues/7", "issues/7/comments?per_page=100&page=1", "issues/344"]:
                self.assertEqual(self.module.api(path), "new")
            self.assertEqual(self.module.api("issues/9"), "old")
        self.assertEqual(len(calls), 4)

    def test_build_records_responses_for_workers(self):
        def fake_api(path):
            return [] if "?" in path else {}
        with patch.object(self.module, "fetch", side_effect=fake_api) as fetch:
            self.assertEqual(self.module.build_snapshot(str(self.file)), 0)
        self.assertEqual(fetch.call_count, 2)
        data = json.loads(self.file.read_text())
        self.assertEqual(sorted(data["responses"]), ["issues?state=open&per_page=100&page=1",
                                                      "pulls?state=open&per_page=100&page=1"])
        self.assertIsNotNone(self.module.load_snapshot(str(self.file)))


if __name__ == "__main__":
    unittest.main()

