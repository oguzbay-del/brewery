//! Added steps and the step order of a brew day (E04, #2306). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{DateTime, Duration, Utc};
use domain::{World, call_as, get, ipa, patch, post, published_recipe, world};
use serde_json::{Value, json};
use sqlx::PgPool;

async fn batch(w: &World, planned_date: Option<&str>) -> String {
    let (_, version) = published_recipe(w, ipa()).await;
    let body = json!({"recipe_version_id": version, "planned_date": planned_date});
    let r = post(w, "/batches", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    format!("/batches/{}", r.body["id"].as_str().unwrap())
}

async fn steps(w: &World, batch: &str) -> Vec<Value> {
    let r = get(w, &format!("{batch}/steps")).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    r.body["items"].as_array().unwrap().clone()
}

fn kinds(steps: &[Value]) -> Vec<&str> {
    steps.iter().map(|s| s["kind"].as_str().unwrap()).collect()
}

fn ids(steps: &[Value]) -> Vec<String> {
    let id = |s: &Value| s["id"].as_str().unwrap().to_owned();
    steps.iter().map(id).collect()
}

fn time(step: &Value, field: &str) -> DateTime<Utc> {
    step[field].as_str().unwrap().parse().unwrap()
}

/// Every step starts where the step before it ends, and the positions have no gap.
fn assert_continuous(steps: &[Value]) {
    for (i, pair) in steps.windows(2).enumerate() {
        assert_eq!(
            time(&pair[0], "planned_end_at"),
            time(&pair[1], "planned_start_at")
        );
        assert_eq!(pair[1]["position"], i + 1);
    }
}

async fn put(w: &World, path: &str, body: Value) -> support::Reply {
    call_as(w, w.admin, "PUT", path, Some(body), &[]).await
}

async fn start(w: &World, batch: &str, step: &Value) {
    let path = format!("{batch}/steps/{}", step["id"].as_str().unwrap());
    let etag = format!("\"{}\"", step["version"]);
    let r = patch(w, &path, json!({"status": "running"}), &etag).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
}

fn refused(r: &support::Reply, status: StatusCode, field: &str, code: &str) {
    assert_eq!(r.status, status, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], field, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], code, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_added_step_shifts_the_later_steps(pool: PgPool) {
    let w = world(&pool).await;
    let path = batch(&w, Some("2026-11-28")).await;
    let before = steps(&w, &path).await;
    assert_eq!(before[1]["plan_position"], 1);
    assert_continuous(&before);

    let r = post(
        &w,
        &format!("{path}/steps"),
        json!({"name": " Protein rest ", "duration_min": 15.0, "after_step_id": before[0]["id"]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["kind"], "custom");
    assert_eq!(r.body["name"], "Protein rest");
    assert_eq!(r.body["position"], 1);
    assert_eq!(r.body["plan_position"], Value::Null);
    assert_eq!(r.body["status"], "pending");

    let after = steps(&w, &path).await;
    assert_eq!(after.len(), before.len() + 1);
    assert_continuous(&after);
    assert_eq!(after[0], before[0], "an earlier step does not change");
    assert_eq!(after[2]["plan_position"], 1);
    assert_eq!(
        time(&after[2], "planned_start_at") - time(&before[1], "planned_start_at"),
        Duration::minutes(15)
    );

    // At the start and at the end; without a duration the step takes no time.
    let first = post(&w, &format!("{path}/steps"), json!({"name": "Clean"})).await;
    assert_eq!(first.body["position"], 0, "{}", first.body);
    let all = steps(&w, &path).await;
    let last = post(
        &w,
        &format!("{path}/steps"),
        json!({"name": "Label", "duration_min": 20.0, "after_step_id": all.last().unwrap()["id"]}),
    )
    .await;
    assert_eq!(last.body["position"], all.len(), "{}", last.body);
    let all = steps(&w, &path).await;
    assert_continuous(&all);
    assert_eq!(
        time(&all[0], "planned_start_at"),
        time(&before[0], "planned_start_at")
    );

    let audited: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM audit_log WHERE action = 'record.create' AND record_kind = 'batch_step'",
    )
    .fetch_one(&w.pool)
    .await
    .unwrap();
    assert_eq!(audited, 3);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_step_is_refused_with_a_bad_value_or_place(pool: PgPool) {
    let w = world(&pool).await;
    let path = batch(&w, None).await;
    let list = steps(&w, &path).await;
    let add = format!("{path}/steps");
    for (body, field, code) in [
        (json!({"name": "  "}), "/name", "required"),
        (json!({"name": "x".repeat(201)}), "/name", "too_long"),
        (
            json!({"name": "a", "duration_min": 0.0}),
            "/duration_min",
            "out_of_range",
        ),
        (
            json!({"name": "a", "duration_min": 43_201.0}),
            "/duration_min",
            "out_of_range",
        ),
        (
            json!({"name": "a", "after_step_id": w.ws}),
            "/after_step_id",
            "not_found",
        ),
    ] {
        let r = post(&w, &add, body).await;
        refused(&r, StatusCode::UNPROCESSABLE_ENTITY, field, code);
    }

    // Not before a step that started.
    start(&w, &path, &list[1]).await;
    let r = post(
        &w,
        &add,
        json!({"name": "a", "after_step_id": list[0]["id"]}),
    )
    .await;
    refused(&r, StatusCode::CONFLICT, "/after_step_id", "step_started");
    let r = post(
        &w,
        &add,
        json!({"name": "a", "after_step_id": list[1]["id"]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(
        r.body["planned_start_at"],
        Value::Null,
        "no date, no planned time"
    );

    for stage in ["completed", "cancelled"] {
        sqlx::query("UPDATE batches SET stage = $1")
            .bind(stage)
            .execute(&w.pool)
            .await
            .unwrap();
        let r = post(&w, &add, json!({"name": "a"})).await;
        refused(&r, StatusCode::CONFLICT, "/stage", "batch_closed");
        let r = put(&w, &format!("{add}/order"), json!({"step_ids": []})).await;
        refused(&r, StatusCode::CONFLICT, "/stage", "batch_closed");
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_waiting_steps_change_their_order(pool: PgPool) {
    let w = world(&pool).await;
    let path = batch(&w, Some("2026-11-28")).await;
    let before = steps(&w, &path).await;
    start(&w, &path, &before[0]).await;
    let order = format!("{path}/steps/order");

    let mut swapped = ids(&before);
    swapped.swap(1, 2);
    let r = put(&w, &order, json!({"step_ids": swapped})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let after = r.body["items"].as_array().unwrap().clone();
    assert_eq!(ids(&after), swapped);
    assert_continuous(&after);
    assert_eq!(after[1]["plan_position"], 2);
    assert_eq!(after[2]["plan_position"], 1);
    // The steps after the change keep their record: the total time did not change.
    assert_eq!(after[3], before[3]);
    assert_eq!(steps(&w, &path).await, after);

    // The same order again changes nothing.
    let r = put(&w, &order, json!({"step_ids": swapped})).await;
    assert_eq!(r.body["items"].as_array().unwrap(), &after);
    let audited: Vec<(Value, Value)> = sqlx::query_as(
        "SELECT previous_value, new_value FROM audit_log \
         WHERE action = 'record.update' AND record_kind = 'batch'",
    )
    .fetch_all(&w.pool)
    .await
    .unwrap();
    assert_eq!(audited.len(), 1);
    assert_eq!(audited[0].0["step_ids"], json!(ids(&before)));
    assert_eq!(audited[0].1["step_ids"], json!(swapped));

    let mut started = swapped.clone();
    started.swap(0, 1);
    let r = put(&w, &order, json!({"step_ids": started})).await;
    refused(&r, StatusCode::CONFLICT, "/step_ids", "step_started");
    let mut twice = swapped.clone();
    twice[2] = twice[1].clone();
    for list in [swapped[1..].to_vec(), twice] {
        let r = put(&w, &order, json!({"step_ids": list})).await;
        refused(&r, StatusCode::CONFLICT, "/step_ids", "steps_changed");
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_package_keeps_the_timers_with_their_step(pool: PgPool) {
    api::brew_day::set_signing_key(b"test-signing-key-of-the-brew-day-package", "k-test");
    let w = world(&pool).await;
    let path = batch(&w, Some("2026-11-28")).await;
    let before = steps(&w, &path).await;
    let boil = kinds(&before).iter().position(|k| *k == "boil").unwrap();
    let r = post(
        &w,
        &format!("{path}/steps"),
        json!({"name": "Clean", "duration_min": 10.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let mut list = ids(&steps(&w, &path).await);
    list.swap(boil + 1, boil + 2);
    let r = put(
        &w,
        &format!("{path}/steps/order"),
        json!({"step_ids": list}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);

    let r = post(&w, &format!("{path}/brew-day-package"), json!({})).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let packed = r.body["content"]["steps"].as_array().unwrap();
    let stored = steps(&w, &path).await;
    assert_eq!(packed.len(), stored.len());
    for (p, s) in packed.iter().zip(&stored) {
        assert_eq!(p["step_id"], s["id"]);
        assert_eq!(p["name"], s["name"]);
        assert_eq!(time(p, "planned_start_at"), time(s, "planned_start_at"));
        assert_eq!(
            p["kind"] == "boil",
            p["timers"]
                .as_array()
                .unwrap()
                .iter()
                .any(|t| t["label"].as_str().unwrap().starts_with("Add ")),
            "{p}"
        );
    }
    assert_eq!(packed[0]["duration_min"], 10.0);
    assert_eq!(packed[boil + 2]["kind"], "boil");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_step_change_needs_the_record_permission(pool: PgPool) {
    let w = world(&pool).await;
    let path = batch(&w, None).await;
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    for (method, tail, body) in [
        ("POST", "steps", json!({"name": "a"})),
        ("PUT", "steps/order", json!({"step_ids": []})),
    ] {
        let r = call_as(
            &w,
            w.other,
            method,
            &format!("{path}/{tail}"),
            Some(body),
            &[("idempotency-key", "0192f1c0-7a3b-7000-8000-00000000000b")],
        )
        .await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    }
}
