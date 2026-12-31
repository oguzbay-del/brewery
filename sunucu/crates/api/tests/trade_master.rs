//! Endpoint tests of the trade masters (purchase items, warehouses, finished products).
//! Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, patch, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

const PERMISSIONS: &[&str] = &[
    "purchasing.view",
    "purchasing.manage",
    "warehouse.manage",
    "sales.view",
    "sales.manage",
    "recipe.edit",
];

/// A paid Business workspace. `admin` holds every trade permission, `other` none.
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
    w.auth.add(w.admin, w.ws, PERMISSIONS);
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    w
}

async fn package_type(pool: &PgPool, ws: Uuid) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, kind, name, volume_l)
         VALUES ($1, $2, 'keg', 'Keg 30 L', 30)",
    )
    .bind(id)
    .bind(ws)
    .execute(pool)
    .await
    .unwrap();
    id
}

async fn count(pool: &PgPool, sql: &'static str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(pool).await.unwrap()
}

async fn created(w: &World, path: &str, body: Value) -> Value {
    let r = post(w, path, body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body
}

fn id_of(v: &Value) -> String {
    v["id"].as_str().unwrap().to_owned()
}

fn malt() -> Value {
    json!({"code": "MALT-1", "name": "Pilsner malt", "unit": "kg", "min_stock": 500.0,
        "units": [{"unit": "sack", "factor": 25.0, "is_purchase_default": true},
                  {"unit": "pallet", "factor": 1000.0}]})
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn purchase_item_create_convert_patch_deactivate_and_audit(pool: PgPool) {
    let w = trade_world(&pool).await;
    let item = created(&w, "/purchase-items", malt()).await;
    let id = id_of(&item);
    assert_eq!(item["unit"], "kg");
    assert_eq!(item["is_active"], true);
    assert_eq!(item["units"].as_array().unwrap().len(), 2);

    // 1 pallet = 40 sacks = 1000 kg.
    let path = format!("/purchase-items/{id}/convert?from=pallet&to=sack");
    assert_eq!(get(&w, &path).await.body["result"], 40.0);
    let path = format!("/purchase-items/{id}/convert?from=sack&to=kg&quantity=2");
    assert_eq!(get(&w, &path).await.body["result"], 50.0);
    let bad = get(&w, &format!("/purchase-items/{id}/convert?from=box&to=kg")).await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY);

    let dup = post(
        &w,
        "/purchase-items",
        json!({"code": "malt-1", "name": "x", "unit": "kg"}),
    )
    .await;
    assert_eq!(dup.status, StatusCode::CONFLICT, "{}", dup.body);

    let path = format!("/purchase-items/{id}");
    let etag = get(&w, &path).await.header("etag").to_owned();
    let none = call_as(&w, w.admin, "PATCH", &path, Some(json!({"name": "A"})), &[]).await;
    assert_eq!(none.status, StatusCode::PRECONDITION_REQUIRED);
    let base = patch(&w, &path, json!({"unit": "g"}), &etag).await;
    assert_eq!(
        base.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        base.body
    );
    let code = patch(&w, &path, json!({"code": "NEW"}), &etag).await;
    assert_eq!(code.status, StatusCode::UNPROCESSABLE_ENTITY);
    let ok = patch(
        &w,
        &path,
        json!({"name": "Pale malt", "notes": "private"}),
        &etag,
    )
    .await;
    assert_eq!(ok.status, StatusCode::OK, "{}", ok.body);
    assert_eq!(ok.body["name"], "Pale malt");
    assert_eq!(ok.body["min_stock"], 500.0);
    let stale = patch(&w, &path, json!({"name": "B"}), &etag).await;
    assert_eq!(stale.status, StatusCode::PRECONDITION_FAILED);

    let off = format!("{path}/deactivate");
    let r = call_as(&w, w.admin, "POST", &off, Some(json!({})), &[]).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED);
    let etag = ok.header("etag").to_owned();
    let r = call_as(
        &w,
        w.admin,
        "POST",
        &off,
        Some(json!({"note": "old"})),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["is_active"], false);
    let inactive = get(&w, "/purchase-items?is_active=false").await;
    assert_eq!(inactive.body["items"].as_array().unwrap().len(), 1);
    let active = get(&w, "/purchase-items?is_active=true").await;
    assert_eq!(active.body["items"].as_array().unwrap().len(), 0);

    // One audit row for each successful write; free text stays out.
    let sql = "SELECT count(*) FROM audit_log WHERE record_kind = 'purchase_item'";
    assert_eq!(count(&pool, sql).await, 3);
    let sql = "SELECT count(*) FROM audit_log WHERE new_value::text LIKE '%private%'";
    assert_eq!(count(&pool, sql).await, 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn create_is_idempotent_and_lists_page(pool: PgPool) {
    let w = trade_world(&pool).await;
    let key = Uuid::now_v7().to_string();
    let body = json!({"code": "A", "name": "First", "unit": "kg"});
    let mut ids = Vec::new();
    for _ in 0..2 {
        let r = call_as(
            &w,
            w.admin,
            "POST",
            "/purchase-items",
            Some(body.clone()),
            &[("idempotency-key", &key)],
        )
        .await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
        ids.push(id_of(&r.body));
    }
    assert_eq!(ids[0], ids[1]);
    assert_eq!(count(&pool, "SELECT count(*) FROM purchase_items").await, 1);

    created(
        &w,
        "/purchase-items",
        json!({"code": "B", "name": "Second", "unit": "kg"}),
    )
    .await;
    let first = get(&w, "/purchase-items?limit=1").await;
    assert_eq!(first.body["items"][0]["code"], "A");
    let cursor = first.body["next_cursor"].as_str().unwrap().to_owned();
    let next = get(&w, &format!("/purchase-items?limit=1&cursor={cursor}")).await;
    assert_eq!(next.body["items"][0]["code"], "B");
    assert!(next.body["next_cursor"].is_null());
    let found = get(&w, "/purchase-items?q=seco").await;
    assert_eq!(found.body["items"].as_array().unwrap().len(), 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn one_default_warehouse(pool: PgPool) {
    let w = trade_world(&pool).await;
    let a = created(
        &w,
        "/warehouses",
        json!({"code": "A", "name": "Main", "is_default": true}),
    )
    .await;
    let b = created(
        &w,
        "/warehouses",
        json!({"code": "B", "name": "Cold", "is_default": true}),
    )
    .await;
    assert_eq!(b["is_default"], true);
    let old = get(&w, &format!("/warehouses/{}", id_of(&a))).await;
    assert_eq!(old.body["is_default"], false);

    let path = format!("/warehouses/{}", id_of(&b));
    let etag = get(&w, &path).await.header("etag").to_owned();
    let off = call_as(
        &w,
        w.admin,
        "POST",
        &format!("{path}/deactivate"),
        Some(json!({})),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(off.status, StatusCode::OK, "{}", off.body);
    assert_eq!(off.body["is_default"], false);
    assert_eq!(off.body["is_active"], false);
    let list = get(&w, "/warehouses").await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 2);
    let sql = "SELECT count(*) FROM audit_log WHERE record_kind = 'warehouse'";
    assert_eq!(count(&pool, sql).await, 3);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn finished_product_checks(pool: PgPool) {
    let w = trade_world(&pool).await;
    let pt = package_type(&pool, w.ws).await;
    let card = created(
        &w,
        "/finished-products",
        json!({"sku": "IPA-K30", "name": "IPA keg", "package_type_id": pt,
            "deposit_amount": 30.0, "deposit_currency": "usd"}),
    )
    .await;
    assert_eq!(card["sku"], "IPA-K30");
    assert_eq!(card["package_type"], "Keg 30 L");
    assert_eq!(card["deposit_currency"], "USD");

    for body in [
        json!({"sku": "X", "name": "x", "package_type_id": Uuid::now_v7()}),
        json!({"sku": "X", "name": "x", "package_type_id": pt, "deposit_amount": 1.0}),
        json!({"sku": "X", "name": "x", "package_type_id": pt, "recipe_id": Uuid::now_v7()}),
        json!({"sku": "X", "name": "x", "package_type_id": pt, "shelf_life_days": -1}),
    ] {
        let r = post(&w, "/finished-products", body).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    }

    let path = format!("/finished-products/{}", id_of(&card));
    let etag = get(&w, &path).await.header("etag").to_owned();
    let r = patch(
        &w,
        &path,
        json!({"shelf_life_days": 90, "deposit_amount": null,
        "deposit_currency": null}),
        &etag,
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["shelf_life_days"], 90);
    assert!(r.body["deposit_amount"].is_null());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn permissions_other_workspace_and_home_mode(pool: PgPool) {
    let w = trade_world(&pool).await;
    for path in ["/purchase-items", "/warehouses", "/finished-products"] {
        let r = call_as(&w, w.other, "GET", path, None, &[]).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{path}");
    }
    // View permissions do not write.
    w.auth
        .add(w.other, w.ws, &["purchasing.view", "sales.view"]);
    for (path, body) in [
        ("/purchase-items", malt()),
        ("/warehouses", json!({"code": "A", "name": "A"})),
        (
            "/finished-products",
            json!({"sku": "A", "name": "A", "package_type_id": Uuid::now_v7()}),
        ),
    ] {
        let key = Uuid::now_v7().to_string();
        let r = call_as(
            &w,
            w.other,
            "POST",
            path,
            Some(body),
            &[("idempotency-key", &key)],
        )
        .await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{path} {}", r.body);
    }

    // A record of another workspace does not exist here.
    let other_ws = Uuid::now_v7();
    support::insert_workspace(&pool, other_ws).await;
    let foreign = Uuid::now_v7();
    sqlx::query("INSERT INTO warehouses (id, workspace_id, code, name) VALUES ($1, $2, 'F', 'F')")
        .bind(foreign)
        .bind(other_ws)
        .execute(&pool)
        .await
        .unwrap();
    let r = get(&w, &format!("/warehouses/{foreign}")).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(
        get(&w, "/warehouses").await.body["items"]
            .as_array()
            .unwrap()
            .len(),
        0
    );

    sqlx::query("UPDATE workspaces SET mode = 'home' WHERE id = $1")
        .bind(w.ws)
        .execute(&pool)
        .await
        .unwrap();
    let r = get(&w, "/purchase-items").await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn one_item_for_each_ingredient(pool: PgPool) {
    let w = trade_world(&pool).await;
    let ingredient = created(
        &w,
        "/ingredients",
        json!({"kind": "fermentable", "name": "Pale",
        "detail": {"grain_type": "grain", "yield_pct": 80.0, "color_srm": 2.0}}),
    )
    .await;
    let body =
        json!({"code": "A", "name": "Pale", "unit": "kg", "ingredient_id": ingredient["id"]});
    let item = created(&w, "/purchase-items", body).await;
    assert_eq!(item["ingredient_id"], ingredient["id"]);
    let twice = post(
        &w,
        "/purchase-items",
        json!({"code": "B", "name": "Pale 2", "unit": "kg",
        "ingredient_id": ingredient["id"]}),
    )
    .await;
    assert_eq!(twice.status, StatusCode::CONFLICT, "{}", twice.body);
    let unknown = post(
        &w,
        "/purchase-items",
        json!({"code": "C", "name": "x", "unit": "kg",
        "ingredient_id": Uuid::now_v7()}),
    )
    .await;
    assert_eq!(
        unknown.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        unknown.body
    );
}
