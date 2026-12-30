"""Write #2285 (support panel) and #2286 (uncalled engine calculations) with DeepSeek.

Temporary copy of tools/module-gen (owner decision 2026-12-30). A queue of small tasks. Each
candidate writes files, a sandbox (docker, internal network, no secrets) builds and tests them,
errors go back to the model. Passing changes are committed to this branch only. Nothing reaches
main without review.
"""
import concurrent.futures as futures
import importlib.util
import json
import os
import re
import subprocess
import threading
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
TEMP = Path(os.environ.get("RUNNER_TEMP", "/tmp")) / "issuegen"
OUT = HERE / "out"
STATE = OUT / "state.json"

spec = importlib.util.spec_from_file_location("lib", HERE / "agent_lib.py")
lib = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lib)
lib.DS_CAP_USD = 2.0

TREES = {"server": TEMP / "wt-server", "web": TEMP / "wt-web"}
LOCKS = {"server": threading.Lock(), "web": threading.Lock()}
REPO = threading.Lock()  # the checkout that commits and pushes
FAILS = []

SYSTEM = """You are a senior Rust (axum, sqlx, PostgreSQL) and React (TypeScript) engineer on the
GRISTORA repository. Paths are relative to the repository root. You cannot run commands or add
dependencies; a machine formats, builds, lints (warnings are errors) and tests your files.
Write files with these blocks only:
=== FILE: path/from/repo/root
full content
=== END
For a large existing file use:
=== EDIT: path/from/repo/root
<<<<<<< SEARCH
exact present lines (they occur one time)
=======
new lines
>>>>>>> REPLACE
=== END
If your answer cannot hold all files, finish complete blocks and write the last line === MORE.
When all work is in your blocks, write the last line === DONE.
Never leave <<<<<<<, ======= or >>>>>>> lines inside a file.

Facts of this repository (they caused most failed builds):
- sqlx 0.9: sqlx::query takes a &'static str. For a built string use
  sqlx::query(sqlx::AssertSqlSafe(sql)); values are always bound parameters.
- Pass the executor as &mut *tx, not &mut tx.
- Time is chrono::DateTime<Utc> and chrono::NaiveDate. The time crate types do not decode here.
- rust_decimal is not available. Select quantities as col::float8. Keep money arithmetic in SQL,
  select money as col::text, return it as a string. Bind numbers and cast with $1::numeric.
- There is no From<f64> for i64. Count in SQL as ::bigint.
- Clippy runs pedantic lints: take &T for an argument that you do not consume; no unused variables.
- Test helper support::send returns Reply { status, headers, body: serde_json::Value }. It has no
  Display; print reply.body.
- Do not add a database migration or a table. Do not edit lib.rs, modules.rs or tools.rs.
- The API does not calculate. A tool endpoint follows sunucu/crates/api/src/tools.rs exactly:
  use crate::tools::{read, run, Reader, parse_enum, spec::CALC, ...}, one
  POST /v1/workspaces/{ws}/tools/<name> route per engine RPC, operation_id "tool_<name>",
  a utoipa::path doc with a request example and a response example, one file_op row per
  operation in OPERATIONS and every handler in the OpenApi paths list. Enum fields use
  lower-case names. Read engine messages from sozlesme/proto/engine/v1/*.proto and the field
  limits from the engine code. The API tests run a real engine in process: assert real numbers
  only from values you can derive; otherwise assert the shape, the sign and the order.
- A tool test file starts exactly like this. There is no support::pool function:
  #![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]
  mod domain;
  mod support;
  use axum::http::StatusCode;
  use domain::{post, world};
  use serde_json::json;
  use sqlx::PgPool;
  #[sqlx::test(migrator = "db::MIGRATOR")]
  async fn name(pool: PgPool) {
      let w = world(&pool).await;
      let r = post(&w, "/tools/<name>", json!({...})).await;
      assert_eq!(r.status, StatusCode::OK, "{}", r.body);
  }
- Write number literals of 5 or more digits with separators (10_000.0).
- A web screen uses only the Kit (web/src/kit) and kit/Elements. ESLint bans native controls,
  lists, tables and headings. No literal colors. All user text is in one typed TR/EN catalog."""


