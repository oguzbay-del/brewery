"""Kaptan reviews the v2 module code on another branch (owner request, 2026-12-31).

The jobs read the files of `ref`. The outputs are encrypted and committed to this branch.
"""
import json
import subprocess

import run

ROLE = {
    "yetki": "Yalnız güvenlik: yetki (ctx.require, has_permission), çalışma alanı ayrımı, onay veya "
             "sınır atlama, eşzamanlılık (iki istek aynı anda), kişisel veri ve fiyat sızıntısı, "
             "denetim kaydı eksiği. Her bulguda somut istek sırasını yaz.",
    "dogruluk": "Yalnız doğruluk: yanlış hesap, birim dönüşümü, yuvarlama, durum geçişi, yeniden "
                "denemede çift kayıt, NULL ve boş durum hataları.",
    "test": run.LENSES["test"],
}


def jobs(config):
    source = run.WORK / "src"
    run.WORK.mkdir(parents=True, exist_ok=True)
    subprocess.run(["git", "worktree", "add", "-q", "--detach", str(source), config["ref"]],
                   cwd=run.ROOT, check=True)
    home, run.ROOT = run.ROOT, source
    run.AREAS = tuple(("kod", path, (".rs", ".sql", ".ts", ".tsx", ".swift"), 1)
                      for path in config["paths"])
    base = list({job["id"]: job for job in run.review_jobs()}.values())
    run.ROOT = home
    made = []
    for rank, (key, brief) in enumerate(ROLE.items()):
        for index, job in enumerate(base):
            made.append({**job, "id": job["id"].replace("inceleme/", f"v2-{key}/", 1),
                         "prio": rank * 1000 + index, "system": job["system"] + "\nBU TURDA " + brief})
    return made


HAVE = {"refractometer-unfermented", "refractometer-fermenting", "hydrometer-correct", "alcohol",
        "bottle-priming", "keg-priming", "keg-pressure", "dilution", "strike-temp",
        "infusion-temp", "infusion-amount", "gravity-convert", "carbonation"}

TOOL_SYSTEM = """You write the screen definition of one brewing calculator from its server handler and examples.
Return ONLY one JSON object, no prose and no code fence:
{"id": "<tool id>", "group": "<short group id>", "title_tr": "", "title_en": "",
 "help_tr": "one sentence", "help_en": "one sentence",
 "fields": [{"name": "<request property>", "kind": "number|select|checkbox|text|list",
   "unit": "unit of the value or null", "step": "0.1", "optional": false, "options": ["enum values"],
   "label_tr": "", "label_en": "", "option_labels_tr": {}, "option_labels_en": {},
   "items": [the same field objects, only for kind list]}],
 "results": [{"key": "<response property>", "label_tr": "", "label_en": "", "unit": null}]}
Rules: names and enum values must be exactly those the handler reads. Include every request field.
Turkish must be natural brewing Turkish. Do not invent fields. Do not write formulas."""


def tool_jobs(config):
    def show(path):
        return subprocess.run(["git", "show", config["ref"] + ":" + path], cwd=run.ROOT,
                              capture_output=True, text=True, check=True).stdout

    spec = json.loads(show("sozlesme/openapi/openapi.json"))
    names = subprocess.run(["git", "ls-tree", "--name-only", config["ref"], "sunucu/crates/api/src/"],
                           cwd=run.ROOT, capture_output=True, text=True, check=True).stdout.split()
    sources = [show(n) for n in names if n.split("/")[-1].startswith("tools") and n.endswith(".rs")]
    made = []
    for path, item in spec["paths"].items():
        name = path.split("/tools/")[-1] if "/tools/" in path else ""
        post = item.get("post")
        if not name or "/" in name or name in HAVE or not post:
            continue
        marker = "pub async fn tool_" + name.replace("-", "_") + "("
        handler = ""
        for source in sources:
            start = source.find(marker)
            if start >= 0:
                end = source.find("#[utoipa::path", start)
                handler = source[start:end if end > 0 else start + 9000][:12000]
                break
        examples = {
            "request": post.get("requestBody", {}).get("content", {})
            .get("application/json", {}).get("example"),
            "response": post.get("responses", {}).get("200", {}).get("content", {})
            .get("application/json", {}).get("example"),
        }
        made.append({"id": "arac/" + name, "ext": "json", "prio": len(made), "system": TOOL_SYSTEM,
                     "user": "Tool id: " + name + "\nSummary: " + str(post.get("summary"))
                     + "\nExamples: " + json.dumps(examples, ensure_ascii=False)[:4000]
                     + "\n\nThe server handler reads the request fields like this:\n" + handler})
    return made


