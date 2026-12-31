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

/// Places the batch in the vessel `hours` ago and moves it to `packaging`.
async fn packaging_batch(w: &World, batch_id: Uuid, vessel_id: Uuid, hours: i64) -> DateTime<Utc> {
    let at = Utc::now() - Duration::hours(hours);
    let path = format!("/vessels/{vessel_id}/placements");
    let placed = post(w, &path, body(batch_id, 50.0, at)).await;
    assert_eq!(placed.status, StatusCode::CREATED, "{}", placed.body);
    let stages = ["brewing", "fermenting", "conditioning", "packaging"];
    transition(w, batch_id, &stages).await;
    at
}

/// The vessel is emptied and cleaned before the batch is completed (#1959).
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn emptied_at_ends_the_occupancy_before_the_cleaning(pool: PgPool) {
    let (w, version, batch_id, fv1) = placement_world(&pool).await;
    let start = packaging_batch(&w, batch_id, fv1, 3).await;
    let emptied = start + Duration::hours(1);
    clean(&w, fv1).await;

    let path = format!("/batches/{batch_id}");
    let etag = get(&w, &path).await.header("etag").to_owned();
    let transitions = format!("{path}/transitions");
    let headers = [("if-match", etag.as_str())];
    let refused = [
        ("completed", Utc::now() + Duration::minutes(5), "in_future"),
        (
            "completed",
            start - Duration::minutes(1),
            "before_occupancy_start",
        ),
        ("packaging", emptied, "not_allowed"),
    ];
    for (stage, at, code) in refused {
        let sent = json!({"to_stage": stage, "emptied_at": at});
        let r = post_with(&w, &transitions, sent, &headers).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], "/emptied_at", "{}", r.body);
        assert_eq!(r.body["errors"][0]["code"], code);
    }
    assert_eq!(ends(&pool, batch_id).await, [None]);

    let sent = json!({"to_stage": "completed", "emptied_at": emptied});
    let done = post_with(&w, &transitions, sent, &headers).await;
    assert_eq!(done.status, StatusCode::OK, "{}", done.body);
    let next = batch(&w, &version).await;
    let placements = format!("/vessels/{fv1}/placements");
    let placed = post(&w, &placements, body(next, 20.0, Utc::now())).await;
    assert_eq!(placed.status, StatusCode::CREATED, "{}", placed.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn deleted_batch_frees_the_vessel(pool: PgPool) {
    let (w, version, batch_id, fv1) = placement_world(&pool).await;
    packaging_batch(&w, batch_id, fv1, 2).await;
    let path = format!("/batches/{batch_id}");
    let etag = get(&w, &path).await.header("etag").to_owned();
    let headers = [("if-match", etag.as_str())];
    let deleted = call_as(&w, w.admin, "DELETE", &path, None, &headers).await;
    assert_eq!(deleted.status, StatusCode::NO_CONTENT, "{}", deleted.body);
    let open: i64 =
        sqlx::query_scalar("SELECT count(*) FROM vessel_occupancies WHERE upper_inf(period)")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(open, 0);
    next_batch_after_cleaning(&w, &version, fv1).await;
}

/// A transfer that commits while the completion waits for the vessel lock moves the batch to a
/// vessel that is not locked: the completion is refused.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn completion_during_a_transfer_is_a_conflict(pool: PgPool) {
    let (w, _, batch_id, fv1) = placement_world(&pool).await;
    packaging_batch(&w, batch_id, fv1, 2).await;
    let fv2 = vessel(&pool, w.ws, "FV2").await;
    let path = format!("/batches/{batch_id}");
    let etag = get(&w, &path).await.header("etag").to_owned();

    // The lock and the change of an open transfer.
    let mut moving = pool.begin().await.unwrap();
    sqlx::query("SELECT id FROM vessels WHERE id = $1 FOR UPDATE")
        .bind(fv1)
        .execute(&mut *moving)
        .await
        .unwrap();
    sqlx::query("UPDATE vessel_occupancies SET vessel_id = $2 WHERE batch_id = $1")
        .bind(batch_id)
        .bind(fv2)
        .execute(&mut *moving)
        .await
        .unwrap();
    let commit = async {
        // Commit only when the completion waits for a lock.
        loop {
            let waiting: bool = sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity
                 WHERE datname = current_database() AND wait_event_type = 'Lock')",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            if waiting {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        }
        moving.commit().await.unwrap();
    };
    let transitions = format!("{path}/transitions");
    let headers = [("if-match", etag.as_str())];
    let completion = post_with(&w, &transitions, json!({"to_stage": "completed"}), &headers);
    let (reply, ()) = tokio::time::timeout(std::time::Duration::from_secs(20), async {
        tokio::join!(completion, commit)
    })
    .await
    .expect("the completion waits for the transfer");
    assert_eq!(reply.status, StatusCode::CONFLICT, "{}", reply.body);
    assert_eq!(reply.body["errors"][0]["code"], "vessels_changed");
    assert_eq!(ends(&pool, batch_id).await, [None]);
}

/// Deletes the batch with the given `ETag`.
async fn delete(w: &World, batch_id: Uuid, etag: &str) -> StatusCode {
    let path = format!("/batches/{batch_id}");
    let headers = [("if-match", etag)];
    let reply = call_as(w, w.admin, "DELETE", &path, None, &headers).await;
    reply.status
}

async fn delete_and_check(w: &World, batch_id: Uuid) {
    let path = format!("/batches/{batch_id}");
    let etag = get(w, &path).await.header("etag").to_owned();
    assert_eq!(delete(w, batch_id, &etag).await, StatusCode::NO_CONTENT);
}

