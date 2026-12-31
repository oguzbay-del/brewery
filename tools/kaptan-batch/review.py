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


def main():
    config = json.loads((run.HERE / "request.json").read_text())
    run.OUT.mkdir(parents=True, exist_ok=True)
    batch = run.Batch(config)
    if not batch.key:
        raise SystemExit("KAPTAN_API_KEY is not set.")
    skip = set()
    for done in (run.HERE / "out").glob("done-*.txt"):
        skip |= set(done.read_text().split())
    for job in jobs(config):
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
