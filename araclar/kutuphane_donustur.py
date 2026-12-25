"""Convert open ingredient data into the shared library seed of GRISTORA.

Sources (owner decision 2026-12-22; licences and commits: sunucu/crates/db/data/KAYNAKLAR.md):
- j-loewen/open-brewing-data: fermentables, hops, cultures (yeasts), miscs. Data only, ODbL 1.0.
  The code of that repository is AGPL; nothing of it is copied or run here.
- kasperg3/HopDatabase: extra hops (MIT). It fills hops that open-brewing-data does not have, the
  beta acid and the total oil where open-brewing-data gives none, and the aroma words (only this
  source has them). open-brewing-data wins on every conflict.

Output: one JSON file (``sunucu/crates/db/data/kutuphane.json``) in the units of the library
tables: colour SRM, yield percent of dry basis, diastatic power Lintner, temperature Celsius.
``db::library::seed_library`` writes it to the shared rows.

Rules:
- A measured value ``{min, max, typical}`` becomes ``typical``, else the midpoint of ``min`` and
  ``max``, else the only limit given (the rule of the open-brewing-data BeerJSON export).
- Hop alpha acid and total oil also keep the range of the source (``*_min``, ``*_max``).
- Aroma words become the codes of ``AROMA_WORDS``. A word that is not in the list stops the run.
- A value that the source does not give is left out. A zero is never written for a missing
  value. A row whose required value is missing (fermentable yield, yeast attenuation, hop alpha)
  is skipped and counted, except a product fermentable whose generic entry has a yield: it takes
  that yield and says so in ``notes``.

Run (PyYAML is needed to read the source YAML; the clones are data, not code):
    python3 -I araclar/kutuphane_donustur.py \
        --obd /tmp/veri-kaynak/open-brewing-data --obd-commit <sha> \
        --hopdb /tmp/veri-kaynak/HopDatabase --hopdb-commit <sha> \
        --out sunucu/crates/db/data/kutuphane.json \
        [--diydog /tmp/veri-kaynak/diydog-beerxml]

With ``--diydog`` the script also prints how many BrewDog DIY Dog fermentable and hop names
match a library name (report only; nothing of the recipes is written).
"""

import argparse
import json
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path

OBD_KEY = "open-brewing-data"
OBD_URL = "https://github.com/j-loewen/open-brewing-data"
OBD_LICENSE = "ODbL-1.0"
HOPDB_KEY = "HopDatabase"
HOPDB_URL = "https://github.com/kasperg3/HopDatabase"
HOPDB_LICENSE = "MIT"

# Reviewed pairs: HopDatabase name (after clean_hop_name) -> open-brewing-data name, for
# varieties that the normalised name and the aliases do not join (spelling of the producer site).
HOP_MERGE_ALIASES = {
    "Columbus / Tomahawk": "Columbus",
    "East Kent Goldings": "East Kent Golding",
    "Mount Hood": "Mt. Hood",
    "Spalt Spalter": "Spalter",
    "Strisselspalter": "Strisselspalt",
    "Sussex Hop": "Sussex",
    "Tettnang Tettnanger": "Tettnanger",
    "US Saaz": "Saaz US",
    "Whitbread Goldings Variety": "Whitbread Golding Variety (WGV)",
}
# Suffixes of the producer site that are not part of the variety name.
HOP_NAME_SUFFIXES = re.compile(r"\s*(?:-\s*machops|-\s*estate grown|,\s*hops)$", re.IGNORECASE)
UPPER_WORDS = {"hbc", "usda", "us", "c.v."}
LOWER_WORDS = {"of"}
# HopDatabase rows that are no variety and no named product.
HOPDB_SKIP = {"Blend"}

