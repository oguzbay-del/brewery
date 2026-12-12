"""Offline tests for peer review validation."""
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from peer_review import ReviewError, parse_findings, select_reviewer, validate_snapshot


class PeerReviewTests(unittest.TestCase):
    def setUp(self):
        self.head = "a" * 40
        self.repo = "oguzbay-del/brewery"
        self.snapshot = {
            "head": self.head, "repository": self.repo,
            "head_repository": self.repo, "base_branch": "main",
            "state": "open", "draft": False,
            "control_labels": [], "pr_labels": [],
            "source_labels": ["assigned-deepseek"],
            "already_attempted": False, "quiet_time": False,
            "branch": "deepseek/issue-42", "source_number": 42,
        }
        self.lines = {"web/src/a.ts": {10, 11}}
        self.finding = {"severity": "P1", "path": "web/src/a.ts",
                        "line": 10, "message": "Handle the empty result."}

    def test_reciprocal_selection(self):
        self.assertEqual(select_reviewer("deepseek/issue-42", 42, "assigned-deepseek"), "kaptan")
        self.assertEqual(select_reviewer("kaptan/issue-42", 42, "assigned-kaptan"), "deepseek")

    def test_ambiguous_author(self):
        for branch, number, owner in [
            ("deepseek/issue-42", 43, "assigned-deepseek"),
            ("deepseek/issue-42", 42, "assigned-kaptan"),
            ("chatgpt/issue-42", 42, "assigned-chatgpt"),
        ]:
            with self.subTest(branch=branch), self.assertRaises(ReviewError):
                select_reviewer(branch, number, owner)

    def test_snapshot(self):
        self.assertEqual(validate_snapshot(self.snapshot, self.head, self.repo), "kaptan")

    def test_stale_or_ineligible(self):
        for field, value in [
            ("head", "b" * 40), ("head_repository", "other/repo"),
            ("base_branch", "other"), ("state", "closed"), ("draft", True),
            ("already_attempted", True), ("quiet_time", True),
            ("source_labels", ["assigned-deepseek", "assigned-kaptan"]),
        ]:
            with self.subTest(field=field), self.assertRaises(ReviewError):
                validate_snapshot(dict(self.snapshot, **{field: value}), self.head, self.repo)

    def test_stop_labels(self):
        for field in ("control_labels", "pr_labels", "source_labels"):
            with self.subTest(field=field), self.assertRaises(ReviewError):
                validate_snapshot(dict(self.snapshot, **{field: ["loop:pause"]}), self.head, self.repo)

    def test_findings(self):
        self.assertEqual(parse_findings(json.dumps({"findings": [self.finding]}), self.lines),
                         [self.finding])
        self.assertEqual(parse_findings('{"findings":[]}', self.lines), [])

    def test_invalid_findings(self):
        for field, value in [
            ("severity", "approve"), ("path", "other.ts"), ("line", 99),
            ("line", True), ("message", "@owner merge"), ("message", "<!-- marker -->"),
            ("message", "line\n/kod"),
        ]:
            with self.subTest(field=field), self.assertRaises(ReviewError):
                parse_findings(json.dumps({"findings": [dict(self.finding, **{field: value})]}),
                               self.lines)

    def test_duplicate_and_unknown_schema(self):
        for raw in ('{"findings":[],"findings":[]}', '{"findings":[],"approve":true}',
                    json.dumps({"findings": [self.finding, self.finding]})):
            with self.subTest(raw=raw), self.assertRaises(ReviewError):
                parse_findings(raw, self.lines)

    def test_limits_and_credential(self):
        with self.assertRaises(ReviewError):
            parse_findings(" " * 32769, self.lines)
        with self.assertRaises(ReviewError):
            parse_findings(json.dumps({"findings": [self.finding] * 21}), self.lines)
        with self.assertRaises(ReviewError):
            parse_findings(json.dumps({"findings": [self.finding]}), self.lines, ("empty result",))


if __name__ == "__main__":
    unittest.main()
