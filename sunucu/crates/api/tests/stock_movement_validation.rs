//! Endpoint tests of `stock_move` input and access checks (issue #1588).
//!
//! Needs PostgreSQL (`#[sqlx::test]`); the engine runs in process.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{call_as, post, world, World};
use serde_json::{json, Value};
use sqlx::PgPool;
use uuid::Uuid;

async fn stock_world(pool: &PgPool) -> World {
    let w = world(pool).await;
    let mut perms: Vec<&str> = domain::ALL.to_vec();
    perms.extend(["stock.move", "cost.view"]);
    w.auth.add(w.admin, w.ws, &perms);
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    w
}

async fn ingredient(w: &World, kind: &str, name: &str, detail: Value) -> String {
    let r = post(
        w,
        "/ingredients",
        json!({"kind": kind, "name": name, "detail": detail}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["id"].as_str().unwrap().to_owned()
}

async fn malt(w: &World, name: &str) -> String {
    ingredient(
        w,
        "fermentable",
        name,
        json!({"grain_type": "grain", "yield_pct": 80.0, "color_srm": 2.0}),
    )
    .await
}

async fn receive(w: &World, ingredient: &str, quantity: f64) -> Value {
    let r = post(
        w,
        "/stock/receipts",
        json!({"ingredient_id": ingredient, "quantity": quantity}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body
}

async fn movement(w: &World, lot: &str, body: Value) -> support::Reply {
    post(w, &format!("/stock/lots/{lot}/movements"), body).await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn kind_and_quantity_are_checked(pool: PgPool) {
    let w = stock_world(&pool).await;
    let m = malt(&w, "Pale malt").await;
    let lot = receive(&w, &m, 10.0).await["lot"]["id"]
        .as_str()
        .unwrap()
        .to_owned();

    let foo = movement(&w, &lot, json!({"kind": "foo"})).await;
    assert_eq!(foo.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", foo.body);
    assert_eq!(foo.body["errors"][0]["code"], json!("invalid_value"));

    for body in [
        json!({"kind": "consume", "quantity": 0.0}),
        json!({"kind": "consume", "quantity": -2.0}),
        json!({"kind": "consume"}),
    ] {
        let reply = movement(&w, &lot, body).await;
        assert_eq!(
            reply.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{}",
            reply.body
        );
        assert_eq!(reply.body["errors"][0]["code"], json!("out_of_range"));
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn adjust_and_count_inputs_are_checked(pool: PgPool) {
    let w = stock_world(&pool).await;
    let m = malt(&w, "Pale malt").await;
    let lot = receive(&w, &m, 10.0).await["lot"]["id"]
        .as_str()
        .unwrap()
        .to_owned();

    let zero = movement(
        &w,
        &lot,
        json!({"kind": "adjust", "quantity": 0.0, "reason": "miscount"}),
    )
    .await;
    assert_eq!(
        zero.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        zero.body
    );
    assert_eq!(zero.body["errors"][0]["code"], json!("out_of_range"));

    let blank = movement(
        &w,
        &lot,
        json!({"kind": "adjust", "quantity": 1.0, "reason": "   "}),
    )
    .await;
    assert_eq!(
        blank.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        blank.body
    );
    assert_eq!(blank.body["errors"][0]["code"], json!("required"));

    for body in [
        json!({"kind": "count", "counted_quantity": -1.0}),
        json!({"kind": "count"}),
    ] {
        let reply = movement(&w, &lot, body).await;
        assert_eq!(
            reply.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{}",
            reply.body
        );
        assert_eq!(reply.body["errors"][0]["code"], json!("out_of_range"));
    }

    let counted = movement(&w, &lot, json!({"kind": "count", "counted_quantity": 0.0})).await;
    assert_eq!(counted.status, StatusCode::CREATED, "{}", counted.body);
    assert_eq!(counted.body["lot"]["quantity"], json!(0.0));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn unknown_lot_is_404_and_a_reader_is_403(pool: PgPool) {
    let w = stock_world(&pool).await;
    let m = malt(&w, "Pale malt").await;
    let lot = receive(&w, &m, 10.0).await["lot"]["id"]
        .as_str()
        .unwrap()
        .to_owned();

    let missing = movement(
        &w,
        &Uuid::now_v7().to_string(),
        json!({"kind": "consume", "quantity": 1.0}),
    )
    .await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND, "{}", missing.body);

    let denied = call_as(
        &w,
        w.other,
        "POST",
        &format!("/stock/lots/{lot}/movements"),
        Some(json!({"kind": "consume", "quantity": 1.0})),
        &[("idempotency-key", "k-denied")],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
}
