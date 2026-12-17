//! Vessel checks of the vessel transfer endpoint (issue #1583).
//!
//! Covers target capacity, a source vessel with no open occupancy, and unknown vessel ids.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{Duration, Utc};
use domain::{World, post, world};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

async fn production_world(pool: &PgPool) -> World {
    let w = world(pool).await;
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(w.ws)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO entitlements (id, workspace_id, feature, source, valid_from, valid_until)
         VALUES ($1, $2, $3, 'promo', now() - interval '1 day', now() + interval '1 day')",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(billing::PAID_FEATURE)
    .execute(pool)
    .await
    .unwrap();
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    w
}

async fn vessel(pool: &PgPool, ws: Uuid, code: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO vessels (id, workspace_id, code, kind, capacity_l, cleaning_status)
         VALUES ($1, $2, $3, 'fermenter', 80, 'clean')",
    )
    .bind(id)
    .bind(ws)
    .bind(code)
    .execute(pool)
    .await
    .unwrap();
    id
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn volume_above_target_capacity_is_422(pool: PgPool) {
    let w = production_world(&pool).await;
    let source = vessel(&pool, w.ws, "FV1").await;
    let target = vessel(&pool, w.ws, "FV2").await;

    let reply = post(
        &w,
        &format!("/vessels/{source}/transfers"),
        json!({
            "target_vessel_id": target,
            "volume_l": 81,
            "kind": "transfer",
            "occurred_at": Utc::now() - Duration::hours(1)
        }),
    )
    .await;
    assert_eq!(reply.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(reply.body["errors"][0]["code"], "target_capacity_exceeded");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn source_vessel_without_a_batch_is_409(pool: PgPool) {
    let w = production_world(&pool).await;
    let source = vessel(&pool, w.ws, "FV1").await;
    let target = vessel(&pool, w.ws, "FV2").await;

    let reply = post(
        &w,
        &format!("/vessels/{source}/transfers"),
        json!({
            "target_vessel_id": target,
            "volume_l": 10,
            "kind": "transfer",
            "occurred_at": Utc::now() - Duration::hours(1)
        }),
    )
    .await;
    assert_eq!(reply.status, StatusCode::CONFLICT);
    assert_eq!(
        reply.body["errors"][0]["code"],
        "source_occupancy_unavailable"
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn unknown_vessels_are_404(pool: PgPool) {
    let w = production_world(&pool).await;
    let source = vessel(&pool, w.ws, "FV1").await;
    let target = vessel(&pool, w.ws, "FV2").await;
    let unknown = Uuid::now_v7();

    let missing_target = post(
        &w,
        &format!("/vessels/{source}/transfers"),
        json!({
            "target_vessel_id": unknown,
            "volume_l": 10,
            "kind": "transfer",
            "occurred_at": Utc::now() - Duration::hours(1)
        }),
    )
    .await;
    assert_eq!(missing_target.status, StatusCode::NOT_FOUND);

    let missing_source = post(
        &w,
        &format!("/vessels/{unknown}/transfers"),
        json!({
            "target_vessel_id": target,
            "volume_l": 10,
            "kind": "transfer",
            "occurred_at": Utc::now() - Duration::hours(1)
        }),
    )
    .await;
    assert_eq!(missing_source.status, StatusCode::NOT_FOUND);
}
