//! Endpoint tests of the approval box and of the search over the purchasing and sales records
//! (#2280). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, world};
use sqlx::PgPool;
use uuid::Uuid;

async fn run(pool: &PgPool, sql: &'static str, ids: &[Uuid]) {
    let mut q = sqlx::query(sql);
    for id in ids {
        q = q.bind(*id);
    }
    q.execute(pool).await.expect(sql);
}

/// A business workspace with one record of each kind. The customer belongs to `w.other`.
async fn setup(pool: &PgPool) -> World {
    let w = world(pool).await;
    let ws = w.ws;
    let id = Uuid::now_v7;
    let (supplier, own, foreign, package, keg, store) = (id(), id(), id(), id(), id(), id());
    for (sql, ids) in [
        (
            "UPDATE workspaces SET mode = 'business' WHERE id = $1",
            vec![ws],
        ),
        (
            "INSERT INTO suppliers (id, workspace_id, code, legal_name) \
             VALUES ($1, $2, 'T-1', 'Zenith Malt')",
            vec![supplier, ws],
        ),
        (
            "INSERT INTO purchase_orders (id, workspace_id, order_number, supplier_id, status, \
                 created_by) VALUES ($1, $2, 'SA-2027-00001', $3, 'pending_approval', $4)",
            vec![id(), ws, supplier, w.other],
        ),
        (
            "INSERT INTO customers (id, workspace_id, code, kind, legal_name, sales_rep_id) \
             VALUES ($1, $2, 'C-1', 'bar', 'Zenith IŞIK Bar', $3)",
            vec![own, ws, w.other],
        ),
        (
            "INSERT INTO customers (id, workspace_id, code, kind, legal_name) \
             VALUES ($1, $2, 'C-2', 'bar', 'Zenith Hotel')",
            vec![foreign, ws],
        ),
        (
            "INSERT INTO sales_orders (id, workspace_id, order_number, customer_id, order_date, \
                 currency, status, approval_reasons, created_by) \
             VALUES ($1, $2, 'SS-2027-00001', $3, current_date, 'GBP', 'pending_approval', \
                 '{discount_over_limit}', $4)",
            vec![id(), ws, own, w.other],
        ),
        (
            "INSERT INTO sales_orders (id, workspace_id, order_number, customer_id, order_date, \
                 currency) VALUES ($1, $2, 'SS-2027-00002', $3, current_date, 'GBP')",
            vec![id(), ws, foreign],
        ),
        (
            "INSERT INTO package_types (id, workspace_id, name, kind, volume_l) \
             VALUES ($1, $2, 'Keg 30', 'keg', 30)",
            vec![package, ws],
        ),
        (
            "INSERT INTO container (id, workspace_id, serial_number, package_type_id) \
             VALUES ($1, $2, 'K-1', $3)",
            vec![keg, ws, package],
        ),
        (
            "INSERT INTO container_loss_records (id, workspace_id, container_id, kind, \
                 keg_status, reason) VALUES ($1, $2, $3, 'lost', 'clean', 'Not found')",
            vec![id(), ws, keg],
        ),
        (
            "INSERT INTO warehouses (id, workspace_id, code, name) VALUES ($1, $2, 'M', 'Main')",
            vec![store, ws],
        ),
        (
            "INSERT INTO customer_returns (id, workspace_id, number, customer_id, warehouse_id, \
                 status) VALUES ($1, $2, 'IA-2027-00001', $3, $4, 'expected')",
            vec![id(), ws, foreign, store],
        ),
        (
            "UPDATE customer_returns SET status = 'received', received_at = now() WHERE workspace_id = $1",
            vec![ws],
        ),
        (
            "INSERT INTO shipments (id, workspace_id, number, planned_on, driver_id) \
             VALUES ($1, $2, 'SE-2027-00001', current_date, $3)",
            vec![id(), ws, w.other],
        ),
        (
            "INSERT INTO shipments (id, workspace_id, number, planned_on) \
             VALUES ($1, $2, 'SE-2027-00002', current_date)",
            vec![id(), ws],
        ),
    ] {
        run(pool, sql, &ids).await;
    }
    w
}

