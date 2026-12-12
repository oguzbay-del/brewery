#!/usr/bin/env python3
"""Tests for task_router.py. Run: python3 -I .github/scripts/test_task_router.py"""
import contextlib
import importlib.util
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "task_router.py")

_spec = importlib.util.spec_from_file_location("task_router", SCRIPT)
task_router = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(task_router)

PROTECTED = "sunucu/crates/db/**\nadr/**\n.github/workflows/**\n"


def body(paths, cls="A", extra=""):
    lines = ["## Hedef", "", "Do it.", "", "## Hedef Dosyalar", ""]
    lines += ["- `%s`" % p for p in paths]
    lines += ["", "## Kabul Kriterleri", "", "- [x] Tests pass", "", "## Sınıf", ""]
    if cls == "C":
        lines += ["- [ ] A veya B (onay gerekmez)", "- [x] C: onaylı teknik tasarım"]
    else:
        lines += ["- [x] A veya B (onay gerekmez)", "- [ ] C: onaylı teknik tasarım"]
    return "\n".join(lines) + "\n" + extra


def issue(number, labels=None, paths=None, cls="A", extra="", state="open", **more):
    item = {
        "number": number, "title": "t%d" % number, "state": state,
        "labels": labels if labels is not None else ["assigned-deepseek", "status:ready"],
        "body": body(paths if paths is not None else ["web/src/f%d.tsx" % number], cls, extra),
        "assignees": [],
    }
    item.update(more)
    return item


class RouterTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = self.tmp.name
        os.makedirs(os.path.join(self.root, ".github"))
        with open(os.path.join(self.root, ".github", "korumali-yollar.txt"), "w") as handle:
            handle.write(PROTECTED)

    def tearDown(self):
        self.tmp.cleanup()

    def run_router(self, snapshot, *flags):
        path = os.path.join(self.root, "snap.json")
        with open(path, "w", encoding="utf-8") as handle:
            json.dump(snapshot, handle, ensure_ascii=False)
        return subprocess.run(
            [sys.executable, "-I", SCRIPT, "route", "--snapshot", path, "--repo-root", self.root, *flags],
            capture_output=True, text=True, check=False)

    def by_number(self, proc):
        self.assertEqual(proc.returncode, 0, proc.stderr)
        data = json.loads(proc.stdout)
        return data, {c["number"]: c for c in data["candidates"]}

    def test_mixed_abc_readiness(self):
        snap = [
            issue(1),
            issue(2, ["assigned-chatgpt", "status:ready"]),
            issue(3, paths=["adr/0001.md"], cls="C", extra="\n/c-onay abcdef123456\n"),
            issue(4, ["assigned-claude", "status:ready"], paths=["adr/0002.md"], cls="C"),
            issue(5, ["status:ready"]),
        ]
        _, c = self.by_number(self.run_router(snap))
        self.assertEqual((c[1]["decision"], c[1]["lane"]), ("route", "deepseek"))
        self.assertEqual((c[2]["decision"], c[2]["lane"]), ("route", "chatgpt"))
        self.assertEqual((c[3]["decision"], c[3]["lane"], c[3]["note"]), ("route", "deepseek", "C, no approval needed (2026-12-06)"))
        self.assertEqual((c[4]["decision"], c[4]["lane"]), ("route", "claude"))
        self.assertEqual((c[5]["decision"], c[5]["reason"]), ("skip", "no lane"))

    def test_class_c_deepseek_needs_no_approval(self):
        snap = [issue(1, paths=["sunucu/crates/db/x.rs"])]
        _, c = self.by_number(self.run_router(snap))
        self.assertEqual((c[1]["decision"], c[1]["lane"]), ("route", "deepseek"))

    def test_stale_approval(self):
        snap = [issue(1, paths=["adr/x.md"], cls="C", extra="\n/c-onay aaaaaaaaaaaa\n", approval_hash="bbbbbbbbbbbb")]
        _, c = self.by_number(self.run_router(snap))
        self.assertEqual(c[1]["reason"], "stale approval")

    def test_duplicate_owner_same_first_path(self):
        snap = [issue(1, paths=["web/src/a.tsx"]), issue(2, paths=["web/src/a.tsx", "web/src/b.tsx"])]
        _, c = self.by_number(self.run_router(snap))
        self.assertEqual(c[1]["decision"], "route")
        self.assertEqual((c[2]["decision"], c[2]["reason"]), ("skip", "duplicate owner"))

    def test_path_lock_across_issues(self):
        snap = [issue(1, paths=["web/src/a.tsx", "web/src/shared.ts"]), issue(2, paths=["web/src/b.tsx", "web/src/shared.ts"])]
        _, c = self.by_number(self.run_router(snap))
        self.assertEqual(c[1]["decision"], "route")
        self.assertEqual((c[2]["reason"], c[2]["detail"]), ("path lock", [1]))

    def test_empty_queue(self):
        data, _ = self.by_number(self.run_router([]))
        self.assertEqual((data["routed"], data["candidates"]), (0, []))

    def test_budget_cap_keeps_order(self):
        snap = [issue(n) for n in (7, 3, 9, 1)]
        data, c = self.by_number(self.run_router(snap, "--budget-new", "2"))
        self.assertEqual([x["number"] for x in data["candidates"]], [1, 3, 7, 9])
        self.assertEqual(c[1]["decision"], "route")
        self.assertEqual(c[3]["decision"], "route")
        self.assertEqual(c[7]["reason"], "over budget")
        self.assertEqual(c[9]["reason"], "over budget")
        self.assertEqual(data["routed"], 2)

    def test_default_budget_is_five(self):
        data, _ = self.by_number(self.run_router([issue(n) for n in range(1, 9)]))
        self.assertEqual(data["routed"], 5)

    def test_dependency_open_blocks_closed_unlocks(self):
        snap = [
            issue(1, extra="\nBağımlılık: #10 ve #11\n"),
            issue(2, extra="\nBağımlılık: #11\n"),
            issue(10), issue(11, state="closed"),
        ]
        data, c = self.by_number(self.run_router(snap))
        self.assertEqual((c[1]["reason"], c[1]["detail"]), ("blocked by", [10]))
        self.assertEqual(c[2]["decision"], "route")
        self.assertEqual(c[2]["tier"], 4)
        self.assertNotIn(11, c)
        self.assertEqual(data["candidates"][0]["number"], 2)

    def test_tier_order(self):
        green = issue(5, ["assigned-chatgpt", "status:review"], pr={"state": "open", "ci": "success"})
        red = issue(9, ["assigned-deepseek", "status:in-progress"], pr={"state": "open", "ci": "failure"})
        plain = issue(1)
        unlocked = issue(2, extra="\nBağımlılık: #20\n")
        snap = [plain, green, unlocked, red, issue(20, state="closed")]
        data, c = self.by_number(self.run_router(snap))
        self.assertEqual([x["number"] for x in data["candidates"]], [9, 5, 2, 1])
        self.assertEqual(c[5]["lane"], "chatgpt")

    def test_pause_flag_and_control_label(self):
        _, c = self.by_number(self.run_router([issue(1)], "--pause"))
        self.assertEqual(c[1]["reason"], "paused")
        control = {"number": 344, "title": "c", "state": "open", "labels": ["loop:pause"], "body": "", "assignees": []}
        data, c = self.by_number(self.run_router([control, issue(1)]))
        self.assertTrue(data["paused"])
        self.assertEqual(c[1]["reason"], "paused")
        self.assertNotIn(344, c)

    def test_needs_owner_and_not_ready(self):
        snap = [issue(1, ["assigned-deepseek", "status:ready", "loop:needs-owner"]),
                issue(2, ["assigned-deepseek", "status:blocked"])]
        _, c = self.by_number(self.run_router(snap))
        self.assertEqual(c[1]["reason"], "needs-owner")
        self.assertEqual(c[2]["reason"], "not ready")

    def test_missing_labels(self):
        _, c = self.by_number(self.run_router([issue(1, [])]))
        self.assertEqual(c[1]["reason"], "missing labels")

    def test_deterministic_bytes(self):
        snap = [issue(n) for n in (4, 2, 8)] + [issue(3, paths=["adr/a.md"], cls="C")]
        first = self.run_router(snap, "--format", "both").stdout
        second = self.run_router(list(reversed(snap)), "--format", "both").stdout
        self.assertEqual(first, second)
        self.assertIn("decision", first)

    def test_incomplete_page_snapshot(self):
        proc = self.run_router({"items": [issue(1)], "complete": False})
        self.assertEqual(proc.returncode, 2)
        self.assertIn("incomplete page", proc.stderr)
        self.assertEqual(proc.stdout, "")

    def test_bad_snapshot_fails_closed(self):
        proc = self.run_router({"nothing": 1})
        self.assertEqual(proc.returncode, 1)

    def test_bare_list_warns_but_routes(self):
        proc = self.run_router([issue(1)])
        data, by = self.by_number(proc)
        self.assertEqual(by[1]["decision"], "route")
        self.assertIn("no completeness marker", proc.stderr)
        self.assertEqual(len(proc.stderr.strip().splitlines()), 1)

    def test_object_format_routes_without_warning(self):
        proc = self.run_router({"complete": True, "pages": 1, "issues": [issue(1)]})
        data, by = self.by_number(proc)
        self.assertEqual(by[1]["decision"], "route")
        self.assertEqual(proc.stderr, "")

    def test_object_format_complete_false_exits_2(self):
        proc = self.run_router({"complete": False, "pages": 50, "issues": [issue(1)]})
        self.assertEqual(proc.returncode, 2)
        self.assertIn("incomplete page", proc.stderr)
        self.assertEqual(proc.stdout, "")