# Reviewed list: aroma word of HopDatabase (lower case) -> aroma codes. The codes are the
# vocabulary of ``db::library::HOP_AROMAS`` and of the text catalog (``ui.hop_aroma.*``). An empty
# value is no aroma ("hoppy", "mild"). Only words are taken, never a sentence of a producer.
AROMA_WORDS = {
    # The same word with another spelling, or a word pair.
    "and candied lemon": ["lemon"],
    "and floral rose": ["floral", "rose"],
    "black berries": ["blackberry"],
    "black current": ["black_currant"],
    "blackcurrant": ["black_currant"],
    "bubble gum": ["bubblegum"],
    "camomile blossom": ["chamomile"],
    "candied lime": ["lime"],
    "cassis": ["black_currant"],
    "cedarwood": ["cedar"],
    "citrus and summery characteristics": ["citrus"],
    "citrusy": ["citrus"],
    "citrusy and floral": ["citrus", "floral"],
    "dank": ["dank"],
    "dried fruits": ["dried_fruit"],
    "fennel seeds": ["fennel"],
    "fresh cut grass": ["grassy"],
    "fresh lime": ["lime"],
    "gooseberries": ["gooseberry"],
    "grass": ["grassy"],
    "green grassy": ["grassy"],
    "herbal/earthy": ["herbal", "earthy"],
    "honeydew melon": ["honeydew_melon"],
    "intensively fruity": ["fruity"],
    "lemon grass": ["lemongrass"],
    "lemon zest": ["lemon"],
    "light citrus": ["citrus"],
    "light melon": ["melon"],
    "light pear": ["pear"],
    "mate tea": ["mate_tea"],
    "mixed berry": ["berry"],
    "orange zest.": ["orange"],
    "passionfruit": ["passion_fruit"],
    "pine tree": ["pine"],
    "piney/resinous": ["pine", "resinous"],
    "pungent/dank": ["pungent", "dank"],
    "resin": ["resinous"],
    "slight citrusy": ["citrus"],
    "spice": ["spicy"],
    "spicy notes": ["spicy"],
    "strong herbal notes": ["herbal"],
    "subtle spice": ["spicy"],
    "sugar-like": ["sweet"],
    "sweet aromatic": ["sweet"],
    "sweet melon": ["melon"],
    "tropical": ["tropical_fruit"],
    "tropical fruit": ["tropical_fruit"],
    "tropical fruits": ["tropical_fruit"],
    "tropical mango": ["mango"],
    "tropical/fruit": ["tropical_fruit"],
    "white peach": ["peach"],
    "with hints of citrus and herbs": ["citrus", "herbal"],
    "woody/tobacco": ["woody", "tobacco"],
    "yuzu fruit": ["yuzu"],
    # No aroma word.
    "hoppy": [],
    "mild": [],
    "pleasant hoppy note": [],
    "super alpha with clean bitterness": [],
}
# Words that are a code as they are (a space becomes "_").
AROMA_WORDS.update(
    (word, [word.replace(" ", "_")])
    for word in """aniseed, apple, apple blossom, apricot, artichoke, banana, barrique, basil, bergamot, berry,
    berry jam, black currant, black pepper, black tea, blackberry, blueberry, bubblegum, butter,
    candied fruit, caramel, carnation, cedar, celeriac, cherry, chilli, chocolate, cinnamon, citrus,
    clove, coconut, coffee, cognac, coriander, cranberry, cream, cucumber, currant, curry,
    dark fruits, dill, dried fruit, earthy, elderflower, eucalyptus, fennel, floral, fruity, garlic,
    geranium, ginger, gingerbread, gooseberry, grape, grapefruit, grassy, green fruit, green pepper,
    green tea, guava, hay, herbal, honey, ice wine, incense, juniper, kiwi, lavender, leather, leek,
    lemon, lemon balm, lilac, lily of the valley, lime, liquorice, lovage, lychee, mango, marjoram,
    melon, menthol, mint, mojito, myrrh, nettle, nutmeg, onion, orange, oregano, passion fruit,
    peach, pear, pepper, pine, pineapple, plum, quince, raspberry, red berries, red currant,
    resinous, ripe fruit, rose, rosemary, sage, spicy, stone fruit, strawberry, sweet, tangerine,
    tarragon, tea, thyme, tobacco, toffee, tomato leaves, tonka bean, vanilla, watermelon,
    white wine, white wine grapes, wild garlic, woodruff, woody, yoghurt""".replace("\n", " ").split(",")
    for word in [" ".join(word.split())]
)
# Oils of the library table; shares of the total oil.
OIL_SHARES = ("myrcene", "humulene", "caryophyllene", "farnesene")

