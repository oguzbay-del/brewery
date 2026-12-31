//! Helpers of the customer, finished stock and sales order tests: a paid Business workspace
//! and rows that have no API yet (product, warehouse, packaging run line).

#![allow(clippy::unwrap_used, clippy::expect_used)]
#![allow(dead_code)] // each test binary uses a subset

use axum::{body::Body, http::StatusCode};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    domain::{World, call_as, ipa, post, published_recipe, world},
    support::{Reply, insert_user, insert_workspace, req, send},
};

pub const OFFICE: &[&str] = &[
    "sales.view",
    "sales.manage",
    "sales.approve",
    "cost.view",
    "warehouse.manage",
];

/// A paid Business workspace. `admin` and `other` hold the sales office permissions.
pub async fn trade_world(pool: &PgPool) -> World {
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
    let mut all = OFFICE.to_vec();
    all.extend_from_slice(crate::domain::ALL);
    w.auth.add(w.admin, w.ws, &all);
    w.auth.add(w.other, w.ws, OFFICE);
    w
}

/// A member with exactly these permissions.
pub async fn member(w: &World, permissions: &[&str]) -> Uuid {
    let user = Uuid::now_v7();
    insert_user(&w.pool, user).await;
    w.auth.add(user, w.ws, permissions);
    user
}

/// A request on the same ids as a member of another workspace.
pub async fn foreign_get(w: &World, path: &str) -> Reply {
    let (ws, user) = (Uuid::now_v7(), Uuid::now_v7());
    insert_user(&w.pool, user).await;
    insert_workspace(&w.pool, ws).await;
    w.auth.add(user, ws, OFFICE);
    let request = req("GET", &format!("/v1/workspaces/{ws}{path}"), Some(user))
        .body(Body::empty())
        .unwrap();
    send(&w.app, request).await
}

pub async fn post_as(w: &World, user: Uuid, path: &str, body: Value) -> Reply {
    let key = Uuid::now_v7().to_string();
    call_as(
        w,
        user,
        "POST",
        path,
        Some(body),
        &[("idempotency-key", &key)],
    )
    .await
}

pub fn id(reply: &Reply) -> String {
    reply.body["id"].as_str().unwrap().to_owned()
}

/// A keg package type and a product card with 180 days of shelf life: (package, product).
pub async fn product(w: &World, code: &str) -> (Uuid, Uuid) {
    let (package, product) = (Uuid::now_v7(), Uuid::now_v7());
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, kind, name, volume_l)
         VALUES ($1, $2, 'keg', $3, 30)",
    )
    .bind(package)
    .bind(w.ws)
    .bind(code)
    .execute(&w.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO finished_products (id, workspace_id, code, name, package_type_id,
             shelf_life_days) VALUES ($1, $2, $3, $3, $4, 180)",
    )
    .bind(product)
    .bind(w.ws)
    .bind(code)
    .bind(package)
    .execute(&w.pool)
    .await
    .unwrap();
    (package, product)
}

pub async fn warehouse(w: &World, code: &str) -> Uuid {
    let warehouse = Uuid::now_v7();
    sqlx::query("INSERT INTO warehouses (id, workspace_id, code, name) VALUES ($1, $2, $3, $3)")
        .bind(warehouse)
        .bind(w.ws)
        .bind(code)
        .execute(&w.pool)
        .await
        .unwrap();
    warehouse
}

pub async fn customer(w: &World, code: &str) -> String {
    let r = post(w, "/customers", json!({"code": code, "name": code})).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    id(&r)
}

/// A general USD list: 100 from one pack, 80 from ten packs.
pub async fn price_list(w: &World, product: Uuid) -> String {
    let r = post(
        w,
        "/price-lists",
        json!({"code": format!("L-{product}"), "name": "Standard", "currency": "usd",
            "valid_from": "2026-01-01", "items": [
                {"product_id": product, "unit_price": 100},
                {"product_id": product, "min_quantity": 10, "unit_price": 80}]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    id(&r)
}

/// A packaging run with one line, made by SQL (the fill of a batch).
pub async fn run_line(w: &World, package: Uuid, quantity: i32) -> Uuid {
    let (_, version) = published_recipe(w, ipa()).await;
    let batch = post(w, "/batches", json!({"recipe_version_id": version})).await;
    let batch_id: Uuid = batch.body["id"].as_str().unwrap().parse().unwrap();
    let (run, line) = (Uuid::now_v7(), Uuid::now_v7());
    sqlx::query("INSERT INTO packaging_runs (id, workspace_id) VALUES ($1, $2)")
        .bind(run)
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO packaging_run_lines (id, workspace_id, run_id, batch_id, package_type_id,
             quantity, volume_l, lot_code) VALUES ($1, $2, $3, $4, $5, $6, 30, $7)",
    )
    .bind(line)
    .bind(w.ws)
    .bind(run)
    .bind(batch_id)
    .bind(package)
    .bind(quantity)
    .bind(format!("P-{line}"))
    .execute(&w.pool)
    .await
    .unwrap();
    line
}

/// A sellable lot of `quantity` packs, made over HTTP.
pub async fn stock_lot(
    w: &World,
    package: Uuid,
    product: Uuid,
    warehouse: Uuid,
    quantity: i32,
    expires_on: &str,
) -> String {
    let line = run_line(w, package, quantity).await;
    let r = post(
        w,
        "/finished-goods/lots",
        json!({"packaging_run_line_id": line, "finished_product_id": product,
            "warehouse_id": warehouse, "expires_on": expires_on}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let lot = id(&r);
    let sellable = call_as(
        w,
        w.admin,
        "POST",
        &format!("/finished-goods/lots/{lot}/status"),
        Some(json!({"status": "sellable"})),
        &[("if-match", &format!("\"{}\"", r.body["version"]))],
    )
    .await;
    assert_eq!(sellable.status, StatusCode::OK, "{}", sellable.body);
    lot
}
