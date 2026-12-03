#!/usr/bin/env python3
"""Reject a pull request that adds or modifies a tracked file to 0 bytes (#735).

The guard compares the pull request head with the merge base of the current base
branch and the head, as dependency-guard.py does. It reads only Git objects, so it
does not depend on the working tree. A deleted path is not checked. A symbolic
link and a submodule are not checked. Only the placeholder names in EMPTY_ALLOWED
can be empty.

Usage: python3 -I .github/scripts/empty-file-guard.py check --base-ref main
       python3 -I .github/scripts/empty-file-guard.py check --base <rev> --head <rev>
"""
import argparse
import os
import subprocess
import sys

EMPTY_ALLOWED = {".gitkeep"}
REGULAR_MODES = {"100644", "100755"}


def git(repo, *args, data=None):
    return subprocess.run(["git", "-C", repo, *args], check=True,
                          capture_output=True, input=data).stdout


def empty_blob_id(repo):
    """Return the object ID of an empty blob for the hash algorithm of the repository."""
    return git(repo, "hash-object", "-t", "blob", "--stdin", data=b"").decode().strip()


def empty_files(repo, base, head):
    """Return the sorted paths that are added or modified to 0 bytes from base to head."""
    empty = empty_blob_id(repo)
    raw = git(repo, "diff", "--raw", "--no-renames", "--diff-filter=AM", "--no-abbrev",
              "-z", base, head, "--").split(b"\0")
    found = []
    i = 0
    while i + 1 < len(raw):
        meta, path = raw[i].decode(), raw[i + 1].decode("utf-8", errors="surrogateescape")
        i += 2
        # Example of meta: ":100644 100644 <old id> <new id> M"
        _old_mode, new_mode, _old_id, new_id, _status = meta.lstrip(":").split()
        if new_mode not in REGULAR_MODES or new_id != empty:
            continue
        if os.path.basename(path) in EMPTY_ALLOWED:
            continue
        found.append(path)
    return sorted(found)


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["check"])
    parser.add_argument("--base-ref", help="Base branch name; the guard uses the merge base with HEAD")
    parser.add_argument("--base", help="Base revision (for local runs and tests)")
    parser.add_argument("--head", default="HEAD")
    parser.add_argument("--repo", default=".")
    args = parser.parse_args(argv)
    if bool(args.base_ref) == bool(args.base):
        parser.error("give one of --base-ref or --base")
    try:
        if args.base_ref:
            git(args.repo, "fetch", "--no-tags", "--quiet", "origin",
                f"+refs/heads/{args.base_ref}:refs/remotes/origin/{args.base_ref}")
            base = git(args.repo, "merge-base", f"origin/{args.base_ref}", args.head).decode().strip()
        else:
            base = git(args.repo, "rev-parse", "--verify", "--end-of-options",
                       f"{args.base}^{{commit}}").decode().strip()
        paths = empty_files(args.repo, base, args.head)
    except subprocess.CalledProcessError as error:
        print(f"Git failed with exit code {error.returncode}.", file=sys.stderr)
        return 2
    if paths:
        for path in paths:
            print(f"::error file={path},title=Empty file::{path} is 0 bytes. "
                  "Write the file content or remove the file.")
        print(f"{len(paths)} empty file(s) added or modified since {base}.", file=sys.stderr)
        return 1
    print(f"No empty file added or modified since {base}.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
