"""Pure context packet logic for #1033. No network, disk cache, or dispatch.

The caller supplies fresh GitHub state and the current main commit. Token
estimates use UTF-8 byte length (one token per byte), a conservative budget.
This helper does not authorize writes. Read live state again before each write.
"""

from copy import deepcopy
from datetime import datetime, timedelta
import hashlib
import json
import re


MANDATORY = frozenset({
    "AGENTS.md", "marketing-site/CHATGPT-SCOPE.md",
    "gelistirme/dongu/README.md", "belgeler/GRISTORA-PROJE-TALIMATLARI.md",
})
SECRET = re.compile(
    r"(?i)(?:bearer\s+\S+|(?:gh[pousr]_[A-Za-z0-9_]+)|"
    r"(?:api[_-]?key|password|secret|token)\s*[:=]\s*[^\s,;]+)"
)
SHA = re.compile(r"[0-9a-f]{40}\Z")


class ContextError(ValueError):
    """No packet can be emitted for this input."""


def blob_sha(content):
    data = content.encode("utf-8")
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()


def _fail(condition, reason):
    if not condition:
        raise ContextError(reason)


def _time(value):
    result = datetime.fromisoformat(value.replace("Z", "+00:00"))
    _fail(result.utcoffset() is not None, "timezone_missing")
    return result


def build_context(task, sources, *, rules_commit, current_main, now,
                  blueprint, token_budget, cache=None):
    """Return a packet or raise ContextError. Inputs and cache stay unchanged.

    Each source has path, blob_sha, commit_sha, layer and content. Only project
    sources can be mandatory. A cache entry uses (rules_commit, blob_sha) and
    contains the original project text. Cached secrets are never accepted.
    Source content is always supplied and verified, even on a cache hit.
    The optional budget counts redacted source text, not mandatory rules or
    the packet envelope. Source order is path order within each layer.
    """
    _fail(isinstance(token_budget, int) and not isinstance(token_budget, bool)
          and token_budget >= 0, "budget_invalid")
    _fail(bool(SHA.fullmatch(rules_commit)) and rules_commit == current_main,
          "rules_stale")
    _fail(task.get("schema_version") == 1, "schema_version")
    number = task.get("issue_number")
    _fail(type(number) is int and number > 0
          and task.get("task_id") == f"issue-{number}", "task_id")
    _fail(task.get("class") in {"A", "B", "C"}, "class_missing")
    _fail(task.get("owner") in {"claude", "chatgpt", "codex", "copilot", "deepseek"},
          "owner_missing")
    labels = task.get("labels")
    _fail(isinstance(labels, list) and all(isinstance(x, str) for x in labels)
          and labels == sorted(set(labels)), "labels_invalid")
    owners = [x for x in labels if x.startswith("assigned-")]
    _fail(owners == ["assigned-" + task["owner"]], "owner_conflict")
    _fail(task.get("paused") is False
          and not {"loop:pause", "loop:needs-owner"}.intersection(labels), "paused")
    _fail(task.get("dispatch_state") == "candidate", "not_candidate")
    paths = task.get("path_set")
    _fail(isinstance(paths, list) and bool(paths)
          and all(isinstance(p, str) and p and not p.startswith("/")
                  and ".." not in p.split("/") for p in paths)
          and paths == sorted(set(paths)), "paths_invalid")
    observed = _time(task["observed_at"])
    _fail(timedelta(0) <= _time(now) - observed <= timedelta(minutes=5), "state_stale")
    if task["class"] == "C":
        approval = task.get("approval") or {}
        value = approval.get("approval_hash", "")
        _fail(approval.get("valid") is True
              and bool(re.fullmatch(r"[0-9a-f]{12}", value))
              and value == approval.get("body_hash")
              and type(approval.get("comment_id")) is int
              and approval["comment_id"] > 0, "approval_missing_or_stale")
    _fail(blueprint.get("files") == paths, "blueprint_paths")
    _fail(all(k in blueprint for k in
              ("objective", "class", "excluded_paths", "steps", "tests", "risk", "rollback"))
          and blueprint["class"] == task["class"], "blueprint_invalid")
    checked = []
    seen = set()
    layers = {"project": 0, "task": 1, "collaboration": 2}
    for source in sources:
        path, layer, content = source["path"], source["layer"], source["content"]
        _fail(path not in seen and layer in layers, "source_conflict")
        seen.add(path)
        _fail(source["blob_sha"] == blob_sha(content), "blob_mismatch")
        _fail(bool(SHA.fullmatch(source["commit_sha"])), "commit_invalid")
        if layer == "project":
            _fail(source["commit_sha"] == rules_commit, "project_stale")
        mandatory = path in MANDATORY
        if mandatory:
            _fail(layer == "project" and bool(content.strip()), "rule_missing")
            _fail(not SECRET.search(content), "rule_contains_secret")
        key = (rules_commit, source["blob_sha"])
        if layer == "project" and cache and key in cache:
            _fail(cache[key] == content and not SECRET.search(content), "cache_invalid")
        checked.append((source, mandatory))
    _fail(MANDATORY <= seen, "rule_missing")
    used, selected, truncated = 0, [], []
    for source, mandatory in sorted(checked, key=lambda x: (layers[x[0]["layer"]], x[0]["path"])):
        # JSON keeps issue text and injection fixtures inside explicit data fields.
        content = SECRET.sub("[REDACTED]", source["content"])
        estimate = len(content.encode("utf-8"))
        if not mandatory and used + estimate > token_budget:
            truncated.append(source["path"])
            continue
        if not mandatory:
            used += estimate
        selected.append({"path": source["path"], "blob_sha": source["blob_sha"],
                         "layer": source["layer"], "content": content})
    packet = {"schema_version": 1, "task": deepcopy(task), "rules_commit": rules_commit,
              "sources": selected, "mandatory_rules_ok": True,
              "token_estimate": sum(len(s["content"].encode("utf-8")) for s in selected),
              "token_budget": token_budget, "truncated": truncated,
              "blueprint": deepcopy(blueprint)}
    # Never emit a secret through task metadata or the short plan.
    _fail(not SECRET.search(json.dumps({"task": task, "blueprint": blueprint})),
          "metadata_contains_secret")
    return packet
