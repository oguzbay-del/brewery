#!/usr/bin/env python3
"""Pick pull requests for the automatic provider peer review (owner decision, 2026-12-12).

The picker only chooses PRs and dispatches the trusted workflow provider-peer-review.yml,
once for each PR head. That workflow keeps every check of issue 1500 (opposite provider,
stop labels, quiet time, reservation, comment-only result). This file never calls a provider.

Eligible PR: open, not draft, same repository, branch deepseek/issue-N or kaptan/issue-N,
no stop label, all checks on the current head finished and green (the checks in
SOFT_CHECKS may be missing or not finished), and no earlier review marker for this head.
"""
import json
import os
import re
import subprocess
import sys

BRANCH = re.compile(r"(?:deepseek|kaptan)/issue-([1-9][0-9]*)")
STOP_LABELS = {"loop:pause", "loop:needs-owner", "status:blocked"}
# Preview and report-mode checks that do not decide eligibility.
SOFT_CHECKS = ("Cloudflare Pages", "iPad visual report")
MARKER = "<!-- provider-review head="
MAX_PER_RUN = int(os.environ.get("PEER_REVIEW_MAX", "10"))


def checks_green(runs):
    """True when every hard check is finished and green, and at least one hard check exists."""
    hard = [r for r in runs if not r["name"].startswith(SOFT_CHECKS)]
    if not hard:
        return False
    return all(r.get("status") == "completed" and r.get("conclusion") in {"success", "skipped", "neutral"} for r in hard)


def already_reviewed(comments, head):
    needle = MARKER + head
    return any(needle in (c.get("body") or "") for c in comments)


def eligible(pr, runs, comments, repo):
    if pr.get("draft") or pr["state"] != "open":
        return False
    if pr["head"]["repo"] is None or pr["head"]["repo"]["full_name"] != repo:
        return False
    if not BRANCH.fullmatch(pr["head"]["ref"]):
        return False
    if STOP_LABELS & {label["name"] for label in pr["labels"]}:
        return False
    return checks_green(runs) and not already_reviewed(comments, pr["head"]["sha"])


def gh(path, *args):
    out = subprocess.run(["gh", "api", *args, path], check=True, capture_output=True, text=True).stdout
    return json.loads(out)


def pages(path):
    result, page = [], 1
    while True:
        batch = gh(path + ("&" if "?" in path else "?") + "per_page=100&page=" + str(page))
        result.extend(batch)
        if len(batch) < 100:
            return result
        page += 1


def main():
    repo = os.environ["GH_REPO"]
    control = os.environ.get("LOOP_CONTROL_ISSUE", "344")
    if "loop:pause" in [label["name"] for label in gh("repos/%s/issues/%s" % (repo, control))["labels"]]:
        print("loop:pause is set. No peer review.")
        return 0
    picked = []
    for pr in sorted(pages("repos/%s/pulls?state=open" % repo), key=lambda p: p["number"]):
        if len(picked) >= MAX_PER_RUN:
            break
        if pr.get("draft") or not BRANCH.fullmatch(pr["head"]["ref"]):
            continue
        sha = pr["head"]["sha"]
        runs = gh("repos/%s/commits/%s/check-runs?per_page=100" % (repo, sha))["check_runs"]
        comments = pages("repos/%s/issues/%d/comments" % (repo, pr["number"]))
        if eligible(pr, runs, comments, repo):
            picked.append((pr["number"], sha))
    for number, sha in picked:
        print("Dispatch peer review: PR %d head %s" % (number, sha))
        subprocess.run(["gh", "api", "-X", "POST", "repos/%s/actions/workflows/provider-peer-review.yml/dispatches" % repo,
                        "-f", "ref=main", "-f", "inputs[pr_number]=%d" % number, "-f", "inputs[expected_head]=%s" % sha],
                       check=True)
    print("Dispatched %d of at most %d." % (len(picked), MAX_PER_RUN))
    return 0


if __name__ == "__main__":
    sys.exit(main())
