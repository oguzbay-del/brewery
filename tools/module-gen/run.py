"""Write the purchasing and sales modules with Kaptan and DeepSeek (owner decision 2026-12-30).

A queue of small tasks. Each candidate writes files, a sandbox (docker, internal network, no
secrets) builds and tests them, errors go back to the model. Passing changes are committed to
this branch only. Nothing reaches main without review.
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
TEMP = Path(os.environ.get("RUNNER_TEMP", "/tmp")) / "modgen"
OUT = HERE / "out"
GROUP = int(os.environ.get("GROUP", "0"))  # 0: one runner does all tasks
STATE = OUT / (f"state-g{GROUP}.json" if GROUP else "state.json")
GROUPS = {1: ("s1", "s2", "s3", "s4", "d", "x", "w1", "w2", "w3", "w4", "wx"),
          2: ("s5", "s7", "s8", "s9", "f", "e", "w5", "w7", "w8", "w9", "we"),
          3: ("s6", "p", "c", "n", "k", "a", "r", "w6", "wp", "wc", "wn", "wk")}


def group_of(ident):
    key = ident.split("-")[0]
    return next((g for g, keys in GROUPS.items() if key in keys), 3)


def shared_done():
    """The results of all runners. Each runner writes only its own state file."""
    merged = {}
    for path in sorted(OUT.glob("state*.json")):
        try:
            done = json.loads(path.read_text())["done"]
        except (ValueError, KeyError, OSError):
            continue
        for ident, record in done.items():
            if record == "pass" or (merged.get(ident) != "pass" and record > merged.get(ident, 0)):
                merged[ident] = record
    return merged

spec = importlib.util.spec_from_file_location("lib", HERE / "agent_lib.py")
lib = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lib)
lib.DS_CAP_USD = 9.5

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
- A new table needs secure_workspace_table and composite foreign keys that start with workspace_id,
  or the catalog tests fail.

Rules of every API module. Copy sunucu/crates/api/src/devices.rs, which is correct:
- Routes are full paths: const WS: &str = "/v1/workspaces/{ws}"; format!("{WS}/name"), wrapped with
  crate::authenticated (and crate::idempotent or idempotent_if_keyed for creates).
- Each handler has #[utoipa::path(...)], takes State(state) and ctx: RequestContext, calls
  ctx.require(Permission) first.
- All database work runs in one transaction: let mut tx = ctx.begin(&state.db).await?; ... 
  tx.commit().await?. Never state.db.begin() and never query the pool directly: row security
  depends on ctx.begin.
- Audit rows only with db::append_audit (hash chain). Never INSERT INTO audit_log.
- The module exports pub const MODULE and is listed in modules.rs and lib.rs.
- No stubs: unreachable!, todo! and unimplemented! are refused."""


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
    return path.startswith(("sunucu/crates/api/", "sunucu/crates/db/", "sunucu/migrations/",
                            "web/src/", "belgeler/modul-")) and "-snapshots" not in path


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


def docker(image, tree, workdir, command, network="modgen", env=(), timeout=1800):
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


def rust(tree, command, network="modgen"):
    return docker("modgen-rust", tree, "sunucu", command, network, RUST_ENV)


