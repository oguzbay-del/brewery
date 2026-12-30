"""Kaptan runs the marketing-site uplift plan (owner request, 2026-12-30).

For each work package: several candidates write files, a sandbox (docker, no network, no
environment) checks and builds the site, errors go back to the model, the best passing
candidate is committed to this branch. Nothing is published.
"""
import concurrent.futures as futures
import json
import os
import random
import re
import shutil
import subprocess
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

ENDPOINT = "https://kaptanprod.isnet.net.tr/api/v1/inference/v1/chat/completions"
MODEL = "Qwen/Qwen4-35B-A3B-FP8"
ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / "marketing-site"
HERE = Path(__file__).resolve().parent
OUT = HERE / "out"
STATE = OUT / "uplift-state.json"
KEY = os.environ.get("KAPTAN_API_KEY", "")
SLOTS = threading.Semaphore(4)  # measured: 3 to 4 accepted at once; a 429 is retried
DS_URL = "https://api.deepseek.com/chat/completions"
DS_MODEL = "deepseek-flash"
DS_KEY = os.environ.get("DEEPSEEK_API_KEY", "")
DS_SLOTS = threading.Semaphore(8)
DS_CAP_USD = 8.0  # owner said about 10 USD is in the account
DS_USAGE = {"calls": 0, "prompt_cache_hit_tokens": 0, "prompt_cache_miss_tokens": 0,
            "completion_tokens": 0}
LOCAL = threading.local()
SANDBOX = threading.Lock()      # one shared working tree
FAILS = []  # build errors, saved with the state so that they can be read during the run
USAGE = {"calls": 0, "prompt_tokens": 0, "completion_tokens": 0, "r429": 0}
NODE_IMAGE = "node:22"
ORDER = ["02", "03", "04", "05", "06", "09", "08", "10", "11", "12", "13", "14a", "14b", "14c",
         "14d", "15", "16", "20", "17", "18", "19", "21", "22", "23", "24", "25", "27", "28",
         "29", "30", "31"]
POLISH = ["index", "breweries", "homebrewers", "features/index", "features/[slug]", "how-it-works",
          "modules/index", "pricing", "compare", "get-started", "faq", "contact",
          "technical-principles"]


