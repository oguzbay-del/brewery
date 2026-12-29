"""Read live GitHub state before the serialized coding preflight takes a lease."""
import importlib.util
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("queue_guard", Path(__file__).with_name("queue_guard.py"))
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)
REPO = os.environ["GH_REPO"]
NUMBER = int(os.environ["TASK_NUMBER"])
BRANCH = os.environ["TASK_BRANCH"]
ACTOR = os.environ["TASK_ACTOR"]
READ_CONTEXT = {"item": NUMBER, "phase": "initial"}
# Shared read snapshot. The pickup job builds it once. Workers read it to save API calls.
SNAPSHOT_MAX_AGE = timedelta(minutes=15)
SNAPSHOT = {"responses": None, "recording": False}


def load_snapshot(path, now=None):
    """Return the saved responses, or None when the file is absent, invalid, other repo or older than 15 minutes."""
    if not path:
        return None
    try:
        data = json.loads(Path(path).read_text())
        created = datetime.fromisoformat(data["created_at"].replace("Z", "+00:00"))
        responses = data["responses"]
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None
    now = now or datetime.now(timezone.utc)
    if (data.get("version") != 1 or data.get("repo") != REPO or not isinstance(responses, dict)
            or created.tzinfo is None or created > now or now - created > SNAPSHOT_MAX_AGE):
        return None
    return responses


def shareable(path):
    """Only data that does not change during a dispatch burst is shared.

    Workflow run status, the loop control issue and the own issue of the worker stay live.
    """
    if path.startswith(("actions/", "issues/344")):
        return False
    own = "issues/" + str(NUMBER)
    return not (path == own or path.startswith((own + "/", own + "?")))


def api(path):
    cache = SNAPSHOT["responses"]
    if cache is not None and path in cache and shareable(path):
        return cache[path]
    result = fetch(path)
    if SNAPSHOT["recording"] and shareable(path):
        SNAPSHOT["responses"][path] = result
    return result


def fetch(path):
    item = re.match(r"(?:issues|pulls)/([1-9][0-9]*)(?:/|\\?|$)", path)
    if item:
        READ_CONTEXT["item"] = int(item[1])
    READ_CONTEXT["phase"] = "permission" if path.startswith("collaborators/") else "github-read"
    result = subprocess.run(["gh", "api", "repos/" + REPO + "/" + path], check=False,
                            capture_output=True, text=True)
    if result.returncode:
        diagnostic = (result.stderr or "").lower()
        if "rate limit" in diagnostic:
            raise ValueError("github_rate_limited")
        if "http 403" in diagnostic:
            raise ValueError("github_forbidden")
        if "http 404" in diagnostic:
            raise ValueError("github_not_found")
        raise ValueError("github_read_failed")
    return json.loads(result.stdout)


def pages(path):
    result = []
    page = 1
    while True:
        batch = api(path + ("&" if "?" in path else "?") + "per_page=100&page=" + str(page))
        if not isinstance(batch, list):
            raise ValueError("Invalid GitHub collection")
        result.extend(batch)
        if len(batch) < 100:
            return result
        page += 1


def targets(body):
    with tempfile.NamedTemporaryFile(mode="w", suffix=".md") as task:
        task.write(body or "")
        task.flush()
        result = subprocess.run(
            [sys.executable, "-I", str(ROOT / ".github/scripts/deepseek-gate.py"),
             "targets", task.name], capture_output=True, text=True,
            env=dict(os.environ, DS_PROTECTED_LIST=str(ROOT / ".github/korumali-yollar.txt"))
        )
        if result.returncode:
            raise ValueError("Task target template is invalid")
        paths = result.stdout.splitlines()
        if not paths or not all(guard.valid_path(p) for p in paths):
            raise ValueError("Task targets are invalid")
        return paths


