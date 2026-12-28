"""Atomic GitHub-backed task reservations. Never expire an unknown run."""
import random
import time
import base64
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

REF = "coord/coding-leases"
PATH = ".coding/leases.json"
FIELDS = {"run_id", "issue", "paths", "body_sha", "branch", "expected_head"}
SHA = re.compile(r"[0-9a-f]{40}|[0-9a-f]{64}")
MAX_BYTES = 2_000_000


def valid_path(path):
    return (isinstance(path, str) and bool(re.fullmatch(r"[A-Za-z0-9_.@+/-]+", path))
            and all(x not in {"", ".", ".."} for x in path.split("/")))


def normalize(entry):
    if not isinstance(entry, dict) or set(entry) != FIELDS:
        raise ValueError("invalid entry")
    if any(type(entry[k]) is not int or entry[k] <= 0 for k in ("run_id", "issue")):
        raise ValueError("invalid identity")
    paths = entry["paths"]
    if not isinstance(paths, list) or not paths or not all(valid_path(p) for p in paths):
        raise ValueError("invalid paths")
    if len(paths) != len(set(paths)):
        raise ValueError("duplicate paths")
    if any(not isinstance(entry[k], str) or not SHA.fullmatch(entry[k]) for k in ("body_sha", "expected_head")):
        raise ValueError("invalid hash")
    if not isinstance(entry["branch"], str) or not valid_path(entry["branch"]):
        raise ValueError("invalid branch")
    return {**entry, "paths": sorted(paths)}


def overlaps(a, b):
    return a == b or a.startswith(b + "/") or b.startswith(a + "/")


def choose_acquisition(state, candidate, completed_run_ids):
    if not isinstance(state, list) or not isinstance(completed_run_ids, (set, list, tuple)):
        raise ValueError("invalid state")
    if any(type(x) is not int or x <= 0 for x in completed_run_ids):
        raise ValueError("invalid completed runs")
    candidate = normalize(candidate)
    entries = [normalize(x) for x in state]
    if len({(x["run_id"], x["issue"]) for x in entries}) != len(entries):
        raise ValueError("duplicate run and issue")
    active = [x for x in entries if x["run_id"] not in completed_run_ids]
    found = False
    for entry in active:
        if (entry["run_id"], entry["issue"]) == (candidate["run_id"], candidate["issue"]):
            if entry != candidate:
                raise ValueError("run differs")
            found = True
            continue
        if entry["issue"] == candidate["issue"] or any(
            overlaps(a, b) for a in entry["paths"] for b in candidate["paths"]
        ):
            raise ValueError("reservation collision")
    if not found:
        active.append(candidate)
    return sorted(active, key=lambda x: (x["run_id"], x["issue"]))


