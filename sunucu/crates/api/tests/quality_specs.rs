//! Endpoint tests of the quality specification (E21, #2305). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, patch, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

async fn quality_world(pool: &PgPool) -> World {
    let w = world(pool).await;
    w.auth.add(
        w.admin,
        w.ws,
        &["recipe.view", "batch.record", "release.approve"],
    );
    w
}

async fn insert_recipe(w: &World) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query("INSERT INTO recipes (id, workspace_id, name) VALUES ($1, $2, 'IPA')")
        .bind(id)
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
    id
}

async fn insert_batch(w: &World, recipe: Uuid) -> Uuid {
    let (version, batch) = (Uuid::now_v7(), Uuid::now_v7());
    sqlx::query(
        "INSERT INTO recipe_versions (id, workspace_id, recipe_id, number, status, batch_volume_l, \
             efficiency_pct, approved_by, approved_at) \
         VALUES ($1, $2, $3, 1, 'approved', 20, 72, $4, now())",
    )
    .bind(version)
    .bind(w.ws)
    .bind(recipe)
    .bind(w.admin)
    .execute(&w.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO batches (id, workspace_id, recipe_version_id, code, name, stage) \
         VALUES ($1, $2, $3, 'B-1', 'IPA', 'conditioning')",
    )
    .bind(batch)
    .bind(w.ws)
    .bind(version)
    .execute(&w.pool)
    .await
    .unwrap();
    batch
}

async fn created(w: &World, path: &str, body: Value) -> Value {
    let r = post(w, path, body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.header("etag"), "\"1\"");
    r.body
}

async fn delete(w: &World, path: &str, etag: Option<&str>) -> support::Reply {
    let headers: Vec<(&str, &str)> = etag.map(|e| ("if-match", e)).into_iter().collect();
    call_as(w, w.admin, "DELETE", path, None, &headers).await
}

