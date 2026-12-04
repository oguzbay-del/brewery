"""Plan Loop v3 work from a verified GitHub snapshot.

The caller collects every issue page, verifies issue/PR linkage, computes the
merge base and rechecks live state before any write. Each page has "issues"
and "has_next_page". Each issue has live labels, paths, dependency/claim/quiet
flags and its linked open PRs. PRs carry current-head CI and review evidence.
Pass the protected and hard globs and dependency names from the current
rules, and capacity after active work and approved costs are accounted for.
No I/O or dispatch takes place here.
"""

from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta
from fnmatch import fnmatchcase
import re


OWNERS = {"chatgpt", "codex", "claude", "deepseek", "copilot"}
CLASS_A = (
    "belgeler/**", "marketing-site/**", "web-stratejisi/**",
    "**/tests/**", "web/e2e/**", "*.test.ts", "sunucu/crates/e2e/**",
)
CLASS_B = ("web/src/**", "altyapi/compose/**")
NEVER_WRITE = ("**/.env", "**/.env.*", "**/*-snapshots/**", "ios/DemlemeUITests/Baselines/**")
STATUSES = {"status:ready", "status:in-progress", "status:review", "status:blocked"}
SHA = re.compile(r"[0-9a-f]{40}")
APPROVAL_HASH = re.compile(r"[0-9a-f]{12}")
MIGRATION = re.compile(r"(?:^|/)migrations/([0-9]+)[_.]")
DEEPSEEK_DISPATCH_LIMIT = 33


@dataclass(frozen=True)
class PathPolicy:
    """Trusted patterns from the pinned main rules, including EXTRA_CLASS_C."""

    protected: tuple[str, ...]
    hard: tuple[str, ...]
    dependency_files: frozenset[str]


def _matches(path, patterns):
    return any(fnmatchcase(path, pattern) or (
        pattern.startswith("**/") and fnmatchcase(path, pattern[3:])
    ) for pattern in patterns)


def _positive_int(value):
    return type(value) is int and value > 0


def _strings(value):
    if not isinstance(value, list) or any(not isinstance(item, str) or not item for item in value):
        return None
    return sorted(set(value))


def _paths(value):
    paths = _strings(value)
    if paths is None or any(
        any(part in {"", ".", ".."} for part in path.split("/"))
        or any(char in "\\*?[]" or ord(char) < 32 for char in path)
        for path in paths
    ):
        return None
    return paths


def _classify(paths, policy):
    hard = any(_matches(path, policy.hard) for path in paths)
    deps = any(path.rsplit("/", 1)[-1] in policy.dependency_files for path in paths)
    if hard or deps or any(_matches(path, policy.protected) for path in paths):
        return "C", hard, deps
    if any(not _matches(path, CLASS_A + CLASS_B) for path in paths):
        return "C", hard, deps
    task_class = "B" if any(_matches(path, CLASS_B) for path in paths) else "A"
    return task_class, hard, deps


def _collect_pages(pages):
    """Deduplicate exact copies; any missing page prevents all dispatch."""
    if not isinstance(pages, list):
        return {}, False
    issues = {}
    conflicting = set()
    complete = bool(pages)
    for index, page in enumerate(pages):
        if not isinstance(page, dict):
            complete = False
            continue
        page_issues = page.get("issues")
        if page.get("has_next_page") is not (index < len(pages) - 1):
            complete = False
        if not isinstance(page_issues, list):
            complete = False
            continue
        for issue in page_issues:
            number = issue.get("issue_number") if isinstance(issue, dict) else None
            if not _positive_int(number):
                complete = False
                continue
            if number in issues and issues[number] != issue:
                conflicting.add(number)
            issues[number] = issue
    for number in conflicting:
        issues[number] = {"issue_number": number}
    return issues, complete


def _approval(value):
    if not isinstance(value, dict):
        return None
    result = {key: value.get(key) for key in
              ("approval_hash", "body_hash", "deps", "comment_id", "valid")}
    for key in ("approval_hash", "body_hash"):
        if not isinstance(result[key], str) or not APPROVAL_HASH.fullmatch(result[key]):
            return None
    if (type(result["deps"]) is not bool or type(result["valid"]) is not bool
            or not _positive_int(result["comment_id"])):
        return None
    result["valid"] = result["valid"] and result["approval_hash"] == result["body_hash"]
    return result


def _record(issue, pr, labels, paths, task_class, owner, paused, observed_at):
    number = issue["issue_number"]
    head = pr.get("head_sha") if pr else None
    base = pr.get("base_sha") if pr else None
    head = head if isinstance(head, str) and SHA.fullmatch(head) else None
    base = base if isinstance(base, str) and SHA.fullmatch(base) else None
    fix_round = pr.get("fix_round") if pr else 0
    if type(fix_round) is not int or not 0 <= fix_round <= 2:
        fix_round = None
    return {
        "schema_version": 1,
        "task_id": f"issue-{number}",
        "issue_number": number,
        "pr_number": pr.get("pr_number") if pr and _positive_int(pr.get("pr_number")) else None,
        "class": task_class,
        "owner": owner,
        "head_sha": head,
        "base_sha": base,
        "labels": labels,
        "paused": paused,
        "approval": _approval(issue.get("approval")) if task_class == "C" else None,
        "path_set": paths,
        "path_source": "pr_diff" if pr else "issue_targets",
        "fix_round": fix_round,
        "dispatch_state": "blocked",
        "dispatch_reason": "read_error",
        "run_id": None,
        "idempotency_key": f"issue-{number}:{head[:7] if head else 'none'}:dispatch:{fix_round or 0}",
        "observed_at": observed_at,
    }


