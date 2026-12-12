"""Pure task router for #1035 (P0-3). No network, git, GitHub call, or disk I/O.

The caller supplies pages of task records (plain dicts, schema_version 1 of
gelistirme/dongu/loop-v3-veri-sozlesmesi.md) and a quota state. The caller
reads live labels, approvals and pause state, and verifies approval authors.
This helper decides order and eligibility; it cannot authenticate its input.
It never changes a label, writes a comment, or sends a dispatch. Dispatch
wiring (.github/workflows) is out of scope.

Quota state (all keys required except max_new; fail closed when invalid):
  paused:      bool. True when #344 carries loop:pause or the read failed.
  owner_slots: {owner: int >= 0}. New assignments allowed in this turn.
               An owner that is absent or 0 is exhausted.
  max_new:     optional int >= 0, default 33 (README 12, "Dispatch target").
               Caps the new-work lane for deepseek only.

70/30 split (belgeler/GRISTORA-PROJE-TALIMATLARI.md line 55): for deepseek,
70 percent of slots are backlog work (a record with a PR: ci_fix, review_ready,
merge_ready), 30 percent are new independent work (reason "ready", no PR).
The ratio is not a fixed quota. A slot that one lane cannot use moves to the
other lane. An empty queue is never filled with extra work.

Assumptions (most conservative reading, fail closed):
  A1. The split applies to deepseek only. Other owners use their own slot count
      and no lane split.
  A2. Backlog gets ceil(0.7 * slots); new work gets the rest.
  A3. Order inside a lane is issue_number ascending. The documents define no
      priority; this is deterministic.
  A4. Approval "expired" means stale: approval_hash differs from body_hash.
      The contract has no timestamp, so no time expiry exists.
  A5. Every class C task needs a valid approval, for every owner.
  A6. A path set that touches a dependency file needs approval.deps = true,
      in any class. Absent approval means dependency_unapproved.
  A7. hard paths never go to deepseek (sahiplik matrix). Other owners are not
      blocked by this helper.
  A8. Paths overlap when equal, or when one is a directory prefix of the other
      ("dir/", "dir/**"). Overlap with an active or already selected task
      serializes: the later task is skipped with path_conflict.
  A9. Records with dispatch_state dispatched or running hold path locks and
      get a skipped/claim_active decision. Other states (succeeded, failed,
      skipped, blocked) produce no decision and hold no lock.
  A10. A truncated listing (has_more=True) or a non-list page blocks everything
      with read_error. A repeated issue_number keeps the first record only.
  A11. Migration number conflicts and shared-state conflicts are not
      implemented; the contract gives no input field for them.
  A12. A global pause skips every candidate (paused). A record-level pause
      (paused=true or loop:pause) is skipped; loop:needs-owner alone gives
      needs_owner.
"""

import re

DEFAULT_MAX_NEW = 33
CLASSES = frozenset({"A", "B", "C"})
OWNER_LABELS = {"assigned-" + o: o for o in
                ("claude", "chatgpt", "deepseek", "kaptan", "codex", "copilot")}
STATUSES = frozenset({"status:ready", "status:in-progress", "status:review"})
BACKLOG_REASONS = frozenset({"ci_fix", "review_ready", "merge_ready"})
ACTIVE_STATES = frozenset({"dispatched", "running"})
HEX12 = re.compile(r"[0-9a-f]{12}\Z")
DEPENDENCY_NAMES = frozenset({
    "package.json", "package-lock.json", "pnpm-lock.yaml", "yarn.lock",
    "Cargo.toml", "Cargo.lock", "pyproject.toml", "poetry.lock",
    "Package.swift", "Package.resolved", "Podfile", "Podfile.lock",
})
HARD_PREFIXES = (".github/", "adr/", "gelistirme/",
                 "ios/DemlemeUITests/Baselines/")
HARD_FILES = frozenset({"CLAUDE.md", "AGENTS.md", "OTURUM.md"})


def _is_int(value):
    return type(value) is int


def _norm(path):
    p = path[:-3] if path.endswith("/**") else path
    return p.rstrip("/")


