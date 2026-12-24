"""Offline tests for the trusted peer review helper."""
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import peer_review_run as run
from peer_review import ReviewError

HEAD = "b" * 40

TWO_HUNKS = """diff --git a/a.py b/a.py
index 111..222 100644
--- a/a.py
+++ b/a.py
@@ -1,3 +1,4 @@
 one
+two
 three
 four
@@ -10,2 +11,3 @@ def f():
 ten
-old
+new
+newer
"""

DELETED = """diff --git a/gone.txt b/gone.txt
deleted file mode 100644
index 111..000
--- a/gone.txt
+++ /dev/null
@@ -1,2 +0,0 @@
-a
-b
"""


class DiffTests(unittest.TestCase):
    def test_added_lines_multiple_hunks(self):
        self.assertEqual(run.parse_diff(TWO_HUNKS, 1), {"a.py": {2, 12, 13}})

    def test_deleted_only_file(self):
        self.assertEqual(run.parse_diff(DELETED, 1), {})

    def test_plus_plus_plus_inside_hunk_is_content(self):
        diff = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1,2 @@\n a\n+++ b/evil\n"
        self.assertEqual(run.parse_diff(diff, 1), {"x": {2}})

    def test_truncated_refused(self):
        with self.assertRaises(ReviewError):
            run.parse_diff(TWO_HUNKS[:-12], 1)
        with self.assertRaises(ReviewError):
            run.parse_diff(TWO_HUNKS.rstrip("\n"), 1)

    def test_file_count_mismatch_refused(self):
        with self.assertRaises(ReviewError):
            run.parse_diff(TWO_HUNKS, 2)

    def test_binary_refused(self):
        diff = "diff --git a/i.png b/i.png\nBinary files a/i.png and b/i.png differ\n"
        with self.assertRaises(ReviewError):
            run.parse_diff(diff, 1)

    def test_oversize_refused(self):
        big = "diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -0,0 +1,1 @@\n+" + "x" * run.MAX_INPUT + "\n"
        with self.assertRaises(ReviewError):
            run.parse_diff(big, 1)


class NumberLinesTests(unittest.TestCase):
    def numbers(self, diff):
        return {int(x.split(" ", 1)[0]) for x in run.number_lines(diff).split("\n") if x[:1].isdigit()}

    def test_numbers_are_the_accepted_lines(self):
        self.assertEqual(self.numbers(TWO_HUNKS), run.parse_diff(TWO_HUNKS, 1)["a.py"])
        text = run.number_lines(TWO_HUNKS)
        self.assertIn("\n2 +two\n", text)
        self.assertIn("\n-old\n12 +new\n13 +newer\n", text)

    def test_other_lines_do_not_change(self):
        self.assertEqual(run.number_lines(DELETED), DELETED)
        diff = ("diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1,2 @@\n-a\n"
                "\\ No newline at end of file\n+++ b/evil\n+c\n")
        self.assertEqual(self.numbers(diff), run.parse_diff(diff, 1)["x"])
        self.assertIn("\n+++ b/x\n", run.number_lines(diff))


class ContextTests(unittest.TestCase):
    def test_context_marks_untrusted(self):
        text = run.build_context(HEAD, "kaptan", 7, "Accept: works.", TWO_HUNKS)
        self.assertIn("untrusted", text)
        self.assertIn(TWO_HUNKS, text)

    def test_context_size_refused(self):
        with self.assertRaises(ReviewError):
            run.build_context(HEAD, "kaptan", 7, "x" * 10, "y\n" * run.MAX_INPUT)

    def test_issue_body_too_long_refused(self):
        with self.assertRaises(ReviewError):
            run.build_context(HEAD, "kaptan", 7, "x" * (run.MAX_ISSUE_BODY + 1), TWO_HUNKS)


