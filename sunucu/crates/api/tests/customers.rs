//! Endpoint tests of customers and price lists (#2267). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;
mod trade;

use axum::http::StatusCode;
use domain::{call_as, get, patch, post};
use serde_json::json;
use sqlx::PgPool;
use trade::{customer, foreign_get, id, member, post_as, price_list, product, trade_world};

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn customer_crud_tax_number_block_and_permissions(pool: PgPool) {
    let w = trade_world(&pool).await;
    let body = json!({"code": "BAR-1", "name": "Harbor Bar", "tax_number": "tr111",
        "payment_term_days": 30});
    let first = call_as(
        &w,
        w.admin,
        "POST",
        "/customers",
        Some(body.clone()),
        &[("idempotency-key", "k1")],
    )
    .await;
    assert_eq!(first.status, StatusCode::CREATED, "{}", first.body);
    let again = call_as(
        &w,
        w.admin,
        "POST",
        "/customers",
        Some(body),
        &[("idempotency-key", "k1")],
    )
    .await;
    assert_eq!(again.body["id"], first.body["id"]);
    let path = format!("/customers/{}", id(&first));

    // The tax number is unique in the workspace, on create and on change.
    let dup = post(
        &w,
        "/customers",
        json!({"code": "BAR-2", "name": "B", "tax_number": " TR111 "}),
    )
    .await;
    assert_eq!(dup.status, StatusCode::CONFLICT, "{}", dup.body);
    let second = customer(&w, "BAR-3").await;
    let dup = patch(
        &w,
        &format!("/customers/{second}"),
        json!({"tax_number": "Tr111"}),
        "\"1\"",
    )
    .await;
    assert_eq!(dup.status, StatusCode::CONFLICT, "{}", dup.body);

    // If-Match is required and checked.
    let none = call_as(&w, w.admin, "PATCH", &path, Some(json!({"name": "X"})), &[]).await;
    assert_eq!(
        none.status,
        StatusCode::PRECONDITION_REQUIRED,
        "{}",
        none.body
    );
    let stale = patch(&w, &path, json!({"name": "X"}), "\"9\"").await;
    assert_eq!(
        stale.status,
        StatusCode::PRECONDITION_FAILED,
        "{}",
        stale.body
    );

    // A block needs a reason and sales.approve.
    let no_reason = patch(&w, &path, json!({"status": "sales_blocked"}), "\"1\"").await;
    assert_eq!(
        no_reason.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        no_reason.body
    );
    let field = member(&w, &["sales.view", "sales.manage"]).await;
    let block = json!({"status": "sales_blocked", "blocked_reason": "unpaid"});
    let denied = call_as(
        &w,
        field,
        "PATCH",
        &path,
        Some(block.clone()),
        &[("if-match", "\"1\"")],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
    let blocked = patch(&w, &path, block, "\"1\"").await;
    assert_eq!(blocked.status, StatusCode::OK, "{}", blocked.body);
    assert_eq!(blocked.body["blocked_reason"], "unpaid");

    let list = get(&w, "/customers?status=sales_blocked").await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 1);
    let viewer = member(&w, &["sales.view"]).await;
    let denied = post_as(&w, viewer, "/customers", json!({"code": "V", "name": "V"})).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    assert_eq!(foreign_get(&w, &path).await.status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn delivery_points_and_expired_licence_flag(pool: PgPool) {
    let w = trade_world(&pool).await;
    let customer = customer(&w, "BAR-1").await;
    let path = format!("/customers/{customer}");
    let point = post(
        &w,
        &format!("{path}/delivery-points"),
        json!({"code": "A", "name": "Back door", "is_default": true, "entry_note": "ring",
            "windows": [{"day_of_week": 2, "open_time": "09:00", "close_time": "11:30"}]}),
    )
    .await;
    assert_eq!(point.status, StatusCode::CREATED, "{}", point.body);
    let bad = post(
        &w,
        &format!("{path}/delivery-points"),
        json!({"code": "B", "name": "B",
            "windows": [{"day_of_week": 2, "open_time": "12:00", "close_time": "11:00"}]}),
    )
    .await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", bad.body);
    let changed = patch(
        &w,
        &format!("{path}/delivery-points/{}", id(&point)),
        json!({"active": false, "windows": []}),
        "\"1\"",
    )
    .await;
    assert_eq!(changed.status, StatusCode::OK, "{}", changed.body);
    assert_eq!(changed.body["active"], false);
    assert!(changed.body["windows"].as_array().unwrap().is_empty());

    assert_eq!(
        get(&w, &path).await.body["customer"]["licence_status"],
        "none"
    );
    let licence = post(
        &w,
        &format!("{path}/licences"),
        json!({"licence_number": "L-1", "expires_on": "2000-01-01"}),
    )
    .await;
    // The document date of the row defaults to today; the expiry can be in the past.
    assert_eq!(licence.status, StatusCode::CREATED, "{}", licence.body);
    assert_eq!(licence.body["expired"], true);
    let detail = get(&w, &path).await;
    assert_eq!(detail.body["customer"]["licence_status"], "expired");
    assert_eq!(detail.body["delivery_points"].as_array().unwrap().len(), 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn price_tiers_customer_list_and_hidden_prices(pool: PgPool) {
    let w = trade_world(&pool).await;
    let (_, product) = product(&w, "KEG-IPA").await;
    let customer = customer(&w, "BAR-1").await;
    let general = price_list(&w, product).await;
    let quote =
        |q: u32| format!("/price-quote?customer_id={customer}&product_id={product}&quantity={q}");
    assert_eq!(get(&w, &quote(1)).await.body["unit_price"], 100.0);
    let ten = get(&w, &quote(10)).await;
    assert_eq!(ten.body["unit_price"], 80.0, "{}", ten.body);
    assert_eq!(ten.body["discount_limit_pct"], 10.0);

    // A list of the customer wins; it applies only in its period.
    let own = post(
        &w,
        "/price-lists",
        json!({"code": "OWN", "name": "Own", "currency": "USD", "customer_id": customer,
            "valid_from": "2026-01-01", "valid_until": "2026-06-30",
            "items": [{"product_id": product, "unit_price": 70}]}),
    )
    .await;
    assert_eq!(own.status, StatusCode::CREATED, "{}", own.body);
    assert_eq!(
        get(&w, &format!("{}&on=2026-03-01", quote(1))).await.body["unit_price"],
        70.0
    );
    assert_eq!(
        get(&w, &format!("{}&on=2026-08-01", quote(1))).await.body["unit_price"],
        100.0
    );

    let changed = patch(
        &w,
        &format!("/price-lists/{general}"),
        json!({"items": [{"product_id": product, "unit_price": 120}]}),
        "\"1\"",
    )
    .await;
    assert_eq!(changed.status, StatusCode::OK, "{}", changed.body);
    assert_eq!(
        get(&w, &format!("{}&on=2026-08-01", quote(10))).await.body["unit_price"],
        120.0
    );

    // Without cost.view there is no price in any answer.
    let driver = member(&w, &["sales.view"]).await;
    let list = call_as(
        &w,
        driver,
        "GET",
        &format!("/price-lists/{general}"),
        None,
        &[],
    )
    .await;
    assert_eq!(list.status, StatusCode::OK, "{}", list.body);
    assert!(
        list.body["items"][0].get("unit_price").is_none(),
        "{}",
        list.body
    );
    let denied = call_as(&w, driver, "GET", &quote(1), None, &[]).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let field = member(&w, &["sales.view", "sales.manage", "cost.view"]).await;
    let denied = post_as(
        &w,
        field,
        "/price-lists",
        json!({"code": "F", "name": "F", "currency": "USD", "valid_from": "2026-01-01",
            "items": [{"product_id": product, "unit_price": 1}]}),
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
}