class Stop(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise Stop("redirect")


OPENER = urllib.request.build_opener(NoRedirect())


class ProviderStop(Exception):
    pass


def use(provider):
    LOCAL.provider = provider


def provider():
    return getattr(LOCAL, "provider", "kaptan")


def ds_cost():
    # Peak prices (the higher ones), USD for each million tokens.
    return (DS_USAGE["prompt_cache_hit_tokens"] * 0.006 + DS_USAGE["prompt_cache_miss_tokens"] * 0.3
            + DS_USAGE["completion_tokens"] * 1.2) / 1e6


def ask_deepseek(messages, max_tokens):
    # With thinking on, the reasoning used all 32000 tokens on these prompts and no file came back.
    body = {"model": DS_MODEL, "messages": messages, "max_tokens": max_tokens, "stream": False,
            "thinking": {"type": "disabled"}}
    errors = 0
    while True:
        if ds_cost() >= DS_CAP_USD:
            raise ProviderStop("deepseek cap")
        request = urllib.request.Request(
            DS_URL, data=json.dumps(body).encode(), method="POST",
            headers={"Authorization": "Bearer " + DS_KEY, "Content-Type": "application/json"})
        try:
            with DS_SLOTS, OPENER.open(request, timeout=1200) as response:
                data = json.loads(response.read(8_000_000))
            usage = data.get("usage") or {}
            DS_USAGE["calls"] += 1
            for name in ("prompt_cache_hit_tokens", "prompt_cache_miss_tokens", "completion_tokens"):
                DS_USAGE[name] += usage.get(name) or 0
            choice = data["choices"][0]
            return (choice["message"].get("content") or "").strip(), choice.get("finish_reason")
        except urllib.error.HTTPError as error:
            if error.code in (401, 402, 403):
                raise ProviderStop(f"deepseek http {error.code}")
            errors += 1
            print("deepseek http", error.code, flush=True)
        except (urllib.error.URLError, TimeoutError, OSError, ValueError, KeyError) as error:
            errors += 1
            print("deepseek call error", type(error).__name__, flush=True)
        if errors >= 4:
            return "", "error"
        time.sleep(20 * errors)


def ask(messages, think=False, max_tokens=32000):  # thinking filled all 32000 tokens
    if provider() == "deepseek":
        return ask_deepseek(messages, max_tokens if max_tokens > 8000 else 8000)
    body = {"model": MODEL, "messages": messages, "max_tokens": max_tokens, "stream": False,
            "chat_template_kwargs": {"enable_thinking": think}}
    errors = 0
    while True:
        request = urllib.request.Request(
            ENDPOINT, data=json.dumps(body).encode(), method="POST",
            headers={"Authorization": "Bearer " + KEY, "Content-Type": "application/json"})
        try:
            with SLOTS, OPENER.open(request, timeout=1200) as response:
                data = json.loads(response.read(8_000_000))
            usage = data.get("usage") or {}
            USAGE["calls"] += 1
            for name in ("prompt_tokens", "completion_tokens"):
                USAGE[name] += usage.get(name) or 0
            choice = data["choices"][0]
            text = re.sub(r"<think>.*?</think>", "", choice["message"].get("content") or "", flags=re.S)
            return text.strip(), choice.get("finish_reason")
        except urllib.error.HTTPError as error:
            detail = error.read(300).decode("utf-8", "replace").replace(KEY, "***")
            if error.code in (401, 402, 403) or re.search(r"quota|budget|balance|credit", detail, re.I):
                raise Stop(f"http {error.code} {detail[:100]}")
            if error.code == 429:
                USAGE["r429"] += 1
                time.sleep(3 + random.random() * 9)
                continue
            errors += 1
            print("http", error.code, detail[:150], flush=True)
        except (urllib.error.URLError, TimeoutError, OSError, ValueError, KeyError) as error:
            errors += 1
            print("call error", type(error).__name__, flush=True)
        if errors >= 4:
            return "", "error"
        time.sleep(20 * errors)


# ---------------------------------------------------------------- working tree and sandbox

def git(*args, check=True):
    return subprocess.run(["git", *args], cwd=ROOT, check=check, capture_output=True, text=True).stdout


def reset_tree():
    git("checkout", "-q", "--", "marketing-site")
    git("clean", "-qfd", "marketing-site")  # keeps ignored folders such as node_modules


def docker(command, network="none"):
    args = ["docker", "run", "--rm", "--network", network, "--user", f"{os.getuid()}:{os.getgid()}",
            "-e", "HOME=/tmp", "-e", "ASTRO_TELEMETRY_DISABLED=1", "-v", f"{SITE}:/site",
            "-w", "/site", NODE_IMAGE, "bash", "-c", command]
    done = subprocess.run(args, capture_output=True, text=True, timeout=900)
    return done.returncode == 0, (done.stdout + done.stderr)[-7000:]


CHECK = ("set -o pipefail; npx astro check 2>&1 | tail -60 && npx astro build 2>&1 | tail -40 "
         "&& node scripts/validate-site.mjs 2>&1 | tail -30 && node --test scripts/*.test.mjs 2>&1 | tail -40")


def verify():
    ok, log = docker(CHECK)
    shutil.rmtree(SITE / "dist", ignore_errors=True)
    return ok, log


def allowed(path):
    parts = path.split("/")
    if not re.fullmatch(r"[A-Za-z0-9_./\[\]-]+", path) or any(p in ("", ".", "..") for p in parts):
        return False
    if parts[0] in ("src", "public", "scripts", "tests"):
        return "-snapshots" not in path
    return path in ("DESIGN.md", "TR-GLOSSARY.md", "PHOTO-ASSETS.md", "README.md")


BLOCK = re.compile(r"^=== (FILE|EDIT): *(.+?) *\n(.*?)^=== END *$", re.S | re.M)
PAIR = re.compile(r"<<<<<<< SEARCH\n(.*?)\n?=======\n(.*?)\n?>>>>>>> REPLACE", re.S)


def apply(files, reply):
    """Merge one reply into the candidate's {path: text}. Returns problems for the model."""
    problems = []
    for kind, path, body in BLOCK.findall(reply):
        path = path.removeprefix("marketing-site/")
        if not allowed(path):
            problems.append(f"{path}: this path is not writable")
            continue
        if kind == "FILE":
            files[path] = body
            continue
        text = files.get(path)
        if text is None:
            target = SITE / path
            text = target.read_text(encoding="utf-8") if target.is_file() else ""
        pairs = PAIR.findall(body)
        if not pairs:
            problems.append(f"{path}: EDIT block without SEARCH/REPLACE")
        for search, replace in pairs:
            if text.count(search) != 1:
                problems.append(f"{path}: SEARCH text found {text.count(search)} times: {search[:200]}")
            else:
                text = text.replace(search, replace, 1)
        files[path] = text
    return problems


def write_files(files):
    for path, text in files.items():
        target = SITE / path
        if target.is_symlink() or not str(target.resolve()).startswith(str(SITE.resolve())):
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")


def try_files(files):
    with SANDBOX:
        reset_tree()
        write_files(files)
        ok, log = verify()
        diff = ""
        if ok:
            git("add", "-N", "marketing-site")
            diff = git("diff", "--", "marketing-site")
            git("reset", "-q", "--", "marketing-site")
        reset_tree()
    return ok, log, diff


# ---------------------------------------------------------------- prompts

SYSTEM = """You are a senior Astro + CSS engineer and visual designer. You change only files inside
marketing-site/. Paths are relative to marketing-site/. You cannot run commands, add npm
dependencies (@fontsource/newsreader is already in package.json), or open pull requests; a
machine builds your files (astro check, astro build, validate-site, node tests).
TypeScript is strict with exactOptionalPropertyTypes and noUnusedLocals: write optional props
as `name?: T | undefined`, narrow string literals to their union types, leave no unused variable.
Write files with these blocks only:
=== FILE: src/path/name.astro
full new content
=== END
For a large existing file you can use:
=== EDIT: src/path/name.css
<<<<<<< SEARCH
exact present lines (they occur one time)
=======
new lines
>>>>>>> REPLACE
=== END
If your answer cannot hold all files, finish complete blocks and write the last line === MORE.
When all work is in your blocks, write the last line === DONE."""


def tree():
    names = git("ls-files", "marketing-site").split()
    rows = []
    for name in names:
        path = ROOT / name
        if path.suffix in (".astro", ".ts", ".css", ".mjs", ".js", ".md", ".svg", ".json") and path.is_file():
            rows.append(f"{name.removeprefix('marketing-site/')} ({path.stat().st_size})")
    return "\n".join(rows)


def plan_parts():
    plan = (SITE / "UPLIFT-PLAN.md").read_text(encoding="utf-8")
    spec = plan[plan.index("## 2. "):plan.index("## 6. ")]
    preamble = plan[plan.index("### 7.0"):plan.index("### WP-01")]
    packages = {}
    for match in re.finditer(r"^### WP-(\d\d)(a–d)?:.*?(?=^### |^## |\Z)", plan, re.S | re.M):
        if match[2]:
            for letter in "abcd":
                packages[match[1] + letter] = (match[0] + f"\nDo only the prompt for part '{letter}' "
                                               "of this section. Other parts are separate tasks.")
        else:
            packages[match[1]] = match[0]
    return spec, preamble, packages


def pick_files(task):
    text, _ = ask([{"role": "system", "content": "Answer with a JSON array of file paths only."},
                   {"role": "user", "content": task + "\n\nFILES (bytes):\n" + tree() +
                    "\n\nWhich existing files must you read to do this task? At most 30 files and "
                    "260000 bytes in total. JSON array only."}], think=False, max_tokens=2000)
    match = re.search(r"\[.*\]", text, re.S)
    try:
        wanted = json.loads(match[0]) if match else []
    except ValueError:
        wanted = []
    shown, size = [], 0
    for path in wanted:
        if not isinstance(path, str):
            continue
        path = path.split(" (")[0].removeprefix("marketing-site/")
        target = SITE / path
        if ".." not in path and target.is_file() and not target.is_symlink() and size < 280000:
            body = target.read_text(encoding="utf-8", errors="replace")[:70000]
            size += len(body)
            shown.append(f"----- {path}\n{body}")
    return "\n".join(shown)


def candidate(ident, number, task, context, deadline, won, seed=None, near=None):
    messages = [{"role": "system", "content": SYSTEM},
                {"role": "user", "content": f"{task}\n\nFILE TREE (bytes):\n{tree()}\n\n"
                                            f"CURRENT FILES:\n{context}"}]
    files = {}
    if seed:  # continue from the closest failed candidate
        files = dict(seed["files"])
        current = "\n".join(f"----- {p}\n{t}" for p, t in files.items())[:220000]
        messages.append({"role": "assistant", "content": "I wrote the files below."})
        messages.append({"role": "user", "content": "YOUR PRESENT FILES:\n" + current +
                         "\n\nThe build still fails. Fix all errors.\nLOG:\n" + seed["log"]})
    for turn in range(10):
        if time.time() > deadline or won.is_set():
            return None
        reply, finish = ask(messages)
        problems = apply(files, reply)
        messages.append({"role": "assistant", "content": reply or "(empty)"})
        more = finish == "length" or reply.rstrip().endswith("=== MORE")
        if more:
            follow = "Continue with the next files only. Complete blocks only."
        else:
            if not files:
                follow = "No file block found. Answer with FILE or EDIT blocks."
            else:
                ok, log, diff = try_files(files)
                print(ident, "candidate", number, "turn", turn, "files", len(files),
                      "PASS" if ok and not problems else "fail", flush=True)
                if ok and not problems:
                    won.set()
                    return {"files": files, "diff": diff}
                note = f"--- {ident} candidate {number} turn {turn}\n{problems[:4]}\n{log[-1500:]}\n"
                print(note, flush=True)
                OUT.mkdir(exist_ok=True)
                FAILS.append(note)
                errors = re.search(r"- (\d+) errors?", log)
                if near is not None:
                    near.append({"score": int(errors[1]) if errors else 999, "files": dict(files), "log": log})
                follow = ("The build failed or some blocks did not apply. Fix it. Send only the "
                          "files that change (full FILE blocks for files you wrote before).\n"
                          + "\n".join(problems[:8]) + "\n\nLOG:\n" + log)
        if sum(len(m["content"]) for m in messages) > 330000:
            # Keep the context small: restart the talk with the present candidate files.
            current = "\n".join(f"----- {p}\n{t}" for p, t in files.items())[:200000]
            messages = [messages[0], {"role": "user", "content": f"{task}\n\nYOUR PRESENT FILES:\n{current}"}]
        messages.append({"role": "user", "content": follow})
    return None


REVIEW = """Review this change as a strict design director and code reviewer. Check the task's
acceptance items, EN/TR parity, invented claims, broken links, accessibility, responsive layout,
literal colors outside the token file, and weakened tests or validators. Fix every real problem
with FILE or EDIT blocks. If there is nothing to fix, answer only === DONE."""


def review(ident, task, result, deadline, rounds=2):
    files = dict(result["files"])
    for number in range(rounds):
        if time.time() > deadline:
            break
        shown = "\n".join(f"----- {p}\n{t}" for p, t in files.items())[:240000]
        reply, _ = ask([{"role": "system", "content": SYSTEM},
                        {"role": "user", "content": f"{task}\n\n{REVIEW}\n\nCHANGED FILES:\n{shown}"}])
        changed = dict(files)
        problems = apply(changed, reply)
        if changed == files:
            break
        ok, _, _ = try_files(changed)
        print(ident, "review", number, "PASS" if ok and not problems else "rejected", flush=True)
        if ok and not problems:
            files = changed
    return files


def commit(ident, diff):
    """Apply the change on the present HEAD (the other lane can have committed) and check it."""
    with SANDBOX:
        reset_tree()
        applied = subprocess.run(["git", "apply", "--3way", "--index", "-"], cwd=ROOT, input=diff,
                                 text=True, capture_output=True)
        good = applied.returncode == 0
        if good:
            good, log = verify()
            if not good:
                print(ident, "fails on new head", log[-800:], flush=True)
        else:
            print(ident, "conflict", applied.stderr[-400:], flush=True)
        if good and subprocess.run(["git", "diff", "--cached", "--quiet"], cwd=ROOT).returncode:
            git("commit", "-q", "-m", f"kaptan uplift: {ident} [skip ci]")
        else:
            good = False
            git("reset", "-q", "--hard", "HEAD")
        reset_tree()
    return good


def save(state, stamp):
    OUT.mkdir(exist_ok=True)
    STATE.write_text(json.dumps(state, indent=1) + "\n")
    (OUT / f"uplift-usage-{stamp}.json").write_text(json.dumps(USAGE) + "\n")
    (OUT / f"deepseek-usage-{stamp}.json").write_text(
        json.dumps({**DS_USAGE, "usd_at_peak_price": round(ds_cost(), 3)}) + "\n")
    (OUT / f"uplift-fail-{stamp}.log").write_text("".join(FAILS)[-200000:].replace(KEY or "\0", "***").replace(DS_KEY or "\0", "***"))
    with SANDBOX:
        git("add", "tools/kaptan-batch/out")
        git("commit", "-q", "-m", "kaptan uplift: durum [skip ci]", check=False)
        for _ in range(4):
            if (subprocess.run(["git", "pull", "-q", "--rebase"], cwd=ROOT).returncode == 0
                    and subprocess.run(["git", "push", "-q"], cwd=ROOT).returncode == 0):
                return
            subprocess.run(["git", "rebase", "--abort"], cwd=ROOT, capture_output=True)
            time.sleep(15)
        print("push failed", flush=True)


def run_package(ident, task, deadline, candidates):
    context = pick_files(task)
    won = threading.Event()
    near = []
    with futures.ThreadPoolExecutor(candidates, initializer=use, initargs=(provider(),)) as pool:
        results = list(pool.map(lambda n: candidate(ident, n, task, context, deadline, won,
                                                  near=near),
                                range(candidates)))
    passing = [r for r in results if r and r["diff"]]
    if not passing and near and time.time() < deadline - 900:
        seed = min(reversed(near), key=lambda r: r["score"])
        print(ident, "rescue from", seed["score"], "errors", flush=True)
        rescued = candidate(ident, 9, task, context, deadline, threading.Event(), seed=seed)
        passing = [rescued] if rescued and rescued["diff"] else []
    if not passing:
        return False
    best = passing[0]
    if len(passing) > 1:
        listing = "\n\n".join(f"### CHANGE {i}\n{r['diff'][:90000]}" for i, r in enumerate(passing))
        answer, _ = ask([{"role": "user", "content": f"{task}\n\n{listing}\n\nWhich change does the "
                          "task best and most completely, with the best visual design? "
                          "Answer with the number only."}], max_tokens=6000)
        number = re.findall(r"\d", answer)
        if number and int(number[-1]) < len(passing):
            best = passing[int(number[-1])]
    best["files"] = review(ident, task, best, deadline)
    ok, _, diff = try_files(best["files"])
    return ok and commit(ident, diff)


DEPS = {"04": ["03"], "05": ["03"], "10": ["05"], "11": [], "12": ["11"], "13": ["11"],
        "14a": ["13"], "14b": ["13"], "14c": ["13"], "14d": ["13"], "15": ["12"], "16": ["13"],
        "20": ["05"], "17": ["20"], "18": ["05"], "19": ["18"], "21": ["05"], "22": ["05"],
        "23": ["05"], "24": ["05"], "25": ["11"], "27": ["05"], "28": ["17"], "29": ["12"],
        "30": ["17", "18", "19", "14d"], "31": ["30", "28", "29"]}


def settled(state, ident):
    record = state["done"].get(ident)
    return record == "pass" or (record or 0) >= 2


def run_lanes(state, packages, head, deadline, config, stamp):
    lock, active, stopped = threading.Lock(), set(), []

    def lane(name):
        use(name)
        while time.time() < deadline - 600 and not stopped:
            with lock:
                open_ = [i for i in ORDER if i in packages and not settled(state, i)]
                if not open_:
                    return
                ready = [i for i in open_ if i not in active
                         and all(settled(state, d) for d in DEPS.get(i, []))]
                # Fewest attempts first: a second try does not block the others.
                ready.sort(key=lambda i: state["done"].get(i, 0))
                ident = ready[0] if ready else None
                if ident:
                    active.add(ident)
            if not ident:
                time.sleep(20)
                continue
            try:
                print("==== WP", ident, flush=True)
                print("==== provider", name, ident, flush=True)
                passed = run_package(f"WP-{ident}", head + packages[ident], deadline,
                                     config["candidates"] if name == "kaptan" else 2)
                with lock:
                    state["done"][ident] = "pass" if passed else state["done"].get(ident, 0) + 1
                    print("==== WP", ident, "->", state["done"][ident], flush=True)
                    save(state, stamp)
            except ProviderStop as error:
                print(error, flush=True)
                return
            except Stop as error:
                stopped.append(error)
            finally:
                with lock:
                    active.discard(ident)

    finished = threading.Event()

    def heartbeat():
        # Errors and token counts are readable on the branch while the run is still going.
        while not finished.wait(240):
            with lock:
                save(state, stamp)

    threading.Thread(target=heartbeat, daemon=True).start()
    names = ["kaptan"] * config.get("lanes", 2)
    if DS_KEY:
        names += ["deepseek"] * config.get("ds_lanes", 0)
    with futures.ThreadPoolExecutor(len(names)) as pool:
        for job in [pool.submit(lane, name) for name in names]:
            job.result()
    finished.set()
    if stopped:
        raise stopped[0]


def main():
    config = json.loads((HERE / "request.json").read_text())
    if not KEY:
        raise SystemExit("KAPTAN_API_KEY is not set.")
    deadline = time.time() + 60 * config["minutes"]
    stamp = f"{os.environ.get('GITHUB_RUN_ID', 'local')}-{os.environ.get('SHARD', '0')}"
    spec, preamble, packages = plan_parts()
    state = json.loads(STATE.read_text()) if STATE.exists() else {"done": {}, "polish": 0}
    if state.get("stop"):
        print("stopped earlier:", state["stop"])
        return
    ok, log = docker("npm install --no-audit --no-fund 2>&1 | tail -20", network="bridge")
    print("npm install", ok, flush=True)
    # Generated images need the network once, on the trusted tree.
    subprocess.run("npm run optimize:photos >/dev/null && npm run render:social-card >/dev/null",
                   shell=True, cwd=SITE, env={"PATH": os.environ["PATH"], "HOME": os.environ["HOME"]},
                   check=False)
    reset_tree()
    ok, log = verify()
    reset_tree()
    print("baseline", "PASS" if ok else "FAIL", flush=True)
    if not ok:
        print(log)
        raise SystemExit("The untouched site does not pass. Fix the check first.")
    head = f"{preamble}\n\nDESIGN SYSTEM v2 AND INFORMATION ARCHITECTURE:\n{spec}\n\nYOUR TASK:\n"
    try:
        run_lanes(state, packages, head, deadline, config, stamp)
        # Remaining budget: polish rounds, one page at a time, each verified.
        while time.time() < deadline - 600 and state["polish"] < config.get("polish", 80):
            page = POLISH[state["polish"] % len(POLISH)]
            task = (f"{head}Polish the page src/pages/{page}.astro and its Turkish pair to studio "
                    "quality with DS v2: hierarchy, rhythm, spacing, responsive layout at 390/768/1440, "
                    "contrast, focus, microcopy. Do not invent claims. Keep other pages unchanged.")
            print("==== polish", page, flush=True)
            run_package(f"polish {page} {state['polish']}", task, deadline, config["candidates"])
            state["polish"] += 1
            save(state, stamp)
    except Stop as error:
        state["stop"] = str(error)[:80]
    save(state, stamp)
    print("end", json.dumps(USAGE), state.get("stop", ""))


if __name__ == "__main__":
    main()
