//! Endpoint tests of the kegs at the customers (PS9, #2271). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::Reply;
use uuid::Uuid;

const ADMIN: &[&str] = &[
    "sales.view",
    "sales.manage",
    "sales.approve",
    "delivery.perform",
    "warehouse.manage",
    "workspace.manage",
    "packaging.view",
    "packaging.manage",
    "field.view",
    "container.status",
    "container.manage",
];
const DRIVER: &[&str] = &[
    "sales.view",
    "delivery.perform",
    "field.view",
    "container.status",
];
const FIELD: &[&str] = &["sales.view", "sales.manage", "field.view"];
const OPERATOR: &[&str] = &["field.view", "container.status", "container.manage"];
const VIEWER: &[&str] = &["sales.view", "field.view"];

const OK: StatusCode = StatusCode::OK;
const CREATED: StatusCode = StatusCode::CREATED;
const CONFLICT: StatusCode = StatusCode::CONFLICT;
const INVALID: StatusCode = StatusCode::UNPROCESSABLE_ENTITY;
const FORBIDDEN: StatusCode = StatusCode::FORBIDDEN;

struct Shop {
    w: World,
    pool: PgPool,
    bar: String,
    package: Uuid,
    product: Uuid,
}

/// A bar that buys a keg of 30 l for 100 GBP with a deposit of 30 GBP. The other user drives.
async fn shop(pool: &PgPool) -> Shop {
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
    for user in [w.admin, w.other] {
        sqlx::query(
            "INSERT INTO workspace_members (id, workspace_id, user_id) VALUES ($1, $2, $3)",
        )
        .bind(Uuid::now_v7())
        .bind(w.ws)
        .bind(user)
        .execute(pool)
        .await
        .unwrap();
    }
    w.auth.add(w.admin, w.ws, ADMIN);
    w.auth.add(w.other, w.ws, DRIVER);
    let mut s = Shop {
        w,
        pool: pool.clone(),
        bar: String::new(),
        package: Uuid::now_v7(),
        product: Uuid::now_v7(),
    };
    s.sql(
        "INSERT INTO package_types (id, workspace_id, name, kind, volume_l) \
         VALUES ($1, $2, 'Keg 30', 'keg', 30)",
        &[s.package, s.w.ws],
    )
    .await;
    s.sql(
        "INSERT INTO finished_products (id, workspace_id, code, name, package_type_id, \
             deposit_amount, deposit_currency) VALUES ($1, $2, 'KEG', 'Pale keg', $3, 30, 'GBP')",
        &[s.product, s.w.ws, s.package],
    )
    .await;
    s.bar = s.customer("C-1", json!({})).await;
    s.ok(
        "POST",
        "/trade/price-lists",
        json!({"code": "ALL", "name": "All", "currency": "GBP", "valid_from": "2026-01-01",
               "max_discount_pct": 5, "items": [{"product_id": s.product, "unit_price": 100}]}),
    )
    .await;
    s
}

impl Shop {
    async fn sql(&self, sql: &'static str, ids: &[Uuid]) {
        let mut q = sqlx::query(sql);
        for id in ids {
            q = q.bind(id);
        }
        q.execute(&self.pool).await.unwrap();
    }

    async fn number(&self, sql: &'static str) -> i64 {
        sqlx::query_scalar(sql).fetch_one(&self.pool).await.unwrap()
    }

    async fn call(&self, user: Uuid, method: &str, path: &str, body: Option<Value>) -> Reply {
        let key = Uuid::now_v7().to_string();
        let mut etag = String::new();
        let record = path
            .strip_suffix("/status")
            .or_else(|| path.strip_suffix("/close"))
            .or_else(|| (method == "PATCH").then_some(path))
            .filter(|p| !p.contains("maintenance"));
        if let Some(record) = record {
            let r = call_as(&self.w, self.w.admin, "GET", record, None, &[]).await;
            r.header("etag").clone_into(&mut etag);
        }
        let mut headers = vec![("idempotency-key", key.as_str())];
        if !etag.is_empty() {
            headers.push(("if-match", etag.as_str()));
        }
        call_as(&self.w, user, method, path, body, &headers).await
    }

    async fn post(&self, path: &str, body: Value) -> Reply {
        self.call(self.w.admin, "POST", path, Some(body)).await
    }

