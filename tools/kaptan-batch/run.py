"""Batch Kaptan jobs: design drafts, file reviews, marketing drafts (owner request, 2026-12-30).

Outputs are encrypted (openssl cms, cert.pem) before they reach the public repository.
The log shows job ids and token counts only. Product code is never changed.
"""
import itertools
import json
import os
import queue
import random
import re
import subprocess
import sys
import tarfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

ENDPOINT = "https://kaptanprod.isnet.net.tr/api/v1/inference/v1"
MODEL = "Qwen/Qwen4-35B-A3B-FP8"
ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
WORK = Path(os.environ.get("RUNNER_TEMP", "/tmp")) / "kaptan-batch"
OUT = WORK / "new"
MAX_TOKENS = 16000


def read(path, limit=None):
    text = (ROOT / path).read_text(encoding="utf-8", errors="replace")
    return text[:limit] if limit else text


def tracked(prefix, suffixes):
    names = subprocess.run(["git", "ls-files", prefix], cwd=ROOT, capture_output=True,
                           text=True, check=True).stdout.split()
    skip = re.compile(r"(test|spec|__snapshots__|\.d\.ts$|node_modules|Tests?/|/legal/)", re.I)
    return [n for n in names if n.endswith(suffixes) and not skip.search(n)]


# ---------------------------------------------------------------- design drafts

def screens():
    rows = []
    for line in read("belgeler/URUN-EKRAN-MATRISI.md").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) >= 4 and re.fullmatch(r"E\d\d", cells[0]):
            pane = cells[2].strip("`")
            rows.append((cells[0], cells[1], pane, cells[3], cells[-1][:700]))
    return rows


def panel(concept, pane):
    start = concept.find('id="%s"' % pane)
    if start < 0:
        return ""
    start = concept.rfind("<div", 0, start)
    depth = 0
    for match in re.finditer(r"<(/?)div\b[^>]*>", concept[start:]):
        depth += -1 if match.group(1) else 1
        if depth == 0:
            return concept[start:start + match.end()][:14000]
    return concept[start:start + 14000]


DESIGN_SYSTEM = """Sen kıdemli bir ürün tasarımcısısın. GRISTORA bira demleme uygulaması için
TEK DOSYALIK, kendi kendine yeten bir HTML tasarım taslağı üretirsin.
Kurallar:
- Yalnız HTML döndür: <!doctype html> ile başla, </html> ile bitir. Açıklama ve Markdown yok.
- Tüm CSS dosyanın içinde. Dış kaynak, CDN, web fontu, görsel URL'si ve JavaScript YOK.
- Verilen tasarım token'larını CSS değişkeni olarak kullan; açık ve koyu tema (prefers-color-scheme).
- Metinler Türkçe, gerçekçi örnek demleme verisi kullan; konsept panelindeki alanları koru.
- Yeni özellik uydurma; yalnız verilen ekranın kapsamı.
- Erişilebilir: yeterli kontrast, en az 44px dokunma hedefi, görünür odak.
- Kısa ve temiz yaz; çıktı 7000 token'ı geçmesin ve dosya mutlaka tamamlansın."""

VARIANTS = {
    "a": "Konsepte sadık, cilalı yorum: güçlü tipografi hiyerarşisi, bol nefes, kart düzeni.",
    "b": "Yoğun 'pro' yorum: tablo ve özet şeridi ağırlıklı, tek bakışta çok veri, sakin renk.",
    "c": "Demleme günü odaklı yorum: büyük rakamlar, tek birincil eylem, ıslak elle kullanım.",
}
PLATFORMS = {
    "web": "Web (React) masaüstü 1280px, sol koyu gruplu kenar çubuğu; 390px'te de bozulmasın.",
    "ios": "Native iOS (SwiftUI) görünümü: sayfada yan yana bir iPad çerçevesi ve bir iPhone "
           "çerçevesi; iOS navigasyon kalıpları (NavigationStack, sekme çubuğu, sheet).",
}
STATES = {
    "bos": "BOŞ durum (ilk kullanım; yönlendirici tek eylem).",
    "yukleniyor": "YÜKLENİYOR (iskelet) ve HATA durumlarını yan yana göster.",
    "koyu": "Zorla KOYU tema; demlik başında gece kullanımı için kontrast ayarlı.",
}
KIT = ("AlarmMark Button Callout Checkbox ComboBox DataTable DatePicker Dialog FieldGroup "
       "FormField Icon InspectorPanel Menu NumberField PageHeader Popover RadioGroup SearchField "
       "SegmentedControl SelectField StateView StatusBadge SummaryCard Tabs TextField Toggle "
       "Toolbar Tooltip")


