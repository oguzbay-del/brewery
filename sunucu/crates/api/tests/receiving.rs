//! Endpoint tests of the goods receipt (PS3, #2266). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

const BUYER: &[&str] = &[
    "purchasing.view",
    "purchasing.manage",
    "purchasing.approve",
    "cost.view",
    "stock.move",
];

async fn created(w: &World, path: &str, body: Value) -> Value {
    let r = post(w, path, body).await;
    assert!(
        r.status == StatusCode::CREATED || r.status == StatusCode::OK,
        "{} {}",
        r.status,
        r.body
    );
    r.body
}

struct Setup {
    w: World,
    order: String,
    line: String,
}

/// An order of 10 bags of 25 kg malt at 30 a bag, approved.
async fn setup(pool: &PgPool) -> Setup {
    let w = world(pool).await;
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(w.ws)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO entitlements (id, workspace_id, feature, source, valid_from, valid_until)
         VALUES ($1, $2, $3, 'promo', now() - interval '1 day', now() + interval '1 day')",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(billing::PAID_FEATURE)
    .execute(pool)
    .await
    .unwrap();
    w.auth.add(w.admin, w.ws, BUYER);
    w.auth
        .add(w.other, w.ws, &["purchasing.view", "stock.move"]);
    let ingredient = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO ingredients (id, workspace_id, kind, name, source)
         VALUES ($1, $2, 'fermentable', 'Pale malt', 'user')",
    )
    .bind(ingredient)
    .bind(w.ws)
    .execute(pool)
    .await
    .unwrap();
    let item = created(
        &w,
        "/trade/purchase-items",
        json!({"code": "M-1", "name": "Pale malt", "base_unit": "kg",
               "ingredient_id": ingredient, "units": [{"unit": "bag", "factor": 25.0}]}),
    )
    .await;
    let supplier = created(
        &w,
        "/trade/suppliers",
        json!({"code": "S-1", "legal_name": "Example Malt", "currency": "GBP"}),
    )
    .await;
    let order = created(
        &w,
        "/trade/purchase-orders",
        json!({"supplier_id": supplier["id"], "currency": "GBP",
               "lines": [{"item_id": item["id"], "quantity": 10.0, "unit": "bag",
                          "unit_price": 30.0}]}),
    )
    .await;
    let id = order["id"].as_str().unwrap().to_owned();
    for (user, tail, body) in [
        (w.admin, "status", json!({"action": "submit"})),
        (
            w.admin,
            "decision",
            json!({"decision": "approve", "reason": "only buyer"}),
        ),
    ] {
        let path = format!("/trade/purchase-orders/{id}");
        let etag = get(&w, &path).await.header("etag").to_owned();
        let r = call_as(
            &w,
            user,
            "POST",
            &format!("{path}/{tail}"),
            Some(body),
            &[("if-match", &etag)],
        )
        .await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    }
    let line = order["lines"][0]["id"].as_str().unwrap().to_owned();
    Setup { w, order: id, line }
}

impl Setup {
    fn receipt(&self, client_id: &str, quantity: f64) -> Value {
        json!({"client_receipt_id": client_id, "order_id": self.order,
               "lines": [{"order_line_id": self.line, "quantity": quantity}]})
    }

    async fn status(&self) -> String {
        let r = get(&self.w, &format!("/trade/purchase-orders/{}", self.order)).await;
        r.body["status"].as_str().unwrap().to_owned()
    }
}

/// Quantity and unit cost of the lot, as text: an exact comparison.
async fn lot(pool: &PgPool, ws: Uuid) -> (String, String) {
    sqlx::query_as(
        "SELECT quantity::numeric(19,4)::text, unit_cost::text FROM stock_lots WHERE workspace_id = $1 AND lot_code LIKE 'SA-%'",
    )
    .bind(ws)
    .fetch_one(pool)
    .await
    .unwrap()
}

