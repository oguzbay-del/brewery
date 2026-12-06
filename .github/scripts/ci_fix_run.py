#!/usr/bin/env python3
"""Live runner for the CI fix dispatcher (P0-2, issue #1034; ADR-0018).

It reads live GitHub state, calls ci_fix_dispatcher.classify and writes at most one
ci-fix comment (or one escalate comment at the round cap) for one PR head SHA.

Usage (workflow): python3 -I .github/scripts/ci_fix_run.py --repo OWNER/NAME \
    --pr N --event-head SHA [--dry-run]
It needs the gh CLI with a GITHUB_TOKEN. It never checks out PR code, never merges,
never uses a secret other than the workflow token and never changes labels.

Fail closed: any read error gives decision stop/read_error and writes nothing.
"""
import argparse
import importlib.util
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location(
    "ci_fix_dispatcher", os.path.join(HERE, "ci_fix_dispatcher.py")
)
dispatcher = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(dispatcher)

MARKER_RE = re.compile(
    r"^<!-- loop:v2 actor=(\w+) kind=([\w-]+) ref=([0-9a-f]{7}|none) round=(\d+) -->"
)
# Only branches of agents whose PRs Claude does not fix itself (README 6.4).
FIXABLE_PREFIXES = ("codex/", "chatgpt/", "deepseek/", "copilot/")
FIX_LINE = "Fix the CI failures on this PR. Push to this branch."


def parse_markers(comments):
    """Return (fix_round, kinds_by_ref) from comment bodies. Round = count of ci-fix markers
    with distinct (ref, round) pairs; a repeated marker never adds a round."""
    pairs = set()
    by_ref = {}
    for body in comments:
        match = MARKER_RE.match(body or "")
        if not match:
            continue
        _actor, kind, ref, round_ = match.groups()
        by_ref.setdefault(ref, set()).add(kind)
        if kind == "ci-fix":
            pairs.add((ref, int(round_)))
    return len(pairs), by_ref


def marker(kind, head_sha, round_):
    return "<!-- loop:v2 actor=claude kind=%s ref=%s round=%d -->" % (kind, head_sha[:7], round_)


def build_state(pr, runs, comments, labels, event_head, self_event, guard_error=False):
    """Build the classifier state from already-read API objects."""
    head = pr["head"]["sha"]
    fix_round, by_ref = parse_markers(comments)
    checks = [
        {"name": r.get("name"), "status": r.get("status"), "conclusion": r.get("conclusion")}
        for r in runs
    ]
    return {
        "head_sha": head,
        "event_head_sha": event_head,
        "checks": checks,
        "fix_round": fix_round,
        "labels": sorted(labels),
        "paused": False,
        "guard_error": guard_error,
        "self_event": self_event,
        "markers_for_head": sorted(by_ref.get(head[:7], set())),
        "issue_key": "pr-%d" % pr["number"],
    }


def is_self_event(head_commit):
    """The push that made this head came from the loop when the commit message holds a loop:v2
    marker or the author is a bot. Unknown commit data counts as self event (fail closed)."""
    try:
        message = head_commit["commit"]["message"]
        author_type = (head_commit.get("author") or {}).get("type")
    except (KeyError, TypeError):
        return True
    return "loop:v2" in message or author_type == "Bot"


def comment_body(decision, head_sha):
    if decision["decision"] == "dispatch_fix":
        names = ", ".join(decision["failed_checks"])
        return "\n".join([
            marker("ci-fix", head_sha, decision["round"]),
            "CI is red on head %s. Failed checks: %s." % (head_sha[:7], names),
            "Fix round %d of %d." % (decision["round"], dispatcher.MAX_ROUNDS),
            "",
            FIX_LINE,
        ])
    return "\n".join([
        marker("escalate", head_sha, decision["round"]),
        "CI is still red after %d fix rounds. Failed checks: %s."
        % (dispatcher.MAX_ROUNDS, ", ".join(decision["failed_checks"])),
        "No more automatic fixes. Claude or the owner must take this PR.",
    ])


def gh_json(args):
    out = subprocess.run(["gh", "api", *args], check=True, capture_output=True, text=True).stdout
    return json.loads(out)


def gh_post(path, body):
    subprocess.run(
        ["gh", "api", "-X", "POST", path, "-f", "body=" + body],
        check=True, capture_output=True, text=True,
    )


def run(repo, number, event_head, dry_run=False, read=gh_json, post=gh_post):
    """Return the final decision dict. `read` and `post` are injectable for tests."""

    def read_state():
        pr = read(["repos/%s/pulls/%d" % (repo, number)])
        head = pr["head"]["sha"]
        runs = read(["--paginate", "--slurp", "repos/%s/commits/%s/check-runs?per_page=100" % (repo, head)])
        runs = [r for page in runs for r in page["check_runs"]]
        comments = read(["--paginate", "--slurp", "repos/%s/issues/%d/comments?per_page=100" % (repo, number)])
        comments = [c["body"] for page in comments for c in page]
        labels = [l["name"] for l in pr.get("labels", [])]
        commit = read(["repos/%s/commits/%s" % (repo, head)])
        return pr, build_state(pr, runs, comments, labels, event_head, is_self_event(commit))

    try:
        pr, state = read_state()
        if state["head_sha"] != pr["head"]["sha"] or pr["state"] != "open":
            return dispatcher._stop()
        if pr["head"]["repo"] is None or pr["head"]["repo"]["full_name"] != repo:
            return dispatcher._stop()
        if not pr["head"]["ref"].startswith(FIXABLE_PREFIXES):
            return dispatcher._decision("none", "owner_mismatch")
    except Exception:
        return dispatcher._stop()

    decision = dispatcher.classify(state)
    if decision["decision"] == "none" or (
        decision["decision"] == "stop" and decision["reason"] != "fix_round_cap"
    ):
        return decision
    if dry_run:
        return decision

    # Re-read right before the write: a push or a second run may have changed the state.
    try:
        _pr2, state2 = read_state()
    except Exception:
        return dispatcher._stop()
    again = dispatcher.classify(state2)
    if again["decision"] != decision["decision"] or state2["head_sha"] != state["head_sha"]:
        return dispatcher._decision("none", "duplicate")
    try:
        post("repos/%s/issues/%d/comments" % (repo, number), comment_body(decision, state["head_sha"]))
    except Exception:
        return dispatcher._stop()
    return decision


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--repo", required=True)
    parser.add_argument("--pr", type=int, required=True)
    parser.add_argument("--event-head", required=True)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    decision = run(args.repo, args.pr, args.event_head, args.dry_run)
    print(json.dumps(decision, sort_keys=True))
    return 0


if __name__ == "__main__":
    sys.exit(main())