def sh(args, cwd=ROOT, check=False, **kw):
    return subprocess.run(args, cwd=cwd, check=check, capture_output=True, text=True, **kw)


def head():
    with REPO:
        return sh(["git", "rev-parse", "HEAD"], check=True).stdout.strip()


def allowed(path):
    parts = path.split("/")
    if not re.fullmatch(r"[A-Za-z0-9_./-]+", path) or any(p in ("", ".", "..") for p in parts):
        return False
    if path.endswith(("Cargo.toml", "Cargo.lock", "CLAUDE.md", "package.json", "package-lock.json")):
        return False
    return path.startswith(("sunucu/crates/api/src/tools_", "sunucu/crates/api/tests/tools_",
                            "web/src/support/")) and "-snapshots" not in path


def apply(files, reply, tree):
    problems = []
    for kind, path, body in lib.BLOCK.findall(reply):
        if not allowed(path):
            problems.append(f"{path}: this path is not writable")
            continue
        if kind == "FILE":
            files[path] = body
            continue
        text = files.get(path)
        if text is None:
            target = tree / path
            text = target.read_text(encoding="utf-8") if target.is_file() else ""
        for search, replace in lib.PAIR.findall(body):
            if text.count(search) != 1:
                problems.append(f"{path}: SEARCH found {text.count(search)} times: {search[:200]}")
            else:
                text = text.replace(search, replace, 1)
        files[path] = text
    return problems


def docker(image, tree, workdir, command, network="issuegen", env=(), timeout=1800):
    args = ["docker", "run", "--rm", "--network", network, "--user", f"{os.getuid()}:{os.getgid()}",
            "-e", "HOME=/tmp", "-v", f"{tree}:/repo", "-v", f"{TEMP}/cargo:/cargo",
            "-v", f"{TEMP}/target:/target", "-w", f"/repo/{workdir}"]
    for item in env:
        args += ["-e", item]
    try:
        done = sh(args + [image, "bash", "-c", command], timeout=timeout)
    except subprocess.TimeoutExpired:
        return False, "timeout"
    return done.returncode == 0, (done.stdout + done.stderr)[-9000:]


RUST_ENV = ("CARGO_HOME=/cargo", "CARGO_TARGET_DIR=/target", "CARGO_PROFILE_DEV_DEBUG=0",
            "SQLX_OFFLINE=true", "DATABASE_URL=postgres://demleme:demleme-ci@pg:5432/demleme",
            "REDIS_URL=redis://redis:6379")


def rust(tree, command, network="issuegen"):
    return docker("issuegen-rust", tree, "sunucu", command, network, RUST_ENV)


def check(kind, tree, files):
    if kind == "server":
        tests = sorted({Path(p).stem for p in files if re.fullmatch(r"sunucu/crates/api/tests/\w+\.rs", p)})
        for path in files:
            match = re.fullmatch(r"sunucu/crates/api/src/(\w+)\.rs", path)
            if match and ((tree / f"sunucu/crates/api/tests/{match[1]}.rs").is_file()
                          or f"sunucu/crates/api/tests/{match[1]}.rs" in files):
                tests.append(match[1])
        command = ("set -o pipefail; cargo fmt --all 2>&1 && "
                   "cargo clippy --offline -q -p db -p api --all-targets -- -D warnings 2>&1 | head -150 && "
                   "cargo test --offline -q -p api --lib 2>&1 | tail -40")
        if tests:
            command += " && cargo test --offline -q -p api " + " ".join(
                f"--test {t}" for t in sorted(set(tests))) + " 2>&1 | tail -60"
        return rust(tree, command)
    changed = [p[4:] for p in files if p.startswith("web/")]
    listing = " ".join(f"'{p}'" for p in changed)
    folders = " ".join(sorted({f"'{os.path.dirname(p)}'" for p in changed}))
    command = (f"set -o pipefail; npx prettier --write {listing} >/dev/null && npm run -s typecheck 2>&1 | head -80 "
               f"&& npx eslint {listing} 2>&1 | head -60 && npm run -s check:css 2>&1 | tail -20 "
               f"&& npx vitest run --passWithNoTests {folders} 2>&1 | tail -60 "
               "&& npm run -s build:support 2>&1 | tail -20")
    return docker("node:22", tree, "web", command)


