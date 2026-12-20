#!/usr/bin/env python3
"""Gate for the DeepSeek agent workflow (gelistirme/dongu/README.md, DeepSeek agent; ADR-0017).

Commands:
  targets <issue-body-file> [--class-c] [--deps]
      Print the paths in "Hedef Dosyalar", one for each line.
      Exit 1 when a path is not allowed (reason on stderr).
  check <issue-body-file> [--class-c] [--deps]
      Check the uncommitted changes in the current git repository.
      Print the allowed changed paths on stdout. Exit 1 on a violation. Exit 3: no change.
  body-hash <issue-body-file>
      Print the approval hash of the issue body (12 hex characters).
  approval <issue-body-file> <comments.jsonl> <writers.txt>
      Print "class-c" and, when the approval allows it, "deps". Print nothing without a valid approval.
  diff-class <changed-paths.txt>
      Print "class-c" when any changed path is class C, else "class-a-b". Use the real diff of
      the pull request for the label and the PR text, never the approval result.

Path classes:
  free   Every path that is not c, hard or deps. Allowed when the issue names it.
  c      Class C: a path in .github/korumali-yollar.txt or in EXTRA_CLASS_C (the same list as the
         guard in yetki.yml). Allowed without an approval comment (owner decision, 2026-12-06);
         Claude reviews and merges the pull request.
  hard   Paths that no approval opens (HARD_DENY): the agent workflow and its gate, the rules of
         the project and its agents, ADRs, baselines. The agent cannot change its own controls.
  deps   Dependency files. Allowed only with --class-c and --deps.

Approval: a comment "/c-onay <hash> bagimlilik" allows dependency files, by a user with write permission.
Class C needs no approval comment since 2026-12-06 (owner decision). The hash binds the approval to the exact issue body. A change of the body or an
edit of the comment makes the approval invalid. Do not write secrets in this file.

The workflow runs this file and the class C list from the default branch, not from the agent branch.
"""
import fnmatch
import hashlib
import json
import os
import re
import stat
import subprocess
import sys

REPO_ROOT = os.environ.get("DS_REPO_ROOT", ".")
PROTECTED_LIST = os.environ.get("DS_PROTECTED_LIST") or os.path.join(
    REPO_ROOT, ".github", "korumali-yollar.txt"
)

# Class C paths that korumali-yollar.txt does not list (CHATGPT-SCOPE.md > Permission classes).
EXTRA_CLASS_C = [
    "tasarim-sistemi/tokens.json",
    "web/scripts/gen-tokens.mjs",
    "ios/scripts/gen_colors.py",
]

# No approval opens these paths (ADR-0017). The agent cannot change its own controls,
# the governance files, the decision records or the visual baselines.
HARD_DENY = [
    ".github/**",
    "CLAUDE.md",
    "**/CLAUDE.md",
    "AGENTS.md",
    "REVIEW.md",
    ".claude/**",
    "OTURUM.md",
    "adr/**",
    "gelistirme/**",
    "marketing-site/CHATGPT-SCOPE.md",
    "belgeler/GRISTORA-PROJE-TALIMATLARI.md",
    "**/*-snapshots/**",
    "ios/DemlemeUITests/Baselines/**",
    "**/.env",
    "**/.env.*",
]

# A dependency file change needs the approval word "bagimlilik" (Claude architecture approval).
DEPENDENCY_FILES = {
    "package.json", "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml",
    "yarn.lock", "Cargo.toml", "Cargo.lock", "Package.resolved", "Package.swift",
    "Podfile", "Podfile.lock", "requirements.txt", "pyproject.toml", "poetry.lock",
    "uv.lock", "Pipfile", "Pipfile.lock", "go.mod", "go.sum",
}

# Files that Aider writes in the working directory. They are not part of the change.
IGNORED = re.compile(r"^\.aider[^/]*$")
# Aider creates each named target file before the model answers. If the model
# gives no valid edit for a file, the file stays at 0 bytes (#735). Only these
# placeholder names can be empty.
EMPTY_ALLOWED = {".gitkeep"}
SAFE_PATH = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9_.@+/-]*$")
APPROVAL = re.compile(r"^/c-onay[ \t]+([0-9a-f]{12})(?:[ \t]+(bagimlilik))?[ \t]*$")


