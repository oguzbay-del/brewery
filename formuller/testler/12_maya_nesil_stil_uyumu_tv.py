"""12: maya hasadı canlılık tablosu (E25) ve tarif–stil uyumu: denge (BU:GU) ve karbonasyon (E38).
Referans uygulama ve test vektörleri.
Çalıştır: python3 -I testler/12_maya_nesil_stil_uyumu_tv.py          (vektörleri JSON olarak basar)
          python3 -I testler/12_maya_nesil_stil_uyumu_tv.py --ozet   (okunur özet)
Yalnız standart kütüphane. Birimler: gün, %, SG, IBU, SRM, vol CO2, g/L.
Sabitler `to be verified` işaretleri formuller/12-maya-nesil-stil-uyumu.md içinde listelidir."""
import json
import math
import sys

TOL = 1e-9
def u(sg): return round(sg * 100000)          # 00-OKU-BENI: 1 birim = 0.00001 SG

# ---------------------------------------------------------------- 1. Hasat edilmiş mayanın canlılığı (E25)
# 04 §1.4 modelinin slurry parametreleri (04 §1.2: O_Y_SLURRY_VIABILITY 96, O_Y_SLURRY_AGING 25 %/ay).
SLURRY_V0_PCT = 96.0
SLURRY_RATE_PCT_PER_MONTH = 25.0
VIAB_FLOOR_PCT = 5.0
DAYS_PER_MONTH = 30.0
TABLE_DAYS = [0, 1, 3, 7, 14, 21, 30, 45, 60, 90, 120, 180]   # [tasarım] gösterim noktaları

def viability_pct(age_days, v0=SLURRY_V0_PCT, rate=SLURRY_RATE_PCT_PER_MONTH, floor_=VIAB_FLOOR_PCT):
    if not all(math.isfinite(x) for x in (age_days, v0, rate, floor_)): raise ValueError("sonlu degil")
    if age_days != int(age_days) or age_days < 0: raise ValueError("yas tam sayi gun ve >= 0 olmali")
    if not (0 <= rate < 100) or not (0 < v0 <= 100) or not (0 <= floor_ <= v0): raise ValueError("parametre")
    if age_days == 0: return v0
    return max(v0 * ((100.0 - rate) / 100.0) ** (age_days / DAYS_PER_MONTH), floor_)

def age_days(harvest_day, as_of_day):
    """Tam gün farkı; günler ordinal tam sayı (ör. date.toordinal()). as_of < harvest ise hata."""
    if as_of_day < harvest_day: raise ValueError("as_of < harvest")
    return as_of_day - harvest_day

def next_generation(source_generation):
    if source_generation != int(source_generation) or source_generation < 0: raise ValueError("nesil")
    return source_generation + 1

# ---------------------------------------------------------------- 2. Denge (BU:GU)
def gu_from_og(og):
    """GU = (OG - 1) * 1000, tam sayı birimde: u(OG) - 100000 birim = 0.01 puan; puan = birim/100."""
    if not math.isfinite(og) or og > 2.0: raise ValueError("og")
    d = u(og) - 100000
    if d <= 0: raise ValueError("og <= 1.000: GU sifir")
    return d / 100.0

def bu_gu(ibu, og):
    if not math.isfinite(ibu) or ibu < 0: raise ValueError("ibu")
    return ibu / gu_from_og(og)

def style_bu_gu_range(ibu_min, ibu_max, og_min, og_max):
    """[tasarım] Stilin kendi aralıklarından türetilen zarf: [ibu_min/GU_max, ibu_max/GU_min]."""
    if ibu_min > ibu_max or og_min > og_max: raise ValueError("aralik")
    return (ibu_min / gu_from_og(og_max), ibu_max / gu_from_og(og_min))

# ---------------------------------------------------------------- 3. Karbonasyon
G_PER_L_PER_VOL = 1.9635          # 04 §3.7 (F1 kararı 9), 11 §2.1 ile tek sabit
def vol_to_g_per_l(vol):
    if not math.isfinite(vol) or vol < 0: raise ValueError("vol")
    return vol * G_PER_L_PER_VOL

# ---------------------------------------------------------------- 4. Ölçüt karşılaştırması (pass/fail, puan yok)
def status_cont(value, lo, hi):
    """Sürekli büyüklük (ABV, IBU, SRM, BU:GU, vol): açık tolerans."""
    if not math.isfinite(value): raise ValueError("deger")
    if lo is not None and hi is not None and lo > hi: raise ValueError("aralik")
    if lo is not None and value < lo - TOL: return "below"
    if hi is not None and value > hi + TOL: return "above"
    return "within"

