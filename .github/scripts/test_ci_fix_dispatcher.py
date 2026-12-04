#!/usr/bin/env python3
"""Unit tests for ci_fix_dispatcher.py. Run: python3 -I .github/scripts/test_ci_fix_dispatcher.py"""
import copy
import importlib.util
import io
import json
import os
import sys
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("ci_fix_dispatcher", os.path.join(HERE, "ci_fix_dispatcher.py"))
d = importlib.util.module_from_spec(spec)
spec.loader.exec_module(d)

SHA = "a" * 40
OTHER = "b" * 40


def state(**kw):
    s = {
        "head_sha": SHA,
        "event_head_sha": SHA,
        "checks": [
            {"name": "build", "status": "completed", "conclusion": "failure"},
            {"name": "lint", "status": "completed", "conclusion": "success"},
        ],
        "fix_round": 0,
        "labels": [],
        "paused": False,
        "guard_error": False,
        "self_event": False,
        "markers_for_head": [],
    }
    s.update(kw)
    return s


class Classify(unittest.TestCase):
    def test_red_gives_one_fix(self):
        r = d.classify(state())
        self.assertEqual((r["decision"], r["reason"], r["round"]), ("dispatch_fix", "ci_fix", 1))
        self.assertEqual(r["failed_checks"], ["build"])
        self.assertEqual(r["idempotency_key"], "pr:aaaaaaa:ci-fix:1")

    def test_rounds_two_and_three(self):
        self.assertEqual(d.classify(state(fix_round=1))["round"], 2)
        self.assertEqual(d.classify(state(fix_round=2))["round"], 3)

    def test_duplicate_event_and_watchdog_race(self):
        r = d.classify(state(markers_for_head=["ci-fix"]))
        self.assertEqual((r["decision"], r["reason"]), ("none", "duplicate"))

    def test_stale_head(self):
        r = d.classify(state(event_head_sha=OTHER))
        self.assertEqual((r["decision"], r["reason"]), ("none", "stale_head"))

    def test_self_event(self):
        r = d.classify(state(self_event=True))
        self.assertEqual((r["decision"], r["reason"]), ("none", "self_event"))

    def test_round_four_stops(self):
        r = d.classify(state(fix_round=3))
        self.assertEqual((r["decision"], r["reason"]), ("stop", "fix_round_cap"))

    def test_cap_escalate_once(self):
        r = d.classify(state(fix_round=3, markers_for_head=["escalate"]))
        self.assertEqual((r["decision"], r["reason"]), ("none", "duplicate"))

    def test_pause_fails_closed(self):
        for kw in ({"paused": True}, {"labels": ["loop:pause"]}, {"labels": ["loop:needs-owner"]}):
            r = d.classify(state(**kw))
            self.assertEqual((r["decision"], r["reason"]), ("stop", "paused"))

    def test_guard_error_fails_closed(self):
        r = d.classify(state(guard_error=True))
        self.assertEqual((r["decision"], r["reason"]), ("stop", "read_error"))

    def test_unknown_state_fails_closed(self):
        bad = [None, [], {}, state(head_sha="xyz"), state(fix_round=-1), state(fix_round=True),
               state(labels="loop:pause"), state(paused="no"),
               state(checks=[{"name": "x", "status": "weird", "conclusion": None}]),
               state(checks=[{"name": "x", "status": "completed", "conclusion": None}]),
               state(checks=[{"name": "x", "status": "completed", "conclusion": "mystery"}])]
        for s in bad:
            r = d.classify(s)
            self.assertEqual((r["decision"], r["reason"]), ("stop", "read_error"), s)
        s = state()
        del s["checks"]
        self.assertEqual(d.classify(s)["decision"], "stop")

    def test_pending_and_cancelled_give_none(self):
        for chk in ({"name": "t", "status": "in_progress", "conclusion": None},
                    {"name": "t", "status": "completed", "conclusion": "cancelled"}):
            s = state()
            s["checks"].append(chk)
            r = d.classify(s)
            self.assertEqual((r["decision"], r["reason"]), ("none", "ci_pending"))

    def test_green_and_empty_give_none(self):
        s = state(checks=[{"name": "a", "status": "completed", "conclusion": "success"}])
        self.assertEqual(d.classify(s)["reason"], "ci_green")
        self.assertEqual(d.classify(state(checks=[]))["reason"], "ci_green")

    def test_pause_beats_stale(self):
        r = d.classify(state(paused=True, event_head_sha=OTHER))
        self.assertEqual(r["decision"], "stop")

    def test_input_not_mutated(self):
        s = state()
        c = copy.deepcopy(s)
        d.classify(s)
        self.assertEqual(s, c)


class Main(unittest.TestCase):
    def run_main(self, text):
        old_in, old_out = sys.stdin, sys.stdout
        sys.stdin, sys.stdout = io.StringIO(text), io.StringIO()
        try:
            rc = d.main()
            return rc, json.loads(sys.stdout.getvalue())
        finally:
            sys.stdin, sys.stdout = old_in, old_out

    def test_main_ok(self):
        rc, out = self.run_main(json.dumps(state()))
        self.assertEqual((rc, out["decision"]), (0, "dispatch_fix"))

    def test_main_bad_json(self):
        rc, out = self.run_main("{not json")
        self.assertEqual((rc, out["decision"], out["reason"]), (0, "stop", "read_error"))


if __name__ == "__main__":
    unittest.main()