def design_job(screen, platform, key, brief, prio, concept, tokens):
    code, name, pane, mode, note = screen
    user = (
        f"Ekran: {code} {name} (mod: {mode})\nPlatform: {PLATFORMS[platform]}\n"
        f"Bu taslağın yönü: {brief}\nWeb Kit bileşenleri: {KIT}\n"
        f"Mevcut durum notu: {note}\n\nTASARIM TOKENLARI:\n{tokens}\n\n"
        f"KONSEPT PANELİ (kapsam ve içerik referansı):\n{panel(concept, pane)}"
    )
    return {"id": f"tasarim/{platform}/{code}-{key}", "ext": "html", "prio": prio,
            "system": DESIGN_SYSTEM, "user": user, "refine": True}


def design_jobs():
    concept = read("arayuz/demleme-arayuz-konsepti.html")
    tokens = read("web/src/styles/tokens.css", 9000)
    jobs = []
    for screen in screens():
        for platform in PLATFORMS:
            for index, (key, brief) in enumerate(VARIANTS.items()):
                jobs.append(design_job(screen, platform, key, brief, 10 if index == 0 else 30,
                                       concept, tokens))
            for key, brief in STATES.items():
                jobs.append(design_job(screen, platform, key, brief, 60, concept, tokens))
    return jobs


# ---------------------------------------------------------------- file reviews

REVIEW_SYSTEM = """Sen titiz bir kod ve arayüz inceleyicisisin. Tek bir dosyayı inceler,
Türkçe ve kısa Markdown rapor yazarsın. Yalnız dosyada gördüğün şeyi yaz, uydurma; satır numarası ver.
Biçim:
## <dosya yolu>
Puan: görsel tutarlılık X/5, kod kalitesi X/5
### Görsel tutarlılık
- [P1|P2|P3] satır N: sorun. Öneri.
### Kod kalitesi
- [P1|P2|P3] satır N: sorun. Öneri.
Güvenlik sorunu görürsen ayrıca "### GÜVENLİK" başlığı aç. Bulgu yoksa "Bulgu yok" yaz.
En fazla 12 bulgu; önemsiz üslup yorumlarını atla."""

AREAS = (
    ("web", "web/src", (".tsx", ".ts", ".css"), 20),
    ("ios", "ios/Demleme", (".swift",), 22),
    ("site", "marketing-site/src", (".astro", ".css", ".ts"), 24),
    ("sunucu", "sunucu/crates", (".rs",), 45),
)


LENSES = {
    "erisilebilirlik": "Yalnız erişilebilirlik: VoiceOver/ekran okuyucu adları, odak sırası, "
                       "klavye, kontrast, dokunma hedefi, dinamik yazı boyutu, hareket azaltma.",
    "ux": "Yalnız kullanıcı deneyimi: boş/yükleniyor/hata/izin durumları, geri alma, onay, "
          "metin açıklığı (TR/EN), demleme günü ıslak elle kullanım.",
    "performans": "Yalnız performans ve güvenilirlik: gereksiz yeniden çizim/istek, sızıntı, "
                  "yarış durumu, iptal edilmeyen iş, büyük liste.",
    "test": "Yalnız test boşluğu: bu dosya için en değerli eksik testleri, adımları ve beklenen "
            "sonucu ile listele.",
}


def lens_jobs(reviews):
    jobs = []
    for offset, (key, brief) in enumerate(LENSES.items()):
        for job in reviews:
            jobs.append({**job, "id": job["id"].replace("inceleme/", f"inceleme-{key}/", 1),
                         "prio": 70 + offset * 2 + (1 if job["area"] == "sunucu" else 0),
                         "system": job["system"] + "\nBU TURDA " + brief})
    return jobs