def status_sg(value, lo, hi):
    """Gravite (OG, FG): tam sayı birimde."""
    if not math.isfinite(value): raise ValueError("deger")
    if lo is not None and hi is not None and u(lo) > u(hi): raise ValueError("aralik")
    if lo is not None and u(value) < u(lo): return "below"
    if hi is not None and u(value) > u(hi): return "above"
    return "within"

# ================================================================ vektörler
def _d(f, *a):
    try: return f(*a)
    except (ValueError, ZeroDivisionError): return {"hata": "ValueError"}

def vektorler():
    v = []
    def add(fonk, girdi, beklenen, not_=None):
        e = {"fonk": fonk, "girdi": girdi, "beklenen": beklenen}
        if not_: e["not"] = not_
        v.append(e)
    for d in TABLE_DAYS:
        add("viability_pct", {"age_days": d}, viability_pct(d), "tablo noktası")
    add("viability_pct", {"age_days": 400}, viability_pct(400), "taban devrede (5 %)")
    add("viability_pct", {"age_days": 5000}, viability_pct(5000), "taban")
    add("viability_pct", {"age_days": 14, "v0": 90.0, "rate": 10.0}, _d(viability_pct, 14, 90.0, 10.0), "parametreli")
    add("viability_pct", {"age_days": -1}, _d(viability_pct, -1), "negatif yaş")
    add("viability_pct", {"age_days": 1.5}, _d(viability_pct, 1.5), "kesirli yaş")
    add("age_days", {"harvest_day": 100, "as_of_day": 114}, age_days(100, 114))
    add("age_days", {"harvest_day": 100, "as_of_day": 100}, age_days(100, 100))
    add("age_days", {"harvest_day": 100, "as_of_day": 99}, _d(age_days, 100, 99))
    add("next_generation", {"source_generation": 0}, next_generation(0))
    add("next_generation", {"source_generation": 7}, next_generation(7))
    add("next_generation", {"source_generation": -1}, _d(next_generation, -1))
    for ibu, og in [(35, 1.050), (20, 1.040), (60, 1.065), (0, 1.050), (35, 1.0), (35, 0.99), (35, 1.0005), (80, 1.120)]:
        add("bu_gu", {"ibu": ibu, "og": og}, _d(bu_gu, ibu, og))
    add("style_bu_gu_range", {"ibu_min": 20, "ibu_max": 40, "og_min": 1.044, "og_max": 1.056},
        _d(style_bu_gu_range, 20, 40, 1.044, 1.056))
    add("style_bu_gu_range", {"ibu_min": 40, "ibu_max": 20, "og_min": 1.044, "og_max": 1.056},
        _d(style_bu_gu_range, 40, 20, 1.044, 1.056), "ters aralık")
    for vol in [0.0, 1.1, 2.4, 3.0]:
        add("vol_to_g_per_l", {"vol": vol}, vol_to_g_per_l(vol))
    add("vol_to_g_per_l", {"vol": -0.1}, _d(vol_to_g_per_l, -0.1))
    for val, lo, hi in [(1.050, 1.044, 1.056), (1.044, 1.044, 1.056), (1.056, 1.044, 1.056), (1.04399, 1.044, 1.056),
                        (1.05601, 1.044, 1.056), (1.014, 1.013, 1.014), (1.050, None, 1.056), (1.050, 1.044, None)]:
        add("status_sg", {"value": val, "min": lo, "max": hi}, _d(status_sg, val, lo, hi))
    for val, lo, hi in [(35.0, 20.0, 40.0), (20.0, 20.0, 40.0), (40.0, 20.0, 40.0), (19.99, 20.0, 40.0), (40.01, 20.0, 40.0),
                        (2.4, 2.2, 2.6), (2.6000000000001, 2.2, 2.6), (5.0, None, None)]:
        add("status_cont", {"value": val, "min": lo, "max": hi}, _d(status_cont, val, lo, hi))
    add("status_cont", {"value": 1.0, "min": 5.0, "max": 2.0}, _d(status_cont, 1.0, 5.0, 2.0), "ters aralık")
    return v

if __name__ == "__main__":
    vs = vektorler()
    if "--ozet" in sys.argv:
        for e in vs: print(e["fonk"], e["girdi"], "->", e["beklenen"])
    else:
        print(json.dumps(vs, ensure_ascii=False, indent=1))
