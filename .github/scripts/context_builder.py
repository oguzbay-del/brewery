#!/usr/bin/env python3
"""Context builder for agent tasks (issue #712, P0-1 Context Engine, first deliverable).

Standard library only. Works offline. Treats every issue string as untrusted data: the builder
parses text and writes files. It never executes issue text and never puts it in a shell command.

Commands:
  build (--issue-body <file> | --issue-number <N>) --out <dir>
        [--label <name>]... [--head-sha <sha>] [--repo-root <dir>] [--rule-file <path>]...
        [--cache-dir <dir>] [--budget <tokens>]
      Write <dir>/context.json (machine-readable) and <dir>/context.md (short human text
      from the same data). --issue-number reads the body with "gh api"; the file route is
      the tested route. --rule-file replaces the default list of mandatory rule files.

        [--ci-log <file>]... [--approval-hash <hash>] [--body-hash <hash>]
      --ci-log keeps the last 80 lines with error, FAILED, Diff in or panicked (case-insensitive),
      redacted, at most 4000 characters in total, in collaboration.ci_excerpts. Log text is data.
      --approval-hash is checked against the body hash the builder computes itself (sha256 of the
      LF-normalized, stripped body, first 12 hex characters; same as deepseek-gate.py). A
      difference exits 1 with "stale approval" and writes no output. A --body-hash that differs
      from the computed hash is stale too. collaboration.approval_state is matched, stale or absent.

Layers in context.json:
  task           goal, instructions, targets, acceptance, class, screen, rules, blockers.
                 Never truncated.
  project        The mandatory rule files with the git blob SHA of each file, and a bounded
                 excerpt (optional content).
  collaboration  Labels and head SHA passed on the command line. Never cached.

Token budget: estimated tokens = ceil(len(text) / 4). Default budget for optional content
(the project excerpt and the excerpts of target files) is 2000 estimated tokens. Only optional
content is truncated. The numbers are estimates, not exact tokenizer counts.

Cache: <cache-dir>/<blob-sha>.json holds the excerpt of one project file. The key is the blob
SHA, so a changed file gives a new key. The cache never holds labels, approval hashes or CI state.

Exit codes: 0 success, 1 fail closed (reason on stderr, no output written), 2 usage error.
Do not write secrets in this file.
"""
import argparse
import hashlib
import json
import math
import os
import re
import subprocess
import sys

DEFAULT_BUDGET = 2000
MAX_BODY_BYTES = 200000
MAX_BLOCKERS = 20
MAX_LINE = 300
EXCERPT_LINES_PER_FILE = 60
CACHE_VERSION = 1
CI_MAX_LINES = 80
CI_MAX_CHARS = 4000
CI_PATTERN = re.compile(r"error|FAILED|Diff in|panicked", re.I)
HASH_PATTERN = re.compile(r"[0-9a-f]{12}")

# Mandatory rule files. A missing file makes the build fail closed.
MANDATORY_RULES = [
    "CLAUDE.md",
    "AGENTS.md",
    "gelistirme/dongu/README.md",
    ".github/korumali-yollar.txt",
    "marketing-site/CHATGPT-SCOPE.md",
]

# Template headings (.github/ISSUE_TEMPLATE/ai-code.md). A heading matches when its text equals
# the name, or the name followed by a space (for example "Proje kuralları (işaretle)").
SECTIONS = {
    "goal": "Hedef",
    "targets": "Hedef Dosyalar",
    "instructions": "Teknik Uygulama Talimatları",
    "acceptance": "Kabul Kriterleri",
    "class": "Sınıf",
    "screen": "Ekran bağlantısı",
    "rules": "Proje kuralları",
}

