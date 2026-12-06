//! Quality read and release decision of a batch (API-GAP E21, #995). Needs PostgreSQL
//! (`#[sqlx::test]`); the engine runs in process.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::float_cmp)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, ipa, post, published_recipe, world};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

/// A batch of a published recipe in `stage`. Returns the batch and its recipe.
async fn batch_in_stage(w: &World, stage: &str) -> (Uuid, Uuid) {
    let (recipe, version) = published_recipe(w, ipa()).await;
    let batch = post(w, "/batches", json!({"recipe_version_id": version})).await;
    assert_eq!(batch.status, StatusCode::CREATED, "{}", batch.body);
    let batch_id = batch.body["id"].as_str().unwrap().parse::<Uuid>().unwrap();
    sqlx::query("UPDATE batches SET stage = $2 WHERE id = $1")
        .bind(batch_id)
        .bind(stage)
        .execute(&w.pool)
        .await
        .unwrap();
    (batch_id, recipe.parse().unwrap())
}

async fn release(w: &World, user: Uuid, batch_id: Uuid, body: serde_json::Value) -> support::Reply {
    let key = Uuid::now_v7().to_string();
    call_as(
        w,
        user,
        "POST",
        &format!("/batches/{batch_id}/quality/release"),
        Some(body),
        &[("idempotency-key", key.as_str())],
    )
    .await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn quality_read_shows_limits_current_results_and_release(pool: PgPool) {
    let w = world(&pool).await;
    let (batch_id, recipe_id) = batch_in_stage(&w, "conditioning").await;
    let spec = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO quality_specs (id, workspace_id, recipe_id, parameter, min_value, max_value)
         VALUES ($1, $2, $3, 'og', 1.048, 1.054)",
    )
    .bind(spec)
    .bind(w.ws)
    .bind(recipe_id)
    .execute(&pool)
    .await
    .unwrap();
    // A wrong og value, its correction, and a ph value without a spec limit.
    let wrong = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO lab_results (id, workspace_id, batch_id, spec_id, parameter, value, source,
             measured_at)
         VALUES ($1, $2, $3, $4, 'og', 1.040, 'in_house', now() - interval '2 hours'),
                ($5, $2, $3, NULL, 'ph', 4.3, 'in_house', now() - interval '1 hour')",
    )
    .bind(wrong)
    .bind(w.ws)
    .bind(batch_id)
    .bind(spec)
    .bind(Uuid::now_v7())
    .execute(&pool)
    .await
    .unwrap();
    let correction = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO lab_results (id, workspace_id, batch_id, spec_id, parameter, value, source,
             measured_at, corrects_id)
         VALUES ($1, $2, $3, $4, 'og', 1.056, 'lab', now() - interval '3 hours', $5)",
    )
    .bind(correction)
    .bind(w.ws)
    .bind(batch_id)
    .bind(spec)
    .bind(wrong)
    .execute(&pool)
    .await
    .unwrap();

    let quality = get(&w, &format!("/batches/{batch_id}/quality")).await;
    assert_eq!(quality.status, StatusCode::OK, "{}", quality.body);
    assert_eq!(quality.body["release_state"], "pending");
    assert_eq!(
        quality.body["limits"],
        json!([{"parameter": "og", "min": 1.048, "max": 1.054, "unit": "sg"}])
    );
    let results = quality.body["results"].as_array().unwrap();
    assert_eq!(results.len(), 2, "{results:?}");
    assert_eq!(results[0]["parameter"], "og");
    assert_eq!(results[0]["value"], 1.056);
    assert_eq!(results[0]["pass"], false);
    assert_eq!(results[0]["method"], "lab");
    assert_eq!(results[1]["parameter"], "ph");
    assert_eq!(results[1]["pass"], true);

    let held = release(
        &w,
        w.admin,
        batch_id,
        json!({"decision": "held", "reason": "OG high"}),
    )
    .await;
    assert_eq!(held.status, StatusCode::CREATED, "{}", held.body);
    let quality = get(&w, &format!("/batches/{batch_id}/quality")).await;
    assert_eq!(quality.body["release_state"], "held");
    assert_eq!(quality.body["release"]["reason"], "OG high");
    assert_eq!(quality.body["release"]["decided_by"], json!(w.admin));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn release_with_batch_record_succeeds(pool: PgPool) {
    let w = world(&pool).await;
    let (batch_id, _) = batch_in_stage(&w, "packaging").await;
    // The user has only the view permission and `batch.record` (owner decision, #995).
    w.auth.add(w.other, w.ws, &["recipe.view", "batch.record"]);
    let released = release(&w, w.other, batch_id, json!({"decision": "released"})).await;
    assert_eq!(released.status, StatusCode::CREATED, "{}", released.body);
    assert_eq!(released.body["decision"], "released");
    assert_eq!(released.body["decided_by"], json!(w.other));
    assert!(released.body["reason"].is_null());
    let rows: i64 = sqlx::query_scalar("SELECT count(*) FROM releases WHERE batch_id = $1")
        .bind(batch_id)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(rows, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn release_without_batch_record_is_denied(pool: PgPool) {
    let w = world(&pool).await;
    let (batch_id, _) = batch_in_stage(&w, "conditioning").await;
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let denied = release(&w, w.other, batch_id, json!({"decision": "released"})).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
    // The view permission still reads the quality.
    let read = call_as(
        &w,
        w.other,
        "GET",
        &format!("/batches/{batch_id}/quality"),
        None,
        &[],
    )
    .await;
    assert_eq!(read.status, StatusCode::OK, "{}", read.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn release_of_another_workspace_batch_is_not_found(pool: PgPool) {
    let w = world(&pool).await;
    let other = world(&pool).await;
    let (foreign_batch, _) = batch_in_stage(&other, "conditioning").await;
    let missing = release(&w, w.admin, foreign_batch, json!({"decision": "released"})).await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND, "{}", missing.body);
    let read = get(&w, &format!("/batches/{foreign_batch}/quality")).await;
    assert_eq!(read.status, StatusCode::NOT_FOUND, "{}", read.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn invalid_release_transitions_are_rejected(pool: PgPool) {
    let w = world(&pool).await;
    let (fermenting, _) = batch_in_stage(&w, "fermenting").await;
    let early = release(&w, w.admin, fermenting, json!({"decision": "released"})).await;
    assert_eq!(early.status, StatusCode::CONFLICT, "{}", early.body);
    assert_eq!(early.body["errors"][0]["code"], "batch_not_ready");

    let (batch_id, _) = batch_in_stage(&w, "conditioning").await;
    let bad = release(&w, w.admin, batch_id, json!({"decision": "approved"})).await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", bad.body);
    assert_eq!(bad.body["errors"][0]["code"], "invalid_value");
    let no_reason = release(&w, w.admin, batch_id, json!({"decision": "held"})).await;
    assert_eq!(no_reason.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(no_reason.body["errors"][0]["code"], "required");

    let ok = release(&w, w.admin, batch_id, json!({"decision": "released"})).await;
    assert_eq!(ok.status, StatusCode::CREATED, "{}", ok.body);
    let again = release(&w, w.admin, batch_id, json!({"decision": "released"})).await;
    assert_eq!(again.status, StatusCode::CONFLICT, "{}", again.body);
    assert_eq!(again.body["errors"][0]["code"], "release_unchanged");

    let rejected = release(
        &w,
        w.admin,
        batch_id,
        json!({"decision": "rejected", "reason": "Infection"}),
    )
    .await;
    assert_eq!(rejected.status, StatusCode::CREATED, "{}", rejected.body);
    let after = release(&w, w.admin, batch_id, json!({"decision": "released"})).await;
    assert_eq!(after.status, StatusCode::CONFLICT, "{}", after.body);
    assert_eq!(after.body["errors"][0]["code"], "release_final");
}
