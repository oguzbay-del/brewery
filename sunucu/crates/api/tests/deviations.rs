//! Manual deviations and the hold of a batch (E43, #2306). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{Duration, Utc};
use domain::{ALL, World, call_as, get, ipa, patch, post, published_recipe, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

/// A Business workspace with the Production module. `admin` has the quality role, `other` records.
async fn quality_world(pool: &PgPool) -> World {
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
    let mut all = ALL.to_vec();
    all.extend(["release.approve", "container.status", "container.manage"]);
    w.auth.add(w.admin, w.ws, &all);
    w
}

async fn batch(w: &World, version: &str, stage: &str) -> Uuid {
    let r = post(w, "/batches", json!({"recipe_version_id": version})).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["on_hold"], false);
    let id: Uuid = r.body["id"].as_str().unwrap().parse().unwrap();
    sqlx::query("UPDATE batches SET stage = $2 WHERE id = $1")
        .bind(id)
        .bind(stage)
        .execute(&w.pool)
        .await
        .unwrap();
    id
}

async fn hold(w: &World, id: Uuid) -> String {
    let r = post(
        w,
        &format!("/batches/{id}/deviations"),
        json!({"description": " Oxygen 62 ppb ", "severity": "major"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["kind"], "manual");
    assert_eq!(r.body["status"], "open");
    assert_eq!(r.body["description"], "Oxygen 62 ppb");
    assert_eq!(r.body["severity"], "major");
    assert_eq!(r.body["holds_batch"], true);
    r.body["id"].as_str().unwrap().to_owned()
}

async fn decide(w: &World, id: Uuid, deviation: &str, body: Value) -> support::Reply {
    let path = format!("/batches/{id}/deviations/{deviation}/decision");
    call_as(w, w.admin, "POST", &path, Some(body), &[]).await
}

async fn advance(w: &World, id: Uuid, to: &str) -> support::Reply {
    let current = get(w, &format!("/batches/{id}")).await;
    let etag = current.header("etag").to_owned();
    call_as(
        w,
        w.admin,
        "POST",
        &format!("/batches/{id}/transitions"),
        Some(json!({"to_stage": to})),
        &[("if-match", &etag)],
    )
    .await
}

fn refused(r: &support::Reply, code: &str) {
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], code, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_manual_deviation_holds_the_batch_until_every_decision(pool: PgPool) {
    let w = quality_world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let id = batch(&w, &version, "conditioning").await;
    let path = format!("/batches/{id}");
    let etag = get(&w, &path).await.header("etag").to_owned();
    let first = hold(&w, id).await;
    let second = hold(&w, id).await;

    // The stage stays. The stored copy of a client is old.
    let held = call_as(
        &w,
        w.admin,
        "GET",
        &path,
        None,
        &[("if-none-match", etag.as_str())],
    )
    .await;
    assert_eq!(held.status, StatusCode::OK, "{}", held.body);
    assert_eq!(held.body["on_hold"], true);
    assert_eq!(held.body["stage"], "conditioning");
    let board = get(&w, "/production/board").await;
    assert_eq!(board.body["columns"][0]["batches"][0]["on_hold"], true);

    refused(&advance(&w, id, "packaging").await, "batch_on_hold");
    refused(&advance(&w, id, "cancelled").await, "batch_on_hold");
    let release = post(
        &w,
        &format!("{path}/quality/release"),
        json!({"decision": "released"}),
    )
    .await;
    refused(&release, "batch_on_hold");
    let etag = get(&w, &path).await.header("etag").to_owned();
    let delete = call_as(
        &w,
        w.admin,
        "DELETE",
        &path,
        None,
        &[("if-match", etag.as_str())],
    )
    .await;
    refused(&delete, "batch_on_hold");
    let keg = post(
        &w,
        "/package-types",
        json!({"kind": "keg", "name": "Keg", "volume_l": 30.0}),
    )
    .await;
    let run = post(
        &w,
        "/packaging-runs",
        json!({"batch_id": id, "package_type_id": keg.body["id"], "planned_volume": 20.0}),
    )
    .await;
    refused(&run, "batch_on_hold");
    // A note alone does not end the hold.
    let resolve = patch(
        &w,
        &format!("{path}/deviations/{first}"),
        json!({"status": "resolved", "note": "ok"}),
        "",
    )
    .await;
    refused(&resolve, "decision_required");

    let r = decide(
        &w,
        id,
        &first,
        json!({"decision": "return", "note": "In range"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "resolved");
    assert_eq!(r.body["decision"], "return");
    assert_eq!(r.body["note"], "In range");
    assert_eq!(get(&w, &path).await.body["on_hold"], true);
    let r = decide(&w, id, &first, json!({"decision": "dispose", "note": "No"})).await;
    refused(&r, "already_decided");
    let r = decide(&w, id, &second, json!({"decision": "return", "note": "Ok"})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(get(&w, &path).await.body["on_hold"], false);
    let r = advance(&w, id, "packaging").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);

    let audited: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM audit_log WHERE record_kind = 'deviation' AND record_id = $1::uuid",
    )
    .bind(&first)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(audited, 2);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_disposal_cancels_the_batch_and_empties_the_tank(pool: PgPool) {
    let w = quality_world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let id = batch(&w, &version, "fermenting").await;
    let other = batch(&w, &version, "fermenting").await;
    let start = Utc::now() - Duration::hours(5);
    let mut tanks = Vec::new();
    for (code, batch) in [("FV1", id), ("FV2", other)] {
        let tank = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO vessels (id, workspace_id, code, kind, capacity_l, cleaning_status)
             VALUES ($1, $2, $3, 'fermenter', 80, 'clean')",
        )
        .bind(tank)
        .bind(w.ws)
        .bind(code)
        .execute(&pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO vessel_occupancies (id, workspace_id, batch_id, vessel_id, status, period, volume_l)
             VALUES ($1, $2, $3, $4, 'actual', tstzrange($5, NULL, '[)'), 30)",
        )
        .bind(Uuid::now_v7())
        .bind(w.ws)
        .bind(batch)
        .bind(tank)
        .bind(start)
        .execute(&pool)
        .await
        .unwrap();
        tanks.push(tank);
    }
    let deviation = hold(&w, id).await;
    // The beer on hold goes into no other batch, in either direction.
    for (from, to) in [(tanks[0], tanks[1]), (tanks[1], tanks[0])] {
        let r = post(
            &w,
            &format!("/vessels/{from}/transfers"),
            json!({"target_vessel_id": to, "volume_l": 10, "kind": "merge",
                "occurred_at": start + Duration::hours(1)}),
        )
        .await;
        refused(&r, "batch_on_hold");
    }
    let early =
        json!({"decision": "dispose", "note": "Sour", "emptied_at": start - Duration::hours(1)});
    let r = decide(&w, id, &deviation, early).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let r = decide(
        &w,
        id,
        &deviation,
        json!({"decision": "dispose", "note": "Sour"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["decision"], "dispose");
    let b = get(&w, &format!("/batches/{id}")).await.body;
    assert_eq!(b["stage"], "cancelled");
    assert_eq!(b["on_hold"], false);
    let open: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM vessel_occupancies WHERE batch_id = $1 AND upper_inf(period)",
    )
    .bind(id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(open, 0);
    // A closed batch takes no new hold.
    let r = post(
        &w,
        &format!("/batches/{id}/deviations"),
        json!({"description": "Late"}),
    )
    .await;
    refused(&r, "batch_closed");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn input_permissions_and_mode_are_checked(pool: PgPool) {
    let w = quality_world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let id = batch(&w, &version, "brewing").await;
    let list = format!("/batches/{id}/deviations");
    for (body, field) in [
        (json!({"description": "  "}), "/description"),
        (json!({"description": "x".repeat(4001)}), "/description"),
        (json!({"description": "x", "severity": "huge"}), "/severity"),
    ] {
        let r = post(&w, &list, body).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], field);
    }
    let deviation = hold(&w, id).await;
    for (body, field) in [
        (json!({"decision": "keep", "note": "x"}), "/decision"),
        (json!({"decision": "return", "note": " "}), "/note"),
        (
            json!({"decision": "return", "note": "x", "emptied_at": Utc::now()}),
            "/emptied_at",
        ),
    ] {
        let r = decide(&w, id, &deviation, body).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], field);
    }
    // The member who records cannot decide.
    let r = call_as(
        &w,
        w.other,
        "POST",
        &format!("{list}/{deviation}/decision"),
        Some(json!({"decision": "return", "note": "x"})),
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let other = batch(&w, &version, "brewing").await;
    let r = decide(
        &w,
        other,
        &deviation,
        json!({"decision": "return", "note": "x"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    // An automatic record holds nothing.
    let auto = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO deviations (id, workspace_id, batch_id, kind)
         VALUES ($1, $2, $3, 'ingredient_amount')",
    )
    .bind(auto)
    .bind(w.ws)
    .bind(other)
    .execute(&pool)
    .await
    .unwrap();
    assert_eq!(
        get(&w, &format!("/batches/{other}")).await.body["on_hold"],
        false
    );
    let r = decide(
        &w,
        other,
        &auto.to_string(),
        json!({"decision": "return", "note": "x"}),
    )
    .await;
    refused(&r, "does_not_hold");

    sqlx::query("UPDATE workspaces SET mode = 'home' WHERE id = $1")
        .bind(w.ws)
        .execute(&pool)
        .await
        .unwrap();
    let r = post(&w, &list, json!({"description": "x"})).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
}