REDACTED = "[REDACTED]"
SECRET_PATTERNS = [
    re.compile(r"github_pat_[A-Za-z0-9_]{10,}"),
    re.compile(r"gh[pousr]_[A-Za-z0-9]{16,}"),
    re.compile(r"sk-[A-Za-z0-9_-]{16,}"),
    re.compile(r"AKIA[0-9A-Z]{16}"),
    re.compile(r"(?<![0-9A-Fa-f])[0-9A-Fa-f]{32,}(?![0-9A-Fa-f])"),
    # Long base64 run (32 or more characters) with at least one letter and one digit.
    re.compile(r"(?=[A-Za-z0-9+]*[0-9])(?=[A-Za-z0-9+]*[A-Za-z])[A-Za-z0-9+]{32,}={0,2}"),
]


class Refusal(Exception):
    """Fail-closed condition. The message goes to stderr."""


def redact(text):
    for pattern in SECRET_PATTERNS:
        text = pattern.sub(REDACTED, text)
    return text


def body_hash(body):
    """Same normalization as body_hash in deepseek-gate.py."""
    text = body.replace("\r\n", "\n").strip()
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:12]


def approval_state(body, approval_hash, supplied_body_hash):
    """Return "matched", "stale" or "absent". Raise Refusal when the approval is stale."""
    for name, value in (("--approval-hash", approval_hash), ("--body-hash", supplied_body_hash)):
        if value is not None and not HASH_PATTERN.fullmatch(value.lower()):
            raise Refusal(f"{name} must be 12 hex characters.")
    if approval_hash is None:
        return "absent"
    computed = body_hash(body)
    if approval_hash.lower() != computed or (
            supplied_body_hash is not None and supplied_body_hash.lower() != computed):
        raise Refusal("stale approval: the approval hash does not match the issue body.")
    return "matched"


def ci_excerpts(paths):
    """Return [{"file": name, "lines": [...]}] with error lines only, bounded in total."""
    remaining = CI_MAX_CHARS
    result = []
    for path in paths:
        try:
            with open(path, encoding="utf-8", errors="replace") as handle:
                lines = handle.read().splitlines()
        except OSError as exc:
            raise Refusal(f"Cannot read CI log: {exc}")
        hits = [ln for ln in lines if CI_PATTERN.search(ln)][-CI_MAX_LINES:]
        kept = []
        for line in reversed(hits):
            line = redact(line.strip())[:MAX_LINE]
            if len(line) > remaining:
                line = line[len(line) - max(remaining, 0):] if remaining > 0 else ""
            if not line:
                break
            kept.append(line)
            remaining -= len(line)
        kept.reverse()
        result.append({"file": os.path.basename(path), "lines": kept})
    return result


def estimate_tokens(text):
    return math.ceil(len(text) / 4)


def normalize(body):
    return body.replace("\r\n", "\n").replace("\r", "\n")


def strip_comments(text):
    return re.sub(r"<!--.*?-->", "", text, flags=re.S)


def split_sections(body):
    """Return {key: [lines]} for the template headings. Unknown headings end the section."""
    found = {}
    key = None
    for line in strip_comments(normalize(body)).splitlines():
        heading = re.match(r"^\s{0,3}#{1,6}\s*(.*?)\s*#*\s*$", line)
        if heading:
            text = heading.group(1).strip().casefold()
            key = None
            for name_key, name in SECTIONS.items():
                folded = name.casefold()
                if text == folded or text.startswith(folded + " "):
                    # The longest matching name wins ("Hedef Dosyalar" over "Hedef").
                    if key is None or len(folded) > len(SECTIONS[key].casefold()):
                        key = name_key
            if key is not None:
                found.setdefault(key, [])
            continue
        if key is not None:
            found[key].append(line)
    return found


def parse_targets(body):
    """Return the backticked paths under "Hedef Dosyalar" (same logic as deepseek-gate.py).

    Copied on purpose: the builder does not import the gate. The gate reads the raw body, so
    this function does too.
    """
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


def clean_lines(lines):
    return [line.strip() for line in lines if line.strip()]