    async fn ok(&self, method: &str, path: &str, body: Value) -> Value {
        let r = self.call(self.w.admin, method, path, Some(body)).await;
        assert!(r.status.is_success(), "{method} {path} {}", r.body);
        r.body
    }

    async fn read(&self, path: &str) -> Value {
        let r = self.call(self.w.admin, "GET", path, None).await;
        assert_eq!(r.status, OK, "{path} {}", r.body);
        r.body
    }

    async fn customer(&self, code: &str, more: Value) -> String {
        let mut body = json!({"code": code, "kind": "bar", "legal_name": format!("Bar {code}"),
                              "status": "active"});
        body.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        id(&self.ok("POST", "/trade/customers", body).await).to_owned()
    }

    /// A sellable lot of `quantity` kegs; the first ones have the given serial numbers.
    async fn lot(&self, code: &str, quantity: i32, serials: &[&str]) -> (Uuid, Vec<String>) {
        let [recipe, version, batch, run, line, lot] = [(); 6].map(|()| Uuid::now_v7());
        let (ws, package) = (self.w.ws, self.package);
        self.sql(
            "INSERT INTO recipes (id, workspace_id, name) VALUES ($1, $2, 'Pale')",
            &[recipe, ws],
        )
        .await;
        self.sql(
            "INSERT INTO recipe_versions (id, workspace_id, recipe_id, number, status, \
                 approved_at, approved_by, batch_volume_l, efficiency_pct) \
             VALUES ($1, $2, $3, 1, 'approved', now(), $4, 120, 72)",
            &[version, ws, recipe, self.w.admin],
        )
        .await;
        self.sql(
            "INSERT INTO batches (id, workspace_id, code, recipe_version_id) \
             VALUES ($1, $2, $1::text, $3)",
            &[batch, ws, version],
        )
        .await;
        self.sql(
            "INSERT INTO packaging_runs (id, workspace_id, batch_id, package_type_id) \
             VALUES ($1, $2, $3, $4)",
            &[run, ws, batch, package],
        )
        .await;
        self.sql(
            "INSERT INTO packaging_run_lines (id, workspace_id, run_id, batch_id, \
                 package_type_id, quantity, volume_l, lot_code) \
             VALUES ($1, $2, $3, $4, $5, 100, 3000, 'L')",
            &[line, ws, run, batch, package],
        )
        .await;
        sqlx::query(
            "INSERT INTO finished_goods_lots (id, workspace_id, packaging_run_line_id, \
                 finished_product_id, lot_code, status, expires_on) \
             VALUES ($1, $2, $3, $4, $5, 'sellable', current_date + 60)",
        )
        .bind(lot)
        .bind(ws)
        .bind(line)
        .bind(self.product)
        .bind(code)
        .execute(&self.pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO finished_goods_movements (id, workspace_id, lot_id, kind, quantity) \
             VALUES ($1, $2, $3, 'produce', $4)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(lot)
        .bind(quantity)
        .execute(&self.pool)
        .await
        .unwrap();
        let kegs = self.kegs(serials).await;
        self.ok(
            "POST",
            "/containers/fill",
            json!({"packaging_run_line_id": line, "container_ids": kegs}),
        )
        .await;
        (lot, kegs)
    }

    /// New clean kegs.
    async fn kegs(&self, serials: &[&str]) -> Vec<String> {
        let body = json!({"package_type_id": self.package, "serial_numbers": serials});
        let row = self.ok("POST", "/containers", body).await;
        row["items"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| id(&c["container"]).to_owned())
            .collect()
    }

    async fn status(&self, keg: &str) -> Value {
        self.read(&format!("/containers/{keg}")).await["container"]["status"].clone()
    }

    async fn order(&self, customer: &str, quantity: i32) -> Value {
        let body = json!({"customer_id": customer, "on_shortage": "backorder",
            "lines": [{"product_id": self.product, "quantity": quantity, "tax_rate": 20}]});
        let row = self.ok("POST", "/trade/sales-orders", body).await;
        let path = format!("/trade/sales-orders/{}/status", id(&row));
        self.ok("POST", &path, json!({"action": "submit"})).await
    }

    /// A trip of the driver with the packages of the lot, and the path of its stop.
    async fn trip(&self, customer: &str, lot: Uuid, quantity: i32) -> Trip {
        let order = self.order(customer, quantity).await;
        assert_eq!(order["status"], "approved", "{order}");
        let plate = &Uuid::now_v7().to_string()[24..];
        let van = self
            .ok("POST", "/trade/vehicles", json!({"plate": plate}))
            .await;
        let row = self
            .ok(
                "POST",
                "/trade/shipments",
                json!({"planned_on": "2027-01-12", "vehicle_id": van["id"],
                       "driver_id": self.w.other, "order_ids": [order["id"]]}),
            )
            .await;
        let path = format!("/trade/shipments/{}", id(&row));
        let stop = format!("{path}/stops/{}", id(&row["stops"][0]));
        self.step(&path, "load").await;
        let body = json!({"lot_id": lot, "quantity": quantity});
        let row = self.ok("POST", &format!("{stop}/loads"), body).await;
        let line = id(&row["stops"][0]["loads"][0]).to_owned();
        Trip { path, stop, line }
    }

    async fn step(&self, trip: &str, action: &str) -> Value {
        let body = json!({"action": action, "reason": "because"});
        self.ok("POST", &format!("{trip}/status"), body).await
    }

    async fn scan(&self, trip: &Trip, keg: &str) -> Reply {
        let path = format!("{}/kegs", trip.stop);
        self.post(&path, json!({"container_id": keg})).await
    }

    /// Delivers one keg after the other of `kegs`, each on its own package.
    async fn sent(&self, code: &str, customer: &str, serial: &str) -> String {
        let (lot, kegs) = self.lot(code, 1, &[serial]).await;
        let trip = self.trip(customer, lot, 1).await;
        assert_eq!(self.scan(&trip, &kegs[0]).await.status, CREATED);
        self.step(&trip.path, "depart").await;
        let r = self.deliver(&trip, trip.delivery(1, &json!({}))).await;
        assert_eq!(r.status, CREATED, "{}", r.body);
        kegs[0].clone()
    }

    async fn deliver(&self, trip: &Trip, body: Value) -> Reply {
        let path = format!("{}/delivery", trip.stop);
        self.call(self.w.other, "POST", &path, Some(body)).await
    }

    async fn close(&self, trip: &Trip, body: Value) -> Reply {
        self.step(&trip.path, "return").await;
        self.post(&format!("{}/close", trip.path), body).await
    }

    async fn ledger(&self) -> (i64, i64) {
        sqlx::query_as(
            "SELECT count(*) FILTER (WHERE direction = 'debit'), \
                 count(*) FILTER (WHERE direction = 'credit') FROM customer_deposit_ledger",
        )
        .fetch_one(&self.pool)
        .await
        .unwrap()
    }

    /// Moves the start of every stay into the past.
    async fn age(&self, keg: &str, days: i32) {
        sqlx::query(
            "UPDATE customer_container_positions SET delivered_at = now() - make_interval(days => $2) \
             WHERE container_id = $1::uuid",
        )
        .bind(keg)
        .bind(days)
        .execute(&self.pool)
        .await
        .unwrap();
    }
}

struct Trip {
    path: String,
    stop: String,
    line: String,
}

impl Trip {
    fn delivery(&self, quantity: i32, more: &Value) -> Value {
        let mut body = json!({"client_delivery_id": Uuid::now_v7(), "receiver_name": "Ann Bar",
            "reason_code": "refused", "lines": [{"load_line_id": self.line, "quantity": quantity}]});
        body.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        body
    }

