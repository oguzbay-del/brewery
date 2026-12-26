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

    // A comma separates two or more statuses; one unknown value refuses the whole list.
    let count = |query: &str| call("GET", &format!("{base}?status={query}"), w.user, None);
    let r = send(&w.app, count("open,snoozed")).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 0, "{}", r.body);
    let r = send(&w.app, count("acknowledged,dismissed,resolved")).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1, "{}", r.body);
    let r = send(&w.app, count("open,lost")).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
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

fn put_shifts(path: &str, user: Uuid, body: &Value, etag: &str) -> axum::http::Request<Body> {
    let mut r = call("PUT", path, user, Some(body));
    r.headers_mut().insert(
        "idempotency-key",
        Uuid::now_v7().to_string().parse().unwrap(),
    );
    if !etag.is_empty() {
        r.headers_mut().insert("if-match", etag.parse().unwrap());
    }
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
    // The list version: 0 before the first write.
    assert_eq!(r.header("etag"), "\"0\"");

    let morning = json!({"name": "Weekday morning", "days": [1, 2, 3, 4, 5], "start": "06:00",
        "end": "14:00", "timezone": "America/New_York", "member_ids": [me]});
    let night = json!({"name": "Night", "days": [0, 6], "start": "22:00", "end": "06:00",
        "timezone": "Europe/London", "member_ids": [other, me]});

    // Writing needs `workspace.manage`.
    let r = send(
        &w.app,
        put_shifts(&path, w.user, &json!({"shifts": [morning]}), "\"0\""),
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
        let r = send(
            &app,
            put_shifts(&path, w.user, &json!({"shifts": [bad]}), "\"0\""),
        )
        .await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{patch}: {}",
            r.body
        );
        assert!(r.body.to_string().contains(pointer), "{patch}: {}", r.body);
    }

    // The list version is required.
    let both = json!({"shifts": [morning, night]});
    let r = send(&app, put_shifts(&path, w.user, &both, "")).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED, "{}", r.body);

    // Store two shifts.
    let r = send(&app, put_shifts(&path, w.user, &both, "\"0\"")).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let etag = r.header("etag").to_owned();
    assert_eq!(etag, "\"1\"");
    let saved = r.body.as_array().unwrap().clone();
    assert_eq!(saved.len(), 2);
    assert_eq!(saved[0]["name"], "Weekday morning");
    assert_eq!(saved[0]["start"], "06:00");
    assert_eq!(saved[1]["end"], "06:00");
    assert_eq!(saved[1]["member_ids"].as_array().unwrap().len(), 2);
    let morning_id = saved[0]["id"].clone();

    let r = send(&app, call("GET", &path, w.other, None)).await;
    assert_eq!(r.body, json!(saved));
    assert_eq!(r.header("etag"), etag);

    // A stale editor (version 0) gets 412 with the current list, and deletes nothing.
    let r = send(
        &app,
        put_shifts(&path, w.user, &json!({"shifts": [morning]}), "\"0\""),
    )
    .await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED, "{}", r.body);
    assert_eq!(r.body["current"], json!(saved), "{}", r.body);

    // Replace: keep the morning shift (renamed, other member), drop the night shift.
    let kept = json!({"id": morning_id, "name": "Early", "days": [1], "start": "05:00",
        "end": "13:00", "timezone": "America/New_York", "member_ids": [other]});
    let r = send(
        &app,
        put_shifts(&path, w.user, &json!({"shifts": [kept]}), &etag),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let etag = r.header("etag").to_owned();
    assert_eq!(etag, "\"2\"");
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

    // A member who leaves is not on call: GET drops the member, so the list round-trips.
    sqlx::query("UPDATE workspace_members SET status = 'disabled' WHERE id = $1")
        .bind(other)
        .execute(&w.pool)
        .await
        .unwrap();
    let r = send(&app, call("GET", &path, w.user, None)).await;
    assert_eq!(r.body[0]["member_ids"], json!([]), "{}", r.body);
    let mut round = r.body[0].clone();
    round["member_ids"] = json!([me]);
    let r = send(
        &app,
        put_shifts(&path, w.user, &json!({"shifts": [round]}), &etag),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let etag = r.header("etag").to_owned();

    // An empty list clears the schedule.
    let r = send(
        &app,
        put_shifts(&path, w.user, &json!({"shifts": []}), &etag),
    )
    .await;
    assert_eq!(r.body, json!([]));
    let etag = r.header("etag").to_owned();

    // Home mode cannot write shifts.
    sqlx::query("UPDATE workspaces SET mode = 'home' WHERE id = $1")
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
    let r = send(
        &app,
        put_shifts(&path, w.user, &json!({"shifts": [morning]}), &etag),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    assert!(r.body.to_string().contains("business_only"), "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn concurrent_shift_writes_give_one_success_and_one_412(pool: PgPool) {
    // Two editors write the same shift from the same list version at the same time: the list row
    // serializes them, so one gets 200 and the other 412 (not a 500 from a duplicate member row).
    let w = world(pool).await;
    let path = format!("/v1/workspaces/{}/notification-shifts", w.ws);
    let (me, other) = member_ids(&w).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(w.user, w.ws, &["workspace.manage", "recipe.view"]);
    auth.add(w.other, w.ws, &["workspace.manage", "recipe.view"]);
    let app = api::build(
        state_with(
            &w.pool,
            Redis::disabled(),
            auth,
            config("postgres://unused"),
        )
        .await,
        axum::Router::new(),
    );
    let first = json!({"shifts": [{"name": "Day", "days": [1], "start": "08:00",
        "end": "16:00", "timezone": "Europe/London", "member_ids": [me]}]});
    let r = send(&app, put_shifts(&path, w.user, &first, "\"0\"")).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let etag = r.header("etag").to_owned();
    let mut body = first.clone();
    body["shifts"][0]["id"] = r.body[0]["id"].clone();
    body["shifts"][0]["member_ids"] = json!([me, other]);
    let (a, b) = tokio::join!(
        send(&app, put_shifts(&path, w.user, &body, &etag)),
        send(&app, put_shifts(&path, w.other, &body, &etag)),
    );
    let mut codes = [a.status, b.status];
    codes.sort();
    assert_eq!(
        codes,
        [StatusCode::OK, StatusCode::PRECONDITION_FAILED],
        "{} / {}",
        a.body,
        b.body
    );
}

/// Chain of an alert rule (#1908): stored, returned, validated, Business mode only, and stopped by
/// the inbox action.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn escalation_is_stored_validated_and_stopped_by_an_action(pool: PgPool) {
    let w = world(pool).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(
        w.user,
        w.ws,
        &["workspace.manage", "batch.record", "recipe.view"],
    );
    let state = state_with(
        &w.pool,
        Redis::disabled(),
        auth,
        config("postgres://unused"),
    )
    .await;
    let app = api::build(state, axum::Router::new());
    let path = format!("/v1/workspaces/{}/alert-rules", w.ws);
    let create = |escalation: Value| {
        let body = json!({"name": "Too warm",
            "condition": {"schema_version": 1, "measurement": "temp_c", "op": "gt", "value": 22.0},
            "escalation": escalation});
        let mut r = call("POST", &path, w.user, Some(&body));
        r.headers_mut().insert(
            "idempotency-key",
            Uuid::now_v7().to_string().parse().unwrap(),
        );
        r
    };
    let step = |after: i32, user: Uuid| json!({"after_minutes": after, "notify": "user", "target_id": user, "channel": "push"});

    sqlx::query("UPDATE workspaces SET mode = 'home' WHERE id = $1")
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
    let r = send(&app, create(json!([step(10, w.other)]))).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "business_only");
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();

    let six: Vec<Value> = (1..=6).map(|m| step(m, w.other)).collect();
    let cases = [
        (json!(six), "/escalation", "too_many_items"),
        (
            json!([step(0, w.other)]),
            "/escalation/0/after_minutes",
            "out_of_range",
        ),
        (
            json!([step(1441, w.other)]),
            "/escalation/0/after_minutes",
            "out_of_range",
        ),
        (
            json!([step(10, w.other), step(10, w.user)]),
            "/escalation/1/after_minutes",
            "invalid_value",
        ),
        (
            json!([step(10, w.other), step(20, Uuid::now_v7())]),
            "/escalation/1/target_id",
            "reference_not_found",
        ),
        (
            json!([{"after_minutes": 5, "notify": "role", "target_id": "brewer",
                "channel": "email"}]),
            "/escalation/0/target_id",
            "reference_not_found",
        ),
        (
            json!([{"after_minutes": 5, "notify": "group", "target_id": Uuid::now_v7(),
                "channel": "push"}]),
            "/escalation/0/target_id",
            "reference_not_found",
        ),
    ];
    for (escalation, field, code) in cases {
        let r = send(&app, create(escalation)).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], field, "{}", r.body);
        assert_eq!(r.body["errors"][0]["code"], code, "{}", r.body);
    }
    // A refused chain stores no rule.
    let r = send(&app, call("GET", &path, w.user, None)).await;
    assert_eq!(r.body, json!([]));

    let chain = json!([step(10, w.other), step(30, w.user)]);
    let r = send(&app, create(chain.clone())).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["escalation"], chain);
    let id = r.body["id"].as_str().unwrap().to_owned();
    let r = send(&app, call("GET", &path, w.user, None)).await;
    assert_eq!(r.body[0]["escalation"], chain);
    let change = |body: Value| call("PATCH", &format!("{path}/{id}"), w.user, Some(&body));
    let r = send(&app, change(json!({"name": "Warm"}))).await;
    assert_eq!(
        r.body["escalation"], chain,
        "an absent field keeps the chain"
    );
    let version = r.body["version"].as_i64().unwrap();
    let r = send(&app, change(json!({"escalation": [step(45, w.user)]}))).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["escalation"], json!([step(45, w.user)]));
    assert_eq!(r.body["version"], version + 1);
    let r = send(&app, change(json!({"escalation": []}))).await;
    assert_eq!(r.body["escalation"], Value::Null);

    // `If-Match` with an old version changes nothing and gives the current rule.
    let current = r.body["version"].as_i64().unwrap();
    let matched = |version: i64| {
        let mut request = change(json!({"escalation": [step(15, w.other)]}));
        request
            .headers_mut()
            .insert("if-match", format!("\"{version}\"").parse().unwrap());
        request
    };
    let r = send(&app, matched(current - 1)).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED, "{}", r.body);
    assert_eq!(r.body["current"]["version"], current);
    assert_eq!(r.body["current"]["escalation"], Value::Null);
    let r = send(&app, matched(current)).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["escalation"], json!([step(15, w.other)]));

    // The inbox actions run as `app_api`; each one stops the chain of its alert.
    for (action, stops) in [("postpone", false), ("approve", true), ("ignore", true)] {
        let escalation = Uuid::now_v7();
        let notification = notify(&w, w.user, 2).await;
        let batch = batch_row(&w).await;
        sqlx::query(
            "INSERT INTO alert_escalations (id, workspace_id, rule_id, batch_id, levels, params,
                 priority, started_at, due_at)
             VALUES ($1, $2, $3, $4, '[]', '{}', 2, now(), now())",
        )
        .bind(escalation)
        .bind(w.ws)
        .bind(id.parse::<Uuid>().unwrap())
        .bind(batch)
        .execute(&w.pool)
        .await
        .unwrap();
        sqlx::query("UPDATE notifications SET alert_escalation_id = $2 WHERE id = $1")
            .bind(notification)
            .bind(escalation)
            .execute(&w.pool)
            .await
            .unwrap();
        let url = format!(
            "/v1/workspaces/{}/notifications/{notification}/actions",
            w.ws
        );
        let r = send(
            &app,
            call("POST", &url, w.user, Some(&json!({"action": action}))),
        )
        .await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.body);
        let stopped: bool = sqlx::query_scalar(
            "SELECT stopped_at IS NOT NULL AND due_at IS NULL FROM alert_escalations
             WHERE id = $1",
        )
        .bind(escalation)
        .fetch_one(&w.pool)
        .await
        .unwrap();
        assert_eq!(stopped, stops, "{action}");
    }
}