def try_files(kind, files):
    """Build the candidate on the present head. Returns (ok, log, diff)."""
    tree = TREES[kind]
    with LOCKS[kind]:
        sha = head()
        sh(["git", "reset", "-q", "--hard"], cwd=tree)
        sh(["git", "clean", "-qfd"], cwd=tree)
        sh(["git", "checkout", "-q", "-f", "--detach", sha], cwd=tree, check=True)
        for path, text in files.items():
            target = tree / path
            if target.is_symlink() or not str(target.resolve()).startswith(str(tree.resolve())):
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(text, encoding="utf-8")
        ok, log = check(kind, tree, files)
        diff = ""
        if ok:
            sh(["git", "add", "-A"], cwd=tree)
            diff = sh(["git", "diff", "--cached"], cwd=tree).stdout
    return ok, log, diff


def context_of(task):
    tree = ROOT
    shown = []
    with REPO:
        for path in task["context"]:
            target = tree / path
            if target.is_file():
                shown.append(f"----- {path}\n{target.read_text(encoding='utf-8')[:60000]}")
        names = sh(["git", "ls-files", "sunucu/crates/api", "sozlesme/proto", "web/src/kit",
                    "web/src/support", "web/src/api"]).stdout.split()
    listing = "\n".join(n for n in names if task["kind"] == "web" or "web/" not in n)
    return f"FILES IN THE REPOSITORY:\n{listing}\n\nCURRENT FILES:\n" + "\n".join(shown)


def candidate(task, context, deadline, won, near, seed=None):
    kind = task["kind"]
    review = task["id"].rsplit("-", 1)[-1].startswith("review")
    messages = [{"role": "system", "content": SYSTEM},
                {"role": "user", "content": f"TASK {task['id']}: {task['prompt']}\n\n{context}"}]
    files = {}
    if seed:
        files = dict(seed["files"])
        current = "\n".join(f"----- {p}\n{t}" for p, t in files.items())[:220000]
        messages += [{"role": "assistant", "content": "I wrote the files below."},
                     {"role": "user", "content": f"YOUR PRESENT FILES:\n{current}\n\nThe build still "
                                                 f"fails. Fix all errors.\nLOG:\n{seed['log']}"}]
    for turn in range(10):
        if time.time() > deadline or won.is_set():
            return None
        reply, finish = lib.ask(messages)
        problems = apply(files, reply, TREES[kind])
        messages.append({"role": "assistant", "content": reply or "(empty)"})
        if finish == "length" or reply.rstrip().endswith("=== MORE"):
            follow = "Continue with the next files only. Complete blocks only."
        elif not files:
            if review and "=== DONE" in reply:
                won.set()
                return {"files": {}, "diff": ""}
            follow = "No file block found. Answer with FILE or EDIT blocks."
        else:
            ok, log, diff = try_files(kind, files)
            print(task["id"], lib.provider(), "turn", turn, "PASS" if ok and not problems else "fail",
                  flush=True)
            if ok and not problems:
                won.set()
                return {"files": files, "diff": diff}
            FAILS.append(f"--- {task['id']} {lib.provider()} turn {turn}\n{problems[:4]}\n{log[-2000:]}\n")
            errors = len(re.findall(r"^error", log, re.M)) or 999
            near.append({"score": errors, "files": dict(files), "log": log})
            follow = ("The build failed or some blocks did not apply. Fix it. Send only the files "
                      "that change.\n" + "\n".join(problems[:8]) + "\n\nLOG:\n" + log)
        if sum(len(m["content"]) for m in messages) > 500000:
            current = "\n".join(f"----- {p}\n{t}" for p, t in files.items())[:220000]
            messages = [messages[0], {"role": "user", "content": f"TASK: {task['prompt']}\n\nYOUR PRESENT FILES:\n{current}"}]
        messages.append({"role": "user", "content": follow})
    return None