GRAIN_TYPES = {
    "grain": "grain",
    "extract": "extract",
    "dry extract": "dry_extract",
    "sugar": "sugar",
    "fruit": "fruit",
    "juice": "juice",
    "honey": "honey",
    "other": "adjunct",
}
# Sugars that brewer's yeast does not ferment.
NOT_FERMENTABLE_NAMES = {"lactose", "milk sugar"}

FLOCCULATION = {
    "low": "low",
    "medium low": "medium",
    "medium": "medium",
    "medium high": "medium",
    "high": "high",
    "very high": "very_high",
}

MISC_KINDS = {
    "spice": "spice",
    "fining": "fining",
    "herb": "herb",
    "flavor": "flavor",
    "water agent": "water_agent",
    "wood": "other",
    "other": "other",
}
# Default use where the source text says when the misc goes in.
MISC_USAGE = {
    "miscs/generic/irish-moss": "boil",
    "miscs/generic/gelatin": "secondary",
}
LIQUID_MISCS = {
    "miscs/generic/lactic-acid",
    "miscs/generic/phosphoric-acid",
    "miscs/weyermann/sour-wort",
}

COUNTRY_CODES = {
    "usa": "US",
    "united states": "US",
    "germany": "DE",
    "new zealand": "NZ",
    "great britain": "GB",
    "uk": "GB",
    "czech republic": "CZ",
    "australia": "AU",
    "slovenia": "SI",
    "poland": "PL",
    "france": "FR",
    "japan": "JP",
    "china": "CN",
}


# --- pure helpers (unit tested without the sources) ---------------------------------------


def normalise(name):
    """Lower case ASCII letters and digits only: 'Hallertauer Mittelfrüh®' -> 'hallertauermittelfruh'."""
    text = unicodedata.normalize("NFKD", name)
    text = "".join(c for c in text if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]", "", text.lower())


def single(measure):
    """One value of a measurement: typical, else the midpoint, else the only limit, else None."""
    if not isinstance(measure, dict):
        return None
    if measure.get("typical") is not None:
        return float(measure["typical"])
    lo, hi = measure.get("min"), measure.get("max")
    if lo is not None and hi is not None:
        return (float(lo) + float(hi)) / 2.0
    if lo is not None:
        return float(lo)
    if hi is not None:
        return float(hi)
    return None


def to_srm(value, unit):
    """Colour in SRM. EBC / 1.97; Lovibond: SRM = 1.3546 x degL - 0.76 (engine spec 08 5.3)."""
    if value is None:
        return None
    if unit == "SRM":
        return value
    if unit == "EBC":
        return value / 1.97
    if unit == "Lovi":
        return max(1.3546 * value - 0.76, 0.0)
    raise ValueError(f"unknown colour unit {unit}")


def to_lintner(value, unit):
    """Diastatic power in Lintner. WK -> Lintner: (WK + 16) / 3.5."""
    if value is None:
        return None
    if unit == "Lintner":
        return value
    if unit == "WK":
        return (value + 16.0) / 3.5
    raise ValueError(f"unknown diastatic power unit {unit}")


def to_celsius(value, unit):
    if value is None:
        return None
    if unit == "C":
        return value
    if unit == "F":
        return (value - 32.0) * 5.0 / 9.0
    raise ValueError(f"unknown temperature unit {unit}")


def yield_from_potential(sg):
    """Yield percent from potential SG (sucrose 1.04621 = 100 %, as the engine)."""
    return (sg - 1.0) / 0.04621 * 100.0


def rounded(value, digits=2):
    return None if value is None else round(value, digits)


def range_mid(lo, hi):
    """HopDatabase range: zero means not given. Midpoint of two values, or the one value."""
    vals = [v for v in (lo, hi) if isinstance(v, (int, float)) and v > 0]
    if not vals:
        return None
    return sum(vals) / len(vals)


