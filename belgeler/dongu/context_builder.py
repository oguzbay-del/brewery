"""Pure context packet logic for #1033. No network, disk cache, or dispatch.

The caller supplies one verified GitHub snapshot and the current main commit.
It must verify approval authors, edits, body hashes and permissions with the
existing gate. This helper validates that snapshot; it cannot authenticate it.
Read sources from the stated Git references. Derive the path class with the
shared ownership rules. Read live state again before each write. A packet
grants no write permission.

The optional budget uses UTF-8 bytes as a conservative token estimate. It counts
redacted source text only, not mandatory rules, metadata, or JSON overhead.
Optional sources are omitted whole. No text is interpreted as an instruction.
"""

from copy import deepcopy
from datetime import datetime, timedelta
import hashlib
import re
from typing import NamedTuple


MANDATORY = frozenset({
    "AGENTS.md", "marketing-site/CHATGPT-SCOPE.md",
    "gelistirme/dongu/README.md", "belgeler/GRISTORA-PROJE-TALIMATLARI.md",
})
# Reject secret-bearing metadata and mandatory rules. Redact optional content.
SECRET = re.compile(
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?"
    r"(?:-----END [A-Z ]*PRIVATE KEY-----|\Z)|"
    r"\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+|"
    r"sk-(?:proj-)?[A-Za-z0-9_-]+|AKIA[A-Z0-9]{16})\b|"
    r"\bBearer\s+[^\s\"'<>]+|"
    r"\b(?:[a-z][a-z0-9]*_)*(?:api[_-]?key|password|passwd|"
    r"secret(?:[_-]access[_-]key)?|(?:access[_-]?|refresh[_-]?)?token)"
    r"\\?[\"']?\s*[:=]\s*(?:\\?\"(?:[^\"\\\r\n]|\\[^\r\n])*[\\\"]?|"
    r"\\?'(?:[^'\\\r\n]|\\[^\r\n])*[\\']?|[^\s,;}&]+)|"
    r"https?://[^\s/:@]+:[^\s/@]+@",
    re.IGNORECASE,
)
SHA = re.compile(r"[0-9a-f]{40}\Z")
HASH = re.compile(r"[0-9a-f]{12}\Z")
UTC_TIMESTAMP = re.compile(
    r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}"
    r"(?:[.,][0-9]{1,6})?(?:Z|\+00:00)\Z"
)
LAYERS = {"project": 0, "task": 1, "collaboration": 2}
TASK_FIELDS = frozenset({
    "schema_version", "task_id", "issue_number", "pr_number", "class", "owner",
    "head_sha", "base_sha", "labels", "paused", "approval", "path_set",
    "path_source", "fix_round", "dispatch_state", "dispatch_reason", "run_id",
    "idempotency_key", "observed_at",
})
KINDS = frozenset({"claim", "review", "fix-request", "fix-done", "ci-fix",
                   "merge", "escalate", "dispatch", "pilot"})
# Other reason codes describe blocked/skipped/completed records, not candidates.
CANDIDATE_REASONS = frozenset({"ready", "ci_fix", "review_ready", "merge_ready"})
BLUEPRINT_FIELDS = frozenset({"objective", "class", "files", "excluded_paths",
                              "steps", "tests", "risk", "rollback"})
MAX_SOURCE_BYTES = 1024 * 1024
MAX_METADATA_BYTES = 4096
MAX_ITEMS = 1000


class ContextError(ValueError):
    """No packet can be emitted for this input. Reasons contain no input text."""


class ContextResult(NamedTuple):
    """The shared version 1 packet and its selected source text, keyed by path."""

    packet: dict
    source_text: dict[str, str]


def _fail(condition, reason):
    if not condition:
        raise ContextError(reason)


def _text(value, limit=MAX_METADATA_BYTES, *, nonempty=True):
    if not isinstance(value, str) or (nonempty and not value.strip()) or "\x00" in value:
        return False
    try:
        return len(value.encode("utf-8")) <= limit
    except UnicodeEncodeError:
        return False


def _sha(value):
    return isinstance(value, str) and SHA.fullmatch(value) is not None


def _positive(value):
    return type(value) is int and value > 0


def _path(value, *, directory=False):
    if not _text(value) or "\\" in value or any(ord(c) < 32 for c in value):
        return False
    path = value[:-1] if directory and value.endswith("/") else value
    return all(p not in {"", ".", ".."} for p in path.split("/"))


