//! Vessel transfers on PostgreSQL with the Production module enabled.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{Duration, Utc};
use domain::{World, call_as, ipa, post, published_recipe, world};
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

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn split_and_transfer_conserve_volume_and_replay(pool: PgPool) {
    let w = production_world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let batch = post(&w, "/batches", json!({"recipe_version_id": version})).await;
    assert_eq!(batch.status, StatusCode::CREATED, "{}", batch.body);
    let batch_id = batch.body["id"].as_str().unwrap().parse::<Uuid>().unwrap();
    let source = vessel(&pool, w.ws, "FV1").await;
    let target = vessel(&pool, w.ws, "FV2").await;
    let empty = vessel(&pool, w.ws, "FV3").await;
    let other_ws = Uuid::now_v7();
    support::insert_workspace(&pool, other_ws).await;
    let foreign_vessel = vessel(&pool, other_ws, "FV1").await;

    let occupied_at = Utc::now() - Duration::hours(3);
    initial_occupancy(&pool, w.ws, batch_id, source, occupied_at).await;

    let path = format!("/vessels/{source}/transfers");
    let split_at = occupied_at + Duration::hours(1);
    let split = json!({
        "target_vessel_id": target, "volume_l": 20, "kind": "split",
        "occurred_at": split_at, "batch_id": batch_id, "note": "Move to FV2"
    });
    let key = Uuid::now_v7().to_string();
    let headers = [("idempotency-key", key.as_str())];

    let mut overdraw = split.clone();
    overdraw["volume_l"] = json!(51);
    let invalid = call_as(&w, w.admin, "POST", &path, Some(overdraw), &headers).await;
    assert_eq!(
        invalid.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        invalid.body
    );
    assert_eq!(invalid.body["errors"][0]["code"], "source_volume_exceeded");

    let mut too_small = split.clone();
    too_small["volume_l"] = json!(1e-30);
    let invalid = post(&w, &path, too_small).await;
    assert_eq!(invalid.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(invalid.body["errors"][0]["code"], "below_volume_precision");

    let mut foreign_target = split.clone();
    foreign_target["target_vessel_id"] = json!(foreign_vessel);
    assert_eq!(
        post(&w, &path, foreign_target).await.status,
        StatusCode::NOT_FOUND
    );

    let result = call_as(&w, w.admin, "POST", &path, Some(split.clone()), &headers).await;
    assert_eq!(result.status, StatusCode::CREATED, "{}", result.body);
    assert_eq!(result.body["source"]["remaining_volume_l"], 30.0);
    assert_eq!(result.body["target"]["volume_l"], 20.0);
    assert_eq!(result.body["target"]["batch_ids"], json!([batch_id]));
    let replay = call_as(&w, w.admin, "POST", &path, Some(split.clone()), &headers).await;
    assert_eq!(replay.status, StatusCode::CREATED);
    assert_eq!(replay.header("idempotent-replayed"), "true");
    assert_eq!(replay.body, result.body);
    let denied = call_as(&w, w.other, "POST", &path, Some(split), &headers).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);

    let transfer_at = split_at + Duration::hours(1);
    let moved = post(
        &w,
        &path,
        json!({
            "target_vessel_id": empty, "volume_l": 30, "kind": "transfer", "occurred_at": transfer_at
        }),
    )
    .await;
    assert_eq!(moved.status, StatusCode::CREATED, "{}", moved.body);
    assert_eq!(moved.body["source"]["remaining_volume_l"], 0.0);
    assert_eq!(moved.body["target"]["volume_l"], 30.0);
    let active: Vec<(Uuid, f64)> = sqlx::query_as(
        "SELECT vessel_id, volume_l FROM vessel_occupancies
         WHERE workspace_id = $1 AND batch_id = $2 AND upper_inf(period) ORDER BY vessel_id",
    )
    .bind(w.ws)
    .bind(batch_id)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(active, [(target, 20.0), (empty, 30.0)]);
    let recorded: Vec<(String, f64, f64, Uuid)> = sqlx::query_as(
        "SELECT t.kind, t.volume_l, tb.volume_l, tb.batch_id FROM transfers t
         JOIN transfer_batches tb ON tb.workspace_id = t.workspace_id AND tb.transfer_id = t.id
         WHERE t.workspace_id = $1 ORDER BY t.occurred_at",
    )
    .bind(w.ws)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        recorded,
        [
            ("split".to_owned(), 20.0, 20.0, batch_id),
            ("transfer".to_owned(), 30.0, 30.0, batch_id),
        ]
    );
}

