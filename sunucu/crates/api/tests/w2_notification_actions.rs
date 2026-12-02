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

use axum::{
    body::Body,
    http::{StatusCode, header},
};
use domain::{ALL, World, get, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::{Reply, app_pool, insert_workspace, req, send};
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

/// A request to `ws` as the admin. `world` only sends requests to its own workspace.
async fn call_in(w: &World, ws: Uuid, method: &str, path: &str, body: Option<Value>) -> Reply {
    let b = req(method, &format!("/v1/workspaces/{ws}{path}"), Some(w.admin));
    let request = match body {
        Some(v) => b
            .header(header::CONTENT_TYPE, "application/json")
            .header("idempotency-key", Uuid::now_v7().to_string())
            .body(Body::from(v.to_string()))
            .unwrap(),
        None => b.body(Body::empty()).unwrap(),
    };
    send(&w.app, request).await
}

async fn row_snapshot(pool: &PgPool, id: Uuid) -> Value {
    sqlx::query_scalar("SELECT to_jsonb(n) FROM notifications n WHERE id = $1")
        .bind(id)
        .fetch_one(pool)
        .await
        .unwrap()
}

async fn event_count(pool: &PgPool, id: Uuid) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM notification_events WHERE notification_id = $1")
        .bind(id)
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn one_member_in_two_workspaces_sees_and_acts_only_in_each_workspace(pool: PgPool) {
    let w = world(&pool).await;
    let ws_b = Uuid::now_v7();
    insert_workspace(&pool, ws_b).await;
    w.auth.add(w.admin, ws_b, ALL);
    let member_a = seed_member(&pool, w.ws, w.admin).await;
    let member_b = seed_member(&pool, ws_b, w.admin).await;
    let in_a = seed_notification(&pool, w.ws, member_a, "open").await;
    let in_b = seed_notification(&pool, ws_b, member_b, "open").await;

    // Each inbox lists only its own workspace's notification.
    let list_a = call_in(&w, w.ws, "GET", "/notifications", None).await;
    assert_eq!(list_a.status, StatusCode::OK, "{}", list_a.body);
    assert_eq!(
        list_a.body["items"].as_array().unwrap().len(),
        1,
        "{}",
        list_a.body
    );
    assert_eq!(
        list_a.body["items"][0]["id"],
        json!(in_a),
        "{}",
        list_a.body
    );

    let list_b = call_in(&w, ws_b, "GET", "/notifications", None).await;
    assert_eq!(list_b.status, StatusCode::OK, "{}", list_b.body);
    assert_eq!(
        list_b.body["items"].as_array().unwrap().len(),
        1,
        "{}",
        list_b.body
    );
    assert_eq!(
        list_b.body["items"][0]["id"],
        json!(in_b),
        "{}",
        list_b.body
    );

    // Acting on the other workspace's notification id is 404 and leaves the row unchanged.
    let before_a = row_snapshot(&pool, in_a).await;
    let before_b = row_snapshot(&pool, in_b).await;
    for (ws, foreign) in [(ws_b, in_a), (w.ws, in_b)] {
        let r = call_in(
            &w,
            ws,
            "POST",
            &format!("/notifications/{foreign}/actions"),
            Some(json!({"action": "ignore"})),
        )
        .await;
        assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    }
    assert_eq!(row_snapshot(&pool, in_a).await, before_a);
    assert_eq!(row_snapshot(&pool, in_b).await, before_b);
    assert_eq!(event_count(&pool, in_a).await, 0);
    assert_eq!(event_count(&pool, in_b).await, 0);

    // The own action still works and changes only its own row.
    let r = call_in(
        &w,
        ws_b,
        "POST",
        &format!("/notifications/{in_b}/actions"),
        Some(json!({"action": "approve"})),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "acknowledged");
    assert_eq!(row_snapshot(&pool, in_a).await, before_a);
}

/// Runs the same member's queries as the request role and workspace context, under RLS.
/// The superuser seed pool bypasses RLS, so only this check proves the database layer.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn request_role_under_rls_cannot_see_or_change_the_other_workspace(pool: PgPool) {
    let w = world(&pool).await;
    let ws_b = Uuid::now_v7();
    insert_workspace(&pool, ws_b).await;
    let member_a = seed_member(&pool, w.ws, w.admin).await;
    let member_b = seed_member(&pool, ws_b, w.admin).await;
    let in_a = seed_notification(&pool, w.ws, member_a, "open").await;
    let in_b = seed_notification(&pool, ws_b, member_b, "open").await;

    let app = app_pool(&pool).await;
    let mut tx = app.begin().await.unwrap();
    let (role, superuser, bypass): (String, bool, bool) = sqlx::query_as(
        "SELECT current_user::text, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user",
    )
    .fetch_one(&mut *tx)
    .await
    .unwrap();
    assert_eq!(
        (role.as_str(), superuser, bypass),
        ("app_api", false, false)
    );

    for (ws, own, foreign) in [(w.ws, in_a, in_b), (ws_b, in_b, in_a)] {
        sqlx::query(
            "SELECT set_config('app.workspace_id', $1, true), set_config('app.user_id', $2, true)",
        )
        .bind(ws.to_string())
        .bind(w.admin.to_string())
        .execute(&mut *tx)
        .await
        .unwrap();

        let visible: i64 = sqlx::query_scalar("SELECT count(*) FROM notifications WHERE id = $1")
            .bind(own)
            .fetch_one(&mut *tx)
            .await
            .unwrap();
        assert_eq!(visible, 1, "own-workspace row must be visible in {ws}");

        let seen: i64 = sqlx::query_scalar("SELECT count(*) FROM notifications WHERE id = $1")
            .bind(foreign)
            .fetch_one(&mut *tx)
            .await
            .unwrap();
        assert_eq!(seen, 0, "foreign row must be hidden from {ws}");

        let changed = sqlx::query("UPDATE notifications SET status = 'dismissed' WHERE id = $1")
            .bind(foreign)
            .execute(&mut *tx)
            .await
            .unwrap()
            .rows_affected();
        assert_eq!(changed, 0, "RLS must block the update of a foreign row");
    }
    tx.rollback().await.unwrap();

    assert_eq!(row_snapshot(&pool, in_a).await["status"], "open");
    assert_eq!(row_snapshot(&pool, in_b).await["status"], "open");
}
