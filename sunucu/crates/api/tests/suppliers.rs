//! Endpoint tests of the suppliers (PS2, #2264). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, patch, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

const BUYER: &[&str] = &["purchasing.view", "purchasing.manage", "cost.view"];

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
    w.auth.add(w.other, w.ws, &["purchasing.view"]);
    w
}

async fn created(w: &World, path: &str, body: Value) -> Value {
    let r = post(w, path, body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body
}

async fn supplier(w: &World, code: &str, name: &str) -> String {
    let body = created(
        w,
        "/trade/suppliers",
        json!({"code": code, "legal_name": name, "currency": "GBP"}),
    )
    .await;
    body["id"].as_str().unwrap().to_owned()
}

#[sqlx::test(migrations = "../../migrations")]
async fn supplier_with_contacts_is_created_changed_and_filtered(pool: PgPool) {
    let w = buying_world(&pool).await;
    let body = created(
        &w,
        "/trade/suppliers",
        json!({"code": "S-1", "legal_name": "Example Malt", "currency": "GBP",
               "tax_number": "123", "country": "GB",
               "contacts": [{"full_name": "A. Buyer", "is_primary": true}]}),
    )
    .await;
    assert_eq!(body["status"], "candidate");
    assert_eq!(body["version"], 1);
    assert_eq!(body["contacts"][0]["full_name"], "A. Buyer");
    let path = format!("/trade/suppliers/{}", body["id"].as_str().unwrap());
    let etag = get(&w, &path).await.header("etag").to_owned();
    let r = patch(&w, &path, json!({"status": "approved"}), &etag).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "approved");
    assert_eq!(r.body["contacts"].as_array().unwrap().len(), 1);
    let r = get(&w, "/trade/suppliers?status=approved&q=malt").await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1, "{}", r.body);
    let r = get(&w, "/trade/suppliers?status=passive").await;
    assert_eq!(r.body["items"], json!([]));

    let r = post(
        &w,
        "/trade/suppliers",
        json!({"code": "S-2", "legal_name": "Other", "currency": "GBP", "tax_number": "123"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/tax_number");
    let r = post(
        &w,
        "/trade/suppliers",
        json!({"code": "S-3", "legal_name": "Bad", "currency": "pounds", "status": "gone"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn prices_keep_history_and_compare_todays_price(pool: PgPool) {
    let w = buying_world(&pool).await;
    let item = created(
        &w,
        "/trade/purchase-items",
        json!({"code": "M-1", "name": "Pale malt", "base_unit": "kg"}),
    )
    .await;
    let item = item["id"].as_str().unwrap();
    let dear = supplier(&w, "A", "Dear Malt").await;
    let cheap = supplier(&w, "B", "Cheap Malt").await;
    for (who, price, from) in [
        (&dear, 1.5, "2020-01-01"),
        (&dear, 2.0, "2021-01-01"),
        (&cheap, 1.8, "2021-01-01"),
        (&cheap, 0.1, "2999-01-01"),
    ] {
        created(
            &w,
            &format!("/trade/suppliers/{who}/prices"),
            json!({"item_id": item, "price": price, "currency": "GBP", "valid_from": from}),
        )
        .await;
    }
    let r = get(&w, &format!("/trade/suppliers/{dear}/prices")).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 2, "{}", r.body);
    let r = get(&w, &format!("/trade/purchase-items/{item}/prices")).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let prices: Vec<f64> = r
        .body
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["price"].as_f64().unwrap())
        .collect();
    assert_eq!(prices, [1.8, 2.0]);

    // Without cost.view no purchase price leaves the server.
    let r = call_as(
        &w,
        w.other,
        "GET",
        &format!("/trade/purchase-items/{item}/prices"),
        None,
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let r = call_as(
        &w,
        w.other,
        "GET",
        &format!("/trade/suppliers/{dear}/prices"),
        None,
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
}

#[sqlx::test(migrations = "../../migrations")]
async fn expiring_documents_are_listed(pool: PgPool) {
    let w = buying_world(&pool).await;
    let id = supplier(&w, "A", "Example Malt").await;
    for (title, expires) in [("Old", "2020-01-01"), ("Far", "2999-01-01")] {
        created(
            &w,
            &format!("/trade/suppliers/{id}/documents"),
            json!({"kind": "iso_certificate", "title": title, "expires_on": expires}),
        )
        .await;
    }
    let r = get(&w, "/trade/supplier-documents").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body.as_array().unwrap().len(), 1);
    assert_eq!(r.body[0]["title"], "Old");
    let r = get(&w, &format!("/trade/suppliers/{id}/documents")).await;
    assert_eq!(r.body.as_array().unwrap().len(), 2);
}

#[sqlx::test(migrations = "../../migrations")]
async fn another_workspace_sees_no_supplier_data(pool: PgPool) {
    let w = buying_world(&pool).await;
    let id = supplier(&w, "A", "Example Malt").await;
    let second = buying_world(&pool).await;
    for path in [
        format!("/trade/suppliers/{id}"),
        format!("/trade/suppliers/{id}/prices"),
        format!("/trade/suppliers/{id}/documents"),
    ] {
        let r = get(&second, &path).await;
        assert_eq!(r.status, StatusCode::NOT_FOUND, "{path} {}", r.body);
    }
    let r = post(
        &second,
        &format!("/trade/suppliers/{id}/documents"),
        json!({"kind": "other", "title": "x"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}