def load_protected():
    patterns = list(EXTRA_CLASS_C)
    with open(PROTECTED_LIST, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if line and not line.startswith("#"):
                patterns.append(line)
    return patterns


def matches(path, patterns):
    # "*" matches "/" in fnmatch, as in the bash case glob of yetki.yml.
    # A "**/" prefix also matches a path in the repository root.
    for pattern in patterns:
        if fnmatch.fnmatchcase(path, pattern):
            return True
        if pattern.startswith("**/") and fnmatch.fnmatchcase(path, pattern[3:]):
            return True
    return False


def classify(path, protected):
    """Return "hard", "deps", "c" or "free"."""
    if matches(path, HARD_DENY):
        return "hard"
    if os.path.basename(path) in DEPENDENCY_FILES:
        return "deps"
    if matches(path, protected):
        return "c"
    return "free"


def diff_class(paths, protected):
    """Return "class-c" when any changed path is class C, else "class-a-b".

    The class comes from the real diff, not from the approval result: a pull request is
    class C only when it changes a class C path (protected list or EXTRA_CLASS_C).
    Dependency files and hard paths are not counted here; check() refuses them.
    """
    for path in paths:
        if classify(path, protected) == "c":
            return "class-c"
    return "class-a-b"


def refusal(path, kind, class_c, deps):
    """Return the reason to refuse a path, or None when it is allowed."""
    if kind == "hard":
        return f"Path is closed to the agent (no approval opens it): {path}"
    if kind == "deps":
        if class_c and deps:
            return None
        return f"Dependency file needs an approval with the word bagimlilik: {path}"
    # Owner decision (2026-12-06): class C paths need no per-issue /c-onay any more.
    # Claude reviews and merges every class C pull request instead.
    return None


def normalize(body):
    return body.replace("\r\n", "\n").strip()


def body_hash(body):
    return hashlib.sha256(normalize(body).encode("utf-8")).hexdigest()[:12]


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


def validate_targets(paths, protected, class_c, deps):
    problems = []
    if not paths:
        problems.append('No path found under "Hedef Dosyalar". Write each path in backticks.')
    for path in paths:
        if not SAFE_PATH.match(path) or ".." in path.split("/") or path.endswith("/"):
            problems.append(f"Target is not a safe file path: {path}")
            continue
        reason = refusal(path, classify(path, protected), class_c, deps)
        if reason:
            problems.append(reason)
    return problems


def missing_parents(paths):
    """Return one problem for each target whose parent folder is not in the repository.

    A new file is allowed. Its folder must exist, so a path that invents a folder is refused.
    """
    problems = []
    for path in paths:
        parent = os.path.dirname(path)
        if parent and not os.path.isdir(os.path.join(REPO_ROOT, parent)):
            problems.append(f"Target folder does not exist in the repository: {path}")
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


def is_empty_file(path):
    """Return True for a regular file of 0 bytes. A deleted path is not empty."""
    full = os.path.join(REPO_ROOT, path)
    try:
        info = os.lstat(full)
    except FileNotFoundError:
        return False
    return stat.S_ISREG(info.st_mode) and info.st_size == 0


def check(targets, protected, class_c, deps):
    target_set = set(targets)
    target_dirs = {os.path.dirname(t) for t in targets}
    reasons = []
    allowed = []
    for path, is_new in changed_files():
        if IGNORED.match(path):
            continue
        reason = refusal(path, classify(path, protected), class_c, deps)
        if reason:
            reasons.append(reason)
        elif is_empty_file(path) and os.path.basename(path) not in EMPTY_ALLOWED:
            reasons.append(f"File is empty (0 bytes): {path}. Aider wrote no content.")
        elif path in target_set or (is_new and os.path.dirname(path) in target_dirs):
            allowed.append(path)
        else:
            reasons.append(f"File is not in Hedef Dosyalar: {path}")
    return allowed, reasons


def resolve_approval(body, comments, writers):
    """Return (class_c, deps). class_c is always True (owner decision, 2026-12-06).

    deps needs an unedited comment of a writer with the right hash and the word "bagimlilik".
    """
    expected = body_hash(body)
    class_c, deps = True, False
    for comment in comments:
        login = comment.get("login") or ""
        if login not in writers or login.endswith("[bot]"):
            continue
        if comment.get("created_at") != comment.get("updated_at"):
            continue  # an edited comment does not count
        match = APPROVAL.match((comment.get("body") or "").strip().replace("\r\n", "\n"))
        if not match or match.group(1) != expected:
            continue
        deps = deps or match.group(2) == "bagimlilik"
    return class_c, deps


def read_text(path):
    with open(path, encoding="utf-8") as handle:
        return handle.read()


def read_jsonl(path):
    items = []
    for line in read_text(path).splitlines():
        line = line.strip()
        if line:
            items.append(json.loads(line))
    return items


def main(argv):
    args = [a for a in argv[1:] if not a.startswith("--")]
    flags = {a for a in argv[1:] if a.startswith("--")}
    command = args[0] if args else ""
    if command in ("targets", "check", "body-hash") and len(args) == 2 and flags <= {"--class-c", "--deps"}:
        pass
    elif command == "approval" and len(args) == 4 and not flags:
        pass
    elif command == "diff-class" and len(args) == 2 and not flags:
        paths = [p.strip() for p in read_text(args[1]).splitlines() if p.strip()]
        print(diff_class(paths, load_protected()))
        return 0
    else:
        print(__doc__, file=sys.stderr)
        return 2
    body = read_text(args[1])
    if command == "body-hash":
        print(body_hash(body))
        return 0
    if command == "approval":
        writers = {w.strip() for w in read_text(args[3]).splitlines() if w.strip()}
        class_c, deps = resolve_approval(body, read_jsonl(args[2]), writers)
        if class_c:
            print("class-c")
        if class_c and deps:
            print("deps")
        return 0
    class_c = "--class-c" in flags
    deps = "--deps" in flags
    protected = load_protected()
    targets = parse_targets(body)
    problems = validate_targets(targets, protected, class_c, deps)
    if command == "targets":
        problems += missing_parents(targets)
    if problems:
        print("\n".join(problems), file=sys.stderr)
        return 1
    if command == "targets":
        print("\n".join(targets))
        return 0
    allowed, reasons = check(targets, protected, class_c, deps)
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