def has_claim(number):
    comments = pages("issues/" + str(number) + "/comments")
    now = datetime.now(timezone.utc)
    for comment in comments:
        body = comment.get("body") or ""
        if "kind=claim " not in body and "coding-lease:v1" not in body:
            continue
        login = comment["user"]["login"]
        lease = re.search(r"<!-- coding-lease:v1 run=([0-9]+) issue=([0-9]+) -->", body)
        if login == "github-actions[bot]":
            if not lease or int(lease[2]) != number:
                continue
            run = api("actions/runs/" + lease[1])
            if (run.get("id") != int(lease[1]) or
                    run.get("path", "").split("@", 1)[0] not in {
                        ".github/workflows/deepseek-agent.yml",
                        ".github/workflows/grok-agent.yml",
                    } or
                    run.get("status") not in {"queued", "in_progress", "completed", "waiting", "requested", "pending"}):
                raise ValueError("Unverified workflow lease")
            if run["status"] != "completed":
                return True
            continue
        permission = api("collaborators/" + login + "/permission")["permission"]
        if permission not in {"admin", "maintain", "write"}:
            continue
        if lease and int(lease[2]) == number:
            run = api("actions/runs/" + lease[1])
            if run["status"] != "completed":
                return True
        elif re.search(r"<!-- loop:v2 actor=[a-z]+ kind=claim ", body):
            created = datetime.fromisoformat(comment["created_at"].replace("Z", "+00:00"))
            if (now - created).total_seconds() < 86400:
                # Unknown human/agent claims are not silently taken over.
                claim_actor = re.search(r"actor=([a-z]+) kind=claim", body)
                if not any(claim_actor and
                           "actor=" + claim_actor[1] + " kind=release " in (c.get("body") or "") and
                           re.search(r"\bclaim=" + str(comment["id"]) + r"(?![0-9])", c.get("body") or "") and
                           c["user"]["login"] == login and
                           c["created_at"] > comment["created_at"] for c in comments):
                    return True
    return False


def attempt_blocked(comments, actor, head, body_sha):
    attempts = []
    pattern = re.compile(r"<!-- coding-attempt:v1 actor=(deepseek|kaptan) head=([0-9a-f]{40}) body=([0-9a-f]{64}) -->")
    for comment in comments:
        if (comment.get("user") or {}).get("login") != "github-actions[bot]":
            continue
        match = pattern.search(comment.get("body") or "")
        if match:
            attempts.append(match.groups())
    # Initial implementation plus at most two automatic repairs, across providers.
    return len(attempts) >= 3 or (actor, head, body_sha) in attempts


def declared_scope(item, is_pr=False):
    """Read a current, authenticated scope declaration, or return None."""
    number = item["number"]
    body_hash = hashlib.sha256((item.get("body") or "").encode()).hexdigest()
    comments = pages("issues/" + str(number) + "/comments")
    for comment in sorted(comments, key=lambda c: (c["created_at"], c["id"]), reverse=True):
        body = comment.get("body") or ""
        if "<!-- coding-scope:v1 -->" not in body:
            continue
        login = comment["user"]["login"]
        if login == "github-actions[bot]":
            continue
        permission = api("collaborators/" + login + "/permission")["permission"]
        if permission not in {"admin", "maintain", "write"}:
            continue
        if comment.get("updated_at") != comment.get("created_at"):
            raise ValueError("Edited scope declaration")
        match = re.fullmatch(r"\s*<!-- loop:v2 actor=[a-z]+ kind=scope ref=[a-z0-9]+ round=[0-9]+ -->\s*\n<!-- coding-scope:v1 -->\s*```json\s*\n(.*?)\n```\s*", body, re.S)
        if not match:
            raise ValueError("Invalid scope declaration")
        data = json.loads(match.group(1))
        required = {"repository", "number", "body_sha", "mode", "paths", "source_issue"}
        if not isinstance(data, dict) or set(data) != required:
            raise ValueError("Invalid scope fields")
        if data["repository"] != REPO or type(data["number"]) is not int or data["number"] != number or data["body_sha"] != body_hash:
            raise ValueError("Stale scope declaration")
        paths = data["paths"]
        if not isinstance(paths, list) or not all(guard.valid_path(p) and "/" in p for p in paths):
            raise ValueError("Invalid declared paths")
        if data["mode"] not in {"writer", "coordination-only"} or (data["mode"] == "writer") != bool(paths):
            raise ValueError("Invalid scope mode")
        source = data["source_issue"]
        if (is_pr and (type(source) is not int or source <= 0)) or (not is_pr and source is not None):
            raise ValueError("Invalid scope source")
        return data
    return None


def active_paths(issue):
    declaration = declared_scope(issue)
    if declaration:
        return declaration["paths"]
    return targets(issue["body"])


