#!/usr/bin/env python3
"""Classify a pull request branch that is behind its base branch.

Pure logic, no network and no git call. The caller gives three path lists:

  pr_paths        paths changed by the pull request since its merge base
  main_paths      paths changed on the base branch since the same merge base
  migration_files migration file paths of the merged tree (old and new)

Results (status):

  clean               no shared file and no migration number clash
  overlap             at least one file changed on both sides; files are named
  migration_conflict  a new migration shares its number with another migration

The check fails closed. Any input that is not a list of valid relative path
strings raises InputError, and the command line exits with code 2. It never
resolves a conflict, never pushes and never changes a file.

Usage: python3 -I .github/scripts/branch_sync_check.py \
    --pr-paths FILE --main-paths FILE --migration-files FILE
Each FILE holds one path per line. Exit code: 0 clean, 1 overlap or
migration_conflict, 2 input error.
"""
import argparse
import json
import re
import sys

MIGRATION_DIR = "sunucu/migrations/"
MIGRATION_NAME = re.compile(r"^(\d+)_[^/]+\.sql$")

CLEAN = "clean"
OVERLAP = "overlap"
MIGRATION_CONFLICT = "migration_conflict"


class InputError(ValueError):
    """An input is missing or malformed. The caller must stop."""


def normalize(paths, label):
    """Return a sorted, unique list of relative paths, or raise InputError."""
    if not isinstance(paths, (list, tuple, set, frozenset)):
        raise InputError("%s: expected a list of paths" % label)
    result = set()
    for item in paths:
        if not isinstance(item, str):
            raise InputError("%s: path is not a string: %r" % (label, item))
        path = item[2:] if item.startswith("./") else item
        if not path or path.startswith("/") or "\x00" in path or "\n" in path:
            raise InputError("%s: invalid path: %r" % (label, item))
        if path.split("/")[0] == ".." or "/../" in path or path.endswith("/.."):
            raise InputError("%s: path leaves the repository: %r" % (label, item))
        result.add(path)
    return sorted(result)


def migration_number(path):
    """Return the migration number as int, or None when path is not a migration."""
    if not path.startswith(MIGRATION_DIR):
        return None
    match = MIGRATION_NAME.match(path[len(MIGRATION_DIR):])
    return int(match.group(1)) if match else None


def classify(pr_paths, main_paths, migration_files):
    """Return a dict: status, files (shared paths), numbers (clashing migrations)."""
    pr = normalize(pr_paths, "pr_paths")
    main = normalize(main_paths, "main_paths")
    migrations = normalize(migration_files, "migration_files")

    shared = sorted(set(pr) & set(main))
    new_paths = set(pr) | set(main)

    by_number = {}
    for path in migrations:
        number = migration_number(path)
        if number is not None:
            by_number.setdefault(number, set()).add(path)
    clashes = sorted(
        number
        for number, paths in by_number.items()
        if len(paths) > 1 and paths & new_paths
    )

    if clashes:
        status = MIGRATION_CONFLICT
    elif shared:
        status = OVERLAP
    else:
        status = CLEAN
    return {"status": status, "files": shared, "numbers": clashes}


def read_list(path, label):
    try:
        with open(path, encoding="utf-8") as handle:
            text = handle.read()
    except (OSError, UnicodeDecodeError) as error:
        raise InputError("%s: cannot read %s: %s" % (label, path, error))
    return [line for line in text.split("\n") if line.strip()]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--pr-paths", required=True)
    parser.add_argument("--main-paths", required=True)
    parser.add_argument("--migration-files", required=True)
    args = parser.parse_args(argv)
    try:
        result = classify(
            read_list(args.pr_paths, "pr_paths"),
            read_list(args.main_paths, "main_paths"),
            read_list(args.migration_files, "migration_files"),
        )
    except InputError as error:
        print("branch-sync-check: input error: %s" % error, file=sys.stderr)
        return 2
    print(json.dumps(result, sort_keys=True))
    return 0 if result["status"] == CLEAN else 1


if __name__ == "__main__":
    sys.exit(main())
