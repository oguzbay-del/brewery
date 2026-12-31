//! Endpoint tests of packaging work orders and finished lots. Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;
mod trade;

use axum::http::StatusCode;
use domain::{call_as, get, patch, post};
use serde_json::{Value, json};
use sqlx::PgPool;
use trade::{batch, created, id, ok, product, run_line, trade_world, work_order};
use uuid::Uuid;

/// Sets what `container_fill` records on a keg. The route itself cannot run on this base:
/// the `container_status_check` of the later migrations does not allow `filled`.
async fn mark_filled(pool: &PgPool, keg: &str, line: &str) {
    sqlx::query("UPDATE container SET last_fill_line_id = $2::uuid WHERE id = $1::uuid")
        .bind(keg)
        .bind(line)
        .execute(pool)
        .await
        .unwrap();
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_fill_makes_one_lot_and_links_the_filled_kegs(pool: PgPool) {
    let w = trade_world(&pool).await;
    let product = product(&w, "K30").await;
    let batch = batch(&w, &product).await;
    let line = run_line(&w, &product, &batch, 2).await;
    let kegs = created(
        &post(
            &w,
            "/containers",
            json!({"package_type_id": product.package_type_id, "prefix": "KEG-", "count": 3}),
        )
        .await,
    );
    let keg: Vec<String> = kegs["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|k| k["container"]["id"].as_str().unwrap().to_owned())
        .collect();
    mark_filled(&pool, &keg[0], &line).await;
    let order = work_order(&w, &product, json!({"batch_id": batch})).await;
    let fills = format!("/packaging/work-orders/{order}/fills");
    let lot = created(&post(&w, &fills, json!({"packaging_run_line_id": line})).await);
    assert_eq!(lot["quantity"], 2);
    assert_eq!(lot["status"], "quarantine");
    assert!(lot["expires_on"].is_string());
    assert_eq!(lot["containers"].as_array().unwrap().len(), 1);

    // The same run line cannot make a second lot.
    let again = post(&w, &fills, json!({"packaging_run_line_id": line})).await;
    assert_eq!(again.status, StatusCode::CONFLICT, "{}", again.body);
    let lots = ok(&get(&w, "/packaging/lots").await);
    assert_eq!(lots["items"].as_array().unwrap().len(), 1);

    // A keg that was not filled from this line is refused; after its fill it links.
    let links = format!("/packaging/lots/{}/containers", id(&lot));
    let refused = post(&w, &links, json!({"container_ids": [keg[1]]})).await;
    assert_eq!(refused.status, StatusCode::CONFLICT, "{}", refused.body);
    mark_filled(&pool, &keg[1], &line).await;
    let linked = ok(&post(&w, &links, json!({"container_ids": [keg[1]]})).await);
    assert_eq!(linked["containers"].as_array().unwrap().len(), 2);

    let done = ok(&post(
        &w,
        &format!("/packaging/work-orders/{order}/complete"),
        json!({"loss_l": 3.0}),
    )
    .await);
    assert_eq!(done["status"], "done");
    assert_eq!(done["actual_quantity"], 2);
    let r = ok(&get(&w, &format!("/packaging/work-orders/{order}/reconciliation")).await);
    assert_eq!(r["filled_volume_l"], 60.0);
    assert_eq!(r["loss_l"], 3.0);
    assert_eq!(r["difference_l"], Value::Null);
    sqlx::query("UPDATE batches SET actual_volume_l = 70 WHERE id = $1::uuid")
        .bind(&batch)
        .execute(&pool)
        .await
        .unwrap();
    let r = ok(&get(&w, &format!("/packaging/work-orders/{order}/reconciliation")).await);
    assert_eq!(r["difference_l"], 7.0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_wrong_fill_is_reversed_and_not_deleted(pool: PgPool) {
    let w = trade_world(&pool).await;
    let product = product(&w, "K30").await;
    let lot = trade::lot(&w, &product, 4).await;
    let lot_id = id(&lot);
    let reverse = format!("/packaging/lots/{lot_id}/reverse");
    let empty = post(&w, &reverse, json!({"reason": " "})).await;
    assert_eq!(empty.status, StatusCode::UNPROCESSABLE_ENTITY);
    let reversed = ok(&post(&w, &reverse, json!({"reason": "wrong product"})).await);
    assert_eq!(reversed["reversed"], true);
    assert_eq!(reversed["quantity"], 0);
    assert_eq!(reversed["status"], "blocked");
    let again = post(&w, &reverse, json!({"reason": "again"})).await;
    assert_eq!(again.status, StatusCode::CONFLICT, "{}", again.body);
    ok(&get(&w, &format!("/packaging/lots/{lot_id}")).await);
    let movements: Vec<i32> = sqlx::query_scalar(
        "SELECT quantity FROM finished_goods_movements WHERE lot_id = $1::uuid ORDER BY id",
    )
    .bind(&lot_id)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(movements, [4, -4]);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn work_orders_consume_material_check_permissions_and_cancel(pool: PgPool) {
    let w = trade_world(&pool).await;
    let product = product(&w, "K30").await;
    let item = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO purchase_items (id, workspace_id, code, name, base_unit)
         VALUES ($1, $2, 'CAP', 'Keg cap', 'count')",
    )
    .bind(item)
    .bind(w.ws)
    .execute(&pool)
    .await
    .unwrap();
    let ingredient = created(
        &post(
            &w,
            "/ingredients",
            json!({"kind": "fermentable", "name": "Cap stock", "detail":
                {"grain_type": "grain", "yield_pct": 80.0, "color_srm": 2.0}}),
        )
        .await,
    );
    let receipt = created(
        &post(
            &w,
            "/stock/receipts",
            json!({"ingredient_id": ingredient["id"], "quantity": 10.0, "lot_code": "C-1"}),
        )
        .await,
    );
    let order = work_order(
        &w,
        &product,
        json!({"materials": [{"purchase_item_id": item, "quantity": 4, "unit": "count"}]}),
    )
    .await;
    let read = ok(&get(&w, &format!("/packaging/work-orders/{order}")).await);
    let material = id(&read["materials"][0]);
    let consume = format!("/packaging/work-orders/{order}/materials/{material}/consume");
    let lot = receipt["lot"]["id"].clone();
    let short = post(&w, &consume, json!({"stock_lot_id": lot, "quantity": 11})).await;
    assert_eq!(short.status, StatusCode::CONFLICT, "{}", short.body);
    let used = ok(&post(&w, &consume, json!({"stock_lot_id": lot, "quantity": 4})).await);
    assert_eq!(used["materials"][0]["consumed_quantity"], 4.0);
    let left: f64 = sqlx::query_scalar("SELECT quantity FROM stock_lots WHERE id = $1::uuid")
        .bind(lot.as_str().unwrap())
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!((left - 6.0).abs() < 1e-9);

    // Product catalog update needs the current version.
    let path = format!("/packaging/products/{}", product.id);
    let stale = patch(&w, &path, json!({"tax_group": "beer"}), "\"99\"").await;
    assert_eq!(stale.status, StatusCode::PRECONDITION_FAILED, "{}", stale.body);
    let changed = ok(&patch(&w, &path, json!({"tax_group": "beer"}), "\"1\"").await);
    assert_eq!(changed["tax_group"], "beer");
    let list = ok(&get(&w, "/packaging/products?q=k30").await);
    assert_eq!(list["items"].as_array().unwrap().len(), 1);

    let denied = call_as(&w, w.other, "GET", "/packaging/work-orders", None, &[]).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let denied = call_as(
        &w,
        w.other,
        "POST",
        &format!("/packaging/work-orders/{order}/cancel"),
        None,
        &[("idempotency-key", "denied")],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let missing = get(&w, &format!("/packaging/work-orders/{}", Uuid::now_v7())).await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
    let cancelled = ok(&call_as(
        &w,
        w.admin,
        "POST",
        &format!("/packaging/work-orders/{order}/cancel"),
        None,
        &[("idempotency-key", "cancel")],
    )
    .await);
    assert_eq!(cancelled["status"], "cancelled");
    let list = ok(&get(&w, "/packaging/work-orders?status=cancelled").await);
    assert_eq!(list["items"].as_array().unwrap().len(), 1);
}
