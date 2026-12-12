#!/usr/bin/env python3
"""Intelligent task router (issue #712, P0-3, first deliverable). Dry run only.

Standard library only. The router reads a snapshot of issues and prints which items it would
route and which it would skip, with a reason for each. It never dispatches, comments, labels
or merges. It treats every issue string as untrusted data: it parses text and never executes it.

Commands:
  route --snapshot <file.json> [--pause] [--budget-new N] [--repo-root <dir>]
        [--format json|text|both]
      Print the routing decision for each open item. Default format is json. Default budget
      is 5 new routes in one run (the workflow cap of 5 dispatches per run).
  fetch --repo <owner/name> --out <file.json>
      Read the issues and pull requests with "gh api" (per_page=100, one request for each page)
      and write the snapshot. Duplicate issue numbers are removed (first one wins) and the count
      goes to stderr as "deduplicated N". Exit 2 when the snapshot is incomplete (page cap of 50
      reached, or a short page while the Link header says more pages exist). The paging logic
      (paginate) takes a page-fetching callable and is tested offline; the gh calls are not.

Snapshot: an object {"complete": true|false, "pages": N, "issues": [...]} written by fetch.
route also reads a bare JSON list; a bare list counts as complete and route prints a one-line
warning on stderr (no completeness marker). Each item has number, title, state (open|closed), labels (names),
body, assignees (logins). Optional fields:
  pr               {"number", "state", "ci": "failure|pending|success", "review": "approved|..."}
  approval_hash    12 hex characters from the approval comment (not read from GitHub here)
  approval_stale   true when the approval comment hash differs from the body hash
  control          true for the control issue (number 344 is always the control issue)
A snapshot with "complete": false (or "has_more": true) is one page only: route exits 2.
The key "items" is accepted as an alias of "issues".

Priority tiers (lower first, then issue number):
  1 unresolved code CI or fix   2 incomplete acceptance   3 eligible green review or merge
  4 dependencies unlocked       5 independent ready development

Lanes: deepseek, claude, chatgpt. Anything else is skipped with reason "no lane".
Skip reasons: paused, needs-owner, missing labels, not ready, blocked by, class C approval missing,
stale approval, no lane, duplicate owner, path lock, over budget.

Exit codes: 0 success, 1 fail closed (reason on stderr), 2 usage error or incomplete page.
Do not write secrets in this file.
"""
import argparse
import fnmatch
import json
import os
import re
import subprocess
import sys

CONTROL_NUMBER = 344
DEFAULT_BUDGET = 5
PER_PAGE = 100
MAX_PAGES = 50

L_PAUSE = "loop:pause"
L_NEEDS_OWNER = "loop:needs-owner"
L_READY = "status:ready"
L_DEEPSEEK = "assigned-deepseek"
L_CHATGPT = "assigned-chatgpt"
L_CLAUDE = "assigned-claude"
OWNER_LANES = {L_DEEPSEEK: "deepseek", L_CHATGPT: "chatgpt", L_CLAUDE: "claude"}

APPROVAL_NOTE = re.compile(r"(?:/c-onay|onay[ _-]?hash)[: \t]+([0-9a-f]{12})\b", re.I)


class Refusal(Exception):
    """Fail-closed condition. The message goes to stderr."""


class IncompletePage(Exception):
    pass


def normalize(body):
    return (body or "").replace("\r\n", "\n").replace("\r", "\n")


def strip_comments(text):
    return re.sub(r"<!--.*?-->", "", text, flags=re.S)


def heading_of(line):
    match = re.match(r"^\s{0,3}#{1,6}\s*(.*?)\s*#*\s*$", line)
    return match.group(1).strip().casefold() if match else None


def parse_targets(body):
    """Backticked paths under "Hedef Dosyalar" (same logic as deepseek-gate.py)."""
    paths = []
    inside = False
    for line in strip_comments(normalize(body)).splitlines():
        heading = heading_of(line)
        if heading is not None:
            inside = heading.startswith("hedef dosyalar")
            continue
        if inside:
            for token in re.findall(r"`([^`\n]+)`", line):
                token = token.strip()
                if token and token not in paths:
                    paths.append(token)
    return paths


def parse_checklist(body, section):
    """Checklist items [(checked, text)] under a heading that starts with `section`."""
    items = []
    inside = False
    for line in strip_comments(normalize(body)).splitlines():
        heading = heading_of(line)
        if heading is not None:
            inside = heading.startswith(section)
            continue
        if inside:
            match = re.match(r"^\s*[-*]\s*\[( |x|X)\]\s*(.*)$", line)
            if match and match.group(2).strip():
                items.append((match.group(1) != " ", match.group(2).strip()))
    return items


