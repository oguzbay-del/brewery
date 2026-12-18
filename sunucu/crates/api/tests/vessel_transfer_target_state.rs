//! Vessel transfer target state and split rules on PostgreSQL with the Production module enabled.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{Duration, Utc};
use domain::{World, ipa, post, published_recipe, world};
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

async fn initial_occupancy(
    pool: &PgPool,
    ws: Uuid,
    batch_id: Uuid,
    vessel: Uuid,
    occupied_at: chrono::DateTime<Utc>,
) {
    sqlx::query(
        "INSERT INTO vessel_occupancies (id, workspace_id, batch_id, vessel_id, status, period, volume_l)
         VALUES ($1, $2, $3, $4, 'actual', tstzrange($5, NULL, '[)'), 50)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(batch_id)
    .bind(vessel)
    .bind(occupied_at)
    .execute(pool)
    .await
    .unwrap();
}

/// Creates the Production world, one batch, the source `FV1` with 50 L from three hours ago,
/// and the empty target `FV2`.
async fn occupied_source(pool: &PgPool) -> (World, Uuid, Uuid, Uuid) {
    let w = production_world(pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let batch = post(&w, "/batches", json!({"recipe_version_id": version})).await;
    assert_eq!(batch.status, StatusCode::CREATED, "{}", batch.body);
    let batch_id = batch.body["id"].as_str().unwrap().parse::<Uuid>().unwrap();
    let source = vessel(pool, w.ws, "FV1").await;
    let target = vessel(pool, w.ws, "FV2").await;
    let occupied_at = Utc::now() - Duration::hours(3);
    initial_occupancy(pool, w.ws, batch_id, source, occupied_at).await;
    (w, batch_id, source, target)
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn occupied_target_is_409_vessel_occupied(pool: PgPool) {
    let (w, batch_id, source, target) = occupied_source(&pool).await;
    let occupied_at = Utc::now() - Duration::hours(3);
    initial_occupancy(&pool, w.ws, batch_id, target, occupied_at).await;
    let occurred_at = Utc::now() - Duration::hours(2);
    let reply = post(
        &w,
        &format!("/vessels/{source}/transfers"),
        json!({
            "target_vessel_id": target, "volume_l": 10, "kind": "transfer",
            "occurred_at": occurred_at
        }),
    )
    .await;
    assert_eq!(reply.status, StatusCode::CONFLICT, "{}", reply.body);
    assert_eq!(reply.body["errors"][0]["code"], "vessel_occupied");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn target_not_clean_is_409_vessel_not_clean(pool: PgPool) {
    let (w, _batch_id, source, target) = occupied_source(&pool).await;
    sqlx::query("UPDATE vessels SET cleaning_status = 'dirty' WHERE id = $1")
        .bind(target)
        .execute(&pool)
        .await
        .unwrap();
    let occurred_at = Utc::now() - Duration::hours(2);
    let reply = post(
        &w,
        &format!("/vessels/{source}/transfers"),
        json!({
            "target_vessel_id": target, "volume_l": 10, "kind": "transfer",
            "occurred_at": occurred_at
        }),
    )
    .await;
    assert_eq!(reply.status, StatusCode::CONFLICT, "{}", reply.body);
    assert_eq!(reply.body["errors"][0]["code"], "vessel_not_clean");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn split_of_the_full_volume_and_a_wrong_batch_are_422(pool: PgPool) {
    let (w, _batch_id, source, target) = occupied_source(&pool).await;
    let path = format!("/vessels/{source}/transfers");
    let occurred_at = Utc::now() - Duration::hours(2);
    let full_split = post(
        &w,
        &path,
        json!({
            "target_vessel_id": target, "volume_l": 50, "kind": "split",
            "occurred_at": occurred_at
        }),
    )
    .await;
    assert_eq!(
        full_split.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        full_split.body
    );
    assert_eq!(
        full_split.body["errors"][0]["code"],
        "split_needs_remaining_volume"
    );
    let wrong_batch = post(
        &w,
        &path,
        json!({
            "target_vessel_id": target, "volume_l": 10, "kind": "transfer",
            "batch_id": Uuid::now_v7(), "occurred_at": occurred_at
        }),
    )
    .await;
    assert_eq!(
        wrong_batch.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        wrong_batch.body
    );
    assert_eq!(
        wrong_batch.body["errors"][0]["code"],
        "source_batch_mismatch"
    );
}