def clean_hop_name(name):
    """HopDatabase names: drop supplier suffixes, one space, capitals ('Mount hood' -> 'Mount Hood')."""
    text = HOP_NAME_SUFFIXES.sub("", " ".join(name.split()))
    words = []
    for word in text.split(" "):
        if word.lower() in LOWER_WORDS and words:
            words.append(word.lower())
        elif word.lower() in UPPER_WORDS or any(c.isdigit() for c in word):
            words.append(word.upper())
        elif word[:1].islower():
            words.append(word[:1].upper() + word[1:])
        else:
            words.append(word)
    return " ".join(words)


def country_code(text):
    if not text:
        return None
    return COUNTRY_CODES.get(text.strip().lower(), text.strip())


def limits(measure):
    """(lowest, highest) of a measurement. A lone typical value is both; a missing side is None."""
    if not isinstance(measure, dict):
        return None, None
    lo, hi = measure.get("min"), measure.get("max")
    if lo is None and hi is None:
        lo = hi = measure.get("typical")
    return lo, hi


def hopdb_limits(lo, hi):
    """(lowest, highest) of a HopDatabase range; zero means missing there."""
    return (lo or None), (hi or None)


def range_columns(name, suffix, pair):
    """``{name}_min_{suffix}`` and ``{name}_max_{suffix}``; a range that is upside down is dropped."""
    lo, hi = pair
    if lo is not None and hi is not None and lo > hi:
        lo = hi = None
    return {f"{name}_min_{suffix}": rounded(lo, 2), f"{name}_max_{suffix}": rounded(hi, 2)}


def alpha_range(pair):
    """The alpha range, only when both limits are known and differ."""
    lo, hi = pair
    if lo is None or hi is None or lo >= hi:
        return {}
    return range_columns("alpha", "pct", pair)


def aroma_codes(words):
    """The aroma codes of the words, without repeats, in the order of the source."""
    out = []
    for word in words or []:
        key = " ".join(word.lower().split())
        if key not in AROMA_WORDS:
            raise ValueError(f"unknown aroma word {word!r}: add it to AROMA_WORDS")
        out.extend(code for code in AROMA_WORDS[key] if code not in out)
    return out


def compact(row):
    """Drop keys whose value is None so that a missing value is never written."""
    return {k: v for k, v in row.items() if v is not None}


# --- open-brewing-data --------------------------------------------------------------------


def load_yaml_tree(root, kind):
    import yaml  # PyYAML; only needed when the sources are converted

    base = root / "data" / kind
    rows = []
    for group in sorted(p for p in base.iterdir() if p.is_dir()):
        for path in sorted(group.glob("*.yaml")):
            data = yaml.safe_load(path.read_text(encoding="utf-8"))
            data["_id"] = f"{kind}/{group.name}/{path.stem}"
            data["_group"] = group.name
            rows.append(data)
    return rows


def producers(root):
    import yaml

    out = {}
    for path in sorted((root / "data" / "producers").glob("*.yaml")):
        out[path.stem] = yaml.safe_load(path.read_text(encoding="utf-8"))["name"]
    return out


def notes_of(entry, extra=None):
    parts = [p for p in (entry.get("description"), extra) if p]
    return " ".join(p.strip() for p in parts) or None


def obd_yield(entry):
    value = single(entry.get("yield_fine_grind"))
    if value is None and entry.get("potential") is not None:
        value = yield_from_potential(single(entry["potential"]))
    return value


