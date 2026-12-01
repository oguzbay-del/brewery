//! Endpoint tests of W2-RS-24: the notification inbox and actions (approve, postpone, ignore).
//! A notification lives in `notifications` and is only visible and actable by its
//! `recipient_member_id`. Needs PostgreSQL (`#[sqlx::test]`); no engine, no Redis.
//!
//! `notifications` and `workspace_members` rows are seeded directly: the notifier worker creates
//! them in production and is not part of this test binary. The INSERTs use the minimum not-null
//! columns; if the migration adds more, add them here too (to be verified against the migration).

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{get, post, world};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

async fn seed_member(pool: &PgPool, ws: Uuid, user: Uuid) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO workspace_members (id, workspace_id, user_id, status) \
         VALUES ($1, $2, $3, 'active')",
    )
    .bind(id)
    .bind(ws)
    .bind(user)
    .execute(pool)
    .await
    .unwrap();
    id
}

async fn seed_notification(pool: &PgPool, ws: Uuid, member: Uuid, status: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO notifications (id, workspace_id, recipient_member_id, priority, kind, \
             text_key, params, status) \
         VALUES ($1, $2, $3, 2, 'reminder', 'notification.test', \
             '{\"schema_version\": 1}'::jsonb, $4)",
    )
    .bind(id)
    .bind(ws)
    .bind(member)
    .bind(status)
    .execute(pool)
    .await
    .unwrap();
    id
}

fn url_safe(cursor: &str) -> String {
    cursor
        .replace('+', "%2B")
        .replace('/', "%2F")
        .replace('=', "%3D")
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn list_shows_only_the_callers_messages_and_paginates(pool: PgPool) {
    let w = world(&pool).await;
    let mine = seed_member(&pool, w.ws, w.admin).await;
    let theirs = seed_member(&pool, w.ws, w.other).await;
    let _n1 = seed_notification(&pool, w.ws, mine, "open").await;
    let _n2 = seed_notification(&pool, w.ws, mine, "open").await;
    let _n3 = seed_notification(&pool, w.ws, mine, "acknowledged").await;
    let foreign = seed_notification(&pool, w.ws, theirs, "open").await;

    let all = get(&w, "/notifications").await;
    assert_eq!(all.status, StatusCode::OK, "{}", all.body);
    let items = all.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 3);
    assert!(
        items.iter().all(|n| n["id"] != json!(foreign)),
        "another member's notification must not be in the list: {}",
        all.body
    );

    let open = get(&w, "/notifications?status=open").await;
    assert_eq!(open.status, StatusCode::OK, "{}", open.body);
    assert_eq!(open.body["items"].as_array().unwrap().len(), 2);

    let bad = get(&w, "/notifications?status=nope").await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", bad.body);
    assert_eq!(bad.body["errors"][0]["field"], "status");
    assert_eq!(bad.body["errors"][0]["code"], "invalid_value");

    // Cursor paging (newest first because the default sort is `-id`).
    let page1 = get(&w, "/notifications?limit=1").await;
    assert_eq!(page1.status, StatusCode::OK, "{}", page1.body);
    assert_eq!(page1.body["items"].as_array().unwrap().len(), 1);
    let cursor = page1.body["next_cursor"]
        .as_str()
        .expect("a second page must exist")
        .to_owned();
    let page2 = get(
        &w,
        &format!("/notifications?limit=1&cursor={}", url_safe(&cursor)),
    )
    .await;
    assert_eq!(page2.status, StatusCode::OK, "{}", page2.body);
    assert_eq!(page2.body["items"].as_array().unwrap().len(), 1);
    assert_ne!(page1.body["items"][0]["id"], page2.body["items"][0]["id"]);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn inbox_is_bound_to_the_requested_workspace_member(pool: PgPool) {
    let w = world(&pool).await;
    let other_ws = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO workspaces
             (id, name, mode, region, country, time_zone, support_pseudonym)
         VALUES ($1, 'Other', 'home', 'us', 'US', 'UTC', $2)",
    )
    .bind(other_ws)
    .bind(format!("other-{other_ws}"))
    .execute(&pool)
    .await
    .unwrap();

    // Insert the other membership first. The current member lookup has no workspace predicate.
    let _other_member = seed_member(&pool, other_ws, w.admin).await;
    let requested_member = seed_member(&pool, w.ws, w.admin).await;
    let requested = seed_notification(&pool, w.ws, requested_member, "open").await;
    let r = get(&w, "/notifications").await;

    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1, "{}", r.body);
    assert_eq!(r.body["items"][0]["id"], json!(requested), "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn actions_move_status_and_reject_invalid_input(pool: PgPool) {
    let w = world(&pool).await;
    let mine = seed_member(&pool, w.ws, w.admin).await;

    // Approve: open -> acknowledged, and one event row.
    let n = seed_notification(&pool, w.ws, mine, "open").await;
    let r = post(
        &w,
        &format!("/notifications/{n}/actions"),
        json!({"action": "approve"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "acknowledged");
    let events: i64 =
        sqlx::query_scalar("SELECT count(*) FROM notification_events WHERE notification_id = $1")
            .bind(n)
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(events, 1);

    // Repeating the action on a non-open row is a conflict, not idempotent.
    let r = post(
        &w,
        &format!("/notifications/{n}/actions"),
        json!({"action": "approve"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);

    // Ignore: open -> dismissed.
    let n = seed_notification(&pool, w.ws, mine, "open").await;
    let r = post(
        &w,
        &format!("/notifications/{n}/actions"),
        json!({"action": "ignore"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "dismissed");

    // Postpone with the default (one hour).
    let n = seed_notification(&pool, w.ws, mine, "open").await;
    let r = post(
        &w,
        &format!("/notifications/{n}/actions"),
        json!({"action": "postpone"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "snoozed");
    assert!(r.body["snoozed_until"].is_string());

    // Postpone in the past.
    let r = post(
        &w,
        &format!("/notifications/{n}/actions"),
        json!({"action": "postpone", "until": "2000-01-01T00:00:00Z"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/until");
    assert_eq!(r.body["errors"][0]["code"], "out_of_range");

    // Postpone beyond seven days.
    let r = post(
        &w,
        &format!("/notifications/{n}/actions"),
        json!({"action": "postpone", "until": "2999-01-01T00:00:00Z"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/until");

    // Unknown action.
    let r = post(
        &w,
        &format!("/notifications/{n}/actions"),
        json!({"action": "escalate"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/action");
    assert_eq!(r.body["errors"][0]["code"], "invalid_value");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn another_members_message_is_not_actionable(pool: PgPool) {
    let w = world(&pool).await;
    let _mine = seed_member(&pool, w.ws, w.admin).await;
    let theirs = seed_member(&pool, w.ws, w.other).await;
    let n = seed_notification(&pool, w.ws, theirs, "open").await;

    // The caller is not the recipient: `notification_action` scopes by `recipient_member_id`,
    // so an id that belongs to another member looks missing.
    let r = post(
        &w,
        &format!("/notifications/{n}/actions"),
        json!({"action": "approve"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);

    // The message is still open.
    let status: String = sqlx::query_scalar("SELECT status FROM notifications WHERE id = $1")
        .bind(n)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(status, "open");

    // An unknown id is also 404.
    let r = post(
        &w,
        &format!("/notifications/{}/actions", Uuid::now_v7()),
        json!({"action": "approve"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}