def issue_reservations(issues):
    """Reserve all live non-PR writers, including claimed ready issues."""
    reservations = []
    for issue in issues:
        number = issue["number"]
        if number in (NUMBER, 344) or "pull_request" in issue:
            continue
        labels = [label["name"] for label in issue["labels"]]
        in_progress = "status:in-progress" in labels
        count = issue["comments"]
        if type(count) is not int or count < 0:
            raise ValueError("Invalid issue comment count")
        claimed = has_claim(number) if count else False
        if not (in_progress or claimed):
            continue
        # Task issues and claimed issues keep the strict template check (fail closed).
        # Other in-progress issues, such as review specs, reserve only a declared scope.
        task = "assigned-deepseek" in labels or "assigned-kaptan" in labels or "assigned-grok" in labels
        # Owner decision 2026-12-12: an issue owned by another actor (ChatGPT, Codex, Claude,
        # Copilot) may have no task template. Its open PR files are reserved in pr_reservations.
        # An unknown owner keeps the strict check (fail closed).
        other_actor = any(l.startswith("assigned-") and l not in ("assigned-deepseek", "assigned-kaptan", "assigned-grok") for l in labels)
        if task or (claimed and not other_actor):
            paths = active_paths(issue)
        else:
            declaration = declared_scope(issue)
            if declaration:
                paths = declaration["paths"]
            elif claimed:
                try:
                    paths = targets(issue["body"])
                except ValueError:
                    paths = []
            else:
                paths = []
        reservations.extend(paths)
    return reservations


def pr_reservations(prs, is_fix):
    """Reserve PR paths only while a PR has an active writer.

    The atomic file lease still arbitrates concurrent new writers. An
    inactive review branch is handled by serial integration, not by a lease.
    """
    reservations = []
    own_prs = 0
    for pr in prs:
        number = pr["number"]
        head = pr["head"]
        branch = head["ref"]
        same_repo = head["repo"]["full_name"] == REPO
        match = re.fullmatch(r"(?:deepseek|kaptan|grok)/issue-([1-9][0-9]*)", branch) if same_repo else None
        declaration = None
        if not match:
            declaration = declared_scope(pr, is_pr=True)
            if not declaration or declaration["mode"] != "writer":
                # Owner decision 2026-12-12: a PR from another actor without a writer scope
                # reserves its changed files. It no longer stops all pickup.
                # No verifiable file list still fails closed.
                files = pages("pulls/" + str(number) + "/files")
                if not files:
                    raise ValueError("PR source issue is ambiguous")
                for item in files:
                    path = item["filename"]
                    if not guard.valid_path(path):
                        raise ValueError("PR source issue is ambiguous")
                    # A task target must be in a folder (queue_guard), so no task
                    # can collide with a root file. Do not stop all pickup for it.
                    if "/" in path:
                        reservations.append(path)
                continue
        source_number = int(match.group(1)) if match else declaration["source_issue"]
        source = api("issues/" + str(source_number))
        if source["number"] != source_number or "pull_request" in source or source["state"] != "open":
            raise ValueError("PR source issue is not verified")
        source_labels = [label["name"] for label in source["labels"]]
        statuses = [label for label in source_labels if label.startswith("status:")]
        if source_number != 344 and (len(statuses) != 1 or statuses[0] not in {"status:ready", "status:review", "status:in-progress", "status:blocked"}):
            raise ValueError("PR source status is ambiguous")
        same_issue = source_number == NUMBER and same_repo and branch == BRANCH
        if source_number == NUMBER and not same_issue:
            raise ValueError("Duplicate open PR for this issue")
        if same_issue:
            own_prs += 1
            if not is_fix or branch != BRANCH or own_prs > 1:
                raise ValueError("Duplicate open PR for this issue")
            if has_claim(number):
                raise ValueError("Fix PR has an active claim")
            continue
        labels = [label["name"] for label in pr["labels"]]
        source_active = source_number != 344 and ("status:in-progress" in source_labels or has_claim(source_number))
        if not source_active and "status:in-progress" not in labels and not has_claim(number):
            continue
        files = pages("pulls/" + str(number) + "/files")
        if not files:
            raise ValueError("Active PR has no verifiable scope")
        for item in files:
            path = item["filename"]
            if not guard.valid_path(path) or "/" not in path:
                raise ValueError("Active PR has invalid scope")
            reservations.append(path)
        paths = declaration["paths"] if declaration else active_paths(source)
        if not paths:
            raise ValueError("Active PR has coordination-only source scope")
        reservations.extend(paths)
    if is_fix and own_prs != 1:
        raise ValueError("Fix PR not uniquely verified")
    return reservations


