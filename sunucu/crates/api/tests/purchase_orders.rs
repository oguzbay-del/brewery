//! Endpoint tests of the purchase orders (PS2, #2265). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, patch, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::Reply;
use uuid::Uuid;

const BUYER: &[&str] = &[
    "purchasing.view",
    "purchasing.manage",
    "purchasing.approve",
    "cost.view",
    "workspace.manage",
];

async fn buying_world(pool: &PgPool) -> World {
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
    w.auth.add(w.other, w.ws, BUYER);
    w
}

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

async fn supplier(w: &World, code: &str) -> String {
    let body = created(
        w,
        "/trade/suppliers",
        json!({"code": code, "legal_name": code, "currency": "GBP"}),
    )
    .await;
    body["id"].as_str().unwrap().to_owned()
}

fn order_body(supplier: &str) -> Value {
    json!({"supplier_id": supplier, "currency": "GBP", "order_date": "2027-01-05",
           "lines": [{"description": "Pale malt", "quantity": 10.0, "unit": "bag",
                      "unit_price": 25.0, "tax_rate": 20.0}]})
}

/// One step on the current version of the order.
async fn step(w: &World, user: Uuid, id: &str, tail: &str, body: Value) -> Reply {
    let path = format!("/trade/purchase-orders/{id}");
    let etag = get(w, &path).await.header("etag").to_owned();
    call_as(
        w,
        user,
        "POST",
        &format!("{path}/{tail}"),
        Some(body),
        &[("if-match", &etag)],
    )
    .await
}