EXTRA_VARIANTS = {
    "d": "Farklı bilgi mimarisi önerisi: aynı kapsam, yeni yerleşim; en sık eylem en üstte.",
    "e": "Veri görselleştirme ağırlıklı: satır içi SVG grafik, zaman çizelgesi, göstergeler.",
    "f": "Sade ve sessiz: tek sütun, kademeli açılım, yeni kullanıcıya uygun.",
}


def extra_design_jobs():
    concept = read("arayuz/demleme-arayuz-konsepti.html")
    tokens = read("web/src/styles/tokens.css", 9000)
    return [design_job(screen, platform, key, brief, 68, concept, tokens)
            for screen in screens() for platform in PLATFORMS
            for key, brief in EXTRA_VARIANTS.items()]


JUDGE_SYSTEM = """Sen ürün tasarımı jürisisin. Aynı ekranın üç taslağını (A, B, C) karşılaştır.
Türkçe, kısa Markdown: kazanan ve tek cümle neden; her taslaktan alınacak en iyi fikir;
uygulamaya geçmeden düzeltilecek en fazla 5 nokta."""


def review_jobs():
    jobs = []
    for area, prefix, suffixes, prio in AREAS:
        for path in tracked(prefix, suffixes):
            lines = [f"{n}\t{line}" for n, line in enumerate(read(path).splitlines(), 1)]
            chunks, size, current = [], 0, []
            for line in lines:
                if size + len(line) > 40000 and current:
                    chunks.append(current)
                    current, size = [], 0
                current.append(line[:2000])
                size += min(len(line), 2000) + 1
            chunks.append(current)
            for i, chunk in enumerate(chunks[:6], 1):
                suffix = f"-p{i}" if len(chunks) > 1 else ""
                jobs.append({
                    "id": f"inceleme/{area}/{path.replace('/', '__')}{suffix}", "ext": "md",
                    "prio": prio, "system": REVIEW_SYSTEM,
                    "user": f"Dosya: {path}\n\n" + "\n".join(chunk), "area": area,
                })
    return jobs


# ---------------------------------------------------------------- marketing drafts

SITE_SYSTEM = """Sen GRISTORA (bira demleme yazılımı) pazarlama sitesinin metin yazarı ve
tasarımcısısın. Hedef pazar ABD ve İngiltere öncelikli; ev demlemecisi ve küçük bira işletmesi.
Yalnız verilen kaynaklardaki özellikleri anlat. Müşteri yorumu, sayı, fiyat, ödül veya
entegrasyon UYDURMA; emin olmadığın yeri [DOĞRULANACAK] diye işaretle. Bunlar taslaktır."""

NEW_PAGES = {
    "demleme-gunu": "Demleme günü deneyimi", "tarif-tasarimi": "Tarif tasarımı",
    "su-kimyasi": "Su kimyası", "fermantasyon-takibi": "Fermantasyon takibi",
    "stok-ve-maliyet": "Stok ve parti maliyeti", "isletme-uretim": "İşletme üretim planlama",
    "lot-izlenebilirlik": "Lot izlenebilirliği", "beersmith-gecis": "BeerSmith'ten geçiş",
    "brewfather-alternatifi": "Brewfather alternatifi (adil karşılaştırma)",
    "ipad-ve-iphone": "iPad ve iPhone uygulaması", "veri-ve-gizlilik": "Verileriniz sizindir",
    "ilk-parti-rehberi": "İlk partini kaydetme rehberi", "hesap-motoru": "Hesaplar nasıl yapılır",
    "nanobrewery": "Nano bira işletmeleri", "kulupler": "Demleme kulüpleri",
    "sss-isletme": "İşletmeler için SSS",
}