def _gate(issue, pr, record, issue_labels, pr_labels, complete, hard, deps):
    labels = set(record["labels"] or ())
    owners = [label for label in issue_labels or () if label.startswith("assigned-")]
    statuses = labels & STATUSES
    if record["paused"] is True:
        return "needs_owner" if "loop:needs-owner" in labels and "loop:pause" not in labels else "paused"
    if (not complete or type(record["paused"]) is not bool or issue.get("state") != "open"
            or issue_labels is None or pr_labels is None):
        return "read_error"
    if not owners:
        return "no_owner"
    if len(owners) > 1:
        return "multiple_owners"
    if not record["owner"] or any(
        label.startswith("assigned-") and label != owners[0] for label in pr_labels
    ):
        return "owner_mismatch"
    if len(statuses) != 1:
        return "read_error"
    if "status:blocked" in statuses:
        return "needs_owner"
    if issue.get("dependencies_met") is False:
        return "dependency_open"
    if (issue.get("dependencies_met") is not True or type(issue.get("claim_active")) is not bool
            or type(issue.get("quiet_time")) is not bool):
        return "read_error"
    if issue["claim_active"]:
        return "claim_active"
    if issue["quiet_time"]:
        return "quiet_time"
    if record["path_set"] is None:
        return "read_error"
    if not record["path_set"]:
        return "empty_path_set"
    if (hard and record["owner"] != "claude") or any(
        _matches(path, NEVER_WRITE) for path in record["path_set"]
    ):
        return "hard_path"
    if record["owner"] == "copilot":
        return "owner_mismatch"
    if record["class"] == "C" and record["owner"] == "deepseek":
        approval = record["approval"]
        if approval is None:
            return "approval_missing" if issue.get("approval") is None else "approval_stale"
        if not approval["valid"]:
            return "approval_stale"
        if deps and not approval["deps"]:
            return "dependency_unapproved"
    if pr:
        if (pr.get("state") != "open" or not record["pr_number"]
                or not record["head_sha"] or not record["base_sha"]):
            return "read_error"
        if record["fix_round"] is None or not pr.get("ci_head_sha"):
            return "read_error"
        if pr["ci_head_sha"] != record["head_sha"]:
            return "stale_head"
    elif statuses != {"status:ready"}:
        return "read_error"
    return None


def _contributor(actor):
    return "chatgpt" if actor == "codex" else actor


def _action(issue, pr, record):
    """Return priority, reason, marker kind and actor for the next action."""
    owner = record["owner"]
    if not pr:
        unlocked = issue.get("dependency_unlocked") is True
        return (3 if unlocked else 4), "ready", "dispatch", owner
    if pr.get("ci") == "code_failure":
        if record["fix_round"] >= 2:
            return 0, "fix_round_cap", "ci-fix", owner
        return 0, "ci_fix", "ci-fix", owner
    if pr.get("ci") != "success" or type(pr.get("acceptance_complete")) is not bool:
        return 0, "read_error", "dispatch", owner
    review = pr.get("review_state")
    if review not in ("pending", "approved", "changes_requested"):
        return 0, "read_error", "dispatch", owner
    if review != "pending" and pr.get("review_head_sha") != record["head_sha"]:
        return 0, "stale_head", "review", owner
    reviewer = pr.get("reviewer")
    if review != "pending" and (reviewer not in ("claude", "chatgpt", "codex")
                                 or _contributor(reviewer) == _contributor(owner)):
        return 0, "owner_mismatch", "review", owner
    if not pr["acceptance_complete"] or review == "changes_requested":
        return 1, "ready", "dispatch", owner
    if review == "approved":
        if pr.get("mergeable") is not True:
            reason = "path_conflict" if pr.get("mergeable") is False else "read_error"
            return 2, reason, "merge", owner
        if record["class"] == "C":
            if reviewer != ("codex" if owner == "claude" else "claude"):
                # Owner or same-actor independent reviews need evidence that
                # cannot be inferred from the actor name.
                return 0, "owner_mismatch", "review", owner
            return 2, "merge_ready", "merge", "claude"
        return 2, "merge_ready", "merge", "chatgpt"
    reviewer = "claude" if (
        record["class"] == "C" or _contributor(owner) == "chatgpt"
    ) else "chatgpt"
    if reviewer == owner:
        reviewer = "codex"
    return 2, "review_ready", "review", reviewer


