"""Offline candidate filter; live callers must acquire a separate atomic claim.

Snapshot schema: issue objects contain number, state, is_pr, labels, targets,
claims, dependencies_done and source_ready. Reservations are repository paths.
"""
import json
import re
import sys

OWNERS = {"assigned-deepseek", "assigned-kaptan"}
STOPS = {"loop:pause", "loop:needs-owner"}
FIELDS = {"number", "state", "is_pr", "labels", "targets", "claims",
          "dependencies_done", "source_ready"}
DEPS = {"package.json", "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml",
        "yarn.lock", "Cargo.toml", "Cargo.lock", "Package.resolved", "Package.swift",
        "Podfile", "Podfile.lock", "requirements.txt", "pyproject.toml", "poetry.lock",
        "uv.lock", "Pipfile", "Pipfile.lock", "go.mod", "go.sum"}
GOVERNANCE = {"AGENTS.md", "CLAUDE.md", "OTURUM.md"}
SPECIAL = {"marketing-site/CHATGPT-SCOPE.md", "belgeler/GRISTORA-PROJE-TALIMATLARI.md"}


def valid_path(path):
    return (isinstance(path, str) and bool(re.fullmatch(r"[A-Za-z0-9_.@+/-]+", path))
            and all(part not in ("", ".", "..") for part in path.split("/")))


def closed(path):
    parts = path.split("/")
    lower = [part.lower() for part in parts]
    return (parts[0] in {".github", "adr", "gelistirme", ".git"}
            or path.startswith("tools/kaptan/")
            or path in SPECIAL or parts[-1] in DEPS
            or any(p in GOVERNANCE for p in parts)
            or any(p.endswith("-snapshots") or p in {"baselines", "secrets", "secret"}
                   or p in {".env", "credentials", "credentials.json"}
                   or p.startswith(".env.") or p.endswith((".pem", ".key", ".p12"))
                   for p in lower)
            or path.startswith("web/e2e/visual/"))


def overlap(left, right):
    return left == right or left.startswith(right + "/") or right.startswith(left + "/")


def reason(issue):
    if not isinstance(issue, dict) or set(issue) != FIELDS:
        return "invalid issue fields"
    n = issue["number"]
    if type(n) is not int or n <= 0 or not isinstance(issue["state"], str):
        return "invalid issue identity"
    if any(type(issue[k]) is not bool for k in ("is_pr", "dependencies_done", "source_ready")):
        return "invalid readiness fields"
    labels, targets, claims = issue["labels"], issue["targets"], issue["claims"]
    if not isinstance(labels, list) or not all(isinstance(x, str) for x in labels):
        return "invalid labels"
    if not isinstance(targets, list) or not targets or not all(valid_path(x) and "/" in x for x in targets):
        return "invalid targets"
    if not isinstance(claims, list) or any(
        not isinstance(c, dict) or set(c) != {"actor", "active"}
        or not isinstance(c["actor"], str) or not c["actor"] or type(c["active"]) is not bool
        for c in claims
    ):
        return "invalid claims"
    if issue["state"] != "open" or issue["is_pr"]:
        return "not an open issue"
    owners = [x for x in labels if x.startswith("assigned-")]
    statuses = [x for x in labels if x.startswith("status:")]
    if len(owners) != 1 or owners[0] not in OWNERS:
        return "invalid owner"
    if statuses != ["status:ready"]:
        return "not ready"
    if STOPS.intersection(labels):
        return "stopped"
    if not issue["dependencies_done"] or not issue["source_ready"]:
        return "dependencies or source not ready"
    if any(c["active"] for c in claims):
        return "active claim"
    if any(closed(p) for p in targets):
        return "closed target"
    return None


def select_tasks(issues, reservations, limit=5):
    if not isinstance(issues, list) or not isinstance(reservations, list):
        raise ValueError("issues and reservations must be lists")
    if type(limit) is not int or limit < 0 or not all(valid_path(p) for p in reservations):
        raise ValueError("invalid limit or reservations")
    selected, skips, occupied = [], [], list(reservations)
    # An invalid or duplicate number is not a safe identity for dispatch.
    numbers = [x.get("number") for x in issues if isinstance(x, dict)
               and type(x.get("number")) is int]
    duplicates = {n for n in numbers if numbers.count(n) > 1}
    ordered = sorted(issues, key=lambda x: x.get("number") if isinstance(x, dict)
                     and type(x.get("number")) is int else float("inf"))
    for issue in ordered:
        why = reason(issue)
        n = issue.get("number") if isinstance(issue, dict) else None
        if why is None and n in duplicates:
            why = "duplicate issue number"
        if why is None and any(overlap(p, q) for p in issue["targets"] for q in occupied):
            why = "reserved path"
        if why is None and len(selected) >= limit:
            why = "limit reached"
        if why:
            skips.append({"number": n, "reason": why})
        else:
            selected.append(issue)
            occupied.extend(p.rsplit("/", 1)[0] for p in issue["targets"])
    return {"selected": selected, "skips": skips}


def main():
    try:
        snapshot = json.load(sys.stdin)
        if not isinstance(snapshot, dict) or not {"issues", "reservations"} <= set(snapshot) or set(snapshot) - {"issues", "reservations", "limit"}:
            raise ValueError("invalid snapshot fields")
        result = select_tasks(snapshot["issues"], snapshot["reservations"], snapshot.get("limit", 5))
        json.dump(result, sys.stdout, ensure_ascii=False)
        print()
    except (ValueError, TypeError) as exc:
        print(f"Invalid snapshot: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