def _strings(value, *, paths=False, ordered=False, directory=False):
    return (isinstance(value, list) and len(value) <= MAX_ITEMS
            and all(_path(v, directory=directory) if paths else _text(v) for v in value)
            and (not ordered or value == sorted(set(value))))


def _safe_metadata(value):
    if isinstance(value, str):
        return SECRET.search(value) is None
    if isinstance(value, dict):
        return all(_safe_metadata(k) and _safe_metadata(v) for k, v in value.items())
    if isinstance(value, list):
        return all(_safe_metadata(v) for v in value)
    return True


def blob_sha(content):
    data = content.encode("utf-8")
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()


def _time(value):
    _fail(_text(value, 64) and UTC_TIMESTAMP.fullmatch(value), "time_invalid")
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (ValueError, OverflowError):
        raise ContextError("time_invalid") from None


def _task(task, now):
    _fail(isinstance(task, dict) and task.keys() == TASK_FIELDS, "task_fields")
    _fail(type(task["schema_version"]) is int and task["schema_version"] == 1,
          "schema_version")
    number = task["issue_number"]
    _fail(_positive(number) and task["task_id"] == f"issue-{number}", "task_id")
    _fail(isinstance(task["class"], str) and task["class"] in {"A", "B", "C"}, "class_invalid")
    _fail(isinstance(task["owner"], str) and task["owner"] in
          {"claude", "chatgpt", "codex", "copilot", "deepseek", "kaptan"}, "owner_invalid")
    labels = task["labels"]
    _fail(_strings(labels, ordered=True), "labels_invalid")
    _fail([x for x in labels if x.startswith("assigned-")] ==
          ["assigned-" + task["owner"]], "owner_conflict")
    statuses = [x for x in labels if x.startswith("status:")]
    _fail(len(statuses) == 1 and statuses[0] in
          {"status:ready", "status:in-progress", "status:review"}, "status_conflict")
    _fail(task["paused"] is False and not
          {"loop:pause", "loop:needs-owner"}.intersection(labels), "paused")
    _fail(task["dispatch_state"] == "candidate", "not_candidate")
    _fail(isinstance(task["dispatch_reason"], str) and
          task["dispatch_reason"] in CANDIDATE_REASONS, "reason_invalid")
    paths = task["path_set"]
    _fail(_strings(paths, paths=True, ordered=True) and bool(paths), "paths_invalid")
    has_pr = task["pr_number"] is not None
    _fail(not has_pr or _positive(task["pr_number"]), "pr_invalid")
    _fail((has_pr and _sha(task["head_sha"]) and _sha(task["base_sha"])
           and task["path_source"] == "pr_diff") or
          (not has_pr and task["head_sha"] is None and task["base_sha"] is None
           and task["path_source"] == "issue_targets"), "pr_conflict")
    _fail(has_pr or task["dispatch_reason"] == "ready", "pr_required")
    fix_round = task["fix_round"]
    _fail(type(fix_round) is int and 0 <= fix_round <= 3, "round_invalid")
    _fail(task["run_id"] is None or _positive(task["run_id"]), "run_invalid")
    key = task["idempotency_key"]
    prefix = f"{task['task_id']}:{task['head_sha'][:7] if has_pr else 'none'}:"
    _fail(isinstance(key, str) and key in
          {f"{prefix}{kind}:{fix_round}" for kind in KINDS}, "key_invalid")
    _fail(task["dispatch_reason"] != "ci_fix" or
          (has_pr and fix_round > 0 and key == f"{prefix}ci-fix:{fix_round}"), "fix_conflict")
    observed = _time(task["observed_at"])
    _fail(timedelta(0) <= _time(now) - observed <= timedelta(minutes=5), "state_stale")
    approval = task["approval"]
    if task["class"] != "C":
        _fail(approval is None, "approval_unexpected")
    else:
        _fail(isinstance(approval, dict) and approval.keys() ==
              {"valid", "approval_hash", "body_hash", "comment_id", "deps"}, "approval_missing")
        value = approval["approval_hash"]
        _fail(isinstance(value, str) and HASH.fullmatch(value) is not None
              and value == approval["body_hash"] and approval["valid"] is True
              and type(approval["deps"]) is bool and _positive(approval["comment_id"]),
              "approval_missing_or_stale")
    _fail(_safe_metadata(task), "metadata_contains_secret")


