//! Endpoint tests of the tools of `src/tools_blend.rs` on a real engine in process. Needs
//! PostgreSQL (`#[sqlx::test]`).

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{post, world};
use serde_json::{Value, json};
use sqlx::PgPool;

async fn ok(w: &domain::World, tool: &str, body: Value) -> Value {
    let r = post(w, &format!("/tools/{tool}"), body).await;
    assert_eq!(r.status, StatusCode::OK, "{tool}: {}", r.body);
    assert!(r.body["engine_version"].is_string(), "{tool}: stamp");
    r.body
}

fn near(v: &Value, key: &str, expected: f64, tol: f64) {
    let got = v[key].as_f64().unwrap_or_else(|| panic!("{key} in {v}"));
    assert!((got - expected).abs() <= tol, "{key}: {got} vs {expected}");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn blend(pool: PgPool) {
    let w = world(&pool).await;
    let v = ok(
        &w,
        "blend",
        json!({"components": [
            {"source": "tank-a", "volume_l": 15.0, "abv_pct": 5.2, "ibu": 35.0,
                "color_srm": 8.0, "co2_vol": 2.4, "extract_p": 12.5},
            {"source": "tank-b", "volume_l": 5.0, "abv_pct": 6.5, "ibu": 55.0,
                "color_srm": 20.0, "co2_vol": 2.4, "extract_p": 14.0}]}),
    )
    .await;
    // Volume 15 + 5 = 20 L, and the blend values lie between the two components.
    near(&v, "volume_l", 20.0, 1e-9);
    let abv = v["abv_pct"].as_f64().unwrap();
    assert!(abv > 5.2 && abv < 6.5, "{abv}");
    let ibu = v["ibu"].as_f64().unwrap();
    assert!(ibu > 35.0 && ibu < 55.0, "{ibu}");
    let srm = v["color_srm"].as_f64().unwrap();
    assert!(srm > 8.0 && srm < 20.0, "{srm}");
    near(&v, "co2_vol", 2.4, 1e-9);

    // Invalid: the volume of a component is out of range.
    let r = post(
        &w,
        "/tools/blend",
        json!({"components": [
            {"source": "tank-a", "volume_l": -5.0, "abv_pct": 5.2, "ibu": 35.0,
                "color_srm": 8.0, "co2_vol": 2.4, "extract_p": 12.5}]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    assert_eq!(r.body["errors"][0]["field"], "/components/0/volume_l");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn blend_to_target(pool: PgPool) {
    let w = world(&pool).await;
    let v = ok(
        &w,
        "blend-to-target",
        json!({"first_volume_l": 15.0, "first_value": 30.0, "second_value": 60.0,
            "target_value": 40.0}),
    )
    .await;
    // 30 is 10 below the target and 60 is 20 above: the second component is half the first.
    assert!(v["second_volume_l"].as_f64().unwrap() > 0.0);

    // Invalid: the first volume is out of range.
    let r = post(
        &w,
        "/tools/blend-to-target",
        json!({"first_volume_l": -1.0, "first_value": 30.0, "second_value": 60.0,
            "target_value": 40.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    assert_eq!(r.body["errors"][0]["field"], "/first_volume_l");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn yeast_reuse(pool: PgPool) {
    let w = world(&pool).await;
    let v = ok(
        &w,
        "yeast-reuse",
        json!({"pitch_rate_m_ml_p": 1.0, "wort_volume_l": 20.0, "wort_extract_p": 12.0,
            "count": {"total_counted": 250.0, "squares_counted": 5.0, "dilution": 10.0},
            "stain": {"unstained": 90.0, "stained": 10.0},
            "generation": 3.0, "harvest_age_days": 5.0, "history_differs": false}),
    )
    .await;
    assert!(v["cells_needed_billion"].as_f64().unwrap() > 0.0);
    assert!(v["slurry_volume_ml"].as_f64().unwrap() > 0.0);
    assert!(v["viability_pct"].is_number());
    assert!(v["warnings"].is_array());

    // Invalid: a counter is not a number.
    let r = post(
        &w,
        "/tools/yeast-reuse",
        json!({"pitch_rate_m_ml_p": 1.0, "wort_volume_l": 20.0, "wort_extract_p": 12.0,
            "count": {"total_counted": "many", "squares_counted": 5.0, "dilution": 10.0},
            "generation": 3.0, "harvest_age_days": 5.0, "history_differs": false}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    assert_eq!(r.body["errors"][0]["field"], "/count/total_counted");
    assert_eq!(r.body["errors"][0]["code"], "invalid_type");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn malt_analysis(pool: PgPool) {
    let w = world(&pool).await;
    let v = ok(
        &w,
        "malt-analysis",
        json!({"lab": {"fine_grind_dry_pct": 80.0, "moisture_pct": 4.5,
            "fine_coarse_diff_pct": 1.0}, "color_ebc": 8.0}),
    )
    .await;
    // The as-is extract is below the dry-basis extract: the moisture is taken off.
    let as_is = v["fine_grind_as_is_pct"].as_f64().unwrap();
    assert!(as_is > 0.0 && as_is < 80.0, "{as_is}");
    assert!(v["potential_sg"].as_f64().unwrap() > 1.0);
    assert!(v["ppg"].as_f64().unwrap() > 0.0);
    assert!(v["color_srm"].as_f64().unwrap() > 0.0);

    // Invalid: the lab values are missing.
    let r = post(&w, "/tools/malt-analysis", json!({"color_ebc": 8.0})).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    assert_eq!(r.body["errors"][0]["field"], "/lab");
    assert_eq!(r.body["errors"][0]["code"], "required");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn diastatic_check(pool: PgPool) {
    let w = world(&pool).await;
    let v = ok(
        &w,
        "diastatic-check",
        json!({"grains": [
            {"amount_kg": 4.0, "diastatic_power_lintner": 120.0},
            {"amount_kg": 1.0, "diastatic_power_lintner": 0.0}],
            "threshold_lintner": 35.0}),
    )
    .await;
    let avg = v["average_lintner"].as_f64().unwrap();
    assert!(avg > 0.0 && avg < 120.0, "{avg}");
    assert_eq!(v["low_diastatic_power"], json!(false));

    // Invalid: a grain amount is out of range.
    let r = post(
        &w,
        "/tools/diastatic-check",
        json!({"grains": [
            {"amount_kg": -1.0, "diastatic_power_lintner": 120.0}],
            "threshold_lintner": 35.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    assert_eq!(r.body["errors"][0]["field"], "/grains/0/amount_kg");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn label_energy(pool: PgPool) {
    let w = world(&pool).await;
    let v = ok(
        &w,
        "label-energy",
        json!({"og_sg": 1.050, "fg_sg": 1.010, "protein_g_100ml": 0.4}),
    )
    .await;
    assert!(v["abv_pct"].as_f64().unwrap() > 0.0);
    near(&v, "protein_g", 0.4, 0.05);
    assert!(v["energy_kj"].as_i64().unwrap() > 0);
    assert_eq!(v["declaration"], json!("energy_optional"));

    // Invalid: the OG is out of range.
    let r = post(
        &w,
        "/tools/label-energy",
        json!({"og_sg": 3.0, "fg_sg": 1.010}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    assert_eq!(r.body["errors"][0]["field"], "/og_sg");
}
