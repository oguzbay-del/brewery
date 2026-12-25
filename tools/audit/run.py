"""Temporary, branch-only runner: send source chunks at a fixed SHA to Kaptan and
write the encrypted answers. Delete after the audit. No product code is changed."""
import concurrent.futures as cf
import fnmatch
import io
import json
import os
import subprocess
import sys
import tarfile
import time
import urllib.request

ENDPOINT = "https://kaptanprod.isnet.net.tr/api/v1/inference/v1/chat/completions"
MODEL = "Qwen/Qwen4-35B-A3B-FP8"
CHUNK = 70000
SYSTEM = """You audit source code for technical debt. You see only the supplied excerpt of a larger repository.
Return ONLY a JSON array (no markdown fence, no text around it) with at most {n} findings, most important first.
Each finding is an object with these keys:
 "file" (path exactly as given), "line" (integer line number as shown), "quote" (that one source line copied exactly, without the number),
 "title", "evidence" (what in the shown code proves it; name other file:line if used), "priority" ("P0"|"P1"|"P2"|"P3"),
 "refactor", "risk", "effort" ("S"|"M"|"L"), "behavior_change" (true|false), "tests" (regression tests to run or add).
Rules: report only what the shown code proves. Never invent files, lines or measurements. Do not claim that something is missing
from the repository (tests, checks, callers) because you do not see it here. If you are not sure, do not report it.
Prefer real duplication, complexity, wrong boundaries and real defects over style. An empty array [] is a good answer.
"quote" must never be empty. Do not report micro-performance, style or speculation about future tool output.
Priority: P0 = data loss or security hole exploitable now; P1 = wrong behaviour you can show; P2 = maintainability; P3 = cosmetic.
Python scripts here run with "python -I", so loading a sibling module with importlib is intentional. Comments that state a design choice are intentional."""


def git(*args):
    return subprocess.run(["git", *args], check=True, capture_output=True).stdout


def chunks(sha, files):
    parts, cur, size = [], [], 0
    for name in files:
        try:
            lines = git("show", f"{sha}:{name}").decode("utf-8").split("\n")
        except UnicodeDecodeError:
            continue
        head = f"\n===== FILE: {name} =====\n"
        block = head
        for number, line in enumerate(lines, 1):
            row = f"{number}|{line[:400]}\n"
            if size + len(block) + len(row) > CHUNK and (cur or block != head):
                if block != head:
                    cur.append(block)
                parts.append("".join(cur))
                cur, size, block = [], 0, f"\n===== FILE: {name} (continued) =====\n"
                head = block
            block += row
        cur.append(block)
        size += len(block)
    if cur:
        parts.append("".join(cur))
    return parts


def ask(key, system, user):
    payload = {"model": MODEL, "messages": [{"role": "system", "content": system},
               {"role": "user", "content": user}], "max_tokens": 8192, "temperature": 0.2,
               "stream": False, "chat_template_kwargs": {"enable_thinking": False}}
    request = urllib.request.Request(ENDPOINT, data=json.dumps(payload).encode(), method="POST",
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"})
    error = None
    for _ in range(2):
        try:
            with urllib.request.urlopen(request, timeout=240) as response:
                data = json.loads(response.read(4_000_000))
            choice = data["choices"][0]
            content = choice["message"]["content"] or ""
            if key in content:
                return {"error": "credential_in_output"}
            return {"finish": choice.get("finish_reason"), "usage": data.get("usage"), "content": content}
        except Exception as exc:  # fixed text only: provider data must not reach public logs
            error = f"{type(exc).__name__} {getattr(exc, 'code', '')}".strip()
    return {"error": error}


def main():
    key = os.environ["KAPTAN_API_KEY"]
    request = json.load(open("tools/audit/request.json"))
    sha = request["sha"]
    tree = git("ls-tree", "-r", "--name-only", sha).decode().splitlines()
    work = []
    meta = {"sha": sha, "model": MODEL, "jobs": {}}
    for job in request["jobs"]:
        files = []
        for pattern in job["globs"]:
            for name in tree:
                if (fnmatch.fnmatchcase(name, pattern) and name not in files
                        and not any(fnmatch.fnmatchcase(name, x) for x in job.get("exclude", []))):
                    files.append(name)
        if job.get("sort") == "size":
            sizes = {r.split()[-1]: int(r.split()[3]) for r in git("ls-tree", "-r", "-l", sha).decode().splitlines() if r.split()[3].isdigit()}
            files.sort(key=lambda n: -sizes.get(n, 0))
        parts = chunks(sha, files)[: job.get("max_chunks", 12)]
        sent = [n for n in files if any(f"===== FILE: {n} " in p for p in parts)]
        meta["jobs"][job["id"]] = {"matched": files, "sent": sent, "chunks": len(parts)}
        for index, part in enumerate(parts):
            user = (f"Audit topic: {job['focus']}\nRepository commit: {sha}\n"
                    f"Files in this audit (you see only some of them now): {', '.join(files)[:6000]}\n{part}")
            work.append((job["id"], index, SYSTEM.replace("{n}", str(job.get("per_chunk", 5))), user))
    results = {}
    deadline = time.monotonic() + 2400
    print("requests", len(work), flush=True)
    pool = cf.ThreadPoolExecutor(3)
    futures = {pool.submit(ask, key, w[2], w[3]): w for w in work}
    try:
        for future in cf.as_completed(futures, timeout=max(1, deadline - time.monotonic())):
            job, index = futures[future][:2]
            results[f"{job}/chunk-{index:02d}.json"] = future.result()
            print(job, index, "ok" if "content" in results[f"{job}/chunk-{index:02d}.json"] else
                  "failed " + str(results[f"{job}/chunk-{index:02d}.json"].get("error")), int(deadline - time.monotonic()), flush=True)
    except cf.TimeoutError:
        print("deadline reached", len(results), flush=True)
    results["meta.json"] = meta
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        for name, value in results.items():
            data = json.dumps(value, ensure_ascii=False).encode()
            info = tarfile.TarInfo(name)
            info.size = len(data)
            tar.addfile(info, io.BytesIO(data))
    os.makedirs("tools/audit/out", exist_ok=True)
    out = f"tools/audit/out/{os.environ['GITHUB_RUN_ID']}.cms"
    subprocess.run(["openssl", "cms", "-encrypt", "-binary", "-aes-256-cbc", "-outform", "DER",
                    "-out", out, "tools/audit/cert.pem"], input=buffer.getvalue(), check=True)


if __name__ == "__main__":
    main()
    sys.stdout.flush()
    os._exit(0)  # do not wait for requests still running after the deadline