def check(kind, tree, files):
    if kind == "server":
        tests = sorted({Path(p).stem for p in files if re.fullmatch(r"sunucu/crates/api/tests/\w+\.rs", p)})
        for path in files:
            match = re.fullmatch(r"sunucu/crates/api/src/(\w+)\.rs", path)
            if match and (tree / f"sunucu/crates/api/tests/{match[1]}.rs").is_file():
                tests.append(match[1])
        command = ("set -o pipefail; cargo fmt --all 2>&1 && "
                   "cargo clippy --offline -q -p db -p api --all-targets -- -D warnings 2>&1 | head -150 && "
                   "cargo test --offline -q -p db --test migrations --test catalog --test rls 2>&1 | tail -40")
        if tests:
            command += " && cargo test --offline -q -p api " + " ".join(
                f"--test {t}" for t in sorted(set(tests))) + " 2>&1 | tail -60"
        return rust(tree, command)
    changed = [p[4:] for p in files if p.startswith("web/")]
    listing = " ".join(f"'{p}'" for p in changed)
    folders = " ".join(sorted({f"'{os.path.dirname(p)}'" for p in changed}))
    command = (f"set -o pipefail; npx prettier --write {listing} >/dev/null && npm run -s typecheck 2>&1 | head -80 "
               f"&& npx eslint {listing} 2>&1 | head -60 && npm run -s check:css 2>&1 | tail -20 "
               f"&& npx vitest run --passWithNoTests {folders} 2>&1 | tail -60")
    return docker("node:22", tree, "web", command)


def gate(task, tree, files):
    """A green build is not enough: the task's files must exist and nothing may be gutted."""
    problems = []
    prompt, review = task["prompt"], "-review" in task["id"]
    for path, text in files.items():
        if re.search(r"^(<<<<<<< .*|=======|>>>>>>> .*)$", text, re.M):
            problems.append(f"{path}: it contains SEARCH/REPLACE marker lines")
        old = sh(["git", "show", f"HEAD:{path}"], cwd=tree)
        if old.returncode:
            continue
        if path.startswith("sunucu/migrations/") and path not in prompt:
            problems.append(f"{path}: do not change this existing migration")
            continue
        stat = sh(["git", "diff", "--numstat", "HEAD", "--", path], cwd=tree).stdout.split()
        removed = int(stat[1]) if len(stat) > 1 and stat[1].isdigit() else 0
        total = old.stdout.count("\n")
        test = "/tests/" in path or ".test." in path
        if (test and removed > 15) or (removed > 40 and removed > 0.15 * total):
            problems.append(f"{path}: you removed {removed} of {total} lines. Keep the existing code "
                            "and tests; change it with EDIT blocks.")
    for path, text in files.items():
        if re.fullmatch(r"sunucu/crates/api/src/\w+\.rs", path) and not path.endswith(("/lib.rs", "/modules.rs", "/authz.rs")):
            whole = (tree / path).read_text()
            for bad in ("unreachable!(", "todo!(", "unimplemented!(", "INSERT INTO audit_log", "state.db.begin()"):
                if bad in whole and not (tree / path).parent.name == "mcp":
                    problems.append(f"{path}: {bad} is not allowed")
            if "pub const MODULE" in whole:
                for need in (".begin(&state.db)", "db::append_audit", "#[utoipa::path", "/v1/workspaces/{ws}"):
                    if need not in whole:
                        problems.append(f"{path}: an API module must use {need}, as devices.rs does")
    for path in re.findall(r"sunucu/crates/api/src/\w+\.rs", prompt):
        if not review and "API module" in prompt and (tree / path).is_file() \
                and "pub const MODULE" not in (tree / path).read_text():
            problems.append(f"{path}: it must define pub const MODULE with its routes")
    if review:
        return problems
    for path in re.findall(r"sunucu/migrations/\d{4}_\w+\.sql|sunucu/crates/api/(?:src|tests)/\w+\.rs", prompt):
        target = tree / path
        if not target.is_file():
            problems.append(f"{path}: this file is required and is missing")
        elif "/tests/" in path and len(re.findall(r"#\[(?:sqlx|tokio)::test", target.read_text())) < 2:
            problems.append(f"{path}: write at least two real tests")
    for folder in re.findall(r"web/src/[\w/-]+/", prompt):
        if not list((tree / folder).rglob("*.tsx")) or not list((tree / folder).rglob("*.test.tsx")):
            problems.append(f"{folder}: screens and their vitest tests are required")
    return problems