def convert_fermentables(rows, makers, skipped):
    generics = {r["_id"]: r for r in rows if r["_group"] == "generic"}
    out = []
    for e in rows:
        color = e["color"]
        color_srm = to_srm(single(color), color["unit"])
        yield_pct = obd_yield(e)
        extra = None
        if yield_pct is None and e.get("generic"):
            generic = generics.get(f"fermentables/generic/{e['generic']}")
            if generic is not None and obd_yield(generic) is not None:
                yield_pct = obd_yield(generic)
                extra = (
                    f"Yield from the generic entry {generic['name']}; "
                    "the producer data gives none."
                )
        if yield_pct is None or color_srm is None:
            skipped.append(e["_id"])
            continue
        dp = e.get("diastatic_power")
        grain_type = GRAIN_TYPES[e["type"]]
        if e["type"] == "grain" and e.get("grain_group") == "adjunct":
            grain_type = "adjunct"
        out.append(
            compact(
                {
                    "ref": f"{OBD_KEY}:{e['_id']}",
                    "data_source": f"{OBD_KEY}:{e['_id']}",
                    "data_license": OBD_LICENSE,
                    "kind": "fermentable",
                    "name": e["name"],
                    "manufacturer": makers.get(e["_group"]),
                    "product_code": e.get("product_id"),
                    "origin": e.get("country"),
                    "notes": notes_of(e, extra),
                    "detail": compact(
                        {
                            "grain_type": grain_type,
                            "yield_pct": rounded(min(max(yield_pct, 0.0), 100.0), 1),
                            "color_srm": rounded(color_srm, 1),
                            "moisture_pct": rounded(single(e.get("moisture")), 1),
                            "diastatic_power_lintner": rounded(
                                to_lintner(single(dp), dp["unit"]) if dp else None, 0
                            ),
                            "protein_pct": rounded(single(e.get("protein")), 1),
                            "max_in_batch_pct": rounded(single(e.get("max_in_batch")), 0),
                            "not_fermentable": (
                                e["name"].lower() in NOT_FERMENTABLE_NAMES
                                or (yield_pct is not None and yield_pct <= 0.0)
                            )
                            or None,
                        }
                    ),
                }
            )
        )
    return out


def convert_cultures(rows, makers, skipped):
    out = []
    for e in rows:
        att = e.get("attenuation")
        if not att:
            skipped.append(e["_id"])
            continue
        lo = att.get("min", att.get("typical", att.get("max")))
        hi = att.get("max", att.get("typical", att.get("min")))
        temp = e.get("temperature") or {}
        unit = temp.get("unit", "C")
        dosage = e.get("dosage")
        extra = None
        if float(hi) > 100.0:
            # The table allows 0-100 %; glucoamylase strains state more than 100 %.
            extra = f"The source gives attenuation up to {hi} %; stored as 100 %."
            hi = 100.0
            lo = min(float(lo), 100.0)
        out.append(
            compact(
                {
                    "ref": f"{OBD_KEY}:{e['_id']}",
                    "data_source": f"{OBD_KEY}:{e['_id']}",
                    "data_license": OBD_LICENSE,
                    "kind": "yeast",
                    "name": e["name"],
                    "manufacturer": makers.get(e["_group"]),
                    "product_code": e.get("product_id"),
                    "notes": notes_of(e, extra),
                    "detail": compact(
                        {
                            "form": e["form"],
                            "min_attenuation_pct": rounded(float(lo), 1),
                            "max_attenuation_pct": rounded(float(hi), 1),
                            "tolerance_abv_pct": rounded(
                                (e.get("alcohol_tolerance") or {}).get(
                                    "max", (e.get("alcohol_tolerance") or {}).get("min")
                                ),
                                1,
                            ),
                            "flocculation": FLOCCULATION.get(e.get("flocculation")),
                            "min_temp_c": rounded(to_celsius(temp.get("min"), unit), 1),
                            "max_temp_c": rounded(to_celsius(temp.get("max"), unit), 1),
                            "dry_pitch_rate_g_per_hl": rounded(
                                single(dosage)
                                if dosage and dosage.get("unit") == "g/hl"
                                else None,
                                0,
                            ),
                        }
                    ),
                }
            )
        )
    return out


def convert_miscs(rows, makers):
    out = []
    for e in rows:
        out.append(
            compact(
                {
                    "ref": f"{OBD_KEY}:{e['_id']}",
                    "data_source": f"{OBD_KEY}:{e['_id']}",
                    "data_license": OBD_LICENSE,
                    "kind": "misc",
                    "name": e["name"],
                    "manufacturer": makers.get(e["_group"]),
                    "notes": e.get("use_for"),
                    "detail": compact(
                        {
                            "misc_kind": MISC_KINDS[e["type"]],
                            "default_usage": MISC_USAGE.get(e["_id"]),
                            "is_liquid": (e["_id"] in LIQUID_MISCS) or None,
                        }
                    ),
                }
            )
        )
    return out


# --- hops: open-brewing-data first, HopDatabase fills -------------------------------------