/// The values of `field` in the items that `w.other` gets with `rights`.
async fn items(w: &World, rights: &[&str], path: &str, field: &str) -> Vec<String> {
    w.auth.add(w.other, w.ws, rights);
    let r = call_as(w, w.other, "GET", path, None, &[]).await;
    assert_eq!(r.status, StatusCode::OK, "{path} {}", r.body);
    let mut out: Vec<String> = r.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i[field].as_str().unwrap().to_owned())
        .collect();
    out.sort();
    out
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_box_shows_what_the_caller_can_decide(pool: PgPool) {
    let w = setup(&pool).await;
    let path = "/trade/approvals";
    let all: Vec<&str> = vec![
        "purchasing.view",
        "purchasing.approve",
        "cost.view",
        "sales.view",
        "sales.manage",
        "sales.approve",
        "workspace.manage",
        "field.view",
        "complaints.view",
        "complaints.manage",
        "complaints.return",
    ];
    assert_eq!(
        items(&w, &all, path, "kind").await,
        [
            "customer_return",
            "keg_loss",
            "purchase_order",
            "sales_order"
        ]
    );
    w.auth.add(w.admin, w.ws, &["sales.view", "sales.approve"]);
    let r = get(&w, path).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1, "{}", r.body);
    assert_eq!(r.body["items"][0]["party_name"], "Zenith IŞIK Bar");
    assert_eq!(r.body["items"][0]["reasons"][0], "discount_over_limit");
    assert_eq!(r.body["items"][0]["requested_by"], w.other.to_string());

    // The buyer without the cost right cannot open an order.
    w.auth
        .add(w.other, w.ws, &["purchasing.view", "purchasing.approve"]);
    let r = call_as(&w, w.other, "GET", path, None, &[]).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    // Quality decides returns and reads no customer name without the sales right.
    w.auth.add(
        w.other,
        w.ws,
        &["complaints.view", "complaints.manage", "complaints.return"],
    );
    let r = call_as(&w, w.other, "GET", path, None, &[]).await;
    assert_eq!(r.body["items"][0]["number"], "IA-2027-00001");
    assert!(r.body["items"][0]["party_name"].is_null());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_search_follows_the_rights_and_the_own_records(pool: PgPool) {
    let w = setup(&pool).await;
    let zenith = "/search?q=zenith";
    let office = ["sales.view", "sales.manage", "sales.approve"];
    assert_eq!(
        items(&w, &office, zenith, "title").await,
        ["Zenith Hotel", "Zenith IŞIK Bar"]
    );
    assert_eq!(
        items(&w, &["sales.view", "sales.manage"], zenith, "title").await,
        ["Zenith IŞIK Bar"]
    );
    assert_eq!(
        items(&w, &["purchasing.view"], zenith, "type").await,
        ["supplier"]
    );
    assert!(
        items(&w, &["recipe.view"], zenith, "type").await.is_empty(),
        "a brewer without the sales right finds no customer"
    );
    // A number, a part of it, and the letters I and ı.
    assert_eq!(
        items(&w, &office, "/search?q=SS-2027-00002", "title").await,
        ["SS-2027-00002"]
    );
    assert_eq!(
        items(
            &w,
            &["sales.view", "sales.manage"],
            "/search?q=2027",
            "title"
        )
        .await,
        ["SS-2027-00001"]
    );
    assert_eq!(
        items(&w, &office, "/search?q=%C4%B1%C5%9F%C4%B1k", "title").await,
        ["Zenith IŞIK Bar"]
    );
    // A purchase order shows prices, so it needs `cost.view` too.
    let orders = "/search?q=SA-2027&types=purchase_order";
    assert!(
        items(&w, &["purchasing.view"], orders, "type")
            .await
            .is_empty()
    );
    assert_eq!(
        items(&w, &["purchasing.view", "cost.view"], orders, "title").await,
        ["SA-2027-00001"]
    );
    // A driver finds the own trips and nothing about customers or orders.
    assert_eq!(
        items(
            &w,
            &["sales.view", "delivery.perform"],
            "/search?q=2027",
            "title"
        )
        .await,
        ["SE-2027-00001"]
    );
    w.auth.add(w.other, w.ws, &["checklists.view"]);
    let r = call_as(&w, w.other, "GET", zenith, None, &[]).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);

    // Home has no purchasing and sales records, and the data stays.
    run(
        &pool,
        "UPDATE workspaces SET mode = 'home' WHERE id = $1",
        &[w.ws],
    )
    .await;
    assert!(items(&w, &office, zenith, "type").await.is_empty());
}