def try_files(task, files):
    """Build the candidate on the present head. Returns (ok, log, diff)."""
    kind = task["kind"]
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
        if ok:
            refused = gate(task, tree, files)
            if refused:
                ok, log = False, "error: not accepted\n" + "\n".join(refused)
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
        names = sh(["git", "ls-files", "sunucu/crates/api", "sunucu/migrations", "web/src/kit",
                    "web/src/purchasing", "web/src/sales", "web/src/trade",
                    "web/src/packaging", "web/src/complaints", "web/src/planning", "web/src/service",
                    "web/src/checklists", "web/src/trade-export"]).stdout.split()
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
            ok, log, diff = try_files(task, files)
            print(task["id"], lib.provider(), "turn", turn, "PASS" if ok and not problems else "fail",
                  flush=True)
            if ok and not problems:
                won.set()
                return {"files": files, "diff": diff}
            FAILS.append(f"--- {task['id']} {lib.provider()} turn {turn}\n{problems[:4]}\n{log[-2000:]}\n")
            errors = len(re.findall(r"^error", log, re.M)) or 999
            near.append({"score": errors, "files": dict(files), "log": log})
            keep = OUT / "near" / f"{task['id']}.json"  # the closest failed try, to finish by hand
            keep.parent.mkdir(parents=True, exist_ok=True)
            if not keep.is_file() or errors <= json.loads(keep.read_text())["score"]:
                keep.write_text(json.dumps({"score": errors, "files": files, "log": log[-6000:]}))
            follow = ("The build failed or some blocks did not apply. Fix it. Send only the files "
                      "that change.\n" + "\n".join(problems[:8]) + "\n\nLOG:\n" + log)
        if sum(len(m["content"]) for m in messages) > 500000:
            current = "\n".join(f"----- {p}\n{t}" for p, t in files.items())[:220000]
            messages = [messages[0], {"role": "user", "content": f"TASK: {task['prompt']}\n\nYOUR PRESENT FILES:\n{current}"}]
        messages.append({"role": "user", "content": follow})
    return None


DONE = set()  # tasks that are committed; a second writer of the same task adds nothing


def commit(task, diff):
    with REPO:
        if task["id"] in DONE:
            return True
        applied = sh(["git", "apply", "--3way", "--index", "-"], input=diff)
        if applied.returncode:
            print(task["id"], "conflict", applied.stderr[-300:], flush=True)
            sh(["git", "reset", "-q", "--hard", "HEAD"])
            return False
        sh(["git", "commit", "-q", "-m", f"modgen: {task['id']} [skip ci]"])
        DONE.add(task["id"])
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


def replay(state):
    """Another runner changed the same lines. Apply our commits one by one on its head."""
    sh(["git", "fetch", "-q"])
    commits = sh(["git", "rev-list", "--reverse", "--no-merges", "@{u}..HEAD"]).stdout.split()
    subjects = {c: sh(["git", "log", "-1", "--format=%s", c]).stdout for c in commits}
    sh(["git", "reset", "-q", "--hard", "@{u}"])
    for commit_id in commits:
        if sh(["git", "cherry-pick", commit_id]).returncode == 0:
            continue
        sh(["git", "cherry-pick", "--abort"])
        ident = subjects[commit_id].removeprefix("modgen: ").split(" ")[0]
        if ident in state["done"]:
            state["done"][ident] = 0  # write it again on the new head
            print(ident, "lost in a merge conflict, queued again", flush=True)
    STATE.write_text(json.dumps(state, indent=1, sort_keys=True) + "\n")
    sh(["git", "add", "tools/module-gen/out"])
    sh(["git", "commit", "-q", "-m", "modgen: state [skip ci]"])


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
        sh(["git", "add", "tools/module-gen/out"])
        sh(["git", "commit", "-q", "-m", "modgen: state [skip ci]"])
        for attempt in range(6):
            pulled = sh(["git", "pull", "-q", "--rebase"]).returncode == 0
            if pulled and sh(["git", "push", "-q"]).returncode == 0:
                return
            if not pulled:
                sh(["git", "rebase", "--abort"])
                if attempt:
                    replay(state)
            time.sleep(10)
        print("push failed", flush=True)


