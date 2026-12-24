"""Apply one constrained patch in an isolated, trusted, single-writer checkout.

The caller owns checkout isolation, delivery authorization, and the final diff gate.
Filesystem checks cannot prevent concurrent changes by another process.
"""
import argparse
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import urllib.error
import urllib.request

ENDPOINT = "https://kaptanprod.isnet.net.tr/api/v1/inference/v1/chat/completions"
MODEL = "Qwen/Qwen4-35B-A3B-FP8"
MAX_INPUT = 131072
MAX_RESPONSE = 1048576
MAX_TOKENS = 8192
PATH = re.compile(r"[A-Za-z0-9_./-]+\Z")
HUNK = re.compile(r"@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(?: [^\n]*)?\n\Z")


class EditError(Exception):
    def __init__(self, message, code="input_or_validation", usage=None, finish=None):
        super().__init__(message)
        self.code = code
        self.usage = usage or {}
        self.finish = finish



class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise EditError("Provider redirect refused.")


def valid_path(path):
    parts = path.split("/")
    lower = [part.lower() for part in parts]
    deps = {"package.json", "package-lock.json", "npm-shrinkwrap.json", "pnpm-lock.yaml",
            "yarn.lock", "cargo.toml", "cargo.lock", "package.resolved", "package.swift",
            "podfile", "podfile.lock", "requirements.txt", "pyproject.toml", "poetry.lock",
            "uv.lock", "pipfile", "pipfile.lock", "go.mod", "go.sum"}
    return (bool(PATH.fullmatch(path)) and all(p not in ("", ".", "..") for p in parts)
            and not any(p == ".git" for p in lower)
            and lower[0] not in {".github", "adr", "gelistirme"}
            and lower[:2] != ["tools", "kaptan"]
            and lower[:3] != ["web", "e2e", "visual"]
            and "/".join(lower) not in {"marketing-site/chatgpt-scope.md",
                                       "belgeler/gristora-proje-talimatlari.md"}
            and lower[-1] not in deps
            and not any(p in {"agents.md", "claude.md", "oturum.md", "baselines",
                              "secrets", "secret", "credentials", "credentials.json"}
                        or p.endswith("-snapshots") or p.startswith(".env")
                        or p.endswith((".pem", ".key", ".p12")) for p in lower))


def read_target(repo, name):
    if not valid_path(name):
        raise EditError("Invalid or protected target path.")
    path = repo
    for part in name.split("/"):
        path = path / part
        info = path.lstat()
        if stat.S_ISLNK(info.st_mode):
            raise EditError("Symlink target refused.")
    if not stat.S_ISREG(info.st_mode):
        raise EditError("Target must be a regular file.")
    with path.open("rb") as stream:
        data = stream.read(MAX_INPUT + 1)
    if len(data) > MAX_INPUT or b"\0" in data:
        raise EditError("Target is not bounded UTF-8 text.")
    data.decode("utf-8")
    return data


def normalize_patch(content):
    if not isinstance(content, str):
        raise EditError("Invalid diff format.")
    patch = content.strip()
    lines = patch.splitlines()
    if lines and lines[0] in ("```", "```diff", "```patch"):
        if len(lines) < 3 or lines[-1] != "```":
            raise EditError("Invalid diff fence.")
        patch = "\n".join(lines[1:-1]).strip()
    if not patch.startswith("diff --git "):
        headers = re.match(r"--- a/([A-Za-z0-9_./-]+)\n\+\+\+ b/([A-Za-z0-9_./-]+)\n", patch)
        if not headers or headers[1] != headers[2] or not valid_path(headers[1]):
            raise EditError("Invalid diff headers.")
        patch = f"diff --git a/{headers[1]} b/{headers[1]}\n" + patch
    return patch + "\n"


def validate_diff(patch, allowed):
    if not isinstance(patch, str) or not patch.endswith("\n") or "\r" in patch or "\0" in patch:
        raise EditError("Invalid diff format.")
    lines = patch.splitlines(keepends=True)
    i, seen = 0, set()
    while i < len(lines):
        match = re.fullmatch(r"diff --git a/([A-Za-z0-9_./-]+) b/([A-Za-z0-9_./-]+)\n", lines[i])
        if not match or match[1] != match[2] or match[1] not in allowed or match[1] in seen:
            raise EditError("Diff target refused.")
        name = match[1]
        seen.add(name)
        i += 1
        if i < len(lines) and re.fullmatch(r"index [0-9a-f]+\.\.[0-9a-f]+(?: 100(?:644|755))?\n", lines[i]):
            i += 1
        if lines[i:i+2] != [f"--- a/{name}\n", f"+++ b/{name}\n"]:
            raise EditError("Diff headers refused.")
        i += 2
        hunks = 0
        while i < len(lines) and lines[i].startswith("@@ "):
            h = HUNK.fullmatch(lines[i])
            if not h:
                raise EditError("Invalid diff hunk.")
            old, new = int(h[2] or 1), int(h[4] or 1)
            i += 1
            while old or new:
                if i >= len(lines) or not lines[i].endswith("\n") or lines[i][0] not in " +-":
                    raise EditError("Invalid diff hunk body.")
                prefix = lines[i][0]
                old -= prefix in " -"
                new -= prefix in " +"
                if old < 0 or new < 0:
                    raise EditError("Invalid diff hunk length.")
                i += 1
                if i < len(lines) and lines[i] == "\\ No newline at end of file\n":
                    i += 1
            hunks += 1
        if not hunks:
            raise EditError("Diff contains no hunks.")
    if not seen:
        raise EditError("Diff is empty.")
    return seen