#[sqlx::test(migrations = "../../migrations")]
async fn totals_numbers_and_edit_of_a_draft(pool: PgPool) {
    let w = buying_world(&pool).await;
    let s = supplier(&w, "S-1").await;
    let first = created(&w, "/trade/purchase-orders", order_body(&s)).await;
    assert_eq!(first["order_number"], "SA-2027-00001");
    assert_eq!(first["subtotal"], 250.0);
    assert_eq!(first["tax_total"], 50.0);
    assert_eq!(first["total_amount"], 300.0);
    assert_eq!(first["status"], "draft");
    let second = created(&w, "/trade/purchase-orders", order_body(&s)).await;
    assert_eq!(second["order_number"], "SA-2027-00002");

    let path = format!("/trade/purchase-orders/{}", first["id"].as_str().unwrap());
    let etag = get(&w, &path).await.header("etag").to_owned();
    let r = patch(
        &w,
        &path,
        json!({"lines": [{"description": "Hops", "quantity": 2.5, "unit": "kg",
                          "unit_price": 10.0, "discount_pct": 10.0}]}),
        &etag,
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["total_amount"], 22.5);
    assert_eq!(r.body["lines"].as_array().unwrap().len(), 1);

    let r = post(
        &w,
        "/trade/purchase-orders",
        json!({"supplier_id": s, "currency": "GBP", "lines": []}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn approval_by_limit_and_by_a_second_person(pool: PgPool) {
    let w = buying_world(&pool).await;
    let s = supplier(&w, "S-1").await;

    // No settings: every order needs approval.
    let o = created(&w, "/trade/purchase-orders", order_body(&s)).await;
    let id = o["id"].as_str().unwrap();
    let r = step(&w, w.admin, id, "status", json!({"action": "submit"})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "pending_approval");
    assert_eq!(r.body["approval_level"], "manager");
    let r = step(&w, w.other, id, "decision", json!({"decision": "reject"})).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let r = step(&w, w.other, id, "decision", json!({"decision": "approve"})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "approved");
    assert_eq!(r.body["approved_by"], w.other.to_string());
    let r = step(&w, w.admin, id, "status", json!({"action": "send"})).await;
    assert_eq!(r.body["status"], "sent", "{}", r.body);
    let r = step(
        &w,
        w.admin,
        id,
        "status",
        json!({"action": "confirm", "confirmed_date": "2027-01-12"}),
    )
    .await;
    assert_eq!(r.body["status"], "confirmed", "{}", r.body);

    // A change after approval goes back to draft and keeps the old version.
    let r = step(
        &w,
        w.admin,
        id,
        "status",
        json!({"action": "revise", "reason": "more malt"}),
    )
    .await;
    assert_eq!(r.body["status"], "draft", "{}", r.body);
    assert_eq!(r.body["approved_by"], Value::Null);
    let revisions: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM purchase_order_revisions WHERE order_id = $1::uuid",
    )
    .bind(id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(revisions, 1);

    // Under the limit no approval is needed.
    created(
        &w,
        "/trade/purchase-approval-settings",
        json!({"base_currency": "GBP", "auto_approve_limit": 500.0}),
    )
    .await;
    let r = step(&w, w.admin, id, "status", json!({"action": "submit"})).await;
    assert_eq!(r.body["status"], "approved", "{}", r.body);
    assert_eq!(r.body["approval_level"], "none");
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_own_order_needs_a_reason_and_no_other_approver(pool: PgPool) {
    let w = buying_world(&pool).await;
    let s = supplier(&w, "S-1").await;
    let o = created(&w, "/trade/purchase-orders", order_body(&s)).await;
    let id = o["id"].as_str().unwrap();
    step(&w, w.admin, id, "status", json!({"action": "submit"})).await;
    let r = step(&w, w.admin, id, "decision", json!({"decision": "approve"})).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let r = step(
        &w,
        w.admin,
        id,
        "decision",
        json!({"decision": "reject", "reason": "no"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let r = step(
        &w,
        w.admin,
        id,
        "decision",
        json!({"decision": "approve", "reason": "only buyer"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "approved");
}

#[sqlx::test(migrations = "../../migrations")]
async fn steps_suppliers_and_permissions_are_checked(pool: PgPool) {
    let w = buying_world(&pool).await;
    let s = supplier(&w, "S-1").await;
    let o = created(&w, "/trade/purchase-orders", order_body(&s)).await;
    let id = o["id"].as_str().unwrap();
    let r = step(&w, w.admin, id, "status", json!({"action": "send"})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);

    let path = format!("/trade/suppliers/{s}");
    let etag = get(&w, &path).await.header("etag").to_owned();
    patch(&w, &path, json!({"status": "suspended"}), &etag).await;
    let r = post(&w, "/trade/purchase-orders", order_body(&s)).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let r = step(&w, w.admin, id, "status", json!({"action": "submit"})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);

    // Without cost.view no order is visible.
    w.auth.add(w.other, w.ws, &["purchasing.view"]);
    let r = call_as(&w, w.other, "GET", "/trade/purchase-orders", None, &[]).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    let second = buying_world(&pool).await;
    let r = get(&second, &format!("/trade/purchase-orders/{id}")).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn whoever_changed_the_lines_cannot_approve_alone(pool: PgPool) {
    let w = buying_world(&pool).await;
    let s = supplier(&w, "S-1").await;
    let o = created(&w, "/trade/purchase-orders", order_body(&s)).await;
    let id = o["id"].as_str().unwrap();
    let path = format!("/trade/purchase-orders/{id}");
    let etag = get(&w, &path).await.header("etag").to_owned();
    let r = call_as(
        &w,
        w.other,
        "PATCH",
        &path,
        Some(
            json!({"lines": [{"description": "Malt", "quantity": 1000.0, "unit": "bag",
                               "unit_price": 25.0}]}),
        ),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    step(&w, w.admin, id, "status", json!({"action": "submit"})).await;
    let r = step(&w, w.other, id, "decision", json!({"decision": "approve"})).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_buyer_cannot_get_round_the_approval(pool: PgPool) {
    let w = buying_world(&pool).await;
    let s = supplier(&w, "S-1").await;
    created(
        &w,
        "/trade/purchase-approval-settings",
        json!({"base_currency": "GBP", "auto_approve_limit": 500.0}),
    )
    .await;

    // A tiny typed rate does not make a foreign order small.
    let mut body = order_body(&s);
    body["currency"] = json!("EUR");
    body["exchange_rate"] = json!(0.000_001);
    let o = created(&w, "/trade/purchase-orders", body).await;
    let id = o["id"].as_str().unwrap();
    let r = step(&w, w.admin, id, "status", json!({"action": "submit"})).await;
    assert_eq!(r.body["status"], "pending_approval", "{}", r.body);

    // A decision needs the version that the approver saw.
    let key = Uuid::now_v7().to_string();
    let r = call_as(
        &w,
        w.other,
        "POST",
        &format!("/trade/purchase-orders/{id}/decision"),
        Some(json!({"decision": "approve"})),
        &[("idempotency-key", &key)],
    )
    .await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED, "{}", r.body);

    // A buyer who approves cannot change the limit.
    w.auth.add(
        w.other,
        w.ws,
        &[
            "purchasing.view",
            "purchasing.manage",
            "purchasing.approve",
            "cost.view",
        ],
    );
    let key = Uuid::now_v7().to_string();
    let r = call_as(
        &w,
        w.other,
        "POST",
        "/trade/purchase-approval-settings",
        Some(json!({"base_currency": "GBP", "auto_approve_limit": 1e11})),
        &[("idempotency-key", &key)],
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
}
