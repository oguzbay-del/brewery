#!/usr/bin/env python3
"""Report zero-byte tracked blobs in a Git revision as JSON."""

import argparse
import json
import subprocess
import sys


def git(*args: str) -> bytes:
    return subprocess.check_output(["git", *args])


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("revision", help="Git revision to audit")
    args = parser.parse_args()
    try:
        revision = git("rev-parse", "--verify", f"{args.revision}^{{commit}}").decode().strip()
        entries = git("ls-tree", "-r", "-l", "-z", revision).split(b"\0")
        paths = []
        blob_count = 0
        for entry in filter(None, entries):
            metadata, path = entry.split(b"\t", 1)
            _mode, kind, _object_id, size = metadata.split()
            if kind == b"blob":
                blob_count += 1
                if size == b"0":
                    paths.append(path.decode("utf-8", errors="surrogateescape"))
        paths.sort()
        print(json.dumps({"revision": revision, "blob_count": blob_count,
                          "empty_blob_count": len(paths), "paths": paths},
                         ensure_ascii=True, indent=2))
    except subprocess.CalledProcessError as error:
        print(f"Git failed with exit code {error.returncode}.", file=sys.stderr)
        return error.returncode
    return 0


if __name__ == "__main__":
    sys.exit(main())