def commit(task, diff):
    with REPO:
        applied = sh(["git", "apply", "--3way", "--index", "-"], input=diff)
        if applied.returncode:
            print(task["id"], "conflict", applied.stderr[-300:], flush=True)
            sh(["git", "reset", "-q", "--hard", "HEAD"])
            return False
        sh(["git", "commit", "-q", "-m", f"issuegen: {task['id']} [skip ci]"])
    return True


def generate_contract():
    """After a server change: OpenAPI, TypeScript types and catalogs for the web tasks."""
    tree = TREES["server"]
    with LOCKS["server"]:
        sh(["git", "reset", "-q", "--hard"], cwd=tree)
        sh(["git", "checkout", "-q", "-f", "--detach", head()], cwd=tree, check=True)
        ok, log = rust(tree, "cargo run --offline -q -p api --bin gen-openapi 2>&1 | tail -20")
        if ok:
            ok, log = docker("node:22", tree, "sozlesme/istemci/typescript", "npm run -s gen 2>&1 | tail -20")
        if not ok:
            FAILS.append(f"--- contract generation\n{log[-1500:]}\n")
            return
        for script in ("sozlesme/katalog/uret.py", "sozlesme/yardim/uret.py"):
            sh(["python3", "-I", script], cwd=tree)
        sh(["git", "add", "-A", "sozlesme"], cwd=tree)
        diff = sh(["git", "diff", "--cached"], cwd=tree).stdout
    if diff:
        commit({"id": "contract"}, diff)


def run_task(task, deadline, candidates):
    context = context_of(task)
    won, near = threading.Event(), []
    with futures.ThreadPoolExecutor(candidates, initializer=lib.use, initargs=(lib.provider(),)) as pool:
        results = list(pool.map(lambda _: candidate(task, context, deadline, won, near), range(candidates)))
    passing = [r for r in results if r]
    if not passing and near and time.time() < deadline - 900:
        seed = min(reversed(near), key=lambda r: r["score"])
        rescued = candidate(task, context, deadline, threading.Event(), [], seed=seed)
        passing = [rescued] if rescued else []
    if not passing:
        return False
    best = passing[0]
    if best["diff"] and not commit(task, best["diff"]):
        return False
    if best["diff"] and task["kind"] == "server":
        generate_contract()
    return True


def save(state, stamp):
    with REPO:
        OUT.mkdir(exist_ok=True)
        STATE.write_text(json.dumps(state, indent=1, sort_keys=True) + "\n")
        usage = {"kaptan": lib.USAGE, "deepseek": lib.DS_USAGE, "deepseek_usd": round(lib.ds_cost(), 3)}
        (OUT / f"usage-{stamp}.json").write_text(json.dumps(usage) + "\n")
        text = "".join(FAILS)[-200000:]
        for key in (lib.KEY, lib.DS_KEY):
            if key:
                text = text.replace(key, "***")
        (OUT / f"fail-{stamp}.log").write_text(text)
        sh(["git", "add", "tools/issue-gen/out"])
        sh(["git", "commit", "-q", "-m", "issuegen: state [skip ci]"])
        for _ in range(4):
            if sh(["git", "pull", "-q", "--rebase"]).returncode == 0 and sh(["git", "push", "-q"]).returncode == 0:
                return
            sh(["git", "rebase", "--abort"])
            time.sleep(15)
        print("push failed", flush=True)