#[sqlx::test(migrations = "../../migrations")]
async fn sixty_of_a_hundred_leaves_forty_and_a_repeat_books_once(pool: PgPool) {
    let s = setup(&pool).await;
    let first = created(&s.w, "/trade/receipts", s.receipt("c-1", 6.0)).await;
    assert_eq!(first["lines"][0]["quantity"], 6.0);
    assert_eq!(first["lines"][0]["over_tolerance"], false);
    assert_eq!(s.status().await, "partially_received");
    // 6 bags are 150 kg at 30 / 25 a kg.
    assert_eq!(
        lot(&pool, s.w.ws).await,
        ("150.0000".to_owned(), "1.2000".to_owned())
    );
    let r = get(&s.w, "/trade/receiving/open-orders").await;
    assert_eq!(
        r.body[0]["lines"][0]["received_quantity"], 6.0,
        "{}",
        r.body
    );
    assert!(!r.body.to_string().contains("price"), "{}", r.body);

    // The same client id answers with the first receipt and books nothing.
    let r = post(&s.w, "/trade/receipts", s.receipt("c-1", 6.0)).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["id"], first["id"]);
    assert_eq!(lot(&pool, s.w.ws).await.0, "150.0000");

    created(&s.w, "/trade/receipts", s.receipt("c-2", 4.0)).await;
    assert_eq!(s.status().await, "received");
    let r = get(&s.w, "/trade/receiving/open-orders").await;
    assert_eq!(r.body, json!([]));
    // Much too much is booked and marked.
    let third = created(&s.w, "/trade/receipts", s.receipt("c-3", 1.0)).await;
    assert_eq!(third["lines"][0]["over_tolerance"], true, "{third}");
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_reversal_takes_the_stock_back_once(pool: PgPool) {
    let s = setup(&pool).await;
    let first = created(&s.w, "/trade/receipts", s.receipt("c-1", 6.0)).await;
    let path = format!(
        "/trade/receipts/{}/reversals",
        first["id"].as_str().unwrap()
    );
    let line = first["lines"][0]["id"].clone();
    let r = post(
        &s.w,
        &path,
        json!({"receipt_line_id": line, "quantity": 7.0, "reason": "too many"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let r = post(
        &s.w,
        &path,
        json!({"receipt_line_id": line, "quantity": 6.0, "reason": "wrong goods"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["lines"][0]["reversed_quantity"], 6.0);
    assert_eq!(lot(&pool, s.w.ws).await.0, "0.0000");
    assert_eq!(s.status().await, "sent");
    let r = post(
        &s.w,
        &path,
        json!({"receipt_line_id": line, "quantity": 1.0, "reason": "again"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn permissions_and_other_workspaces_are_refused(pool: PgPool) {
    let s = setup(&pool).await;
    // The warehouse receives without cost.view.
    let key = Uuid::now_v7().to_string();
    let r = call_as(
        &s.w,
        s.w.other,
        "POST",
        "/trade/receipts",
        Some(s.receipt("c-1", 1.0)),
        &[("idempotency-key", &key)],
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let id = r.body["id"].as_str().unwrap().to_owned();
    s.w.auth.add(s.w.other, s.w.ws, &["purchasing.view"]);
    let key = Uuid::now_v7().to_string();
    let r = call_as(
        &s.w,
        s.w.other,
        "POST",
        "/trade/receipts",
        Some(s.receipt("c-2", 1.0)),
        &[("idempotency-key", &key)],
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);

    let second = setup(&pool).await;
    let r = get(&second.w, &format!("/trade/receipts/{id}")).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    let r = post(&second.w, "/trade/receipts", s.receipt("c-9", 1.0)).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_reversal_does_not_open_a_closed_order(pool: PgPool) {
    let s = setup(&pool).await;
    let first = created(&s.w, "/trade/receipts", s.receipt("c-1", 6.0)).await;
    let path = format!("/trade/purchase-orders/{}", s.order);
    let etag = get(&s.w, &path).await.header("etag").to_owned();
    let r = call_as(
        &s.w,
        s.w.admin,
        "POST",
        &format!("{path}/status"),
        Some(json!({"action": "close"})),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(r.body["status"], "closed", "{}", r.body);
    let r = post(
        &s.w,
        &format!(
            "/trade/receipts/{}/reversals",
            first["id"].as_str().unwrap()
        ),
        json!({"receipt_line_id": first["lines"][0]["id"], "quantity": 1.0, "reason": "broken"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(s.status().await, "closed");
    let r = post(&s.w, "/trade/receipts", s.receipt("c-2", 1.0)).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_repeat_with_other_goods_is_refused_and_a_reversal_ends_the_over_flag(pool: PgPool) {
    let s = setup(&pool).await;
    // 12 of 10 is above the tolerance.
    let first = created(&s.w, "/trade/receipts", s.receipt("c-1", 12.0)).await;
    assert_eq!(first["lines"][0]["over_tolerance"], true, "{first}");
    let r = post(&s.w, "/trade/receipts", s.receipt("c-1", 4.0)).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);

    let r = post(
        &s.w,
        &format!(
            "/trade/receipts/{}/reversals",
            first["id"].as_str().unwrap()
        ),
        json!({"receipt_line_id": first["lines"][0]["id"], "quantity": 2.000_01, "reason": "back"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["lines"][0]["over_tolerance"], false, "{}", r.body);
    assert_eq!(lot(&pool, s.w.ws).await.0, "250.0000");

    let list = get(&s.w, &format!("/trade/receipts?order_id={}", s.order))
        .await
        .body;
    assert_eq!(list.as_array().map(Vec::len), Some(1), "{list}");
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_item_in_grams_books_kilograms(pool: PgPool) {
    let s = setup(&pool).await;
    for sql in [
        "UPDATE purchase_items SET base_unit = 'g' WHERE workspace_id = $1",
        "UPDATE purchase_item_units SET factor = 25000 WHERE workspace_id = $1",
    ] {
        sqlx::query(sql).bind(s.w.ws).execute(&pool).await.unwrap();
    }
    created(&s.w, "/trade/receipts", s.receipt("c-1", 2.0)).await;
    assert_eq!(
        lot(&pool, s.w.ws).await,
        ("50.0000".to_owned(), "1.2000".to_owned())
    );
}