def marketing_jobs():
    context = (read("marketing-site/DESIGN.md", 9000) + "\n" + read("marketing-site/TR-GLOSSARY.md")
               + "\n" + read("marketing-site/src/data/features.ts", 14000))
    css = read("tasarim-sistemi/tokens.css")
    pages = [(k, v, "") for k, v in NEW_PAGES.items()]
    for path in tracked("marketing-site/src/pages", (".astro",)):
        if "/tr/" in path or "[" in path or path.endswith("404.astro"):
            continue
        key = path.replace("marketing-site/src/pages/", "").replace(".astro", "").replace("/", "-")
        if key in ("privacy", "terms", "legal"):
            continue
        pages.append((key, f"Mevcut '{key}' sayfasının yenilenmesi", read(path, 12000)))
    jobs = []
    for index, (key, title, source) in enumerate(pages):
        base = f"Sayfa: {title} ({key})\n\nKAYNAKLAR:\n{context}\n\nMEVCUT SAYFA:\n{source}"
        for lang, label in (("tr", "Türkçe"), ("en", "US English")):
            jobs.append({
                "id": f"site/metin/{key}-{lang}", "ext": "md", "prio": 12, "system": SITE_SYSTEM,
                "user": base + f"\n\nBu sayfanın tam metnini {label} yaz (Markdown): SEO başlığı, "
                               "meta açıklaması, hero, 4-6 bölüm, SSS, eylem çağrısı. Sonunda "
                               "Türkçe 3 kısa iyileştirme önerisi.",
            })
            for variant, brief in (("1", "editoryal, fotoğraf alanlı"), ("2", "ürün ekranı odaklı")):
                jobs.append({
                    "id": f"site/sayfa/{key}-{lang}-{variant}", "ext": "html",
                    "prio": 35 if variant == "1" else 55, "refine": True,
                    "system": SITE_SYSTEM + "\n" + DESIGN_SYSTEM.split("Kurallar:")[1],
                    "user": base + f"\n\nTOKENLAR:\n{css}\n\nBu sayfanın {label} metinli, {brief} "
                                   "tek dosyalık duyarlı HTML taslağını üret. Fotoğraf yerine "
                                   "etiketli boş kutu kullan.",
                })
    return jobs


# ---------------------------------------------------------------- runner

REFINE_SYSTEM = DESIGN_SYSTEM + """
Sana bir taslak verilecek. İçinden sessizce eleştir (hiyerarşi, hizalama, boşluk, kontrast,
dar ekran taşması, uydurma içerik) ve DÜZELTİLMİŞ TAM HTML'i döndür."""


