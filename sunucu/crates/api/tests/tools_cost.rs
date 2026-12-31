//! Endpoint tests of the cost tools API (`LandedPrice`, `TaxReport`) on a real engine in process.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::Reply;
use uuid::Uuid;

/// The cost tools live in a module; the workspace must have it enabled.
async fn enable_cost_module(w: &World) {
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
}

async fn post(w: &World, path: &str, body: Value) -> Reply {
    let key = Uuid::now_v7().to_string();
    call_as(
        w,
        w.admin,
        "POST",
        path,
        Some(body),
        &[("idempotency-key", &key)],
    )
    .await
}

fn tax_row() -> Value {
    json!({
        "row_id": "TR-1", "currency": "TRY", "method": "volume", "rate": "10.00",
        "trigger": "packaging", "deduct": ["destroyed", "returned", "lab"],
        "input_rounding": {"kind": "no_rounding"},
        "money_decimal_places": 2, "money_mode": "half_up", "rounding_scope": "line"
    })
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn landed_price_tool(pool: PgPool) {
    let w = world(&pool).await;
    enable_cost_module(&w).await;
    let r = post(
        &w,
        "/tools/landed-price",
        json!({"invoice_unit_price": "10.00", "quantity": "25", "shipping_share": "5.00"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["engine_version"].is_string(), "{}", r.body);
    // (10.00 x 25 + 5.00) / 25 = 10.2
    assert_eq!(r.body["unit_price"], json!("10.20"), "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn landed_price_rejects_bad_body(pool: PgPool) {
    let w = world(&pool).await;
    enable_cost_module(&w).await;
    // A zero quantity reaches the engine, which rejects it with calculation_failed.
    let r = post(
        &w,
        "/tools/landed-price",
        json!({"invoice_unit_price": "10.00", "quantity": "0", "shipping_share": "5.00"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    // A missing field is a shape error.
    let r = post(
        &w,
        "/tools/landed-price",
        json!({"invoice_unit_price": "10.00"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    let fields: Vec<&str> = r.body["errors"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["field"].as_str().unwrap())
        .collect();
    assert!(fields.contains(&"/quantity"), "{fields:?}");
    assert!(fields.contains(&"/shipping_share"), "{fields:?}");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn tax_report_tool(pool: PgPool) {
    let w = world(&pool).await;
    enable_cost_module(&w).await;
    let r = post(
        &w,
        "/tools/tax-report",
        json!({
            "row": tax_row(),
            "period_start": "2024-01-01", "period_end": "2024-12-31",
            "lines": [{"product": "Pale Ale", "package": "keg",
                "events": [
                    {"date": "2024-03-01", "kind": "packaging", "volume_l": "100"},
                    {"date": "2024-04-01", "kind": "returned", "volume_l": "20"}
                ]}],
            "ytd_hl": ""
        }),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["engine_version"].is_string(), "{}", r.body);
    let lines = r.body["lines"].as_array().unwrap();
    assert_eq!(lines.len(), 1);
    // 100 L packaged, 20 L returned: 80 L taxable at 10.00 / hL = 0.80 hL x 10.00 = 8.00
    assert_eq!(lines[0]["tax"], json!("8.00"), "{}", r.body);
    assert_eq!(r.body["total_tax"], json!("8.00"), "{}", r.body);
    assert_eq!(r.body["currency"], json!("TRY"), "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn tax_report_rejects_bad_body(pool: PgPool) {
    let w = world(&pool).await;
    enable_cost_module(&w).await;
    // An unknown method name is a shape error.
    let mut row = tax_row();
    row["method"] = json!("per_barrel");
    let r = post(
        &w,
        "/tools/tax-report",
        json!({
            "row": row,
            "period_start": "2024-01-01", "period_end": "2024-12-31",
            "lines": [{"product": "Pale Ale", "package": "keg", "taxable_l": "100"}]
        }),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["code"], "validation_failed");
    let codes: Vec<&str> = r.body["errors"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["code"].as_str().unwrap())
        .collect();
    assert!(codes.contains(&"invalid_choice"), "{codes:?}");
    // Neither a row nor a chain is refused.
    let r = post(
        &w,
        "/tools/tax-report",
        json!({
            "period_start": "2024-01-01", "period_end": "2024-12-31",
            "lines": [{"product": "Pale Ale", "package": "keg", "taxable_l": "100"}]
        }),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
}