def _overlap(a, b):
    a, b = _norm(a), _norm(b)
    return a == b or a.startswith(b + "/") or b.startswith(a + "/")


def _paths_overlap(first, second):
    return any(_overlap(a, b) for a in first for b in second)


def _hard(path):
    name = path.rsplit("/", 1)[-1]
    return (path in HARD_FILES or path.startswith(HARD_PREFIXES)
            or name == "CLAUDE.md" or "-snapshots/" in path
            or name.startswith(".env"))


def _dependency(path):
    return path.rsplit("/", 1)[-1] in DEPENDENCY_NAMES


def _valid_quota(quota):
    if not isinstance(quota, dict) or not isinstance(quota.get("paused"), bool):
        return False
    slots = quota.get("owner_slots")
    if not isinstance(slots, dict) or not all(
            isinstance(k, str) and _is_int(v) and v >= 0 for k, v in slots.items()):
        return False
    max_new = quota.get("max_new", DEFAULT_MAX_NEW)
    return _is_int(max_new) and max_new >= 0


def _record_ok(task):
    """Shape check for the fields this router reads."""
    if not isinstance(task, dict) or not _is_int(task.get("issue_number")) \
            or task["issue_number"] <= 0:
        return False
    labels, paths = task.get("labels"), task.get("path_set")
    return (isinstance(labels, list) and all(isinstance(x, str) for x in labels)
            and isinstance(paths, list)
            and all(isinstance(p, str) and p for p in paths)
            and isinstance(task.get("paused"), bool)
            and isinstance(task.get("dispatch_state"), str)
            and isinstance(task.get("dispatch_reason"), str)
            and (task.get("pr_number") is None or _is_int(task["pr_number"])))


def _decision(task, state, reason, owner=None, lane=None):
    number = task.get("issue_number") if isinstance(task, dict) else None
    ok = _is_int(number)
    return {"task_id": f"issue-{number}" if ok else None,
            "issue_number": number if ok else None,
            "owner": owner, "lane": lane,
            "dispatch_state": state, "dispatch_reason": reason}


def _owner(task):
    """Return (owner, reason). Reason is None when exactly one owner is valid."""
    owners = {x for x in task["labels"] if x.startswith("assigned-")}
    if not owners:
        return None, "no_owner"
    if len(owners) > 1:
        return None, "multiple_owners"
    owner = OWNER_LABELS.get(next(iter(owners)))
    if owner is None or task.get("owner") not in (None, owner):
        return None, "owner_mismatch"
    return owner, None


def _approval_reason(task):
    """Return a reason code when approval blocks assignment, else None."""
    approval = task.get("approval")
    is_c = task.get("class") == "C"
    need_deps = any(_dependency(p) for p in task["path_set"])
    if not is_c and not need_deps:
        return "approval_missing" if approval is not None else None
    if approval is None:
        return "approval_missing" if is_c else "dependency_unapproved"
    if not isinstance(approval, dict) or not _is_int(approval.get("comment_id")):
        return "approval_missing"
    a_hash, b_hash = approval.get("approval_hash"), approval.get("body_hash")
    if not (isinstance(a_hash, str) and isinstance(b_hash, str)
            and HEX12.fullmatch(a_hash) and HEX12.fullmatch(b_hash)):
        return "approval_missing"
    if approval.get("valid") is not True or a_hash != b_hash:
        return "approval_stale"
    if need_deps and approval.get("deps") is not True:
        return "dependency_unapproved"
    return None


def _screen(task):
    """Return (owner, lane, reason). Reason is None for an eligible record."""
    labels = task["labels"]
    if task["paused"] or "loop:pause" in labels:
        return None, None, "paused"
    if "loop:needs-owner" in labels:
        return None, None, "needs_owner"
    owner, reason = _owner(task)
    if reason:
        return None, None, reason
    statuses = [x for x in labels if x.startswith("status:")]
    if (task.get("class") not in CLASSES or len(statuses) != 1
            or statuses[0] not in STATUSES):
        return owner, None, "read_error"
    if not task["path_set"]:
        return owner, None, "empty_path_set"
    has_pr = task.get("pr_number") is not None
    code = task["dispatch_reason"]
    if code == "ready" and not has_pr:
        lane = "new"
    elif code in BACKLOG_REASONS and has_pr:
        lane = "backlog"
    else:
        return owner, None, "read_error"
    if owner in {"deepseek", "kaptan"} and any(_hard(p) for p in task["path_set"]):
        return owner, lane, "hard_path"
    return owner, lane, _approval_reason(task)


