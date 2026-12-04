#!/usr/bin/env python3
"""Pure classifier for the CI fix dispatcher (P0-2, issue #1034; ADR-0018).

Entry point: main() reads one state JSON object from stdin and prints one decision JSON object.
  python3 -I .github/scripts/ci_fix_dispatcher.py < state.json

No network, no GitHub calls, no workflow wiring. The caller reads live state and acts on the decision.

State fields (all required; a missing or wrong-typed field fails closed to stop/read_error):
  head_sha        string, 40 hex. Live PR head.
  event_head_sha  string, 40 hex. Head SHA that the CI event is about.
  checks          list of {name, status, conclusion}. status: queued|in_progress|completed.
                  conclusion: string or null.
  fix_round       int >= 0. Count of fix rounds already requested on this PR (ci-fix markers).
  labels          list of strings (live labels of the PR and issue).
  paused          bool. #344 or item pause, or loop:needs-owner (task_record.paused).
  guard_error     bool. A guard or live read failed.
  self_event      bool. The event was caused by the loop's own marker, push or label change.
  markers_for_head list of strings. Marker kinds already written for this head SHA
                  (for example "ci-fix", "escalate").

Decision: {decision, reason, round, idempotency_key, failed_checks}
  decision: dispatch_fix | none | stop
  reason: a dispatch_reason code of loop-v3-veri-sozlesmesi.md, plus three local codes that the
          contract list does not have yet: ci_green, ci_pending, self_event.

Rules:
  1. Unknown or malformed state, guard error: stop, read_error.
  2. Pause label or paused flag: stop, paused.
  3. Event head differs from live head: none, stale_head.
  4. Self event: none, self_event.
  5. A ci-fix marker already exists for this head (or escalate when at the cap): none, duplicate.
  6. Pending check, or a cancelled check: none, ci_pending.
  7. No red check: none, ci_green.
  8. Three fix rounds done and a red check: stop, fix_round_cap (one escalate per head).
  9. Otherwise: dispatch_fix, ci_fix, round = fix_round + 1.
"""
import json
import re
import sys

MAX_ROUNDS = 3
PAUSE_LABELS = ("loop:pause", "loop:needs-owner")
RED = ("failure", "timed_out", "startup_failure", "action_required")
GREEN = ("success", "skipped", "neutral")
SHA_RE = re.compile(r"^[0-9a-f]{40}$")


def _decision(decision, reason, state=None, round_=None, failed=None):
    key = None
    if decision == "dispatch_fix" and state is not None:
        key = "%s:%s:ci-fix:%d" % (
            state.get("issue_key", "pr"), state["head_sha"][:7], round_
        )
    return {
        "decision": decision,
        "reason": reason,
        "round": round_,
        "idempotency_key": key,
        "failed_checks": failed or [],
    }


def _stop(reason="read_error"):
    return _decision("stop", reason)


def _valid(state):
    if not isinstance(state, dict):
        return False
    for key in ("head_sha", "event_head_sha"):
        v = state.get(key)
        if not isinstance(v, str) or not SHA_RE.match(v):
            return False
    for key in ("paused", "guard_error", "self_event"):
        if not isinstance(state.get(key), bool):
            return False
    fr = state.get("fix_round")
    if not isinstance(fr, int) or isinstance(fr, bool) or fr < 0:
        return False
    for key in ("labels", "markers_for_head"):
        v = state.get(key)
        if not isinstance(v, list) or not all(isinstance(x, str) for x in v):
            return False
    checks = state.get("checks")
    if not isinstance(checks, list):
        return False
    for c in checks:
        if not isinstance(c, dict) or not isinstance(c.get("name"), str):
            return False
        if c.get("status") not in ("queued", "in_progress", "completed"):
            return False
        concl = c.get("conclusion")
        if concl is not None and not isinstance(concl, str):
            return False
        if c["status"] == "completed" and concl is None:
            return False
    return True


def classify(state):
    """Return one decision dict for the state. Never raises; any error is stop/read_error."""
    try:
        if not _valid(state):
            return _stop()
        if state["guard_error"]:
            return _stop()
        if state["paused"] or any(l in PAUSE_LABELS for l in state["labels"]):
            return _stop("paused")
        if state["event_head_sha"] != state["head_sha"]:
            return _decision("none", "stale_head")
        if state["self_event"]:
            return _decision("none", "self_event")
        markers = state["markers_for_head"]
        rounds_done = state["fix_round"]
        at_cap = rounds_done >= MAX_ROUNDS
        if "ci-fix" in markers or (at_cap and "escalate" in markers):
            return _decision("none", "duplicate")

        red = []
        waiting = False
        for c in state["checks"]:
            if c["status"] != "completed":
                waiting = True
                continue
            concl = c["conclusion"]
            if concl in RED:
                red.append(c["name"])
            elif concl == "cancelled":
                waiting = True
            elif concl not in GREEN:
                return _stop()  # unknown conclusion: fail closed
        if waiting:
            return _decision("none", "ci_pending")
        if not red:
            return _decision("none", "ci_green")
        red = sorted(set(red))
        if at_cap:
            return _decision("stop", "fix_round_cap", round_=rounds_done + 1, failed=red)
        return _decision("dispatch_fix", "ci_fix", state, rounds_done + 1, red)
    except Exception:
        return _stop()


def main():
    try:
        state = json.load(sys.stdin)
    except Exception:
        state = None
    print(json.dumps(classify(state), sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