fn parameters(body: &Value) -> Vec<&str> {
    body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["parameter"].as_str().unwrap())
        .collect()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_range_is_created_listed_changed_and_deleted_with_audit(pool: PgPool) {
    let w = quality_world(&pool).await;
    let recipe = insert_recipe(&w).await;
    let list = format!("/recipes/{recipe}/quality-specs");
    let og = created(
        &w,
        &list,
        json!({"parameter": "og", "min": 1.048, "max": 1.054}),
    )
    .await;
    assert_eq!(og["unit"], "sg");
    assert_eq!(og["recipe_id"], json!(recipe));
    let color = created(
        &w,
        &list,
        json!({"parameter": "color", "max": 9.0, "notes": " pale "}),
    )
    .await;
    assert_eq!(color["min"], Value::Null);
    assert_eq!(color["notes"], "pale");
    let r = get(&w, &list).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(parameters(&r.body), ["color", "og"]);
    assert_eq!(r.body["next_cursor"], Value::Null);

    let path = format!("{list}/{}", og["id"].as_str().unwrap());
    let r = patch(&w, &path, json!({"min": null, "max": 1.06}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["min"], Value::Null);
    assert_eq!(r.body["max"], 1.06);
    assert_eq!(r.body["version"], 2);
    // A stale version, a missing `If-Match` and the fixed parameter are refused.
    let r = patch(&w, &path, json!({"max": 1.07}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED, "{}", r.body);
    let r = delete(&w, &path, None).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED, "{}", r.body);
    let r = patch(&w, &path, json!({"parameter": "fg"}), "\"2\"").await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/parameter");
    let r = patch(&w, &path, json!({"max": null}), "\"2\"").await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);

    let r = delete(&w, &path, Some("\"2\"")).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.body);
    let r = delete(&w, &path, Some("\"3\"")).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    assert_eq!(parameters(&get(&w, &list).await.body), ["color"]);
    let audited: Vec<String> = sqlx::query_scalar(
        "SELECT action FROM audit_log WHERE workspace_id = $1 AND record_id = $2::uuid \
         AND record_kind = 'quality_spec' ORDER BY seq",
    )
    .bind(w.ws)
    .bind(og["id"].as_str().unwrap())
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(audited, ["record.create", "record.update", "record.delete"]);
    // The parameter is free again.
    created(&w, &list, json!({"parameter": "og", "min": 1.05})).await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn invalid_and_duplicate_ranges_are_refused(pool: PgPool) {
    let w = quality_world(&pool).await;
    let recipe = insert_recipe(&w).await;
    let list = format!("/recipes/{recipe}/quality-specs");
    for (body, field) in [
        (json!({"parameter": "co2_vols", "min": 2.0}), "/parameter"),
        (json!({"parameter": "ph"}), "/min"),
        (json!({"parameter": "ph", "min": 4.6, "max": 4.2}), "/max"),
        (json!({"parameter": "og", "min": 12.0}), "/min"),
        (json!({"parameter": "ph", "max": 15.0}), "/max"),
        (
            json!({"parameter": "ph", "max": 4.6, "notes": "x".repeat(2001)}),
            "/notes",
        ),
    ] {
        let r = post(&w, &list, body).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], field, "{}", r.body);
    }
    created(&w, &list, json!({"parameter": "ph", "max": 4.6})).await;
    let r = post(&w, &list, json!({"parameter": "ph", "min": 4.0})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/parameter");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_repeated_create_with_the_same_key_adds_one_range(pool: PgPool) {
    let w = quality_world(&pool).await;
    let recipe = insert_recipe(&w).await;
    let list = format!("/recipes/{recipe}/quality-specs");
    let body = json!({"parameter": "ph", "max": 4.6});
    let r = call_as(&w, w.admin, "POST", &list, Some(body.clone()), &[]).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED, "{}", r.body);
    let key = Uuid::now_v7().to_string();
    let headers = [("idempotency-key", key.as_str())];
    let first = call_as(&w, w.admin, "POST", &list, Some(body.clone()), &headers).await;
    let second = call_as(&w, w.admin, "POST", &list, Some(body), &headers).await;
    assert_eq!(first.status, StatusCode::CREATED, "{}", first.body);
    assert_eq!(second.status, StatusCode::CREATED, "{}", second.body);
    assert_eq!(first.body["id"], second.body["id"]);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn permissions_and_workspace_isolation(pool: PgPool) {
    let w = quality_world(&pool).await;
    let recipe = insert_recipe(&w).await;
    let list = format!("/recipes/{recipe}/quality-specs");
    let spec = created(&w, &list, json!({"parameter": "ph", "max": 4.6})).await;
    let path = format!("{list}/{}", spec["id"].as_str().unwrap());

    // The person who records results cannot move the limits.
    w.auth.add(
        w.other,
        w.ws,
        &[
            "recipe.view",
            "recipe.edit",
            "batch.record",
            "quality.record",
        ],
    );
    let read = call_as(&w, w.other, "GET", &list, None, &[]).await;
    assert_eq!(read.status, StatusCode::OK, "{}", read.body);
    for (method, target, body, header) in [
        (
            "POST",
            &list,
            Some(json!({"parameter": "og", "min": 1.0})),
            ("idempotency-key", "0192f1c0-7a3b-7000-8000-00000000000a"),
        ),
        (
            "PATCH",
            &path,
            Some(json!({"max": 6.0})),
            ("if-match", "\"1\""),
        ),
        ("DELETE", &path, None, ("if-match", "\"1\"")),
    ] {
        let r = call_as(&w, w.other, method, target, body, &[header]).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{method} {}", r.body);
    }

    // Another workspace and another recipe do not see the range.
    let second = quality_world(&pool).await;
    assert_eq!(get(&second, &list).await.status, StatusCode::NOT_FOUND);
    let r = post(&second, &list, json!({"parameter": "og", "min": 1.0})).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    assert_eq!(
        delete(&second, &path, Some("\"1\"")).await.status,
        StatusCode::NOT_FOUND
    );
    let other_recipe = insert_recipe(&w).await;
    let wrong = format!(
        "/recipes/{other_recipe}/quality-specs/{}",
        spec["id"].as_str().unwrap()
    );
    assert_eq!(
        delete(&w, &wrong, Some("\"1\"")).await.status,
        StatusCode::NOT_FOUND
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_result_outside_the_range_blocks_the_release(pool: PgPool) {
    let w = quality_world(&pool).await;
    let recipe = insert_recipe(&w).await;
    let batch = insert_batch(&w, recipe).await;
    let list = format!("/recipes/{recipe}/quality-specs");
    let spec = created(
        &w,
        &list,
        json!({"parameter": "ph", "min": 4.0, "max": 4.6}),
    )
    .await;

    let result = call_as(
        &w,
        w.admin,
        "PUT",
        &format!("/batches/{batch}/quality/results/ph"),
        Some(json!({"value": 5.1, "unit": "pH", "measured_at": "2026-12-01T09:00:00Z"})),
        &[],
    )
    .await;
    assert_eq!(result.status, StatusCode::OK, "{}", result.body);
    assert_eq!(result.body["outcome"], "fail");
    let quality = get(&w, &format!("/batches/{batch}/quality")).await;
    assert_eq!(
        quality.body["limits"],
        json!([{"parameter": "ph", "min": 4.0, "max": 4.6, "unit": "pH"}])
    );
    let release = format!("/batches/{batch}/quality/release");
    let r = post(&w, &release, json!({"decision": "released"})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "quality_result_failed");

    // The failed result makes a reason necessary. The notes alone need none.
    let path = format!("{list}/{}", spec["id"].as_str().unwrap());
    let r = patch(&w, &path, json!({"max": 5.2, "reason": "  "}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/reason");
    assert_eq!(r.body["errors"][0]["code"], "required");
    assert_eq!(r.body["errors"][0]["params"]["batches"], json!(["B-1"]));
    let r = delete(&w, &path, Some("\"1\"")).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let r = patch(&w, &path, json!({"notes": "Lab method A"}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);

    let body = json!({"max": 5.2, "reason": " Style changed "});
    let r = patch(&w, &path, body, "\"2\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(
        reasons(&pool, &spec).await.last().unwrap().as_deref(),
        Some("Style changed")
    );
    let r = post(&w, &release, json!({"decision": "released"})).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);

    // A tighter range needs no reason: no result failed before. It blocks a new release.
    let r = patch(&w, &path, json!({"max": 4.6}), "\"3\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let r = post(&w, &release, json!({"decision": "released"})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    // Without the range the result blocks nothing.
    let r = delete(&w, &format!("{path}?reason=No%20limit"), Some("\"4\"")).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.body);
    assert_eq!(
        reasons(&pool, &spec).await.last().unwrap().as_deref(),
        Some("No limit")
    );
    let quality = get(&w, &format!("/batches/{batch}/quality")).await;
    assert_eq!(quality.body["results"][0]["outcome"], "unknown");
    let r = post(&w, &release, json!({"decision": "released"})).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
}

async fn reasons(pool: &PgPool, spec: &Value) -> Vec<Option<String>> {
    sqlx::query_scalar("SELECT reason FROM audit_log WHERE record_id = $1::uuid ORDER BY seq")
        .bind(spec["id"].as_str().unwrap())
        .fetch_all(pool)
        .await
        .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_closed_batch_with_a_failed_result_needs_no_reason(pool: PgPool) {
    let w = quality_world(&pool).await;
    let recipe = insert_recipe(&w).await;
    let batch = insert_batch(&w, recipe).await;
    let list = format!("/recipes/{recipe}/quality-specs");
    let spec = created(&w, &list, json!({"parameter": "ph", "max": 4.6})).await;
    let path = format!("/batches/{batch}/quality/results/ph");
    let body = json!({"value": 5.1, "unit": "pH", "measured_at": "2026-12-01T09:00:00Z"});
    let r = call_as(&w, w.admin, "PUT", &path, Some(body), &[]).await;
    assert_eq!(r.body["outcome"], "fail", "{}", r.body);
    sqlx::query("UPDATE batches SET stage = 'completed', completed_at = now() WHERE id = $1")
        .bind(batch)
        .execute(&pool)
        .await
        .unwrap();
    let path = format!("{list}/{}", spec["id"].as_str().unwrap());
    let r = patch(&w, &path, json!({"max": 5.2}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_release_waits_for_a_change_of_the_range(pool: PgPool) {
    let w = quality_world(&pool).await;
    let recipe = insert_recipe(&w).await;
    let batch = insert_batch(&w, recipe).await;
    let list = format!("/recipes/{recipe}/quality-specs");
    created(&w, &list, json!({"parameter": "ph", "max": 5.2})).await;
    let path = format!("/batches/{batch}/quality/results/ph");
    let body = json!({"value": 5.1, "unit": "pH", "measured_at": "2026-12-01T09:00:00Z"});
    let r = call_as(&w, w.admin, "PUT", &path, Some(body), &[]).await;
    assert_eq!(r.body["outcome"], "pass", "{}", r.body);

    // A change that is not committed yet: the lock of `qualityspec_update`, then the new limit.
    let mut change = pool.begin().await.unwrap();
    sqlx::query("SELECT id FROM recipes WHERE id = $1 FOR NO KEY UPDATE")
        .bind(recipe)
        .execute(&mut *change)
        .await
        .unwrap();
    sqlx::query("UPDATE quality_specs SET max_value = 4.6 WHERE recipe_id = $1")
        .bind(recipe)
        .execute(&mut *change)
        .await
        .unwrap();
    let release = format!("/batches/{batch}/quality/release");
    let decision = post(&w, &release, json!({"decision": "released"}));
    let commit = async {
        tokio::time::sleep(std::time::Duration::from_millis(400)).await;
        change.commit().await.unwrap();
    };
    let (r, ()) = tokio::join!(decision, commit);
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "quality_result_failed");
}
