#!/usr/bin/env python3
"""Read an independent, exact-head owner review from GitHub.

This script must run from the trusted base branch, never the PR checkout.
An approval is a formal APPROVED review with body /c-review <full head SHA>.
An ordinary comment, label, self-review or stale review is not an approval.
"""
import json
import os
import re
import subprocess
import sys
import urllib.request

SHA = re.compile(r"[0-9a-f]{40}")
REPO = re.compile(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+")
DECISIONS = {"APPROVED", "CHANGES_REQUESTED", "DISMISSED"}


def approved(pr, reviews, repo, number, head, base_ref, repository_id):
    """Only the repository owner's latest substantive review can approve."""
    base = pr["base"]
    owner = base["repo"]["owner"]
    if (
        pr["number"] != number
        or pr["state"] != "open"
        or base["repo"]["id"] != repository_id
        or base["repo"]["full_name"].lower() != repo.lower()
        or base["ref"] != base_ref
        or pr["head"]["sha"] != head
        or not SHA.fullmatch(head)
        or owner["type"] != "User"
        or owner["id"] == pr["user"]["id"]
    ):
        return False

    decisions = [
        review for review in reviews
        if review.get("user")
        and review["user"].get("id") == owner["id"]
        and review["user"].get("type") == "User"
        and review.get("state") in DECISIONS
    ]
    if not decisions:
        return False
    # GitHub's review endpoint returns reviews in chronological order.
    latest = decisions[-1]
    return (
        latest.get("state") == "APPROVED"
        and latest.get("author_association") == "OWNER"
        and latest.get("commit_id") == head
        and (latest.get("body") or "").strip() == f"/c-review {head}"
    )


def read_api(path, token):
    request = urllib.request.Request(
        "https://api.github.com" + path,
        headers={
            "Authorization": "Bearer " + token,
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "gristora-owner-review-gate",
        },
    )
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.load(response)


def review_pages(path, token):
    reviews = []
    for page in range(1, 101):
        batch = read_api(f"{path}/reviews?per_page=100&page={page}", token)
        if not isinstance(batch, list):
            raise ValueError("Invalid review response")
        reviews.extend(batch)
        if len(batch) < 100:
            return reviews
    raise ValueError("Review pagination limit reached")


def main():
    try:
        repo = os.environ["GITHUB_REPOSITORY"]
        if not REPO.fullmatch(repo):
            raise ValueError("Invalid repository")
        with open(os.environ["GITHUB_EVENT_PATH"], encoding="utf-8") as handle:
            event = json.load(handle)
        pr_event = event["pull_request"]
        number = pr_event["number"]
        if type(number) is not int or number <= 0:
            raise ValueError("Invalid PR number")
        head = subprocess.run(
            ["git", "rev-parse", "HEAD"], check=True, capture_output=True, text=True
        ).stdout.strip()
        if head != pr_event["head"]["sha"]:
            return 1
        path = f"/repos/{repo}/pulls/{number}"
        token = os.environ["GH_TOKEN"]
        pr = read_api(path, token)
        reviews = review_pages(path, token)
        # Check again after pagination so a changed head cannot use an old review.
        current = read_api(path, token)
        if pr["head"]["sha"] != current["head"]["sha"]:
            return 1
        if approved(
            current, reviews, repo, number, head, pr_event["base"]["ref"],
            event["repository"]["id"]
        ):
            print("Independent repository-owner review matches the exact PR head.")
            return 0
    except (OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        # Do not print credentials or API response content.
        print("Owner review could not be verified.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