class CommentTests(unittest.TestCase):
    FINDING = {"severity": "P2", "path": "a.py", "line": 2, "message": "Handle empty input."}

    def test_done_comment(self):
        body = run.render_comment(HEAD, "deepseek", "done", [self.FINDING])
        self.assertTrue(body.startswith(
            "<!-- provider-review head=%s provider=deepseek state=done -->" % HEAD))
        self.assertIn("P2", body)
        self.assertIn("a.py:2", body)
        self.assertIn(run.FOOTER, body)
        self.assertTrue(body.rstrip().endswith(run.FOOTER))

    def test_no_approve_wording(self):
        for body in (run.render_comment(HEAD, "kaptan", "done", []),
                     run.render_comment(HEAD, "kaptan", "failed", reason="Stale head.")):
            low = body.lower()
            for word in ("approve", "request_changes", "request changes", "merge"):
                self.assertNotIn(word, low)

    def test_no_mention(self):
        item = dict(self.FINDING, message="Ask @someone about `x`.")
        body = run.render_comment(HEAD, "kaptan", "done", [item])
        self.assertNotIn("@", body)

    def test_failed_needs_safe_reason(self):
        with self.assertRaises(ReviewError):
            run.render_comment(HEAD, "kaptan", "failed", reason="<script>")
        with self.assertRaises(ReviewError):
            run.render_comment(HEAD, "kaptan", "failed")

    def test_reservation_detection(self):
        comments = [{"body": run.marker(HEAD, "kaptan", "reserved") + "\ntext"}]
        self.assertTrue(run.has_reservation(comments, HEAD, "kaptan"))
        self.assertFalse(run.has_reservation(comments, HEAD, "deepseek"))
        self.assertFalse(run.has_reservation(comments, "c" * 40, "kaptan"))
        self.assertFalse(run.has_reservation([{"body": "x " + comments[0]["body"]}], HEAD, "kaptan"))


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.pr = {"head": {"sha": HEAD, "ref": "deepseek/issue-5", "repo": {"full_name": "o/r"}},
                   "base": {"ref": "main", "repo": {"full_name": "o/r"}},
                   "state": "open", "draft": False, "labels": [], "changed_files": 1}
        self.issue = {"labels": [{"name": "assigned-deepseek"}], "body": "text"}

    def test_reviewer_is_other_provider(self):
        snapshot, number = run.build_snapshot(self.pr, self.issue, {"labels": []}, [], "o/r")
        self.assertEqual((run.validate_snapshot(snapshot, HEAD, "o/r"), number), ("kaptan", 5))

    def test_stop_label_on_control_issue(self):
        snapshot, _ = run.build_snapshot(
            self.pr, self.issue, {"labels": [{"name": "loop:pause"}]}, [], "o/r")
        with self.assertRaises(ReviewError):
            run.validate_snapshot(snapshot, HEAD, "o/r")

    def test_existing_reservation_stops(self):
        comments = [{"body": run.marker(HEAD, "kaptan", "done")}]
        snapshot, _ = run.build_snapshot(self.pr, self.issue, {"labels": []}, comments, "o/r")
        with self.assertRaises(ReviewError):
            run.validate_snapshot(snapshot, HEAD, "o/r")

    def test_render_names_the_output_limit_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            (out / "changed_lines.json").write_text("{}", encoding="utf-8")
            for error, text in (("Provider output limit reached.", "Provider output limit reached."),
                                ("secret detail", "Provider result missing or invalid.")):
                (out / "result.json").write_text(json.dumps({"error": error}), encoding="utf-8")
                run.main(["x", "render", "--dir", str(out), "--head", HEAD, "--provider", "deepseek",
                          "--state", "done", "--out", str(out / "comment.md")])
                body = (out / "comment.md").read_text(encoding="utf-8")
                self.assertIn("ended with state failed: " + text, body)
                self.assertNotIn("secret detail", body)

    def test_prepare_and_render_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            d = Path(tmp)
            (d / "pr.json").write_text(json.dumps(self.pr))
            (d / "issue.json").write_text(json.dumps(self.issue))
            (d / "control.json").write_text('{"labels": []}')
            (d / "comments.json").write_text("[[]]")
            (d / "diff.txt").write_text(TWO_HUNKS)
            self.pr["changed_files"] = 1
            (d / "pr.json").write_text(json.dumps(self.pr))
            code = run.main(["x", "prepare", "--repo", "o/r", "--head", HEAD, "--pr", str(d / "pr.json"),
                             "--issue", str(d / "issue.json"), "--control", str(d / "control.json"),
                             "--comments", str(d / "comments.json"), "--diff", str(d / "diff.txt"),
                             "--out", str(d / "out")])
            self.assertEqual(code, 0)
            out = d / "out"
            (out / "result.json").write_text(json.dumps(
                {"findings": [dict(CommentTests.FINDING)], "usage": {}}))
            run.main(["x", "render", "--dir", str(out), "--head", HEAD, "--provider", "kaptan",
                      "--state", "done", "--out", str(d / "c.md")])
            self.assertIn("state=done", (d / "c.md").read_text())
            (out / "result.json").write_text(json.dumps(
                {"findings": [dict(CommentTests.FINDING, line=99)], "usage": {}}))
            run.main(["x", "render", "--dir", str(out), "--head", HEAD, "--provider", "kaptan",
                      "--state", "done", "--out", str(d / "c.md")])
            self.assertIn("state=failed", (d / "c.md").read_text())


if __name__ == "__main__":
    unittest.main()
