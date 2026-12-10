import importlib.util
import json
import os
from pathlib import Path
from datetime import datetime, timedelta, timezone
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
            return type("Result", (), {"stdout": json.dumps(payload)})()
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

    def pr(self, number, branch, labels=()):
        return {"number": number, "head": {"ref": branch, "repo": {"full_name": "owner/repo"}},
                "labels": [{"name": label} for label in labels]}

    def test_review_only_overlap_does_not_block_but_active_claim_does(self):
        own = self.pr(10, "deepseek/issue-7")
        other = self.pr(11, "deepseek/issue-8", ["status:review"])
        files = [{"filename": "ios/Demleme/Screens/Shared.swift"}]
        candidate = {"number": 7, "state": "open", "is_pr": False,
                     "labels": ["assigned-deepseek", "status:ready"],
                     "targets": ["ios/Demleme/Screens/Shared.swift"], "claims": [],
                     "dependencies_done": True, "source_ready": True}
        with patch.object(self.module, "has_claim", return_value=False), patch.object(self.module, "pages") as pages:
            reservations = self.module.pr_reservations([own, other], True)
            self.assertEqual(self.module.guard.select_tasks([candidate], reservations)["selected"], [candidate])
            pages.assert_not_called()
        with patch.object(self.module, "has_claim", side_effect=lambda n: n == 11), patch.object(self.module, "pages", return_value=files):
            reservations = self.module.pr_reservations([own, other], True)
            self.assertEqual(reservations, ["ios/Demleme/Screens"])
            result = self.module.guard.select_tasks([candidate], reservations)
            self.assertEqual(result["selected"], [])
            self.assertEqual(result["skips"][0]["reason"], "reserved path")

    def test_active_status_reserves_and_unknown_scope_fails_closed(self):
        other = self.pr(11, "deepseek/issue-8", ["status:in-progress"])
        with patch.object(self.module, "has_claim", return_value=False), patch.object(self.module, "pages", return_value=[]):
            with self.assertRaises(ValueError):
                self.module.pr_reservations([other], False)

    def test_duplicate_and_claimed_own_pr_are_rejected(self):
        own = self.pr(10, "deepseek/issue-7")
        with patch.object(self.module, "has_claim", return_value=False):
            with self.assertRaises(ValueError):
                self.module.pr_reservations([own], False)
            with self.assertRaises(ValueError):
                self.module.pr_reservations([own, own], True)
        with patch.object(self.module, "has_claim", return_value=True):
            with self.assertRaises(ValueError):
                self.module.pr_reservations([own], True)


if __name__ == "__main__":
    unittest.main()

