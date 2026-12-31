//! Packaging work orders (PS11).

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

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
    order: Value,
    item: String,
}

/// An order for four kegs with eight seals; two seal lots of 5, the second expires first.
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
    w.auth.add(
        w.admin,
        w.ws,
        &[
            "packaging.view",
            "packaging.manage",
            "purchasing.view",
            "purchasing.manage",
        ],
    );
    let ingredient = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO ingredients (id, workspace_id, kind, name, source)
         VALUES ($1, $2, 'fermentable', 'Keg seal', 'user')",
    )
    .bind(ingredient)
    .bind(w.ws)
    .execute(pool)
    .await
    .unwrap();
    for (code, expires) in [("late", "2099-01-01"), ("early", "2098-01-01")] {
        let lot = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO stock_lots (id, workspace_id, ingredient_id, lot_code, unit, expires_on) \
             VALUES ($1, $2, $3, $4, 'count', $5::date)",
        )
        .bind(lot)
        .bind(w.ws)
        .bind(ingredient)
        .bind(code)
        .bind(expires)
        .execute(pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO stock_movements (id, workspace_id, lot_id, kind, quantity) \
             VALUES ($1, $2, $3, 'receive', 5)",
        )
        .bind(Uuid::now_v7())
        .bind(w.ws)
        .bind(lot)
        .execute(pool)
        .await
        .unwrap();
    }
    let package = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, name, kind, volume_l) \
         VALUES ($1, $2, 'Keg 30', 'keg', 30)",
    )
    .bind(package)
    .bind(w.ws)
    .execute(pool)
    .await
    .unwrap();
    let item = created(
        &w,
        "/trade/purchase-items",
        json!({"code": "SEAL", "name": "Keg seal", "base_unit": "count",
               "ingredient_id": ingredient, "units": []}),
    )
    .await["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let product = created(
        &w,
        "/trade/finished-products",
        json!({"code": "PA-30", "name": "Pale 30 l", "package_type_id": package}),
    )
    .await;
    let order = created(
        &w,
        "/trade/packaging-orders",
        json!({"code": "PK-1", "finished_product_id": product["id"], "planned_quantity": 4,
               "materials": [{"purchase_item_id": item, "quantity": 8.0, "unit": "count"}]}),
    )
    .await;
    Setup { w, order, item }
}

impl Setup {
    async fn step(&self, version: &Value, body: Value) -> support::Reply {
        let etag = format!("\"{version}\"");
        call_as(
            &self.w,
            self.w.admin,
            "POST",
            &format!(
                "/trade/packaging-orders/{}/status",
                self.order["id"].as_str().unwrap()
            ),
            Some(body),
            &[("if-match", &etag)],
        )
        .await
    }

    async fn stock(&self, pool: &PgPool) -> Vec<(String, String)> {
        sqlx::query_as(
            "SELECT lot_code, quantity::numeric(19,0)::text FROM stock_lots \
             WHERE workspace_id = $1 ORDER BY lot_code",
        )
        .bind(self.w.ws)
        .fetch_all(pool)
        .await
        .unwrap()
    }
}

fn pair(a: &str, b: &str) -> (String, String) {
    (a.to_owned(), b.to_owned())
}

#[sqlx::test(migrations = "../../migrations")]
async fn completion_takes_the_material_first_expiry_first(pool: PgPool) {
    let s = setup(&pool).await;
    let r = s
        .step(&s.order["version"], json!({"action": "start"}))
        .await;
    assert_eq!(r.body["status"], "in_progress", "{}", r.body);
    let version = r.body["version"].clone();

    // More than the stock: nothing moves and the order stays.
    let r = s
        .step(
            &version,
            json!({"action": "complete", "actual_quantity": 4,
                   "used": [{"purchase_item_id": s.item, "quantity": 11.0}]}),
        )
        .await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(
        s.stock(&pool).await,
        [pair("early", "5"), pair("late", "5")]
    );

    let r = s
        .step(
            &version,
            json!({"action": "complete", "actual_quantity": 4, "loss_l": 2.5}),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "done");
    assert_eq!(r.body["materials"][0]["consumed_quantity"], 8.0);
    assert_eq!(
        s.stock(&pool).await,
        [pair("early", "0"), pair("late", "2")]
    );

    // A finished order takes no more steps.
    let r = s
        .step(&r.body["version"], json!({"action": "cancel"}))
        .await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn bad_units_permissions_and_other_workspaces_are_refused(pool: PgPool) {
    let s = setup(&pool).await;
    let r = post(
        &s.w,
        "/trade/packaging-orders",
        json!({"code": "PK-2", "finished_product_id": s.order["finished_product_id"],
               "planned_quantity": 1,
               "materials": [{"purchase_item_id": s.item, "quantity": 1.0, "unit": "box"}]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let path = format!(
        "/trade/packaging-orders/{}",
        s.order["id"].as_str().unwrap()
    );
    let other = setup(&pool).await;
    let r = get(&other.w, &path).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    s.w.auth.add(s.w.admin, s.w.ws, &["packaging.view"]);
    let r = s
        .step(&s.order["version"], json!({"action": "start"}))
        .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn grams_are_taken_as_kilograms_and_an_expired_lot_stays(pool: PgPool) {
    let s = setup(&pool).await;
    for sql in [
        "UPDATE purchase_items SET base_unit = 'g' WHERE workspace_id = $1",
        "UPDATE packaging_work_order_materials SET unit = 'g', quantity = 4000 \
         WHERE workspace_id = $1",
        "UPDATE stock_lots SET unit = 'kg' WHERE workspace_id = $1",
        "UPDATE stock_lots SET expires_on = '2000-01-01' \
         WHERE workspace_id = $1 AND lot_code = 'early'",
    ] {
        sqlx::query(sql).bind(s.w.ws).execute(&pool).await.unwrap();
    }
    let twice = json!([{"purchase_item_id": s.item, "quantity": 1.0},
                       {"purchase_item_id": s.item, "quantity": 1.0}]);
    let r = s
        .step(
            &s.order["version"],
            json!({"action": "complete", "actual_quantity": 4, "used": twice}),
        )
        .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let r = s
        .step(
            &s.order["version"],
            json!({"action": "complete", "actual_quantity": 4}),
        )
        .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    // 4000 g are 4 kg, all from the lot that has not expired.
    assert_eq!(
        s.stock(&pool).await,
        [pair("early", "5"), pair("late", "1")]
    );
}
