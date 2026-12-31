//! Endpoint tests of the trade master data (PS1, #2263). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, patch, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

const ADMIN: &[&str] = &[
    "purchasing.view",
    "purchasing.manage",
    "sales.view",
    "sales.manage",
    "warehouse.manage",
    "packaging.manage",
];

async fn trade_world(pool: &PgPool) -> World {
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
    w.auth.add(w.admin, w.ws, ADMIN);
    w.auth.add(w.other, w.ws, &["purchasing.view"]);
    w
}

async fn created(w: &World, path: &str, body: Value) -> Value {
    let r = post(w, path, body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body
}

fn names(body: &Value) -> Vec<String> {
    body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["name"].as_str().unwrap().to_owned())
        .collect()
}

#[sqlx::test(migrations = "../../migrations")]
async fn items_create_list_search_and_page(pool: PgPool) {
    let w = trade_world(&pool).await;
    for (code, name) in [
        ("M-2", "Wheat malt"),
        ("M-1", "Pale malt"),
        ("H-1", "Cascade"),
    ] {
        let body = created(
            &w,
            "/trade/purchase-items",
            json!({"code": code, "name": name, "base_unit": "kg"}),
        )
        .await;
        assert_eq!(body["active"], true);
        assert_eq!(body["units"], json!([]));
    }
    let r = get(&w, "/trade/purchase-items?limit=2").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(names(&r.body), ["Cascade", "Pale malt"]);
    let cursor = r.body["next_cursor"].as_str().unwrap();
    let r = get(
        &w,
        &format!("/trade/purchase-items?limit=2&cursor={cursor}"),
    )
    .await;
    assert_eq!(names(&r.body), ["Wheat malt"]);
    assert_eq!(r.body["next_cursor"], Value::Null);
    let r = get(&w, "/trade/purchase-items?q=MALT").await;
    assert_eq!(names(&r.body), ["Pale malt", "Wheat malt"]);
}

#[sqlx::test(migrations = "../../migrations")]
async fn item_units_patch_and_deactivate(pool: PgPool) {
    let w = trade_world(&pool).await;
    let item = created(
        &w,
        "/trade/purchase-items",
        json!({"code": "M-1", "name": "Pale malt", "base_unit": "kg", "min_stock": 50.0,
               "units": [{"unit": "bag", "factor": 25.0, "is_purchase_default": true}]}),
    )
    .await;
    assert_eq!(item["min_stock"], 50.0);
    assert_eq!(item["units"][0]["factor"], 25.0);
    let path = format!("/trade/purchase-items/{}", item["id"].as_str().unwrap());
    let read = get(&w, &path).await;
    let etag = read.header("etag").to_owned();

    let r = patch(
        &w,
        &path,
        json!({"units": [{"unit": "pallet", "factor": 1000.0}], "active": false}),
        &etag,
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["active"], false);
    assert_eq!(r.body["name"], "Pale malt");
    assert_eq!(r.body["units"].as_array().unwrap().len(), 1);
    assert_eq!(r.body["units"][0]["unit"], "pallet");

    let r = get(&w, "/trade/purchase-items?active=true").await;
    assert!(names(&r.body).is_empty(), "{}", r.body);

    assert_eq!(item["version"], 1);
    let r = get(&w, &path).await;
    let etag = r.header("etag").to_owned();
    let r = patch(&w, &path, json!({"id": Uuid::now_v7()}), &etag).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn invalid_and_duplicate_cards_are_refused(pool: PgPool) {
    let w = trade_world(&pool).await;
    let r = post(
        &w,
        "/trade/purchase-items",
        json!({"code": " ", "name": "x", "base_unit": "kg", "min_stock": -1.0,
               "units": [{"unit": "KG", "factor": 0.0}]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let body = json!({"code": "M-1", "name": "Pale malt", "base_unit": "kg"});
    created(&w, "/trade/purchase-items", body.clone()).await;
    let r = post(&w, "/trade/purchase-items", body).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/code");
}

#[sqlx::test(migrations = "../../migrations")]
async fn only_one_warehouse_is_the_default(pool: PgPool) {
    let w = trade_world(&pool).await;
    let first = created(
        &w,
        "/trade/warehouses",
        json!({"code": "A", "name": "Cellar", "is_default": true}),
    )
    .await;
    assert_eq!(first["is_default"], true);
    let second = created(
        &w,
        "/trade/warehouses",
        json!({"code": "B", "name": "Dock", "is_default": true}),
    )
    .await;
    assert_eq!(second["is_default"], true);
    let r = get(
        &w,
        &format!("/trade/warehouses/{}", first["id"].as_str().unwrap()),
    )
    .await;
    assert_eq!(r.body["is_default"], false, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn finished_product_needs_a_package_type_and_a_complete_deposit(pool: PgPool) {
    let w = trade_world(&pool).await;
    let package = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, kind, name, volume_l)
         VALUES ($1, $2, 'keg', 'Keg 30', 30)",
    )
    .bind(package)
    .bind(w.ws)
    .execute(&pool)
    .await
    .unwrap();
    let r = post(
        &w,
        "/trade/finished-products",
        json!({"code": "IPA-K", "name": "IPA keg", "package_type_id": package,
               "deposit_amount": 30.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let card = created(
        &w,
        "/trade/finished-products",
        json!({"code": "IPA-K", "name": "IPA keg", "package_type_id": package,
               "deposit_amount": 30.0, "deposit_currency": "GBP", "shelf_life_days": 90}),
    )
    .await;
    assert_eq!(card["deposit_amount"], 30.0);
    assert_eq!(card["shelf_life_days"], 90);
    let r = post(
        &w,
        "/trade/finished-products",
        json!({"code": "X", "name": "X", "package_type_id": Uuid::now_v7()}),
    )
    .await;
    assert!(r.status.is_client_error(), "{} {}", r.status, r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn permissions_and_workspace_isolation(pool: PgPool) {
    let w = trade_world(&pool).await;
    let item = created(
        &w,
        "/trade/purchase-items",
        json!({"code": "M-1", "name": "Pale malt", "base_unit": "kg"}),
    )
    .await;
    let r = call_as(&w, w.other, "GET", "/trade/purchase-items", None, &[]).await;
    assert_eq!(r.status, StatusCode::OK);
    let key = Uuid::now_v7().to_string();
    let r = call_as(
        &w,
        w.other,
        "POST",
        "/trade/warehouses",
        Some(json!({"code": "A", "name": "A"})),
        &[("idempotency-key", &key)],
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let r = call_as(&w, w.other, "GET", "/trade/finished-products", None, &[]).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    w.auth.add(w.other, w.ws, &["sales.view", "sales.manage"]);
    let key = Uuid::now_v7().to_string();
    let r = call_as(
        &w,
        w.other,
        "POST",
        "/trade/finished-products",
        Some(json!({"code": "S", "name": "S", "package_type_id": Uuid::now_v7()})),
        &[("idempotency-key", &key)],
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let audited: Vec<String> = sqlx::query_scalar(
        "SELECT action FROM audit_log WHERE workspace_id = $1 AND record_id = $2::uuid",
    )
    .bind(w.ws)
    .bind(item["id"].as_str().unwrap())
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(audited, ["record.create"]);

    let second = trade_world(&pool).await;
    let r = get(
        &second,
        &format!("/trade/purchase-items/{}", item["id"].as_str().unwrap()),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    let r = get(&second, "/trade/purchase-items").await;
    assert!(names(&r.body).is_empty(), "{}", r.body);
}
