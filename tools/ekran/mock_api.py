#!/usr/bin/env python3
"""Sample-data API for product screenshots. It is not a test double for the tests.

Serves `/v1/...` with invented brewery data and, with `--static`, the built web app.
Only GET answers and a few calculation POSTs exist. All names and numbers are sample data.
Dates are relative to the start time, so "today" and the calendar always have content.

Usage: python3 -I mock_api.py [--port 8080] [--static web/dist] [--log requests.log]
"""

import argparse
import datetime as dt
import json
import mimetypes
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

NOW = dt.datetime.now(dt.timezone.utc).replace(hour=9, minute=0, second=0, microsecond=0)


def uid(value):
    return f"0192f1c0-7a3b-7000-8000-{value:012d}"


def at(days=0, hours=0):
    return (NOW + dt.timedelta(days=days, hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")


def day(days=0):
    return (NOW + dt.timedelta(days=days)).strftime("%Y-%m-%d")


def stamps(days=-30):
    return {"version": 1, "created_at": at(days), "updated_at": at(-1)}


def page(items):
    return {"items": items, "next_cursor": None}


WORKSPACE = uid(1)
W = f"/v1/workspaces/{WORKSPACE}"
PERMISSIONS = [
    "batch.record", "billing.manage", "container.status", "container.manage", "cost.view",
    "data.export", "recipe.approve", "recipe.edit", "recipe.view", "reports.export",
    "users.manage", "workspace.manage",
]

SESSION = {
    "session": {"id": uid(2), "client": "web", "csrf_token": "sample", "created_at": at(-1), "expires_at": at(30)},
    "user": {"id": uid(3), "display_name": "Sample Brewer"},
    "workspaces": [{
        "id": WORKSPACE, "name": "Harbour Brewing Co.", "mode": "business", "region": "eu",
        "status": "active", "permissions": PERMISSIONS,
    }],
}
META = {"modules": [{"id": m, "enabled": True, "read_only": False}
                    for m in ["core", "stock", "production", "team", "devices"]]}

# name, style, og, fg, abv, ibu, srm, volume
RECIPE_SPECS = [
    ("Galata Pale Ale", "American Pale Ale", 1.052, 1.011, 5.4, 38, 8),
    ("Bosphorus IPA", "American IPA", 1.063, 1.013, 6.6, 62, 9),
    ("Night Ferry Porter", "Porter", 1.056, 1.015, 5.4, 30, 30),
    ("Moda Wit", "Witbier", 1.048, 1.010, 5.0, 14, 4),
    ("Aegean Lager", "Munich Helles", 1.047, 1.009, 5.0, 20, 4),
    ("Old Pier Stout", "Oatmeal Stout", 1.061, 1.018, 5.6, 34, 38),
]


def calc(spec):
    _, _, og, fg, abv, ibu, srm = spec
    return {"schema_version": 1, "engine_version": "1.4.0", "og_sg": og, "fg_sg": fg,
            "abv_pct": abv, "ibu": ibu, "color_srm": srm}


def recipe_id(i):
    return uid(100 + i)


def version_id(i):
    return uid(150 + i)


RECIPES = [{
    "id": recipe_id(i), "name": spec[0], "kind": "all_grain", "is_locked": False,
    "is_favorite": i in (0, 1), "tag_ids": [uid(170)] if i in (3, 4) else [],
    "folder_id": uid(180) if i < 3 else None,
    "draft_version_id": version_id(i), "approved_version_id": version_id(i),
    "calc_summary": calc(spec), **stamps(-60 + i * 7),
} for i, spec in enumerate(RECIPE_SPECS)]

FERMENTABLES = [
    {"id": uid(110), "name": "Pale Ale Malt", "amount_kg": 46.0, "color_srm": 3, "kind": "grain"},
    {"id": uid(111), "name": "Munich Malt", "amount_kg": 5.0, "color_srm": 9, "kind": "grain"},
    {"id": uid(112), "name": "Crystal 40", "amount_kg": 2.5, "color_srm": 40, "kind": "grain"},
]
HOPS = [
    {"id": uid(120), "name": "Magnum", "amount_kg": 0.12, "alpha_pct": 12.5, "usage": "boil", "form": "pellet", "time_min": 60},
    {"id": uid(121), "name": "Cascade", "amount_kg": 0.35, "alpha_pct": 6.2, "usage": "boil", "form": "pellet", "time_min": 10},
    {"id": uid(122), "name": "Citra", "amount_kg": 0.5, "alpha_pct": 13.1, "usage": "dry_hop", "form": "pellet", "time_min": 4320},
]
YEASTS = [{"id": uid(130), "name": "SafAle US-05", "packs": 8}]
MISCS = [{"id": uid(131), "name": "Irish moss", "amount": 0.025, "is_liquid": False, "usage": "boil"}]

WATER = [
    {"id": uid(700), "name": "Brewery well", "kind": "source", "calcium_mg_l": 62, "magnesium_mg_l": 11,
     "sodium_mg_l": 18, "sulfate_mg_l": 40, "chloride_mg_l": 35, "bicarbonate_mg_l": 150, "ph": 7.4, **stamps()},
    {"id": uid(701), "name": "Hoppy pale", "kind": "target", "calcium_mg_l": 120, "magnesium_mg_l": 12,
     "sodium_mg_l": 20, "sulfate_mg_l": 200, "chloride_mg_l": 70, "bicarbonate_mg_l": 40, "ph": 7.0, **stamps()},
]


def version(i):
    spec = RECIPE_SPECS[i]
    return {
        "id": version_id(i), "recipe_id": recipe_id(i), "number": 3, "status": "draft", "kind": "all_grain",
        "name": spec[0], "change_note": "More late hops", "approved_at": None,
        "batch_volume_l": 200, "boil_volume_l": 235, "boil_time_min": 60, "efficiency_pct": 75,
        "fermentables": FERMENTABLES, "hops": HOPS, "yeasts": YEASTS, "miscs": MISCS,
        "water_additions": [{"agent": "gypsum", "stage": "mash", "amount_kg": 0.04},
                            {"agent": "calcium_chloride", "stage": "mash", "amount_kg": 0.012}],
        "water_snapshot": {"source": {"water_profile_id": uid(700), "name": "Brewery well"},
                           "target": {"water_profile_id": uid(701), "name": "Hoppy pale"}},
        "calc_summary": calc(spec), **stamps(),
    }


def version_row(i, number, status):
    return {"id": version_id(i) if number == 3 else uid(160 + i), "recipe_id": recipe_id(i), "number": number,
            "status": status, "kind": "all_grain", "batch_volume_l": 200,
            "change_note": "More late hops" if number == 3 else None,
            "approved_at": at(-20) if status == "approved" else None, "created_at": at(-25), "version": 1}


# code, recipe index, stage, planned day offset, litres
BATCH_SPECS = [
    ("B-031", 0, "fermenting", -6, 200),
    ("B-032", 1, "brewing", 0, 200),
    ("B-030", 2, "conditioning", -18, 200),
    ("B-029", 3, "packaging", -22, 100),
    ("B-033", 4, "planned", 3, 200),
    ("B-034", 5, "planned", 9, 200),
    ("B-028", 0, "completed", -41, 200),
]


def batch_id(i):
    return uid(200 + i)


BATCHES = [{
    "id": batch_id(i), "code": code, "name": RECIPE_SPECS[r][0], "recipe_id": recipe_id(r),
    "recipe_version_id": version_id(r), "recipe_version_number": 3, "stage": stage,
    "planned_date": day(offset), "started_at": at(offset) if stage != "planned" else None,
    "target_volume_l": litres,
    "actual_volume_l": litres - 4 if stage in ("fermenting", "conditioning", "packaging", "completed") else None,
    **stamps(offset - 3),
} for i, (code, r, stage, offset, litres) in enumerate(BATCH_SPECS)]

VESSELS = [{
    "id": uid(300 + i), "name": name, "code": code, "kind": kind, "capacity_l": capacity,
    "cleaning_status": cleaning, "max_pressure_bar": 1.5, **stamps(-200),
} for i, (name, code, kind, capacity, cleaning) in enumerate([
    ("Fermenter 1", "FV-1", "fermenter", 250, "clean"), ("Fermenter 2", "FV-2", "fermenter", 250, "clean"),
    ("Bright tank 1", "BT-1", "brite", 250, "clean"), ("Fermenter 3", "FV-3", "fermenter", 250, "sanitized"),
    ("Fermenter 4", "FV-4", "fermenter", 500, "dirty")])]


# The brew day runs now, so the timer of the running step shows time that is left.
REAL_NOW = dt.datetime.now(dt.timezone.utc).replace(second=0, microsecond=0)


def clock(minutes):
    return (REAL_NOW + dt.timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%SZ")


def steps(batch):
    names = [("mash", "Mash in at 66 °C"), ("mash_step", "Mash out at 76 °C"), ("transfer", "Lauter and sparge"),
             ("boil", "Boil, 60 min"), ("boil", "Hop addition: Cascade"), ("boil", "Whirlpool"),
             ("cool", "Chill to 19 °C"), ("pitch", "Pitch yeast")]
    done = 2 if BATCH_SPECS[batch][2] == "brewing" else len(names)
    out = []
    for n, (kind, name) in enumerate(names):
        status = "done" if n < done else ("running" if n == done else "pending")
        start = (n - done) * 60 - 5
        out.append({
            "id": uid(1000 + batch * 20 + n), "batch_id": batch_id(batch), "position": n, "kind": kind,
            "name": name, "status": status, "planned_start_at": clock(start), "planned_end_at": clock(start + 60),
            "actual_start_at": clock(start) if status != "pending" else None,
            "actual_end_at": clock(start + 60) if status == "done" else None,
            "input_source": None, "payload": {}, "timers": [], "version": 1,
        })
    return out


def measurements(batch):
    gravity = [1.052, 1.046, 1.035, 1.025, 1.018, 1.014, 1.012]
    temps = [18.6, 19.0, 19.8, 20.1, 19.7, 19.2, 19.0]
    out = []
    for n, (sg, temp) in enumerate(zip(gravity, temps)):
        for kind, value in (("sg", sg), ("temp_c", temp)):
            out.append({"id": uid(2000 + len(out)), "batch_id": batch_id(batch), "kind": kind,
                        "value": value, "measured_at": at(n - 6), "source": "manual"})
    return out


def summary(batch):
    s = steps(batch)
    return {"batch": {"id": batch_id(batch), "code": BATCHES[batch]["code"], "name": BATCHES[batch]["name"],
                      "stage": BATCHES[batch]["stage"], "version": 1},
            "plan": {"og_sg": 1.052, "volume_l": 200}, "actual": {"og_sg": 1.053, "volume_l": 196},
            "steps": {"done": sum(x["status"] == "done" for x in s), "total": len(s), "items": s}}


# name, kind, unit, quantity, lot code
STOCK = [
    ("Pale Ale Malt", "fermentable", "kg", 320.0, "MLT-2611"), ("Munich Malt", "fermentable", "kg", 75.0, "MLT-2612"),
    ("Crystal 40", "fermentable", "kg", 22.5, "MLT-2588"), ("Cascade", "hop", "kg", 6.4, "HOP-2614"),
    ("Citra", "hop", "kg", 3.2, "HOP-2620"), ("Magnum", "hop", "kg", 1.1, "HOP-2571"),
    ("SafAle US-05", "yeast", "pack", 42, "YST-2630"), ("Irish moss", "misc", "kg", 0.8, "MSC-2502"),
]
INGREDIENTS = [{"id": uid(400 + i), "kind": kind, "name": name, "source": "user", "detail": {}, **stamps(-120)}
               for i, (name, kind, _, _, _) in enumerate(STOCK)]
LOTS = [{"id": uid(410 + i), "ingredient_id": uid(400 + i), "ingredient_name": name, "ingredient_kind": kind,
         "lot_code": lot, "unit": unit, "quantity": qty, "received_on": day(-20), "expires_on": day(200 - i * 20),
         **stamps(-20)} for i, (name, kind, unit, qty, lot) in enumerate(STOCK)]
TOTALS = {"items": [{"ingredient_id": uid(400 + i), "ingredient_name": name, "ingredient_kind": kind, "unit": unit,
                     "lots": 1, "quantity": qty, "cached_quantity": qty}
                    for i, (name, kind, unit, qty, _) in enumerate(STOCK)],
          "warnings": []}
SHOPPING = page([{"id": uid(450 + n), "ingredient_id": uid(400 + i), "ingredient_name": STOCK[i][0],
                  "quantity": qty, "unit": STOCK[i][2], "checked": n == 2, **stamps(-2)}
                 for n, (i, qty) in enumerate([(5, 2.0), (4, 4.0), (6, 20)])])

EQUIPMENT = {"id": uid(500), "name": "2 hL brewhouse", "batch_volume_l": 200, "boil_volume_l": 235,
             "boil_time_min": 60, "efficiency_pct": 75, "is_default": True, **stamps(-300)}

BOARD = {
    "columns": [{"stage": stage, "batches": [{
        "batch_id": batch_id(i), "recipe_name": BATCHES[i]["name"], "day": d, "reading_stale": i == 2,
        "vessel": {"id": uid(300 + v), "name": VESSELS[v]["name"]}, "next_step": step,
        "last_reading_at": at(-3 if i == 2 else 0),
    }]} for stage, i, v, d, step in [
        ("brewing", 1, 3, 0, "Lauter and sparge"), ("fermenting", 0, 0, 6, "Dry hop"),
        ("conditioning", 2, 1, 18, "Gravity check"), ("packaging", 3, 2, 22, "Keg filling")]],
    "unassigned_vessels": [{"id": uid(304), "name": "Fermenter 4"}],
}
TODAY = {
    "date": day(), "unread_notification_count": 2,
    "brew_days": [{"batch_id": batch_id(1), "recipe_name": BATCHES[1]["name"], "planned_at": at(0),
                   "next_step": "Lauter and sparge"}],
    "active_batches": [{"batch_id": batch_id(i), "stage": BATCHES[i]["stage"], "next_step_due_at": at(0, i + 2)}
                       for i in (1, 0, 2, 3)],
    "due_tasks": [{"batch_id": batch_id(0), "step_id": uid(1001), "due_at": at(0, 2), "kind": "dry_hop"},
                  {"batch_id": batch_id(2), "step_id": uid(1041), "due_at": at(0, 5), "kind": "cold_crash"}],
    "notifications": [{"id": uid(250), "kind": "task", "title": "Gravity reading due: FV-1", "created_at": at(0)},
                      {"id": uid(251), "kind": "stock", "title": "Magnum is running low", "created_at": at(-1)}],
}
PRODUCTION_TODAY = {"date": day(), "items": [
    {"id": uid(1100 + n), "batch_id": batch_id(i), "batch_code": BATCHES[i]["code"],
     "batch_name": BATCHES[i]["name"], "batch_stage": BATCHES[i]["stage"], "kind": kind, "name": name,
     "position": n, "status": "pending", "planned_start_at": at(0, n + 1), "planned_end_at": at(0, n + 2)}
    for n, (i, kind, name) in enumerate([(1, "boil", "Boil, 60 min"), (0, "gravity", "Gravity reading"),
                                        (3, "package", "Fill kegs")])]}
TANK_TOUR = {"date": day(), "items": [{
    "vessel_id": uid(300 + v), "vessel_name": VESSELS[v]["name"], "status": "in_use" if i is not None else "empty",
    "batch_id": batch_id(i) if i is not None else None,
    "batch_name": BATCHES[i]["name"] if i is not None else None,
    "days_in_vessel": d, "alerts": [],
} for v, i, d in [(0, 0, 6), (1, 2, 9), (2, 3, 2), (3, 1, 0), (4, None, None)]]}
CALENDAR = {"items": [{"batch_id": b["id"], "code": b["code"], "name": b["name"], "planned_date": b["planned_date"],
                       "stage": b["stage"], "steps": []} for b in BATCHES if b["stage"] != "completed"]}

STYLE_GUIDE = {"id": uid(600), "name": "BJCP 2021", "source": "bjcp", "year": 2021, **stamps(-400)}
STYLE = {"id": uid(601), "guide_id": uid(600), "name": "American Pale Ale", "code": "18B", "source": "bjcp",
         "og_min_sg": 1.045, "og_max_sg": 1.06, "fg_min_sg": 1.01, "fg_max_sg": 1.015, "ibu_min": 30,
         "ibu_max": 50, "srm_min": 5, "srm_max": 10, "abv_min_pct": 4.5, "abv_max_pct": 6.2, **stamps(-400)}
STYLE_FIT = {"style_id": uid(601), "recipe_version_id": version_id(0), "overall_within_count": 3,
             "metrics": [{"key": k, "value": v, "min": lo, "max": hi, "status": "within"}
                         for k, v, lo, hi in [("og", 1.052, 1.045, 1.06), ("ibu", 38, 30, 50), ("srm", 8, 5, 10)]]}
WATER_RESULT = {"water_profile": {
    "water_ph": 7.4, "mash_ph": {"estimated_ph": 5.52, "adjusted_ph": 5.38, "grist_ph": 5.61},
    "mash_stats": {"alkalinity_ppm": 123, "hardness_ppm": 200, "residual_alkalinity_ppm": 41,
                   "sulfate_chloride_ratio": 2.8},
    "mash": {"calcium_ppm": 121, "sulfate_ppm": 196, "chloride_ppm": 69},
    "inputs": {"mash_thickness_l_per_kg": 3, "target_ph": 5.4, "ignored": []}, "warnings": []}}
COST = {"volume_l": 200, "estimated": False, "total_cost": "184.00", "cost_per_l": "0.92", "currency": "EUR",
        "lines": [], "unpriced": []}


def brew_package(i):
    return {"id": uid(240 + i), "batch_id": batch_id(i), "content_version": 1, "content": {},
            "signature": "sample", "key_id": "sample", "created_at": at(0)}


# Sample names that a Turkish brewery would type in Turkish. The app shows them as data.
TURKISH = {
    "Mash in at 66 °C": "66 °C'de mash", "Mash out at 76 °C": "76 °C'de mash sonu",
    "Lauter and sparge": "Süzme ve yıkama", "Boil, 60 min": "Kaynatma, 60 dk",
    "Hop addition: Cascade": "Şerbetçiotu ekleme: Cascade", "Chill to 19 °C": "19 °C'ye soğutma",
    "Pitch yeast": "Maya ekleme", "More late hops": "Geç şerbetçiotu artırıldı", "Dry hop": "Kuru şerbetçiotu",
    "Gravity check": "Yoğunluk kontrolü", "Gravity reading": "Yoğunluk ölçümü", "Keg filling": "Fıçı dolumu",
    "Fill kegs": "Fıçı dolumu", "Gravity reading due: FV-1": "Yoğunluk ölçümü zamanı: FV-1",
    "Magnum is running low": "Magnum azalıyor", "Brewery well": "Kuyu suyu", "Hoppy pale": "Şerbetçiotlu pale",
    "House beers": "Sürekli biralar", "Seasonal": "Mevsimlik",
    "Fermenter 1": "Fermentör 1", "Fermenter 2": "Fermentör 2", "Fermenter 3": "Fermentör 3",
    "Fermenter 4": "Fermentör 4", "Bright tank 1": "Berraklaştırma tankı 1",
}


def translate(value):
    if isinstance(value, dict):
        return {k: translate(v) for k, v in value.items()}
    if isinstance(value, list):
        return [translate(v) for v in value]
    return TURKISH.get(value, value) if isinstance(value, str) else value


def routes():
    exact = {
        "/v1/me/session": SESSION,
        "/v1/meta": META,
        f"{W}/recipes": page(RECIPES),
        f"{W}/folders": page([{"id": uid(180), "name": "House beers", **stamps()}]),
        f"{W}/tags": page([{"id": uid(170), "name": "Seasonal", **stamps()}]),
        f"{W}/batches": page(BATCHES),
        f"{W}/vessels": page(VESSELS),
        f"{W}/equipment": page([EQUIPMENT]),
        f"{W}/equipment/{uid(500)}": EQUIPMENT,
        f"{W}/ingredients": page(INGREDIENTS),
        f"{W}/stock/lots": page(LOTS),
        f"{W}/stock/totals": TOTALS,
        f"{W}/shopping-list": SHOPPING,
        f"{W}/production/board": BOARD,
        f"{W}/production/today": PRODUCTION_TODAY,
        f"{W}/today": TODAY,
        f"{W}/tank-tour": TANK_TOUR,
        f"{W}/agent-records": {"items": []},
        f"{W}/calendar": CALENDAR,
        f"{W}/water-profiles": page(WATER),
        f"{W}/style-guides": page([STYLE_GUIDE]),
        f"{W}/style-guides/{uid(600)}/styles": page([STYLE]),
        f"{W}/styles": page([STYLE]),
        f"{W}/styles/{uid(601)}": STYLE,
        f"{W}/notifications": page([]),
        f"{W}/dashboard-views": {"views": []},
        f"{W}/fermentation-profiles": page([]),
        f"{W}/mash-profiles": page([]),
    }
    for i, recipe in enumerate(RECIPES):
        exact[f"{W}/recipes/{recipe['id']}"] = recipe
        exact[f"{W}/recipes/{recipe['id']}/versions"] = page([version_row(i, 3, "draft"), version_row(i, 2, "approved")])
        exact[f"{W}/recipes/{recipe['id']}/style-fit"] = {**STYLE_FIT, "recipe_version_id": version_id(i)}
        exact[f"{W}/recipes/{recipe['id']}/edit-session"] = None
        exact[f"{W}/recipe-versions/{version_id(i)}"] = version(i)
    for i, batch in enumerate(BATCHES):
        base = f"{W}/batches/{batch['id']}"
        exact[base] = batch
        exact[f"{base}/steps"] = page(steps(i))
        exact[f"{base}/measurements"] = page(measurements(i))
        exact[f"{base}/summary"] = summary(i)
        exact[f"{base}/actuals"] = {"items": []}
        exact[f"{base}/deviations"] = {"items": []}
        exact[f"{base}/brew-day-package"] = brew_package(i)
    return exact


GET = routes()


SCAN_TANK = {"kind": "vessel", "id": uid(300), "label": "FV-1", "scan_code_id": uid(900), "actions": ["view"],
             "vessel": {k: VESSELS[0][k] for k in ("id", "code", "name", "kind", "capacity_l", "cleaning_status")}}


def post_answer(path):
    if path == f"{W}/scan/resolve":
        return SCAN_TANK
    if path.endswith("/calculate") and "/recipe-versions/" in path:
        version = path.split("/")[-2]
        spec = next((x for i, x in enumerate(RECIPE_SPECS) if version_id(i) == version), RECIPE_SPECS[0])
        return {**calc(spec), **WATER_RESULT}
    if path.endswith("/cost"):
        return COST
    return None


class Handler(BaseHTTPRequestHandler):
    static = None
    log = None

    def log_message(self, *_):
        pass

    def send(self, status, body, content_type="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        if content_type == "application/json":
            self.send_header("ETag", '"1"')
        self.end_headers()
        self.wfile.write(body)

    def record(self, status):
        if self.log:
            with open(self.log, "a", encoding="utf-8") as out:
                out.write(f"{status} {self.command} {self.path}\n")

    def answer(self, value):
        if (self.headers.get("Accept-Language") or "").startswith("tr"):
            value = translate(value)
        self.record(200)
        self.send(200, json.dumps(value).encode())

    def missing(self):
        self.record(404)
        body = {"type": "about:blank", "title": "Not found", "status": 404, "code": "not_found"}
        self.send(404, json.dumps(body).encode(), "application/problem+json")

    def do_GET(self):
        path, _, query = self.path.partition("?")
        if path.startswith("/v1/"):
            start = re.search(r"(?:^|&)from=(\d{4}-\d{2}-\d{2})", query)
            if path == f"{W}/calendar" and start:
                return self.answer({"items": [x for x in CALENDAR["items"] if x["planned_date"] >= start[1]]})
            if path in GET:
                return self.answer(GET[path])
            return self.missing()
        if self.static:
            name = os.path.normpath(os.path.join(self.static, path.lstrip("/")))
            if not name.startswith(self.static) or not os.path.isfile(name):
                name = os.path.join(self.static, "index.html")
            with open(name, "rb") as handle:
                return self.send(200, handle.read(), mimetypes.guess_type(name)[0] or "application/octet-stream")
        return self.missing()

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        value = post_answer(self.path.split("?", 1)[0])
        return self.answer(value) if value is not None else self.missing()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--static")
    parser.add_argument("--log")
    args = parser.parse_args()
    Handler.static = os.path.abspath(args.static) if args.static else None
    Handler.log = args.log
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