    fn returned(&self, quantity: i32) -> Value {
        json!([{"load_line_id": self.line, "quantity": quantity}])
    }
}

fn id(v: &Value) -> &str {
    v["id"].as_str().unwrap()
}

fn problem(r: &Reply, status: StatusCode, field: &str, code: &str) {
    assert_eq!(r.status, status, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], field, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], code, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_keg_goes_to_the_bar_and_comes_back_and_a_retry_books_one_time(pool: PgPool) {
    let s = shop(&pool).await;
    let (lot, kegs) = s.lot("A", 3, &["K-1", "K-2", "K-3"]).await;
    let trip = s.trip(&s.bar, lot, 3).await;
    // Every keg of the lot leaves, so every keg needs a scan.
    assert_eq!(s.scan(&trip, &kegs[0]).await.status, CREATED);
    assert_eq!(s.scan(&trip, &kegs[1]).await.status, CREATED);
    assert_eq!(s.scan(&trip, &kegs[1]).await.status, OK);
    let body = json!({"action": "depart"});
    let r = s.post(&format!("{}/status", trip.path), body).await;
    problem(&r, CONFLICT, "/stops/0", "kegs_not_scanned");
    assert_eq!(s.status(&kegs[0]).await, "allocated");
    assert_eq!(s.scan(&trip, &kegs[2]).await.status, CREATED);
    s.step(&trip.path, "depart").await;
    assert_eq!(s.status(&kegs[0]).await, "on_vehicle");

    // A part of the line needs the kegs.
    let r = s.deliver(&trip, trip.delivery(2, &json!({}))).await;
    problem(&r, CONFLICT, "/kegs", "keg_count_mismatch");
    let two = json!({"kegs": [{"container_id": kegs[0]}, {"container_id": kegs[1]}]});
    let body = trip.delivery(2, &two);
    let r = s.deliver(&trip, body.clone()).await;
    assert_eq!(r.status, CREATED, "{}", r.body);
    assert_eq!(s.deliver(&trip, body.clone()).await.status, OK);
    let mut other = body;
    other["kegs"][1] = json!({"container_id": kegs[2]});
    let r = s.deliver(&trip, other).await;
    problem(&r, CONFLICT, "/client_delivery_id", "already_delivered");
    assert_eq!(s.ledger().await, (2, 0));
    let r = s.close(&trip, json!({"returned": trip.returned(1)})).await;
    assert_eq!(r.status, OK, "{}", r.body);
    assert_eq!(s.status(&kegs[2]).await, "filled");
    assert_eq!(s.status(&kegs[0]).await, "with_customer");

    let rows = s
        .read(&format!("/trade/keg-positions?container_id={}", kegs[0]))
        .await;
    let row = &rows["items"][0];
    assert_eq!(row["customer_name"], "Bar C-1");
    assert_eq!(row["lot_code"], "A");
    assert_eq!(row["days"], 0);
    assert_eq!(row["deposit_amount"], 30.0);
    let row = &s.read("/trade/keg-balances").await["items"][0];
    assert_eq!(row["kegs"], 2);
    assert_eq!(
        row["deposits"],
        json!([{"currency": "GBP", "amount": 60.0}])
    );

    // The next delivery takes an empty keg; the last full one stays in the warehouse.
    let trip = s.trip(&s.bar, lot, 1).await;
    s.scan(&trip, &kegs[2]).await;
    s.step(&trip.path, "depart").await;
    let empty = json!({"collected": [{"container_id": kegs[0], "condition": "damaged"}]});
    let body = trip.delivery(1, &empty);
    let r = s.deliver(&trip, body.clone()).await;
    assert_eq!(r.status, CREATED, "{}", r.body);
    assert_eq!(r.body["stops"][0]["collected"][0]["serial_number"], "K-1");
    assert_eq!(s.deliver(&trip, body.clone()).await.status, OK);
    let mut less = body;
    less["collected"] = json!([]);
    assert_eq!(s.deliver(&trip, less).await.status, CONFLICT);
    assert_eq!(s.ledger().await, (3, 1));
    assert_eq!(s.status(&kegs[0]).await, "returning");
    let r = s.close(&trip, json!({})).await;
    assert_eq!(r.status, OK, "{}", r.body);
    assert_eq!(s.status(&kegs[0]).await, "maintenance");

    // The bar brings one keg itself; a second request changes nothing.
    let body = json!({"kegs": [{"container_id": kegs[1]}]});
    assert_eq!(
        s.post("/trade/keg-returns", body.clone()).await.status,
        CREATED
    );
    let r = s.post("/trade/keg-returns", body).await;
    problem(&r, CONFLICT, "/kegs/0", "keg_not_out");
    assert_eq!(s.ledger().await, (3, 2));
    assert_eq!(s.status(&kegs[1]).await, "dirty");
    let row = &s.read("/trade/keg-balances").await["items"][0];
    assert_eq!(row["kegs"], 1);
    assert_eq!(row["deposits"][0]["amount"], 30.0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_wrong_keg_is_refused_and_a_cancelled_trip_frees_its_kegs(pool: PgPool) {
    let s = shop(&pool).await;
    let (lot, kegs) = s.lot("A", 2, &["K-1", "K-2"]).await;
    let (_, others) = s.lot("B", 1, &["K-3"]).await;
    let empty = s.kegs(&["K-4"]).await;
    let trip = s.trip(&s.bar, lot, 1).await;
    let r = s.scan(&trip, &others[0]).await;
    problem(&r, CONFLICT, "/container_id", "lot_not_loaded");
    s.sql(
        "UPDATE finished_goods_lots SET finished_product_id = NULL WHERE lot_code = 'B' \
             AND workspace_id = $1",
        &[s.w.ws],
    )
    .await;
    let r = s.scan(&trip, &others[0]).await;
    problem(&r, CONFLICT, "/container_id", "wrong_product");
    let r = s.scan(&trip, &empty[0]).await;
    problem(&r, CONFLICT, "/container_id", "keg_not_full");
    assert_eq!(s.scan(&trip, &kegs[0]).await.status, CREATED);
    let r = s.scan(&trip, &kegs[1]).await;
    problem(&r, CONFLICT, "/container_id", "more_than_loaded");
    // Only the trip moves the keg now.
    for (path, body) in [
        ("status", json!({"status": "dirty"})),
        ("retire", json!({})),
    ] {
        let r = s
            .post(&format!("/containers/{}/{path}", kegs[0]), body)
            .await;
        problem(&r, CONFLICT, "/status", "keg_in_circulation");
    }
    let path = format!("/containers/{}/status", kegs[1]);
    let r = s.post(&path, json!({"status": "with_customer"})).await;
    problem(&r, INVALID, "/status", "use_keg_tracking");

    let path = format!("{}/kegs/{}", trip.path, kegs[0]);
    let r = s.call(s.w.admin, "DELETE", &path, None).await;
    assert_eq!(r.status, OK, "{}", r.body);
    assert_eq!(s.status(&kegs[0]).await, "filled");
    assert_eq!(s.scan(&trip, &kegs[1]).await.status, CREATED);
    s.step(&trip.path, "cancel").await;
    assert_eq!(s.status(&kegs[1]).await, "filled");
    assert_eq!(s.ledger().await, (0, 0));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_lost_keg_needs_a_manager_and_takes_no_fill(pool: PgPool) {
    let s = shop(&pool).await;
    let (lot, kegs) = s.lot("A", 2, &["K-1", "K-2"]).await;
    let trip = s.trip(&s.bar, lot, 2).await;
    for keg in &kegs {
        s.scan(&trip, keg).await;
    }
    s.step(&trip.path, "depart").await;
    let one = json!({"kegs": [{"container_id": kegs[0]}]});
    let r = s.deliver(&trip, trip.delivery(1, &one)).await;
    assert_eq!(r.status, CREATED, "{}", r.body);
    // The other keg did not come back: the count makes a report.
    let body = json!({"returned": trip.returned(0), "reason": "Fell off"});
    let r = s.close(&trip, body).await;
    assert_eq!(r.status, OK, "{}", r.body);
    let rows = s.read("/trade/keg-losses?status=pending").await;
    let missing = id(&rows["items"][0]).to_owned();
    assert_eq!(rows["items"][0]["container_id"], json!(kegs[1]));
    let decide = |id: &str| format!("/trade/keg-losses/{id}/decision");
    let r = s.post(&decide(&missing), json!({"action": "reject"})).await;
    problem(&r, INVALID, "/note", "required");
    let body = json!({"action": "reject", "note": "It is here"});
    s.ok("POST", &decide(&missing), body.clone()).await;
    let r = s.post(&decide(&missing), body).await;
    problem(&r, CONFLICT, "/status", "already_decided");
    assert_eq!(s.status(&kegs[1]).await, "filled");

    // The driver has no open stop at the bar now.
    let report = json!({"container_id": kegs[0], "kind": "lost", "reason": "The bar closed"});
    let path = "/trade/keg-losses";
    let r = s.call(s.w.other, "POST", path, Some(report.clone())).await;
    problem(&r, INVALID, "/container_id", "reference_not_found");
    s.w.auth.add(s.w.other, s.w.ws, OPERATOR);
    let r = s.call(s.w.other, "POST", path, Some(report.clone())).await;
    assert_eq!(r.status, CREATED, "{}", r.body);
    assert_eq!(r.body["customer_id"], Value::Null);
    let loss = id(&r.body).to_owned();
    let r = s.post(path, report).await;
    problem(&r, CONFLICT, "/container_id", "report_pending");
    assert_eq!(s.status(&kegs[0]).await, "with_customer");
    let approve = json!({"action": "approve"});
    let r = s
        .call(s.w.other, "POST", &decide(&loss), Some(approve.clone()))
        .await;
    assert_eq!(r.status, FORBIDDEN);
    s.ok("POST", &decide(&loss), approve).await;
    assert_eq!(s.status(&kegs[0]).await, "lost");
    // The deposit stays open.
    assert_eq!(s.ledger().await, (1, 0));
    let line: Uuid = sqlx::query_scalar("SELECT id FROM packaging_run_lines LIMIT 1")
        .fetch_one(&pool)
        .await
        .unwrap();
    let fill = json!({"packaging_run_line_id": line, "container_ids": [kegs[0]]});
    let r = s.post("/containers/fill", fill).await;
    problem(&r, CONFLICT, "/container_ids", "not_fillable");

    // The keg is found: the stay ends with a return and the credit.
    let body = json!({"kegs": [{"container_id": kegs[0]}]});
    s.ok("POST", "/trade/keg-returns", body).await;
    assert_eq!(s.ledger().await, (1, 1));
    assert_eq!(s.status(&kegs[0]).await, "dirty");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_keg_in_maintenance_takes_no_fill_and_needs_a_wash(pool: PgPool) {
    let s = shop(&pool).await;
    let keg = s.kegs(&["K-1"]).await.remove(0);
    let (_, _) = s.lot("A", 1, &["K-2"]).await;
    let path = format!("/containers/{keg}");
    let row = s
        .ok(
            "PATCH",
            &path,
            json!({"connection_type": "s", "ownership": "leased", "purchased_on": "2025-02-01"}),
        )
        .await;
    assert_eq!(row["ownership"], "leased");
    let r = s
        .call(s.w.admin, "PATCH", &path, Some(json!({"ownership": "me"})))
        .await;
    problem(&r, INVALID, "/ownership", "invalid_value");

    let body = json!({"kind": "repair", "description": "The valve leaks"});
    s.ok("POST", &format!("{path}/maintenance"), body.clone())
        .await;
    let r = s.post(&format!("{path}/maintenance"), body).await;
    problem(&r, CONFLICT, "/status", "maintenance_open");
    let line: Uuid = sqlx::query_scalar("SELECT id FROM packaging_run_lines LIMIT 1")
        .fetch_one(&pool)
        .await
        .unwrap();
    let fill = json!({"packaging_run_line_id": line, "container_ids": [keg]});
    let r = s.post("/containers/fill", fill.clone()).await;
    problem(&r, CONFLICT, "/container_ids", "not_fillable");
    let body = json!({"result": "New valve"});
    let row = s
        .ok("POST", &format!("{path}/maintenance/close"), body.clone())
        .await;
    assert_eq!(row["result"], "New valve");
    let r = s.post(&format!("{path}/maintenance/close"), body).await;
    problem(&r, CONFLICT, "/status", "no_open_maintenance");
    let r = s.post("/containers/fill", fill.clone()).await;
    problem(&r, CONFLICT, "/container_ids", "not_fillable");
    // The CIP log is the wash record.
    let wash = json!({"target_kind": "container", "target_ids": [keg], "program": "Keg wash",
        "started_at": "2026-12-01T10:00:00Z", "ended_at": "2026-12-01T10:20:00Z",
        "result": "pass"});
    s.ok("POST", "/cip-runs", wash).await;
    s.ok("POST", "/containers/fill", fill).await;
    let rows = s.read(&format!("{path}/maintenance")).await;
    assert_eq!(rows.as_array().unwrap().len(), 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_import_opens_balances_and_the_aging_follows_the_setting(pool: PgPool) {
    let s = shop(&pool).await;
    let csv = "serial_number;package_type;customer_code;delivered_on;deposit_amount;deposit_currency\n\
               K-1;keg 30;C-1;2026-01-01;30;GBP\nK-2;Keg 30;c-1;2026-01-01;;\nK-3;Keg 30;;;;\n";
    let path = "/trade/kegs/import";
    let row = s
        .ok("POST", path, json!({"csv": csv, "dry_run": true}))
        .await;
    assert_eq!(row, json!({"rows": 3, "created": 0}));
    assert_eq!(s.number("SELECT count(*) FROM container").await, 0);
    let bad = csv.replace("K-3;Keg 30;;;;", "K-3;Keg 50;;;;");
    let r = s.post(path, json!({"csv": bad})).await;
    problem(&r, INVALID, "/csv/4/package_type", "reference_not_found");
    s.ok("POST", path, json!({"csv": csv})).await;
    let r = s.post(path, json!({"csv": csv})).await;
    problem(&r, CONFLICT, "/csv/2/serial_number", "already_exists");
    assert_eq!(s.ledger().await, (1, 0));
    let kegs: Vec<Uuid> = sqlx::query_scalar("SELECT id FROM container ORDER BY serial_number")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(s.status(&kegs[2].to_string()).await, "dirty");
    s.age(&kegs[0].to_string(), 30).await;
    s.age(&kegs[1].to_string(), 91).await;
    let counts = |row: &Value| -> Vec<i64> {
        let bands = row["items"][0]["bands"].as_array().unwrap();
        bands.iter().map(|b| b["kegs"].as_i64().unwrap()).collect()
    };
    let row = s.read("/trade/keg-balances").await;
    assert_eq!(counts(&row), [1, 0, 0, 1]);
    assert_eq!(row["items"][0]["oldest_days"], 91);
    let r = s
        .call(
            s.w.admin,
            "PUT",
            "/trade/keg-settings",
            Some(json!({"aging_days": [60, 20]})),
        )
        .await;
    problem(&r, INVALID, "/aging_days", "invalid_value");
    let body = json!({"aging_days": [20, 100]});
    s.ok("PUT", "/trade/keg-settings", body.clone()).await;
    s.ok("PUT", "/trade/keg-settings", body).await;
    let row = s.read("/trade/keg-balances?min_days=91").await;
    assert_eq!(counts(&row), [0, 2, 0]);
    let row = s.read("/trade/keg-balances?min_days=92").await;
    assert_eq!(row["items"], json!([]));
    let row = s.read("/trade/keg-positions?min_days=91").await;
    assert_eq!(row["items"].as_array().unwrap().len(), 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_statement_adds_up(pool: PgPool) {
    let s = shop(&pool).await;
    let first = s.sent("A", &s.bar, "K-1").await;
    s.sent("B", &s.bar, "K-2").await;
    let body = json!({"kegs": [{"container_id": first}]});
    s.ok("POST", "/trade/keg-returns", body).await;
    let path = format!("/trade/customers/{}/keg-statement", s.bar);
    let row = s.read(&path).await;
    for (field, kegs) in [
        ("opening_kegs", 0),
        ("delivered", 2),
        ("returned", 1),
        ("lost", 0),
        ("closing_kegs", 1),
    ] {
        assert_eq!(row[field], kegs, "{field} {row}");
    }
    assert_eq!(row["movements"][2]["deposit_amount"], -30.0);
    assert_eq!(row["kegs"][0]["serial_number"], "K-2");
    assert_eq!(
        row["deposits"],
        json!([{"currency": "GBP", "opening": 0.0, "debit": 60.0, "credit": 30.0,
                "closing": 30.0}])
    );
    let row = s
        .read(&format!("{path}?from=2030-01-01&to=2030-01-31"))
        .await;
    assert_eq!(row["opening_kegs"], 1);
    assert_eq!(row["movements"], json!([]));
    assert_eq!(row["deposits"][0]["opening"], 30.0);
    let r = s
        .call(s.w.admin, "GET", &format!("{path}?from=2020-01-01"), None)
        .await;
    problem(&r, INVALID, "from", "out_of_range");
    for (file, kind) in [("pdf", "application/pdf"), ("xlsx", "spreadsheetml.sheet")] {
        let r = s
            .call(s.w.admin, "GET", &format!("{path}/{file}?lang=tr"), None)
            .await;
        assert_eq!(r.status, OK, "{}", r.body);
        assert!(r.header("content-type").ends_with(kind));
        s.w.auth.add(s.w.other, s.w.ws, VIEWER);
        let r = s
            .call(s.w.other, "GET", &format!("{path}/{file}"), None)
            .await;
        assert_eq!(r.status, FORBIDDEN);
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_order_over_the_keg_limit_needs_an_approval(pool: PgPool) {
    let s = shop(&pool).await;
    let bar = s.customer("C-2", json!({"keg_limit": 2})).await;
    s.sent("A", &bar, "K-1").await;
    assert_eq!(s.order(&bar, 1).await["status"], "approved");
    let row = s.order(&bar, 1).await;
    assert_eq!(row["status"], "pending_approval", "{row}");
    assert_eq!(row["approval_reasons"], json!(["keg_limit"]));
    // Field sales does not raise its own limit.
    s.w.auth.add(s.w.other, s.w.ws, FIELD);
    let path = format!("/trade/customers/{bar}");
    s.ok("PATCH", &path, json!({"sales_rep_id": s.w.other}))
        .await;
    let r = s
        .call(s.w.other, "PATCH", &path, Some(json!({"keg_limit": 50})))
        .await;
    assert_eq!(r.status, FORBIDDEN, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn two_orders_at_one_time_do_not_pass_the_keg_limit(pool: PgPool) {
    let s = shop(&pool).await;
    let bar = s.customer("C-2", json!({"keg_limit": 1})).await;
    let mut drafts = Vec::new();
    for _ in 0..4 {
        let body = json!({"customer_id": bar, "on_shortage": "backorder",
            "lines": [{"product_id": s.product, "quantity": 1, "tax_rate": 20}]});
        let row = s.ok("POST", "/trade/sales-orders", body).await;
        drafts.push(format!("/trade/sales-orders/{}/status", id(&row)));
    }
    let submit = |i: usize| s.ok("POST", &drafts[i], json!({"action": "submit"}));
    let (a, b, c, d) = tokio::join!(submit(0), submit(1), submit(2), submit(3));
    let rows = [a, b, c, d];
    let passed = rows.iter().filter(|r| r["status"] == "approved").count();
    assert_eq!(passed, 1, "{rows:?}");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn each_role_sees_only_its_kegs(pool: PgPool) {
    let s = shop(&pool).await;
    let own = s.customer("C-2", json!({"sales_rep_id": s.w.other})).await;
    let foreign = s.sent("A", &s.bar, "K-1").await;
    let mine = s.sent("B", &own, "K-2").await;
    // The driver has an open trip to the first bar only.
    for trip in s.read("/trade/shipments").await["items"]
        .as_array()
        .unwrap()
    {
        if trip["stops"][0]["customer_id"] == json!(own) {
            let path = format!("/trade/shipments/{}", id(trip));
            s.step(&path, "return").await;
            s.ok("POST", &format!("{path}/close"), json!({})).await;
        }
    }
    let statement = |bar: &str| format!("/trade/customers/{bar}/keg-statement");
    let (gone, no) = (StatusCode::NOT_FOUND, FORBIDDEN);
    // Rights, visible kegs, deposits, names, statement of the first and of the own bar.
    for (rights, kegs, money, names, pages) in [
        (DRIVER, vec![&foreign], false, true, [OK, gone]),
        (FIELD, vec![&mine], true, true, [gone, OK]),
        (VIEWER, vec![&mine, &foreign], false, true, [OK, OK]),
        (OPERATOR, vec![&mine, &foreign], false, false, [no, no]),
    ] {
        s.w.auth.add(s.w.other, s.w.ws, rights);
        let r = s.call(s.w.other, "GET", "/trade/keg-positions", None).await;
        assert_eq!(r.status, OK, "{rights:?} {}", r.body);
        let rows = r.body["items"].as_array().unwrap();
        let seen: Vec<&str> = rows
            .iter()
            .map(|p| p["container_id"].as_str().unwrap())
            .collect();
        assert_eq!(seen, kegs, "{rights:?}");
        for p in rows {
            assert_eq!(p["deposit_amount"].is_number(), money, "{rights:?}");
            assert_eq!(p["customer_name"].is_string(), names, "{rights:?}");
        }
        for (bar, status) in [&s.bar, &own].into_iter().zip(pages) {
            let r = s.call(s.w.other, "GET", &statement(bar), None).await;
            assert_eq!(r.status, status, "{rights:?} {}", r.body);
            if status == OK {
                assert_eq!(r.body["deposits"].is_array(), money, "{rights:?}");
            }
        }
        let r = s.call(s.w.other, "GET", "/trade/keg-balances", None).await;
        assert_eq!(r.status, if names { OK } else { no }, "{rights:?}");
        if names {
            assert_eq!(r.body["items"].as_array().unwrap().len(), kegs.len());
        }
        let body = json!({"kegs": [{"container_id": Uuid::now_v7()}]});
        let r = s
            .call(s.w.other, "POST", "/trade/keg-returns", Some(body))
            .await;
        let books = rights == OPERATOR;
        assert_eq!(r.status, if books { INVALID } else { no }, "{rights:?}");
    }
}