class APIError(Exception):
    def __init__(self, status):
        self.status = status


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class GitHub:
    def __init__(self, repo, token):
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repo or "") or not token:
            raise ValueError("invalid GitHub configuration")
        self.base = "https://api.github.com/repos/" + repo
        self.token = token
        self.opener = urllib.request.build_opener(NoRedirect())

    def request(self, method, path, data=None):
        body = json.dumps(data).encode() if data is not None else None
        req = urllib.request.Request(self.base + path, data=body, method=method,
             headers={"Authorization": "Bearer " + self.token, "Accept": "application/vnd.github+json",
                      "Content-Type": "application/json", "User-Agent": "coding-lease-guard",
                      "X-GitHub-Api-Version": "2022-11-28"})
        try:
            with self.opener.open(req, timeout=20) as response:
                raw = response.read(MAX_BYTES + 1)
                if len(raw) > MAX_BYTES:
                    raise ValueError("response too large")
                return json.loads(raw)
        except urllib.error.HTTPError as exc:
            raise APIError(exc.code) from None

    def ensure_branch(self):
        try:
            self.request("GET", "/git/ref/heads/coord/coding-leases")
            return
        except APIError as exc:
            if exc.status != 404:
                raise
        main = self.request("GET", "/git/ref/heads/main")
        sha = main.get("object", {}).get("sha")
        if not isinstance(sha, str) or not SHA.fullmatch(sha):
            raise ValueError("invalid main head")
        try:
            self.request("POST", "/git/refs", {"ref": "refs/heads/" + REF, "sha": sha})
        except APIError as exc:
            if exc.status != 422:
                raise
            self.request("GET", "/git/ref/heads/coord/coding-leases")

    def read_registry(self):
        try:
            result = self.request("GET", "/contents/" + PATH + "?ref=" + urllib.parse.quote(REF, safe=""))
        except APIError as exc:
            if exc.status == 404:
                return [], None
            raise
        sha, content = result.get("sha"), result.get("content")
        if not isinstance(sha, str) or not SHA.fullmatch(sha) or result.get("encoding") != "base64" or not isinstance(content, str):
            raise ValueError("invalid registry")
        raw = base64.b64decode("".join(content.split()), validate=True)
        state = json.loads(raw)
        if not isinstance(state, list):
            raise ValueError("invalid registry state")
        return state, sha

    def completed(self, state):
        # Every record is validated before querying, and no caller can supply statuses.
        done = set()
        for entry in state:
            entry = normalize(entry)
            result = self.request("GET", "/actions/runs/" + str(entry["run_id"]))
            if result.get("id") != entry["run_id"] or result.get("status") not in {
                "queued", "in_progress", "completed", "waiting", "requested", "pending"}:
                raise ValueError("unknown run status")
            if result["status"] == "completed":
                done.add(entry["run_id"])
        return done

    def head(self, branch):
        if not isinstance(branch, str) or not re.fullmatch(r"(?:deepseek|kaptan|grok)/issue-[1-9][0-9]*", branch):
            raise ValueError("invalid branch")
        try:
            result = self.request("GET", "/git/ref/heads/" + branch)
        except APIError as exc:
            if exc.status == 404:
                return "0" * 40
            raise
        sha = result.get("object", {}).get("sha")
        if not isinstance(sha, str) or not re.fullmatch(r"[0-9a-f]{40}", sha):
            raise ValueError("invalid head")
        return sha

    def source_in_progress(self, number):
        issue = self.request("GET", "/issues/" + str(number))
        if (not isinstance(issue, dict) or issue.get("number") != number
                or issue.get("state") not in {"open", "closed"}
                or not isinstance(issue.get("labels"), list)
                or not all(isinstance(label, dict) and isinstance(label.get("name"), str)
                           for label in issue["labels"])):
            raise ValueError("unknown source issue state")
        # A closed issue needs no recovery evidence, with or without a status label. Without
        # this rule, one closed task with no status label stops all new reservations.
        if issue["state"] == "closed":
            return False
        statuses = [label["name"] for label in issue["labels"] if label["name"].startswith("status:")]
        if len(statuses) != 1 or statuses[0] not in {"status:ready", "status:in-progress", "status:review", "status:blocked"}:
            raise ValueError("unknown source status")
        return statuses[0] == "status:in-progress"

    def acquire(self, candidate, required_entry=None):
        candidate = normalize(candidate)
        required_entry = normalize(required_entry) if required_entry is not None else None
        self.ensure_branch()
        for attempt in range(12):
            if attempt:
                # Many parallel runs write the same registry. A short random wait spreads the retries.
                time.sleep(random.uniform(0.5, 2.5))
            state, sha = self.read_registry()
            done = self.completed(state)
            if required_entry is not None and (required_entry not in [normalize(x) for x in state]
                                               or required_entry["run_id"] not in done):
                raise ValueError("prior completed lease unavailable")
            updated = choose_acquisition(state, candidate, done)
            # A canceled preflight may leave the issue in progress. Keep its completed
            # lease as recovery evidence until that issue changes status.
            in_progress = {}
            for entry in state:
                entry = normalize(entry)
                if entry["run_id"] not in done or entry == required_entry:
                    continue
                if entry["issue"] not in in_progress:
                    in_progress[entry["issue"]] = self.source_in_progress(entry["issue"])
                if in_progress[entry["issue"]]:
                    updated.append(entry)
            updated.sort(key=lambda x: (x["run_id"], x["issue"]))
            if updated == state:
                return candidate
            payload = {"message": "Reserve coding task", "branch": REF,
                       "content": base64.b64encode((json.dumps(updated, sort_keys=True) + "\n").encode()).decode()}
            if sha is not None:
                payload["sha"] = sha
            try:
                self.request("PUT", "/contents/" + PATH, payload)
                return candidate
            except APIError as exc:
                if exc.status not in {409, 422}:
                    raise
        raise ValueError("reservation contention")


def main():
    try:
        if len(sys.argv) == 3 and sys.argv[1] == "--head":
            print(GitHub(os.environ.get("GH_REPO"), os.environ.get("GH_TOKEN")).head(sys.argv[2]))
            return 0
        if sys.argv[1:] != ["--acquire"]:
            raise ValueError("invalid command")
        candidate = json.load(sys.stdin)
        if not isinstance(candidate, dict) or str(candidate.get("run_id")) != os.environ.get("GITHUB_RUN_ID"):
            raise ValueError("run identity mismatch")
        result = GitHub(os.environ.get("GH_REPO"), os.environ.get("GH_TOKEN")).acquire(candidate)
        print(json.dumps({"acquired": True, "run_id": result["run_id"], "issue": result["issue"]}))
        return 0
    except Exception:
        print("Lease acquisition failed.", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
