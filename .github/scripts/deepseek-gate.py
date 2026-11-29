#!/usr/bin/env python3
"""Gate for the DeepSeek agent workflow (gelistirme/dongu/README.md, DeepSeek agent).

Two commands:
  targets <issue-body-file>   Print the paths in "Hedef Dosyalar", one for each line.
                              Exit 1 when a path is not allowed (reason on stderr).
  check <issue-body-file>     Check the uncommitted changes in the current git repository.
                              Print the allowed changed paths on stdout. Exit 1 on a violation.

Class C list: .github/korumali-yollar.txt (same file as the guard in yetki.yml) plus the
extra paths in EXTRA_CLASS_C. Do not write secrets in this file.
"""
import fnmatch
import os
import re
import subprocess
import sys

REPO_ROOT = os.environ.get("DS_REPO_ROOT", ".")
PROTECTED_LIST = os.path.join(REPO_ROOT, ".github", "korumali-yollar.txt")

# Class C paths that korumali-yollar.txt does not list (CHATGPT-SCOPE.md > Permission classes).
EXTRA_CLASS_C = [
    "**/*-snapshots/**",
    "ios/DemlemeUITests/Baselines/**",
    "tasarim-sistemi/tokens.json",
    "web/scripts/gen-tokens.mjs",
    "ios/scripts/gen_colors.py",
]

# A dependency file change always needs a Claude review.
DEPENDENCY_FILES = {
    "package.json", "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml",
    "yarn.lock", "Cargo.toml", "Cargo.lock", "Package.resolved", "Package.swift",
    "Podfile", "Podfile.lock", "requirements.txt", "pyproject.toml", "poetry.lock",
    "uv.lock", "Pipfile", "Pipfile.lock", "go.mod", "go.sum",
}

# Files that Aider writes in the working directory. They are not part of the change.
IGNORED = re.compile(r"^\.aider[^/]*$")
SAFE_PATH = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.@+/-]*$")


def load_patterns():
    patterns = list(EXTRA_CLASS_C)
    with open(PROTECTED_LIST, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if line and not line.startswith("#"):
                patterns.append(line)
    return patterns


def is_class_c(path, patterns):
    # "*" matches "/" in fnmatch, as in the bash case glob of yetki.yml.
    # A "**/" prefix also matches a path in the repository root.
    for pattern in patterns:
        if fnmatch.fnmatchcase(path, pattern):
            return True
        if pattern.startswith("**/") and fnmatch.fnmatchcase(path, pattern[3:]):
            return True
    return False


def parse_targets(body):
    """Return the backticked paths under the heading "Hedef Dosyalar"."""
    paths = []
    inside = False
    for line in body.splitlines():
        heading = re.match(r"^\s{0,3}#{1,6}\s*(.*?)\s*#*\s*$", line)
        if heading:
            inside = heading.group(1).strip().lower().startswith("hedef dosyalar")
            continue
        if inside:
            for token in re.findall(r"`([^`\n]+)`", line):
                token = token.strip()
                if token and token not in paths:
                    paths.append(token)
    return paths


def validate_targets(paths, patterns):
    problems = []
    if not paths:
        problems.append('No path found under "Hedef Dosyalar". Write each path in backticks.')
    for path in paths:
        if not SAFE_PATH.match(path) or ".." in path.split("/") or path.endswith("/"):
            problems.append(f"Target is not a safe file path: {path}")
        elif is_class_c(path, patterns):
            problems.append(f"Target is a class C path: {path}")
        elif os.path.basename(path) in DEPENDENCY_FILES:
            problems.append(f"Target is a dependency file: {path}")
    return problems


def changed_files():
    """Return (path, is_new) for each uncommitted change, including untracked files."""
    out = subprocess.run(
        ["git", "-C", REPO_ROOT, "status", "--porcelain=v1", "-z", "--untracked-files=all"],
        check=True, capture_output=True, text=True,
    ).stdout
    entries = [e for e in out.split("\0") if e]
    result = []
    i = 0
    while i < len(entries):
        entry = entries[i]
        code, path = entry[:2], entry[3:]
        if "R" in code or "C" in code:  # a rename has the old path in the next entry
            i += 1
            result.append((entries[i], False))
        result.append((path, code in ("??", "A ", " A", "AM")))
        i += 1
    return result


def check(targets, patterns):
    target_set = set(targets)
    target_dirs = {os.path.dirname(t) for t in targets}
    reasons = []
    allowed = []
    for path, is_new in changed_files():
        if IGNORED.match(path):
            continue
        if is_class_c(path, patterns):
            reasons.append(f"Class C path changed: {path}")
        elif os.path.basename(path) in DEPENDENCY_FILES:
            reasons.append(f"Dependency file changed: {path}")
        elif path in target_set or (is_new and os.path.dirname(path) in target_dirs):
            allowed.append(path)
        else:
            reasons.append(f"File is not in Hedef Dosyalar: {path}")
    return allowed, reasons


def main(argv):
    if len(argv) != 3 or argv[1] not in ("targets", "check"):
        print(__doc__, file=sys.stderr)
        return 2
    with open(argv[2], encoding="utf-8") as handle:
        body = handle.read()
    patterns = load_patterns()
    targets = parse_targets(body)
    problems = validate_targets(targets, patterns)
    if problems:
        print("\n".join(problems), file=sys.stderr)
        return 1
    if argv[1] == "targets":
        print("\n".join(targets))
        return 0
    allowed, reasons = check(targets, patterns)
    if reasons:
        print("\n".join(reasons), file=sys.stderr)
        return 1
    if not allowed:
        print("No changes.", file=sys.stderr)
        return 3
    print("\n".join(allowed))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
