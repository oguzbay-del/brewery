//! Error paths of the device endpoints (T2.25): a calibration record without `schema_version`,
//! a stale `If-Match` and a deleted device. The permission checks, the kind and name checks and
//! the read-only field check are in `devices.rs`.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{ALL, World, call_as, get, world};
use serde_json::json;
use sqlx::PgPool;

/// Adds `devices.manage` for the admin. `world` gives no write permission for devices.
fn allow_devices(w: &World) {
    let mut perms: Vec<&str> = ALL.to_vec();
    perms.push("devices.manage");
    w.auth.add(w.admin, w.ws, &perms);
}

/// Creates a `rapt` device and returns its id and its version. The `ETag` of the response is
/// the quoted version.
async fn create_device(w: &World, name: &str) -> (String, i64) {
    let created = call_as(
        w,
        w.admin,
        "POST",
        "/devices",
        Some(json!({"kind": "rapt", "name": name})),
        &[],
    )
    .await;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.body);
    (
        created.body["id"].as_str().unwrap().to_owned(),
        created.body["version"].as_i64().unwrap(),
    )
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn calibration_needs_a_schema_version_and_errors_are_listed_together(pool: PgPool) {
    let w = world(&pool).await;
    allow_devices(&w);

    // A calibration record without `schema_version` is not valid.
    let bad = call_as(
        &w,
        w.admin,
        "POST",
        "/devices",
        Some(json!({
            "kind": "rapt", "name": "x", "calibration": {"gravity_unit": "sg"}
        })),
        &[],
    )
    .await;
    assert_eq!(
        bad.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        bad.body
    );
    assert_eq!(bad.body["errors"][0]["field"], "/calibration");
    assert_eq!(bad.body["errors"][0]["code"], "invalid_value");

    // The handler collects the kind issue and the name issue in one answer.
    let both = call_as(
        &w,
        w.admin,
        "POST",
        "/devices",
        Some(json!({"kind": "toaster", "name": " "})),
        &[],
    )
    .await;
    assert_eq!(
        both.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        both.body
    );
    assert_eq!(both.body["errors"].as_array().unwrap().len(), 2);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn stale_if_match_is_412_and_a_current_one_is_accepted(pool: PgPool) {
    let w = world(&pool).await;
    allow_devices(&w);
    let (id, version) = create_device(&w, "A").await;
    let path = format!("/devices/{id}");

    // A version that does not match the stored record.
    let stale = call_as(
        &w,
        w.admin,
        "PATCH",
        &path,
        Some(json!({"name": "B"})),
        &[("If-Match", "\"999\"")],
    )
    .await;
    assert_eq!(
        stale.status,
        StatusCode::PRECONDITION_FAILED,
        "{}",
        stale.body
    );

    // The `ETag` of the create response is the quoted version.
    let current = format!("\"{version}\"");
    let accepted = call_as(
        &w,
        w.admin,
        "PATCH",
        &path,
        Some(json!({"name": "B"})),
        &[("If-Match", current.as_str())],
    )
    .await;
    assert_eq!(accepted.status, StatusCode::OK, "{}", accepted.body);
    assert_eq!(accepted.body["name"], "B");

    // A weak validator is not a valid `If-Match` value.
    let weak = call_as(
        &w,
        w.admin,
        "PATCH",
        &path,
        Some(json!({"name": "C"})),
        &[("If-Match", "W/\"1\"")],
    )
    .await;
    assert_eq!(weak.status, StatusCode::BAD_REQUEST, "{}", weak.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn deleted_device_is_gone(pool: PgPool) {
    let w = world(&pool).await;
    allow_devices(&w);
    let (id, _) = create_device(&w, "A").await;
    let path = format!("/devices/{id}");

    let deleted = call_as(&w, w.admin, "DELETE", &path, None, &[]).await;
    assert_eq!(deleted.status, StatusCode::NO_CONTENT, "{}", deleted.body);

    // A deleted device is not visible and the handlers do not find it.
    let read = get(&w, &path).await;
    assert_eq!(read.status, StatusCode::NOT_FOUND, "{}", read.body);

    let again = call_as(&w, w.admin, "DELETE", &path, None, &[]).await;
    assert_eq!(again.status, StatusCode::NOT_FOUND, "{}", again.body);

    let patched = call_as(
        &w,
        w.admin,
        "PATCH",
        &path,
        Some(json!({"name": "B"})),
        &[],
    )
    .await;
    assert_eq!(
        patched.status,
        StatusCode::NOT_FOUND,
        "{}",
        patched.body
    );
}