def build_snapshot(out_path):
    """Run the shared reads once and save every response (pickup job).

    A read error ends the pass early. The worker then reads the missing paths live.
    """
    SNAPSHOT["responses"] = {}
    SNAPSHOT["recording"] = True
    for step in (lambda: pr_reservations(pages("pulls?state=open"), False),
                 lambda: issue_reservations(pages("issues?state=open"))):
        try:
            step()
        except (ValueError, KeyError, TypeError):
            pass
    data = {"version": 1, "repo": REPO,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "responses": SNAPSHOT["responses"]}
    Path(out_path).write_text(json.dumps(data))
    print(json.dumps({"snapshot": out_path, "responses": len(data["responses"])}))
    return 0


# Coordination epics never close. Owner approved ignoring them as dependencies (2026-12-18).
COORDINATION_EPICS = frozenset({"849", "850"})


def dependency_refs(line):
    """Issue and PR numbers a dependency line waits for.

    A route and catalog binding line names a coordinator issue after "via".
    The coordinator never closes, so only the PRs after it must be merged.
    """
    if re.search(r"(?i)route and catalog binding via", line):
        line = re.sub(r"(?i)via\s+#[0-9]+", "", line)
    # The contract writer epic never closes. Reservations keep one writer per file.
    line = re.sub(r"(?i)contract change via\s+#[0-9]+", "", line)
    line = re.sub(r"(?i)#[0-9]+\s+\(contract writer\)", "", line)
    return [n for n in re.findall(r"#([0-9]+)", line) if n not in COORDINATION_EPICS]


def main():
    SNAPSHOT["responses"] = load_snapshot(os.environ.get("GUARD_SNAPSHOT_FILE"))
    issue = api("issues/" + str(NUMBER))
    labels = [x["name"] for x in issue["labels"]]
    paths = targets(issue["body"])
    if "loop:pause" in [x["name"] for x in api("issues/344")["labels"]]:
        raise ValueError("Loop is paused")
    # Explicit dependency lines must resolve to closed issues or merged PRs.
    dependencies_done = True
    for line in (issue["body"] or "").splitlines():
        if re.search(r"(?i)depends on|dependency:|dependencies:|bağımlılık:", line):
            for match in dependency_refs(line):
                dependency = api("issues/" + match)
                if dependency["state"] != "closed":
                    dependencies_done = False
                elif "pull_request" in dependency and not api("pulls/" + match)["merged"]:
                    dependencies_done = False
    reservations = pr_reservations(pages("pulls?state=open"), os.environ.get("TASK_IS_FIX") == "true")
    reservations.extend(issue_reservations(pages("issues?state=open")))
    active = has_claim(NUMBER)
    body_sha = hashlib.sha256((issue["body"] or "").encode()).hexdigest()
    if attempt_blocked(pages("issues/" + str(NUMBER) + "/comments"), ACTOR,
                       os.environ.get("TASK_HEAD", ""), body_sha):
        print(json.dumps({"allowed": False, "reason": "Attempt already recorded or automatic round limit reached"}))
        return 0
    # PR fixes are ready for this specific repair only after external preflight
    # verified commenter authority, source branch and current-head request.
    if os.environ.get("TASK_IS_FIX") == "true":
        labels = [x for x in labels if not x.startswith("status:")] + ["status:ready"]
    candidate = dict(number=NUMBER, state=issue["state"], is_pr="pull_request" in issue,
                     labels=labels, targets=paths,
                     claims=[dict(actor=ACTOR, active=active)],
                     dependencies_done=dependencies_done, source_ready=True)
    result = guard.select_tasks([candidate], reservations, limit=1)
    if not result["selected"]:
        print(json.dumps({"allowed": False, "reason": result["skips"][0]["reason"]}))
        return 0
    print(json.dumps({"allowed": True, "targets": paths,
                      "body_sha": body_sha,
                      "lease_paths": sorted(set(paths))}))
    return 0


if __name__ == "__main__":
    try:
        if len(sys.argv) == 3 and sys.argv[1] == "--build-snapshot":
            sys.exit(build_snapshot(sys.argv[2]))
        sys.exit(main())
    except (ValueError, KeyError, TypeError, subprocess.CalledProcessError) as error:
        codes = {"github_rate_limited", "github_forbidden", "github_not_found", "github_read_failed"}
        code = str(error) if type(error) is ValueError and str(error) in codes else type(error).__name__
        # Emit only fixed codes and numeric item context, never API bodies or stderr.
        reason = ("Live state or active scope could not be verified: " + code +
                  " at item " + str(READ_CONTEXT["item"]) + " (" + READ_CONTEXT["phase"] + ")")
        print(json.dumps({"allowed": False, "reason": reason}))
        sys.exit(0)


