//! Conflict and permission cases of the settings history/restore endpoints (W2-RS-23).
//!
//! The restore handlers (`settings::restore` and `settings_restore`) pass `headers = None` to
//! `apply_changes`/`apply_settings`, so a restore does not evaluate `If-Match`. A stale
//! `If-Match` on restore is therefore ignored (200), not answered with 412. This file asserts
//! that real behavior. The 412-with-current-record behavior exists on `PATCH` only and is
//! already covered by `tests/settings.rs`, so it is not repeated here.
//!
//! The setup mirrors `tests/settings.rs` and the helpers of `tests/support/mod.rs`.

#![allow(clippy::unwrap_used, clippy::expect_used, dead_code)]

mod support;

use std::sync::Arc;

use api::redis_client::Redis;
use axum::{
    Router,
    body::Body,
    http::{StatusCode, header},
};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::{FakeAuth, Reply, config, insert_user, insert_workspace, req, send, state_with};
use uuid::Uuid;

struct World {
    app: Router,
    auth: Arc<FakeAuth>,
    admin: Uuid,
    ws: Uuid,
}

const ALL: &[&str] = &["recipe.view", "settings.equipment", "workspace.manage"];

async fn world(pool: &PgPool) -> World {
    let admin = Uuid::now_v7();
    let ws = Uuid::now_v7();
    insert_user(pool, admin).await;
    insert_workspace(pool, ws).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(admin, ws, ALL);
    let state = state_with(
        pool,
        Redis::disabled(),
        auth.clone(),
        config("postgres://unused"),
    )
    .await;
    World {
        app: api::router(state),
        auth,
        admin,
        ws,
    }
}

async fn call(
    w: &World,
    method: &str,
    path: &str,
    user: Uuid,
    body: Option<Value>,
    extra: &[(&str, &str)],
) -> Reply {
    let mut b = req(
        method,
        &format!("/v1/workspaces/{}{path}", w.ws),
        Some(user),
    );
    for (k, v) in extra {
        b = b.header(*k, *v);
    }
    let request = match body {
        Some(v) => {
            let ct = if method == "PATCH" {
                "application/merge-patch+json"
            } else {
                "application/json"
            };
            b.header(header::CONTENT_TYPE, ct)
                .body(Body::from(v.to_string()))
                .unwrap()
        }
        None => b.body(Body::empty()).unwrap(),
    };
    send(&w.app, request).await
}

async fn post(w: &World, path: &str, body: Value) -> Reply {
    let key = Uuid::now_v7().to_string();
    call(
        w,
        "POST",
        path,
        w.admin,
        Some(body),
        &[("idempotency-key", &key)],
    )
    .await
}

async fn patch(w: &World, path: &str, body: Value) -> Reply {
    call(w, "PATCH", path, w.admin, Some(body), &[]).await
}

async fn get(w: &World, path: &str) -> Reply {
    call(w, "GET", path, w.admin, None, &[]).await
}

async fn restore(w: &World, path: &str, user: Uuid, if_match: Option<&str>) -> Reply {
    match if_match {
        Some(etag) => call(w, "POST", path, user, None, &[("if-match", etag)]).await,
        None => call(w, "POST", path, user, None, &[]).await,
    }
}

async fn make_equipment(w: &World, name: &str) -> String {
    let r = post(
        w,
        "/equipment",
        json!({"name": name, "batch_volume_l": 20.0, "efficiency_pct": 72.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["id"].as_str().unwrap().to_owned()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn w2_history_conflicts_foreign_history_id_is_not_found(pool: PgPool) {
    let w = world(&pool).await;
    let a = make_equipment(&w, "Brewhouse A").await;
    let b = make_equipment(&w, "Brewhouse B").await;
    patch(
        &w,
        &format!("/equipment/{a}"),
        json!({"efficiency_pct": 80.0}),
    )
    .await;
    let h = get(&w, &format!("/equipment/{a}/history")).await;
    let hid = h.body["items"][0]["id"].as_str().unwrap().to_owned();

    // The history row belongs to A; restore it under B.
    let r = restore(
        &w,
        &format!("/equipment/{b}/history/{hid}/restore"),
        w.admin,
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);

    // Neither record changed.
    assert_eq!(
        get(&w, &format!("/equipment/{a}/history")).await.body["items"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    assert_eq!(
        get(&w, &format!("/equipment/{b}/history")).await.body["items"]
            .as_array()
            .unwrap()
            .len(),
        0
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn w2_history_conflicts_restore_ignores_if_match(pool: PgPool) {
    let w = world(&pool).await;
    let id = make_equipment(&w, "Brewhouse").await;
    let path = format!("/equipment/{id}");
    patch(&w, &path, json!({"efficiency_pct": 80.0})).await;
    patch(&w, &path, json!({"efficiency_pct": 85.0})).await;
    let h = get(&w, &format!("{path}/history")).await;
    let oldest = h.body["items"][1]["id"].as_str().unwrap().to_owned();

    // The record is at version 3; `"1"` is stale. `settings::restore` passes `headers = None`,
    // so the stale tag is ignored and the restore succeeds.
    let r = restore(
        &w,
        &format!("{path}/history/{oldest}/restore"),
        w.admin,
        Some("\"1\""),
    )
    .await;
    assert_eq!(
        r.status,
        StatusCode::OK,
        "restore ignores If-Match: {}",
        r.body
    );
    assert!((r.body["efficiency_pct"].as_f64().unwrap() - 72.0).abs() < 1e-9);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn w2_history_conflicts_restore_of_a_deleted_record(pool: PgPool) {
    let w = world(&pool).await;
    let r = post(&w, "/mash-profiles", json!({"name": "Base mash"})).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let id = r.body["id"].as_str().unwrap().to_owned();
    let path = format!("/mash-profiles/{id}");

    let d = call(&w, "DELETE", &path, w.admin, None, &[]).await;
    assert_eq!(d.status, StatusCode::NO_CONTENT);

    // The delete wrote the only history row; its previous value is `deleted_at = null`.
    let h = get(&w, &format!("{path}/history")).await;
    assert_eq!(h.status, StatusCode::OK, "{}", h.body);
    let items = h.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 1);
    assert!(items[0]["previous_value"]["deleted_at"].is_null());
    let hid = items[0]["id"].as_str().unwrap().to_owned();

    // Restoring the delete row writes `deleted_at = null` back: the record is live again.
    let r = restore(&w, &format!("{path}/history/{hid}/restore"), w.admin, None).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["deleted_at"].is_null());
    assert_eq!(get(&w, &path).await.status, StatusCode::OK);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn w2_history_conflicts_restore_without_write_permission(pool: PgPool) {
    let w = world(&pool).await;
    let id = make_equipment(&w, "Brewhouse").await;
    let path = format!("/equipment/{id}");
    patch(&w, &path, json!({"efficiency_pct": 80.0})).await;
    let h = get(&w, &format!("{path}/history")).await;
    let hid = h.body["items"][0]["id"].as_str().unwrap().to_owned();

    // A member with only `recipe.view` cannot restore: `settings.equipment` is required.
    let viewer = Uuid::now_v7();
    insert_user(&pool, viewer).await;
    w.auth.add(viewer, w.ws, &["recipe.view"]);
    let r = restore(&w, &format!("{path}/history/{hid}/restore"), viewer, None).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
}
