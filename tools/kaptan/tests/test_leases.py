from pathlib import Path
import base64
import json
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import leases
from leases import APIError, GitHub, choose_acquisition


def lease(run=1, issue=1, paths=None, body="a", head="b"):
    return {"run_id": run, "issue": issue, "paths": paths or ["web/src/a.ts"],
            "body_sha": body * 40, "branch": f"deepseek/issue-{issue}", "expected_head": head * 40}


class FakeGitHub(GitHub):
    def __init__(self, state, statuses, conflicts=0, issues=None):
        self.state = state
        self.statuses = statuses
        self.conflicts = conflicts
        self.puts = 0
        self.issues = issues or {}

    def ensure_branch(self):
        pass

    def read_registry(self):
        return self.state, "c" * 40

    def request(self, method, path, data=None):
        if method == "GET":
            run = int(path.rsplit("/", 1)[1])
            if path.startswith("/issues/"):
                status = self.issues.get(run, "status:ready")
                if isinstance(status, Exception):
                    raise status
                return {"number": run, "state": "open", "labels": [{"name": status}]}
            if run not in self.statuses:
                raise APIError(404)
            return {"id": run, "status": self.statuses[run]}
        self.puts += 1
        if self.conflicts:
            self.conflicts -= 1
            raise APIError(409)
        self.state = json.loads(base64.b64decode(data["content"]))
        return {}


class LeaseTests(unittest.TestCase):
    def test_interrupted_lease_survives_unrelated_acquire_then_recovers(self):
        old = lease(1, 1, ["web/screen-a"])
        other = lease(2, 2, ["web/screen-b"])
        fake = FakeGitHub([old], {1: "completed", 2: "in_progress"}, issues={1: "status:in-progress"})
        fake.acquire(other)
        self.assertIn(old, fake.state)
        recovery = lease(3, 1, ["web/screen-a"], body="c")
        fake.acquire(recovery, required_entry=old)
        self.assertNotIn(old, fake.state)
        self.assertIn(recovery, fake.state)
        self.assertIn(other, fake.state)

    def test_completed_evidence_unknown_issue_or_status_fails_closed(self):
        old = lease(1, 1, ["web/a"])
        for status in (APIError(403), "status:unknown", "not-a-status"):
            fake = FakeGitHub([old], {1: "completed"}, issues={1: status})
            with self.assertRaises((APIError, ValueError)):
                fake.acquire(lease(2, 2, ["web/b"]))
            self.assertEqual(fake.puts, 0)

    def test_multiple_issues_one_run_and_tuple_collision(self):
        first = lease(1, 1, ["web/one"])
        second = lease(1, 2, ["web/two"])
        self.assertEqual(choose_acquisition([first], second, set()), [first, second])
        with self.assertRaises(ValueError):
            choose_acquisition([first], lease(1, 1, ["web/changed"]), set())
        with self.assertRaises(ValueError):
            choose_acquisition([first], lease(1, 2, ["web/one/child"]), set())

    def test_private_head_only_404_is_absent(self):
        class HeadFake(GitHub):
            def __init__(self, response):
                self.response = response
            def request(self, method, path, data=None):
                if isinstance(self.response, Exception):
                    raise self.response
                return self.response
        self.assertEqual(HeadFake(APIError(404)).head("kaptan/issue-2"), "0" * 40)
        with self.assertRaises(APIError):
            HeadFake(APIError(403)).head("kaptan/issue-2")
        self.assertEqual(HeadFake({"object": {"sha": "a" * 40}}).head("deepseek/issue-1"), "a" * 40)
        self.assertEqual(HeadFake(APIError(404)).head("grok/issue-3"), "0" * 40)
        with self.assertRaises(ValueError):
            HeadFake({"object": {"sha": "a" * 64}}).head("deepseek/issue-1")
        with self.assertRaises(ValueError):
            HeadFake({}).head("main")

    def test_recovery_requires_exact_completed_entry_and_blocks_new_worker(self):
        old = lease(1, 1, ["web/a"])
        recovery = lease(2, 1, ["web/a"], body="c")
        for state, statuses in (([], {}), ([old], {1: "in_progress"})):
            fake = FakeGitHub(state, statuses)
            with self.assertRaises(ValueError):
                fake.acquire(recovery, required_entry=old)
            self.assertEqual(fake.puts, 0)
        fake = FakeGitHub([old, lease(3, 1, ["web/a"])], {1: "completed", 3: "in_progress"})
        with self.assertRaises(ValueError):
            fake.acquire(recovery, required_entry=old)
        self.assertEqual(fake.puts, 0)
        with self.assertRaises(ValueError):
            choose_acquisition([recovery], lease(4, 1, ["web/a"]), set())

    def test_issue_and_parent_child_collisions(self):
        old = lease(paths=["web/src/feature"])
        for new in (lease(2, 1, ["other/a"]), lease(2, 2, ["web/src/feature/a.ts"]),
                    lease(2, 2, ["web/src"])):
            with self.assertRaises(ValueError):
                choose_acquisition([old], new, set())

    def test_file_leases_in_one_folder_run_side_by_side(self):
        # Owner decision 2026-12-22: leases hold files, not folders.
        old = lease(paths=["web/src/feature/a.ts"])
        state = choose_acquisition([old], lease(2, 2, ["web/src/feature/b.ts"]), set())
        self.assertEqual([x["issue"] for x in state], [1, 2])
        with self.assertRaises(ValueError):
            choose_acquisition([old], lease(2, 2, ["web/src/feature/a.ts"]), set())
        with self.assertRaises(ValueError):
            choose_acquisition([old], lease(2, 2, ["web/src/feature/a.ts.bak", "web/src/feature/a.ts"]), set())
        self.assertFalse(leases.overlaps("web/src/feature/a.ts", "web/src/feature/a.tsx"))

    def test_completed_release_and_idempotency(self):
        old, new = lease(), lease(2, 2)
        self.assertEqual(choose_acquisition([old], new, {1}), [new])
        self.assertEqual(choose_acquisition([old], old, set()), [old])
        with self.assertRaises(ValueError):
            choose_acquisition([old], lease(body="c"), set())

    def test_malformed_registry_or_path_fails(self):
        for old in ({"run_id": 1}, lease(paths=["../x"]), lease(paths=["/absolute"])):
            with self.assertRaises(ValueError):
                choose_acquisition([old], lease(2, 2), set())

    def test_unknown_status_or_unavailable_run_never_releases(self):
        for statuses in ({}, {1: "unknown"}, {1: None}, {1: "in_progress"}):
            fake = FakeGitHub([lease()], statuses)
            with self.assertRaises((ValueError, APIError)):
                fake.acquire(lease(2, 2))
            self.assertEqual(fake.puts, 0)

    def test_status_is_checked_not_caller_supplied(self):
        fake = FakeGitHub([lease()], {1: "completed"})
        self.assertEqual(fake.acquire(lease(2, 2))["issue"], 2)
        self.assertEqual(fake.puts, 1)

    def test_cas_retries_bounded(self):
        with patch.object(leases.time, "sleep") as sleeper:
            fake = FakeGitHub([], {}, conflicts=11)
            fake.acquire(lease())
            self.assertEqual(fake.puts, 12)
            self.assertEqual(sleeper.call_count, 11)
            fake = FakeGitHub([], {}, conflicts=12)
            with self.assertRaises(ValueError):
                fake.acquire(lease())
            self.assertEqual(fake.puts, 12)


if __name__ == "__main__":
    unittest.main()