def convert_hops(obd_rows, hopdb_rows, stats):
    by_key = {}
    out = []
    for e in obd_rows:
        oils = e.get("oils") or {}
        row = {
            "ref": f"{OBD_KEY}:{e['_id']}",
            "data_source": f"{OBD_KEY}:{e['_id']}",
            "data_license": OBD_LICENSE,
            "kind": "hop",
            "name": e["name"],
            "origin": e.get("country"),
            "notes": notes_of(e),
            "detail": {
                "alpha_pct": rounded(single(e["alpha_acid"]), 1),
                **alpha_range(limits(e["alpha_acid"])),
                "beta_pct": rounded(single(e.get("beta_acid")), 1),
                **range_columns("total_oil", "ml_per_100g", limits(e.get("total_oil"))),
                **{f"{oil}_pct": rounded(single(oils.get(oil)), 1) for oil in OIL_SHARES},
            },
            # Varieties that the source names as substitutes (slugs of the same directory).
            "substitutes": [
                f"{OBD_KEY}:hops/varieties/{slug}" for slug in e.get("substitutes") or []
            ]
            or None,
        }
        out.append(row)
        for name in [e["name"], *(e.get("aliases") or [])]:
            by_key.setdefault(normalise(name), row)

    stats.update(
        hopdb_merged=0,
        hopdb_filled_beta=0,
        hopdb_filled_oil=0,
        hopdb_filled_aroma=0,
        hopdb_added=0,
        hopdb_skipped=[],
    )
    for h in hopdb_rows:
        name = clean_hop_name(h["name"])
        target = by_key.get(normalise(HOP_MERGE_ALIASES.get(name, name)))
        alpha = range_mid(h.get("alpha_from"), h.get("alpha_to"))
        beta = range_mid(h.get("beta_from"), h.get("beta_to"))
        oil = range_columns(
            "total_oil", "ml_per_100g", hopdb_limits(h.get("oil_from"), h.get("oil_to"))
        )
        aroma = aroma_codes(h.get("notes")) or None
        if target is not None:
            stats["hopdb_merged"] += 1
            detail = target["detail"]
            filled = []
            if detail.get("beta_pct") is None and beta is not None:
                detail["beta_pct"] = rounded(beta, 1)
                filled.append("beta")
            if all(detail.get(k) is None for k in oil) and any(v is not None for v in oil.values()):
                detail.update(oil)
                filled.append("oil")
            if detail.get("aroma") is None and aroma:
                detail["aroma"] = aroma
                filled.append("aroma")
            for part in filled:
                stats[f"hopdb_filled_{part}"] += 1
            if filled and target["ref"].startswith(OBD_KEY):
                target["data_source"] += f"; {HOPDB_KEY}:{h['name']} ({', '.join(filled)})"
                target["data_license"] = f"{OBD_LICENSE}; {HOPDB_LICENSE}"
            continue
        if alpha is None or name in HOPDB_SKIP:
            stats["hopdb_skipped"].append(h["name"])
            continue
        stats["hopdb_added"] += 1
        row = {
            "ref": f"{HOPDB_KEY}:{h['name']}",
            "data_source": f"{HOPDB_KEY}:{h['name']}",
            "data_license": HOPDB_LICENSE,
            "kind": "hop",
            "name": name,
            "origin": country_code(h.get("country")),
            "notes": f"Values from producer sites ({h['source']}), collected by HopDatabase.",
            "detail": {
                "alpha_pct": rounded(alpha, 1),
                **alpha_range(hopdb_limits(h.get("alpha_from"), h.get("alpha_to"))),
                "beta_pct": rounded(beta, 1),
                **oil,
                "aroma": aroma,
            },
        }
        out.append(row)
        by_key.setdefault(normalise(name), row)
    for row in out:
        row["detail"] = compact(row["detail"])
    return [compact(r) for r in out]


# --- BrewDog DIY Dog report ---------------------------------------------------------------


