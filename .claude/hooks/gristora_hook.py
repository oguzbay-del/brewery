#!/usr/bin/env python3
"""GRISTORA Claude Code hooks: fast, file-scoped guardrails.

Usage (from .claude/settings.json):
  python3 -I .claude/hooks/gristora_hook.py pre-edit    PreToolUse,  Edit|Write|MultiEdit|NotebookEdit
  python3 -I .claude/hooks/gristora_hook.py pre-bash    PreToolUse,  Bash
  python3 -I .claude/hooks/gristora_hook.py post-edit   PostToolUse, Edit|Write|MultiEdit
  python3 -I .claude/hooks/gristora_hook.py post-bash   PostToolUse, Bash

Exit 0 allows the action. Exit 2 blocks a PreToolUse action, or sends feedback to
Claude after a PostToolUse action; the reason is on stderr.

These hooks run only in Claude Code sessions. They do not run for Aider (DeepSeek,
Kaptan), ChatGPT/Codex or Copilot. For those agents the CI guards stay the control:
.github/workflows/yetki.yml and .github/scripts/deepseek-gate.py.

Environment switches:
  GRISTORA_C_YOLU=engelle      block edits to class C paths (default: warn only).
  GRISTORA_TEST_ATLAMA=izinli  allow a new skip marker in a test (state why in the PR).
"""
import fnmatch
import json
import os
import re
import shlex
import shutil
import subprocess
import sys

ROOT = os.path.realpath(
    os.environ.get("CLAUDE_PROJECT_DIR")
    or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
)
PROTECTED_LIST = os.path.join(ROOT, ".github", "korumali-yollar.txt")

# Only a CI baseline job makes these files (ADR-0016 › 5).
BASELINES = ["web/e2e/visual/**", "**/*-snapshots/**", "ios/DemlemeUITests/Baselines/**"]

CODE_EXT = (".rs", ".ts", ".tsx", ".js", ".mjs", ".cjs", ".swift", ".py")

# Markers that switch a test off. A new marker in a diff makes CI green without a fix.
SKIP_MARKERS = [
    r"#\[ignore\b",
    r"\b(?:it|test|describe|suite|context)\.(?:skip|todo)\b",
    r"\b(?:xit|xtest|xdescribe)\s*\(",
    r"\.only\s*\(",
    r"\bXCTSkip(?:If|Unless)?\b",
    r"@pytest\.mark\.skip",
    r"@unittest\.skip",
    r"\btest\.fixme\b",
]

