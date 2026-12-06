//! Audit log read (`audit_list`, E42): permission, workspace isolation, filters and paging.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, world};
use sqlx::PgPool;
use support::{insert_user, insert_workspace};
use uuid::Uuid;

async fn audit_row(pool: &PgPool, ws: Uuid, seq: i64, actor: Option<Uuid>, action: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO audit_log (id, workspace_id, seq, actor_kind, actor_id, action, record_kind,
                                record_id, new_value, reason, prev_hash, hash)
         VALUES ($1, $2, $3, $4, $5, $6, 'recipe', $7, '{\"secret\": \"x\"}', 'private reason',
                 $8, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(seq)
    .bind(if actor.is_some() { "user" } else { "system" })
    .bind(actor)
    .bind(action)
    .bind(Uuid::now_v7())
    .bind(vec![0u8; 32])
    .bind(vec![1u8; 32])
    .execute(pool)
    .await
    .unwrap();
    id
}

async fn seeded(pool: &PgPool) -> World {
    let w = world(pool).await;
    let mut permissions = domain::ALL.to_vec();
    permissions.push("workspace.manage");
    w.auth.add(w.admin, w.ws, &permissions);
    for seq in 1..=5 {
        let action = if seq % 2 == 0 {
            "recipe.approve"
        } else {
            "recipe.update"
        };
        audit_row(pool, w.ws, seq, Some(w.admin), action).await;
    }
    audit_row(pool, w.ws, 6, None, "workspace.update").await;
    w
}

fn count(body: &serde_json::Value) -> usize {
    body["items"].as_array().unwrap().len()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn permitted_user_reads_rows_newest_first_without_secrets(pool: PgPool) {
    let w = seeded(&pool).await;
    let r = get(&w, "/audit-entries").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let items = r.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 6);
    assert_eq!(items[0]["action"], "workspace.update");
    assert_eq!(items[0]["actor"]["display_name"], "system");
    assert_eq!(items[5]["action"], "recipe.update");
    assert_eq!(items[5]["actor"]["id"], w.admin.to_string());
    assert_eq!(items[5]["actor"]["display_name"], "T");
    assert_eq!(items[5]["resource_type"], "recipe");
    assert!(r.body["next_cursor"].is_null());
    let text = r.body.to_string();
    assert!(!text.contains("secret") && !text.contains("private reason"));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn user_without_permission_is_denied(pool: PgPool) {
    let w = seeded(&pool).await;
    // `other` holds the same permissions as the admin, except `workspace.manage`.
    let r = call_as(&w, w.other, "GET", "/audit-entries", None, &[]).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let viewer = Uuid::now_v7();
    insert_user(&pool, viewer).await;
    w.auth.add(viewer, w.ws, &["recipe.view"]);
    let r = call_as(&w, viewer, "GET", "/audit-entries", None, &[]).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn other_workspace_rows_are_not_visible(pool: PgPool) {
    let w = seeded(&pool).await;
    let other_ws = Uuid::now_v7();
    insert_workspace(&pool, other_ws).await;
    audit_row(&pool, other_ws, 1, Some(w.admin), "foreign.action").await;
    let r = get(&w, "/audit-entries?limit=200").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(count(&r.body), 6);
    assert!(
        r.body["items"]
            .as_array()
            .unwrap()
            .iter()
            .all(|i| i["action"] != "foreign.action")
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn filters_narrow_the_list(pool: PgPool) {
    let w = seeded(&pool).await;
    let r = get(&w, "/audit-entries?action=recipe.approve").await;
    assert_eq!(count(&r.body), 2);
    let r = get(&w, &format!("/audit-entries?actor_id={}", w.admin)).await;
    assert_eq!(count(&r.body), 5);
    let r = get(&w, "/audit-entries?resource_type=recipe").await;
    assert_eq!(count(&r.body), 6);
    let r = get(&w, "/audit-entries?from=2999-01-01T00:00:00Z").await;
    assert_eq!(count(&r.body), 0);
    let r = get(&w, "/audit-entries?to=2000-01-01T00:00:00Z").await;
    assert_eq!(count(&r.body), 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn cursor_paging_walks_all_rows_once(pool: PgPool) {
    let w = seeded(&pool).await;
    let mut seen = Vec::new();
    let mut path = "/audit-entries?limit=4".to_owned();
    for _ in 0..3 {
        let r = get(&w, &path).await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.body);
        for item in r.body["items"].as_array().unwrap() {
            seen.push(item["id"].as_str().unwrap().to_owned());
        }
        match r.body["next_cursor"].as_str() {
            Some(c) => path = format!("/audit-entries?limit=4&cursor={c}"),
            None => break,
        }
    }
    assert_eq!(seen.len(), 6);
    seen.sort();
    seen.dedup();
    assert_eq!(seen.len(), 6);
    assert_eq!(
        get(&w, "/audit-entries?limit=0").await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
    assert_eq!(
        get(&w, "/audit-entries?cursor=%25%25").await.status,
        StatusCode::BAD_REQUEST
    );
}