def diydog_names(root):
    ferm, hops = set(), set()
    for path in sorted(root.glob("*.xml")):
        tree = ET.parse(path)
        for f in tree.iter("FERMENTABLE"):
            ferm.add((f.findtext("NAME") or "").strip())
        for h in tree.iter("HOP"):
            hops.add((h.findtext("NAME") or "").strip())
    ferm.discard("")
    hops.discard("")
    return sorted(ferm), sorted(hops)


def match_rate(names, library_names):
    exact = {n.lower() for n in library_names}
    norm = {normalise(n) for n in library_names}
    e = sum(1 for n in names if n.lower() in exact)
    m = sum(1 for n in names if n.lower() in exact or normalise(n) in norm)
    return e, m, [n for n in names if normalise(n) not in norm]


# --- main ---------------------------------------------------------------------------------


def build(obd_root, obd_commit, hopdb_root, hopdb_commit):
    makers = producers(obd_root)
    skipped = {"fermentables": [], "cultures": []}
    stats = {}
    ferm = convert_fermentables(load_yaml_tree(obd_root, "fermentables"), makers, skipped["fermentables"])
    hopdb_rows = json.loads(
        (hopdb_root / "website" / "public" / "data" / "hops.json").read_text(encoding="utf-8")
    )
    hops = convert_hops(load_yaml_tree(obd_root, "hops"), hopdb_rows, stats)
    yeasts = convert_cultures(load_yaml_tree(obd_root, "cultures"), makers, skipped["cultures"])
    miscs = convert_miscs(load_yaml_tree(obd_root, "miscs"), makers)
    ingredients = ferm + hops + yeasts + miscs
    for row in ingredients:
        # `data_source` is written only where it differs from `ref` (a merged hop).
        if row.get("data_source") == row["ref"]:
            del row["data_source"]
    seed = {
        "format": 1,
        "sources": [
            {"key": OBD_KEY, "url": OBD_URL, "commit": obd_commit, "license": OBD_LICENSE},
            {"key": HOPDB_KEY, "url": HOPDB_URL, "commit": hopdb_commit, "license": HOPDB_LICENSE},
        ],
        "ingredients": ingredients,
    }
    return seed, skipped, stats


def dump(seed):
    """One ingredient per line, so that a data update gives a readable diff."""
    head = {k: v for k, v in seed.items() if k != "ingredients"}
    lines = [json.dumps(head, ensure_ascii=False, sort_keys=True)[:-1] + ', "ingredients": [']
    rows = [json.dumps(r, ensure_ascii=False, sort_keys=True) for r in seed["ingredients"]]
    lines.append(",\n".join(rows))
    lines.append("]}")
    return "\n".join(lines) + "\n"


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--obd", type=Path, required=True)
    p.add_argument("--obd-commit", required=True)
    p.add_argument("--hopdb", type=Path, required=True)
    p.add_argument("--hopdb-commit", required=True)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--diydog", type=Path)
    args = p.parse_args(argv)

    seed, skipped, stats = build(args.obd, args.obd_commit, args.hopdb, args.hopdb_commit)
    args.out.write_text(dump(seed), encoding="utf-8")
    counts = {}
    for r in seed["ingredients"]:
        counts[r["kind"]] = counts.get(r["kind"], 0) + 1
    print("written:", counts, "total", len(seed["ingredients"]))
    print("skipped fermentables (no yield):", len(skipped["fermentables"]))
    print("skipped cultures (no attenuation):", len(skipped["cultures"]))
    print(
        "HopDatabase: merged", stats["hopdb_merged"], "filled beta", stats["hopdb_filled_beta"],
        "filled oil", stats["hopdb_filled_oil"], "filled aroma", stats["hopdb_filled_aroma"],
        "added", stats["hopdb_added"], "skipped (no alpha)", stats["hopdb_skipped"],
    )
    if args.diydog:
        ferm, hops = diydog_names(args.diydog)
        lib = seed["ingredients"]
        for label, names, kind in (("fermentables", ferm, "fermentable"), ("hops", hops, "hop")):
            e, m, missing = match_rate(names, [r["name"] for r in lib if r["kind"] == kind])
            print(f"DIY Dog {label}: {len(names)} names, exact {e}, normalised {m}")
            print("  no match:", "; ".join(missing))
    return 0


if __name__ == "__main__":
    sys.exit(main())
