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

async fn new_batch(w: &World, version: &serde_json::Value) -> Uuid {
    let batch = post(w, "/batches", json!({"recipe_version_id": version})).await;
    assert_eq!(batch.status, StatusCode::CREATED, "{}", batch.body);
    batch.body["id"].as_str().unwrap().parse().unwrap()
}

/// Vessels FV1 (batch A, 50 L) and FV2 (batch B, 50 L, not clean) with one recipe version,
/// occupied for three hours.
struct MergeWorld {
    w: World,
    version: serde_json::Value,
    a: Uuid,
    b: Uuid,
    fv1: Uuid,
    fv2: Uuid,
    occupied_at: chrono::DateTime<Utc>,
}

async fn merge_world(pool: &PgPool) -> MergeWorld {
    let w = production_world(pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let version = json!(version);
    let (a, b) = (new_batch(&w, &version).await, new_batch(&w, &version).await);
    let fv1 = vessel(pool, w.ws, "FV1").await;
    let fv2 = vessel(pool, w.ws, "FV2").await;
    sqlx::query("UPDATE vessels SET cleaning_status = 'dirty' WHERE id = $1")
        .bind(fv2)
        .execute(pool)
        .await
        .unwrap();
    let occupied_at = Utc::now() - Duration::hours(3);
    initial_occupancy(pool, w.ws, a, fv1, occupied_at).await;
    initial_occupancy(pool, w.ws, b, fv2, occupied_at).await;
    MergeWorld {
        w,
        version,
        a,
        b,
        fv1,
        fv2,
        occupied_at,
    }
}

async fn open_volumes(pool: &PgPool, ws: Uuid) -> Vec<(Uuid, Uuid, f64)> {
    sqlx::query_as(
        "SELECT vessel_id, batch_id, volume_l FROM vessel_occupancies
         WHERE workspace_id = $1 AND status = 'actual' AND upper_inf(period) ORDER BY vessel_id",
    )
    .bind(ws)
    .fetch_all(pool)
    .await
    .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn merge_keeps_the_target_batch_and_closes_the_source_at_its_last_volume(pool: PgPool) {
    let m = merge_world(&pool).await;
    let path = format!("/vessels/{}/transfers", m.fv1);
    let first_at = m.occupied_at + Duration::hours(1);
    let body = json!({
        "target_vessel_id": m.fv2, "volume_l": 20, "kind": "merge", "occurred_at": first_at
    });
    let key = Uuid::now_v7().to_string();
    let headers = [("idempotency-key", key.as_str())];
    let first = call_as(&m.w, m.w.admin, "POST", &path, Some(body.clone()), &headers).await;
    assert_eq!(first.status, StatusCode::CREATED, "{}", first.body);
    assert_eq!(first.body["source"]["remaining_volume_l"], 30.0);
    assert_eq!(first.body["target"]["volume_l"], 70.0);
    assert_eq!(first.body["target"]["batch_ids"], json!([m.b]));
    // The replay moves nothing again, and a user without the permission sees no replay.
    let replay = call_as(&m.w, m.w.admin, "POST", &path, Some(body.clone()), &headers).await;
    assert_eq!(replay.header("idempotent-replayed"), "true");
    assert_eq!(replay.body, first.body);
    let denied = call_as(&m.w, m.w.other, "POST", &path, Some(body), &headers).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    assert_eq!(
        open_volumes(&pool, m.w.ws).await,
        [(m.fv1, m.a, 30.0), (m.fv2, m.b, 70.0)]
    );
    // The source batch still has volume, so it stays open.
    let source = domain::get(&m.w, &format!("/batches/{}", m.a)).await;
    assert_eq!(source.body["stage"], "planned");
    assert!(source.body["merged_into_batch_id"].is_null());

    // FV2 has room for ten more litres only, so the last thirty need a larger capacity.
    let full = json!({
        "target_vessel_id": m.fv2, "volume_l": 30, "kind": "merge",
        "occurred_at": first_at + Duration::minutes(30)
    });
    let over = post(&m.w, &path, full.clone()).await;
    assert_eq!(over.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(over.body["errors"][0]["code"], "target_capacity_exceeded");
    sqlx::query("UPDATE vessels SET capacity_l = 100 WHERE id = $1")
        .bind(m.fv2)
        .execute(&pool)
        .await
        .unwrap();
    let last = post(&m.w, &path, full).await;
    assert_eq!(last.status, StatusCode::CREATED, "{}", last.body);
    assert_eq!(last.body["source"]["remaining_volume_l"], 0.0);
    assert_eq!(last.body["target"]["volume_l"], 100.0);
    assert_eq!(open_volumes(&pool, m.w.ws).await, [(m.fv2, m.b, 100.0)]);

    let source = domain::get(&m.w, &format!("/batches/{}", m.a)).await;
    assert_eq!(source.body["stage"], "completed");
    assert_eq!(source.body["merged_into_batch_id"], json!(m.b));
    let closed_at: chrono::DateTime<Utc> =
        serde_json::from_value(source.body["completed_at"].clone()).unwrap();
    assert_eq!(
        (closed_at - (first_at + Duration::minutes(30))).num_milliseconds(),
        0
    );
    let target = domain::get(&m.w, &format!("/batches/{}", m.b)).await;
    assert_eq!(target.body["stage"], "planned");

    // The history keeps every step, and the lineage names the source batch.
    let history: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM vessel_occupancies WHERE workspace_id = $1 AND deleted_at IS NULL",
    )
    .bind(m.w.ws)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(history, 5);
    let moved: Vec<(String, Uuid, f64)> = sqlx::query_as(
        "SELECT t.kind, tb.batch_id, tb.volume_l FROM transfers t
         JOIN transfer_batches tb ON tb.workspace_id = t.workspace_id AND tb.transfer_id = t.id
         WHERE t.workspace_id = $1 ORDER BY t.occurred_at",
    )
    .bind(m.w.ws)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        moved,
        [
            ("merge".to_owned(), m.a, 20.0),
            ("merge".to_owned(), m.a, 30.0)
        ]
    );
    let events: Vec<(Uuid, String, String)> = sqlx::query_as(
        "SELECT batch_id, from_stage, to_stage FROM stage_events
         WHERE workspace_id = $1 AND from_stage IS NOT NULL",
    )
    .bind(m.w.ws)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(
        events,
        [(m.a, "planned".to_owned(), "completed".to_owned())]
    );
    let published: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM outbox WHERE topic = 'batch.stage_changed'
           AND payload #>> '{data,merged_into_batch_id}' = $1",
    )
    .bind(m.b.to_string())
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(published, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn merge_of_one_part_of_a_split_batch_keeps_the_batch_open(pool: PgPool) {
    let m = merge_world(&pool).await;
    let fv3 = vessel(&pool, m.w.ws, "FV3").await;
    let split_at = m.occupied_at + Duration::hours(1);
    let split = post(
        &m.w,
        &format!("/vessels/{}/transfers", m.fv1),
        json!({"target_vessel_id": fv3, "volume_l": 20, "kind": "split", "occurred_at": split_at}),
    )
    .await;
    assert_eq!(split.status, StatusCode::CREATED, "{}", split.body);
    let merge_at = split_at + Duration::minutes(10);
    let merged = post(
        &m.w,
        &format!("/vessels/{}/transfers", m.fv1),
        json!({"target_vessel_id": m.fv2, "volume_l": 30, "kind": "merge", "occurred_at": merge_at}),
    )
    .await;
    assert_eq!(merged.status, StatusCode::CREATED, "{}", merged.body);
    let source = domain::get(&m.w, &format!("/batches/{}", m.a)).await;
    assert_eq!(source.body["stage"], "planned");
    assert_eq!(
        open_volumes(&pool, m.w.ws).await,
        [(m.fv2, m.b, 80.0), (fv3, m.a, 20.0)]
    );
}

/// The two parts of one split batch can go together again. The batch does not merge into itself.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn merge_of_two_parts_of_the_same_batch_keeps_it_open(pool: PgPool) {
    let m = merge_world(&pool).await;
    let fv3 = vessel(&pool, m.w.ws, "FV3").await;
    let split_at = m.occupied_at + Duration::hours(1);
    let split = post(
        &m.w,
        &format!("/vessels/{}/transfers", m.fv1),
        json!({"target_vessel_id": fv3, "volume_l": 20, "kind": "split", "occurred_at": split_at}),
    )
    .await;
    assert_eq!(split.status, StatusCode::CREATED, "{}", split.body);
    let back = post(
        &m.w,
        &format!("/vessels/{fv3}/transfers"),
        json!({"target_vessel_id": m.fv1, "volume_l": 20, "kind": "merge",
            "occurred_at": split_at + Duration::minutes(10)}),
    )
    .await;
    assert_eq!(back.status, StatusCode::CREATED, "{}", back.body);
    let batch = domain::get(&m.w, &format!("/batches/{}", m.a)).await;
    assert_eq!(batch.body["stage"], "planned");
    assert!(batch.body["merged_into_batch_id"].is_null());
    assert_eq!(
        open_volumes(&pool, m.w.ws).await,
        [(m.fv1, m.a, 50.0), (m.fv2, m.b, 50.0)]
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn merge_refusals_change_nothing(pool: PgPool) {
    let m = merge_world(&pool).await;
    let path = format!("/vessels/{}/transfers", m.fv1);
    let at = m.occupied_at + Duration::hours(1);
    let merge = |target: Uuid, volume: f64, at: chrono::DateTime<Utc>| json!({"target_vessel_id": target, "volume_l": volume, "kind": "merge", "occurred_at": at});
    let before = open_volumes(&pool, m.w.ws).await;

    let over_draw = post(&m.w, &path, merge(m.fv2, 51.0, at)).await;
    assert_eq!(over_draw.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        over_draw.body["errors"][0]["code"],
        "source_volume_exceeded"
    );

    let empty = vessel(&pool, m.w.ws, "FV3").await;
    let no_target = post(&m.w, &path, merge(empty, 10.0, at)).await;
    assert_eq!(no_target.status, StatusCode::CONFLICT);
    assert_eq!(
        no_target.body["errors"][0]["code"],
        "target_occupancy_unavailable"
    );

    // The target batch went into its vessel after the time of the merge.
    let late = vessel(&pool, m.w.ws, "FV4").await;
    let late_batch = new_batch(&m.w, &m.version).await;
    initial_occupancy(&pool, m.w.ws, late_batch, late, at + Duration::hours(1)).await;
    let too_early = post(&m.w, &path, merge(late, 10.0, at)).await;
    assert_eq!(too_early.status, StatusCode::CONFLICT);
    assert_eq!(
        too_early.body["errors"][0]["code"],
        "target_occupancy_unavailable"
    );

    let (_, other_version) = published_recipe(&m.w, ipa()).await;
    let other_batch = new_batch(&m.w, &json!(other_version)).await;
    let fv5 = vessel(&pool, m.w.ws, "FV5").await;
    initial_occupancy(&pool, m.w.ws, other_batch, fv5, m.occupied_at).await;
    let mismatch = post(&m.w, &path, merge(fv5, 10.0, at)).await;
    assert_eq!(mismatch.status, StatusCode::CONFLICT, "{}", mismatch.body);
    assert_eq!(
        mismatch.body["errors"][0]["code"],
        "recipe_version_mismatch"
    );

    let other_ws = Uuid::now_v7();
    support::insert_workspace(&pool, other_ws).await;
    let foreign = vessel(&pool, other_ws, "FV1").await;
    let not_mine = post(&m.w, &path, merge(foreign, 10.0, at)).await;
    assert_eq!(not_mine.status, StatusCode::NOT_FOUND);

    sqlx::query("UPDATE batches SET stage = 'cancelled' WHERE id = $1")
        .bind(m.b)
        .execute(&pool)
        .await
        .unwrap();
    let closed = post(&m.w, &path, merge(m.fv2, 10.0, at)).await;
    assert_eq!(closed.status, StatusCode::CONFLICT);
    assert_eq!(closed.body["errors"][0]["code"], "batch_closed");

    let after = open_volumes(&pool, m.w.ws).await;
    assert_eq!(after.len(), before.len() + 2);
    assert!(before.iter().all(|row| after.contains(row)));
    let transfers: i64 = sqlx::query_scalar("SELECT count(*) FROM transfers")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(transfers, 0);
}

/// The target of a merge stays while the merged batch exists. The deletion of the workspace
/// still removes both.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_merge_target_is_in_use_until_the_workspace_goes(pool: PgPool) {
    let m = merge_world(&pool).await;
    sqlx::query("UPDATE vessels SET capacity_l = 100 WHERE id = $1")
        .bind(m.fv2)
        .execute(&pool)
        .await
        .unwrap();
    let merged = post(
        &m.w,
        &format!("/vessels/{}/transfers", m.fv1),
        json!({"target_vessel_id": m.fv2, "volume_l": 50, "kind": "merge",
            "occurred_at": m.occupied_at + Duration::hours(1)}),
    )
    .await;
    assert_eq!(merged.status, StatusCode::CREATED, "{}", merged.body);
    sqlx::query("UPDATE batches SET deleted_at = now() - interval '40 days' WHERE id = $1")
        .bind(m.b)
        .execute(&pool)
        .await
        .unwrap();
    let mut worker = pool.acquire().await.unwrap();
    sqlx::raw_sql("SET ROLE app_worker")
        .execute(&mut *worker)
        .await
        .unwrap();
    let mut tx = sqlx::Connection::begin(&mut *worker).await.unwrap();
    db::set_workspace_id(&mut tx, m.w.ws).await.unwrap();
    let kept: i64 = sqlx::query_scalar(
        "SELECT kept FROM purge_expired_soft_deletes(now() - interval '30 days')
         WHERE kind = 'batch'",
    )
    .fetch_one(&mut *tx)
    .await
    .unwrap();
    assert_eq!(kept, 1);
    tx.commit().await.unwrap();

    sqlx::query("UPDATE workspaces SET deleted_at = now() WHERE id = $1")
        .bind(m.w.ws)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("SELECT purge_workspace($1, NULL, 'test')")
        .bind(m.w.ws)
        .execute(&mut *worker)
        .await
        .unwrap();
    let left: i64 = sqlx::query_scalar("SELECT count(*) FROM batches")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 0);
}

/// The source vessel goes down by `volume_l + loss_l`, the target goes up by `volume_l` only.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn loss_leaves_the_source_and_does_not_reach_the_target(pool: PgPool) {
    let m = merge_world(&pool).await;
    let fv3 = vessel(&pool, m.w.ws, "FV3").await;
    let path = format!("/vessels/{}/transfers", m.fv1);
    let at = m.occupied_at + Duration::hours(1);
    let body = |target: Uuid, kind: &str, volume: f64, loss: f64, at| {
        json!({"target_vessel_id": target, "volume_l": volume, "loss_l": loss, "kind": kind,
            "occurred_at": at})
    };

    let negative = post(&m.w, &path, body(fv3, "transfer", 10.0, -0.1, at)).await;
    assert_eq!(negative.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(negative.body["errors"][0]["field"], "/loss_l");
    assert_eq!(negative.body["errors"][0]["code"], "out_of_range");
    let over_volume = post(&m.w, &path, body(fv3, "transfer", 1.0, 1.5, at)).await;
    assert_eq!(over_volume.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(over_volume.body["errors"][0]["field"], "/loss_l");
    assert_eq!(over_volume.body["errors"][0]["code"], "out_of_range");
    let too_much = post(&m.w, &path, body(fv3, "transfer", 49.0, 1.5, at)).await;
    assert_eq!(too_much.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(too_much.body["errors"][0]["field"], "/loss_l");
    assert_eq!(too_much.body["errors"][0]["code"], "source_volume_exceeded");

    // Split: 50 - 10 - 2 = 38 stay, 10 arrive.
    let split = post(&m.w, &path, body(fv3, "split", 10.0, 2.0, at)).await;
    assert_eq!(split.status, StatusCode::CREATED, "{}", split.body);
    assert_eq!(split.body["loss_l"], 2.0);
    assert_eq!(split.body["source"]["remaining_volume_l"], 38.0);
    assert_eq!(split.body["target"]["volume_l"], 10.0);

    // A split that loses the rest keeps nothing in the source.
    let later = at + Duration::minutes(10);
    let fv4 = vessel(&pool, m.w.ws, "FV4").await;
    let empties = post(&m.w, &path, body(fv4, "split", 30.0, 8.0, later)).await;
    assert_eq!(empties.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(
        empties.body["errors"][0]["code"],
        "split_needs_remaining_volume"
    );

    // Merge: 30 L move and 8 L are lost. 50 + 30 arrive, the source is empty.
    let merged = post(&m.w, &path, body(m.fv2, "merge", 30.0, 8.0, later)).await;
    assert_eq!(merged.status, StatusCode::CREATED, "{}", merged.body);
    assert_eq!(merged.body["loss_l"], 8.0);
    assert_eq!(merged.body["source"]["remaining_volume_l"], 0.0);
    assert_eq!(merged.body["target"]["volume_l"], 80.0);
    assert_eq!(open_volume(&pool, &m, m.fv1).await, None);
    assert_eq!(open_volume(&pool, &m, m.fv2).await, Some(80.0));

    // Transfer of the 10 L in FV3 with a rounding-sensitive sum, then the default loss.
    let fv3_path = format!("/vessels/{fv3}/transfers");
    let fv5 = vessel(&pool, m.w.ws, "FV5").await;
    let moved = post(
        &m.w,
        &fv3_path,
        body(fv5, "transfer", 9.7, 0.3, later + Duration::minutes(10)),
    )
    .await;
    assert_eq!(moved.status, StatusCode::CREATED, "{}", moved.body);
    assert_eq!(moved.body["source"]["remaining_volume_l"], 0.0);
    assert_eq!(moved.body["target"]["volume_l"], 9.7);
    let fv6 = vessel(&pool, m.w.ws, "FV6").await;
    let plain = post(
        &m.w,
        &format!("/vessels/{fv5}/transfers"),
        json!({"target_vessel_id": fv6, "volume_l": 9.7, "kind": "transfer",
            "occurred_at": later + Duration::minutes(20)}),
    )
    .await;
    assert_eq!(plain.status, StatusCode::CREATED, "{}", plain.body);
    assert_eq!(plain.body["loss_l"], 0.0);

    let losses: Vec<(f64, f64)> = sqlx::query_as(
        "SELECT volume_l, loss_l FROM transfers WHERE workspace_id = $1 ORDER BY occurred_at",
    )
    .bind(m.w.ws)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(losses, [(10.0, 2.0), (30.0, 8.0), (9.7, 0.3), (9.7, 0.0)]);
}

async fn open_volume(pool: &PgPool, m: &MergeWorld, vessel: Uuid) -> Option<f64> {
    sqlx::query_scalar(
        "SELECT volume_l FROM vessel_occupancies
         WHERE workspace_id = $1 AND vessel_id = $2 AND upper_inf(period)",
    )
    .bind(m.w.ws)
    .bind(vessel)
    .fetch_optional(pool)
    .await
    .unwrap()
}
