#!/usr/bin/env python3
"""Unit tests for ci_fix_run.py. Run: python3 -I .github/scripts/test_ci_fix_run.py"""
import importlib.util
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("ci_fix_run", os.path.join(HERE, "ci_fix_run.py"))
r = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r)

REPO = "o/r"
SHA = "a" * 40
NEW = "c" * 40


class Fake:
    """Fake GitHub. `heads` is a list of head SHAs returned by successive PR reads."""

    def __init__(self, heads=(SHA,), conclusion="failure", comments=(), labels=(),
                 ref="codex/1-x", commit_msg="fix", author="User", fail=None):
        self.heads = list(heads)
        self.conclusion = conclusion
        self.comments = list(comments)
        self.labels = list(labels)
        self.ref = ref
        self.commit_msg = commit_msg
        self.author = author
        self.fail = fail
        self.posted = []
        self.pr_reads = 0

    def read(self, args):
        if self.fail:
            raise RuntimeError(self.fail)
        path = args[-1]
        if path.endswith("/pulls/5"):
            sha = self.heads[min(self.pr_reads, len(self.heads) - 1)]
            self.pr_reads += 1
            return {"number": 5, "state": "open", "head": {"sha": sha, "ref": self.ref,
                    "repo": {"full_name": REPO}}, "labels": [{"name": n} for n in self.labels]}
        if "check-runs" in path:
            return [{"check_runs": [{"name": "build", "status": "completed",
                                     "conclusion": self.conclusion}]}]
        if "/comments" in path:
            return [[{"body": b} for b in self.comments]]
        if "/commits/" in path:
            return {"commit": {"message": self.commit_msg}, "author": {"type": self.author}}
        raise AssertionError(path)

    def post(self, path, body):
        self.posted.append((path, body))


def go(fake, event_head=SHA):
    return r.run(REPO, 5, event_head, read=fake.read, post=fake.post), fake


def marker(kind, sha, rnd):
    return "<!-- loop:v2 actor=claude kind=%s ref=%s round=%d -->\nx" % (kind, sha[:7], rnd)


class Runner(unittest.TestCase):
    def test_red_check_posts_one_fix(self):
        d, f = go(Fake())
        self.assertEqual((d["decision"], d["round"]), ("dispatch_fix", 1))
        self.assertEqual(len(f.posted), 1)
        self.assertIn("kind=ci-fix ref=aaaaaaa round=1", f.posted[0][1])
        self.assertIn(r.FIX_LINE, f.posted[0][1])
        self.assertNotIn("@codex", f.posted[0][1])

    def test_green_gives_none(self):
        d, f = go(Fake(conclusion="success"))
        self.assertEqual(d["reason"], "ci_green")
        self.assertEqual(f.posted, [])

    def test_duplicate_marker_gives_none(self):
        d, f = go(Fake(comments=[marker("ci-fix", SHA, 1)]))
        self.assertEqual(d["reason"], "duplicate")
        self.assertEqual(f.posted, [])

    def test_stale_event_head_gives_none(self):
        d, f = go(Fake(), event_head=NEW)
        self.assertEqual(d["reason"], "stale_head")
        self.assertEqual(f.posted, [])

    def test_head_moves_before_write_gives_none(self):
        d, f = go(Fake(heads=(SHA, NEW)))
        self.assertEqual(d["decision"], "none")
        self.assertEqual(f.posted, [])

    def test_self_event_gives_none(self):
        for kw in ({"commit_msg": "x\n<!-- loop:v2 -->"}, {"author": "Bot"}):
            d, f = go(Fake(**kw))
            self.assertEqual(d["reason"], "self_event")
            self.assertEqual(f.posted, [])

    def test_round_four_stops_with_one_escalate(self):
        old = [marker("ci-fix", "%07d" % i + "0" * 33, i) for i in (1, 2, 3)]
        d, f = go(Fake(comments=old))
        self.assertEqual((d["decision"], d["reason"], d["round"]), ("stop", "fix_round_cap", 4))
        self.assertEqual(len(f.posted), 1)
        self.assertIn("kind=escalate", f.posted[0][1])
        d2, f2 = go(Fake(comments=old + [marker("escalate", SHA, 4)]))
        self.assertEqual(d2["reason"], "duplicate")
        self.assertEqual(f2.posted, [])

    def test_repeated_marker_is_not_a_new_round(self):
        rounds, _ = r.parse_markers([marker("ci-fix", SHA, 1), marker("ci-fix", SHA, 1)])
        self.assertEqual(rounds, 1)

    def test_pause_label_stops(self):
        d, f = go(Fake(labels=["loop:pause"]))
        self.assertEqual((d["decision"], d["reason"]), ("stop", "paused"))
        self.assertEqual(f.posted, [])

    def test_read_error_fails_closed(self):
        d, f = go(Fake(fail="boom"))
        self.assertEqual((d["decision"], d["reason"]), ("stop", "read_error"))
        self.assertEqual(f.posted, [])

    def test_post_error_fails_closed(self):
        fake = Fake()
        fake.post = lambda p, b: (_ for _ in ()).throw(RuntimeError("x"))
        d = r.run(REPO, 5, SHA, read=fake.read, post=fake.post)
        self.assertEqual(d["reason"], "read_error")

    def test_unknown_conclusion_fails_closed(self):
        d, f = go(Fake(conclusion="weird"))
        self.assertEqual(d["decision"], "stop")
        self.assertEqual(f.posted, [])

    def test_claude_branch_is_not_fixed_here(self):
        d, f = go(Fake(ref="claude/x"))
        self.assertEqual(d["decision"], "none")
        self.assertEqual(f.posted, [])

    def test_dry_run_writes_nothing(self):
        fake = Fake()
        d = r.run(REPO, 5, SHA, dry_run=True, read=fake.read, post=fake.post)
        self.assertEqual(d["decision"], "dispatch_fix")
        self.assertEqual(fake.posted, [])


if __name__ == "__main__":
    unittest.main()