class Stop(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise Stop("redirect")


OPENER = urllib.request.build_opener(NoRedirect())


def call(key, messages, extra):
    body = {"model": MODEL, "messages": messages, "max_tokens": MAX_TOKENS, "stream": False, **extra}

    request = urllib.request.Request(
        ENDPOINT + "/chat/completions", data=json.dumps(body).encode(), method="POST",
        headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"})
    with OPENER.open(request, timeout=900) as response:
        data = json.loads(response.read(4_000_000))
    choice = data["choices"][0]
    return choice["message"].get("content") or "", choice.get("finish_reason"), data.get("usage") or {}


def clean(text, ext):
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()
    fence = re.match(r"^```[a-z]*\n(.*?)\n?```$", text, re.S)
    if fence:
        text = fence.group(1).strip()
    if ext == "html":
        start = text.lower().find("<!doctype")
        end = text.lower().rfind("</html>")
        if start >= 0 and end > start:
            return text[start:end + 7], True
        return text, False
    return text, True


class Gate:
    """Adaptive concurrency: fewer slots after a 429, one more after many successes."""

    def __init__(self, start, ceiling):
        self.limit, self.ceiling, self.active, self.good = start, ceiling, 0, 0
        self.cond = threading.Condition()
        self.cooled = 0.0

    def __enter__(self):
        with self.cond:
            while self.active >= self.limit:
                self.cond.wait(5)
            self.active += 1

    def __exit__(self, *exc):
        with self.cond:
            self.active -= 1
            self.cond.notify_all()

    def success(self):
        with self.cond:
            self.good += 1
            if self.good >= 3 * self.limit and self.limit < self.ceiling:
                self.limit, self.good = self.limit + 1, 0
                self.cond.notify_all()

    def throttle(self):
        with self.cond:
            self.good = 0
            if time.time() - self.cooled > 20:
                self.limit, self.cooled = max(1, self.limit - 1), time.time()


class Batch:
    def __init__(self, config):
        self.config = config
        self.key = os.environ.get("KAPTAN_API_KEY", "")
        self.queue = queue.PriorityQueue()
        self.order = itertools.count()
        self.lock = threading.Lock()
        self.stop = threading.Event()
        self.deadline = time.time() + 60 * config["minutes"]
        self.totals = {"prompt_tokens": 0, "completion_tokens": 0, "calls": 0, "ok": 0, "bad": 0}
        self.usage_log = []
        self.failures = 0
        self.chunk = 0
        self.pending = 0
        self.stop_reason = ""
        self.gate = Gate(config.get("start", 8), config["workers"])
        self.done = []
        self.finals = {}

    def add(self, job):
        self.queue.put((job["prio"], next(self.order), job))

    def halt(self, reason):
        with self.lock:
            self.stop_reason = self.stop_reason or reason
        self.stop.set()

    def request(self, job):
        extra = dict(self.config.get("extra") or {})
        extra.update(self.config.get("extra_" + job["ext"]) or {})
        extra.update(job.get("extra") or {})
        messages = [{"role": "system", "content": job["system"]},
                    {"role": "user", "content": job["user"]}]
        attempt = 0
        while not self.stop.is_set() and time.time() < self.deadline:
            try:
                with self.gate:
                    started = time.time()
                    text, finish, usage = call(self.key, messages, extra)
            except urllib.error.HTTPError as error:
                detail = error.read(300).decode("utf-8", "replace").replace(self.key, "***")
                if error.code in (401, 402, 403):
                    self.note(job, error=error.code, detail=detail)
                    self.halt(f"http {error.code}: key or quota")
                    return None
                if error.code == 429:
                    with self.lock:
                        self.totals["r429"] = self.totals.get("r429", 0) + 1
                    self.gate.throttle()
                    if re.search(r"quota|budget|balance|credit|spend", detail, re.I):
                        self.note(job, error=429, detail=detail)
                        self.halt("quota: " + detail[:120])
                        return None
                    time.sleep(2 + random.random() * 6)
                    continue
                attempt += 1
                if error.code in (500, 502, 503, 504) and attempt < 4:
                    time.sleep(15 * attempt)
                    continue
                self.note(job, error=error.code, detail=detail)
                return None
            except (urllib.error.URLError, TimeoutError, OSError, ValueError, KeyError, IndexError):
                attempt += 1
                if attempt < 4:
                    time.sleep(15 * attempt)
                    continue
                self.note(job, error="network")
                return None
            self.gate.success()
            self.note(job, finish=finish, usage=usage, seconds=round(time.time() - started, 1))
            return text, finish
        return None

    def note(self, job, **record):
        record["id"] = job["id"]
        with self.lock:
            self.usage_log.append(record)
            usage = record.get("usage") or {}
            self.totals["calls"] += 1
            for name in ("prompt_tokens", "completion_tokens"):
                self.totals[name] += usage.get(name) or 0
            print(job["id"], record.get("error", record.get("finish")), usage.get("prompt_tokens"),
                  usage.get("completion_tokens"), record.get("seconds"), flush=True)

    def work(self):
        while not self.stop.is_set() and time.time() < self.deadline:
            try:
                _, _, job = self.queue.get(timeout=5)
            except queue.Empty:
                with self.lock:
                    if self.pending == 0:
                        return
                continue
            with self.lock:
                self.pending += 1
            try:
                self.run_job(job)
            finally:
                with self.lock:
                    self.pending -= 1

    def run_job(self, job):
        result = self.request(job)
        if result is None and (self.stop.is_set() or time.time() >= self.deadline):
            return
        if result is None:
            with self.lock:
                self.failures += 1
                self.totals["bad"] += 1
                if self.failures >= 40:
                    self.stop_reason = "40 failures in a row"
                    self.stop.set()
            return
        if result[1] == "length" and job["ext"] == "html" and not job.get("extra"):
            self.add({**job, "extra": {"chat_template_kwargs": {"enable_thinking": False}}})
            return
        text, complete = clean(result[0], job["ext"])
        complete = complete and result[1] == "stop" and bool(text)
        name = job["id"] + ("" if complete else ".eksik") + "." + job["ext"]
        path = OUT / name
        with self.lock:
            self.failures = 0
            self.totals["ok" if complete else "bad"] += 1
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text, encoding="utf-8")
        if complete:
            with self.lock:
                self.done.append(job["id"])
        match = re.fullmatch(r"(tasarim/\w+/E\d\d)-([abc])-v2", job["id"])
        if complete and match:
            with self.lock:
                group = self.finals.setdefault(match[1], {})
                group[match[2].upper()] = text[:30000]
                ready = dict(group) if len(group) == 3 else None
            if ready:
                self.add({"id": match[1].replace("tasarim/", "juri/"), "ext": "md", "prio": 200000,
                          "system": JUDGE_SYSTEM, "user": "\n\n".join(
                              f"TASLAK {k}:\n{v}" for k, v in sorted(ready.items()))})
        if complete and job.get("refine") and self.config.get("refine", True):
            self.add({"id": job["id"] + "-v2", "ext": "html", "prio": job["prio"] + 100000,
                      "system": REFINE_SYSTEM, "user": job["user"][:9000] + "\n\nTASLAK:\n" + text})

    def flush(self, final=False):
        with self.lock:
            files = [p for p in OUT.rglob("*") if p.is_file()]
            if not files and not self.usage_log:
                return
            self.chunk += 1
            stamp = f"{os.environ.get('GITHUB_RUN_ID', 'local')}-{self.chunk:03d}"
            usage = OUT / f"kullanim/{stamp}.json"
            usage.parent.mkdir(parents=True, exist_ok=True)
            self.totals["slots"] = self.gate.limit
            usage.write_text(json.dumps({"totals": self.totals, "stop": self.stop_reason,
                                         "final": final, "calls": self.usage_log}))
            self.usage_log = []
            done, self.done = self.done, []
            archive = WORK / f"{stamp}.tar.gz"
            with tarfile.open(archive, "w:gz") as tar:
                for path in [*files, usage]:
                    tar.add(path, arcname=str(path.relative_to(OUT)))
                    path.unlink()
        target = HERE / "out" / f"{stamp}.cms"
        target.parent.mkdir(exist_ok=True)
        subprocess.run(["openssl", "cms", "-encrypt", "-binary", "-aes256", "-outform", "DER",
                        "-in", str(archive), "-out", str(target), str(HERE / "cert.pem")], check=True)
        archive.unlink()
        # Job ids only (no content), so that the next shard skips finished work.
        (target.parent / f"done-{stamp}.txt").write_text("\n".join(done) + "\n")
        if self.stop_reason.startswith(("http", "quota")):
            (target.parent / "STOP").write_text(self.stop_reason[:40] + "\n")
        print("flush", stamp, "slots", self.gate.limit, json.dumps(self.totals), flush=True)
        if self.config.get("push", True):
            self.push(stamp)

    def push(self, stamp):
        env = {**os.environ, "KAPTAN_API_KEY": ""}
        run = lambda *a: subprocess.run(["git", *a], cwd=ROOT, env=env, check=False).returncode
        run("add", "tools/kaptan-batch/out")
        run("commit", "-q", "-m", f"kaptan-batch: çıktı {stamp} [skip ci]")
        for _ in range(4):
            if run("pull", "-q", "--rebase") == 0 and run("push", "-q") == 0:
                return
            time.sleep(10)


def interleave(jobs):
    """Tier 1 mixes all three areas, because time (3 parallel calls) is the limit."""
    seen = {}
    for job in jobs:
        ident = job["id"]
        if ident.startswith("tasarim/") and ident.endswith("-a"):
            tier, group, step = 1, "design", 6
        elif ident.startswith("site/metin/"):
            tier, group, step = 1, "text", 8
        elif re.match(r"inceleme/(web|ios|site)/", ident):
            tier, group, step = 1, "review", 1
        elif ident.startswith("site/sayfa/") and ident.endswith("-1"):
            tier, group, step = 2, "page", 4
        elif ident.startswith("tasarim/") and ident[-2:] in ("-b", "-c"):
            tier, group, step = 2, "design2", 1
        elif ident.startswith("inceleme/"):
            tier, group, step = 3, "server", 1
        elif ident.startswith("inceleme-"):
            tier, group, step = 4, "lens", 1
        else:
            tier, group, step = 3, "more", 1
        seen[group] = seen.get(group, -1) + 1
        job["prio"] = tier * 100000 + seen[group] * step


def pilot_jobs(jobs):
    by_id = {j["id"]: j for j in jobs}
    picked = [{**by_id["tasarim/ios/E01-a"], "refine": False},
              {**by_id["tasarim/web/E02-a"], "refine": False,
               "extra": {"max_tokens": 24000, "chat_template_kwargs": {"enable_thinking": True}}}]
    reviews = [j for j in jobs if j["id"].startswith("inceleme/web/")]
    return picked


def probe(key):
    """How many requests can run at the same time, per model? Prints counts only."""
    other = "Qwen/Qwen3.8-27B-FP8"
    message = [{"role": "user", "content": "Write the integers from 1 to 300, one per line."}]
    for models in ([MODEL], [other], [MODEL, other]):
        for size in (2, 4, 8, 16, 32):
            results, lock = [], threading.Lock()

            def one(model):
                started = time.time()
                try:
                    _, finish, _ = call(key, message, {"model": model, "max_tokens": 1500,
                                        "chat_template_kwargs": {"enable_thinking": False}})
                    value = finish or "?"
                except urllib.error.HTTPError as error:
                    value = str(error.code) + " " + error.read(150).decode("utf-8", "replace")
                    value = value.replace(key, "***")[:90]
                except Exception as error:
                    value = type(error).__name__
                with lock:
                    results.append((value.split(',"ref"')[0], round(time.time() - started)))

            threads = [threading.Thread(target=one, args=(m,)) for m in models for _ in range(size)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join()
            counts = {}
            for value, _ in results:
                counts[value] = counts.get(value, 0) + 1
            print("probe", "+".join(m.split("/")[1][:8] for m in models), size, counts,
                  "max_s", max(s for _, s in results), flush=True)
            time.sleep(10)


def main():
    config = json.loads((HERE / "request.json").read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    batch = Batch(config)
    if not batch.key:
        sys.exit("KAPTAN_API_KEY is not set.")
    if config["phase"] == "probe":
        probe(batch.key)
        return
    if (HERE / "out" / "STOP").exists():
        print("stopped earlier: key or quota", flush=True)
        return
    reviews = review_jobs()
    jobs = design_jobs() + reviews + marketing_jobs() + extra_design_jobs() + lens_jobs(reviews)
    if config["phase"] == "pilot":
        jobs = pilot_jobs(jobs)
        try:
            request = urllib.request.Request(ENDPOINT + "/models",
                                             headers={"Authorization": "Bearer " + batch.key})
            with OPENER.open(request, timeout=30) as response:
                (OUT / "models.json").write_bytes(response.read(200_000))
        except Exception as error:  # probe only
            print("models probe failed", type(error).__name__, flush=True)
    if config["phase"] == "dry":
        print(len(jobs), "jobs", sum(len(j["system"]) + len(j["user"]) for j in jobs), "chars")
        return
    interleave(jobs)
    skip = set(config.get("skip") or [])
    for done in (HERE / "out").glob("done-*.txt"):
        skip |= set(done.read_text().split())
    for job in jobs:
        if job["id"] not in skip:
            batch.add(job)
    print("queued", batch.queue.qsize(), flush=True)
    threads = [threading.Thread(target=batch.work, daemon=True) for _ in range(config["workers"])]
    for thread in threads:
        thread.start()
    last = time.time()
    while any(t.is_alive() for t in threads):
        time.sleep(5)
        if time.time() - last > 420:
            batch.flush()
            last = time.time()
        if time.time() > batch.deadline + 900:
            break
    batch.stop_reason = batch.stop_reason or ("deadline" if time.time() >= batch.deadline else "queue empty")
    batch.flush(final=True)
    print("end:", batch.stop_reason, json.dumps(batch.totals), "left", batch.queue.qsize())


if __name__ == "__main__":
    main()