def checklist(lines):
    """Return [{"text": ..., "checked": bool}] for the checklist lines."""
    items = []
    for line in clean_lines(lines):
        match = re.match(r"^[-*]\s*\[( |x|X)\]\s*(.*)$", line)
        if match and match.group(2).strip():
            items.append({"text": redact(match.group(2).strip()), "checked": match.group(1) != " "})
    return items


def parse_class(lines):
    """Return "A/B", "C", or "unknown" from the checked line of the "Sınıf" section."""
    checked = [i["text"] for i in checklist(lines) if i["checked"]]
    if any(t.startswith("C") for t in checked):
        return "C"
    if any(t.startswith("A") for t in checked):
        return "A/B"
    return "unknown"


def parse_task(body):
    sections = split_sections(body)

    def text(key):
        return redact("\n".join(clean_lines(sections.get(key, []))))

    blockers = []
    for line in normalize(body).splitlines():
        if "Bağımlılık:" in line:
            blockers.append(redact(line.strip())[:MAX_LINE])
    class_lines = sections.get("class", [])
    return {
        "goal": text("goal"),
        "instructions": text("instructions"),
        "targets": [redact(p) for p in parse_targets(normalize(body))],
        "acceptance": checklist(sections.get("acceptance", [])),
        "class": parse_class(class_lines),
        "class_notes": redact("\n".join(clean_lines(class_lines))),
        "screen": text("screen"),
        "rules": checklist(sections.get("rules", [])),
        "blockers": blockers[:MAX_BLOCKERS],
    }


def git_blob_sha(root, rel):
    """Return the git blob SHA of HEAD:<rel>, or the computed blob SHA for a file outside git."""
    try:
        result = subprocess.run(
            ["git", "-C", root, "rev-parse", f"HEAD:{rel}"],
            capture_output=True, text=True, timeout=30, check=False,
        )
        sha = result.stdout.strip()
        if result.returncode == 0 and re.fullmatch(r"[0-9a-f]{40,64}", sha):
            return sha
    except (OSError, subprocess.SubprocessError):
        pass
    with open(os.path.join(root, rel), "rb") as handle:
        data = handle.read()
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def rule_excerpt(path):
    """Return a bounded excerpt of one rule file: its first lines, then its other headings."""
    with open(path, encoding="utf-8", errors="replace") as handle:
        lines = handle.read().splitlines()
    headings = [ln.strip() for ln in lines if ln.lstrip().startswith("#")]
    head = [ln.rstrip() for ln in lines[:EXCERPT_LINES_PER_FILE]]
    seen = set(head)
    extra = [h for h in headings if h not in seen]
    return redact("\n".join(head + extra))[:20000]


def cache_load(cache_dir, sha):
    try:
        with open(os.path.join(cache_dir, sha + ".json"), encoding="utf-8") as handle:
            data = json.load(handle)
        if data.get("version") == CACHE_VERSION and data.get("sha") == sha:
            return data["excerpt"]
    except (OSError, ValueError, KeyError):
        pass
    return None


def cache_store(cache_dir, sha, excerpt):
    try:
        os.makedirs(cache_dir, exist_ok=True)
        with open(os.path.join(cache_dir, sha + ".json"), "w", encoding="utf-8") as handle:
            json.dump({"version": CACHE_VERSION, "sha": sha, "excerpt": excerpt}, handle,
                      sort_keys=True, ensure_ascii=False)
    except OSError:
        pass


def fit(text, remaining_chars):
    """Cut text to the remaining character budget. Return (text, truncated)."""
    if remaining_chars <= 0:
        return "", bool(text)
    if len(text) <= remaining_chars:
        return text, False
    return text[:remaining_chars], True


def safe_rel(root, rel):
    """Return the absolute path of rel when it stays inside root, else None."""
    if os.path.isabs(rel) or ".." in rel.replace("\\", "/").split("/"):
        return None
    real_root = os.path.realpath(root)
    full = os.path.realpath(os.path.join(root, rel))
    if full != real_root and not full.startswith(real_root + os.sep):
        return None
    return full


