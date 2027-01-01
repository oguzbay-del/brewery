//! Endpoint tests of the accounting export and the trade reports (PS10, #2272). Needs PostgreSQL.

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
    "purchasing.view",
    "cost.view",
    "accounting.export",
];
const DRIVER: &[&str] = &[
    "sales.view",
    "delivery.perform",
    "field.view",
    "container.status",
];
const ACCOUNTING: &[&str] = &[
    "sales.view",
    "purchasing.view",
    "cost.view",
    "reports.export",
    "accounting.export",
];

const OK: StatusCode = StatusCode::OK;
const CREATED: StatusCode = StatusCode::CREATED;
const CONFLICT: StatusCode = StatusCode::CONFLICT;
const INVALID: StatusCode = StatusCode::UNPROCESSABLE_ENTITY;
const FORBIDDEN: StatusCode = StatusCode::FORBIDDEN;
const EXPORTS: &str = "/trade/accounting/exports";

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
            .or_else(|| (method == "PATCH" || method == "PUT").then_some(path))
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

    /// A sellable lot of `quantity` packages.
    async fn lot(&self, code: &str, quantity: i32) -> Uuid {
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
        lot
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

    async fn deliver(&self, trip: &Trip, body: Value) -> Reply {
        let path = format!("{}/delivery", trip.stop);
        self.call(self.w.other, "POST", &path, Some(body)).await
    }

    async fn run(&self, sql: &'static str) {
        sqlx::query(sql).execute(&self.pool).await.unwrap();
    }

    async fn export(&self, kind: &str) -> Value {
        self.ok("POST", EXPORTS, period(kind)).await
    }

    /// The lines of a CSV file without the byte order mark.
    async fn csv(&self, path: &str) -> Vec<String> {
        let r = self.call(self.w.admin, "GET", path, None).await;
        assert_eq!(r.status, OK, "{path} {}", r.body);
        let text = String::from_utf8(r.bytes).unwrap();
        text.strip_prefix('\u{feff}')
            .unwrap()
            .lines()
            .map(str::to_owned)
            .collect()
    }

    /// Delivers `quantity` packages of a new lot today.
    async fn sent(&self, customer: &str, code: &str, quantity: i32) {
        let lot = self.lot(code, 10).await;
        let trip = self.trip(customer, lot, quantity).await;
        self.step(&trip.path, "depart").await;
        let r = self
            .deliver(&trip, trip.delivery(quantity, &json!({})))
            .await;
        assert_eq!(r.status, CREATED, "{}", r.body);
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
}

fn id(v: &Value) -> &str {
    v["id"].as_str().unwrap()
}

fn problem(r: &Reply, status: StatusCode, field: &str, code: &str) {
    assert_eq!(r.status, status, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], field, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], code, "{}", r.body);
}

/// Some days around today.
fn days() -> (String, String) {
    let today = chrono::Utc::now().date_naive();
    let week = chrono::Days::new(7);
    ((today - week).to_string(), (today + week).to_string())
}

