//! Endpoint tests of the shipments (PS8, #2270). Needs PostgreSQL.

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
];
const WAREHOUSE: &[&str] = &["sales.view", "delivery.perform", "warehouse.manage"];
const DRIVER: &[&str] = &["sales.view", "delivery.perform"];
const FIELD: &[&str] = &["sales.view", "sales.manage"];
const BREWMASTER: &[&str] = &["sales.view", "quality.record"];
const VIEWER: &[&str] = &["sales.view"];

struct Shop {
    w: World,
    pool: PgPool,
    customer: String,
    keg: Uuid,
}

/// A bar that buys a keg for 100 GBP with a discount limit of 5 percent. The administrator and
/// the other user are members; the other user drives.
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
        customer: String::new(),
        keg: Uuid::nil(),
    };
    s.keg = s.product("KEG").await;
    s.customer = s.bar("C-1", None).await;
    s.ok(
        "POST",
        "/trade/price-lists",
        json!({"code": "ALL", "name": "All", "currency": "GBP", "valid_from": "2026-01-01",
               "max_discount_pct": 5, "items": [{"product_id": s.keg, "unit_price": 100}]}),
    )
    .await;
    s
}

impl Shop {
    async fn call(&self, user: Uuid, method: &str, path: &str, body: Option<Value>) -> Reply {
        let key = Uuid::now_v7().to_string();
        let mut etag = String::new();
        // A step or a change uses the version that the administrator reads now.
        let record = path
            .strip_suffix("/status")
            .or_else(|| path.strip_suffix("/close"))
            .or_else(|| (method == "PATCH").then_some(path));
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

    async fn ok(&self, method: &str, path: &str, body: Value) -> Value {
        let r = self.call(self.w.admin, method, path, Some(body)).await;
        assert!(r.status.is_success(), "{method} {path} {}", r.body);
        r.body
    }

    async fn read(&self, path: &str) -> Value {
        let r = self.call(self.w.admin, "GET", path, None).await;
        assert_eq!(r.status, StatusCode::OK, "{path} {}", r.body);
        r.body
    }

    async fn bar(&self, code: &str, rep: Option<Uuid>) -> String {
        let row = self
            .ok(
                "POST",
                "/trade/customers",
                json!({"code": code, "kind": "bar", "legal_name": format!("Bar {code}"),
                       "status": "active", "sales_rep_id": rep, "alcohol_licence_no": "L-1"}),
            )
            .await;
        id(&row).to_owned()
    }

    async fn product(&self, code: &str) -> Uuid {
        let (package, product) = (Uuid::now_v7(), Uuid::now_v7());
        sqlx::query(
            "INSERT INTO package_types (id, workspace_id, name, kind, volume_l) \
             VALUES ($1, $2, $3, 'keg', 30)",
        )
        .bind(package)
        .bind(self.w.ws)
        .bind(code)
        .execute(&self.pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO finished_products (id, workspace_id, code, name, package_type_id, \
                 deposit_amount, deposit_currency) VALUES ($1, $2, $3, $3, $4, 30, 'GBP')",
        )
        .bind(product)
        .bind(self.w.ws)
        .bind(code)
        .bind(package)
        .execute(&self.pool)
        .await
        .unwrap();
        product
    }

    /// A sellable lot of the keg.
    async fn lot(&self, code: &str, quantity: i32, expires_in: i32) -> Uuid {
        let [recipe, version, batch, run, line, lot] = [(); 6].map(|()| Uuid::now_v7());
        let ws = self.w.ws;
        let package: Uuid =
            sqlx::query_scalar("SELECT package_type_id FROM finished_products WHERE id = $1")
                .bind(self.keg)
                .fetch_one(&self.pool)
                .await
                .unwrap();
        for (sql, ids) in [
            (
                "INSERT INTO recipes (id, workspace_id, name) VALUES ($1, $2, 'Pale')",
                vec![recipe, ws],
            ),
            (
                "INSERT INTO recipe_versions (id, workspace_id, recipe_id, number, status, \
                     approved_at, approved_by, batch_volume_l, efficiency_pct) \
                 VALUES ($1, $2, $3, 1, 'approved', now(), $4, 120, 72)",
                vec![version, ws, recipe, self.w.admin],
            ),
            (
                "INSERT INTO batches (id, workspace_id, code, recipe_version_id) \
                 VALUES ($1, $2, $1::text, $3)",
                vec![batch, ws, version],
            ),
            (
                "INSERT INTO packaging_runs (id, workspace_id, batch_id, package_type_id) \
                 VALUES ($1, $2, $3, $4)",
                vec![run, ws, batch, package],
            ),
            (
                "INSERT INTO packaging_run_lines (id, workspace_id, run_id, batch_id, \
                     package_type_id, quantity, volume_l, lot_code) \
                 VALUES ($1, $2, $3, $4, $5, 1, 30, 'L')",
                vec![line, ws, run, batch, package],
            ),
            (
                "INSERT INTO finished_goods_lots (id, workspace_id, packaging_run_line_id, \
                     finished_product_id, lot_code, status) VALUES ($1, $2, $3, $4, 'L', 'sellable')",
                vec![lot, ws, line, self.keg],
            ),
        ] {
            let mut q = sqlx::query(sql);
            for id in ids {
                q = q.bind(id);
            }
            q.execute(&self.pool).await.unwrap();
        }
        sqlx::query(
            "UPDATE finished_goods_lots SET lot_code = $2, expires_on = current_date + $3 \
             WHERE id = $1",
        )
        .bind(lot)
        .bind(code)
        .bind(expires_in)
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

    /// An approved order of the bar.
    async fn order(&self, quantity: i32) -> String {
        self.order_for(&self.customer, quantity).await
    }

    async fn order_for(&self, customer: &str, quantity: i32) -> String {
        let body = json!({"customer_id": customer,
            "on_shortage": "backorder",
            "lines": [{"product_id": self.keg, "quantity": quantity, "tax_rate": 20}]});
        let row = self.ok("POST", "/trade/sales-orders", body).await;
        let path = format!("/trade/sales-orders/{}/status", id(&row));
        let row = self.ok("POST", &path, json!({"action": "submit"})).await;
        assert_eq!(row["status"], "approved", "{row}");
        id(&row).to_owned()
    }

    async fn order_status(&self, order: &str) -> Value {
        self.read(&format!("/trade/sales-orders/{order}")).await["status"].clone()
    }

    /// A trip of the other user that is loading.
    async fn trip(&self, orders: &[&str]) -> Trip {
        let van = self
            .ok(
                "POST",
                "/trade/vehicles",
                json!({"plate": Uuid::now_v7().to_string()[24..]}),
            )
            .await;
        let row = self
            .ok(
                "POST",
                "/trade/shipments",
                json!({"planned_on": "2027-01-12", "vehicle_id": van["id"],
                       "driver_id": self.w.other, "order_ids": orders, "notes": "Trip note"}),
            )
            .await;
        let trip = Trip(format!("/trade/shipments/{}", id(&row)));
        self.step(&trip, "load").await;
        trip
    }

    async fn try_step(&self, trip: &Trip, action: &str) -> Reply {
        let body = json!({"action": action, "reason": "because"});
        self.call(
            self.w.admin,
            "POST",
            &format!("{}/status", trip.0),
            Some(body),
        )
        .await
    }

    async fn step(&self, trip: &Trip, action: &str) -> Value {
        let r = self.try_step(trip, action).await;
        assert_eq!(r.status, StatusCode::OK, "{action} {}", r.body);
        r.body
    }

    async fn load(&self, trip: &Trip, stop: usize, lot: Uuid, quantity: i32) -> Reply {
        let row = self.read(&trip.0).await;
        let path = format!("{}/stops/{}/loads", trip.0, id(&row["stops"][stop]));
        let body = json!({"lot_id": lot, "quantity": quantity});
        self.call(self.w.admin, "POST", &path, Some(body)).await
    }

    /// The path and the body of a delivery at the first stop.
    async fn delivery(&self, trip: &Trip, quantity: i32) -> (String, Value) {
        let row = self.read(&trip.0).await;
        let stop = &row["stops"][0];
        let body = json!({"client_delivery_id": Uuid::now_v7(), "receiver_name": "Ann Bar",
            "reason_code": "refused",
            "lines": [{"load_line_id": stop["loads"][0]["id"], "quantity": quantity}]});
        (format!("{}/stops/{}/delivery", trip.0, id(stop)), body)
    }

    async fn close(&self, user: Uuid, trip: &Trip, returned: i32, reason: Option<&str>) -> Reply {
        let row = self.read(&trip.0).await;
        let line = &row["stops"][0]["loads"][0]["id"];
        let body = json!({"returned": [{"load_line_id": line, "quantity": returned}],
                          "reason": reason});
        self.call(user, "POST", &format!("{}/close", trip.0), Some(body))
            .await
    }

    async fn block(&self, lot: Uuid) {
        let path = format!("/trade/finished-lots/{lot}/status");
        self.ok("POST", &path, json!({"status": "blocked", "reason": "lab"}))
            .await;
    }

    /// Packages in the lot.
    async fn stock(&self, lot: Uuid) -> Value {
        self.read(&format!("/trade/finished-lots/{lot}")).await["quantity"].clone()
    }

    async fn moves(&self, kind: &str) -> i64 {
        sqlx::query_scalar("SELECT count(*) FROM finished_goods_movements WHERE kind = $1")
            .bind(kind)
            .fetch_one(&self.pool)
            .await
            .unwrap()
    }

    /// Gives a preset role to a member.
    async fn assign(&self, user: Uuid, role: &str) {
        let mut tx = self.pool.begin().await.unwrap();
        sqlx::query("SELECT set_config('app.workspace_id', $1, true)")
            .bind(self.w.ws.to_string())
            .execute(&mut *tx)
            .await
            .unwrap();
        api::authz::seed_roles(&mut tx, self.w.ws, "business", self.w.admin)
            .await
            .unwrap();
        sqlx::query(
            "INSERT INTO role_assignments (id, workspace_id, member_id, role_id) \
             SELECT $1, m.workspace_id, m.id, r.id FROM workspace_members m \
             JOIN roles r ON r.workspace_id = m.workspace_id AND r.template_key = $4 \
             WHERE m.workspace_id = $2 AND m.user_id = $3",
        )
        .bind(Uuid::now_v7())
        .bind(self.w.ws)
        .bind(user)
        .bind(role)
        .execute(&mut *tx)
        .await
        .unwrap();
        tx.commit().await.unwrap();
    }
}

/// The path of a trip.
struct Trip(String);

fn id(v: &Value) -> &str {
    v["id"].as_str().unwrap()
}

fn problem(r: &Reply, status: StatusCode, field: &str, code: &str) {
    assert_eq!(r.status, status, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], field, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], code, "{}", r.body);
}