def route_pages(pages, quota, has_more=False):
    """Route tasks from pages of records. Returns ordered decisions.

    Each decision is a dict: task_id, issue_number, owner, lane,
    dispatch_state ("candidate" means assign now, else "skipped" or "blocked")
    and dispatch_reason. Assigned decisions come first, in assignment order,
    then the others in issue_number order.
    """
    if has_more is not False or not isinstance(pages, list) \
            or not all(isinstance(p, list) for p in pages):
        return [_decision({}, "blocked", "read_error")]
    records = [t for page in pages for t in page]
    if not _valid_quota(quota):
        return [_decision(t, "blocked", "read_error") for t in records] \
            or [_decision({}, "blocked", "read_error")]

    decisions, seen, items, locks, pending = [], set(), [], [], []
    for task in records:
        if not _record_ok(task):
            decisions.append(_decision(task, "blocked", "read_error"))
        elif task["issue_number"] in seen:
            decisions.append(_decision(task, "skipped", "duplicate"))
        else:
            seen.add(task["issue_number"])
            items.append(task)
    items.sort(key=lambda t: t["issue_number"])

    for task in items:
        state = task["dispatch_state"]
        if state in ACTIVE_STATES:
            locks.append(task["path_set"])
            decisions.append(_decision(task, "skipped", "claim_active"))
        elif state == "candidate":
            owner, lane, reason = _screen(task)
            if reason:
                kind = "skipped" if reason in {"paused", "needs_owner"} else "blocked"
                decisions.append(_decision(task, kind, reason, owner, lane))
            elif quota["paused"]:
                decisions.append(_decision(task, "skipped", "paused", owner, lane))
            else:
                pending.append((task, owner, lane))
        # A9: other states produce no decision.

    chosen = _assign(pending, quota, locks, decisions)
    decisions.sort(key=lambda d: (d["issue_number"] is None, d["issue_number"] or 0))
    return chosen + decisions


def route(tasks, quota):
    """Route one page of records. Same result as route_pages([tasks], quota)."""
    return route_pages([tasks], quota)


def _assign(pending, quota, locks, decisions):
    slots = dict(quota["owner_slots"])
    max_new = quota.get("max_new", DEFAULT_MAX_NEW)
    chosen, taken = [], set()
    used = {"backlog": 0, "new": 0}

    def take(entry):
        task, owner, lane = entry
        if slots.get(owner, 0) <= 0:
            return
        taken.add(task["issue_number"])
        if any(_paths_overlap(task["path_set"], held) for held in locks):
            decisions.append(_decision(task, "skipped", "path_conflict", owner, lane))
            return
        locks.append(task["path_set"])
        slots[owner] -= 1
        used[lane] += 1
        chosen.append(_decision(task, "candidate", task["dispatch_reason"], owner, lane))

    for entry in pending:
        if entry[1] != "deepseek":
            take(entry)

    ds = [e for e in pending if e[1] == "deepseek"]
    total = slots.get("deepseek", 0)
    backlog_cap = (7 * total + 9) // 10

    def run(lane, cap):
        for entry in ds:
            if entry[2] != lane or entry[0]["issue_number"] in taken:
                continue
            if used[lane] >= cap or (lane == "new" and used["new"] >= max_new):
                break
            take(entry)

    run("backlog", backlog_cap)
    run("new", total - backlog_cap)
    # Redistribution: a slot one lane cannot use moves to the other (backlog first).
    run("backlog", total)
    run("new", total)

    for task, owner, lane in pending:
        if task["issue_number"] not in taken:
            decisions.append(_decision(task, "skipped", "capacity", owner, lane))
    return chosen