SECRET_PATTERNS = [
    (r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----", "a private key"),
    (r"\bgh[pousr]_[A-Za-z0-9]{36,}\b", "a GitHub token"),
    (r"\bgithub_pat_[A-Za-z0-9_]{40,}\b", "a GitHub token"),
    (r"\bAKIA[0-9A-Z]{16}\b", "an AWS access key"),
    (r"\bAIza[0-9A-Za-z_\-]{35}\b", "a Google API key"),
    (r"\bsk-(?:ant-|proj-)?[A-Za-z0-9_\-]{32,}\b", "an API secret key"),
    (r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b", "a Slack token"),
]

TEST_PATH = re.compile(
    r"(^|/)(tests?|e2e|__tests__|DemlemeTests|DemlemeUITests)/|\.(test|spec)\.[cm]?[jt]sx?$|_test\.(rs|py)$|Tests?\.swift$"
)


def rel(path):
    """Return the repository path, or None when the path is outside the repository."""
    if not path:
        return None
    full = os.path.realpath(path if os.path.isabs(path) else os.path.join(ROOT, path))
    if full != ROOT and not full.startswith(ROOT + os.sep):
        return None
    return os.path.relpath(full, ROOT).replace(os.sep, "/")


def matches(path, patterns):
    # fnmatch "*" also matches "/", like the bash case globs of yetki.yml.
    return any(fnmatch.fnmatchcase(path, p) for p in patterns)


def protected_patterns():
    try:
        with open(PROTECTED_LIST, encoding="utf-8") as fh:
            return [ln.strip() for ln in fh if ln.strip() and not ln.lstrip().startswith("#")]
    except OSError:
        return []


def is_class_c(path):
    return matches(path, protected_patterns())


def count_markers(text):
    return sum(len(re.findall(p, text or "")) for p in SKIP_MARKERS)


def edit_texts(tool, tin, path):
    """Return (old text, new text) of the change that the tool will make."""
    if tool == "Write":
        old = ""
        try:
            with open(os.path.join(ROOT, path), encoding="utf-8", errors="replace") as fh:
                old = fh.read()
        except OSError:
            pass
        return old, tin.get("content", "")
    if tool == "MultiEdit":
        edits = tin.get("edits") or []
        return ("\n".join(e.get("old_string", "") for e in edits),
                "\n".join(e.get("new_string", "") for e in edits))
    if tool == "NotebookEdit":
        return "", tin.get("new_source", "")
    return tin.get("old_string", ""), tin.get("new_string", "")


def block(msg):
    print(msg, file=sys.stderr)
    return 2


def pre_edit(data):
    tool = data.get("tool_name", "")
    tin = data.get("tool_input") or {}
    path = rel(tin.get("file_path") or tin.get("notebook_path"))
    if path is None:
        return 0
    if matches(path, BASELINES):
        return block(
            f"Blocked: {path} is a visual baseline. Only the CI baseline job makes baselines "
            "(ADR-0016 › 5; marketing-site/CHATGPT-SCOPE.md › Permission classes). "
            "Run the baseline job and review its output."
        )
    old, new = edit_texts(tool, tin, path)
    for pattern, name in SECRET_PATTERNS:
        if re.search(pattern, new) and not re.search(pattern, old):
            return block(
                f"Blocked: the new text for {path} looks like {name}. Do not put secrets in the "
                "repository. Use an environment variable or a secret store and remove the value."
            )
    if (path.endswith(CODE_EXT) and count_markers(new) > count_markers(old)
            and os.environ.get("GRISTORA_TEST_ATLAMA") != "izinli"):
        return block(
            f"Blocked: the change adds a skip or focus marker to a test in {path}. "
            "Do not skip, focus or weaken a test to make CI green (REVIEW.md › Pass 3). "
            "Fix the cause. If the test is wrong, say why in the PR body; the owner can set "
            "GRISTORA_TEST_ATLAMA=izinli for that session."
        )
    if os.environ.get("GRISTORA_C_YOLU") == "engelle" and is_class_c(path):
        return block(
            f"Blocked: {path} is a class C path (.github/korumali-yollar.txt) and this session "
            "has GRISTORA_C_YOLU=engelle. Write the change in the plan and ask for a Claude review."
        )
    return 0


def tokens(command):
    try:
        return shlex.split(command)
    except ValueError:
        return command.split()


def pre_bash(data):
    cmd = (data.get("tool_input") or {}).get("command", "")
    words = tokens(cmd)
    if "--update-snapshots" in words or any(w.startswith("--update-snapshots=") for w in words):
        return block(
            "Blocked: --update-snapshots changes visual baselines. Only the CI baseline job "
            "makes them (ADR-0016 › 5)."
        )
    for seg in re.split(r"&&|\|\||;|\|", cmd):
        w = tokens(seg)
        if len(w) >= 2 and w[0] == "git" and "push" in w[1:3]:
            forced = any(x in ("--force", "-f") or (x.startswith("-") and not x.startswith("--")
                                                       and "f" in x[1:]) for x in w[2:])
            plus_ref = any(x.startswith("+") for x in w[2:])
            if forced or plus_ref:
                return block(
                    "Blocked: force push rewrites history. Do not rewrite pushed history "
                    "(root CLAUDE.md › Git, plan ve inceleme). Merge the remote branch, or use --force-with-lease "
                    "only on your own branch after its PR merged."
                )
        if len(w) >= 2 and w[0] == "terraform" and any(x in ("apply", "destroy", "import") for x in w[1:3]):
            return block(
                "Blocked: terraform apply, destroy and import change real cloud resources. "
                "Production and cloud changes need the owner's approval. Use terraform plan and "
                "give the plan to the owner."
            )
    return 0


def run(cmd, cwd, timeout=25):
    try:
        res = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout)
        return res.returncode, (res.stdout + res.stderr).strip()
    except (OSError, subprocess.TimeoutExpired) as exc:
        return 0, f"(skipped: {exc})"


def node_tool(path, name):
    """Return (package dir, binary) for the nearest package with the tool installed."""
    parts = path.split("/")
    for i in range(len(parts) - 1, 0, -1):
        pkg = os.path.join(ROOT, *parts[:i])
        binary = os.path.join(pkg, "node_modules", ".bin", name)
        if os.path.isfile(os.path.join(pkg, "package.json")) and os.access(binary, os.X_OK):
            return pkg, binary
    return None, None


def format_and_lint(path):
    """Format one changed file. Return lint problems as text, or an empty string."""
    full = os.path.join(ROOT, path)
    if not os.path.isfile(full):
        return ""
    if path.endswith(".rs") and path.startswith("sunucu/") and shutil.which("rustfmt"):
        run(["rustfmt", "--edition", "2024", full], ROOT)
        return ""
    if path.endswith(".swift") and path.startswith("ios/") and shutil.which("swiftformat"):
        run(["swiftformat", "--config", os.path.join(ROOT, "ios", ".swiftformat"), full], ROOT)
        return ""
    if path.endswith((".ts", ".tsx", ".js", ".mjs", ".cjs", ".css", ".json")):
        pkg, prettier = node_tool(path, "prettier")
        if prettier:
            run([prettier, "--write", "--ignore-unknown", full], pkg)
        pkg, eslint = node_tool(path, "eslint")
        if eslint and path.endswith((".ts", ".tsx", ".js", ".mjs")):
            code, out = run([eslint, "--no-warn-ignored", full], pkg, timeout=40)
            if code not in (0,) and "(skipped" not in out:
                return "\n".join(out.splitlines()[:20])
    return ""


def post_edit(data):
    tin = data.get("tool_input") or {}
    path = rel(tin.get("file_path") or tin.get("notebook_path"))
    if path is None:
        return 0
    notes = []
    lint = format_and_lint(path)
    if is_class_c(path):
        notes.append(
            f"{path} is a class C path (.github/korumali-yollar.txt). Name it in the plan of the "
            "change and in the PR body. Claude reviews and merges class C changes."
        )
    if lint:
        print(f"eslint found problems in {path}. Fix them:\n{lint}", file=sys.stderr)
        for n in notes:
            print(n, file=sys.stderr)
        return 2
    if notes:
        print(json.dumps({"hookSpecificOutput": {
            "hookEventName": "PostToolUse", "additionalContext": " ".join(notes)}}))
    return 0


def post_bash(data):
    cmd = (data.get("tool_input") or {}).get("command", "")
    for seg in re.split(r"&&|\|\||;|\|", cmd):
        w = tokens(seg)
        removing = (w[:1] == ["rm"]) or (w[:2] == ["git", "rm"])
        if removing and any(TEST_PATH.search(x) for x in w[1:] if not x.startswith("-")):
            print(json.dumps({"hookSpecificOutput": {
                "hookEventName": "PostToolUse",
                "additionalContext": (
                    "You removed a test file. If the feature is gone, say so in the PR body. "
                    "Do not remove a test to make CI green (REVIEW.md › Pass 3).")}}))
            break
    return 0


MODES = {"pre-edit": pre_edit, "pre-bash": pre_bash, "post-edit": post_edit, "post-bash": post_bash}


def main(argv):
    if len(argv) != 2 or argv[1] not in MODES:
        print("usage: gristora_hook.py " + "|".join(MODES), file=sys.stderr)
        return 0  # A wrong call must not stop the session.
    try:
        data = json.load(sys.stdin)
    except (ValueError, OSError):
        return 0
    return MODES[argv[1]](data if isinstance(data, dict) else {})


if __name__ == "__main__":
    sys.exit(main(sys.argv))
