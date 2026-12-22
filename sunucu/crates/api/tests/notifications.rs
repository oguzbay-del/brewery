//! Notification endpoints (T2.24): inbox, actions, preferences, alert rules. Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod support;

use std::sync::Arc;

use api::redis_client::Redis;
use axum::{body::Body, http::StatusCode};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::{FakeAuth, config, insert_user, insert_workspace, req, send, state_with};
use uuid::Uuid;

fn call(method: &str, path: &str, user: Uuid, body: Option<&Value>) -> axum::http::Request<Body> {
    let b = req(method, path, Some(user)).header("content-type", "application/json");
    b.body(body.map_or_else(Body::empty, |v| Body::from(v.to_string())))
        .unwrap()
}

struct World {
    app: axum::Router,
    ws: Uuid,
    user: Uuid,
    other: Uuid,
    pool: PgPool,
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
        pool,
    }
}

async fn notify(w: &World, user: Uuid, priority: i16) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO notifications (id, workspace_id, recipient_member_id, priority, kind, text_key)
         SELECT $1, $2, id, $4, 'reminder', 'notification.reminder'
         FROM workspace_members WHERE workspace_id = $2 AND user_id = $3",
    )
    .bind(id)
    .bind(w.ws)
    .bind(user)
    .bind(priority)
    .execute(&w.pool)
    .await
    .unwrap();
    id
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn inbox_shows_own_notifications_and_actions_change_them(pool: PgPool) {
    let w = world(pool).await;
    let mine = notify(&w, w.user, 2).await;
    let theirs = notify(&w, w.other, 2).await;
    let base = format!("/v1/workspaces/{}/notifications", w.ws);

    let r = send(&w.app, call("GET", &base, w.user, None)).await;
    assert_eq!(r.status, StatusCode::OK);
    let items = r.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0]["id"], mine.to_string());

    // Another member's notification does not exist for the caller.
    let r = send(
        &w.app,
        call(
            "POST",
            &format!("{base}/{theirs}/actions"),
            w.user,
            Some(&json!({"action": "approve"})),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    let act = |body: Value| {
        call(
            "POST",
            &format!("{base}/{mine}/actions"),
            w.user,
            Some(&body),
        )
    };
    let r = send(&w.app, act(json!({"action": "postpone"}))).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["status"], "snoozed");
    assert!(r.body["snoozed_until"].is_string());
    let r = send(
        &w.app,
        act(json!({"action": "postpone", "until": "2020-01-01T00:00:00Z"})),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    let r = send(&w.app, act(json!({"action": "approve"}))).await;
    assert_eq!(r.body["status"], "acknowledged");
    // A closed notification takes no more actions.
    let r = send(&w.app, act(json!({"action": "ignore"}))).await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    let r = send(&w.app, act(json!({"action": "dance"}))).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);

    let events: i64 =
        sqlx::query_scalar("SELECT count(*) FROM notification_events WHERE notification_id = $1")
            .bind(mine)
            .fetch_one(&w.pool)
            .await
            .unwrap();
    assert_eq!(events, 2);

    let r = send(
        &w.app,
        call("GET", &format!("{base}?status=open"), w.user, None),
    )
    .await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn preferences_default_then_save(pool: PgPool) {
    let w = world(pool).await;
    let path = format!("/v1/workspaces/{}/me/notification-preferences", w.ws);
    let r = send(&w.app, call("GET", &path, w.user, None)).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["timezone"], "America/New_York");
    assert_eq!(r.body["daily_summary"], false);

    let r = send(
        &w.app,
        call(
            "PUT",
            &path,
            w.user,
            Some(&json!({"quiet_start": "22:00", "quiet_end": "07:00", "daily_summary": true})),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["quiet_start"], "22:00");
    let r = send(&w.app, call("GET", &path, w.user, None)).await;
    assert_eq!(r.body["daily_summary"], true);
    assert_eq!(r.body["quiet_end"], "07:00");

    for bad in [
        json!({"timezone": "Mars/Base"}),
        json!({"quiet_start": "22:00"}),
        json!({"summary_time": "25:00"}),
    ] {
        let r = send(&w.app, call("PUT", &path, w.user, Some(&bad))).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{bad}");
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn alert_rules_are_validated_and_need_the_permission(pool: PgPool) {
    let w = world(pool).await;
    let path = format!("/v1/workspaces/{}/alert-rules", w.ws);
    let good = json!({"name": "Too warm", "priority": 1,
        "condition": {"schema_version": 1, "measurement": "temp_c", "op": "gt", "value": 22.0}});
    let post = |user: Uuid, body: &Value| {
        let mut r = call("POST", &path, user, Some(body));
        r.headers_mut().insert(
            "idempotency-key",
            Uuid::now_v7().to_string().parse().unwrap(),
        );
        r
    };
    let r = send(&w.app, post(w.other, &good)).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = send(
        &w.app,
        post(
            w.user,
            &json!({"name": "x", "condition": {"schema_version": 1, "measurement": "nope",
                "op": "gt", "value": 1}}),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    let mut with_escalation = good.clone();
    with_escalation["escalation"] = json!([]);
    let r = send(&w.app, post(w.user, &with_escalation)).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    let r = send(&w.app, post(w.user, &good)).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let id = r.body["id"].as_str().unwrap().to_owned();

    let r = send(
        &w.app,
        call(
            "PATCH",
            &format!("{path}/{id}"),
            w.user,
            Some(&json!({"escalation": []})),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    let r = send(&w.app, call("GET", &path, w.other, None)).await;
    assert_eq!(r.body.as_array().unwrap().len(), 1);
    let r = send(
        &w.app,
        call(
            "PATCH",
            &format!("{path}/{id}"),
            w.user,
            Some(&json!({"enabled": false})),
        ),
    )
    .await;
    assert_eq!(r.body["enabled"], false);
    let r = send(
        &w.app,
        call("DELETE", &format!("{path}/{id}"), w.user, None),
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    let r = send(&w.app, call("GET", &path, w.user, None)).await;
    assert_eq!(r.body.as_array().unwrap().len(), 0);
}

async fn member_ids(w: &World) -> (Uuid, Uuid) {
    let ids: Vec<(Uuid, Uuid)> =
        sqlx::query_as("SELECT user_id, id FROM workspace_members WHERE workspace_id = $1")
            .bind(w.ws)
            .fetch_all(&w.pool)
            .await
            .unwrap();
    let find = |u: Uuid| ids.iter().find(|(user, _)| *user == u).unwrap().1;
    (find(w.user), find(w.other))
}

fn put_shifts(path: &str, user: Uuid, body: &Value) -> axum::http::Request<Body> {
    let mut r = call("PUT", path, user, Some(body));
    r.headers_mut().insert(
        "idempotency-key",
        Uuid::now_v7().to_string().parse().unwrap(),
    );
    r
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn notification_shifts_are_stored_replaced_and_validated(pool: PgPool) {
    let w = world(pool).await;
    let path = format!("/v1/workspaces/{}/notification-shifts", w.ws);
    let (me, other) = member_ids(&w).await;

    // Empty schedule at the start; every member may read it.
    let r = send(&w.app, call("GET", &path, w.other, None)).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body, json!([]));

    let morning = json!({"name": "Weekday morning", "days": [1, 2, 3, 4, 5], "start": "06:00",
        "end": "14:00", "timezone": "America/New_York", "member_ids": [me]});
    let night = json!({"name": "Night", "days": [0, 6], "start": "22:00", "end": "06:00",
        "timezone": "Europe/London", "member_ids": [other, me]});

    // Writing needs `workspace.manage`.
    let r = send(
        &w.app,
        put_shifts(&path, w.user, &json!({"shifts": [morning]})),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let state_auth = Arc::new(FakeAuth::default());
    state_auth.add(w.user, w.ws, &["workspace.manage", "recipe.view"]);
    state_auth.add(w.other, w.ws, &["recipe.view"]);
    let app = api::build(
        state_with(
            &w.pool,
            Redis::disabled(),
            state_auth,
            config("postgres://unused"),
        )
        .await,
        axum::Router::new(),
    );

    // Validation: day out of range, bad time, same start and end, unknown zone, unknown member,
    // unknown stored id, duplicate member.
    for (patch, pointer) in [
        (json!({"days": [7]}), "/shifts/0/days/0"),
        (json!({"days": [1, 1]}), "/shifts/0/days/1"),
        (json!({"start": "6am"}), "/shifts/0/start"),
        (json!({"end": "06:00"}), "/shifts/0/end"),
        (json!({"timezone": "Mars/Base"}), "/shifts/0/timezone"),
        (
            json!({"member_ids": [Uuid::now_v7()]}),
            "/shifts/0/member_ids/0",
        ),
        (json!({"member_ids": []}), "/shifts/0/member_ids"),
        (json!({"member_ids": [me, me]}), "/shifts/0/member_ids/1"),
        (json!({"id": Uuid::now_v7()}), "/shifts/0/id"),
        (json!({"name": " "}), "/shifts/0/name"),
    ] {
        let mut bad = morning.clone();
        for (k, v) in patch.as_object().unwrap() {
            bad[k] = v.clone();
        }
        let r = send(&app, put_shifts(&path, w.user, &json!({"shifts": [bad]}))).await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{patch}: {}",
            r.body
        );
        assert!(r.body.to_string().contains(pointer), "{patch}: {}", r.body);
    }

    // Store two shifts.
    let r = send(
        &app,
        put_shifts(&path, w.user, &json!({"shifts": [morning, night]})),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let saved = r.body.as_array().unwrap().clone();
    assert_eq!(saved.len(), 2);
    assert_eq!(saved[0]["name"], "Weekday morning");
    assert_eq!(saved[0]["start"], "06:00");
    assert_eq!(saved[1]["end"], "06:00");
    assert_eq!(saved[1]["member_ids"].as_array().unwrap().len(), 2);
    let morning_id = saved[0]["id"].clone();

    let r = send(&app, call("GET", &path, w.other, None)).await;
    assert_eq!(r.body, json!(saved));

    // Replace: keep the morning shift (renamed, other member), drop the night shift.
    let kept = json!({"id": morning_id, "name": "Early", "days": [1], "start": "05:00",
        "end": "13:00", "timezone": "America/New_York", "member_ids": [other]});
    let r = send(&app, put_shifts(&path, w.user, &json!({"shifts": [kept]}))).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(
        r.body,
        json!([{"id": morning_id, "name": "Early", "days": [1], "start": "05:00",
            "end": "13:00", "timezone": "America/New_York", "member_ids": [other]}])
    );
    let deleted: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM notification_shifts WHERE workspace_id = $1
           AND deleted_at IS NOT NULL",
    )
    .bind(w.ws)
    .fetch_one(&w.pool)
    .await
    .unwrap();
    assert_eq!(deleted, 1);

    // An empty list clears the schedule.
    let r = send(&app, put_shifts(&path, w.user, &json!({"shifts": []}))).await;
    assert_eq!(r.body, json!([]));

    // Home mode cannot write shifts.
    sqlx::query("UPDATE workspaces SET mode = 'home' WHERE id = $1")
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
    let r = send(
        &app,
        put_shifts(&path, w.user, &json!({"shifts": [morning]})),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    assert!(r.body.to_string().contains("business_only"), "{}", r.body);
}

/// A business app where `user` may write the shifts.
async fn shift_app(w: &World) -> axum::Router {
    let auth = Arc::new(FakeAuth::default());
    auth.add(w.user, w.ws, &["workspace.manage", "recipe.view"]);
    let state = state_with(
        &w.pool,
        Redis::disabled(),
        auth,
        config("postgres://unused"),
    )
    .await;
    api::build(state, axum::Router::new())
}

fn shift(name: &str, members: &[Uuid]) -> Value {
    json!({"name": name, "days": [1], "start": "06:00", "end": "14:00", "timezone": "UTC",
        "member_ids": members})
}

/// #1890: `GET` shows only the members that `PUT` accepts, so the list can be sent back.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn shift_list_leaves_out_removed_and_disabled_members(pool: PgPool) {
    let w = world(pool).await;
    let path = format!("/v1/workspaces/{}/notification-shifts", w.ws);
    let (me, other) = member_ids(&w).await;
    let app = shift_app(&w).await;
    let body = json!({"shifts": [shift("Day", &[me, other])]});
    let r = send(&app, put_shifts(&path, w.user, &body)).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);

    for sql in [
        "UPDATE workspace_members SET status = 'disabled' WHERE id = $1",
        "UPDATE workspace_members SET status = 'active', deleted_at = now() WHERE id = $1",
    ] {
        sqlx::query(sql).bind(other).execute(&w.pool).await.unwrap();
        let list = send(&app, call("GET", &path, w.user, None)).await;
        assert_eq!(list.body[0]["member_ids"], json!([me]), "{sql}");
    }
    let list = send(&app, call("GET", &path, w.user, None)).await;
    let r = send(
        &app,
        put_shifts(&path, w.user, &json!({"shifts": list.body})),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body, list.body);
}

/// #1890: the list has an `ETag`; a stale `If-Match` does not delete the shift of another user.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn shift_put_with_a_stale_if_match_is_refused(pool: PgPool) {
    let w = world(pool).await;
    let path = format!("/v1/workspaces/{}/notification-shifts", w.ws);
    let (me, _) = member_ids(&w).await;
    let app = shift_app(&w).await;
    let put = |etag: Option<&str>, body: Value| {
        let mut r = put_shifts(&path, w.user, &body);
        if let Some(tag) = etag {
            r.headers_mut().insert("if-match", tag.parse().unwrap());
        }
        r
    };
    let empty = send(&app, call("GET", &path, w.user, None)).await;
    let start = empty.header("etag").to_owned();
    let first = send(
        &app,
        put(Some(&start), json!({"shifts": [shift("A", &[me])]})),
    )
    .await;
    assert_eq!(first.status, StatusCode::OK, "{}", first.body);
    let current = first.header("etag").to_owned();
    assert_ne!(current, start);

    let stale = send(
        &app,
        put(Some(&start), json!({"shifts": [shift("B", &[me])]})),
    )
    .await;
    assert_eq!(
        stale.status,
        StatusCode::PRECONDITION_FAILED,
        "{}",
        stale.body
    );
    assert_eq!(stale.body["current"], first.body);
    let list = send(&app, call("GET", &path, w.user, None)).await;
    assert_eq!(list.body, first.body);
    assert_eq!(list.header("etag"), current);

    // A delete also changes the tag. The header stays optional (`field_lww`).
    let cleared = send(&app, put(Some(&current), json!({"shifts": []}))).await;
    assert_eq!(cleared.status, StatusCode::OK, "{}", cleared.body);
    assert_ne!(cleared.header("etag"), current);
    assert_ne!(cleared.header("etag"), start);
    let r = send(&app, put(None, json!({"shifts": [shift("C", &[me])]}))).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
}

/// #1890: concurrent writes of the same shift run one after the other.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn concurrent_shift_puts_do_not_fail(pool: PgPool) {
    let w = world(pool).await;
    let path = format!("/v1/workspaces/{}/notification-shifts", w.ws);
    let (me, other) = member_ids(&w).await;
    let app = shift_app(&w).await;
    let saved = send(
        &app,
        put_shifts(&path, w.user, &json!({"shifts": [shift("Day", &[me])]})),
    )
    .await;
    let body = json!({"shifts": [{"id": saved.body[0]["id"], "name": "Day", "days": [1],
        "start": "06:00", "end": "14:00", "timezone": "UTC", "member_ids": [me, other]}]});
    for round in 0..10 {
        let (a, b, c) = tokio::join!(
            send(&app, put_shifts(&path, w.user, &body)),
            send(&app, put_shifts(&path, w.user, &body)),
            send(&app, put_shifts(&path, w.user, &body)),
        );
        for r in [a, b, c] {
            assert_eq!(r.status, StatusCode::OK, "round {round}: {}", r.body);
        }
    }
}
