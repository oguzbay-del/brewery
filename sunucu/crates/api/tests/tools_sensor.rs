//! Endpoint tests of the sensor tools: iSpindel and Tilt calibration and conversion on a real
//! engine in process. Needs PostgreSQL (`#[sqlx::test]`).

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{post, world};
use serde_json::{Value, json};
use sqlx::PgPool;

fn ispindel_points() -> Value {
    json!([
        {"angle_deg": 25.0, "sg": 1.000},
        {"angle_deg": 38.2, "sg": 1.020},
        {"angle_deg": 49.0, "sg": 1.040},
        {"angle_deg": 58.7, "sg": 1.060},
        {"angle_deg": 66.5, "sg": 1.080}
    ])
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn ispindel_calibrate_returns_the_fit(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/ispindel-calibrate",
        json!({"points": ispindel_points()}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["engine_version"].is_string());
    assert_eq!(r.body["coefficients"].as_array().unwrap().len(), 3);
    assert!(r.body["r2"].as_f64().unwrap() > 0.99);
    assert!(r.body["max_residual_sg"].as_f64().unwrap() < 0.01);
    assert_eq!(r.body["angle_min_deg"], json!(25.0));
    assert_eq!(r.body["angle_max_deg"], json!(66.5));
    assert!(r.body["warnings"].is_array());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn ispindel_calibrate_rejects_too_few_points(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/ispindel-calibrate",
        json!({"points": [
            {"angle_deg": 25.0, "sg": 1.000},
            {"angle_deg": 38.2, "sg": 1.020}]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "calculation_failed");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn ispindel_convert_returns_one_sg_per_angle(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/ispindel-convert",
        json!({"coefficients": [0.977, 0.0005, 1.5e-5], "angle_min_deg": 25.0,
            "angle_max_deg": 66.5, "angles_deg": [30.0, 45.0, 60.0]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["engine_version"].is_string());
    let readings = r.body["readings"].as_array().unwrap();
    assert_eq!(readings.len(), 3);
    let sg = readings[0]["sg"].as_f64().unwrap();
    assert!(sg > 0.9 && sg < 1.2, "{sg}");
    for x in readings {
        assert!(x["sg"].as_f64().unwrap() > 0.9);
        assert!(x["warnings"].is_array());
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn ispindel_convert_rejects_missing_angles(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/ispindel-convert",
        json!({"coefficients": [0.977, 0.0005, 1.5e-5], "angle_min_deg": 25.0,
            "angle_max_deg": 66.5, "angles_deg": []}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    assert_eq!(r.body["errors"][0]["field"], "/angles_deg");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn tilt_calibrate_returns_the_linear_correction(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/tilt-calibrate",
        json!({"points": [
            {"tilt_sg": 1.002, "reference_sg": 1.000},
            {"tilt_sg": 1.030, "reference_sg": 1.0285},
            {"tilt_sg": 1.0545, "reference_sg": 1.052}]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["engine_version"].is_string());
    assert!(r.body["slope"].as_f64().unwrap() > 0.9);
    assert!(r.body["offset_sg"].is_number());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn tilt_calibrate_rejects_equal_tilt_readings(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/tilt-calibrate",
        json!({"points": [
            {"tilt_sg": 1.0, "reference_sg": 1.0},
            {"tilt_sg": 1.0, "reference_sg": 1.1}]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "calculation_failed");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn tilt_convert_applies_the_correction(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/tilt-convert",
        json!({"slope": 1.0, "offset_sg": -0.0025, "tilt_sg": [1.0300, 1.0545]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["engine_version"].is_string());
    let sg = r.body["sg"].as_array().unwrap();
    assert_eq!(sg.len(), 2);
    assert!((sg[0].as_f64().unwrap() - 1.0275).abs() < 1e-9, "{}", sg[0]);
    assert!((sg[1].as_f64().unwrap() - 1.052).abs() < 1e-9, "{}", sg[1]);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn tilt_convert_rejects_negative_reading(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(
        &w,
        "/tools/tilt-convert",
        json!({"slope": 1.0, "offset_sg": 0.0, "tilt_sg": [-1.0]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
}