async fn transfer_count(pool: &PgPool, ws: Uuid) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM transfers WHERE workspace_id = $1")
        .bind(ws)
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn transfer_without_record_permission_is_forbidden(pool: PgPool) {
    let w = production_world(&pool).await;
    let source = vessel(&pool, w.ws, "FV1").await;
    let target = vessel(&pool, w.ws, "FV2").await;
    let key = Uuid::now_v7().to_string();
    let reply = call_as(
        &w,
        w.other,
        "POST",
        &format!("/vessels/{source}/transfers"),
        Some(json!({
            "target_vessel_id": target, "volume_l": 10, "kind": "transfer",
            "occurred_at": Utc::now() - Duration::hours(1)
        })),
        &[("idempotency-key", key.as_str())],
    )
    .await;
    assert_eq!(reply.status, StatusCode::FORBIDDEN, "{}", reply.body);
    assert_eq!(transfer_count(&pool, w.ws).await, 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn transfer_from_vessel_of_another_workspace_is_not_found(pool: PgPool) {
    let w = production_world(&pool).await;
    let target = vessel(&pool, w.ws, "FV2").await;
    let other_ws = Uuid::now_v7();
    support::insert_workspace(&pool, other_ws).await;
    let foreign_source = vessel(&pool, other_ws, "FV1").await;
    let reply = post(
        &w,
        &format!("/vessels/{foreign_source}/transfers"),
        json!({
            "target_vessel_id": target, "volume_l": 10, "kind": "transfer",
            "occurred_at": Utc::now() - Duration::hours(1)
        }),
    )
    .await;
    assert_eq!(reply.status, StatusCode::NOT_FOUND, "{}", reply.body);
    assert!(!reply.body.to_string().contains(&foreign_source.to_string()));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn transfer_into_occupied_target_is_rejected_and_source_unchanged(pool: PgPool) {
    let w = production_world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let mut batch_ids = Vec::new();
    for _ in 0..2 {
        let batch = post(&w, "/batches", json!({"recipe_version_id": version})).await;
        assert_eq!(batch.status, StatusCode::CREATED, "{}", batch.body);
        batch_ids.push(batch.body["id"].as_str().unwrap().parse::<Uuid>().unwrap());
    }
    let source = vessel(&pool, w.ws, "FV1").await;
    let target = vessel(&pool, w.ws, "FV2").await;
    let occupied_at = Utc::now() - Duration::hours(3);
    initial_occupancy(&pool, w.ws, batch_ids[0], source, occupied_at).await;
    initial_occupancy(&pool, w.ws, batch_ids[1], target, occupied_at).await;

    let reply = post(
        &w,
        &format!("/vessels/{source}/transfers"),
        json!({
            "target_vessel_id": target, "volume_l": 20, "kind": "split",
            "occurred_at": occupied_at + Duration::hours(1)
        }),
    )
    .await;
    assert_eq!(reply.status, StatusCode::CONFLICT, "{}", reply.body);
    assert_eq!(reply.body["errors"][0]["code"], "vessel_occupied");

    let mut open: Vec<(Uuid, f64)> = sqlx::query_as(
        "SELECT vessel_id, volume_l FROM vessel_occupancies
         WHERE workspace_id = $1 AND upper_inf(period)",
    )
    .bind(w.ws)
    .fetch_all(&pool)
    .await
    .unwrap();
    open.sort_by_key(|(id, _)| *id);
    let mut expected = vec![(source, 50.0), (target, 50.0)];
    expected.sort_by_key(|(id, _)| *id);
    assert_eq!(open, expected);
    assert_eq!(transfer_count(&pool, w.ws).await, 0);
}
