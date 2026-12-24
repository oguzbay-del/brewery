"""Generate one review-only patch with the owner-selected Kaptan model."""

import json
import os
import re
import sys
import urllib.error
import urllib.request

ENDPOINT = "https://kaptanprod.isnet.net.tr/api/v1/inference/v1/chat/completions"
MODEL = "Qwen/Qwen4-35B-A3B-FP8"
MAX_INPUT_BYTES = 65536
MAX_RESPONSE_BYTES = 1048576
MAX_OUTPUT_TOKENS = 4096


class PilotError(Exception):
    """A safe error message that does not include provider response data."""


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise PilotError("Provider redirect refused.")



def normalize_patch(content):
    if not isinstance(content, str):
        raise PilotError("Provider did not return a git diff.")
    patch = content.strip()
    lines = patch.splitlines()
    if lines and lines[0] in ("\x60\x60\x60", "\x60\x60\x60diff", "\x60\x60\x60patch"):
        if len(lines) < 3 or lines[-1] != "\x60\x60\x60":
            raise PilotError("Provider did not return a git diff.")
        patch = "\n".join(lines[1:-1]).strip()
    if not patch.startswith("diff --git "):
        headers = re.match(r"--- a/([A-Za-z0-9_./-]+)\n\+\+\+ b/([A-Za-z0-9_./-]+)\n", patch)
        if not headers or headers[1] != headers[2] or ".." in headers[1].split("/"):
            raise PilotError("Provider did not return a git diff.")
        path = headers[1]
        patch = f"diff --git a/{path} b/{path}\n" + patch
    return patch + "\n"


def generate(prompt, key, opener=None):
    if not key.strip():
        raise PilotError("KAPTAN_API_KEY is not set.")
    if not prompt.strip() or len(prompt.encode("utf-8")) > MAX_INPUT_BYTES:
        raise PilotError("Prompt must contain 1 to 65536 UTF-8 bytes.")
    payload = {
        "model": MODEL,
        "messages": [
            {"role": "system", "content": (
                "Return only a unified git diff for the supplied task and source files. "
                "Do not use Markdown fences. Do not include credentials. "
                "Do not change a file outside the task scope. "
                "If the context is insufficient, return no patch."
            )},
            {"role": "user", "content": prompt},
        ],
        "max_tokens": MAX_OUTPUT_TOKENS,
        "stream": False,
    }
    request = urllib.request.Request(
        ENDPOINT,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"},
        method="POST",
    )
    # Redirects can disclose the Authorization header to another host.
    opener = opener or urllib.request.build_opener(NoRedirect())
    try:
        with opener.open(request, timeout=90) as response:
            raw = response.read(MAX_RESPONSE_BYTES + 1)
    except urllib.error.HTTPError as error:
        raise PilotError("Provider HTTP error " + str(error.code) + ". No retry.") from None
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        raise PilotError("Provider connection failed. No retry.") from None
    if len(raw) > MAX_RESPONSE_BYTES:
        raise PilotError("Provider response exceeded the byte limit.")
    try:
        data = json.loads(raw)
        choice = data["choices"][0]
        patch = choice["message"]["content"]
        if choice.get("finish_reason") != "stop":
            raise PilotError("Provider output was incomplete or refused.")
        patch = normalize_patch(patch)
        # Do not write an accidental echo of the credential to the patch artifact.
        if key in patch:
            raise PilotError("Provider output contained the credential.")
        usage = data.get("usage", {})
        counts = {name: usage[name] for name in (
            "prompt_tokens", "completion_tokens", "total_tokens"
        ) if type(usage.get(name)) is int and usage[name] >= 0}
    except (ValueError, KeyError, IndexError, TypeError, AttributeError):
        raise PilotError("Provider returned an invalid completion.") from None
    return patch, counts


def main():
    try:
        raw = sys.stdin.buffer.read(MAX_INPUT_BYTES + 1)
        if len(raw) > MAX_INPUT_BYTES:
            raise PilotError("Prompt exceeds the byte limit.")
        try:
            prompt = raw.decode("utf-8")
        except UnicodeDecodeError:
            raise PilotError("Prompt must be UTF-8.") from None
        patch, usage = generate(prompt, os.environ.get("KAPTAN_API_KEY", ""))
        sys.stdout.write(patch)
        sys.stderr.write(json.dumps({"model": MODEL, "usage": usage}) + "\n")
        return 0
    except PilotError as error:
        sys.stderr.write(str(error) + "\n")
        return 1


if __name__ == "__main__":
    sys.exit(main())
