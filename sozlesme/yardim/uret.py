#!/usr/bin/env python3
"""Yardım makalelerinden istemci kodunu üretir (E63, #1516).

Kullanım: python3 -I sozlesme/yardim/uret.py [--check]

Girdi:  sozlesme/yardim/yardim.json (Türkçe ve İngilizce makaleler, tek kaynak)
Çıktı:  sozlesme/istemci/typescript/src/yardim.ts
        ios/Demleme/Support/HelpArticlesData.swift (hedefin kaynak klasöründe durduğu için
        project.yml değişmez)

Makaleler istemciyle gelen sabit içeriktir; sunucuda yardım araması yoktur. `--check` dosya
yazmaz, çıktı güncel değilse 1 döner. Yalnız standart kütüphane; çıktı deterministiktir.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
KAYNAK = ROOT / "sozlesme/yardim/yardim.json"
TS_CIKTI = ROOT / "sozlesme/istemci/typescript/src/yardim.ts"
SWIFT_CIKTI = ROOT / "ios/Demleme/Support/HelpArticlesData.swift"

DILLER = ("tr", "en")
BASLIK = "Bu dosya sozlesme/yardim/uret.py ile yardim.json'dan üretilir; elle düzenlenmez."


def metin_mi(x):
    return isinstance(x, str) and x.strip() == x and x != "" and "\n" not in x


def denetle(kaynak):
    """Kaynağın hatalarını liste olarak döner."""
    if not isinstance(kaynak, dict) or set(kaynak) != {"articles"} or not isinstance(kaynak["articles"], list):
        return ["kök yalnız 'articles' listesini taşımalı"]
    h = []
    gorulen = set()
    for i, makale in enumerate(kaynak["articles"]):
        if not isinstance(makale, dict) or set(makale) != {"id", *DILLER}:
            h.append(f"articles/{i}: anahtarlar id, tr ve en olmalı")
            continue
        ad = makale["id"]
        if not isinstance(ad, str) or not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", ad):
            h.append(f"articles/{i}: id küçük harf, rakam ve tire olmalı")
        elif ad in gorulen:
            h.append(f"{ad}: id tekrar ediyor")
        gorulen.add(str(ad))
        for dil in DILLER:
            t = makale[dil]
            if not isinstance(t, dict) or set(t) != {"title", "body", "keywords"}:
                h.append(f"{ad}/{dil}: anahtarlar title, body ve keywords olmalı")
                continue
            if not metin_mi(t["title"]):
                h.append(f"{ad}/{dil}: title boş olamaz")
            for alan in ("body", "keywords"):
                if not isinstance(t[alan], list) or not t[alan] or not all(map(metin_mi, t[alan])):
                    h.append(f"{ad}/{dil}: {alan} boş olmayan metin listesi olmalı")
        if not h and len(makale["tr"]["body"]) != len(makale["en"]["body"]):
            h.append(f"{ad}: iki dilde paragraf sayısı aynı olmalı")
    return h


def js(x):
    return json.dumps(x, ensure_ascii=False)


def swift_metin(x):
    # json.dumps kaçışları Swift'te geçerli; "\(" ters bölü kaçışlandığı için oluşmaz.
    return js(x)


def typescript(makaleler):
    o = [
        f"// {BASLIK}",
        "",
        "export interface HelpArticle {",
        "  id: string;",
        "  title: string;",
        "  body: readonly string[];",
        "  keywords: readonly string[];",
        "}",
        "",
        'export const HELP_ARTICLES: Record<"tr" | "en", readonly HelpArticle[]> = {',
    ]
    for dil in DILLER:
        o.append(f"  {dil}: [")
        for m in makaleler:
            o += [
                "    {",
                f"      id: {js(m['id'])},",
                f"      title: {js(m[dil]['title'])},",
                "      body: [",
                *(f"        {js(p)}," for p in m[dil]["body"]),
                "      ],",
                f"      keywords: {js(m[dil]['keywords'])},",
                "    },",
            ]
        o.append("  ],")
    o.append("};")
    return "\n".join(o) + "\n"


def swift(makaleler):
    o = [
        f"// {BASLIK}",
        "// swiftlint:disable all",
        "// swiftformat:disable all",
        "",
        "enum HelpArticlesData {",
    ]
    for n, dil in enumerate(DILLER):
        if n:
            o.append("")
        o.append(f"    static let {dil}: [HelpArticle] = [")
        for m in makaleler:
            o += [
                "        HelpArticle(",
                f"            id: {swift_metin(m['id'])},",
                f"            title: {swift_metin(m[dil]['title'])},",
                "            body: [",
                *(f"                {swift_metin(p)}," for p in m[dil]["body"]),
                "            ],",
                f"            keywords: {swift_metin(m[dil]['keywords'])}",
                "        ),",
            ]
        o.append("    ]")
    o.append("}")
    return "\n".join(o) + "\n"


def main():
    kaynak = json.loads(KAYNAK.read_text(encoding="utf-8"))
    hatalar = denetle(kaynak)
    if hatalar:
        sys.exit("hata: yardım makaleleri geçersiz:\n  " + "\n  ".join(hatalar))
    makaleler = kaynak["articles"]
    ciktilar = {TS_CIKTI: typescript(makaleler), SWIFT_CIKTI: swift(makaleler)}
    if "--check" in sys.argv[1:]:
        eski = [
            str(yol.relative_to(ROOT))
            for yol, icerik in ciktilar.items()
            if not yol.is_file() or yol.read_text(encoding="utf-8") != icerik
        ]
        if eski:
            sys.exit("hata: güncel değil, 'make gen' çalıştır: " + ", ".join(eski))
    else:
        for yol, icerik in ciktilar.items():
            yol.write_text(icerik, encoding="utf-8")
    print(f"ok: {len(makaleler)} yardım makalesi, {len(DILLER)} dil")


if __name__ == "__main__":
    main()
