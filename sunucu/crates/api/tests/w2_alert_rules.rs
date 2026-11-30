//! Endpoint tests of W2-RS-24: alert-rule CRUD validation and scoping. The invalid-field
//! pointers match what `notifier::alert::Condition::parse` and `alertrule_create` return.
//! Needs PostgreSQL (`#[sqlx::test]`); no engine, no Redis.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::{body::Body, http::StatusCode, http::header::CONTENT_TYPE};
use domain::{delete, get, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

fn low_sg_condition() -> Value {
    json!({"schema_version": 1, "measurement": "sg", "op": "lt", "value": 1.010})
}

/// `alertrule_update` reads `ApiJson`, not `MergePatch`, so the standard merge-patch helper
/// (which sets `application/merge-patch+json`) is wrong here. This helper sends JSON.
async fn patch_json(w: &domain::World, path: &str, body: Value) -> support::Reply {
    let request = support::req(
        "PATCH",
        &format!("/v1/workspaces/{}{path}", w.ws),
        Some(w.admin),
    )
    .header(CONTENT_TYPE, "application/json")
    .body(Body::from(body.to_string()))
    .unwrap();
    support::send(&w.app, request).await
}

async fn create_batch(w: &domain::World) -> String {
    let (_, version) = domain::published_recipe(w, domain::ipa()).await;
    let b = post(w, "/batches", json!({"recipe_version_id": version})).await;
    assert_eq!(b.status, StatusCode::CREATED, "{}", b.body);
    b.body["id"].as_str().unwrap().to_owned()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn rule_create_reports_the_invalid_field_pointer(pool: PgPool) {
    let w = world(&pool).await;

    // Name length must be 1..=200.
    for name in [String::new(), "x".repeat(201)] {
        let r = post(
            &w,
            "/alert-rules",
            json!({"name": name, "condition": low_sg_condition()}),
        )
        .await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], "/name");
        assert_eq!(r.body["errors"][0]["code"], "length_out_of_range");
    }

    // Condition pointers from `Condition::parse`.
    let cases = [
        (json!({}), "/condition"),
        (
            json!({"schema_version": 99, "measurement": "sg", "op": "lt", "value": 1.01}),
            "/condition/schema_version",
        ),
        (
            json!({"schema_version": 1, "measurement": "nose", "op": "lt", "value": 1.01}),
            "/condition/measurement",
        ),
        (
            json!({"schema_version": 1, "measurement": "sg", "op": "lt", "value": 1.01,
                "cooldown_min": 0}),
            "/condition/cooldown_min",
        ),
        (
            json!({"schema_version": 1, "measurement": "sg", "op": "lt", "value": 1.01,
                "cooldown_min": 10081}),
            "/condition/cooldown_min",
        ),
    ];
    for (condition, field) in cases {
        let r = post(
            &w,
            "/alert-rules",
            json!({"name": "rule", "condition": condition}),
        )
        .await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], field);
        assert_eq!(r.body["errors"][0]["code"], "invalid_value");
    }

    // Priority must be 1..=3.
    let r = post(
        &w,
        "/alert-rules",
        json!({"name": "rule", "condition": low_sg_condition(), "priority": 4}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/priority");
    assert_eq!(r.body["errors"][0]["code"], "out_of_range");

    // `scope_kind` and `scope_id` must come together.
    let r = post(
        &w,
        "/alert-rules",
        json!({"name": "rule", "condition": low_sg_condition(), "scope_kind": "batch"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/scope_kind");
    assert_eq!(r.body["errors"][0]["code"], "invalid_value");

    // Unknown `scope_kind`.
    let r = post(
        &w,
        "/alert-rules",
        json!({"name": "rule", "condition": low_sg_condition(),
            "scope_kind": "recipe", "scope_id": Uuid::now_v7()}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/scope_kind");
    assert_eq!(r.body["errors"][0]["code"], "invalid_value");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn rule_update_toggles_and_deletes_and_muted_until_is_checked(pool: PgPool) {
    let w = world(&pool).await;
    let batch = create_batch(&w).await;

    let r = post(
        &w,
        "/alert-rules",
        json!({"name": "too warm batch", "condition": low_sg_condition(), "priority": 1,
            "scope_kind": "batch", "scope_id": batch}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["scope_kind"], "batch");
    assert_eq!(r.body["scope_id"], json!(batch));
    assert_eq!(r.body["enabled"], true);
    let id = r.body["id"].as_str().unwrap().to_owned();
    assert!(
        r.header("location").ends_with(&id),
        "location header must point at the rule: {}",
        r.header("location")
    );

    // PATCH (last write wins; the handler does not read If-Match).
    let patch_ok = patch_json(
        &w,
        &format!("/alert-rules/{id}"),
        json!({"name": "renamed", "priority": 2}),
    )
    .await;
    assert_eq!(patch_ok.status, StatusCode::OK, "{}", patch_ok.body);
    assert_eq!(patch_ok.body["name"], "renamed");
    assert_eq!(patch_ok.body["priority"], 2);

    // muted_until must be in the future.
    let r = patch_json(
        &w,
        &format!("/alert-rules/{id}"),
        json!({"muted_until": "2000-01-01T00:00:00Z"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/muted_until");
    assert_eq!(r.body["errors"][0]["code"], "must_be_in_the_future");

    // Disable via PATCH.
    let r = patch_json(&w, &format!("/alert-rules/{id}"), json!({"enabled": false})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["enabled"], false);

    // PATCH an unknown rule.
    let r = patch_json(
        &w,
        &format!("/alert-rules/{}", Uuid::now_v7()),
        json!({"name": "x"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);

    // Delete, then delete again.
    let d = delete(&w, &format!("/alert-rules/{id}")).await;
    assert_eq!(d.status, StatusCode::NO_CONTENT, "{}", d.body);
    let d2 = delete(&w, &format!("/alert-rules/{id}")).await;
    assert_eq!(d2.status, StatusCode::NOT_FOUND);

    let list = get(&w, "/alert-rules").await;
    assert_eq!(list.status, StatusCode::OK, "{}", list.body);
    let still = list
        .body
        .as_array()
        .map(|a| a.iter().any(|r| r["id"] == json!(id)))
        .unwrap_or(false);
    assert!(
        !still,
        "a deleted rule must not be in the list: {}",
        list.body
    );
}