def generate(prompt, key, opener=None):
    if not key.strip() or not prompt.strip() or len(prompt.encode()) > MAX_INPUT:
        raise EditError("Missing key or invalid input size.")
    if key in prompt:
        raise EditError("Credential found in input.")
    payload = {"model": MODEL, "messages": [
        {"role": "system", "content": "Return only a unified git diff. Edit only the supplied existing files. Never include credentials or commands."},
        {"role": "user", "content": prompt}], "max_tokens": MAX_TOKENS, "stream": False,
        "chat_template_kwargs": {"enable_thinking": False}}
    request = urllib.request.Request(ENDPOINT, data=json.dumps(payload).encode(), method="POST",
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"})
    try:
        with (opener or urllib.request.build_opener(NoRedirect())).open(request, timeout=90) as response:
            raw = response.read(MAX_RESPONSE + 1)
    except urllib.error.HTTPError as error:
        raise EditError("Provider HTTP error.", code="provider_http") from None
    except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError, ValueError):
        raise EditError("Provider connection failed.", code="provider_connection") from None
    if len(raw) > MAX_RESPONSE:
        raise EditError("Provider response exceeded limit.", code="response_too_large")
    counts, finish = {}, None
    try:
        data = json.loads(raw)
        if not isinstance(data, dict):
            raise ValueError
        usage = data.get("usage", {})
        if not isinstance(usage, dict):
            usage = {}
        counts = {n: usage[n] for n in ("prompt_tokens", "completion_tokens", "total_tokens")
                  if type(usage.get(n)) is int and 0 <= usage[n] <= 2**63 - 1}
        choice = data["choices"][0]
        finish = choice.get("finish_reason")
        if not isinstance(finish, str) or finish not in {"stop", "length", "content_filter", "tool_calls", "function_call"}:
            finish = "other"
        if finish != "stop":
            raise EditError("Provider output refused.", code="provider_finish", usage=counts, finish=finish)
        patch = choice["message"]["content"]
        if not isinstance(patch, str) or key in patch:
            raise EditError("Provider output refused.", code="provider_content", usage=counts, finish=finish)
    except (ValueError, KeyError, IndexError, TypeError, AttributeError):
        raise EditError("Invalid provider response.", code="response_parse",
                        usage=counts, finish=finish) from None

    return patch, counts


def run(repo, prompt_file, targets, key, opener=None):
    repo = Path(repo).resolve(strict=True)
    if not targets or len(set(targets)) != len(targets):
        raise EditError("Targets must be nonempty and unique.")
    sources = {name: read_target(repo, name) for name in targets}
    with Path(prompt_file).open("rb") as stream:
        task = stream.read(MAX_INPUT + 1)
    if len(task) > MAX_INPUT or b"\0" in task:
        raise EditError("Invalid prompt.")
    prompt = task.decode("utf-8") + "\n\n" + "\n".join(
        f"File: {name}\n{content.decode('utf-8')}" for name, content in sources.items())
    patch, usage = generate(prompt, key, opener)
    try:
        patch = normalize_patch(patch)
        changed = validate_diff(patch, set(targets))
    except EditError:
        raise EditError("Invalid diff.", code="diff_validation", usage=usage, finish="stop") from None
    if any(read_target(repo, name) != sources[name] for name in targets):
        raise EditError("Target changed during request.")
    # Git never receives the provider credential or inherited Git configuration.
    env = {"PATH": os.defpath, "HOME": "/nonexistent", "GIT_CONFIG_NOSYSTEM": "1",
           "GIT_CONFIG_GLOBAL": os.devnull, "GIT_TERMINAL_PROMPT": "0"}
    for args in (["--check"], []):
        if any(read_target(repo, name) != sources[name] for name in targets):
            raise EditError("Target changed before patch application.")
        result = subprocess.run(["git", "-C", str(repo), "apply", *args, "--", "-"],
                                input=patch.encode(), stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL, env=env, check=False)
        if result.returncode:
            raise EditError("Git rejected the patch.", code="git_apply", usage=usage, finish="stop")
    for name in changed:
        read_target(repo, name)
    return {"usage": usage, "diff_sha256": hashlib.sha256(patch.encode()).hexdigest()}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--repo", required=True)
    parser.add_argument("--prompt-file", required=True)
    parser.add_argument("--target", action="append", required=True)
    args = parser.parse_args()
    try:
        result = run(args.repo, args.prompt_file, args.target, os.environ.get("KAPTAN_API_KEY", ""))
        print(json.dumps(result, sort_keys=True))
        return 0
    except EditError as error:
        # Only fixed codes and validated numeric metadata may enter logs.
        allowed = {"input_or_validation", "provider_http", "provider_connection", "response_too_large",
                   "response_parse", "provider_finish", "provider_content", "diff_validation", "git_apply"}
        diagnostic = {"error": error.code if error.code in allowed else "input_or_validation"}
        if error.usage:
            diagnostic["usage"] = error.usage
        if error.finish in {"stop", "length", "content_filter", "tool_calls", "function_call", "other"}:
            diagnostic["finish_reason"] = error.finish
        print(json.dumps(diagnostic, sort_keys=True), file=sys.stderr)
        return 1
    except (OSError, UnicodeError, ValueError):
        print('{"error": "local_failure"}', file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
