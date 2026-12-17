//! Input validation tests of T2.23 (`stock_receive` and `check_cost`). Needs PostgreSQL
//! (`#[sqlx::test]`); the engine runs in process.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, post, world};
use serde_json::json;
use sqlx::PgPool;

async fn stock_world(pool: &PgPool) -> World {
    let w = world(pool).await;
    let mut perms: Vec<&str> = domain::ALL.to_vec();
    perms.extend(["stock.move", "cost.view"]);
    w.auth.add(w.admin, w.ws, &perms);
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    w
}

async fn malt(w: &World, name: &str) -> String {
    let r = post(
        w,
        "/ingredients",
        json!({
            "kind": "fermentable",
            "name": name,
            "detail": {"grain_type": "grain", "yield_pct": 80.0, "color_srm": 2.0}
        }),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["id"].as_str().unwrap().to_owned()
}

fn assert_issue(reply: &support::Reply, status: StatusCode, code: &str) {
    assert_eq!(reply.status, status, "{}", reply.body);
    assert_eq!(reply.body["errors"][0]["code"], code, "{}", reply.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn quantity_and_unit_are_checked(pool: PgPool) {
    let w = stock_world(&pool).await;
    let m = malt(&w, "Pale malt").await;
    for quantity in [0.0, -1.0] {
        let r = post(
            &w,
            "/stock/receipts",
            json!({"ingredient_id": &m, "quantity": quantity}),
        )
        .await;
        assert_issue(&r, StatusCode::UNPROCESSABLE_ENTITY, "out_of_range");
    }
    let r = post(
        &w,
        "/stock/receipts",
        json!({"ingredient_id": &m, "quantity": 1.0, "unit": "lb"}),
    )
    .await;
    assert_issue(&r, StatusCode::UNPROCESSABLE_ENTITY, "invalid_value");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn lot_code_length_is_checked(pool: PgPool) {
    let w = stock_world(&pool).await;
    let m = malt(&w, "Pale malt").await;
    for code in [String::new(), "x".repeat(101)] {
        let r = post(
            &w,
            "/stock/receipts",
            json!({"ingredient_id": &m, "quantity": 1.0, "lot_code": code}),
        )
        .await;
        assert_issue(&r, StatusCode::UNPROCESSABLE_ENTITY, "invalid_length");
    }
    let r = post(
        &w,
        "/stock/receipts",
        json!({"ingredient_id": &m, "quantity": 1.0, "lot_code": "x".repeat(100)}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn cost_and_currency_go_together(pool: PgPool) {
    let w = stock_world(&pool).await;
    let m = malt(&w, "Pale malt").await;
    let r = post(
        &w,
        "/stock/receipts",
        json!({"ingredient_id": &m, "quantity": 1.0, "unit_cost": 2.5}),
    )
    .await;
    assert_issue(
        &r,
        StatusCode::UNPROCESSABLE_ENTITY,
        "required_with_unit_cost",
    );
    let r = post(
        &w,
        "/stock/receipts",
        json!({"ingredient_id": &m, "quantity": 1.0, "cost_currency": "USD"}),
    )
    .await;
    assert_issue(
        &r,
        StatusCode::UNPROCESSABLE_ENTITY,
        "required_with_unit_cost",
    );
    let r = post(
        &w,
        "/stock/receipts",
        json!({
            "ingredient_id": &m, "quantity": 1.0, "unit_cost": 2.5, "cost_currency": "usd"
        }),
    )
    .await;
    assert_issue(&r, StatusCode::UNPROCESSABLE_ENTITY, "invalid_value");
    let r = post(
        &w,
        "/stock/receipts",
        json!({
            "ingredient_id": &m, "quantity": 1.0, "unit_cost": -1.0, "cost_currency": "USD"
        }),
    )
    .await;
    assert_issue(&r, StatusCode::UNPROCESSABLE_ENTITY, "out_of_range");
    let r = post(
        &w,
        "/stock/receipts",
        json!({
            "ingredient_id": &m, "quantity": 1.0, "unit_cost": 2.5, "cost_currency": "USD"
        }),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
}