def parse_blockers(body):
    """Issue numbers named on "Bağımlılık" lines."""
    numbers = []
    for line in strip_comments(normalize(body)).splitlines():
        if re.search(r"Bağımlılık\s*:", line, re.I):
            for num in re.findall(r"#(\d+)", line):
                if int(num) not in numbers:
                    numbers.append(int(num))
    return numbers


def declared_class_c(body):
    checked = [t for ok, t in parse_checklist(body, "sınıf") if ok]
    return any(t.startswith("C") for t in checked)


def load_protected(repo_root):
    path = os.path.join(repo_root, ".github", "korumali-yollar.txt")
    patterns = []
    try:
        with open(path, encoding="utf-8") as handle:
            for line in handle:
                line = line.strip()
                if line and not line.startswith("#"):
                    patterns.append(line)
    except OSError as exc:
        raise Refusal("cannot read protected list %s: %s" % (path, exc))
    return patterns


def is_protected(path, patterns):
    for pattern in patterns:
        if fnmatch.fnmatchcase(path, pattern):
            return True
        if pattern.startswith("**/") and fnmatch.fnmatchcase(path, pattern[3:]):
            return True
    return False


def load_snapshot(path):
    try:
        with open(path, encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError) as exc:
        raise Refusal("cannot read snapshot %s: %s" % (path, exc))
    if isinstance(data, dict):
        if data.get("complete") is False or data.get("has_more") is True:
            raise IncompletePage("incomplete page")
        data = data["issues"] if "issues" in data else data.get("items")
    else:
        sys.stderr.write("warning: snapshot has no completeness marker (bare list)\n")
    if not isinstance(data, list):
        raise Refusal("snapshot must be a JSON list of issues")
    seen = set()
    items = []
    for raw in data:
        if not isinstance(raw, dict) or not isinstance(raw.get("number"), int):
            raise Refusal("snapshot item without integer number")
        if raw["number"] not in seen:  # deduplicate by number, first one wins
            seen.add(raw["number"])
            items.append(raw)
    return items


def is_open(item):
    return str(item.get("state", "open")).lower() == "open"


def owner_lane(labels):
    for label in sorted(OWNER_LANES):
        if label in labels:
            return OWNER_LANES[label]
    return None


def classify_item(item, state_by_number, protected):
    """Return the facts the router needs about one open item."""
    body = item.get("body") or ""
    labels = set(item.get("labels") or [])
    paths = parse_targets(body)
    class_c = declared_class_c(body) or any(is_protected(p, protected) for p in paths)
    blockers = parse_blockers(body)
    # A blocker that is not in the snapshot counts as open (fail closed).
    open_blockers = [n for n in blockers if state_by_number.get(n, "open") == "open"]
    pr = item.get("pr") if isinstance(item.get("pr"), dict) else None
    unchecked = any(not ok for ok, _ in parse_checklist(body, "kabul kriterleri"))
    pr_open = pr is not None and pr.get("state", "open") == "open"
    tier = 5
    if pr_open and pr.get("ci") == "failure":
        tier = 1
    elif pr_open and unchecked:
        tier = 2
    elif pr_open and pr.get("ci") == "success":
        tier = 3
    elif blockers and not open_blockers:
        tier = 4
    return {
        "labels": labels, "paths": paths, "class_c": class_c, "blockers": blockers,
        "open_blockers": open_blockers, "pr": pr, "tier": tier,
    }


def decide(item, facts, pause):
    """Return (lane, skip_reason, detail, note) before the cross-item checks."""
    labels = facts["labels"]
    lane = owner_lane(labels)
    if pause:
        return lane, "paused", None, None
    if L_NEEDS_OWNER in labels:
        return lane, "needs-owner", None, None
    has_status = any(l.startswith("status:") for l in labels)
    pr_item = facts["tier"] <= 3
    if not pr_item:
        if not has_status:
            return lane, "missing labels", None, None
        if L_READY not in labels:
            return lane, "not ready", None, None
    if facts["open_blockers"]:
        return lane, "blocked by", facts["open_blockers"], None
    if facts["tier"] == 3:
        return ("claude" if facts["class_c"] else "chatgpt"), None, None, "green review or merge"
    if lane is None:
        if facts["class_c"]:
            return "claude", None, None, "class C without approval hash"
        return None, "no lane", None, None
    note = None
    if facts["class_c"] and lane in ("deepseek", "chatgpt"):
        noted = APPROVAL_NOTE.search(item.get("body") or "")
        comment = item.get("approval_hash")
        if item.get("approval_stale") is True:
            return lane, "stale approval", None, None
        if noted and comment and noted.group(1).lower() != str(comment).lower():
            return lane, "stale approval", None, None
        if not noted and not comment and lane != "deepseek":
            return lane, "class C approval missing", None, None
        if lane == "deepseek":
            # Owner decision 2026-12-06 (DS-C2, PR #1079): class C needs no per-issue approval for DeepSeek.
            note = "C, no approval needed (2026-12-06)"
    return lane, None, None, note