async fn restore(w: &World, batch_id: Uuid) {
    let path = format!("/trash/batch/{batch_id}/restore");
    let reply = post(w, &path, json!({})).await;
    assert_eq!(reply.status, StatusCode::OK, "{}", reply.body);
}

/// The batch and the vessel of each open occupancy.
async fn open_occupancies(pool: &PgPool) -> Vec<(Uuid, Uuid)> {
    sqlx::query_as(
        "SELECT batch_id, vessel_id FROM vessel_occupancies WHERE upper_inf(period)
         ORDER BY vessel_id",
    )
    .fetch_all(pool)
    .await
    .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn restored_batch_gets_its_vessel_back(pool: PgPool) {
    let (w, _, batch_id, fv1) = placement_world(&pool).await;
    packaging_batch(&w, batch_id, fv1, 2).await;
    delete_and_check(&w, batch_id).await;
    assert_eq!(open_occupancies(&pool).await, []);
    sqlx::query("DELETE FROM outbox")
        .execute(&pool)
        .await
        .unwrap();

    restore(&w, batch_id).await;
    assert_eq!(open_occupancies(&pool).await, [(batch_id, fv1)]);
    // The event that gives held device readings to the batch.
    let events: i64 =
        sqlx::query_scalar("SELECT count(*) FROM outbox WHERE topic = 'vessel.occupancy_recorded'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(events, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn restore_leaves_a_taken_vessel_to_the_other_batch(pool: PgPool) {
    let (w, version, batch_id, fv1) = placement_world(&pool).await;
    packaging_batch(&w, batch_id, fv1, 2).await;
    delete_and_check(&w, batch_id).await;
    let next = batch(&w, &version).await;
    clean(&w, fv1).await;
    let path = format!("/vessels/{fv1}/placements");
    let placed = post(&w, &path, body(next, 20.0, Utc::now())).await;
    assert_eq!(placed.status, StatusCode::CREATED, "{}", placed.body);

    restore(&w, batch_id).await;
    assert_eq!(open_occupancies(&pool).await, [(next, fv1)]);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn delete_with_an_old_etag_keeps_the_vessel(pool: PgPool) {
    let (w, _, batch_id, fv1) = placement_world(&pool).await;
    let path = format!("/batches/{batch_id}");
    let old = get(&w, &path).await.header("etag").to_owned();
    packaging_batch(&w, batch_id, fv1, 2).await;
    let status = delete(&w, batch_id, &old).await;
    assert_eq!(status, StatusCode::PRECONDITION_FAILED);
    assert_eq!(open_occupancies(&pool).await, [(batch_id, fv1)]);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn restore_leaves_a_cleaned_vessel_empty(pool: PgPool) {
    let (w, _, batch_id, fv1) = placement_world(&pool).await;
    packaging_batch(&w, batch_id, fv1, 2).await;
    delete_and_check(&w, batch_id).await;
    clean(&w, fv1).await;
    restore(&w, batch_id).await;
    assert_eq!(open_occupancies(&pool).await, []);
}

/// An occupancy that the deletion ended appears while the restore waits for a vessel lock. Its
/// vessel is not locked, so the restore is refused and nothing changes.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn restore_refuses_a_vessel_set_that_changed(pool: PgPool) {
    let (w, _, batch_id, fv1) = placement_world(&pool).await;
    packaging_batch(&w, batch_id, fv1, 2).await;
    delete_and_check(&w, batch_id).await;
    let fv2 = vessel(&pool, w.ws, "FV2").await;

    let mut other = pool.begin().await.unwrap();
    sqlx::query("SELECT id FROM vessels WHERE id = $1 FOR UPDATE")
        .bind(fv1)
        .execute(&mut *other)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO vessel_occupancies
             (id, workspace_id, batch_id, vessel_id, status, period, volume_l)
         SELECT $1, workspace_id, batch_id, $2, status, period, volume_l
         FROM vessel_occupancies WHERE batch_id = $3",
    )
    .bind(Uuid::now_v7())
    .bind(fv2)
    .bind(batch_id)
    .execute(&mut *other)
    .await
    .unwrap();
    let commit = async {
        // Commit only when the restore waits for the lock: the order does not depend on time.
        loop {
            let waiting: bool = sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity
                 WHERE datname = current_database() AND wait_event_type = 'Lock')",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            if waiting {
                break;
            }
            tokio::task::yield_now().await;
        }
        other.commit().await.unwrap();
    };
    let path = format!("/trash/batch/{batch_id}/restore");
    let (reply, ()) = tokio::time::timeout(std::time::Duration::from_secs(20), async {
        tokio::join!(post(&w, &path, json!({})), commit)
    })
    .await
    .expect("the restore waits for the vessel lock");
    assert_eq!(reply.status, StatusCode::CONFLICT, "{}", reply.body);
    assert_eq!(reply.body["errors"][0]["code"], "vessels_changed");
    assert_eq!(open_occupancies(&pool).await, []);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_tank_with_a_batch_cannot_be_deleted(pool: PgPool) {
    let (w, _, batch_id, fv1) = placement_world(&pool).await;
    let placements = format!("/vessels/{fv1}/placements");
    let at = Utc::now() - Duration::hours(1);
    let placed = post(&w, &placements, body(batch_id, 20.0, at)).await;
    assert_eq!(placed.status, StatusCode::CREATED, "{}", placed.body);
    let path = format!("/vessels/{fv1}");
    let etag = get(&w, &path).await.header("etag").to_owned();
    let headers = [("if-match", etag.as_str())];
    let refused = call_as(&w, w.admin, "DELETE", &path, None, &headers).await;
    assert_eq!(refused.status, StatusCode::CONFLICT, "{}", refused.body);
    assert_eq!(refused.body["errors"][0]["code"], "vessel_occupied");
}
