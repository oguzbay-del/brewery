//! Endpoint tests of the mash tools: sparge plan, mash schedule, decoction volume and total
//! water, on a real engine in process.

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

fn tun() -> Value {
    json!({"mass_kg": 4.0, "specific_heat_cal": 0.12, "volume_l": 40.0})
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn sparge_plan(pool: PgPool) {
    let w = world(&pool).await;
    let v = ok(
        &w,
        "sparge-plan",
        json!({"sparge_l": 19.0, "absorb_l": 5.0, "grain_kg": 5.0, "tun_l": 40.0,
            "fill_pct": 95.0, "mash_water_l": 16.0, "even": true, "drain_first": true}),
    )
    .await;
    let steps = v["steps"].as_array().unwrap();
    assert_eq!(steps.len(), 2);
    assert_eq!(steps[0]["index"], 0);
    assert_eq!(steps[0]["action"], "drain");
    assert_eq!(steps[1]["index"], 1);
    assert_eq!(steps[1]["action"], "add");
    // The add step carries the sparge water.
    let added = steps[1]["volume_l"].as_f64().unwrap();
    assert!((added - 19.0).abs() < 1e-6, "{added}");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn sparge_plan_rejects_bad_input(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/sparge-plan",
        json!({"sparge_l": 19.0, "absorb_l": -5.0, "grain_kg": 5.0, "tun_l": 40.0,
            "fill_pct": 95.0, "mash_water_l": 16.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    let r = post(
        &w,
        "/tools/sparge-plan",
        json!({"sparge_l": 19.0, "grain_kg": "five", "tun_l": 40.0, "mash_water_l": 16.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn mash_schedule(pool: PgPool) {
    let w = world(&pool).await;
    let v = ok(
        &w,
        "mash-schedule",
        json!({"steps": [
                {"kind": "infusion", "temp_c": 66.0, "infusion_l": 15.0},
                {"kind": "infusion", "temp_c": 72.0, "infusion_l": 4.0}
            ],
            "grain_kg": 5.0, "grain_c": 20.0, "tun": tun(), "deadspace_l": 1.0}),
    )
    .await;
    let steps = v["steps"].as_array().unwrap();
    assert_eq!(steps.len(), 2);
    assert_eq!(steps[0]["infusion_l"], json!(15.0));
    assert_eq!(steps[0]["tun_addition_l"], json!(1.0));
    let strike = steps[0]["infusion_c"].as_f64().unwrap();
    assert!(strike > 66.0 && strike < 100.0, "{strike}");
    // The second step starts at the first step temperature.
    assert_eq!(steps[1]["start_c"], json!(66.0));
    // 15 L first infusion, 1 L deadspace and 4 L second infusion.
    let total = v["mash_water_l"].as_f64().unwrap();
    assert!((total - (15.0 + 1.0 + 4.0)).abs() < 1e-6, "{total}");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn mash_schedule_rejects_bad_input(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/mash-schedule",
        json!({"steps": [{"kind": "decoction", "temp_c": 66.0, "infusion_l": 0.0}],
            "grain_kg": -1.0, "grain_c": 20.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    let r = post(
        &w,
        "/tools/mash-schedule",
        json!({"steps": [{"kind": "stir", "temp_c": 66.0, "infusion_l": 15.0}],
            "grain_kg": 5.0, "grain_c": 20.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn decoction_volume(pool: PgPool) {
    let w = world(&pool).await;
    let plain = ok(
        &w,
        "decoction-volume",
        json!({"target_c": 72.0, "mash_water_l": 15.0, "mash_c": 66.0, "grain_kg": 5.0}),
    )
    .await;
    let pulled = plain["decoction_l"].as_f64().unwrap();
    assert!(pulled > 0.0 && pulled < 15.0, "{pulled}");
    // A hotter mash leaves less to pull.
    let hot = ok(
        &w,
        "decoction-volume",
        json!({"target_c": 72.0, "mash_water_l": 15.0, "mash_c": 70.0, "grain_kg": 5.0}),
    )
    .await;
    assert!(hot["decoction_l"].as_f64().unwrap() < pulled);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn decoction_volume_rejects_bad_input(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/decoction-volume",
        json!({"target_c": 72.0, "mash_water_l": -1.0, "mash_c": 66.0, "grain_kg": 5.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    let r = post(
        &w,
        "/tools/decoction-volume",
        json!({"target_c": "warm", "mash_water_l": 15.0, "mash_c": 66.0, "grain_kg": 5.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn total_water(pool: PgPool) {
    let w = world(&pool).await;
    let base = json!({"kind": "all_grain", "has_boil_ingredients": true,
        "mash_water_l": 16.0, "sparge_l": 19.0, "topup_kettle_l": 1.0,
        "topup_fermenter_l": 2.0, "batch_l": 23.0, "preboil_l": 29.0});
    let v = ok(&w, "total-water", base.clone()).await;
    let all = v["total_water_l"].as_f64().unwrap();
    // All-grain: mash water, sparge and the top-ups.
    assert!((all - 38.0).abs() < 1e-6, "{all}");
    // Extract without boil ingredients uses the batch and the top-ups only.
    let mut extract = base;
    extract["kind"] = json!("extract");
    extract["has_boil_ingredients"] = json!(false);
    let v = ok(&w, "total-water", extract).await;
    let plain = v["total_water_l"].as_f64().unwrap();
    assert!(plain < all, "{plain} vs {all}");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn total_water_rejects_bad_input(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/total-water",
        json!({"kind": "kettle", "mash_water_l": 16.0, "sparge_l": 19.0,
            "topup_kettle_l": 1.0, "topup_fermenter_l": 2.0, "batch_l": 23.0,
            "preboil_l": 29.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    let r = post(
        &w,
        "/tools/total-water",
        json!({"kind": "all_grain", "mash_water_l": 16.0, "sparge_l": -1.0,
            "topup_kettle_l": 1.0, "topup_fermenter_l": 2.0, "batch_l": 23.0,
            "preboil_l": 29.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
}
