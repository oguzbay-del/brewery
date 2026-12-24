//! First placement of a batch in a vessel, on PostgreSQL with the Production module enabled.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{DateTime, Duration, Utc};
use domain::{World, call_as, ipa, post, published_recipe, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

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

async fn batch(w: &World, version: &Value) -> Uuid {
    let created = post(w, "/batches", json!({"recipe_version_id": version})).await;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.body);
    created.body["id"].as_str().unwrap().parse().unwrap()
}

/// A Business workspace with one batch and the empty, clean vessel `FV1`.
async fn placement_world(pool: &PgPool) -> (World, Value, Uuid, Uuid) {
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
    let (_, version) = published_recipe(&w, ipa()).await;
    let version = json!(version);
    let batch_id = batch(&w, &version).await;
    let fv1 = vessel(pool, w.ws, "FV1").await;
    (w, version, batch_id, fv1)
}

fn body(batch_id: Uuid, volume: f64, at: DateTime<Utc>) -> Value {
    json!({"batch_id": batch_id, "volume_l": volume, "occurred_at": at, "note": "From the kettle"})
}

async fn occupancies(pool: &PgPool) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM vessel_occupancies")
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn placement_opens_an_occupancy_and_replays(pool: PgPool) {
    let (w, _, batch_id, fv1) = placement_world(&pool).await;
    let path = format!("/vessels/{fv1}/placements");
    let at = Utc::now() - Duration::hours(2);
    let key = Uuid::now_v7().to_string();
    let headers = [("idempotency-key", key.as_str())];
    let placed = call_as(
        &w,
        w.admin,
        "POST",
        &path,
        Some(body(batch_id, 50.0, at)),
        &headers,
    )
    .await;
    assert_eq!(placed.status, StatusCode::CREATED, "{}", placed.body);
    assert_eq!(placed.body["vessel_id"], json!(fv1));
    assert_eq!(placed.body["batch_id"], json!(batch_id));
    assert_eq!(placed.body["volume_l"], 50.0);

    let replay = call_as(
        &w,
        w.admin,
        "POST",
        &path,
        Some(body(batch_id, 50.0, at)),
        &headers,
    )
    .await;
    assert_eq!(replay.status, StatusCode::CREATED);
    assert_eq!(replay.header("idempotent-replayed"), "true");
    assert_eq!(replay.body, placed.body);
    let denied = call_as(
        &w,
        w.other,
        "POST",
        &path,
        Some(body(batch_id, 50.0, at)),
        &headers,
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);

    let rows: Vec<(Uuid, String, f64, bool, Option<String>)> = sqlx::query_as(
        "SELECT batch_id, status, volume_l, upper_inf(period), notes FROM vessel_occupancies",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        rows,
        [(
            batch_id,
            "actual".to_owned(),
            50.0,
            true,
            Some("From the kettle".to_owned())
        )]
    );

    // The placed batch can move on with the transfer endpoint.
    let fv2 = vessel(&pool, w.ws, "FV2").await;
    let moved = post(
        &w,
        &format!("/vessels/{fv1}/transfers"),
        json!({"target_vessel_id": fv2, "volume_l": 50, "kind": "transfer",
            "occurred_at": at + Duration::hours(1)}),
    )
    .await;
    assert_eq!(moved.status, StatusCode::CREATED, "{}", moved.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn placement_refusals_write_nothing(pool: PgPool) {
    let (w, version, batch_id, fv1) = placement_world(&pool).await;
    let path = format!("/vessels/{fv1}/placements");
    let at = Utc::now() - Duration::hours(2);
    let other_ws = Uuid::now_v7();
    support::insert_workspace(&pool, other_ws).await;
    let foreign_vessel = vessel(&pool, other_ws, "FV1").await;

    let refused = async |path: &str, body: Value, status: StatusCode, code: &str| {
        let r = post(&w, path, body).await;
        assert_eq!(r.status, status, "{code}: {}", r.body);
        if !code.is_empty() {
            assert_eq!(r.body["errors"][0]["code"], code);
        }
    };
    let invalid = StatusCode::UNPROCESSABLE_ENTITY;
    refused(&path, body(batch_id, 0.0, at), invalid, "out_of_range").await;
    let future = Utc::now() + Duration::minutes(5);
    refused(&path, body(batch_id, 50.0, future), invalid, "in_future").await;
    refused(
        &path,
        body(batch_id, 81.0, at),
        invalid,
        "target_capacity_exceeded",
    )
    .await;
    // Records that do not exist in this workspace.
    let missing = StatusCode::NOT_FOUND;
    refused(&path, body(Uuid::now_v7(), 50.0, at), missing, "").await;
    let foreign_path = format!("/vessels/{foreign_vessel}/placements");
    refused(&foreign_path, body(batch_id, 50.0, at), missing, "").await;

    let set_vessel = async |sql: &str| {
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "UPDATE vessels SET {sql} WHERE id = $1"
        )))
        .bind(fv1)
        .execute(&pool)
        .await
        .unwrap();
    };
    set_vessel("cleaning_status = 'dirty'").await;
    let conflict = StatusCode::CONFLICT;
    refused(
        &path,
        body(batch_id, 50.0, at),
        conflict,
        "vessel_not_clean",
    )
    .await;
    // Clean now, but not at the time of the placement.
    set_vessel("cleaning_status = 'clean', cleaned_at = now() - interval '1 hour'").await;
    refused(
        &path,
        body(batch_id, 50.0, at),
        conflict,
        "vessel_not_clean",
    )
    .await;
    set_vessel("cleaned_at = NULL").await;

    sqlx::query("UPDATE batches SET stage = 'cancelled' WHERE id = $1")
        .bind(batch_id)
        .execute(&pool)
        .await
        .unwrap();
    refused(&path, body(batch_id, 50.0, at), conflict, "batch_closed").await;
    assert_eq!(occupancies(&pool).await, 0);

    let (first, second) = (batch(&w, &version).await, batch(&w, &version).await);
    let placed = post(&w, &path, body(first, 50.0, at)).await;
    assert_eq!(placed.status, StatusCode::CREATED, "{}", placed.body);
    refused(&path, body(second, 20.0, at), conflict, "vessel_occupied").await;
    let fv2 = vessel(&pool, w.ws, "FV2").await;
    let second_vessel = format!("/vessels/{fv2}/placements");
    refused(
        &second_vessel,
        body(first, 20.0, at),
        conflict,
        "batch_already_placed",
    )
    .await;
    assert_eq!(occupancies(&pool).await, 1);
}

/// A batch or a vessel of another workspace is not found.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn placement_does_not_cross_workspaces(pool: PgPool) {
    let (w, _, own_batch, own_vessel) = placement_world(&pool).await;
    let (_, _, foreign_batch, foreign_vessel) = placement_world(&pool).await;
    let at = Utc::now() - Duration::hours(2);
    for (vessel_id, batch_id) in [(own_vessel, foreign_batch), (foreign_vessel, own_batch)] {
        let path = format!("/vessels/{vessel_id}/placements");
        let reply = post(&w, &path, body(batch_id, 50.0, at)).await;
        assert_eq!(reply.status, StatusCode::NOT_FOUND, "{}", reply.body);
    }
    assert_eq!(occupancies(&pool).await, 0);
}
