#!/usr/bin/env python3
"""Bring a pull request branch up to its base branch, only when it is safe.

Steps:
  1. Fetch the base and the branch.
  2. Classify the branch with branch_sync_check.classify (no git write yet).
  3. Stop with exit 1 and name the files when the status is not clean.
  4. Merge the base into the branch with a merge commit (no rebase, no force).
  5. Push with a lease on the expected head. A concurrent push makes the push fail.

It never pushes to the base branch, never resolves a conflict and never
force-pushes. Exit codes: 0 synced or already up to date, 1 refused (not clean),
2 input or git error.

Usage: python3 -I .github/scripts/branch_sync.py --branch NAME --expected-head SHA
       [--base origin/main] [--remote origin] [--dry-run]
"""

import argparse
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import branch_sync_check  # noqa: E402

MIGRATION_DIR = "sunucu/migrations/"


class GitError(RuntimeError):
    pass


def git(args, cwd=None, check=True):
    result = subprocess.run(
        ["git"] + args, cwd=cwd, capture_output=True, text=True
    )
    if check and result.returncode != 0:
        raise GitError("git %s failed: %s" % (" ".join(args), result.stderr.strip()))
    return result


def changed_paths(cwd, a, b):
    out = git(["diff", "--name-only", a, b], cwd=cwd).stdout
    return [line for line in out.split("\n") if line.strip()]


def migration_files(cwd, ref):
    out = git(["ls-tree", "-r", "--name-only", ref, "--", MIGRATION_DIR], cwd=cwd).stdout
    return [line for line in out.split("\n") if line.strip()]


def sync(cwd, branch, expected_head, base, remote, dry_run):
    git(["fetch", "--quiet", remote, branch], cwd=cwd)
    head = git(["rev-parse", "FETCH_HEAD"], cwd=cwd).stdout.strip()
    if head != expected_head:
        raise GitError("head moved: expected %s, found %s" % (expected_head, head))
    git(["fetch", "--quiet", remote, "main"], cwd=cwd)
    base_sha = git(["rev-parse", base], cwd=cwd).stdout.strip()
    merge_base = git(["merge-base", head, base_sha], cwd=cwd).stdout.strip()

    if merge_base == base_sha:
        return {"status": "up_to_date", "pushed": False}

    pr_paths = changed_paths(cwd, merge_base, head)
    main_paths = changed_paths(cwd, merge_base, base_sha)
    migrations = migration_files(cwd, head) + migration_files(cwd, base_sha)
    result = branch_sync_check.classify(pr_paths, main_paths, sorted(set(migrations)))
    if result["status"] != branch_sync_check.CLEAN:
        return {"status": "refused", "reason": result, "pushed": False}
    if dry_run:
        return {"status": "would_sync", "pushed": False}

    git(["checkout", "--quiet", "-B", "sync-" + branch, head], cwd=cwd)
    merged = git(
        [
            "-c", "user.name=branch-sync",
            "-c", "user.email=branch-sync@users.noreply.github.com",
            "merge", "--no-ff", "--no-edit", base_sha,
        ],
        cwd=cwd,
        check=False,
    )
    if merged.returncode != 0:
        unmerged = git(
            ["diff", "--name-only", "--diff-filter=U"], cwd=cwd, check=False
        ).stdout.split("\n")
        git(["merge", "--abort"], cwd=cwd, check=False)
        files = sorted(line for line in unmerged if line.strip())
        if not files:
            raise GitError("merge failed without conflicts: %s" % merged.stderr.strip())
        return {
            "status": "refused",
            "reason": {"status": "conflict", "files": files, "numbers": []},
            "pushed": False,
        }
    new_head = git(["rev-parse", "HEAD"], cwd=cwd).stdout.strip()
    git(
        [
            "push",
            "--quiet",
            "--force-with-lease=%s:%s" % (branch, head),
            remote,
            "HEAD:refs/heads/%s" % branch,
        ],
        cwd=cwd,
    )
    return {"status": "synced", "from": head, "to": new_head, "pushed": True}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--branch", required=True)
    parser.add_argument("--expected-head", required=True)
    parser.add_argument("--base", default="origin/main")
    parser.add_argument("--remote", default="origin")
    parser.add_argument("--repo", default=".")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    if len(args.expected_head) != 40:
        print("branch-sync: expected-head must be a full 40-character SHA", file=sys.stderr)
        return 2
    try:
        result = sync(
            args.repo, args.branch, args.expected_head, args.base, args.remote, args.dry_run
        )
    except GitError as error:
        print("branch-sync: %s" % error, file=sys.stderr)
        return 2
    print(json.dumps(result, sort_keys=True))
    return 0 if result["status"] in ("synced", "up_to_date", "would_sync") else 1


if __name__ == "__main__":
    sys.exit(main())
