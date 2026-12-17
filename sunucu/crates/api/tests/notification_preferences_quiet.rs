//! Notification preferences: quiet hours pair rule, clearing the quiet hours and per-user
//! isolation. Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod support;

use std::sync::Arc;

use api::redis_client::Redis;
use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::{FakeAuth, config, insert_user, insert_workspace, req, send, state_with};
use uuid::Uuid;

fn call(method: &str, path: &str, user: Uuid, body: Option<&Value>) -> Request<Body> {
    let b = req(method, path, Some(user)).header("content-type", "application/json");
    b.body(body.map_or_else(Body::empty, |v| Body::from(v.to_string())))
        .unwrap()
}

struct World {
    app: axum::Router,
    ws: Uuid,
    user: Uuid,
    other: Uuid,
}

async fn world(pool: PgPool) -> World {
    let (ws, user, other) = (Uuid::now_v7(), Uuid::now_v7(), Uuid::now_v7());
    insert_workspace(&pool, ws).await;
    insert_user(&pool, user).await;
    insert_user(&pool, other).await;
    for (u, m) in [(user, Uuid::now_v7()), (other, Uuid::now_v7())] {
        sqlx::query(
            "INSERT INTO workspace_members (id, workspace_id, user_id) VALUES ($1, $2, $3)",
        )
        .bind(m)
        .bind(ws)
        .bind(u)
        .execute(&pool)
        .await
        .unwrap();
    }
    let auth = Arc::new(FakeAuth::default());
    auth.add(user, ws, &["batch.record", "recipe.view"]);
    auth.add(other, ws, &["recipe.view"]);
    let state = state_with(&pool, Redis::disabled(), auth, config("postgres://unused")).await;
    World {
        app: api::build(state, axum::Router::new()),
        ws,
        user,
        other,
    }
}

fn prefs_path(ws: Uuid) -> String {
    format!("/v1/workspaces/{ws}/me/notification-preferences")
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn quiet_hours_need_both_values_in_hh_mm_form(pool: PgPool) {
    let w = world(pool).await;
    let path = prefs_path(w.ws);

    let r = send(
        &w.app,
        call("PUT", &path, w.user, Some(&json!({"quiet_end": "07:00"}))),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "required_together");

    let r = send(
        &w.app,
        call(
            "PUT",
            &path,
            w.user,
            Some(&json!({"quiet_start": "22:00", "quiet_end": "7pm"})),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "invalid_value");

    let r = send(
        &w.app,
        call(
            "PUT",
            &path,
            w.user,
            Some(&json!({"quiet_start": "24:00", "quiet_end": "07:00"})),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "invalid_value");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn clear_quiet_hours_removes_both_values(pool: PgPool) {
    let w = world(pool).await;
    let path = prefs_path(w.ws);

    let r = send(
        &w.app,
        call(
            "PUT",
            &path,
            w.user,
            Some(&json!({"quiet_start": "22:00", "quiet_end": "07:00"})),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["quiet_start"], "22:00");
    assert_eq!(r.body["quiet_end"], "07:00");

    let r = send(
        &w.app,
        call(
            "PUT",
            &path,
            w.user,
            Some(&json!({"clear_quiet_hours": true})),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["quiet_start"].is_null());
    assert!(r.body["quiet_end"].is_null());

    let r = send(&w.app, call("GET", &path, w.user, None)).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["quiet_start"].is_null());
    assert!(r.body["quiet_end"].is_null());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn preferences_are_kept_for_each_user(pool: PgPool) {
    let w = world(pool).await;
    let path = prefs_path(w.ws);

    let r = send(
        &w.app,
        call(
            "PUT",
            &path,
            w.user,
            Some(&json!({"daily_summary": true, "push_enabled": false})),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["daily_summary"], true);
    assert_eq!(r.body["push_enabled"], false);

    let r = send(&w.app, call("GET", &path, w.other, None)).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["daily_summary"], false);
    assert_eq!(r.body["push_enabled"], true);
}
