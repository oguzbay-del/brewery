#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{call_as, world};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::support::{insert_user, insert_workspace, req, send};

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn calendar_requires_recipe_view_and_isolates_workspace(pool: PgPool) {
    let w = world(&pool).await;
    let nobody = Uuid::now_v7();
    insert_user(&pool, nobody).await;
    w.auth.add(nobody, w.ws, &[]);

    let denied = call_as(
        &w,
        nobody,
        "GET",
        "/calendar?from=2027-01-01&to=2027-01-31",
        None,
        &[],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);

    let unknown_version = call_as(
        &w,
        nobody,
        "POST",
        "/calendar/backward-plan",
        Some(json!({"recipe_version_id": Uuid::now_v7(), "ready_date": "2027-02-07"})),
        &[("idempotency-key", &Uuid::now_v7().to_string())],
    )
    .await;
    assert_eq!(unknown_version.status, StatusCode::FORBIDDEN);

    let other_ws = Uuid::now_v7();
    insert_workspace(&pool, other_ws).await;
    w.auth.add(w.admin, other_ws, &["recipe.view"]);
    let other_ws_path = format!("/v1/workspaces/{other_ws}/calendar?from=2027-01-01&to=2027-01-31");
    let request = req("GET", &other_ws_path, Some(w.admin))
        .body(axum::body::Body::empty())
        .unwrap();
    let outsider = send(&w.app, request).await;
    assert_eq!(outsider.status, StatusCode::OK);
}