def route(items, pause_flag, budget, protected):
    state_by_number = {i["number"]: ("open" if is_open(i) else "closed") for i in items}
    control_pause = any(
        L_PAUSE in (i.get("labels") or [])
        and (i["number"] == CONTROL_NUMBER or i.get("control") is True)
        for i in items
    )
    pause = bool(pause_flag or control_pause)
    candidates = []
    for item in items:
        if not is_open(item):
            continue
        if item["number"] == CONTROL_NUMBER or item.get("control") is True:
            continue
        facts = classify_item(item, state_by_number, protected)
        candidates.append((facts["tier"], item["number"], item, facts))
    candidates.sort(key=lambda c: (c[0], c[1]))

    out = []
    routed_first = {}  # first target path -> issue number
    claimed = {}       # path -> issue number
    new_routes = 0
    for tier, number, item, facts in candidates:
        lane, reason, detail, note = decide(item, facts, pause)
        paths = facts["paths"]
        if reason is None and paths:
            first = paths[0]
            if first in routed_first:
                reason, detail = "duplicate owner", [routed_first[first]]
            else:
                hit = sorted({claimed[p] for p in paths if p in claimed})
                if hit:
                    reason, detail = "path lock", hit
        if reason is None and new_routes >= budget:
            reason = "over budget"
        entry = {
            "number": number,
            "title": item.get("title", ""),
            "tier": tier,
            "decision": "skip" if reason else "route",
            "lane": lane,
            "reason": reason if reason else (note or "ready"),
        }
        if detail:
            entry["detail"] = detail
        if reason is None:
            new_routes += 1
            if note:
                entry["note"] = note
            for p in paths:
                claimed.setdefault(p, number)
            if paths:
                routed_first.setdefault(paths[0], number)
        out.append(entry)
    return {
        "dry_run": True,
        "paused": pause,
        "budget_new": budget,
        "routed": new_routes,
        "skipped": len(out) - new_routes,
        "candidates": out,
    }


def render_json(result):
    return json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True)


def render_text(result):
    lines = ["%-7s %-5s %-8s %-9s %s" % ("number", "tier", "decision", "lane", "reason")]
    for c in result["candidates"]:
        reason = c["reason"]
        if c.get("detail"):
            reason += " " + ", ".join("#%s" % n for n in c["detail"])
        lines.append("%-7s %-5s %-8s %-9s %s" % (
            "#%d" % c["number"], c["tier"], c["decision"], c["lane"] or "-", reason))
    lines.append("routed %d, skipped %d, budget %d, paused %s" % (
        result["routed"], result["skipped"], result["budget_new"], str(result["paused"]).lower()))
    return "\n".join(lines)


# ---- fetch (online; not covered by the offline tests) ----

def gh_json(args):
    proc = subprocess.run(["gh", "api"] + args, capture_output=True, text=True, timeout=120, check=False)
    if proc.returncode != 0:
        raise Refusal("gh api failed: %s" % proc.stderr.strip()[:200])
    try:
        return json.loads(proc.stdout)
    except ValueError:
        raise Refusal("gh api returned invalid JSON")


def pr_facts(repo, number):
    pull = gh_json(["repos/%s/pulls/%d" % (repo, number)])
    sha = pull.get("head", {}).get("sha")
    ci = "pending"
    if sha:
        runs = gh_json(["repos/%s/commits/%s/check-runs?per_page=100" % (repo, sha)]).get("check_runs", [])
        if any(r.get("conclusion") in ("failure", "timed_out", "cancelled") for r in runs):
            ci = "failure"
        elif runs and all(r.get("status") == "completed" for r in runs):
            ci = "success"
    return {"number": number, "state": pull.get("state", "open"), "ci": ci, "head_sha": sha}