def build_context(body, root, rule_files, labels, head_sha, cache_dir, budget,
                  ci_logs=(), approval_hash=None, supplied_body_hash=None):
    if len(body.encode("utf-8")) > MAX_BODY_BYTES:
        raise Refusal(f"Issue body is larger than {MAX_BODY_BYTES} bytes.")
    task = parse_task(body)
    if not task["targets"]:
        raise Refusal('No path found under "Hedef Dosyalar". Write each path in backticks.')
    if head_sha is not None and not re.fullmatch(r"[0-9a-f]{7,40}", head_sha):
        raise Refusal("--head-sha must be 7 to 40 lowercase hex characters.")

    state = approval_state(body, approval_hash, supplied_body_hash)
    excerpts_ci = ci_excerpts(ci_logs)

    mandatory = []
    for rel in rule_files:
        full = safe_rel(root, rel)
        if full is None or not os.path.isfile(full):
            raise Refusal(f"Mandatory rule file is missing: {rel}")
        mandatory.append({"path": rel, "blob_sha": git_blob_sha(root, rel), "status": "present"})

    remaining = max(budget, 0) * 4
    truncated = False
    hits = misses = 0
    excerpts = []
    for entry in mandatory:
        excerpt = cache_load(cache_dir, entry["blob_sha"])
        if excerpt is None:
            misses += 1
            excerpt = rule_excerpt(os.path.join(root, entry["path"]))
            cache_store(cache_dir, entry["blob_sha"], excerpt)
        else:
            hits += 1
        text, cut = fit(excerpt, remaining)
        remaining -= len(text)
        truncated = truncated or cut
        excerpts.append({"path": entry["path"], "blob_sha": entry["blob_sha"], "excerpt": text})

    files = []
    for rel in task["targets"]:
        full = safe_rel(root, rel)
        if full is None or not os.path.isfile(full):
            continue
        with open(full, encoding="utf-8", errors="replace") as handle:
            head = redact("".join(handle.readlines()[:EXCERPT_LINES_PER_FILE]))
        text, cut = fit(head, remaining)
        remaining -= len(text)
        truncated = truncated or cut
        files.append({"path": rel, "excerpt": text})

    optional_chars = sum(len(e["excerpt"]) for e in excerpts) + sum(len(f["excerpt"]) for f in files)
    task_text = json.dumps(task, sort_keys=True, ensure_ascii=False)
    rules_text = json.dumps(mandatory, sort_keys=True)
    context = {
        "schema_version": 1,
        "layers": {
            "task": task,
            "project": {
                "mandatory_rules": mandatory,
                "excerpts": excerpts,
                "file_excerpts": files,
            },
            "collaboration": {
                "labels": sorted({redact(label) for label in labels}),
                "head_sha": head_sha,
                "ci_excerpts": excerpts_ci,
                "approval_state": state,
            },
        },
        "budget": {
            "unit": "estimated tokens (ceil(characters / 4))",
            "optional_limit": budget,
            "optional_estimated": math.ceil(optional_chars / 4),
            "optional_truncated": truncated,
            "task_estimated": estimate_tokens(task_text),
            "mandatory_list_estimated": estimate_tokens(rules_text),
            "note": "Estimates only. Not an exact tokenizer count.",
        },
    }
    return context, hits, misses