const CONFLICT: StatusCode = StatusCode::CONFLICT;
const INVALID: StatusCode = StatusCode::UNPROCESSABLE_ENTITY;

#[sqlx::test(migrations = "../../migrations")]
async fn a_partial_delivery_returns_the_rest_and_the_order_stays_open(pool: PgPool) {
    let s = shop(&pool).await;
    let lot = s.lot("A", 20, 60).await;
    let order = s.order(10).await;
    let waiting = s
        .read("/trade/shippable-orders?requested_until=2027-01-31")
        .await;
    assert_eq!(waiting[0]["packages"], 10, "{waiting}");
    assert_eq!(waiting[0]["reserved"], 10);
    let trip = s.trip(&[&order]).await;
    assert_eq!(s.order_status(&order).await, "picking");
    assert_eq!(s.read("/trade/shippable-orders").await, json!([]));
    let row = s.read(&trip.0).await;
    assert!(row["number"].as_str().unwrap().starts_with("SVK-"));
    let pick = &row["stops"][0]["lines"][0]["picks"][0];
    assert_eq!(
        (&pick["lot_code"], &pick["quantity"]),
        (&json!("A"), &json!(10))
    );

    // The seller cannot change an order that is on a trip.
    let path = format!("/trade/sales-orders/{order}/status");
    let cancel = json!({"action": "cancel", "reason": "x"});
    let r = s.call(s.w.admin, "POST", &path, Some(cancel)).await;
    assert_eq!(r.status, CONFLICT, "{}", r.body);

    problem(
        &s.try_step(&trip, "depart").await,
        CONFLICT,
        "/stops/0",
        "stop_empty",
    );
    let r = s.load(&trip, 0, lot, 10).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(s.order_status(&order).await, "loaded");
    assert_eq!(s.stock(lot).await, 20);
    let row = s.step(&trip, "depart").await;
    assert_eq!(row["cargo"]["kegs"], 10);
    assert_eq!(s.stock(lot).await, 10);
    assert_eq!(s.order_status(&order).await, "in_transit");

    let (path, body) = s.delivery(&trip, 7).await;
    for (change, field) in [
        (json!({"reason_code": null}), "/reason_code"),
        (json!({"receiver_name": null}), "/receiver_name"),
        (json!({"latitude": 51.0}), "/longitude"),
    ] {
        let mut bad = body.clone();
        for (k, v) in change.as_object().unwrap() {
            bad[k] = v.clone();
        }
        let r = s.call(s.w.other, "POST", &path, Some(bad)).await;
        problem(&r, INVALID, field, "required");
    }
    let r = s.call(s.w.other, "POST", &path, Some(body)).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["stops"][0]["delivery"]["outcome"], "partial");
    assert_eq!(s.order_status(&order).await, "partially_delivered");

    s.step(&trip, "return").await;
    let r = s.close(s.w.admin, &trip, 2, None).await;
    assert_eq!(r.status, INVALID, "{}", r.body);
    let r = s.close(s.w.admin, &trip, 3, None).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(
        (&r.body["status"], &r.body["difference"]),
        (&json!("closed"), &json!(0))
    );
    assert_eq!(s.stock(lot).await, 13);

    // The rest goes on a second trip without a new approval.
    let trip = s.trip(&[&order]).await;
    let r = s.load(&trip, 0, lot, 4).await;
    problem(&r, CONFLICT, "/quantity", "more_than_ordered");
    assert_eq!(s.load(&trip, 0, lot, 3).await.status, StatusCode::CREATED);
    s.step(&trip, "depart").await;
    let (path, body) = s.delivery(&trip, 3).await;
    let r = s.call(s.w.other, "POST", &path, Some(body)).await;
    assert_eq!(
        r.body["stops"][0]["delivery"]["outcome"], "delivered",
        "{}",
        r.body
    );
    assert_eq!(s.order_status(&order).await, "delivered");
    assert_eq!(s.stock(lot).await, 10);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_repeated_request_books_one_time(pool: PgPool) {
    let s = shop(&pool).await;
    let lot = s.lot("A", 10, 60).await;
    let order = s.order(5).await;
    let trip = s.trip(&[&order]).await;
    let row = s.read(&trip.0).await;
    let path = format!("{}/stops/{}/loads", trip.0, id(&row["stops"][0]));
    let load = Some(json!({"lot_id": lot, "quantity": 2}));
    let key = [("idempotency-key", "load-1-load-1-load-1")];
    for _ in 0..2 {
        let r = call_as(&s.w, s.w.other, "POST", &path, load.clone(), &key).await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    }
    let row = s.read(&trip.0).await;
    assert_eq!(row["stops"][0]["lines"][0]["loaded_quantity"], 2, "{row}");

    // Two departures at the same time take the goods out once.
    let (a, b) = tokio::join!(s.try_step(&trip, "depart"), s.try_step(&trip, "depart"));
    let ok = [&a, &b]
        .iter()
        .filter(|r| r.status == StatusCode::OK)
        .count();
    assert_eq!(ok, 1, "{} {}", a.body, b.body);
    assert_eq!((s.moves("ship").await, s.stock(lot).await), (1, json!(8)));

    // The app sends the delivery two times at once and again later, each with a new key.
    let (path, body) = s.delivery(&trip, 1).await;
    let send = || s.call(s.w.other, "POST", &path, Some(body.clone()));
    let (a, b) = tokio::join!(send(), send());
    let mut statuses = [a.status, b.status];
    statuses.sort();
    assert_eq!(
        statuses,
        [StatusCode::OK, StatusCode::CREATED],
        "{} {}",
        a.body,
        b.body
    );
    s.step(&trip, "return").await;
    assert_eq!(send().await.status, StatusCode::OK);
    let mut other = body.clone();
    other["lines"][0]["quantity"] = json!(2);
    let r = s.call(s.w.other, "POST", &path, Some(other)).await;
    problem(&r, CONFLICT, "/client_delivery_id", "already_delivered");
    let row = s.read(&format!("/trade/sales-orders/{order}")).await;
    assert_eq!(row["lines"][0]["delivered_quantity"], 1);

    let (a, b) = tokio::join!(
        s.close(s.w.admin, &trip, 1, None),
        s.close(s.w.admin, &trip, 1, None)
    );
    let ok = [&a, &b]
        .iter()
        .filter(|r| r.status == StatusCode::OK)
        .count();
    assert_eq!(ok, 1, "{} {}", a.body, b.body);
    assert_eq!((s.moves("return").await, s.stock(lot).await), (1, json!(9)));
}

