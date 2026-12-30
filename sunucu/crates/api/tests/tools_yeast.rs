//! Endpoint tests of the yeast tools (mead nutrients, wine stabilizers, backsweeten) on a real
//! engine in process.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{post, world};
use serde_json::{Value, json};
use sqlx::PgPool;

fn near(v: &Value, key: &str, expected: f64, tol: f64) {
    let got = v[key].as_f64().unwrap_or_else(|| panic!("{key} in {v}"));
    assert!((got - expected).abs() <= tol, "{key}: {got} vs {expected}");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn mead_nutrients_success(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/mead-nutrients",
        json!({"og_sg": 1.100, "volume_l": 19.0, "honey_pct": 100.0, "nitrogen": "low",
            "method": "tosna", "yeast_g": 5.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["engine_version"].is_string());
    // 5 g of yeast at 0.05 g GoFerm per mL of 25 mL/g water: 125 mL and 6.25 g.
    near(&r.body, "goferm_g", 6.25, 1e-6);
    near(&r.body, "hydrate_water_ml", 125.0, 1e-6);
    let total = r.body["nutrient_total_g"].as_f64().unwrap();
    let per = r.body["nutrient_per_addition_g"].as_f64().unwrap();
    assert!(total > 0.0 && per > 0.0);
    // Four equal additions.
    near(&r.body, "nutrient_per_addition_g", total / 4.0, 1e-6);
    let added = r.body["yan_added_ppm"].as_f64().unwrap();
    let equiv = r.body["yan_equivalent_ppm"].as_f64().unwrap();
    // Fermaid-O: the equivalent is four times the added YAN.
    near(&r.body, "yan_equivalent_ppm", added * 4.0, 1e-6);
    assert!(equiv > 0.0);
    assert!(r.body["recommended_yeast_g"].as_f64().unwrap() > 0.0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn mead_nutrients_invalid_input(pool: PgPool) {
    let w = world(&pool).await;
    // Missing required fields: both enums are reported in one answer.
    let r = post(
        &w,
        "/tools/mead-nutrients",
        json!({"og_sg": 1.100, "volume_l": 19.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    let codes: Vec<&str> = r.body["errors"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["code"].as_str().unwrap())
        .collect();
    assert!(codes.contains(&"required"), "{codes:?}");
    // Unknown enum choice.
    let r = post(
        &w,
        "/tools/mead-nutrients",
        json!({"og_sg": 1.100, "volume_l": 19.0, "nitrogen": "extreme", "method": "tosna"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/nitrogen");
    assert_eq!(r.body["errors"][0]["code"], "invalid_choice");
    // Out of range gravity.
    let r = post(
        &w,
        "/tools/mead-nutrients",
        json!({"og_sg": 3.0, "volume_l": 19.0, "nitrogen": "low", "method": "tosna"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/og_sg");
    assert_eq!(r.body["errors"][0]["code"], "out_of_range");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn wine_stabilizers_success(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/wine-stabilizers",
        json!({"ph": 3.4, "volume_l": 19.0, "free_so2_ppm": 10.0, "target_so2_ppm": 35.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["engine_version"].is_string());
    let kmeta = r.body["kmeta_g"].as_f64().unwrap();
    let sorbate = r.body["sorbate_g"].as_f64().unwrap();
    assert!(kmeta > 0.0, "{kmeta}");
    assert!(sorbate > 0.0, "{sorbate}");
    assert!(r.body["recommended_so2_ppm"].as_f64().unwrap() > 0.0);
    // A target below the measured free SO2 gives a negative metabisulfite amount (not clamped).
    let r = post(
        &w,
        "/tools/wine-stabilizers",
        json!({"ph": 3.4, "volume_l": 19.0, "free_so2_ppm": 25.0, "target_so2_ppm": 20.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(
        r.body["kmeta_g"].as_f64().unwrap() < 0.0,
        "{}",
        r.body["kmeta_g"]
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn wine_stabilizers_invalid_input(pool: PgPool) {
    let w = world(&pool).await;
    // Missing volume.
    let r = post(&w, "/tools/wine-stabilizers", json!({"ph": 3.4})).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    assert_eq!(r.body["errors"][0]["field"], "/volume_l");
    assert_eq!(r.body["errors"][0]["code"], "required");
    // Out of range pH.
    let r = post(
        &w,
        "/tools/wine-stabilizers",
        json!({"ph": 12.0, "volume_l": 19.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/ph");
    assert_eq!(r.body["errors"][0]["code"], "out_of_range");
    // A pH outside the wine range is a field error.
    let r = post(
        &w,
        "/tools/wine-stabilizers",
        json!({"ph": 7.0, "volume_l": 19.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/ph");
    assert_eq!(r.body["errors"][0]["code"], "out_of_range");
    // A wrong type for a field is reported with the other errors.
    let r = post(
        &w,
        "/tools/wine-stabilizers",
        json!({"ph": "3.4", "volume_l": 19.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/ph");
    assert_eq!(r.body["errors"][0]["code"], "invalid_type");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn backsweeten_success(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/backsweeten",
        json!({"volume_l": 19.0, "beverage_sg": 0.998, "target_sg": 1.010, "agent": "honey"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["engine_version"].is_string());
    // Honey's potential is 82.5 Brix.
    near(&r.body, "agent_brix", 82.5, 1e-6);
    assert!(r.body["agent_l"].as_f64().unwrap() > 0.0);
    assert!(r.body["agent_kg"].as_f64().unwrap() > 0.0);
    // A custom potential replaces the agent's own value.
    let r = post(
        &w,
        "/tools/backsweeten",
        json!({"volume_l": 19.0, "beverage_sg": 0.998, "target_sg": 1.010, "agent": "other",
            "agent_brix": 15.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    near(&r.body, "agent_brix", 15.0, 1e-6);
    assert!(r.body["agent_l"].as_f64().unwrap() > 0.0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn backsweeten_invalid_input(pool: PgPool) {
    let w = world(&pool).await;
    // Unknown agent.
    let r = post(
        &w,
        "/tools/backsweeten",
        json!({"volume_l": 19.0, "beverage_sg": 0.998, "target_sg": 1.010, "agent": "seltzer"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    assert_eq!(r.body["errors"][0]["field"], "/agent");
    assert_eq!(r.body["errors"][0]["code"], "invalid_choice");
    // Missing target gravity and negative volume, reported together.
    let r = post(
        &w,
        "/tools/backsweeten",
        json!({"volume_l": -1.0, "beverage_sg": 0.998, "agent": "honey"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let fields: Vec<&str> = r.body["errors"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["field"].as_str().unwrap())
        .collect();
    assert!(fields.contains(&"/target_sg"), "{fields:?}");
    assert!(fields.contains(&"/volume_l"), "{fields:?}");
}
