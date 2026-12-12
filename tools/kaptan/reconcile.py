"""Recover interrupted coding preflights without restarting them."""
import json
import hashlib
import os
import re
import subprocess
import sys
import importlib.util
from pathlib import Path

# Isolated Python (-I) does not add the script directory to sys.path.
# Load only the trusted sibling by absolute path; do not reopen ambient imports.
_lease_spec = importlib.util.spec_from_file_location(
    "coding_leases", Path(__file__).resolve().with_name("leases.py")
)
leases = importlib.util.module_from_spec(_lease_spec)
_lease_spec.loader.exec_module(leases)

MARKER = re.compile(r"<!-- coding-lease:v1 run=([1-9][0-9]*) issue=([1-9][0-9]*) -->")
WORKFLOW = ".github/workflows/deepseek-agent.yml"
OWNERS = {"assigned-deepseek": "deepseek", "assigned-kaptan": "kaptan"}


def marker(issue, comments):
    if not isinstance(comments, list):
        return None
    found = []
    for comment in comments:
        if not isinstance(comment, dict) or (comment.get("user") or {}).get("login") != "github-actions[bot]":
            continue
        match = MARKER.search(comment.get("body") or "")
        if match and int(match[2]) == issue:
            if type(comment.get("id")) is not int:
                return None
            found.append((comment["id"], int(match[1])))
    return max(found)[1] if found else None


def evaluate(issue, comments, run, prs):
    try:
        number = issue["number"]
        labels = [label["name"] for label in issue["labels"]]
        owners = [label for label in labels if label.startswith("assigned-")]
        if (type(number) is not int or number <= 0 or issue["state"] != "open" or "pull_request" in issue
                or len(owners) != 1 or owners[0] not in OWNERS
                or [x for x in labels if x.startswith("status:")] != ["status:in-progress"]
                or {"loop:pause", "loop:needs-owner"}.intersection(labels)):
            return None
        run_id = marker(number, comments)
        if (run_id is None or run["id"] != run_id or run["status"] != "completed"
                or run["path"].split("@", 1)[0] != WORKFLOW):
            return None
        if not isinstance(prs, list):
            return None
        branch = OWNERS[owners[0]] + "/issue-" + str(number)
        repo = issue["repository_url"].removeprefix("https://api.github.com/repos/")
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
            return None
        matching = [pr for pr in prs if pr["state"] == "open" and pr["head"]["ref"] == branch
                    and pr["head"]["repo"]["full_name"] == repo]
        if len(matching) > 1:
            return None
        return "status:review" if matching else "status:blocked"
    except (KeyError, TypeError, ValueError, AttributeError):
        return None


def gh(*args):
    result = subprocess.run(["gh", *args], capture_output=True, text=True, check=True)
    return json.loads(result.stdout) if result.stdout.strip() else None


def pages(path):
    batches = gh("api", "--paginate", "--slurp", path)
    if not isinstance(batches, list) or any(not isinstance(batch, list) for batch in batches):
        raise ValueError("invalid collection")
    return [item for batch in batches for item in batch]


def recovery_candidate(issue, run_id, registry, pickup_run):
    if type(pickup_run) is not int or pickup_run <= 0 or not isinstance(registry, list):
        raise ValueError("invalid recovery state")
    entries = [leases.normalize(x) for x in registry]
    previous = [x for x in entries if x["issue"] == issue["number"] and x["run_id"] == run_id]
    if len(previous) != 1 or not isinstance(issue.get("body"), str):
        raise ValueError("previous reservation unavailable")
    old = previous[0]
    owners = [x["name"] for x in issue["labels"] if x["name"].startswith("assigned-")]
    if len(owners) != 1 or owners[0] not in OWNERS or old["branch"] != OWNERS[owners[0]] + "/issue-" + str(issue["number"]):
        raise ValueError("owner changed")
    candidate = {**old, "run_id": pickup_run, "body_sha": hashlib.sha256(issue["body"].encode()).hexdigest()}
    return candidate, old


def main():
    repo = os.environ.get("GH_REPO", "")
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
        raise ValueError("invalid repository")
    run_env = os.environ.get("GITHUB_RUN_ID", "")
    if not re.fullmatch(r"[1-9][0-9]*", run_env):
        raise ValueError("invalid run")
    registry = leases.GitHub(repo, os.environ.get("GH_TOKEN"))
    base = "repos/" + repo + "/"
    control = gh("api", base + "issues/344")
    if any(x["name"] == "loop:pause" for x in control["labels"]):
        return
    issues = pages(base + "issues?state=open&labels=status%3Ain-progress&per_page=100")
    for issue in issues:
        try:
            number = issue["number"]
            if type(number) is not int or number <= 0 or "pull_request" in issue:
                continue
            comments = pages(base + f"issues/{number}/comments?per_page=100")
            run_id = marker(number, comments)
            if run_id is None:
                continue
            run = gh("api", base + f"actions/runs/{run_id}")
            prs = pages(base + "pulls?state=open&per_page=100")
            status = evaluate(issue, comments, run, prs)
            if status is None:
                continue
            state, _ = registry.read_registry()
            candidate, old = recovery_candidate(issue, run_id, state, int(run_env))
            # The old completed lease must still exist in the same CAS read used to acquire.
            registry.acquire(candidate, required_entry=old)
            # Re-read the issue immediately before mutation; unexpected changes fail closed.
            current = gh("api", base + f"issues/{number}")
            comments = pages(base + f"issues/{number}/comments?per_page=100")
            run = gh("api", base + f"actions/runs/{run_id}")
            prs = pages(base + "pulls?state=open&per_page=100")
            current_candidate, _ = recovery_candidate(current, run_id, [old], int(run_env))
            control = gh("api", base + "issues/344")
            if (any(x["name"] == "loop:pause" for x in control["labels"])
                    or current_candidate != candidate or marker(number, comments) != run_id
                    or evaluate(current, comments, run, prs) != status):
                continue
            if status == "status:blocked":
                actor = next(x["name"].removeprefix("assigned-") for x in current["labels"] if x["name"] in OWNERS)
                marker_text = f"<!-- coding-recovery:v1 run={run_id} issue={number} -->"
                text = (f"<!-- loop:v2 actor={actor} kind=escalate ref=none round=1 -->\n{marker_text}\n"
                        f"Coding run {run_id} completed without an open task PR. "
                        f"Review [the run](https://github.com/{repo}/actions/runs/{run_id}) before another attempt.")
                if not any((c.get("user") or {}).get("login") == "github-actions[bot]" and marker_text in (c.get("body") or "") for c in comments):
                    subprocess.run(["gh", "issue", "comment", str(number), "--repo", repo, "--body", text], check=True, capture_output=True, text=True)
            subprocess.run(["gh", "issue", "edit", str(number), "--repo", repo, "--remove-label", "status:in-progress", "--add-label", status], check=True, capture_output=True, text=True)
        except (KeyError, TypeError, ValueError, subprocess.CalledProcessError, leases.APIError, OSError):
            continue


if __name__ == "__main__":
    try:
        main()
    except (KeyError, TypeError, ValueError, subprocess.CalledProcessError):
        print("Recovery could not verify live state.", file=sys.stderr)
        sys.exit(1)