def _blueprint(blueprint, task):
    _fail(isinstance(blueprint, dict) and blueprint.keys() == BLUEPRINT_FIELDS,
          "blueprint_fields")
    _fail(blueprint["files"] == task["path_set"] and
          blueprint["class"] == task["class"], "blueprint_conflict")
    _fail(all(_text(blueprint[k]) for k in ("objective", "risk", "rollback"))
          and _strings(blueprint["excluded_paths"], paths=True, directory=True)
          and all(_strings(blueprint[k]) for k in ("steps", "tests")), "blueprint_invalid")
    _fail(_safe_metadata(blueprint), "metadata_contains_secret")


def build_context(task, sources, *, rules_commit, current_main, now,
                  blueprint, token_budget, cache=None):
    """Return a deterministic ContextResult or raise ContextError.

    Inputs and cache stay unchanged. Unknown fields fail closed for version 1.
    Project sources must come from rules_commit. Task and collaboration sources
    have content pins; their commit is provenance, not a fresh live-state claim.
    Every supplied source is verified, including those omitted by the budget.
    A blob pin identifies the original text before redaction.
    The JSON-compatible packet includes the version 1 source references.
    Selected text lives in ContextResult.source_text as data keyed by path.

    Only a secret-free project source can use cache[(rules_commit, blob_sha)].
    Cache entries from other commits are ignored. All source content is supplied
    and checked on a cache hit. Live state is never read from this cache.
    Task metadata stays unchanged as required by the contract. Reject secrets
    there rather than emit altered state. Rules with secrets also fail closed.
    """
    _fail(type(token_budget) is int and token_budget >= 0, "budget_invalid")
    _fail(_sha(rules_commit) and rules_commit == current_main, "rules_stale")
    _task(task, now)
    _blueprint(blueprint, task)
    _fail(isinstance(sources, list) and len(sources) <= MAX_ITEMS, "sources_invalid")
    _fail(cache is None or isinstance(cache, dict), "cache_invalid")
    checked, seen = [], set()
    for source in sources:
        _fail(isinstance(source, dict) and source.keys() ==
              {"path", "blob_sha", "commit_sha", "layer", "content"}, "source_fields")
        path, layer, content = source["path"], source["layer"], source["content"]
        _fail(_path(path) and _safe_metadata(path), "source_path_invalid")
        _fail(isinstance(layer, str) and layer in LAYERS and path not in seen,
              "source_conflict")
        seen.add(path)
        _fail(_text(content, MAX_SOURCE_BYTES, nonempty=False), "source_text_invalid")
        _fail(_sha(source["blob_sha"]) and source["blob_sha"] == blob_sha(content), "blob_mismatch")
        _fail(_sha(source["commit_sha"]), "commit_invalid")
        if layer == "project":
            _fail(source["commit_sha"] == rules_commit, "project_stale")
        mandatory = path in MANDATORY
        if mandatory:
            _fail(layer == "project" and bool(content.strip()), "rule_missing")
            _fail(not SECRET.search(content), "rule_contains_secret")
        key = (rules_commit, source["blob_sha"])
        if layer == "project" and cache is not None and key in cache:
            _fail(cache[key] == content and not SECRET.search(content), "cache_invalid")
        checked.append((source, mandatory))
    _fail(MANDATORY <= seen, "rule_missing")
    used, selected, truncated, source_text = 0, [], [], {}
    for source, mandatory in sorted(checked, key=lambda x: (LAYERS[x[0]["layer"]], x[0]["path"])):
        path = source["path"]
        content = source["content"] if mandatory else SECRET.sub("[REDACTED]", source["content"])
        estimate = len(content.encode("utf-8"))
        if not mandatory and used + estimate > token_budget:
            truncated.append(path)
            continue
        if not mandatory:
            used += estimate
        selected.append({"path": path, "blob_sha": source["blob_sha"], "layer": source["layer"]})
        source_text[path] = content
    packet = {"schema_version": 1, "task": deepcopy(task), "rules_commit": rules_commit,
              "sources": selected, "mandatory_rules_ok": True,
              "token_estimate": sum(len(s.encode("utf-8")) for s in source_text.values()),
              "token_budget": token_budget, "truncated": truncated,
              "blueprint": deepcopy(blueprint)}
    return ContextResult(packet, source_text)

