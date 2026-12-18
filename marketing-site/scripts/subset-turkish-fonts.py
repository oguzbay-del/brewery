#!/usr/bin/env python3
"""Build the small Turkish font subsets used on /tr/ pages.

Fontsource ships the Turkish letters ğ Ğ İ ş Ş in its latin-ext files
(Inter 85 KB, Plus Jakarta Sans 22 KB); only ı is in the preloaded latin files. Those files are not preloaded, so on
Turkish pages the browser finds the letters late, swaps the font a second time
and the headings re-wrap. This script cuts the five letters out of the same
variable fonts into tiny files that FontPreload.astro can preload on /tr/ pages.
src/styles/fonts-tr.css declares them after the Fontsource faces, so browsers
pick them for these code points instead of the large latin-ext files.

The output is committed. Re-run after a Fontsource version bump:
  python3 -m pip install --target /tmp/gristora-fonttools 'fonttools==4.60.1' 'brotli==1.1.0'
  PYTHONPATH=/tmp/gristora-fonttools python3 scripts/subset-turkish-fonts.py
Run from marketing-site/ after npm install.
"""
from pathlib import Path

from fontTools import subset

# Keep in sync with the unicode-range in src/styles/fonts-tr.css.
TURKISH_CODEPOINTS = [0x011E, 0x011F, 0x0130, 0x015E, 0x015F]

ROOT = Path(__file__).resolve().parent.parent
FONTS = {
    "inter-tr-wght-normal.woff2":
        "node_modules/@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2",
    "plus-jakarta-sans-tr-wght-normal.woff2":
        "node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-ext-wght-normal.woff2",
}


def main() -> None:
    out_dir = ROOT / "src/assets/fonts"
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, source in FONTS.items():
        options = subset.Options()
        options.flavor = "woff2"
        options.layout_features = ["*"]
        options.name_IDs = ["*"]
        options.notdef_outline = True
        font = subset.load_font(str(ROOT / source), options)
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=TURKISH_CODEPOINTS)
        subsetter.subset(font)
        missing = [hex(cp) for cp in TURKISH_CODEPOINTS if cp not in font.getBestCmap()]
        if missing:
            raise SystemExit(f"{name}: missing code points {missing}")
        target = out_dir / name
        subset.save_font(font, str(target), options)
        print(f"{target.relative_to(ROOT)}: {target.stat().st_size} bytes")


if __name__ == "__main__":
    main()
