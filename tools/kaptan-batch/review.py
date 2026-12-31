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

TOOL_SYSTEM = """You write the screen definition of one brewing calculator from its API schema.
Return ONLY one JSON object, no prose and no code fence:
{"id": "<tool id>", "group": "<short group id>", "title_tr": "", "title_en": "",
 "help_tr": "one sentence", "help_en": "one sentence",
 "fields": [{"name": "<request property>", "kind": "number|select|checkbox|text|list",
   "unit": "unit of the value or null", "step": "0.1", "optional": false, "options": ["enum values"],
   "label_tr": "", "label_en": "", "option_labels_tr": {}, "option_labels_en": {},
   "items": [the same field objects, only for kind list]}],
 "results": [{"key": "<response property>", "label_tr": "", "label_en": "", "unit": null}]}
Rules: names and enum values must be exactly those of the schema. Include every request property.
Turkish must be natural brewing Turkish. Do not invent fields. Do not write formulas."""


def resolve(spec, node, depth=0):
    if isinstance(node, dict):
        if "$ref" in node and depth < 5:
            return resolve(spec, spec["components"]["schemas"][node["$ref"].split("/")[-1]], depth + 1)
        return {key: resolve(spec, value, depth) for key, value in node.items() if key != "example"}
    if isinstance(node, list):
        return [resolve(spec, item, depth) for item in node]
    return node


def tool_jobs(config):
    text = subprocess.run(["git", "show", config["ref"] + ":sozlesme/openapi/openapi.json"],
                          cwd=run.ROOT, capture_output=True, text=True, check=True).stdout
    spec = json.loads(text)
    made = []
    for path, item in spec["paths"].items():
        name = path.split("/tools/")[-1] if "/tools/" in path else ""
        post = item.get("post")
        if not name or "/" in name or name in HAVE or not post:
            continue
        shape = {
            "summary": post.get("summary"), "description": post.get("description"),
            "request": resolve(spec, post.get("requestBody", {}).get("content", {})
                               .get("application/json", {}).get("schema", {})),
            "response": resolve(spec, post.get("responses", {}).get("200", {}).get("content", {})
                                .get("application/json", {}).get("schema", {})),
        }
        made.append({"id": "arac/" + name, "ext": "json", "prio": len(made), "system": TOOL_SYSTEM,
                     "user": "Tool id: " + name + "\n\n" + json.dumps(shape, ensure_ascii=False)[:30000]})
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
    for job in (tool_jobs if config["phase"] == "tools" else jobs)(config):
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