#[sqlx::test(migrations = "../../migrations")]
async fn two_trips_do_not_share_an_order_or_the_last_kegs(pool: PgPool) {
    let s = shop(&pool).await;
    let lot = s.lot("A", 10, 60).await;
    let first = s.order(10).await;
    let second = s.order(10).await;
    let body = json!({"planned_on": "2027-01-12", "order_ids": [first]});
    let create = || s.call(s.w.admin, "POST", "/trade/shipments", Some(body.clone()));
    let (a, b) = tokio::join!(create(), create());
    let (won, lost) = if a.status.is_success() {
        (a, b)
    } else {
        (b, a)
    };
    assert_eq!(won.status, StatusCode::CREATED, "{}", won.body);
    problem(&lost, CONFLICT, "/order_ids/0", "order_on_shipment");
    let one = Trip(format!("/trade/shipments/{}", id(&won.body)));
    s.step(&one, "load").await;
    problem(
        &s.try_step(&one, "depart").await,
        CONFLICT,
        "/vehicle_id",
        "required",
    );

    // The second order holds nothing, so it cannot take the kegs of the first one.
    let two = s.trip(&[&second]).await;
    let (a, b) = tokio::join!(s.load(&one, 0, lot, 10), s.load(&two, 0, lot, 10));
    assert_eq!(a.status, StatusCode::CREATED, "{}", a.body);
    problem(&b, CONFLICT, "/quantity", "insufficient_stock");

    // A cancelled trip gives the order back with its stock; the reservation stays with the order.
    s.step(&one, "cancel").await;
    assert_eq!(s.order_status(&first).await, "approved");
    let r = s.load(&two, 0, lot, 10).await;
    problem(&r, CONFLICT, "/quantity", "insufficient_stock");
    let path = format!("/trade/sales-orders/{first}/status");
    s.ok("POST", &path, json!({"action": "cancel", "reason": "x"}))
        .await;
    assert_eq!(s.load(&two, 0, lot, 10).await.status, StatusCode::CREATED);
}

