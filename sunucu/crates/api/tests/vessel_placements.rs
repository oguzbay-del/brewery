//! First placement of a batch in a vessel, on PostgreSQL with the Production module enabled.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{DateTime, Duration, Utc};
use domain::{World, call_as, get, ipa, post, post_with, published_recipe, world};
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
    // The cleaning run of the closed batch tests needs `container.status`.
    let mut admin = domain::ALL.to_vec();
    admin.push("container.status");
    w.auth.add(w.admin, w.ws, &admin);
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

/// Moves the batch through `stages`, one transition for each.
async fn transition(w: &World, batch_id: Uuid, stages: &[&str]) {
    let path = format!("/batches/{batch_id}");
    for stage in stages {
        let etag = get(w, &path).await.header("etag").to_owned();
        let reply = post_with(
            w,
            &format!("{path}/transitions"),
            json!({"to_stage": stage}),
            &[("if-match", &etag)],
        )
        .await;
        assert_eq!(reply.status, StatusCode::OK, "{stage}: {}", reply.body);
    }
}

async fn clean(w: &World, vessel_id: Uuid) {
    let now = Utc::now();
    let run = post(
        w,
        "/cip-runs",
        json!({"target_kind": "vessel", "target_ids": [vessel_id], "program": "caustic-rinse",
            "started_at": now, "ended_at": now, "result": "pass"}),
    )
    .await;
    assert_eq!(run.status, StatusCode::CREATED, "{}", run.body);
}

/// For each occupancy of the batch: whether it ends at the close time of the batch.
async fn ends(pool: &PgPool, batch_id: Uuid) -> Vec<Option<bool>> {
    sqlx::query_scalar(
        "SELECT upper(o.period) = b.completed_at
         FROM vessel_occupancies o JOIN batches b ON b.id = o.batch_id
         WHERE o.batch_id = $1 ORDER BY lower(o.period), o.vessel_id",
    )
    .bind(batch_id)
    .fetch_all(pool)
    .await
    .unwrap()
}

/// The next batch gets the vessel after a cleaning, and not before it.
async fn next_batch_after_cleaning(w: &World, version: &Value, vessel_id: Uuid) {
    let next = batch(w, version).await;
    let path = format!("/vessels/{vessel_id}/placements");
    let dirty = post(w, &path, body(next, 20.0, Utc::now())).await;
    assert_eq!(dirty.status, StatusCode::CONFLICT, "{}", dirty.body);
    assert_eq!(dirty.body["errors"][0]["code"], "vessel_not_clean");
    clean(w, vessel_id).await;
    let placed = post(w, &path, body(next, 20.0, Utc::now())).await;
    assert_eq!(placed.status, StatusCode::CREATED, "{}", placed.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn completed_batch_frees_the_vessel(pool: PgPool) {
    let (w, version, batch_id, fv1) = placement_world(&pool).await;
    let at = Utc::now() - Duration::hours(2);
    let path = format!("/vessels/{fv1}/placements");
    let placed = post(&w, &path, body(batch_id, 50.0, at)).await;
    assert_eq!(placed.status, StatusCode::CREATED, "{}", placed.body);

    let stages = ["brewing", "fermenting", "conditioning", "packaging"];
    transition(&w, batch_id, &stages).await;
    assert_eq!(ends(&pool, batch_id).await, [None]);
    transition(&w, batch_id, &["completed"]).await;
    assert_eq!(ends(&pool, batch_id).await, [Some(true)]);

    next_batch_after_cleaning(&w, &version, fv1).await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn cancelled_batch_frees_each_vessel_once(pool: PgPool) {
    let (w, version, batch_id, fv1) = placement_world(&pool).await;
    let fv2 = vessel(&pool, w.ws, "FV2").await;
    let at = Utc::now() - Duration::hours(3);
    let path = format!("/vessels/{fv1}/placements");
    let placed = post(&w, &path, body(batch_id, 50.0, at)).await;
    assert_eq!(placed.status, StatusCode::CREATED, "{}", placed.body);
    // The split ends one occupancy and opens two.
    let split = post(
        &w,
        &format!("/vessels/{fv1}/transfers"),
        json!({"target_vessel_id": fv2, "volume_l": 20, "kind": "split",
            "occurred_at": at + Duration::hours(1)}),
    )
    .await;
    assert_eq!(split.status, StatusCode::CREATED, "{}", split.body);

    transition(&w, batch_id, &["cancelled"]).await;
    // The occupancy that the transfer ended keeps its end.
    assert_eq!(
        ends(&pool, batch_id).await,
        [Some(false), Some(true), Some(true)]
    );

    next_batch_after_cleaning(&w, &version, fv1).await;
    next_batch_after_cleaning(&w, &version, fv2).await;
}