/// A batch row for the chain state.
async fn batch_row(w: &World) -> Uuid {
    let (recipe, version, batch) = (Uuid::now_v7(), Uuid::now_v7(), Uuid::now_v7());
    sqlx::query("INSERT INTO recipes (id, workspace_id, name) VALUES ($1, $2, 'Pale Ale')")
        .bind(recipe)
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO recipe_versions (id, workspace_id, recipe_id, number, status, batch_volume_l,
                                      efficiency_pct, approved_by, approved_at)
         VALUES ($1, $2, $3, 1, 'approved', 20, 72, $4, now())",
    )
    .bind(version)
    .bind(w.ws)
    .bind(recipe)
    .bind(w.user)
    .execute(&w.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO batches (id, workspace_id, code, recipe_version_id)
         VALUES ($1, $2, $3, $4)",
    )
    .bind(batch)
    .bind(w.ws)
    .bind(batch.to_string())
    .bind(version)
    .execute(&w.pool)
    .await
    .unwrap();
    batch
}

/// A shift that a step of a live rule names stays; after the rule is deleted it can go.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_shift_of_an_escalation_step_cannot_be_removed(pool: PgPool) {
    let w = world(pool).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(
        w.user,
        w.ws,
        &["workspace.manage", "batch.record", "recipe.view"],
    );
    let state = state_with(
        &w.pool,
        Redis::disabled(),
        auth,
        config("postgres://unused"),
    )
    .await;
    let app = api::build(state, axum::Router::new());
    let shifts = format!("/v1/workspaces/{}/notification-shifts", w.ws);
    let rules = format!("/v1/workspaces/{}/alert-rules", w.ws);
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
    let (me, _) = member_ids(&w).await;
    let night = json!({"name": "Night", "days": [1], "start": "22:00", "end": "06:00",
        "timezone": "UTC", "member_ids": [me]});
    let r = send(
        &app,
        put_shifts(&shifts, w.user, &json!({"shifts": [night]}), "\"0\""),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let shift = r.body[0]["id"].clone();
    let etag = r.headers["etag"].to_str().unwrap().to_owned();
    let body = json!({"name": "Too warm",
        "condition": {"schema_version": 1, "measurement": "temp_c", "op": "gt", "value": 22.0},
        "escalation": [{"after_minutes": 5, "notify": "group", "target_id": shift,
            "channel": "push"}]});
    let mut create = call("POST", &rules, w.user, Some(&body));
    create.headers_mut().insert(
        "idempotency-key",
        Uuid::now_v7().to_string().parse().unwrap(),
    );
    let r = send(&app, create).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let rule = r.body["id"].as_str().unwrap().to_owned();

    let empty = json!({"shifts": []});
    let r = send(&app, put_shifts(&shifts, w.user, &empty, &etag)).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/shifts");
    assert_eq!(r.body["errors"][0]["code"], "shift_in_use");
    assert_eq!(r.body["errors"][0]["params"]["shift_id"], shift);
    assert_eq!(r.body["errors"][0]["params"]["rule_name"], "Too warm");
    let r = send(&app, call("GET", &shifts, w.user, None)).await;
    assert_eq!(r.body[0]["id"], shift, "the refused write changed nothing");

    let r = send(
        &app,
        call("DELETE", &format!("{rules}/{rule}"), w.user, None),
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    let r = send(&app, put_shifts(&shifts, w.user, &empty, &etag)).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
}

/// Waits until `n` statements of the test database wait for a lock.
async fn wait_for_lock_waiters(pool: &PgPool, n: i64) {
    for _ in 0..200 {
        let waiting: i64 = sqlx::query_scalar(
            "SELECT count(*) FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'",
        )
        .fetch_one(pool)
        .await
        .unwrap();
        if waiting >= n {
            return;
        }
        tokio::time::sleep(std::time::Duration::from_millis(25)).await;
    }
    panic!("no {n} lock waiters");
}

/// A rule save and a shift save that name the same two shifts in opposite order take the shift
/// locks in one order (#1977). The test holds the newer shift, so both requests wait inside their
/// transaction; with two lock orders this ends in a deadlock and a `500`.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_rule_save_and_a_shift_save_do_not_deadlock(pool: PgPool) {
    let w = world(pool).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(
        w.user,
        w.ws,
        &["workspace.manage", "batch.record", "recipe.view"],
    );
    let state = state_with(
        &w.pool,
        Redis::disabled(),
        auth,
        config("postgres://unused"),
    )
    .await;
    let app = api::build(state, axum::Router::new());
    let shifts = format!("/v1/workspaces/{}/notification-shifts", w.ws);
    let rules = format!("/v1/workspaces/{}/alert-rules", w.ws);
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
    let (me, _) = member_ids(&w).await;
    let shift = |name: &str| {
        json!({"name": name, "days": [1], "start": "08:00", "end": "16:00",
            "timezone": "UTC", "member_ids": [me]})
    };
    let both = json!({"shifts": [shift("Early"), shift("Late")]});
    let r = send(&app, put_shifts(&shifts, w.user, &both, "\"0\"")).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let etag = r.header("etag").to_owned();
    // The ids are UUIDv7 and the list is in id order.
    let (first, second) = (r.body[0].clone(), r.body[1].clone());
    let second_id = Uuid::parse_str(second["id"].as_str().unwrap()).unwrap();

    let step = |after: i32, id: &Value| json!({"after_minutes": after, "notify": "group", "target_id": id, "channel": "push"});
    let rule = json!({"name": "Too warm",
        "condition": {"schema_version": 1, "measurement": "temp_c", "op": "gt", "value": 22.0},
        "escalation": [step(5, &second["id"]), step(10, &first["id"])]});
    let mut create = call("POST", &rules, w.user, Some(&rule));
    create.headers_mut().insert(
        "idempotency-key",
        Uuid::now_v7().to_string().parse().unwrap(),
    );
    let save = json!({"shifts": [first, second]});

    let mut holder = w.pool.begin().await.unwrap();
    sqlx::query("SELECT 1 FROM notification_shifts WHERE id = $1 FOR UPDATE")
        .bind(second_id)
        .execute(&mut *holder)
        .await
        .unwrap();
    let rule_save = send(&app, create);
    let shift_save = async {
        wait_for_lock_waiters(&w.pool, 1).await;
        send(&app, put_shifts(&shifts, w.user, &save, &etag)).await
    };
    let release = async {
        wait_for_lock_waiters(&w.pool, 2).await;
        holder.rollback().await.unwrap();
    };
    let (a, b, ()) = tokio::join!(rule_save, shift_save, release);
    assert_eq!(a.status, StatusCode::CREATED, "{}", a.body);
    assert_eq!(b.status, StatusCode::OK, "{}", b.body);
}