fn period(kind: &str) -> Value {
    let today = chrono::Utc::now().date_naive();
    // A test sets one delivery to 2027-01-12.
    let from = today.min(chrono::NaiveDate::from_ymd_opt(2027, 1, 12).unwrap());
    let from = from - chrono::Days::new(1); // the workspace can be behind UTC
    let to = from + chrono::Days::new(366);
    json!({"kind": kind, "from": from, "to": to})
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_delivery_goes_out_once_and_a_change_gives_a_reversal_and_a_new_row(pool: PgPool) {
    let s = shop(&pool).await;
    s.sent(&s.bar, "L-1", 2).await;
    let row = s.export("delivery").await;
    assert_eq!(
        (&row["records"], &row["corrections"]),
        (&json!(1), &json!(0))
    );

    // A second try finds nothing, marks nothing and leaves no export behind.
    let r = s.post(EXPORTS, period("delivery")).await;
    problem(&r, CONFLICT, "/", "nothing_to_export");
    assert_eq!(s.read(EXPORTS).await["items"].as_array().unwrap().len(), 1);
    assert_eq!(
        s.number("SELECT count(*) FROM accounting_export_rows")
            .await,
        1
    );

    let file = format!("{EXPORTS}/{}/file?format=csv", id(&row));
    let lines = s.csv(&file).await;
    assert_eq!(lines.len(), 2);
    assert!(lines[1].starts_with("record,sale,"), "{lines:?}");
    // 2 x 100 GBP and 20 % tax.
    assert!(
        lines[1].contains(",L-1,2,100,0,20,200,40,240,GBP"),
        "{lines:?}"
    );
    assert_eq!(s.csv(&file).await, lines);

    // A new name is no correction; a new quantity is one, also outside the period.
    s.run("UPDATE customers SET legal_name = 'New name'").await;
    let r = s.post(EXPORTS, period("delivery")).await;
    problem(&r, CONFLICT, "/", "nothing_to_export");
    s.run("UPDATE shipment_load_lines SET delivered_quantity = 1")
        .await;
    let old = json!({"kind": "delivery", "from": "2020-01-01", "to": "2020-01-31"});
    let row = s.ok("POST", EXPORTS, old.clone()).await;
    assert_eq!(
        (&row["records"], &row["corrections"]),
        (&json!(0), &json!(2))
    );
    let lines = s
        .csv(&format!("{EXPORTS}/{}/file?format=csv", id(&row)))
        .await;
    assert!(lines[1].starts_with("reversal,"), "{lines:?}");
    assert!(
        lines[1].contains(",-2,100,0,20,-200,-40,-240,GBP"),
        "{lines:?}"
    );
    assert!(lines[2].starts_with("replacement,"), "{lines:?}");
    assert!(lines[2].contains(",1,100,0,20,100,20,120,GBP"), "{lines:?}");
    problem(
        &s.post(EXPORTS, old.clone()).await,
        CONFLICT,
        "/",
        "nothing_to_export",
    );

    // A record that is not a delivery any more is only taken back, and it can return.
    s.run("UPDATE shipment_load_lines SET delivered_quantity = 0")
        .await;
    let row = s.ok("POST", EXPORTS, old).await;
    assert_eq!(row["corrections"], 1);
    s.run("UPDATE shipment_load_lines SET delivered_quantity = 2")
        .await;
    let row = s.export("delivery").await;
    assert_eq!(
        (&row["records"], &row["corrections"]),
        (&json!(0), &json!(1))
    );

    // The deletion of a workspace takes all exports, also those that correct each other.
    s.run("DELETE FROM accounting_export_batches").await;
    assert_eq!(
        s.number("SELECT count(*) FROM accounting_export_rows")
            .await,
        0
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn two_exports_at_the_same_time_mark_a_record_once(pool: PgPool) {
    let s = shop(&pool).await;
    s.sent(&s.bar, "L-1", 1).await;
    let (a, b) = tokio::join!(
        s.post(EXPORTS, period("delivery")),
        s.post(EXPORTS, period("delivery"))
    );
    let mut codes = [a.status, b.status];
    codes.sort();
    assert_eq!(codes, [CREATED, CONFLICT]);
    assert_eq!(
        s.number("SELECT count(*) FROM accounting_export_rows")
            .await,
        1
    );

    // The same key gives the same export again.
    s.sent(&s.bar, "L-2", 1).await;
    let headers = [("idempotency-key", "0192f1c0-7a3b-7000-8000-00000000000a")];
    let body = Some(period("delivery"));
    let a = call_as(&s.w, s.w.admin, "POST", EXPORTS, body.clone(), &headers).await;
    let b = call_as(&s.w, s.w.admin, "POST", EXPORTS, body, &headers).await;
    assert_eq!((a.status, b.status), (CREATED, CREATED), "{}", a.body);
    assert_eq!(id(&a.body), id(&b.body));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_filters_of_an_export_hold_back_the_other_records(pool: PgPool) {
    let s = shop(&pool).await;
    let other = s.customer("C-2", json!({})).await;
    s.sent(&s.bar, "L-1", 1).await;
    s.sent(&other, "L-2", 1).await;
    let mut body = period("delivery");
    body["customer_id"] = json!(other);
    let row = s.ok("POST", EXPORTS, body.clone()).await;
    assert_eq!(
        (&row["records"], &row["party_name"]),
        (&json!(1), &json!("Bar C-2"))
    );
    assert_eq!(s.export("delivery").await["records"], 1);

    body["customer_id"] = json!(Uuid::now_v7());
    problem(
        &s.post(EXPORTS, body).await,
        INVALID,
        "/customer_id",
        "reference_not_found",
    );
    let mut body = period("purchase");
    body["customer_id"] = json!(other);
    problem(
        &s.post(EXPORTS, body).await,
        INVALID,
        "/customer_id",
        "not_allowed",
    );
    let body = json!({"kind": "delivery", "from": "2027-01-02", "to": "2027-01-01"});
    problem(&s.post(EXPORTS, body).await, INVALID, "/to", "out_of_range");
    let body = json!({"kind": "invoice", "from": "2027-01-01", "to": "2027-01-01"});
    problem(
        &s.post(EXPORTS, body).await,
        INVALID,
        "/kind",
        "invalid_value",
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn returns_credits_deposits_and_purchases_have_their_own_exports(pool: PgPool) {
    let s = shop(&pool).await;
    let ws = s.w.ws;
    let customer: Uuid = s.bar.parse().unwrap();
    let keg: Uuid = s.kegs(&["K-1"]).await[0].parse().unwrap();
    let [position, ret, line, warehouse] = [(); 4].map(|()| Uuid::now_v7());
    s.sql(
        "INSERT INTO customer_container_positions (id, workspace_id, customer_id, container_id, \
             delivered_at, deposit_amount, deposit_currency) \
         VALUES ($1, $2, $3, $4, now(), 30, 'GBP')",
        &[position, ws, customer, keg],
    )
    .await;
    for (direction, source) in [("debit", "delivery"), ("credit", "return")] {
        sqlx::query(
            "INSERT INTO customer_deposit_ledger (id, workspace_id, customer_id, position_id, \
                 direction, source, amount, currency, occurred_at) \
             VALUES ($1, $2, $3, $4, $5, $6, 30, 'GBP', now())",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(customer)
        .bind(position)
        .bind(direction)
        .bind(source)
        .execute(&pool)
        .await
        .unwrap();
    }
    let row = s.export("deposit").await;
    assert_eq!(row["records"], 2);
    let text = s
        .csv(&format!("{EXPORTS}/{}/file?format=csv", id(&row)))
        .await
        .join("\n");
    assert!(
        text.contains("K-1,30,GBP") && text.contains("K-1,-30,GBP"),
        "{text}"
    );

    s.sql(
        "INSERT INTO warehouses (id, workspace_id, code, name) VALUES ($1, $2, 'W', 'Main')",
        &[warehouse, ws],
    )
    .await;
    s.sql(
        "INSERT INTO customer_returns (id, workspace_id, number, customer_id, warehouse_id) \
         VALUES ($1, $2, 'IA-2027-00001', $3, $4)",
        &[ret, ws, customer, warehouse],
    )
    .await;
    s.sql(
        "INSERT INTO customer_return_lines (id, workspace_id, return_id, line_no, product_id, \
             quantity_expected) VALUES ($1, $2, $3, 1, $4, 2)",
        &[line, ws, ret, s.product],
    )
    .await;
    s.run(
        "UPDATE customer_returns SET status = 'received', received_at = now(), \
        compensation_kind = 'credit', compensation_amount = 55.5, compensation_currency = 'GBP'",
    )
    .await;
    for kind in ["receive", "destroy"] {
        sqlx::query(
            "INSERT INTO customer_return_movements (id, workspace_id, return_line_id, kind, \
                 quantity) VALUES ($1, $2, $3, $4, 2)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(line)
        .bind(kind)
        .execute(&pool)
        .await
        .unwrap();
    }
    // The credit waits for the decision.
    assert_eq!(s.export("return").await["records"], 1);
    s.run("UPDATE customer_returns SET status = 'decided', decided_at = now()")
        .await;
    let row = s.export("return").await;
    assert_eq!(
        (&row["records"], &row["corrections"]),
        (&json!(1), &json!(0))
    );
    let lines = s
        .csv(&format!("{EXPORTS}/{}/file?format=csv", id(&row)))
        .await;
    assert!(lines[1].starts_with("record,credit,"), "{lines:?}");
    assert!(
        lines[1].contains("IA-2027-00001") && lines[1].ends_with(",55.5,GBP"),
        "{lines:?}"
    );

    let [supplier, order, order_line, receipt, accepted] = [(); 5].map(|()| Uuid::now_v7());
    s.sql(
        "INSERT INTO suppliers (id, workspace_id, code, legal_name, status) \
         VALUES ($1, $2, 'S-1', 'Malt Ltd', 'approved')",
        &[supplier, ws],
    )
    .await;
    s.sql(
        "INSERT INTO purchase_orders (id, workspace_id, supplier_id, order_number, order_date, \
             currency, status) VALUES ($1, $2, $3, 'PO-1', current_date, 'GBP', 'draft')",
        &[order, ws, supplier],
    )
    .await;
    s.sql(
        "INSERT INTO purchase_order_lines (id, workspace_id, order_id, line_no, description, \
             quantity, unit, unit_price, discount_pct, tax_rate) \
         VALUES ($1, $2, $3, 1, 'Pale malt', 10, 'bag', 20, 10, 20)",
        &[order_line, ws, order],
    )
    .await;
    s.run("UPDATE purchase_orders SET status = 'pending_approval'")
        .await;
    s.run(
        "UPDATE purchase_orders SET status = 'approved', approved_at = now(), \
        approved_by = (SELECT user_id FROM workspace_members LIMIT 1)",
    )
    .await;
    s.run("UPDATE purchase_orders SET status = 'sent'").await;
    s.sql(
        "INSERT INTO purchase_receipts (id, workspace_id, supplier_id, purchase_order_id) \
         VALUES ($1, $2, $3, $4)",
        &[receipt, ws, supplier, order],
    )
    .await;
    s.sql(
        "INSERT INTO purchase_receipt_lines (id, workspace_id, receipt_id, order_line_id, \
             quantity, unit) VALUES ($1, $2, $3, $4, 5, 'bag')",
        &[accepted, ws, receipt, order_line],
    )
    .await;
    let row = s.export("purchase").await;
    let lines = s
        .csv(&format!("{EXPORTS}/{}/file?format=csv", id(&row)))
        .await;
    // 5 x 20 GBP less 10 %, and 20 % tax.
    assert!(
        lines[1].ends_with(",Pale malt,5,bag,20,10,20,90,18,108,GBP"),
        "{lines:?}"
    );
    s.sql(
        "INSERT INTO purchase_receipt_reversals (id, workspace_id, receipt_id, receipt_line_id, \
             quantity) VALUES ($1, $2, $3, $4, 2)",
        &[Uuid::now_v7(), ws, receipt, accepted],
    )
    .await;
    assert_eq!(s.export("purchase").await["corrections"], 2);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_mapping_gives_the_columns_and_no_cell_is_a_formula(pool: PgPool) {
    let s = shop(&pool).await;
    let evil = s
        .customer("=C", json!({"legal_name": "=HYPERLINK(\"x\");=1+1"}))
        .await;
    s.sent(&evil, "L-1", 1).await;
    let path = "/trade/accounting/mappings/delivery";
    let row = s.read(path).await;
    assert_eq!(row["saved"], false);
    let body = json!({"date_format": "dmy", "decimal_separator": "comma", "columns": [
        {"header": "=Cari", "field": "party_name"}, {"header": "Kod", "field": "party_code"},
        {"header": "Hesap", "constant": "+600"}, {"header": "Tarih", "field": "date"},
        {"header": "Litre", "field": "volume_l"}, {"header": "Tutar", "field": "net_amount"}]});
    // The first save also needs the version that the caller saw.
    let key = [("idempotency-key", "k")];
    let r = call_as(&s.w, s.w.admin, "PUT", path, Some(body.clone()), &key).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED, "{}", r.body);
    let row = s.ok("PUT", path, body.clone()).await;
    assert_eq!(
        (&row["saved"], &row["columns"]),
        (&json!(true), &body["columns"])
    );

    s.run("UPDATE deliveries SET delivered_at = '2027-01-12T12:00:00Z'")
        .await;
    s.run("UPDATE sales_order_lines SET unit_price = 95.5")
        .await;
    let row = s.export("delivery").await;
    let file = format!("{EXPORTS}/{}/file", id(&row));
    let lines = s.csv(&format!("{file}?format=csv")).await;
    assert_eq!(lines[0], "'=Cari,Kod,Hesap,Tarih,Litre,Tutar");
    assert_eq!(
        lines[1],
        "\"'=HYPERLINK(\"\"x\"\");'=1+1\",'=C,'+600,12.01.2027,30,\"95,5\""
    );
    let r = s.call(s.w.admin, "GET", &file, None).await;
    assert_eq!(r.status, OK);
    assert_eq!(r.header("cache-control"), "private, no-store");
    assert!(r.header("content-disposition").ends_with(".xlsx\""));

    for (columns, field, code) in [
        (json!([]), "/columns", "out_of_range"),
        (
            json!([{"header": "A", "field": "password"}]),
            "/columns/0/field",
            "invalid_value",
        ),
        (
            json!([{"header": "A"}]),
            "/columns/0/field",
            "invalid_value",
        ),
        (
            json!([{"header": "A", "field": "date"}, {"header": "a", "constant": ""}]),
            "/columns/1/header",
            "duplicate",
        ),
    ] {
        let body = Some(json!({"columns": columns}));
        let r = s.call(s.w.admin, "PUT", path, body).await;
        problem(&r, INVALID, field, code);
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn only_the_accounting_right_opens_an_export(pool: PgPool) {
    let s = shop(&pool).await;
    s.sent(&s.bar, "L-1", 1).await;
    let row = s.export("delivery").await;
    let one = format!("{EXPORTS}/{}", id(&row));
    let file = format!("{one}/file");
    let mapping = "/trade/accounting/mappings/delivery";
    let user = s.w.other;
    // The brewmaster and the viewer hold `reports.export`; field sales sees only own customers.
    for rights in [
        &[
            "sales.view",
            "purchasing.view",
            "cost.view",
            "reports.export",
        ][..],
        &["sales.view", "sales.manage", "sales.approve"],
        DRIVER,
    ] {
        s.w.auth.add(user, s.w.ws, rights);
        for path in [EXPORTS, &one, &file, mapping] {
            let r = s.call(user, "GET", path, None).await;
            assert_eq!(r.status, FORBIDDEN, "{rights:?} {path}");
        }
        let r = s
            .call(user, "POST", EXPORTS, Some(period("delivery")))
            .await;
        assert_eq!(r.status, FORBIDDEN);
    }
    // The right alone does not open the records of a module that the caller cannot see.
    for rights in [
        &["accounting.export", "purchasing.view", "cost.view"][..],
        &["accounting.export", "sales.view", "sales.manage"],
        &["accounting.export", "sales.view", "delivery.perform"],
    ] {
        s.w.auth.add(user, s.w.ws, rights);
        assert_eq!(
            s.call(user, "GET", &file, None).await.status,
            StatusCode::NOT_FOUND
        );
        let r = s.call(user, "GET", EXPORTS, None).await;
        assert_eq!(r.body["items"], json!([]));
        let r = s
            .call(user, "POST", EXPORTS, Some(period("delivery")))
            .await;
        assert_eq!(r.status, FORBIDDEN);
    }
    s.w.auth
        .add(user, s.w.ws, &["accounting.export", "sales.view"]);
    let r = s
        .call(user, "POST", EXPORTS, Some(period("purchase")))
        .await;
    assert_eq!(r.status, FORBIDDEN);
    s.w.auth.add(user, s.w.ws, ACCOUNTING);
    assert_eq!(s.call(user, "GET", &file, None).await.status, OK);

    // Another workspace does not see the export.
    let other = world(&pool).await;
    other.auth.add(other.admin, other.ws, ADMIN);
    let r = call_as(&other, other.admin, "GET", &file, None, &[]).await;
    assert_ne!(r.status, OK);
    let r = call_as(&other, other.admin, "GET", EXPORTS, None, &[]).await;
    assert_ne!(r.body["items"][0]["id"], row["id"]);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_reports_count_deliveries_and_hide_amounts_and_foreign_customers(pool: PgPool) {
    let s = shop(&pool).await;
    let (from, to) = days();
    s.run("UPDATE workspaces SET time_zone = 'UTC'").await;
    s.sent(&s.bar, "L-1", 2).await;
    let quiet = s.customer("C-2", json!({})).await;
    s.run("UPDATE sales_orders SET requested_date = (now() AT TIME ZONE 'UTC')::date - 1")
        .await;
    let sales = format!("/trade/reports/sales?from={from}&to={to}");
    let rows = s.read(&sales).await;
    let row = &rows["rows"][0];
    assert_eq!(
        (
            &row["id"],
            &row["packages"],
            &row["volume_l"],
            &row["net_amount"],
            &row["currency"]
        ),
        (
            &json!(s.bar),
            &json!(2),
            &json!(60.0),
            &json!(200.0),
            &json!("GBP")
        )
    );
    let rows = s.read(&format!("{sales}&group_by=product")).await;
    assert_eq!(rows["rows"][0]["name"], "Pale keg");
    let rows = s.read(&format!("{sales}&group_by=sales_rep")).await;
    assert_eq!(rows["rows"][0]["id"], Value::Null);
    let r = s
        .call(s.w.admin, "GET", &format!("{sales}&group_by=tax"), None)
        .await;
    problem(&r, INVALID, "group_by", "invalid_value");

    let deliveries = format!("/trade/reports/deliveries?from={from}&to={to}");
    let row = s.read(&deliveries).await;
    assert_eq!(
        (&row["orders"], &row["fulfilment_pct"]),
        (&json!(1), &json!(100.0))
    );
    // Complete, but one day late.
    assert_eq!(row["on_time_in_full"], 0);
    s.run("UPDATE sales_orders SET requested_date = (now() AT TIME ZONE 'UTC')::date")
        .await;
    s.run(
        "UPDATE deliveries SET delivered_at = now() - interval '1 day', outcome = 'partial', \
        reason_code = 'damaged'",
    )
    .await;
    let row = s.read(&deliveries).await;
    assert_eq!(row["on_time_in_full_pct"], 100.0);
    assert_eq!(
        row["reasons"],
        json!([{"reason_code": "damaged", "deliveries": 1}])
    );

    let dormant = "/trade/reports/dormant-customers";
    assert_eq!(s.read(dormant).await, json!([]));
    s.run("UPDATE customers SET created_at = now() - interval '90 days'")
        .await;
    let rows = s.read(dormant).await;
    assert_eq!(rows.as_array().unwrap().len(), 1);
    assert_eq!(
        (&rows[0]["customer_id"], &rows[0]["days"]),
        (&json!(quiet), &Value::Null)
    );
    s.run("UPDATE sales_orders SET order_date = current_date - 70")
        .await;
    assert_eq!(s.read(dormant).await.as_array().unwrap().len(), 2);

    let user = s.w.other;
    s.w.auth.add(user, s.w.ws, &["sales.view"]);
    let row = s.call(user, "GET", &sales, None).await.body["rows"][0].clone();
    assert_eq!(row["packages"], 2);
    assert_eq!(
        (&row["net_amount"], &row["currency"]),
        (&Value::Null, &Value::Null)
    );
    // Field sales has no own customer yet.
    s.w.auth.add(user, s.w.ws, &["sales.view", "sales.manage"]);
    assert_eq!(
        s.call(user, "GET", &sales, None).await.body["rows"],
        json!([])
    );
    assert_eq!(
        s.call(user, "GET", &deliveries, None).await.body["orders"],
        0
    );
    assert_eq!(s.call(user, "GET", dormant, None).await.body, json!([]));
    s.w.auth.add(user, s.w.ws, DRIVER);
    for path in [sales.as_str(), &deliveries, dormant] {
        assert_eq!(s.call(user, "GET", path, None).await.status, FORBIDDEN);
    }
}
