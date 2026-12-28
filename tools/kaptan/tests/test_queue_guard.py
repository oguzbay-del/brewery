import json
from pathlib import Path
import subprocess
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from queue_guard import select_tasks


def issue(n, owner="deepseek", target=None, **changes):
    result = {"number": n, "state": "open", "is_pr": False,
              "labels": [f"assigned-{owner}", "status:ready"],
              "targets": [target or f"web/src/screen-{n}/file.ts"], "claims": [],
              "dependencies_done": True, "source_ready": True}
    result.update(changes)
    return result


class GuardTests(unittest.TestCase):
    def test_missing_unknown_and_wrong_fields_fail_closed(self):
        missing = issue(1)
        del missing["labels"]
        extra = issue(2, surprise=True)
        malformed = issue(3, source_ready="true")
        result = select_tasks([missing, extra, malformed], [])
        self.assertEqual(result["selected"], [])
        self.assertEqual(len(result["skips"]), 3)

    def test_owners_stops_status_dependencies_and_claims(self):
        issues = [issue(1, labels=["assigned-kaptan", "assigned-deepseek", "status:ready"]),
                  issue(2, labels=["assigned-kaptan", "status:ready", "loop:pause"]),
                  issue(3, dependencies_done=False), issue(4, claims=[{"actor": "chatgpt", "active": True}]),
                  issue(5, labels=["assigned-deepseek", "status:ready", "status:review"]),
                  issue(6, source_ready=False), issue(7, is_pr=True), issue(8, state="closed")]
        self.assertEqual(select_tasks(issues, [])["selected"], [])

    def test_reservations_and_cross_provider_overlap(self):
        issues = [issue(4, "kaptan", "web/src/other/file.ts"), issue(2, "kaptan", "web/src/part/file.ts"),
                  issue(1, "deepseek", "web/src/part/file.ts"), issue(3, "deepseek", "web/src/reserved/file.ts"),
                  issue(5, "kaptan", "web/src/locked/a.ts")]
        result = select_tasks(issues, ["web/src/reserved", "web/src/locked/a.ts"])
        self.assertEqual([x["number"] for x in result["selected"]], [1, 4])
        self.assertEqual([x["number"] for x in result["skips"]], [2, 3, 5])

    def test_file_lease_siblings_run_same_file_collides_root_target_rejected(self):
        # Owner decision 2026-12-22: the lease is per file, not per folder.
        result = select_tasks([issue(1, target="web/src/screen/a.ts"),
                               issue(2, "kaptan", "web/src/screen/b.ts"),
                               issue(3, target="README.md"),
                               issue(4, "kaptan", "web/src/screen/a.ts"),
                               issue(5, target="web/src/screen/nested/c.ts")], [])
        self.assertEqual([x["number"] for x in result["selected"]], [1, 2, 5])
        self.assertEqual([x["number"] for x in result["skips"]], [3, 4])

    def test_folder_reservation_still_covers_its_files(self):
        result = select_tasks([issue(1, target="web/src/screen/a.ts"),
                               issue(2, target="web/src/screen/deep/b.ts"),
                               issue(3, target="web/src/screenx/a.ts")], ["web/src/screen"])
        self.assertEqual([x["number"] for x in result["selected"]], [3])
        self.assertEqual([x["number"] for x in result["skips"]], [1, 2])

    def test_oldest_cap_and_duplicate_identity(self):
        result = select_tasks([issue(5), issue(1), issue(3), issue(2), issue(4)], [], 3)
        self.assertEqual([x["number"] for x in result["selected"]], [1, 2, 3])
        self.assertEqual(len(result["skips"]), 2)
        self.assertFalse(select_tasks([issue(1), issue(1, "kaptan")], [])["selected"])
        self.assertEqual([x["number"] for x in select_tasks([issue(9, "grok")], [])["selected"]], [9])

    def test_closed_and_invalid_paths(self):
        paths = [".github/workflows/build.yml", "adr/1.md", "web/package.json",
                 "ios/DemlemeUITests/Baselines/a.png", "web/a-snapshots/a.png",
                 "web/.env.production", "secret/key", "web/../../a", "/absolute", "AGENTS.md"]
        self.assertFalse(select_tasks([issue(n + 1, target=p) for n, p in enumerate(paths)], [])["selected"])
        self.assertEqual(len(select_tasks([issue(1, target="sunucu/src/main.rs")], [])["selected"]), 1)

    def test_bad_reservation_fails_entire_snapshot(self):
        with self.assertRaises(ValueError):
            select_tasks([issue(1)], ["../unknown"])

    def test_cli(self):
        script = Path(__file__).resolve().parents[1] / "queue_guard.py"
        result = subprocess.run([sys.executable, str(script)], input=json.dumps({"issues": [issue(1)], "reservations": []}),
                                text=True, capture_output=True, check=True)
        self.assertEqual(json.loads(result.stdout)["selected"][0]["number"], 1)
        bad = subprocess.run([sys.executable, str(script)], input='{"issues":[]}', text=True, capture_output=True)
        self.assertNotEqual(bad.returncode, 0)


if __name__ == "__main__":
    unittest.main()
