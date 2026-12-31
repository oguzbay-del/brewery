//! Endpoint tests of the fermentation tools (`tools_ferm`): the tools API on a real engine in
//! process. Needs PostgreSQL (`#[sqlx::test]`).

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

async fn unprocessable(w: &domain::World, tool: &str, body: Value) {
    let r = post(w, &format!("/tools/{tool}"), body).await;
    assert_eq!(
        r.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{tool}: {}",
        r.body
    );
}

fn near(v: &Value, key: &str, expected: f64, tol: f64) {
    let got = v[key].as_f64().unwrap_or_else(|| panic!("{key} in {v}"));
    assert!((got - expected).abs() <= tol, "{key}: {got} vs {expected}");
}

/// Two manual readings (vector 10 case 33): lag phase passed, an estimate is available.
fn manual_readings() -> Value {
    json!([
        {"time_h": 48.0, "sg": 1.030, "source": "manual"},
        {"time_h": 96.0, "sg": 1.018, "source": "manual"}
    ])
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn fermentation_track_tools(pool: PgPool) {
    let w = world(&pool).await;
    let v = ok(
        &w,
        "fermentation-track",
        json!({
            "readings": manual_readings(),
            "has_device": false, "og_sg": 1.050, "fg_recipe_sg": 1.012, "kind": "ale"
        }),
    )
    .await;
    assert_eq!(v["method"], json!("manual"));
    assert!(v["device"].is_null());
    assert_eq!(v["manual"]["status"], json!("estimate"));
    assert!(v["manual"]["k_per_h"].as_f64().unwrap() > 0.0);
    assert_eq!(v["fg_reference_source"], json!("recipe"));
    near(&v, "fg_reference_sg", 1.012, 1e-9);
    // Progress `(OG - SG_last) / (OG - FG_ref)` = (1.050 - 1.018) / (1.050 - 1.012).
    near(&v, "progress_pct", 3200.0 / 3800.0 * 100.0, 1e-6);
    near(&v["trigger"], "delta_sg", 0.002, 1e-9);
    near(&v["trigger"], "threshold_sg", 1.014, 1e-9);
    assert_eq!(v["trigger"]["predicted"], json!("at"));
    assert_eq!(v["stability"]["state"], json!("not_stable"));
    assert!(v["hourly_median"].as_array().unwrap().is_empty());

    // Device readings (vector 07 case 16): the device forecast is the answer.
    let points = [
        (0.2, 1.09),
        (1.2, 1.086_197),
        (2.2, 1.082_757),
        (3.2, 1.079_679),
        (4.2, 1.076_963),
        (5.2, 1.074_609),
        (6.2, 1.072_617),
        (7.2, 1.070_987),
        (8.2, 1.069_72),
        (9.2, 1.068_814),
        (10.2, 1.068_271),
        (11.2, 1.068_09),
    ];
    let device: Vec<Value> = points
        .iter()
        .map(|&(t, sg)| json!({"time_h": t, "sg": sg, "source": "device"}))
        .collect();
    let v = ok(
        &w,
        "fermentation-track",
        json!({
            "readings": device,
            "has_device": true, "og_sg": 1.09, "fg_recipe_sg": 1.017, "kind": "ale"
        }),
    )
    .await;
    assert_eq!(v["method"], json!("device"));
    assert_eq!(v["device"]["ready"], json!(true));
    assert!(v["device"]["fg_sg"].as_f64().unwrap() < 1.09);
    assert_eq!(v["device"]["fg_warning"], json!(true));
    assert!(v["manual"].is_null());
    assert_eq!(v["hourly_median"].as_array().unwrap().len(), 12);
    assert_eq!(v["fg_reference_source"], json!("forecast"));

    let r = post(
        &w,
        "/tools/fermentation-track",
        json!({
            "readings": [], "has_device": false, "og_sg": 1.050, "fg_recipe_sg": 1.012,
            "kind": "ale"
        }),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], json!("calculation_failed"));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn fermentation_schedule_tools(pool: PgPool) {
    let w = world(&pool).await;
    let v = ok(
        &w,
        "fermentation-schedule",
        json!({
            "og_sg": 1.048, "kind": "lager",
            "ramps": [{"from_c": 15.0, "to_c": 2.0, "rate_c_per_day": 2.0}]
        }),
    )
    .await;
    assert_eq!(v["ramp_h"], json!([156.0]));
    assert_eq!(v["lager_weeks"], json!(6));
    near(&v, "default_delta_sg", 0.004, 1e-9);

    // Ale default delta and a ramp with no direction stays zero.
    let v = ok(
        &w,
        "fermentation-schedule",
        json!({
            "og_sg": 1.072, "kind": "ale",
            "ramps": [{"from_c": 10.0, "to_c": 10.0}]
        }),
    )
    .await;
    assert_eq!(v["ramp_h"], json!([0.0]));
    assert_eq!(v["lager_weeks"], json!(9));
    near(&v, "default_delta_sg", 0.002, 1e-9);

    // Bad kind: the field error.
    let r = post(
        &w,
        "/tools/fermentation-schedule",
        json!({"og_sg": 1.048, "kind": "bock"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], json!("/kind"));
    assert_eq!(r.body["errors"][0]["code"], json!("invalid_choice"));
    // Inverted clamp: the engine refuses it.
    unprocessable(
        &w,
        "fermentation-schedule",
        json!({"og_sg": 1.048, "kind": "lager", "lager_min_weeks": 13}),
    )
    .await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn spunding_tools(pool: PgPool) {
    let w = world(&pool).await;
    // No tank limit: the plan is never blocked.
    let v = ok(
        &w,
        "spunding",
        json!({"target_co2_vol": 2.4, "temp_c": 20.0, "fg_expected_sg": 1.012}),
    )
    .await;
    assert!(v["residual_co2_vol"].as_f64().unwrap() > 0.0);
    assert!(v["needed_co2_g_l"].as_f64().unwrap() > 0.0);
    assert!(
        v["closing_sg"].as_f64().unwrap() > 1.012,
        "closing SG is before FG: {v}"
    );
    near(
        &v,
        "points_before_fg",
        (v["closing_sg"].as_f64().unwrap() - 1.012) * 1000.0,
        0.05,
    );
    assert!(v["setting_bar"].as_f64().unwrap() > 0.0);
    assert!(v["setting_psi"].as_f64().unwrap() > v["setting_bar"].as_f64().unwrap());
    assert_eq!(v["blocked"], json!(false));

    // A very low tank limit blocks the plan and warns.
    let v = ok(
        &w,
        "spunding",
        json!({"target_co2_vol": 2.4, "temp_c": 20.0, "fg_expected_sg": 1.012,
            "tank_max_bar": 0.01}),
    )
    .await;
    assert_eq!(v["blocked"], json!(true));
    let codes: Vec<&str> = v["warnings"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w.as_str().unwrap())
        .collect();
    assert!(codes.contains(&"tank_pressure_exceeded"), "{codes:?}");
    unprocessable(
        &w,
        "spunding",
        json!({"target_co2_vol": 2.4, "temp_c": "hot", "fg_expected_sg": 1.012}),
    )
    .await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn cask_conditioning_tools(pool: PgPool) {
    let w = world(&pool).await;
    let v = ok(
        &w,
        "cask-conditioning",
        json!({"volume_l": 20.0, "co2_vol": 1.1, "fermentation_max_c": 20.0,
            "rack_sg": 1.014, "fg_reference_sg": 1.012, "sugar": "invert", "cellar_c": 12.0}),
    )
    .await;
    assert!(v["residual_co2_vol"].as_f64().unwrap() > 0.0);
    assert!(v["from_extract_co2_vol"].as_f64().unwrap() > 0.0);
    assert!(v["missing_co2_vol"].is_number());
    assert!(v["sugar_g"].as_f64().unwrap() >= 0.0);
    assert!(v["warnings"].is_array());
    // Default finings dose 2 mL/L over 20 L.
    near(&v, "finings_ml", 40.0, 1e-9);
    assert!(v["conditioning_days"].as_f64().unwrap() > 0.0);

    // Missing sugar: the field error.
    let r = post(
        &w,
        "/tools/cask-conditioning",
        json!({"volume_l": 20.0, "fermentation_max_c": 20.0, "rack_sg": 1.014,
            "fg_reference_sg": 1.012, "cellar_c": 12.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], json!("/sugar"));
    assert_eq!(r.body["errors"][0]["code"], json!("required"));
    unprocessable(
        &w,
        "cask-conditioning",
        json!({"volume_l": 20.0, "fermentation_max_c": 20.0, "rack_sg": 1.014,
            "fg_reference_sg": 1.012, "sugar": "honey", "cellar_c": 12.0}),
    )
    .await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn no_chill_ibu_tools(pool: PgPool) {
    let w = world(&pool).await;
    let v = ok(
        &w,
        "no-chill-ibu",
        json!({
            "hops": [
                {"amount_g": 30.0, "alpha_pct": 5.5, "time_min": 60.0},
                {"amount_g": 50.0, "alpha_pct": 12.0, "time_min": 5.0}
            ],
            "boil_sg": 1.050, "volume_l": 20.0, "mode": "rule"
        }),
    )
    .await;
    let base = v["base_ibu"].as_f64().unwrap();
    assert!(base > 0.0, "{v}");
    assert!(
        v["no_chill_ibu"].as_f64().unwrap() >= base,
        "no-chill adds standing time: {v}"
    );
    assert!(v["extra_min"].as_f64().unwrap() > 0.0);

    // Cooling model (advanced): same hops, the mode changes the extra time.
    let v = ok(
        &w,
        "no-chill-ibu",
        json!({
            "hops": [{"amount_g": 30.0, "alpha_pct": 5.5, "time_min": 60.0}],
            "boil_sg": 1.050, "volume_l": 20.0, "mode": "model", "ambient_c": 20.0
        }),
    )
    .await;
    assert!(v["extra_min"].as_f64().unwrap() > 0.0);

    // Unknown mode: invalid choice on the field.
    let r = post(
        &w,
        "/tools/no-chill-ibu",
        json!({"hops": [], "boil_sg": 1.050, "volume_l": 20.0, "mode": "fast"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], json!("/mode"));
    assert_eq!(r.body["errors"][0]["code"], json!("invalid_choice"));
    unprocessable(
        &w,
        "no-chill-ibu",
        json!({"hops": [], "boil_sg": 1.050, "volume_l": -20.0, "mode": "rule"}),
    )
    .await;
}