def raw_row(number, **more):
    row = {"number": number, "title": "t%d" % number, "state": "open", "labels": [], "body": "b"}
    row.update(more)
    return row


class FetchTest(unittest.TestCase):
    def pages(self, table):
        return lambda n: table[n - 1]

    def run_fetch(self, table):
        with tempfile.TemporaryDirectory() as tmp:
            out = os.path.join(tmp, "snap.json")
            err = io.StringIO()
            with contextlib.redirect_stderr(err):
                complete = task_router.fetch("o/r", out, self.pages(table), lambda n: {})
            with open(out, encoding="utf-8") as handle:
                return complete, json.load(handle), err.getvalue()

    def test_paginate_complete(self):
        rows, pages, complete = task_router.paginate(
            self.pages([([raw_row(1), raw_row(2)], True), ([raw_row(3)], False)]), per_page=2)
        self.assertEqual((len(rows), pages, complete), (3, 2, True))

    def test_paginate_short_page_with_more_is_incomplete(self):
        rows, pages, complete = task_router.paginate(
            self.pages([([raw_row(1), raw_row(2)], True), ([raw_row(3)], True)]), per_page=2)
        self.assertEqual((len(rows), pages, complete), (3, 2, False))

    def test_paginate_page_cap_is_incomplete(self):
        rows, pages, complete = task_router.paginate(
            lambda n: ([raw_row(n)], True), per_page=1, max_pages=3)
        self.assertEqual((len(rows), pages, complete), (3, 3, False))

    def test_dedup_first_wins_and_reports(self):
        table = [([raw_row(270, title="first")] + [raw_row(n) for n in range(1, 100)], True),
                 ([raw_row(270, title="second")], False)]
        complete, data, err = self.run_fetch(table)
        self.assertTrue(complete)
        self.assertIn("deduplicated 1", err)
        self.assertEqual((data["complete"], data["pages"]), (True, 2))
        numbers = [i["number"] for i in data["issues"]]
        self.assertEqual(numbers.count(270), 1)
        self.assertEqual(len(numbers), 100)
        self.assertEqual([i for i in data["issues"] if i["number"] == 270][0]["title"], "first")

    def test_short_page_with_more_writes_complete_false(self):
        table = [([raw_row(1)], True)]
        complete, data, err = self.run_fetch(table)
        self.assertFalse(complete)
        self.assertEqual(data["complete"], False)
        self.assertIn("deduplicated 0", err)


if __name__ == "__main__":
    unittest.main()