def _lock_reason(paths, locked_paths):
    if any(path == held or path.startswith(held + "/") or held.startswith(path + "/")
           for path in paths for held in locked_paths):
        return "path_conflict"
    migrations = {int(match[1]) for path in paths if (match := MIGRATION.search(path))}
    if any(int(match[1]) in migrations for path in locked_paths if (match := MIGRATION.search(path))):
        return "migration_conflict"
    return None


def _available(capacity, actor):
    limit = capacity.get(actor) if isinstance(capacity, dict) else None
    if not isinstance(limit, dict):
        return 0
    slots, quota = limit.get("available_slots"), limit.get("quota_remaining")
    if not _positive_int(slots) or not _positive_int(quota):
        return 0
    return min(slots, quota)


def plan_tasks(pages, *, global_paused, policy, capacity, active_paths,
               seen_keys, observed_at):
    """Return task records and advisory selections, both JSON serializable.

    Use None for failed pause, path-policy or lock reads. PR snapshots include
    pr_number, state, head_sha, base_sha, labels, path_set, fix_round,
    ci_head_sha, ci, acceptance_complete and review_state (with review_head_sha
    and reviewer for review results, and mergeable for approved PRs). Code CI failures must already be classified by the
    caller. Use the verified run/claim state in each issue's claim_active.
    """
    try:
        timestamp = datetime.fromisoformat(observed_at)
    except (TypeError, ValueError):
        timestamp = None
    if timestamp is None or timestamp.utcoffset() != timedelta(0):
        observed_at = None
    issues, complete = _collect_pages(pages)
    locked = _paths(active_paths)
    prior_keys = _strings(seen_keys)
    keys = set(prior_keys or ())
    records, queue, selected = [], [], []
    for issue in (issues[number] for number in sorted(issues)):
        issue_labels = _strings(issue.get("labels"))
        prs = issue.get("prs")
        pr = prs[0] if (isinstance(prs, list) and len(prs) == 1
                        and isinstance(prs[0], dict)) else None
        pr_labels = _strings(pr.get("labels")) if pr else []
        labels = (sorted(set(issue_labels + pr_labels))
                  if issue_labels is not None and pr_labels is not None else None)
        owners = [label[9:] for label in issue_labels or () if label.startswith("assigned-")]
        owner = owners[0] if len(owners) == 1 and owners[0] in OWNERS else None
        item_stop = {"loop:pause", "loop:needs-owner"} & set((issue_labels or []) + (pr_labels or []))
        paused = True if global_paused is True or item_stop else global_paused
        paths = _paths((pr or issue).get("path_set"))
        task_class, hard, deps = _classify(paths, policy) if paths and policy else (None, False, False)
        record = _record(issue, pr, labels, paths, task_class, owner, paused, observed_at)
        records.append(record)
        ready = (complete and policy is not None and (prs == [] or bool(pr))
                 and locked is not None and prior_keys is not None and observed_at is not None)
        reason = _gate(issue, pr, record, issue_labels, pr_labels, ready, hard, deps)
        if reason:
            record["dispatch_reason"] = reason
            continue
        priority, reason, kind, actor = _action(issue, pr, record)
        record["dispatch_reason"] = reason
        head = record["head_sha"]
        record["idempotency_key"] = (
            f"{record['task_id']}:{head[:7] if head else 'none'}:{kind}:{record['fix_round']}"
        )
        if reason in {"ready", "ci_fix", "review_ready", "merge_ready"}:
            queue.append((priority, record["issue_number"], actor, record))

    used, buckets = Counter(), Counter()
    total = _available(capacity, "deepseek")
    new_work = min(DEEPSEEK_DISPATCH_LIMIT, total - (7 * total + 5) // 10)
    targets = {True: total - new_work, False: new_work}

    def select(entry):
        priority, _, actor, record = entry
        is_backlog = priority < 3
        contributor = _contributor(actor)
        paths = record["path_set"]
        reason = "duplicate" if record["idempotency_key"] in keys else _lock_reason(paths, locked)
        at_new_work_limit = actor == "deepseek" and not is_backlog and (
            buckets[False] >= DEEPSEEK_DISPATCH_LIMIT
        )
        at_capacity = used[contributor] >= _available(capacity, contributor)
        if not reason and (at_capacity or at_new_work_limit):
            reason = "capacity"
        if reason:
            record["dispatch_state"], record["dispatch_reason"] = "skipped", reason
            return False
        used[contributor] += 1
        if actor == "deepseek":
            buckets[is_backlog] += 1
        locked.extend(paths)
        keys.add(record["idempotency_key"])
        record["dispatch_state"] = "candidate"
        selected.append({"task_id": record["task_id"], "actor": actor})
        return True

    # Use the two targets first and then let eligible work borrow the unused slots.
    deferred = []
    for entry in sorted(queue):
        priority, _, actor, _ = entry
        is_backlog = priority < 3
        if actor == "deepseek" and buckets[is_backlog] >= targets[is_backlog]:
            deferred.append(entry)
        else:
            select(entry)
    for entry in deferred:
        select(entry)
    return {"tasks": records, "selected": selected}