def paginate(fetch_page, per_page=PER_PAGE, max_pages=MAX_PAGES):
    """Read pages with fetch_page(n) -> (rows, has_more). Return (rows, pages, complete).

    has_more is true when the Link header names a next page. The result is incomplete when the
    page cap is reached with more pages left, or when a page has fewer rows than per_page while
    has_more is true.
    """
    rows = []
    for page in range(1, max_pages + 1):
        batch, has_more = fetch_page(page)
        if not isinstance(batch, list):
            raise Refusal("unexpected gh api answer")
        rows.extend(batch)
        if not has_more:
            return rows, page, True
        if len(batch) < per_page:
            return rows, page, False
    return rows, max_pages, False


def gh_page(repo, page):
    """Run gh api for one page. Return (rows, has_more) from the body and the Link header."""
    url = "repos/%s/issues?state=all&per_page=%d&page=%d" % (repo, PER_PAGE, page)
    proc = subprocess.run(["gh", "api", "-i", url], capture_output=True, text=True, timeout=120, check=False)
    if proc.returncode != 0:
        raise Refusal("gh api failed: %s" % proc.stderr.strip()[:200])
    head, sep, payload = proc.stdout.replace("\r\n", "\n").partition("\n\n")
    if not sep:
        raise Refusal("gh api returned no header block")
    has_more = any(
        line.lower().startswith("link:") and 'rel="next"' in line for line in head.splitlines())
    try:
        return json.loads(payload), has_more
    except ValueError:
        raise Refusal("gh api returned invalid JSON")


def fetch(repo, out_path, fetch_page=None, pr_lookup=None):
    """Write the snapshot object. Return True when complete. Both callables are injectable."""
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo):
        raise Refusal("bad repo name")
    items, pages, complete = paginate(fetch_page or (lambda n: gh_page(repo, n)))
    pr_lookup = pr_lookup or (lambda n: pr_facts(repo, n))
    seen = set()
    unique = []
    for raw in items:
        if raw["number"] not in seen:  # first occurrence wins
            seen.add(raw["number"])
            unique.append(raw)
    sys.stderr.write("deduplicated %d\n" % (len(items) - len(unique)))
    snap = []
    for raw in unique:
        entry = {
            "number": raw["number"],
            "title": raw.get("title", ""),
            "state": raw.get("state", "open"),
            "labels": sorted(l["name"] for l in raw.get("labels", []) if isinstance(l, dict) and "name" in l),
            "body": raw.get("body") or "",
            "assignees": sorted(a["login"] for a in raw.get("assignees", []) if isinstance(a, dict) and "login" in a),
        }
        if "pull_request" in raw and entry["state"] == "open":
            entry["pr"] = pr_lookup(raw["number"])
        snap.append(entry)
    snap.sort(key=lambda e: e["number"])
    with open(out_path, "w", encoding="utf-8") as handle:
        json.dump({"complete": complete, "pages": pages, "issues": snap}, handle, ensure_ascii=False, indent=2)
        handle.write("\n")
    return complete


def build_parser():
    parser = argparse.ArgumentParser(prog="task_router.py", description="Dry-run task router (P0-3).")
    sub = parser.add_subparsers(dest="command", required=True)
    r = sub.add_parser("route", help="route a snapshot (dry run)")
    r.add_argument("--snapshot", required=True)
    r.add_argument("--pause", action="store_true")
    r.add_argument("--budget-new", type=int, default=DEFAULT_BUDGET)
    r.add_argument("--repo-root", default=".")
    r.add_argument("--format", choices=["json", "text", "both"], default="json")
    f = sub.add_parser("fetch", help="write a snapshot with gh api")
    f.add_argument("--repo", required=True)
    f.add_argument("--out", required=True)
    return parser


def main(argv=None):
    args = build_parser().parse_args(argv)
    try:
        if args.command == "route":
            if args.budget_new < 0:
                raise Refusal("--budget-new must not be negative")
            items = load_snapshot(args.snapshot)
            result = route(items, args.pause, args.budget_new, load_protected(args.repo_root))
            if args.format in ("json", "both"):
                print(render_json(result))
            if args.format == "both":
                print()
            if args.format in ("text", "both"):
                print(render_text(result))
        else:
            if not fetch(args.repo, args.out):
                raise IncompletePage("incomplete page")
    except IncompletePage:
        sys.stderr.write("incomplete page\n")
        return 2
    except Refusal as exc:
        sys.stderr.write("refused: %s\n" % exc)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
