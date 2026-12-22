//! Saved dashboard views (E56, #994): personal views, Business mode only, card checks.
//! Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod support;

use std::sync::Arc;

use api::redis_client::Redis;
use axum::{body::Body, http::StatusCode};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::{FakeAuth, Reply, config, insert_user, insert_workspace, req, send, state_with};
use uuid::Uuid;

struct World {
    app: axum::Router,
    ws: Uuid,
    user: Uuid,
    other: Uuid,
    vessel: Uuid,
    pool: PgPool,
}

async fn world(pool: PgPool) -> World {
    let (ws, user, other, vessel) = (
        Uuid::now_v7(),
        Uuid::now_v7(),
        Uuid::now_v7(),
        Uuid::now_v7(),
    );
    insert_workspace(&pool, ws).await;
    insert_user(&pool, user).await;
    insert_user(&pool, other).await;
    for u in [user, other] {
        sqlx::query(
            "INSERT INTO workspace_members (id, workspace_id, user_id) VALUES ($1, $2, $3)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(u)
        .execute(&pool)
        .await
        .unwrap();
    }
    sqlx::query(
        "INSERT INTO vessels (id, workspace_id, code, kind, capacity_l, cleaning_status)
         VALUES ($1, $2, 'FV-1', 'fermenter', 1000, 'clean')",
    )
    .bind(vessel)
    .bind(ws)
    .execute(&pool)
    .await
    .unwrap();
    let auth = Arc::new(FakeAuth::default());
    auth.add(user, ws, &["recipe.view", "reports.export"]);
    auth.add(other, ws, &["recipe.view"]);
    let state = state_with(&pool, Redis::disabled(), auth, config("postgres://unused")).await;
    World {
        app: api::build(state, axum::Router::new()),
        ws,
        user,
        other,
        vessel,
        pool,
    }
}

impl World {
    fn path(&self) -> String {
        format!("/v1/workspaces/{}/dashboard-views", self.ws)
    }

    async fn create(&self, user: Uuid, body: &Value) -> Reply {
        let r = req("POST", &self.path(), Some(user))
            .header("content-type", "application/json")
            .header("idempotency-key", Uuid::now_v7().to_string())
            .body(Body::from(body.to_string()))
            .unwrap();
        send(&self.app, r).await
    }

    async fn patch(&self, user: Uuid, id: &str, etag: Option<&str>, body: &Value) -> Reply {
        let mut b = req("PATCH", &format!("{}/{id}", self.path()), Some(user))
            .header("content-type", "application/merge-patch+json");
        if let Some(e) = etag {
            b = b.header("if-match", e);
        }
        send(&self.app, b.body(Body::from(body.to_string())).unwrap()).await
    }

    async fn list(&self, user: Uuid) -> Value {
        let r = send(
            &self.app,
            req("GET", &self.path(), Some(user))
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.body);
        r.body["views"].clone()
    }
}

fn etag(r: &Reply) -> String {
    r.headers["etag"].to_str().unwrap().to_owned()
}

fn view(name: &str, page: &str, cards: &Value) -> Value {
    json!({"name": name, "scope": "user", "page": page, "cards": cards})
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn views_are_personal_and_follow_the_default_rule(pool: PgPool) {
    let w = world(pool).await;
    assert_eq!(w.list(w.user).await, json!([]));

    let cards = json!([
        {"card_type": "vessels", "position": 1, "config": {}},
        {"card_type": "tasks", "position": 0, "config": {}},
        {"card_type": "fermentation_chart", "position": 2, "config": {"vessel_ids": [w.vessel]}}
    ]);
    let r = w.create(w.user, &view(" Brew day ", "today", &cards)).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["name"], "Brew day");
    assert_eq!(r.body["is_default"], false);
    assert_eq!(r.body["version"], 1);
    // Cards come back sorted by position.
    assert_eq!(r.body["cards"][0]["card_type"], "tasks");
    assert_eq!(
        r.body["cards"][2]["config"]["vessel_ids"][0],
        json!(w.vessel)
    );
    let first = r.body["id"].as_str().unwrap().to_owned();
    let first_tag = etag(&r);

    let r = w
        .create(
            w.user,
            &view(
                "Tanks",
                "today",
                &json!([{"card_type": "alerts", "position": 0, "config": {}}]),
            ),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let second = r.body["id"].as_str().unwrap().to_owned();
    let second_tag = etag(&r);

    // Another member sees none of these views and cannot change them.
    assert_eq!(w.list(w.other).await, json!([]));
    let r = w
        .patch(w.other, &first, Some(&first_tag), &json!({"name": "x"}))
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    // `If-Match` is required and must match.
    let r = w.patch(w.user, &first, None, &json!({"name": "x"})).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED);
    let r = w
        .patch(w.user, &first, Some("\"99\""), &json!({"name": "x"}))
        .await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED);

    // The user chooses the default; a new default clears the old one on the same page.
    let r = w
        .patch(
            w.user,
            &first,
            Some(&first_tag),
            &json!({"is_default": true}),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["is_default"], true);
    assert_eq!(r.body["version"], 2);
    let r = w
        .patch(
            w.user,
            &second,
            Some(&second_tag),
            &json!({"is_default": true, "name": "Tank view"}),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let views = w.list(w.user).await;
    let defaults: Vec<&str> = views
        .as_array()
        .unwrap()
        .iter()
        .filter(|v| v["is_default"] == true)
        .map(|v| v["name"].as_str().unwrap())
        .collect();
    assert_eq!(defaults, ["Tank view"]);

    // `null` and unknown fields are errors.
    let tag = etag(&r);
    for body in [json!({"name": null}), json!({"scope": "workspace"})] {
        let r = w.patch(w.user, &second, Some(&tag), &body).await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{body}: {}",
            r.body
        );
    }

    // Delete needs the current tag.
    let r = send(
        &w.app,
        req("DELETE", &format!("{}/{second}", w.path()), Some(w.user))
            .header("if-match", tag.as_str())
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.body);
    assert_eq!(w.list(w.user).await.as_array().unwrap().len(), 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn cards_are_checked_in_full(pool: PgPool) {
    let w = world(pool).await;
    let cases = [
        (
            json!([{"card_type": "tasks", "position": 0, "config": {}},
                   {"card_type": "tasks", "position": 1, "config": {}}]),
            "/cards/1/card_type",
        ),
        (
            json!([{"card_type": "tasks", "position": 1, "config": {}}]),
            "/cards/0/position",
        ),
        (
            json!([{"card_type": "tasks", "position": 0, "config": {"x": 1}}]),
            "/cards/0/config/x",
        ),
        (
            json!([{"card_type": "tasks", "position": 0, "config": []}]),
            "/cards/0/config",
        ),
        (
            json!([{"card_type": "fermentation_chart", "position": 0,
                    "config": {"vessel_ids": [Uuid::now_v7()]}}]),
            "/cards/0/config/vessel_ids/0",
        ),
        (
            json!([{"card_type": "fermentation_chart", "position": 0,
                    "config": {"vessel_ids": [w.vessel, w.vessel]}}]),
            "/cards/0/config/vessel_ids/1",
        ),
    ];
    for (cards, pointer) in cases {
        let r = w.create(w.user, &view("V", "dashboard", &cards)).await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{cards}: {}",
            r.body
        );
        assert!(r.body.to_string().contains(pointer), "{cards}: {}", r.body);
    }
    let r = w.create(w.user, &view("", "dashboard", &json!([]))).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);

    // The tax period card needs the Reports permission.
    let tax = json!([{"card_type": "tax_period", "position": 0, "config": {}}]);
    let r = w.create(w.other, &view("Tax", "dashboard", &tax)).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let r = w.create(w.user, &view("Tax", "dashboard", &tax)).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn ten_views_at_most_and_business_mode_only(pool: PgPool) {
    let w = world(pool).await;
    for i in 0..10 {
        let r = w
            .create(w.user, &view(&format!("V{i}"), "dashboard", &json!([])))
            .await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    }
    let r = w
        .create(w.user, &view("V10", "dashboard", &json!([])))
        .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    // The limit is for each member.
    let r = w.create(w.other, &view("Mine", "today", &json!([]))).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);

    sqlx::query("UPDATE workspaces SET mode = 'home' WHERE id = $1")
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
    let r = w.create(w.other, &view("Home", "today", &json!([]))).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    assert!(r.body.to_string().contains("business_only"), "{}", r.body);
    // Reading still works.
    assert_eq!(w.list(w.other).await.as_array().unwrap().len(), 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn concurrent_writes_lose_no_change_and_keep_one_default(pool: PgPool) {
    // #1869 review: two changes with the same `If-Match` give one 200 and one 412 (no lost
    // update); two requests that set different default views give one default (no 500).
    let w = world(pool).await;
    let cards = json!([{"card_type": "tasks", "position": 0, "config": {}}]);
    let a = w.create(w.user, &view("A", "today", &cards)).await;
    let b = w.create(w.user, &view("B", "today", &cards)).await;
    assert_eq!(a.status, StatusCode::CREATED, "{}", a.body);
    assert_eq!(b.status, StatusCode::CREATED, "{}", b.body);
    let (a_id, b_id) = (
        a.body["id"].as_str().unwrap().to_owned(),
        b.body["id"].as_str().unwrap().to_owned(),
    );
    let (a_tag, b_tag) = (etag(&a), etag(&b));

    let (first, second) = (json!({"name": "First"}), json!({"name": "Second"}));
    let (one, two) = tokio::join!(
        w.patch(w.user, &a_id, Some(&a_tag), &first),
        w.patch(w.user, &a_id, Some(&a_tag), &second),
    );
    let mut codes = [one.status, two.status];
    codes.sort();
    assert_eq!(
        codes,
        [StatusCode::OK, StatusCode::PRECONDITION_FAILED],
        "{} / {}",
        one.body,
        two.body
    );
    let winner = if one.status == StatusCode::OK {
        &one
    } else {
        &two
    };
    let views = w.list(w.user).await;
    let stored = views
        .as_array()
        .unwrap()
        .iter()
        .find(|v| v["id"] == json!(a_id))
        .unwrap();
    assert_eq!(stored["name"], winner.body["name"]);
    let a_tag = etag(winner);

    let default = json!({"is_default": true});
    let (one, two) = tokio::join!(
        w.patch(w.user, &a_id, Some(&a_tag), &default),
        w.patch(w.user, &b_id, Some(&b_tag), &default),
    );
    assert_eq!(one.status, StatusCode::OK, "{}", one.body);
    assert_eq!(two.status, StatusCode::OK, "{}", two.body);
    let defaults = w
        .list(w.user)
        .await
        .as_array()
        .unwrap()
        .iter()
        .filter(|v| v["is_default"] == true)
        .count();
    assert_eq!(defaults, 1);
}