DRAFT_SYSTEM = """You are a senior SwiftUI developer. You get one issue and one Swift file.
If the file needs no change for the issue, answer only NOCHANGE.
Else answer with the changes: for each, a short Turkish line, then the complete new version of
the changed function or view in a code block. Do not invent API fields or types that you do not
see. Keep each file under 500 lines. Do not add features that the issue does not ask for."""

ISSUES = {
    "2311": "Purchasing screens: (1) show an error when the price list or document list of a supplier "
            "does not load, today an empty list shows. (2) do not show an item id when the item name "
            "is not available. (3) lists stop at 10 pages of 100 records: show that there are more, or "
            "load on demand. (4) a cleared payment term or exchange rate keeps the old value in forms.",
    "2324": "Add: unit conversions of a purchase item; link from a purchase item to an ingredient; "
            "link from a finished product to a recipe.",
}


def draft_jobs(source):
    made = []
    files = sorted(source.glob("ios/Demleme/Purchasing/**/*.swift")) + \
        sorted(source.glob("ios/Demleme/Trade/**/*.swift"))
    for number, text in ISSUES.items():
        for path in files:
            name = str(path.relative_to(source))
            made.append({"id": f"taslak/{number}/" + name.replace("/", "__"), "ext": "md",
                         "system": DRAFT_SYSTEM,
                         "user": f"Issue #{number}: {text}\n\nFile: {name}\n\n"
                                 + path.read_text(errors="replace")[:30000]})
    return made


def queue_jobs(config):
    source = run.WORK / "src"
    run.WORK.mkdir(parents=True, exist_ok=True)
    subprocess.run(["git", "worktree", "add", "-q", "--detach", str(source), config["ref"]],
                   cwd=run.ROOT, check=True)
    home, run.ROOT = run.ROOT, source
    drafts = draft_jobs(source)
    areas = (("sunucu", "sunucu/crates", (".rs",), 1), ("web", "web/src", (".tsx", ".ts"), 2),
             ("ios", "ios/Demleme", (".swift",), 3), ("db", "sunucu/migrations", (".sql",), 4))
    run.AREAS = areas
    base = list({job["id"]: job for job in run.review_jobs()}.values())
    run.ROOT = home
    lenses = dict(ROLE)
    lenses.update({key: run.LENSES[key] for key in ("erisilebilirlik", "ux", "performans")})
    order = {"sunucu": 0, "db": 1, "web": 2, "ios": 3}
    made = list(drafts)
    for key, brief in lenses.items():
        for job in sorted(base, key=lambda j: order[j["area"]]):
            if key in ("erisilebilirlik", "ux") and job["area"] not in ("web", "ios"):
                continue
            made.append({**job, "id": job["id"].replace("inceleme/", f"genel-{key}/", 1),
                         "system": job["system"] + "\nBU TURDA " + brief})
    for rank, job in enumerate(made):
        job["prio"] = rank
    return made


def main():
    config = json.loads((run.HERE / "request.json").read_text())
    run.OUT.mkdir(parents=True, exist_ok=True)
    batch = run.Batch(config)
    if not batch.key:
        raise SystemExit("KAPTAN_API_KEY is not set.")
    skip = set()
    for done in (run.HERE / "out").glob("done-*.txt"):
        skip |= set(done.read_text().split())
    for job in {"tools": tool_jobs, "queue": queue_jobs}.get(config["phase"], jobs)(config):
        if job["id"] not in skip:
            batch.add(job)
    print("queued", batch.queue.qsize(), flush=True)
    threads = [run.threading.Thread(target=batch.work, daemon=True) for _ in range(config["workers"])]
    for thread in threads:
        thread.start()
    last = run.time.time()
    while any(thread.is_alive() for thread in threads):
        run.time.sleep(5)
        if run.time.time() - last > 420:
            batch.flush()
            last = run.time.time()
    batch.flush(final=True)


if __name__ == "__main__":
    main()