def prepare():
    for name in ("cargo", "target"):
        (TEMP / name).mkdir(parents=True, exist_ok=True)
    for tree in TREES.values():
        sh(["git", "worktree", "add", "-q", "--detach", str(tree), "HEAD"], check=True)
    ok, log = docker("modgen-rust", TREES["server"], "sunucu", "cargo fetch 2>&1 | tail -5", "bridge", RUST_ENV)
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
        if not GROUP:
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
    stamp = f"{os.environ.get('GITHUB_RUN_ID', 'local')}-{os.environ.get('SHARD', '0')}-g{GROUP}"
    tasks = json.loads((HERE / "tasks.json").read_text())
    state = json.loads(STATE.read_text()) if STATE.exists() else {"done": {}, "round": 0}
    if GROUP:  # start from what the single runner did before
        for ident, record in shared_done().items():
            if group_of(ident) == GROUP:
                state["done"].setdefault(ident, record)
    prepare()
    lock, active = threading.Lock(), {}  # task id -> providers at work

    def record_of(ident):
        if ident in state["done"] or not GROUP or group_of(ident) == GROUP:
            return state["done"].get(ident)
        return shared_done().get(ident)

    def settled(ident):
        record = record_of(ident)
        return record == "pass" or (record or 0) >= 3

    def passed(ident):
        return record_of(ident) == "pass"

    by_id = {task["id"]: task for task in tasks}

    def waits_for_others(task):
        """True when a task can still start after another runner finishes something."""
        for dep in task["deps"]:
            if passed(dep) or settled(dep):
                continue
            if group_of(dep) != GROUP or waits_for_others(by_id[dep]):
                return True
        return False

    def pick(name):
        with lock:
            queue_ = tasks + [t for n in range(state["round"] + 1) for t in (extra_round(tasks, n) if n < state["round"] else [])]
            if GROUP:
                queue_ = [t for t in queue_ if group_of(t["id"]) == GROUP]
            open_ = [t for t in queue_ if not settled(t["id"]) and all(passed(d) for d in t["deps"])]
            ready = [t for t in open_ if t["id"] not in active]
            if not ready:  # few open tasks: the other provider races on the same task
                ready = [t for t in open_ if name not in active.get(t["id"], {name})]
            if not ready and not active and GROUP and any(
                    not settled(t["id"]) and waits_for_others(t) for t in queue_ if t["id"] in by_id):
                return None, False
            if not ready and not active and state["round"] < 5:
                state["round"] += 1
                return None, False
            ready.sort(key=lambda t: state["done"].get(t["id"], 0))
            if ready:
                active.setdefault(ready[0]["id"], set()).add(name)
                return ready[0], False
            return None, not active

    def lane(name):
        lib.use(name)
        while time.time() < deadline - 900:
            task, finished = pick(name)
            if finished:
                return
            if task is None:
                time.sleep(30)
                continue
            print("====", task["id"], name, flush=True)
            try:
                good = run_task(task, deadline, config.get(f"{name}_candidates", 2))
                with lock:
                    if good:
                        state["done"][task["id"]] = "pass"
                    elif state["done"].get(task["id"]) != "pass":
                        state["done"][task["id"]] = state["done"].get(task["id"], 0) + 1
            except lib.ProviderStop as error:
                print(error, flush=True)
                return
            except lib.Stop as error:
                print("kaptan stop", error, flush=True)
                return
            except Exception as error:  # one broken task must not end the lane
                print(task["id"], "runner error", type(error).__name__, str(error)[:300], flush=True)
                with lock:
                    if state["done"].get(task["id"]) != "pass":
                        state["done"][task["id"]] = state["done"].get(task["id"], 0) + 1
            finally:
                with lock:
                    active.get(task["id"], set()).discard(name)
                    if not active.get(task["id"]):
                        active.pop(task["id"], None)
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
