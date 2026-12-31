//! Endpoint tests of the water profile tools: `ProfileTool` and `DescribeProfile` on a real
//! engine in process. Needs PostgreSQL (`#[sqlx::test]`).

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{post, world};
use serde_json::{Value, json};
use sqlx::PgPool;

fn ions(ca: f64, mg: f64, na: f64, so4: f64, cl: f64, hco3: f64) -> Value {
    json!({"calcium_ppm": ca, "magnesium_ppm": mg, "sodium_ppm": na,
        "sulfate_ppm": so4, "chloride_ppm": cl, "bicarbonate_ppm": hco3})
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn profile_tool_ok(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/profile-tool",
        json!({
            "base": ions(50.0, 10.0, 15.0, 40.0, 30.0, 150.0),
            "base_l": 20.0,
            "dilution": ions(0.0, 0.0, 0.0, 0.0, 0.0, 0.0),
            "dilution_l": 5.0,
            "target": ions(100.0, 15.0, 20.0, 250.0, 60.0, 150.0),
            "excluded": ["chalk"]
        }),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["engine_version"].is_string(), "{}", r.body);
    let mix = &r.body["mix"];
    // 20 L base plus 5 L dilution water: the mix is 4/5 of the base profile.
    let ca = mix["calcium_ppm"].as_f64().unwrap();
    assert!((ca - 40.0).abs() < 1e-6, "{ca}");
    let hco3 = mix["bicarbonate_ppm"].as_f64().unwrap();
    assert!((hco3 - 120.0).abs() < 1e-6, "{hco3}");
    assert!(r.body["additions"].is_array(), "{}", r.body);
    assert!(r.body["best_fit"].is_object(), "{}", r.body);
    assert!(r.body["residual_ppm"].is_number(), "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn profile_tool_validation(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/profile-tool",
        json!({
            "base": ions(50.0, 10.0, 15.0, 40.0, 30.0, 150.0),
            "base_l": 20.0,
            "target": ions(100.0, 15.0, 20.0, 250.0, 60.0, 150.0)
        }),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    assert_eq!(r.body["errors"][0]["field"], "/dilution");
    assert_eq!(r.body["errors"][0]["code"], "required");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn profile_describe_ok(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/profile-describe",
        json!({"ions": ions(50.0, 10.0, 0.0, 40.0, 30.0, 150.0)}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["engine_version"].is_string(), "{}", r.body);
    assert!(r.body["alkalinity_ppm"].as_f64().unwrap() > 0.0);
    assert!(r.body["hardness_ppm"].as_f64().unwrap() > 0.0);
    assert!(r.body["residual_alkalinity_ppm"].is_number());
    assert!(r.body["sulfate_chloride_ratio"].is_number());
    assert_eq!(r.body["balance"], json!("balanced"));
    assert!(r.body["color_min_srm"].as_f64().unwrap() > 0.0);
    assert!(r.body["color_max_srm"].as_f64().unwrap() > r.body["color_min_srm"].as_f64().unwrap());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn profile_describe_validation(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(&w, "/tools/profile-describe", json!({"ions": {}})).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    assert_eq!(r.body["errors"][0]["field"], "/ions/calcium_ppm");
    assert_eq!(r.body["errors"][0]["code"], "required");
}