def prepare():
    for name in ("cargo", "target"):
        (TEMP / name).mkdir(parents=True, exist_ok=True)
    for tree in TREES.values():
        sh(["git", "worktree", "add", "-q", "--detach", str(tree), "HEAD"], check=True)
    ok, log = docker("issuegen-rust", TREES["server"], "sunucu", "cargo fetch 2>&1 | tail -5", "bridge", RUST_ENV)
    print("cargo fetch", ok, log[-300:], flush=True)
    for folder in ("sozlesme/istemci/typescript", "web"):
        ok, log = docker("node:22", TREES["web"], folder, "npm ci --no-audit --no-fund 2>&1 | tail -5", "bridge")
        print("npm ci", folder, ok, flush=True)
    ok, log = docker("node:22", TREES["server"], "sozlesme/istemci/typescript",
                     "npm ci --no-audit --no-fund 2>&1 | tail -5", "bridge")
    ok, log = rust(TREES["server"], "cargo clippy --offline -q -p db -p api --all-targets -- -D warnings 2>&1 | tail -30 "
                                    "&& cargo test --offline -q -p db --test migrations --test catalog 2>&1 | tail -30")
    print("baseline server", "PASS" if ok else "FAIL", flush=True)
    if not ok:
        print(log)
        raise SystemExit("The untouched server does not pass in the sandbox.")


def extra_round(tasks, number):
    """The queue is empty: more review and test rounds, one lens at a time."""
    lenses = ["security and authorization holes", "missing tests for edge cases and concurrency",
              "database indexes, query cost and pagination", "error messages, TR/EN texts and accessibility",
              "code duplication and simplification without behaviour change"]
    reviews = [t for t in tasks if t["id"].endswith("-review")]
    return [{**t, "id": f"{t['id']}{number + 2}", "deps": [],
             "prompt": t["prompt"] + f" In this round look only at: {lenses[number % len(lenses)]}."}
            for t in reviews]


def main():
    config = json.loads((HERE / "request.json").read_text())
    deadline = time.time() + 60 * config["minutes"]
    stamp = f"{os.environ.get('GITHUB_RUN_ID', 'local')}-{os.environ.get('SHARD', '0')}"
    tasks = json.loads((HERE / "tasks.json").read_text())
    state = json.loads(STATE.read_text()) if STATE.exists() else {"done": {}, "round": 0}
    prepare()
    lock, active = threading.Lock(), set()

    def settled(ident):
        record = state["done"].get(ident)
        return record == "pass" or (record or 0) >= 3

    def passed(ident):
        return state["done"].get(ident) == "pass"

    def pick():
        with lock:
            queue_ = tasks + [t for n in range(state["round"] + 1) for t in (extra_round(tasks, n) if n < state["round"] else [])]
            ready = [t for t in queue_ if not settled(t["id"]) and t["id"] not in active
                     and all(passed(d) for d in t["deps"])]
            if not ready and not active and state["round"] < 0:
                state["round"] += 1
                return None, False
            ready.sort(key=lambda t: state["done"].get(t["id"], 0))
            if ready:
                active.add(ready[0]["id"])
                return ready[0], False
            return None, not active

    def lane(name):
        lib.use(name)
        while time.time() < deadline - 900:
            task, finished = pick()
            if finished:
                return
            if task is None:
                time.sleep(30)
                continue
            print("====", task["id"], name, flush=True)
            try:
                good = run_task(task, deadline, config.get(f"{name}_candidates", 2))
                with lock:
                    state["done"][task["id"]] = "pass" if good else state["done"].get(task["id"], 0) + 1
            except lib.ProviderStop as error:
                print(error, flush=True)
                return
            except lib.Stop as error:
                print("kaptan stop", error, flush=True)
                return
            except Exception as error:  # one broken task must not end the lane
                print(task["id"], "runner error", type(error).__name__, str(error)[:300], flush=True)
                with lock:
                    state["done"][task["id"]] = state["done"].get(task["id"], 0) + 1
            finally:
                with lock:
                    active.discard(task["id"])
            with lock:
                save(state, stamp)

    stop = threading.Event()

    def heartbeat():
        while not stop.wait(300):
            with lock:
                save(state, stamp)

    threading.Thread(target=heartbeat, daemon=True).start()
    names = ["deepseek"] * config["ds_lanes"] if lib.DS_KEY else []
    names += ["kaptan"] * config["kaptan_lanes"] if lib.KEY else []
    with futures.ThreadPoolExecutor(len(names)) as pool:
        for job in [pool.submit(lane, n) for n in names]:
            job.result()
    stop.set()
    save(state, stamp)


if __name__ == "__main__":
    main()
