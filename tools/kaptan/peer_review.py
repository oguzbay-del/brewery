"""Pure validation for preliminary provider reviews. No I/O or merge authority."""
import json
import re

MAX_RESULT = 32768
MAX_FINDINGS = 20
SHA = re.compile(r"[0-9a-f]{40}\Z")
BRANCH = re.compile(r"(deepseek|kaptan)/issue-([1-9][0-9]*)\Z")
STOP = {"loop:pause", "loop:needs-owner"}
SEVERITIES = {"P0", "P1", "P2", "P3"}


class ReviewError(ValueError):
    """A review input or result cannot be trusted."""


def select_reviewer(branch, source_number, source_owner):
    match = BRANCH.fullmatch(branch)
    if (not match or int(match[2]) != source_number
            or source_owner != "assigned-" + match[1]):
        raise ReviewError("Ambiguous provider author.")
    return {"deepseek": "kaptan", "kaptan": "deepseek"}[match[1]]


def validate_snapshot(snapshot, expected_head, repository):
    """Validate trusted metadata; caller must fetch fresh complete evidence."""
    if not SHA.fullmatch(expected_head):
        raise ReviewError("Invalid expected head.")
    if (snapshot["head"] != expected_head or snapshot["repository"] != repository
            or snapshot["head_repository"] != repository
            or snapshot["base_branch"] != "main"
            or snapshot["state"] != "open" or snapshot["draft"] is not False):
        raise ReviewError("PR is not eligible.")
    for field in ("control_labels", "pr_labels", "source_labels"):
        labels = snapshot[field]
        if not isinstance(labels, list) or any(not isinstance(x, str) for x in labels):
            raise ReviewError("Unknown labels.")
        if STOP.intersection(labels):
            raise ReviewError("Stop label present.")
    owners = [x for x in snapshot["source_labels"] if x.startswith("assigned-")]
    if len(owners) != 1:
        raise ReviewError("Ambiguous source owner.")
    if snapshot["already_attempted"] is not False or snapshot["quiet_time"] is not False:
        raise ReviewError("Duplicate attempt or quiet time.")
    return select_reviewer(snapshot["branch"], snapshot["source_number"], owners[0])


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ReviewError("Duplicate JSON key.")
        result[key] = value
    return result


def parse_findings(raw, changed_lines, forbidden=()):
    """Validate only findings anchored to trusted changed-line metadata."""
    if not isinstance(raw, str) or len(raw.encode("utf-8")) > MAX_RESULT:
        raise ReviewError("Invalid result size.")
    if any(secret and secret in raw for secret in forbidden):
        raise ReviewError("Credential in result.")
    try:
        data = json.loads(raw, object_pairs_hook=_unique_object)
    except (ValueError, RecursionError):
        # Shape label only: never the reply text.
        stripped = raw.strip()
        if stripped.startswith("```"):
            shape = "fenced"
        elif stripped.startswith("{"):
            shape = "object"
        else:
            shape = "other prefix"
        raise ReviewError("Invalid review JSON, shape " + shape + ".") from None
    if not isinstance(data, dict) or set(data) != {"findings"}:
        raise ReviewError("Unexpected review schema.")
    findings = data["findings"]
    if not isinstance(findings, list) or len(findings) > MAX_FINDINGS:
        raise ReviewError("Invalid findings count.")
    seen = set()
    for finding in findings:
        if not isinstance(finding, dict) or set(finding) != {"severity", "path", "line", "message"}:
            raise ReviewError("Unexpected finding schema.")
        severity, path, line, message = (finding[k] for k in ("severity", "path", "line", "message"))
        # Fixed labels per field. Never the finding text.
        if not isinstance(severity, str) or severity not in SEVERITIES:
            raise ReviewError("Invalid finding severity.")
        if not isinstance(path, str) or path not in changed_lines:
            raise ReviewError("Invalid finding path.")
        if type(line) is not int or line not in changed_lines[path]:
            raise ReviewError("Invalid finding line.")
        if not isinstance(message, str) or not 1 <= len(message.strip()) <= 500:
            raise ReviewError("Invalid finding message length.")
        if any(ord(c) < 32 or ord(c) == 127 for c in message):
            raise ReviewError("Invalid finding message control character.")
        if "<" in message or ">" in message:
            raise ReviewError("Invalid finding message markup.")
        if "@" in message:
            raise ReviewError("Invalid finding message mention.")
        identity = (severity, path, line, message)
        if identity in seen:
            raise ReviewError("Duplicate finding.")
        seen.add(identity)
    return findings