#[sqlx::test(migrations = "../../migrations")]
async fn wrong_blocked_and_expired_goods_do_not_ship(pool: PgPool) {
    let s = shop(&pool).await;
    let old = s.lot("OLD", 10, -1).await;
    let good = s.lot("A", 10, 60).await;
    let spare = s.lot("B", 10, 90).await;
    let order = s.order(5).await;
    let trip = s.trip(&[&order]).await;
    let wrong = s.lot("W", 10, 60).await;
    let product = s.product("OTHER").await;
    sqlx::query("UPDATE finished_goods_lots SET finished_product_id = $2 WHERE id = $1")
        .bind(wrong)
        .bind(product)
        .execute(&pool)
        .await
        .unwrap();
    problem(
        &s.load(&trip, 0, wrong, 1).await,
        CONFLICT,
        "/lot_id",
        "wrong_product",
    );
    problem(
        &s.load(&trip, 0, old, 1).await,
        CONFLICT,
        "/lot_id",
        "lot_expired",
    );
    assert_eq!(s.load(&trip, 0, good, 5).await.status, StatusCode::CREATED);

    // Quality blocks the lot when it is in the vehicle.
    s.block(good).await;
    problem(
        &s.load(&trip, 0, good, 1).await,
        CONFLICT,
        "/lot_id",
        "lot_not_sellable",
    );
    let r = s.try_step(&trip, "depart").await;
    problem(&r, CONFLICT, "/stops/0", "load_cannot_ship");
    assert_eq!((s.moves("ship").await, s.stock(good).await), (0, json!(10)));
    let row = s.read(&trip.0).await;
    let load = &row["stops"][0]["loads"][0];
    assert_eq!(load["can_ship"], false);
    let path = format!("{}/loads/{}", trip.0, id(load));
    let r = s.call(s.w.other, "DELETE", &path, None).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(s.load(&trip, 0, spare, 5).await.status, StatusCode::CREATED);
    s.step(&trip, "depart").await;
    assert_eq!(s.stock(spare).await, 5);

    // Goods of a lot that is blocked on the way come back, but stay off sale.
    s.block(spare).await;
    let (path, body) = s.delivery(&trip, 0).await;
    let r = s.call(s.w.other, "POST", &path, Some(body)).await;
    assert_eq!(
        r.body["stops"][0]["delivery"]["outcome"], "refused",
        "{}",
        r.body
    );
    s.step(&trip, "return").await;
    let r = s.close(s.w.admin, &trip, 5, None).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let row = s.read(&format!("/trade/finished-lots/{spare}")).await;
    assert_eq!(
        (&row["quantity"], &row["status"]),
        (&json!(10), &json!("blocked"))
    );
    assert_eq!(s.order_status(&order).await, "approved");
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_blocked_customer_gets_nothing(pool: PgPool) {
    let s = shop(&pool).await;
    let lot = s.lot("A", 10, 60).await;
    let order = s.order(5).await;
    let trip = s.trip(&[&order]).await;
    assert_eq!(s.load(&trip, 0, lot, 5).await.status, StatusCode::CREATED);
    sqlx::query("UPDATE customers SET status = 'blocked', block_reason = 'x' WHERE id = $1::uuid")
        .bind(&s.customer)
        .execute(&pool)
        .await
        .unwrap();
    let r = s.try_step(&trip, "depart").await;
    problem(&r, CONFLICT, "/customer_id", "customer_blocked");
    assert_eq!(s.stock(lot).await, 10);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_difference_needs_a_reason_from_another_person(pool: PgPool) {
    let s = shop(&pool).await;
    let lot = s.lot("A", 10, 60).await;
    let order = s.order(5).await;
    let trip = s.trip(&[&order]).await;
    s.assign(s.w.admin, "admin").await;
    s.load(&trip, 0, lot, 5).await;
    s.step(&trip, "depart").await;
    s.step(&trip, "return").await;
    let r = s.close(s.w.admin, &trip, 5, None).await;
    problem(&r, CONFLICT, "/stops/0", "stop_open");

    // The office types the paper list after the return; the driver cannot.
    let (path, mut body) = s.delivery(&trip, 3).await;
    let r = s.call(s.w.admin, "POST", &path, Some(body.clone())).await;
    problem(&r, CONFLICT, "/status", "not_allowed_in_status");
    body["from_paper"] = json!(true);
    let r = s.call(s.w.other, "POST", &path, Some(body.clone())).await;
    problem(&r, INVALID, "/from_paper", "not_allowed");
    let r = s.call(s.w.admin, "POST", &path, Some(body)).await;
    assert_eq!(
        r.body["stops"][0]["delivery"]["from_paper"], true,
        "{}",
        r.body
    );

    let r = s.close(s.w.other, &trip, 1, Some("Broken")).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    s.w.auth.add(s.w.other, s.w.ws, WAREHOUSE);
    let r = s.close(s.w.other, &trip, 1, Some("Broken")).await;
    problem(&r, CONFLICT, "/reason", "own_shipment");
    let r = s.close(s.w.admin, &trip, 1, None).await;
    assert_eq!(r.status, INVALID, "{}", r.body);
    let r = s.close(s.w.admin, &trip, 1, Some("Broken")).await;
    assert_eq!(r.body["difference"], 1, "{}", r.body);
    assert_eq!(r.body["difference_reason"], "Broken");
    assert_eq!(s.stock(lot).await, 6);
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_stops_are_sorted_and_the_capacity_warns(pool: PgPool) {
    let s = shop(&pool).await;
    s.lot("A", 30, 60).await;
    let (one, two, three) = (s.order(2).await, s.order(3).await, s.order(4).await);
    sqlx::query("UPDATE finished_products SET gross_weight_kg = 40")
        .execute(&pool)
        .await
        .unwrap();
    let trip = s.trip(&[&one, &two]).await;
    let van = json!({"plate": "SMALL", "capacity_weight_kg": 100, "capacity_kegs": 100,
                     "capacity_volume_l": 100});
    let van = s.ok("POST", "/trade/vehicles", van.clone()).await;
    let change = json!({"vehicle_id": van["id"], "order_ids": [three, one]});
    let row = s.ok("PATCH", &trip.0, change).await;
    let order = |i: usize| row["stops"][i]["order_id"].as_str().unwrap();
    assert_eq!((order(0), order(1)), (three.as_str(), one.as_str()));
    assert_eq!(row["cargo"]["weight_kg"], 240.0);
    assert_eq!(row["warnings"], json!(["over_weight", "over_volume"]));
    assert_eq!(s.order_status(&two).await, "approved");
    assert_eq!(s.order_status(&three).await, "picking");
    let r = call_as(
        &s.w,
        s.w.admin,
        "PATCH",
        &trip.0,
        Some(json!({"order_ids": []})),
        &[("if-match", "\"1\"")],
    )
    .await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED, "{}", r.body);
    let r = s
        .call(
            s.w.admin,
            "POST",
            "/trade/vehicles",
            Some(json!({"plate": "small"})),
        )
        .await;
    problem(&r, CONFLICT, "/plate", "duplicate");
}

#[sqlx::test(migrations = "../../migrations")]
async fn each_role_sees_only_its_part(pool: PgPool) {
    let s = shop(&pool).await;
    let lot = s.lot("A", 30, 60).await;
    let own = s.bar("C-2", Some(s.w.other)).await;
    let (foreign, mine) = (s.order(1).await, s.order_for(&own, 1).await);
    let trip = s.trip(&[&foreign, &mine]).await;
    for stop in 0..2 {
        assert_eq!(
            s.load(&trip, stop, lot, 1).await.status,
            StatusCode::CREATED
        );
    }
    let row = s.step(&trip, "depart").await;
    let theirs = {
        let body = json!({"planned_on": "2027-01-12", "driver_id": s.w.admin});
        let row = s.ok("POST", "/trade/shipments", body).await;
        format!("/trade/shipments/{}", id(&row))
    };
    let mut files = Vec::new();
    for stop in row["stops"].as_array().unwrap() {
        let file = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO attachments (id, workspace_id, kind, record_kind, record_id, object_key, \
                 content_type, size_bytes, sha256, uploaded_at) \
             VALUES ($1, $2, 'photo', 'shipment_stop', $3::uuid, $1::text, 'image/png', 1, \
                 decode(repeat('00', 32), 'hex'), now())",
        )
        .bind(file)
        .bind(s.w.ws)
        .bind(id(stop))
        .execute(&pool)
        .await
        .unwrap();
        files.push(file);
    }
    let (ok, no, gone) = (StatusCode::OK, StatusCode::FORBIDDEN, StatusCode::NOT_FOUND);
    // Rights, status of the own and the other trip, stops, notes, status of the two files.
    for (rights, statuses, stops, notes, photos) in [
        (DRIVER, [ok, gone], 2, true, [ok, ok]),
        (FIELD, [ok, ok], 1, true, [gone, ok]),
        (VIEWER, [ok, ok], 2, false, [no, no]),
        (BREWMASTER, [no, no], 0, false, [no, no]),
        (&["delivery.perform"], [no, no], 0, false, [no, no]),
        (&["service.view"], [no, no], 0, false, [no, no]),
        // Last, because it adds a trip.
        (WAREHOUSE, [ok, ok], 2, true, [ok, ok]),
    ] {
        s.w.auth.add(s.w.other, s.w.ws, rights);
        for (path, status) in [&trip.0, &theirs].into_iter().zip(statuses) {
            let r = s.call(s.w.other, "GET", path, None).await;
            assert_eq!(r.status, status, "{rights:?} {}", r.body);
        }
        for (file, status) in files.iter().zip(photos) {
            let r = s
                .call(s.w.other, "GET", &format!("/attachments/{file}"), None)
                .await;
            assert_eq!(r.status, status, "{rights:?} {}", r.body);
        }
        // The list of files follows the same rule.
        let list = "/attachments?record_kind=shipment_stop";
        let r = s.call(s.w.other, "GET", list, None).await;
        assert_eq!(
            r.body["items"].as_array().unwrap().len(),
            photos.iter().filter(|x| **x == ok).count(),
            "{rights:?}"
        );
        let r = s.call(s.w.other, "GET", "/trade/shipments", None).await;
        assert_eq!(r.status, statuses[0], "{rights:?}");
        if statuses[0] == ok {
            let count = statuses.iter().filter(|x| **x == ok).count();
            assert_eq!(
                r.body["items"].as_array().unwrap().len(),
                count,
                "{rights:?}"
            );
            let r = s.call(s.w.other, "GET", &trip.0, None).await;
            assert_eq!(
                r.body["stops"].as_array().unwrap().len(),
                stops,
                "{rights:?}"
            );
            assert_eq!(r.body["notes"] == "Trip note", notes, "{rights:?}");
            assert!(!r.body.to_string().contains("price"), "{}", r.body);
        }
        let new = json!({"planned_on": "2027-01-12"});
        let r = s
            .call(s.w.other, "POST", "/trade/shipments", Some(new))
            .await;
        let plans = rights == WAREHOUSE;
        assert_eq!(
            r.status == StatusCode::CREATED,
            plans,
            "{rights:?} {}",
            r.body
        );
        if !plans {
            assert_eq!(r.status, no);
        }
    }

    // A signature must be a file of the same stop.
    s.w.auth.add(s.w.other, s.w.ws, DRIVER);
    let (path, mut body) = s.delivery(&trip, 1).await;
    body["signature_file_id"] = json!(files[1]);
    let r = s.call(s.w.other, "POST", &path, Some(body.clone())).await;
    problem(&r, INVALID, "/signature_file_id", "reference_not_found");
    body["signature_file_id"] = json!(files[0]);
    let r = s.call(s.w.other, "POST", &path, Some(body)).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    // The proof of a saved delivery stays.
    let path = format!("/attachments/{}", files[0]);
    let r = s.call(s.w.other, "DELETE", &path, None).await;
    problem(&r, CONFLICT, "/record_id", "record_closed");
}
