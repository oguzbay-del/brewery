import copy
from pathlib import Path
import sys
import unittest
import subprocess
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from reconcile import evaluate, recovery_candidate
import hashlib


def issue(owner="deepseek"):
    return {"number": 7, "state": "open", "repository_url": "https://api.github.com/repos/o/r",
            "labels": [{"name": f"assigned-{owner}"}, {"name": "status:in-progress"}]}


def comment(login="github-actions[bot]", run=31, target=7):
    return {"id": 100, "user": {"login": login},
            "body": f"<!-- coding-lease:v1 run={run} issue={target} -->"}


def run(status="completed", run_id=31, path=".github/workflows/deepseek-agent.yml@refs/heads/main"):
    return {"id": run_id, "status": status, "path": path}


def pr(owner="deepseek", repo="o/r"):
    return {"state": "open", "head": {"ref": f"{owner}/issue-7", "repo": {"full_name": repo}}}


class RecoveryTests(unittest.TestCase):
    def test_recovery_reserves_only_from_old_matching_entry(self):
        item = issue()
        item["body"] = "current body"
        old = {"run_id": 31, "issue": 7, "paths": ["web/screen"], "body_sha": "a" * 40,
               "branch": "deepseek/issue-7", "expected_head": "b" * 40}
        candidate, reference = recovery_candidate(item, 31, [old], 55)
        self.assertEqual(reference, old)
        self.assertEqual(candidate["run_id"], 55)
        self.assertEqual(candidate["body_sha"], hashlib.sha256(b"current body").hexdigest())
        self.assertEqual(candidate["paths"], old["paths"])
        for registry in ([], [{**old, "run_id": 32}], [{**old, "branch": "kaptan/issue-7"}]):
            with self.assertRaises(ValueError):
                recovery_candidate(item, 31, registry, 55)

    def test_forged_marker_and_wrong_issue_ignored(self):
        self.assertIsNone(evaluate(issue(), [comment("intruder")], run(), []))
        self.assertIsNone(evaluate(issue(), [comment(target=8)], run(), []))

    def test_wrong_run_active_and_wrong_workflow(self):
        for item in (run(run_id=32), run(status="in_progress"), run(path=".github/workflows/other.yml")):
            self.assertIsNone(evaluate(issue(), [comment()], item, []))

    def test_completed_with_pr_and_without(self):
        self.assertEqual(evaluate(issue(), [comment()], run(), [pr()]), "status:review")
        self.assertEqual(evaluate(issue("kaptan"), [comment()], run(), [pr("kaptan")]), "status:review")
        self.assertEqual(evaluate(issue(), [comment()], run(), []), "status:blocked")

    def test_wrong_owner_multiple_pr_and_stops(self):
        self.assertIsNone(evaluate(issue("chatgpt"), [comment()], run(), []))
        double = issue()
        double["labels"].append({"name": "assigned-kaptan"})
        self.assertIsNone(evaluate(double, [comment()], run(), []))
        self.assertIsNone(evaluate(issue(), [comment()], run(), [pr(), pr()]))
        for stop in ("loop:pause", "loop:needs-owner"):
            stopped = issue()
            stopped["labels"].append({"name": stop})
            self.assertIsNone(evaluate(stopped, [comment()], run(), []))

    def test_latest_trusted_marker_and_foreign_pr(self):
        old, latest = comment(run=30), comment(run=31)
        old["id"] = 99
        self.assertIsNone(evaluate(issue(), [latest, old], run(run_id=30), []))
        self.assertEqual(evaluate(issue(), [old, latest], run(), [pr(repo="other/repo")]), "status:blocked")

    def test_second_pass_not_in_progress(self):
        item = copy.deepcopy(issue())
        item["labels"][1]["name"] = "status:blocked"
        self.assertIsNone(evaluate(item, [comment()], run(), []))


class IsolatedRuntimeTests(unittest.TestCase):
    def test_reconciler_imports_trusted_sibling_under_isolated_python(self):
        script = Path(__file__).resolve().parents[1] / "reconcile.py"
        code = "import runpy; runpy.run_path(" + repr(str(script)) + ", run_name='isolated_import')"
        with tempfile.TemporaryDirectory() as directory:
            result = subprocess.run([sys.executable, "-I", "-c", code], cwd=directory,
                                    text=True, capture_output=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr)


if __name__ == "__main__":
    unittest.main()

