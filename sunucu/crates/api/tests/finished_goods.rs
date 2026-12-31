//! Endpoint tests of finished goods stock (#2268). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;
mod trade;

use axum::http::StatusCode;
use domain::{World, call_as, get, post};
use serde_json::{Value, json};
use sqlx::PgPool;
use trade::{foreign_get, member, post_as, product, run_line, stock_lot, trade_world, warehouse};

async fn set_status(w: &World, lot: &str, status: &str) -> support::Reply {
    let path = format!("/finished-goods/lots/{lot}");
    let version = get(w, &path).await.body["lot"]["version"].clone();
    call_as(
        w,
        w.admin,
        "POST",
        &format!("{path}/status"),
        Some(json!({"status": status, "reason": "test"})),
        &[("if-match", &format!("\"{version}\""))],
    )
    .await
}

fn picks(body: &Value) -> Vec<(String, i64)> {
    body["picks"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| {
            (
                p["lot_id"].as_str().unwrap().to_owned(),
                p["quantity"].as_i64().unwrap(),
            )
        })
        .collect()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn one_lot_per_packaging_line_fefo_order_and_blocked_stock(pool: PgPool) {
    let w = trade_world(&pool).await;
    let (package, product) = product(&w, "KEG-IPA").await;
    let store = warehouse(&w, "MAIN").await;
    let late = stock_lot(&w, package, product, store, 10, "2030-01-01").await;
    let soon = stock_lot(&w, package, product, store, 5, "2029-01-01").await;

    // A second entry for the same packaging run line is refused.
    let line = run_line(&w, package, 20).await;
    let body = json!({"packaging_run_line_id": line, "finished_product_id": product,
        "warehouse_id": store, "quantity": 15});
    let first = post(&w, "/finished-goods/lots", body.clone()).await;
    assert_eq!(first.status, StatusCode::CREATED, "{}", first.body);
    assert_eq!(first.body["status"], "quarantine");
    assert_eq!(first.body["quantity"], 15);
    assert_eq!(first.body["available"], 0);
    assert!(
        first.body["expires_on"].is_string(),
        "shelf life gives the expiry"
    );
    let second = post(&w, "/finished-goods/lots", body).await;
    assert_eq!(second.status, StatusCode::CONFLICT, "{}", second.body);

    let fefo = format!("/finished-goods/fefo?product_id={product}&quantity=8");
    let r = get(&w, &fefo).await;
    assert_eq!(
        picks(&r.body),
        [(soon.clone(), 5), (late.clone(), 3)],
        "{}",
        r.body
    );

    // A blocked lot gives no stock.
    let blocked = set_status(&w, &soon, "blocked").await;
    assert_eq!(blocked.status, StatusCode::OK, "{}", blocked.body);
    assert_eq!(blocked.body["available"], 0);
    let r = get(&w, &fefo).await;
    assert_eq!(picks(&r.body), [(late.clone(), 8)]);
    let stock = get(&w, &format!("/finished-goods/stock?product_id={product}")).await;
    assert_eq!(stock.body["products"][0]["on_hand"], 30, "{}", stock.body);
    assert_eq!(stock.body["products"][0]["available"], 10);

    let none = call_as(
        &w,
        w.admin,
        "POST",
        &format!("/finished-goods/lots/{late}/status"),
        Some(json!({"status": "blocked", "reason": "x"})),
        &[],
    )
    .await;
    assert_eq!(
        none.status,
        StatusCode::PRECONDITION_REQUIRED,
        "{}",
        none.body
    );
    let destroyed = set_status(&w, &soon, "destroyed").await;
    assert_eq!(destroyed.body["quantity"], 0, "{}", destroyed.body);
    assert_eq!(
        set_status(&w, &soon, "sellable").await.status,
        StatusCode::CONFLICT
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn movements_blind_count_trace_and_permissions(pool: PgPool) {
    let w = trade_world(&pool).await;
    let (package, product) = product(&w, "KEG-IPA").await;
    let store = warehouse(&w, "MAIN").await;
    let lot = stock_lot(&w, package, product, store, 10, "2030-01-01").await;
    let path = format!("/finished-goods/lots/{lot}");

    let over = post(
        &w,
        &format!("{path}/movements"),
        json!({"kind": "destroy", "quantity": 11, "reason": "broken"}),
    )
    .await;
    assert_eq!(over.status, StatusCode::CONFLICT, "{}", over.body);
    let broken = post(
        &w,
        &format!("{path}/movements"),
        json!({"kind": "destroy", "quantity": 1, "reason": "broken"}),
    )
    .await;
    assert_eq!(broken.body["quantity"], 9, "{}", broken.body);

    let sheet = get(
        &w,
        &format!("/finished-goods/count-sheet?warehouse_id={store}"),
    )
    .await;
    assert_eq!(
        sheet.body["items"][0]["lot_id"],
        lot.as_str(),
        "{}",
        sheet.body
    );
    assert!(
        sheet.body["items"][0].get("quantity").is_none(),
        "the count is blind"
    );
    let count = post(
        &w,
        "/finished-goods/counts",
        json!({"warehouse_id": store, "lines": [{"lot_id": lot, "counted": 7}]}),
    )
    .await;
    assert_eq!(count.status, StatusCode::CREATED, "{}", count.body);
    assert_eq!(count.body["lines"][0]["difference"], -2);
    let detail = get(&w, &path).await;
    assert_eq!(detail.body["lot"]["quantity"], 7);
    assert_eq!(detail.body["movements"].as_array().unwrap().len(), 3);

    let trace = get(&w, &format!("{path}/trace")).await;
    assert_eq!(trace.status, StatusCode::OK, "{}", trace.body);
    assert!(trace.body["orders"].as_array().unwrap().is_empty());

    let audits: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND record_kind LIKE 'finished%'",
    )
    .bind(w.ws)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(audits, 4, "entry, status, movement and count");

    let viewer = member(&w, &["packaging.view"]).await;
    let read = call_as(&w, viewer, "GET", &path, None, &[]).await;
    assert_eq!(read.status, StatusCode::OK, "{}", read.body);
    let denied = post_as(
        &w,
        viewer,
        &format!("{path}/movements"),
        json!({"kind": "adjust", "quantity": 1, "reason": "x"}),
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    assert_eq!(foreign_get(&w, &path).await.status, StatusCode::NOT_FOUND);
}
