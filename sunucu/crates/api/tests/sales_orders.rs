//! Endpoint tests of the sales orders (PS7, #2269). Needs PostgreSQL.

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
    "workspace.manage",
    "packaging.view",
    "packaging.manage",
];
const OFFICE: &[&str] = &["sales.view", "sales.manage", "sales.approve"];
const FIELD: &[&str] = &["sales.view", "sales.manage"];

struct Shop {
    w: World,
    pool: PgPool,
    customer: String,
    keg: Uuid,
}

/// A bar that buys a keg for 100 GBP with a discount limit of 5 percent. The administrator and
/// the other user are members; the other user is a second office.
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
    sqlx::query("INSERT INTO workspace_members (id, workspace_id, user_id) VALUES ($1, $2, $3)")
        .bind(Uuid::now_v7())
        .bind(w.ws)
        .bind(w.other)
        .execute(pool)
        .await
        .unwrap();
    w.auth.add(w.admin, w.ws, ADMIN);
    w.auth.add(w.other, w.ws, OFFICE);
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
            .or_else(|| path.strip_suffix("/decision"))
            .or_else(|| (method == "PATCH").then_some(path));
        if let Some(record) = record.filter(|p| !p.contains("order-templates")) {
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

    fn body(&self, quantity: i32) -> Value {
        json!({"customer_id": self.customer,
               "lines": [{"product_id": self.keg, "quantity": quantity, "tax_rate": 20}]})
    }

    async fn draft(&self, body: Value) -> String {
        id(&self.ok("POST", "/trade/sales-orders", body).await).to_owned()
    }

    async fn step(&self, user: Uuid, order: &str, action: &str) -> Reply {
        let path = format!("/trade/sales-orders/{order}/status");
        let body = json!({"action": action, "reason": "because"});
        self.call(user, "POST", &path, Some(body)).await
    }

    async fn decide(&self, user: Uuid, order: &str, body: Value) -> Reply {
        let path = format!("/trade/sales-orders/{order}/decision");
        self.call(user, "POST", &path, Some(body)).await
    }

    async fn order(&self, order: &str) -> Value {
        self.read(&format!("/trade/sales-orders/{order}")).await
    }

    /// Reserved packages by lot code.
    async fn held(&self) -> Vec<(String, i64)> {
        sqlx::query_as(
            "SELECT l.lot_code, sum(r.quantity)::bigint FROM sales_order_reservations r \
             JOIN finished_goods_lots l ON l.id = r.lot_id WHERE r.status = 'active' \
             GROUP BY l.lot_code ORDER BY l.lot_code",
        )
        .fetch_all(&self.pool)
        .await
        .unwrap()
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

const CONFLICT: StatusCode = StatusCode::CONFLICT;
const INVALID: StatusCode = StatusCode::UNPROCESSABLE_ENTITY;

#[sqlx::test(migrations = "../../migrations")]
async fn the_server_gives_number_price_totals_and_deposit(pool: PgPool) {
    let s = shop(&pool).await;
    let mut body = s.body(3);
    body["lines"][0]["discount_pct"] = json!(5);
    let row = s.ok("POST", "/trade/sales-orders", body).await;
    let number = row["order_number"].as_str().unwrap();
    assert!(number.starts_with("SS-") && number.ends_with("-00001"));
    assert_eq!(row["status"], "draft");
    assert_eq!(row["currency"], "GBP");
    assert_eq!(row["subtotal"], 285.0);
    assert_eq!(row["discount_total"], 15.0);
    assert_eq!(row["tax_total"], 57.0);
    assert_eq!(row["total_amount"], 342.0);
    assert_eq!(row["deposit_total"], 90.0);
    assert_eq!(row["lines"][0]["list_price"], 100.0);
    assert_eq!(row["lines"][0]["available_quantity"], 0);

    let point = s
        .ok(
            "POST",
            &format!("/trade/customers/{}/delivery-points", s.customer),
            json!({"name": "Cellar"}),
        )
        .await;
    let other = s.bar("C-2", None).await;
    let new = s.product("NEW").await;
    let line = |extra: Value| {
        let mut line = json!({"product_id": s.keg, "quantity": 1});
        for (k, v) in extra.as_object().unwrap() {
            line[k] = v.clone();
        }
        json!({"lines": [line]})
    };
    for (change, field, code) in [
        (json!({"lines": []}), "/lines", "out_of_range"),
        (
            line(json!({"quantity": 0})),
            "/lines/0/quantity",
            "out_of_range",
        ),
        (
            line(json!({"product_id": Uuid::now_v7()})),
            "/lines/0/product_id",
            "reference_not_found",
        ),
        (
            line(json!({"kind": "sample"})),
            "/lines/0/free_reason",
            "invalid_value",
        ),
        (line(json!({"unit_price": 0})), "/lines/0/kind", "free_line"),
        (
            line(json!({"discount_pct": 100})),
            "/lines/0/kind",
            "free_line",
        ),
        (json!({"currency": "EUR"}), "/currency", "currency_mismatch"),
        (
            json!({"requested_date": "2026-01-01"}),
            "/requested_date",
            "out_of_range",
        ),
        (
            json!({"customer_id": other, "delivery_point_id": point["id"]}),
            "/delivery_point_id",
            "reference_not_found",
        ),
        (
            json!({"customer_id": Uuid::now_v7()}),
            "/customer_id",
            "reference_not_found",
        ),
        // Without a list price the seller types price and currency.
        (
            line(json!({"product_id": new, "unit_price": 5})),
            "/currency",
            "required",
        ),
    ] {
        let mut body = s.body(1);
        for (k, v) in change.as_object().unwrap() {
            body[k] = v.clone();
        }
        let r = s
            .call(s.w.admin, "POST", "/trade/sales-orders", Some(body))
            .await;
        problem(&r, INVALID, field, code);
    }

    // A change replaces the lines; another customer gets its own list price.
    s.ok(
        "POST",
        "/trade/price-lists",
        json!({"code": "C2", "name": "C2", "currency": "GBP", "valid_from": "2026-01-01",
               "customer_id": other, "items": [{"product_id": s.keg, "unit_price": 80}]}),
    )
    .await;
    let path = format!("/trade/sales-orders/{}", id(&row));
    let row = s
        .ok(
            "PATCH",
            &path,
            json!({"delivery_point_id": point["id"], "lines": [
                {"product_id": s.keg, "quantity": 2},
                {"product_id": s.keg, "quantity": 1, "kind": "sample", "free_reason": "Taste"}]}),
        )
        .await;
    assert_eq!(row["total_amount"], 200.0);
    assert_eq!(row["delivery_point_name"], "Cellar");
    assert_eq!(row["lines"][1]["unit_price"], 0.0);
    let row = s
        .ok(
            "PATCH",
            &path,
            json!({"customer_id": other, "delivery_point_id": null}),
        )
        .await;
    assert_eq!(row["total_amount"], 160.0, "{row}");
    let r = call_as(
        &s.w,
        s.w.admin,
        "PATCH",
        &path,
        Some(json!({"notes": "x"})),
        &[("if-match", "\"1\"")],
    )
    .await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED, "{}", r.body);

    let r = s
        .read(&format!(
            "/trade/sales-orders?q=bar%20c-2&status=draft&customer_id={other}"
        ))
        .await;
    assert_eq!(r["items"].as_array().unwrap().len(), 1, "{r}");
    let r = s.read("/trade/sales-orders?status=approved").await;
    assert_eq!(r["items"], json!([]));
}

#[sqlx::test(migrations = "../../migrations")]
async fn two_orders_do_not_get_the_same_last_kegs(pool: PgPool) {
    let s = shop(&pool).await;
    s.lot("A", 10, 60).await;
    let (one, two) = (s.draft(s.body(10)).await, s.draft(s.body(10)).await);
    let (a, b) = tokio::join!(
        s.step(s.w.admin, &one, "submit"),
        s.step(s.w.other, &two, "submit")
    );
    let (won, lost, first, second) = if a.status == StatusCode::OK {
        (a, b, one, two)
    } else {
        (b, a, two, one)
    };
    assert_eq!(won.status, StatusCode::OK, "{}", won.body);
    assert_eq!(won.body["status"], "approved");
    assert_eq!(won.body["lines"][0]["reserved_quantity"], 10);
    assert_eq!(won.body["lines"][0]["available_quantity"], 0);
    problem(&lost, CONFLICT, "/lines/0/quantity", "insufficient_stock");
    assert_eq!(s.order(&second).await["status"], "draft");
    assert_eq!(s.held().await, [("A".to_owned(), 10)]);
    let stock = s.read("/trade/finished-stock").await;
    assert_eq!(stock[0]["sellable"], 10, "{stock}");
    assert_eq!(stock[0]["reserved"], 10);
    assert_eq!(stock[0]["available"], 0);

    // A cancelled order makes its stock free.
    let r = s.step(s.w.admin, &first, "cancel").await;
    assert_eq!(r.body["status"], "cancelled", "{}", r.body);
    assert_eq!(r.body["lines"][0]["reserved_quantity"], 0);
    let r = s.step(s.w.admin, &second, "submit").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    // The database refuses too much stock even without the endpoint.
    let r = sqlx::query(
        "INSERT INTO sales_order_reservations (id, workspace_id, order_line_id, lot_id, quantity) \
         SELECT $1, workspace_id, order_line_id, lot_id, 1 FROM sales_order_reservations LIMIT 1",
    )
    .bind(Uuid::now_v7())
    .execute(&pool)
    .await;
    assert!(r.is_err());
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_shortage_is_partial_or_waits_and_the_oldest_lot_goes_first(pool: PgPool) {
    let s = shop(&pool).await;
    s.lot("LATE", 4, 90).await;
    s.lot("SOON", 3, 30).await;
    s.lot("OLD", 50, -1).await;
    let mut body = s.body(5);
    body["on_shortage"] = json!("partial");
    let first = s.draft(body.clone()).await;
    let r = s.step(s.w.admin, &first, "submit").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(
        s.held().await,
        [("LATE".to_owned(), 2), ("SOON".to_owned(), 3)]
    );
    body["lines"][0]["quantity"] = json!(9);
    let second = s.draft(body.clone()).await;
    let r = s.step(s.w.admin, &second, "submit").await;
    assert_eq!(r.body["lines"][0]["reserved_quantity"], 2, "{}", r.body);
    // Nothing is left: a partial order has nothing to ship, a backorder waits.
    let third = s.draft(body).await;
    let r = s.step(s.w.admin, &third, "submit").await;
    problem(&r, CONFLICT, "/lines/0/quantity", "insufficient_stock");
    let path = format!("/trade/sales-orders/{third}");
    s.ok("PATCH", &path, json!({"on_shortage": "backorder"}))
        .await;
    let r = s.step(s.w.admin, &third, "submit").await;
    assert_eq!(r.body["status"], "approved", "{}", r.body);
    assert_eq!(r.body["lines"][0]["reserved_quantity"], 0);
    s.lot("NEW", 6, 60).await;
    let r = s.step(s.w.admin, &third, "reserve").await;
    assert_eq!(r.body["lines"][0]["reserved_quantity"], 6, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_lost_or_blocked_lot_frees_its_reservations(pool: PgPool) {
    let s = shop(&pool).await;
    let lot = s.lot("A", 10, 60).await;
    let first = s.draft(s.body(6)).await;
    let second = s.draft(s.body(4)).await;
    for order in [&first, &second] {
        let r = s.step(s.w.admin, order, "submit").await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    }
    // Five kegs are lost: the newest reservation goes first, then a part of the older one.
    s.ok(
        "POST",
        &format!("/trade/finished-lots/{lot}/adjustments"),
        json!({"quantity": -5, "reason": "leak"}),
    )
    .await;
    let reserved = |v: Value| v["lines"][0]["reserved_quantity"].clone();
    assert_eq!(reserved(s.order(&first).await), 5);
    assert_eq!(reserved(s.order(&second).await), 0);

    let etag = format!(
        "\"{}\"",
        s.read(&format!("/trade/finished-lots/{lot}")).await["version"]
    );
    let r = call_as(
        &s.w,
        s.w.admin,
        "POST",
        &format!("/trade/finished-lots/{lot}/status"),
        Some(json!({"status": "blocked", "reason": "lab"})),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(reserved(s.order(&first).await), 0);
    assert_eq!(s.order(&first).await["status"], "approved");
    let r = s.step(s.w.admin, &first, "reserve").await;
    problem(&r, CONFLICT, "/lines/0/quantity", "insufficient_stock");
    s.lot("B", 6, 60).await;
    let r = s.step(s.w.admin, &first, "reserve").await;
    assert_eq!(reserved(r.body), 6);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_low_price_needs_another_person(pool: PgPool) {
    let s = shop(&pool).await;
    s.lot("A", 100, 60).await;
    let new = s.product("NEW").await;
    let reasons = |v: &Value| v["approval_reasons"].clone();
    for (line, expected) in [
        (json!({"discount_pct": 5}), json!([])),
        (json!({"unit_price": 95}), json!([])),
        (
            json!({"discount_pct": 5.01}),
            json!(["discount_over_limit"]),
        ),
        // A typed price is a discount too, also together with one.
        (json!({"unit_price": 94.99}), json!(["discount_over_limit"])),
        (
            json!({"unit_price": 97, "discount_pct": 4}),
            json!(["discount_over_limit"]),
        ),
        (
            json!({"kind": "free", "free_reason": "Gift"}),
            json!(["discount_over_limit"]),
        ),
        (
            json!({"product_id": new, "unit_price": 1000}),
            json!(["no_list_price"]),
        ),
    ] {
        let mut body = s.body(1);
        body["currency"] = json!("GBP");
        for (k, v) in line.as_object().unwrap() {
            body["lines"][0][k] = v.clone();
        }
        let order = s.draft(body).await;
        let r = s.step(s.w.other, &order, "submit").await;
        assert_eq!(r.status, StatusCode::OK, "{line} {}", r.body);
        assert_eq!(reasons(&r.body), expected, "{line}");
        let status = if expected == json!([]) {
            "approved"
        } else {
            "pending_approval"
        };
        assert_eq!(r.body["status"], status);
    }
    assert_eq!(s.held().await, [("A".to_owned(), 2)]);

    let mut body = s.body(2);
    body["lines"][0]["discount_pct"] = json!(50);
    let order = s.draft(body).await;
    s.step(s.w.admin, &order, "submit").await;
    // Field sales cannot decide, a stale version is refused, a rejection needs a reason.
    s.w.auth.add(s.w.other, s.w.ws, FIELD);
    let approve = json!({"decision": "approve"});
    let r = s.decide(s.w.other, &order, approve.clone()).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    s.w.auth
        .add(s.w.other, s.w.ws, &["sales.view", "sales.approve"]);
    let r = s.decide(s.w.other, &order, approve.clone()).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    s.w.auth.add(s.w.other, s.w.ws, OFFICE);
    let path = format!("/trade/sales-orders/{order}/decision");
    let r = call_as(
        &s.w,
        s.w.other,
        "POST",
        &path,
        Some(approve.clone()),
        &[("if-match", "\"1\"")],
    )
    .await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED, "{}", r.body);
    let r = s
        .decide(s.w.other, &order, json!({"decision": "reject"}))
        .await;
    problem(&r, INVALID, "/reason", "required");
    let no = json!({"decision": "reject", "reason": "Too low"});
    let r = s.decide(s.w.admin, &order, no.clone()).await;
    problem(&r, CONFLICT, "/decision", "own_order");
    let r = s.decide(s.w.other, &order, no).await;
    assert_eq!(r.body["status"], "rejected", "{}", r.body);

    // The rejected order is sent again and approved; the order holds its stock.
    let r = s.step(s.w.admin, &order, "submit").await;
    assert_eq!(r.body["rejection_reason"], Value::Null, "{}", r.body);
    let r = s.decide(s.w.other, &order, approve.clone()).await;
    assert_eq!(r.body["status"], "approved", "{}", r.body);
    assert_eq!(r.body["approved_by"], json!(s.w.other));
    assert_eq!(r.body["lines"][0]["reserved_quantity"], 2);

    // A change of the approved order is a new revision and needs the approval again.
    let edit = format!("/trade/sales-orders/{order}");
    let r = s
        .call(s.w.admin, "PATCH", &edit, Some(json!({"notes": "x"})))
        .await;
    problem(&r, CONFLICT, "/status", "not_editable");
    let r = s.step(s.w.admin, &order, "revise").await;
    assert_eq!(r.body["status"], "draft", "{}", r.body);
    assert_eq!(r.body["revision"], 2);
    assert_eq!(r.body["lines"][0]["reserved_quantity"], 0);
    let old: Value = sqlx::query_scalar("SELECT snapshot FROM sales_order_revisions")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(old["status"], "approved");
    assert_eq!(old["customer_name"], Value::Null);
    // The person who writes the lines is a seller of the order.
    let lines = json!({"lines": [{"product_id": s.keg, "quantity": 1, "discount_pct": 60}]});
    s.call(s.w.other, "PATCH", &edit, Some(lines)).await;
    let r = s.step(s.w.admin, &order, "submit").await;
    assert_eq!(r.body["status"], "pending_approval", "{}", r.body);
    let r = s.decide(s.w.other, &order, approve).await;
    problem(&r, INVALID, "/reason", "required");
    // Nobody else can approve in the role tables of this test, so a reason is sufficient.
    let r = s
        .decide(
            s.w.other,
            &order,
            json!({"decision": "approve", "reason": "Only approver"}),
        )
        .await;
    assert_eq!(r.body["status"], "approved", "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_own_order_waits_for_the_other_approver(pool: PgPool) {
    let s = shop(&pool).await;
    s.lot("A", 10, 60).await;
    let mut tx = pool.begin().await.unwrap();
    sqlx::query("SELECT set_config('app.workspace_id', $1, true)")
        .bind(s.w.ws.to_string())
        .execute(&mut *tx)
        .await
        .unwrap();
    api::authz::seed_roles(&mut tx, s.w.ws, "business", s.w.admin)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO role_assignments (id, workspace_id, member_id, role_id) \
         SELECT $1, m.workspace_id, m.id, r.id FROM workspace_members m \
         JOIN roles r ON r.workspace_id = m.workspace_id AND r.template_key = 'sales_office' \
         WHERE m.workspace_id = $2 AND m.user_id = $3",
    )
    .bind(Uuid::now_v7())
    .bind(s.w.ws)
    .bind(s.w.other)
    .execute(&mut *tx)
    .await
    .unwrap();
    tx.commit().await.unwrap();
    let mut body = s.body(1);
    body["lines"][0]["discount_pct"] = json!(50);
    let order = s.draft(body).await;
    s.step(s.w.admin, &order, "submit").await;
    let own = json!({"decision": "approve", "reason": "I want to"});
    let r = s.decide(s.w.admin, &order, own).await;
    problem(&r, CONFLICT, "/decision", "own_order");
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_old_draft_does_not_keep_an_old_price_limit(pool: PgPool) {
    let s = shop(&pool).await;
    s.lot("A", 10, 60).await;
    let order = s.draft(s.body(1)).await;
    sqlx::query("UPDATE price_list_items SET unit_price = 200")
        .execute(&pool)
        .await
        .unwrap();
    let r = s.step(s.w.admin, &order, "submit").await;
    assert_eq!(r.body["status"], "pending_approval", "{}", r.body);
    assert_eq!(r.body["lines"][0]["list_price"], 200.0);
    assert_eq!(r.body["lines"][0]["unit_price"], 100.0);
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_customer_is_checked(pool: PgPool) {
    let s = shop(&pool).await;
    s.lot("A", 10, 60).await;
    let customer = format!("/trade/customers/{}", s.customer);
    let order = s.draft(s.body(1)).await;
    for status in ["passive", "candidate"] {
        s.ok("PATCH", &customer, json!({"status": status})).await;
        let r = s.step(s.w.admin, &order, "submit").await;
        problem(&r, CONFLICT, "/customer_id", "customer_not_active");
    }
    s.ok(
        "PATCH",
        &customer,
        json!({"status": "active", "alcohol_licence_expires_on": "2026-01-01"}),
    )
    .await;
    let r = s.step(s.w.admin, &order, "submit").await;
    problem(&r, CONFLICT, "/customer_id", "licence_expired");
    s.ok(
        "PATCH",
        &customer,
        json!({"alcohol_licence_no": null, "alcohol_licence_expires_on": null,
               "status": "blocked", "block_reason": "Late payment"}),
    )
    .await;
    // An order for a blocked customer needs an approval.
    let r = s.step(s.w.admin, &order, "submit").await;
    assert_eq!(r.body["status"], "pending_approval", "{}", r.body);
    assert_eq!(r.body["approval_reasons"], json!(["customer_blocked"]));
    assert_eq!(r.body["warnings"], json!(["licence_missing"]));
    let r = s
        .decide(s.w.other, &order, json!({"decision": "approve"}))
        .await;
    assert_eq!(r.body["status"], "approved", "{}", r.body);

    // The approver did not see a block that came after the submit step.
    s.ok("PATCH", &customer, json!({"status": "active"})).await;
    let mut body = s.body(1);
    body["lines"][0]["discount_pct"] = json!(50);
    let order = s.draft(body).await;
    s.step(s.w.admin, &order, "submit").await;
    s.ok(
        "PATCH",
        &customer,
        json!({"status": "blocked", "block_reason": "Late payment"}),
    )
    .await;
    let r = s
        .decide(s.w.other, &order, json!({"decision": "approve"}))
        .await;
    problem(&r, CONFLICT, "/customer_id", "customer_blocked");
}

#[sqlx::test(migrations = "../../migrations")]
async fn each_role_sees_only_its_part(pool: PgPool) {
    let s = shop(&pool).await;
    s.lot("A", 10, 60).await;
    let own = s.bar("C-2", Some(s.w.other)).await;
    let mut body = s.body(1);
    body["notes"] = json!("Hidden note");
    body["lines"] = json!([
        {"product_id": s.keg, "quantity": 1, "unit_price": 777},
        {"product_id": s.keg, "quantity": 1, "kind": "free", "free_reason": "Hidden gift"}]);
    let foreign = s.draft(body).await;
    let path = format!("/trade/sales-orders/{foreign}");

    // Field sales works with the orders of its customers only.
    s.w.auth.add(s.w.other, s.w.ws, FIELD);
    let mut mine = s.body(1);
    let r = s
        .call(s.w.other, "POST", "/trade/sales-orders", Some(mine.clone()))
        .await;
    problem(&r, INVALID, "/customer_id", "reference_not_found");
    mine["customer_id"] = json!(own);
    let r = s
        .call(s.w.other, "POST", "/trade/sales-orders", Some(mine))
        .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let mine = id(&r.body).to_owned();
    let r = s.call(s.w.other, "GET", "/trade/sales-orders", None).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1, "{}", r.body);
    let step = Some(json!({"action": "cancel", "reason": "x"}));
    for (method, path, body) in [
        ("GET", path.clone(), None),
        ("PATCH", path.clone(), Some(json!({"notes": "x"}))),
        ("POST", format!("{path}/status"), step),
        ("POST", format!("{path}/repeat"), Some(json!({}))),
    ] {
        let r = s.call(s.w.other, method, &path, body).await;
        assert_eq!(r.status, StatusCode::NOT_FOUND, "{method} {path}");
    }
    let give = json!({"customer_id": s.customer});
    let edit = format!("/trade/sales-orders/{mine}");
    let r = s.call(s.w.other, "PATCH", &edit, Some(give)).await;
    problem(&r, INVALID, "/customer_id", "reference_not_found");
    let r = s.step(s.w.other, &mine, "submit").await;
    assert_eq!(r.body["status"], "approved", "{}", r.body);

    // A role that only reads sees no price and no note; the driver sees no order here.
    let preset = |key: &str| -> Vec<&'static str> {
        let role = api::authz::PRESETS.iter().find(|r| r.key == key).unwrap();
        role.permissions.iter().map(|p| p.as_str()).collect()
    };
    for role in ["warehouse", "brewmaster", "quality", "viewer"] {
        s.w.auth.add(s.w.other, s.w.ws, &preset(role));
        let one = s.call(s.w.other, "GET", &path, None).await;
        let list = s.call(s.w.other, "GET", "/trade/sales-orders", None).await;
        for r in [&one, &list] {
            assert_eq!(r.status, StatusCode::OK, "{role} {}", r.body);
            assert!(!shows_price_or_note(&r.body), "{}", r.body);
        }
        assert_eq!(one.body["total_amount"], Value::Null);
        assert_eq!(one.body["lines"][0]["quantity"], 1);
        let r = s.step(s.w.other, &foreign, "submit").await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{role} {}", r.body);
    }
    for role in ["driver", "operator", "technical_service"] {
        s.w.auth.add(s.w.other, s.w.ws, &preset(role));
        for path in [&path, "/trade/sales-orders"] {
            let r = s.call(s.w.other, "GET", path, None).await;
            assert_eq!(r.status, StatusCode::FORBIDDEN, "{role} {}", r.body);
        }
    }
    let audit: Vec<String> = sqlx::query_scalar(
        "SELECT coalesce(previous_value::text, '') || coalesce(new_value::text, '') \
         FROM audit_log WHERE record_kind = 'sales_order'",
    )
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(audit.len(), 3);
    for value in audit {
        assert!(!value.contains("Hidden") && !value.contains("Bar C-"));
    }
    // Another workspace does not see the order.
    let far = shop(&pool).await;
    let r = far.call(far.w.admin, "GET", &path, None).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_order_is_repeated_and_made_from_a_template(pool: PgPool) {
    let s = shop(&pool).await;
    let mut body = s.body(4);
    body["lines"].as_array_mut().unwrap().push(
        json!({"product_id": s.keg, "quantity": 1, "kind": "sample", "free_reason": "Taste"}),
    );
    let first = s.draft(body).await;
    sqlx::query("UPDATE price_list_items SET unit_price = 120")
        .execute(&pool)
        .await
        .unwrap();
    let again = s
        .ok(
            "POST",
            &format!("/trade/sales-orders/{first}/repeat"),
            json!({}),
        )
        .await;
    assert_ne!(id(&again), first);
    assert_eq!(again["status"], "draft");
    assert_eq!(again["lines"].as_array().unwrap().len(), 1, "{again}");
    assert_eq!(again["subtotal"], 480.0);
    assert_eq!(again["tax_total"], 96.0);

    let templates = format!("/trade/customers/{}/order-templates", s.customer);
    let new = json!({"name": "Weekly", "lines": [{"product_id": s.keg, "quantity": 7}]});
    let row = s.ok("POST", &templates, new.clone()).await;
    let r = s.call(s.w.admin, "POST", &templates, Some(new)).await;
    problem(&r, CONFLICT, "/name", "duplicate");
    let bad = json!({"name": "X", "lines": [{"product_id": Uuid::now_v7(), "quantity": 7}]});
    let r = s.call(s.w.admin, "POST", &templates, Some(bad)).await;
    problem(&r, INVALID, "/lines/0/product_id", "reference_not_found");
    let one = format!("/trade/order-templates/{}", id(&row));
    let orders = format!("{one}/orders");
    let made = s.ok("POST", &orders, json!({})).await;
    assert_eq!(made["subtotal"], 840.0, "{made}");

    s.w.auth.add(s.w.other, s.w.ws, FIELD);
    for (method, path, body) in [
        ("GET", &templates, None),
        ("PATCH", &one, Some(json!({"name": "Mine"}))),
        ("POST", &orders, Some(json!({}))),
    ] {
        let r = s.call(s.w.other, method, path, body).await;
        assert_eq!(r.status, StatusCode::NOT_FOUND, "{path} {}", r.body);
    }
    let off = |etag: &'static str| {
        let change = json!({"active": false, "lines": [{"product_id": s.keg, "quantity": 2}]});
        let (s, one) = (&s, &one);
        async move {
            call_as(
                &s.w,
                s.w.admin,
                "PATCH",
                one,
                Some(change),
                &[("if-match", etag)],
            )
            .await
        }
    };
    let r = off("\"9\"").await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED, "{}", r.body);
    let r = off("\"1\"").await;
    assert_eq!(r.body["lines"][0]["quantity"], 2, "{}", r.body);
    let r = s.call(s.w.admin, "POST", &orders, Some(json!({}))).await;
    problem(&r, CONFLICT, "/id", "not_active");
    assert_eq!(s.read(&templates).await[0]["active"], false);
}

/// Looks for the hidden price and notes in every value. Identifiers and times are random text
/// that can hold the digits of the price, so they are not values to search.
fn shows_price_or_note(value: &Value) -> bool {
    match value {
        Value::Number(n) => n.to_string().contains("777"),
        Value::String(s) => {
            s.parse::<uuid::Uuid>().is_err()
                && chrono::DateTime::parse_from_rfc3339(s).is_err()
                && (s.contains("777") || s.contains("Hidden"))
        }
        Value::Array(items) => items.iter().any(shows_price_or_note),
        Value::Object(map) => map.values().any(shows_price_or_note),
        Value::Null | Value::Bool(_) => false,
    }
}
