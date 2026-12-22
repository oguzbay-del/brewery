//! Regression tests of the recipe calculation fixes of 2026-12-22: the extract OG volume
//! (#1885), the cells of a dry yeast without cells per pack (#1886), the yeast cells of a scaled
//! recipe (#1887) and the acid malt term of the mash pH (#1888). Needs PostgreSQL
//! (`#[sqlx::test]`); the engine runs in process.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{post, world};
use serde_json::{Value, json};
use sqlx::PgPool;

fn close(name: &str, a: f64, b: f64) {
    assert!((a - b).abs() < 1e-9, "{name}: {a} != {b}");
}

fn f(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("not a number: {v}"))
}

async fn create(w: &domain::World, version: Value) -> String {
    let r = post(w, "/recipes", json!({"name": "Test", "version": version})).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["draft_version_id"].as_str().unwrap().to_owned()
}

async fn calculate(w: &domain::World, draft: &str) -> Value {
    let c = post(w, &format!("/recipe-versions/{draft}/calculate"), json!({})).await;
    assert_eq!(c.status, StatusCode::OK, "{}", c.body);
    c.body
}

fn extract_version() -> Value {
    json!({
        "kind": "extract", "batch_volume_l": 20.0, "boil_volume_l": 25.0,
        "boil_time_min": 60.0, "efficiency_pct": 72.0,
        "fermentables": [
            {"name": "Dry extract", "amount_kg": 3.0, "grain_type": "dry_extract",
             "yield_pct": 95.0, "color_srm": 4.0, "usage": "boil"}
        ],
        "yeasts": [
            {"name": "Ale", "form": "liquid", "min_attenuation_pct": 73.0,
             "max_attenuation_pct": 77.0, "total_cells_billion": 100.0, "packs": 1.0}
        ]
    })
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn extract_recipe_takes_the_og_volume_from_batch_plus_trub(pool: PgPool) {
    // #1885: no equipment, so the pre-trub volume is not set. Spec 05 §5.5 gives batch plus
    // trub; spec 01 §3.3 reads the OG of an extract recipe at that volume.
    let w = world(&pool).await;
    let plain = calculate(&w, &create(&w, extract_version()).await).await;
    let og = f(&plain["og_sg"]);
    assert!(og > 1.03, "{plain}");
    assert!(f(&plain["abv_pct"]) > 0.0, "{plain}");
    assert!(f(&plain["carbohydrates_g_per_100ml"]) > 0.0, "{plain}");

    // Trub loss 1 L: the same points in 21 L in place of 20 L.
    let eq = post(
        &w,
        "/equipment",
        json!({"name": "Kettle", "batch_volume_l": 20.0, "efficiency_pct": 72.0,
            "trub_loss_l": 1.0, "boil_off_l_per_h": 4.0, "cooling_shrinkage_pct": 4.0,
            "boil_time_min": 60.0}),
    )
    .await;
    assert_eq!(eq.status, StatusCode::CREATED, "{}", eq.body);
    let mut version = extract_version();
    version["equipment_id"] = eq.body["id"].clone();
    let trub = calculate(&w, &create(&w, version).await).await;
    close(
        "points",
        (f(&trub["og_sg"]) - 1.0) * 21.0,
        (og - 1.0) * 20.0,
    );
}

fn yeast_version(yeast: &Value) -> Value {
    json!({
        "kind": "all_grain", "batch_volume_l": 20.0, "boil_volume_l": 25.0,
        "boil_time_min": 60.0, "efficiency_pct": 72.0,
        "fermentables": [
            {"name": "Pale malt", "amount_kg": 4.5, "grain_type": "grain", "yield_pct": 80.0,
             "color_srm": 2.0}
        ],
        "yeasts": [yeast]
    })
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn dry_yeast_without_cells_per_pack_counts_cells_from_the_mass(pool: PgPool) {
    // #1886: a library dry yeast has no cells per pack. Spec 04 §1.5 weight mode: 10 billion
    // cells per gram of dry yeast. The summary takes the cells of the yeast plan.
    let w = world(&pool).await;
    let draft = create(
        &w,
        yeast_version(&json!({"name": "SafAle US-05", "form": "dry",
            "min_attenuation_pct": 78.0, "max_attenuation_pct": 82.0,
            "packs": 1.0, "amount_kg": 0.011, "viability_pct": 100.0})),
    )
    .await;
    let c = calculate(&w, &draft).await;
    let yeast = &c["yeast"];
    close("available", f(&yeast["cells_available_billion"]), 110.0);
    close(
        "summary",
        f(&c["est_cells_ml"]),
        f(&yeast["pitched_m_per_ml"]),
    );
    close("per mL", f(&c["est_cells_ml"]), 110.0 * 1000.0 / 20_000.0);

    // Only the viable cells typed on the line: the plan keeps them.
    let draft = create(
        &w,
        yeast_version(&json!({"name": "Ale", "form": "liquid",
            "min_attenuation_pct": 73.0, "max_attenuation_pct": 77.0,
            "viable_cells_billion": 150.0, "packs": 1.0})),
    )
    .await;
    let c = calculate(&w, &draft).await;
    close("viable", f(&c["yeast"]["cells_available_billion"]), 150.0);
    close(
        "summary",
        f(&c["est_cells_ml"]),
        f(&c["yeast"]["pitched_m_per_ml"]),
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn scaling_multiplies_the_packs_not_the_cells_of_one_pack(pool: PgPool) {
    // #1887: factor 2 doubles the packs; the cells of one pack and the cells per mL stay.
    let w = world(&pool).await;
    let draft = create(
        &w,
        yeast_version(&json!({"name": "Ale", "form": "liquid",
            "min_attenuation_pct": 73.0, "max_attenuation_pct": 77.0,
            "total_cells_billion": 100.0, "viability_pct": 97.0, "packs": 1.0})),
    )
    .await;
    let source = calculate(&w, &draft).await;
    let s = post(
        &w,
        &format!("/recipe-versions/{draft}/scale"),
        json!({"factor": 2.0}),
    )
    .await;
    assert_eq!(s.status, StatusCode::OK, "{}", s.body);
    let y = &s.body["yeasts"][0];
    close("packs", f(&y["packs"]), 2.0);
    close("cells per pack", f(&y["total_cells_billion"]), 100.0);
    let summary = &s.body["summary"];
    close(
        "available",
        f(&summary["yeast"]["cells_available_billion"]),
        2.0 * f(&source["yeast"]["cells_available_billion"]),
    );
    close(
        "per mL",
        f(&summary["est_cells_ml"]),
        f(&source["est_cells_ml"]),
    );
}

const SOURCE_IONS: &str = r#"{"calcium_ppm": 50.0, "magnesium_ppm": 10.0, "sodium_ppm": 15.0,
    "sulfate_ppm": 40.0, "chloride_ppm": 30.0, "bicarbonate_ppm": 150.0}"#;

async fn mash_recipe(w: &domain::World, second: Value) -> String {
    create(
        w,
        json!({
            "kind": "all_grain", "batch_volume_l": 20.0, "boil_volume_l": 25.0,
            "boil_time_min": 60.0, "efficiency_pct": 72.0,
            "fermentables": [
                {"name": "Pale malt", "amount_kg": 4.5, "grain_type": "grain",
                 "yield_pct": 80.0, "color_srm": 2.0},
                second
            ],
            "mash_snapshot": {"schema_version": 1, "grain_temp_c": 20.0, "steps": [
                {"kind": "infusion", "temp_c": 66.0, "infusion_l": 15.0, "time_min": 60.0}]},
            "water_snapshot": {"source": {"name": "Tap", "calcium_mg_l": 50.0,
                "magnesium_mg_l": 10.0, "sodium_mg_l": 15.0, "sulfate_mg_l": 40.0,
                "chloride_mg_l": 30.0, "bicarbonate_mg_l": 150.0, "ph": 7.5},
                "target_ph": 5.4}
        }),
    )
    .await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn acid_malt_lowers_the_mash_ph(pool: PgPool) {
    // #1888: formuller/03 §5.4b. The same grist with an acid malt of 2 % acid, a malt of
    // another name, and an acid malt without an acid share.
    let w = world(&pool).await;
    let malt = |name: &str, acid: Option<f64>| {
        let mut l = json!({"name": name, "amount_kg": 0.6, "grain_type": "grain",
            "yield_pct": 58.7, "color_srm": 3.0});
        if let Some(a) = acid {
            l["acid_pct"] = json!(a);
        }
        l
    };
    let acid = calculate(
        &w,
        &mash_recipe(&w, malt("Acidulated Malt", Some(2.0))).await,
    )
    .await;
    let other = calculate(&w, &mash_recipe(&w, malt("Pilsner malt", Some(2.0))).await).await;
    let no_pct = calculate(&w, &mash_recipe(&w, malt("Acid Malt", None)).await).await;
    let ph = |c: &Value| f(&c["water_profile"]["mash_ph"]["adjusted_ph"]);
    assert!(ph(&acid) < ph(&other), "{} !< {}", ph(&acid), ph(&other));
    close("no acid share", ph(&no_pct), ph(&other));
    assert_eq!(
        acid["water_profile"]["inputs"]["ignored"],
        json!([]),
        "{}",
        acid["water_profile"]
    );
    let ignored = &no_pct["water_profile"]["inputs"]["ignored"];
    assert_eq!(ignored[0]["reason"], "no_acid_pct", "{ignored}");
    assert_eq!(ignored[0]["name"], "Acid Malt", "{ignored}");

    // The same engine result as the water tool with the acid malt grain (the vectors of
    // formuller/03 test the engine term).
    let wp = &acid["water_profile"];
    let water = &acid["water"];
    let ions: Value = serde_json::from_str(SOURCE_IONS).unwrap();
    let tool = post(
        &w,
        "/tools/water-calculate",
        json!({
            "kind": "all_grain",
            "waters": [{"amount_l": wp["inputs"]["source"]["amount_l"], "ph": 7.5,
                "ions": ions}],
            "salts": [],
            "volumes": {"mash_water_l": water["mash_water_l"], "sparge_l": water["sparge_l"],
                "boil_l": water["preboil_l"], "post_boil_l": water["postboil_l"],
                "cool_loss_l": water["cool_loss_l"], "trub_loss_l": 0.0, "batch_l": 20.0,
                "has_boil_ingredients": false},
            "mash_ph": {"grains": [
                    {"amount_kg": 4.5, "color_srm": 2.0, "kind": "grain"},
                    {"amount_kg": 0.6, "color_srm": 3.0, "kind": "grain", "acid_malt": true,
                     "acid_pct": 2.0}],
                "mash_thickness_l_per_kg": wp["inputs"]["mash_thickness_l_per_kg"],
                "acids": [], "target_ph": 5.4}
        }),
    )
    .await;
    assert_eq!(tool.status, StatusCode::OK, "{}", tool.body);
    for key in ["grist_ph", "estimated_ph", "adjusted_ph"] {
        close(key, f(&wp["mash_ph"][key]), f(&tool.body["mash_ph"][key]));
    }
}