def render_markdown(context):
    task = context["layers"]["task"]
    project = context["layers"]["project"]
    collab = context["layers"]["collaboration"]
    budget = context["budget"]
    out = ["# Task context", ""]
    out += ["## Goal", task["goal"] or "(none)", ""]
    out += ["## Class", task["class"], ""]
    out += ["## Target files"] + [f"- `{p}`" for p in task["targets"]] + [""]
    out += ["## Acceptance"]
    out += [f"- [{'x' if i['checked'] else ' '}] {i['text']}" for i in task["acceptance"]] or ["(none)"]
    out += [""]
    out += ["## Blockers"] + (["- " + b for b in task["blockers"]] or ["(none)"]) + [""]
    out += ["## Mandatory rules"]
    out += [f"- `{r['path']}` blob {r['blob_sha']}" for r in project["mandatory_rules"]] + [""]
    out += ["## Collaboration"]
    out += [f"- labels: {', '.join(collab['labels']) or '(none)'}",
            f"- head SHA: {collab['head_sha'] or '(none)'}",
            f"- approval: {collab['approval_state']}"]
    for item in collab["ci_excerpts"]:
        out += [f"- CI log {item['file']}: {len(item['lines'])} line(s)"]
        out += [f"  - {line}" for line in item["lines"]]
    out += [""]
    out += ["## Budget (estimated)"]
    out += [f"- optional: {budget['optional_estimated']} of {budget['optional_limit']} tokens"
            f" (truncated: {str(budget['optional_truncated']).lower()})",
            f"- task layer: {budget['task_estimated']} tokens (never truncated)", ""]
    return "\n".join(out)


def read_body(args):
    if args.issue_body:
        try:
            with open(args.issue_body, encoding="utf-8", errors="replace") as handle:
                return handle.read()
        except OSError as exc:
            raise Refusal(f"Cannot read issue body: {exc}")
    try:
        result = subprocess.run(
            ["gh", "api", f"repos/{{owner}}/{{repo}}/issues/{int(args.issue_number)}", "--jq", ".body"],
            capture_output=True, text=True, timeout=60, check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        raise Refusal(f"gh api failed: {exc}")
    if result.returncode != 0:
        raise Refusal("gh api failed to read the issue body.")
    return result.stdout


def cmd_build(args):
    body = read_body(args)
    root = os.path.abspath(args.repo_root)
    cache_dir = args.cache_dir or os.path.join(args.out, "cache")
    rule_files = args.rule_file or MANDATORY_RULES
    context, hits, misses = build_context(
        body, root, rule_files, args.label or [], args.head_sha, cache_dir, args.budget,
        args.ci_log or [], args.approval_hash, args.body_hash)
    os.makedirs(args.out, exist_ok=True)
    with open(os.path.join(args.out, "context.json"), "w", encoding="utf-8") as handle:
        handle.write(json.dumps(context, sort_keys=True, indent=2, ensure_ascii=False) + "\n")
    with open(os.path.join(args.out, "context.md"), "w", encoding="utf-8") as handle:
        handle.write(render_markdown(context))
    print(f"context written to {args.out} (cache hits {hits}, misses {misses})")
    return 0


def main(argv):
    parser = argparse.ArgumentParser(prog="context_builder.py", description=__doc__.split("\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)
    build = sub.add_parser("build", help="Build context.json and context.md for one issue.")
    source = build.add_mutually_exclusive_group(required=True)
    source.add_argument("--issue-body", help="File with the issue body (tested route).")
    source.add_argument("--issue-number", type=int, help="Read the body with gh api.")
    build.add_argument("--out", required=True, help="Output directory.")
    build.add_argument("--label", action="append", help="Live label (repeatable).")
    build.add_argument("--head-sha", help="Head SHA of the pull request branch.")
    build.add_argument("--repo-root", default=".", help="Repository root (default: .).")
    build.add_argument("--rule-file", action="append",
                       help="Mandatory rule file (repeatable; replaces the default list).")
    build.add_argument("--cache-dir", help="Cache directory (default: <out>/cache).")
    build.add_argument("--ci-log", action="append", help="CI log file (repeatable).")
    build.add_argument("--approval-hash", help="Approved body hash (12 hex characters).")
    build.add_argument("--body-hash", help="Body hash to check against the computed one.")
    build.add_argument("--budget", type=int, default=DEFAULT_BUDGET,
                       help="Optional-content budget in estimated tokens.")
    args = parser.parse_args(argv)
    try:
        return cmd_build(args)
    except Refusal as exc:
        print(f"context_builder: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
