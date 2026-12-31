//! Endpoint tests of the complaints and the customer returns (PS12, #2276). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, patch, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::Reply;
use uuid::Uuid;

/// The rights of the preset roles that matter here.
const ADMIN: &[&str] = &[
    "complaints.view",
    "complaints.create",
    "complaints.manage",
    "complaints.return",
    "sales.view",
    "sales.manage",
    "sales.approve",
    "packaging.view",
    "packaging.manage",
    "release.approve",
];
const OFFICE: &[&str] = &[
    "complaints.view",
    "complaints.create",
    "complaints.manage",
    "complaints.return",
    "sales.view",
    "sales.manage",
    "sales.approve",
    "packaging.view",
];
const FIELD: &[&str] = &[
    "complaints.view",
    "complaints.create",
    "complaints.manage",
    "sales.view",
    "sales.manage",
];
const QUALITY: &[&str] = &[
    "complaints.view",
    "complaints.create",
    "complaints.manage",
    "complaints.return",
    "sales.view",
    "packaging.view",
    "release.approve",
];
const WAREHOUSE: &[&str] = &[
    "complaints.view",
    "complaints.return",
    "sales.view",
    "delivery.perform",
    "warehouse.manage",
    "packaging.view",
];
const DRIVER: &[&str] = &["complaints.create", "sales.view", "delivery.perform"];
const SERVICE: &[&str] = &["complaints.view", "service.view", "service.manage"];

struct Setup {
    w: World,
    batch: Uuid,
    product: Uuid,
    other_product: Uuid,
    container: Uuid,
    warehouse: Uuid,
    /// A customer of nobody and a customer of the other user.
    office_customer: Uuid,
    field_customer: Uuid,
    /// A lot of four kegs in quarantine.
    lot: String,
}

async fn run(pool: &PgPool, sql: &'static str, ids: &[Uuid]) {
    let mut q = sqlx::query(sql);
    for id in ids {
        q = q.bind(*id);
    }
    q.execute(pool).await.unwrap();
}

async fn setup(pool: &PgPool) -> Setup {
    let w = world(pool).await;
    let ws = w.ws;
    let id = Uuid::now_v7;
    run(
        pool,
        "UPDATE workspaces SET mode = 'business' WHERE id = $1",
        &[ws],
    )
    .await;
    sqlx::query(
        "INSERT INTO entitlements (id, workspace_id, feature, source, valid_from, valid_until)
         VALUES ($1, $2, $3, 'promo', now() - interval '1 day', now() + interval '1 day')",
    )
    .bind(id())
    .bind(ws)
    .bind(billing::PAID_FEATURE)
    .execute(pool)
    .await
    .unwrap();
    let (recipe, version, batch, package) = (id(), id(), id(), id());
    let (pack_run, line, product, other_product) = (id(), id(), id(), id());
    let (container, warehouse, office_customer, field_customer) = (id(), id(), id(), id());
    for (sql, ids) in [
        (
            "INSERT INTO recipes (id, workspace_id, name) VALUES ($1, $2, 'Pale')",
            vec![recipe, ws],
        ),
        (
            "INSERT INTO recipe_versions (id, workspace_id, recipe_id, number, status, approved_at, \
                 approved_by, batch_volume_l, efficiency_pct) \
             VALUES ($1, $2, $3, 1, 'approved', now(), $4, 120, 72)",
            vec![version, ws, recipe, w.admin],
        ),
        (
            "INSERT INTO batches (id, workspace_id, code, recipe_version_id) \
             VALUES ($1, $2, 'B-1', $3)",
            vec![batch, ws, version],
        ),
        (
            "INSERT INTO package_types (id, workspace_id, name, kind, volume_l) \
             VALUES ($1, $2, 'Keg 30', 'keg', 30)",
            vec![package, ws],
        ),
        (
            "INSERT INTO packaging_runs (id, workspace_id, batch_id, package_type_id) \
             VALUES ($1, $2, $3, $4)",
            vec![pack_run, ws, batch, package],
        ),
        (
            "INSERT INTO packaging_run_lines (id, workspace_id, run_id, batch_id, \
                 package_type_id, quantity, volume_l, lot_code) \
             VALUES ($1, $2, $3, $4, $5, 4, 120, 'B-1')",
            vec![line, ws, pack_run, batch, package],
        ),
        (
            "INSERT INTO finished_products (id, workspace_id, code, name, package_type_id) \
             VALUES ($1, $2, 'PA', 'Pale keg', $3)",
            vec![product, ws, package],
        ),
        (
            "INSERT INTO finished_products (id, workspace_id, code, name, package_type_id) \
             VALUES ($1, $2, 'ST', 'Stout keg', $3)",
            vec![other_product, ws, package],
        ),
        (
            "INSERT INTO container (id, workspace_id, serial_number, package_type_id, \
                 last_fill_line_id) VALUES ($1, $2, 'K-1', $3, $4)",
            vec![container, ws, package, line],
        ),
        (
            "INSERT INTO warehouses (id, workspace_id, code, name) VALUES ($1, $2, 'M', 'Main')",
            vec![warehouse, ws],
        ),
        (
            "INSERT INTO customers (id, workspace_id, code, kind, legal_name) \
             VALUES ($1, $2, 'C-1', 'bar', 'Office Bar')",
            vec![office_customer, ws],
        ),
        (
            "INSERT INTO customers (id, workspace_id, code, kind, legal_name, sales_rep_id) \
             VALUES ($1, $2, 'C-2', 'bar', 'Field Bar', $3)",
            vec![field_customer, ws, w.other],
        ),
    ] {
        run(pool, sql, &ids).await;
    }
    w.auth.add(w.admin, ws, ADMIN);
    w.auth.add(w.other, ws, FIELD);
    let lot = created(
        &w,
        "/trade/finished-lots",
        json!({"packaging_run_line_id": line, "finished_product_id": product}),
    )
    .await;
    Setup {
        batch,
        product,
        other_product,
        container,
        warehouse,
        office_customer,
        field_customer,
        lot: id_of(&lot).to_owned(),
        w,
    }
}

fn id_of(v: &Value) -> &str {
    v["id"].as_str().unwrap()
}

async fn created(w: &World, path: &str, body: Value) -> Value {
    let r = post(w, path, body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{path} {}", r.body);
    r.body
}

async fn as_other(w: &World, method: &str, path: &str, body: Option<Value>) -> Reply {
    let key = Uuid::now_v7().to_string();
    let headers = [("idempotency-key", key.as_str())];
    call_as(w, w.other, method, path, body, &headers).await
}

/// `POST {path}/{tail}` on the current version of the record.
async fn step_as(w: &World, user: Uuid, path: &str, tail: &str, body: Value) -> Reply {
    let etag = get(w, path).await.header("etag").to_owned();
    let path = format!("{path}/{tail}");
    call_as(w, user, "POST", &path, Some(body), &[("if-match", &etag)]).await
}

async fn step(w: &World, path: &str, tail: &str, body: Value) -> Value {
    let r = step_as(w, w.admin, path, tail, body).await;
    assert_eq!(r.status, StatusCode::OK, "{path}/{tail} {}", r.body);
    r.body
}

#[track_caller]
fn refused(r: &Reply, status: StatusCode, field: &str, code: &str) {
    assert_eq!(r.status, status, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], field, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], code, "{}", r.body);
}

const INVALID: StatusCode = StatusCode::UNPROCESSABLE_ENTITY;
const CONFLICT: StatusCode = StatusCode::CONFLICT;

impl Setup {
    async fn complaint(&self, customer: Uuid) -> String {
        let body = json!({"customer_id": customer, "container_id": self.container,
                          "kind": "carbonation", "description": "Flat"});
        let c = created(&self.w, "/trade/complaints", body).await;
        format!("/trade/complaints/{}", id_of(&c))
    }

    /// An expected return of `quantity` kegs of the lot.
    async fn expected(&self, quantity: i32) -> (String, String) {
        let r = created(
            &self.w,
            "/trade/customer-returns",
            json!({"customer_id": self.office_customer, "warehouse_id": self.warehouse,
                   "lines": [{"lot_id": self.lot, "quantity_expected": quantity}]}),
        )
        .await;
        let line = id_of(&r["lines"][0]).to_owned();
        (format!("/trade/customer-returns/{}", id_of(&r)), line)
    }

    async fn received(&self, quantity: i32) -> (String, String) {
        let (path, line) = self.expected(quantity).await;
        let body = json!({"lines": [{"line_id": line, "quantity": quantity}]});
        step(&self.w, &path, "receive", body).await;
        (path, line)
    }

    async fn stock(&self) -> (i64, i64) {
        let row = get(&self.w, "/trade/finished-stock").await.body[0].clone();
        (
            row["sellable"].as_i64().unwrap(),
            row["quarantine"].as_i64().unwrap(),
        )
    }

    async fn make_sellable(&self) {
        run(
            &self.w.pool,
            "INSERT INTO releases (id, workspace_id, batch_id, decision, decided_by) \
             VALUES ($1, $2, $3, 'released', $4)",
            &[Uuid::now_v7(), self.w.ws, self.batch, self.w.admin],
        )
        .await;
        let path = format!("/trade/finished-lots/{}", self.lot);
        step(&self.w, &path, "status", json!({"status": "sellable"})).await;
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_scanned_container_gives_the_lot_and_a_second_complaint_warns(pool: PgPool) {
    let s = setup(&pool).await;
    let path = s.complaint(s.office_customer).await;
    let c = get(&s.w, &path).await.body;
    assert_eq!(c["lot_id"], s.lot, "{c}");
    assert_eq!(c["lot_code"], "B-1");
    assert_eq!(c["product_id"], s.product.to_string());
    assert_eq!(c["container_serial"], "K-1");
    assert_eq!(c["customer_name"], "Office Bar");
    assert_eq!(c["status"], "new");
    assert_eq!(c["same_lot_count"], 0);
    assert!(c["number"].as_str().unwrap().starts_with("SK-"), "{c}");
    assert_eq!(c["events"].as_array().unwrap().len(), 1);

    s.complaint(s.field_customer).await;
    assert_eq!(get(&s.w, &path).await.body["same_lot_count"], 1);
    let list = get(&s.w, &format!("/trade/complaints?lot_id={}", s.lot)).await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 2);

    let base = json!({"customer_id": s.office_customer, "kind": "taste"});
    let with = |more: Value| {
        let mut body = base.clone();
        for (k, v) in more.as_object().unwrap() {
            body[k] = v.clone();
        }
        body
    };
    let unknown = Uuid::now_v7();
    for (more, field, code) in [
        (json!({}), "/product_id", "required"),
        (
            json!({"product_id": unknown}),
            "/product_id",
            "reference_not_found",
        ),
        (json!({"lot_id": unknown}), "/lot_id", "reference_not_found"),
        (
            json!({"lot_id": s.lot, "product_id": s.other_product}),
            "/lot_id",
            "product_mismatch",
        ),
        (
            json!({"container_id": unknown}),
            "/container_id",
            "reference_not_found",
        ),
        (
            json!({"container_id": s.container, "delivery_point_id": unknown}),
            "/delivery_point_id",
            "reference_not_found",
        ),
        (
            json!({"customer_id": unknown, "lot_id": s.lot}),
            "/customer_id",
            "reference_not_found",
        ),
        (
            json!({"kind": "smell", "lot_id": s.lot}),
            "/kind",
            "invalid_value",
        ),
        (
            json!({"kind": "other", "lot_id": s.lot}),
            "/description",
            "required",
        ),
        (
            json!({"occurred_at": "2999-01-01T00:00:00Z", "lot_id": s.lot}),
            "/occurred_at",
            "out_of_range",
        ),
    ] {
        let r = post(&s.w, "/trade/complaints", with(more)).await;
        refused(&r, INVALID, field, code);
    }
    // A late delivery has no product. A container that held another beer gives no lot.
    created(&s.w, "/trade/complaints", with(json!({"kind": "delivery"}))).await;
    let c = created(
        &s.w,
        "/trade/complaints",
        with(json!({"container_id": s.container, "product_id": s.other_product})),
    )
    .await;
    assert_eq!(c["lot_id"], Value::Null, "{c}");
}

/// Another container does not keep the lot of the old one: the warning and the deviation record
/// would name the wrong batch.
#[sqlx::test(migrations = "../../migrations")]
async fn another_container_replaces_the_lot(pool: PgPool) {
    let s = setup(&pool).await;
    let w = &s.w;
    let empty = Uuid::now_v7();
    run(
        &pool,
        "INSERT INTO container (id, workspace_id, serial_number, package_type_id) \
         SELECT $1, workspace_id, 'K-2', package_type_id FROM container WHERE id = $2",
        &[empty, s.container],
    )
    .await;
    let path = s.complaint(s.office_customer).await;
    let change = async |body: Value| {
        let etag = get(w, &path).await.header("etag").to_owned();
        patch(w, &path, body, &etag).await
    };
    let r = change(json!({"container_id": empty})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["lot_id"], Value::Null, "{}", r.body);
    assert_eq!(r.body["product_id"], s.product.to_string());
    let r = change(json!({"container_id": s.container})).await;
    assert_eq!(r.body["lot_id"], s.lot, "{}", r.body);
    // A lot in the same change wins, and the lot stays when the container goes away.
    let r = change(json!({"container_id": empty, "lot_id": s.lot})).await;
    assert_eq!(r.body["lot_id"], s.lot, "{}", r.body);
    let r = change(json!({"container_id": null})).await;
    assert_eq!(r.body["lot_id"], s.lot, "{}", r.body);

    // With a deviation record the lot is fixed.
    change(json!({"container_id": s.container})).await;
    step(w, &path, "deviation", json!({})).await;
    let r = change(json!({"container_id": empty})).await;
    refused(&r, CONFLICT, "/lot_id", "deviation_open");
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_complaint_goes_one_step_at_a_time_and_closes_with_a_result(pool: PgPool) {
    let s = setup(&pool).await;
    let w = &s.w;
    let path = s.complaint(s.office_customer).await;
    let r = post(w, &format!("{path}/status"), json!({"status": "reviewing"})).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED, "{}", r.body);
    let jump = json!({"status": "decision"});
    let r = step_as(w, w.admin, &path, "status", jump.clone()).await;
    refused(&r, CONFLICT, "/status", "invalid_transition");

    step(w, &path, "status", json!({"status": "reviewing"})).await;
    let old = patch(w, &path, json!({"severity": "high"}), "\"1\"").await;
    assert_eq!(old.status, StatusCode::PRECONDITION_FAILED, "{}", old.body);
    let etag = get(w, &path).await.header("etag").to_owned();
    let r = patch(w, &path, json!({"severity": "high"}), &etag).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let etag = r.header("etag").to_owned();
    for field in ["customer_id", "status", "number"] {
        let r = patch(w, &path, json!({field: "x"}), &etag).await;
        refused(&r, INVALID, &format!("/{field}"), "read_only");
    }
    step(w, &path, "status", jump).await;
    let r = step_as(w, w.admin, &path, "status", json!({"status": "applying"})).await;
    refused(&r, INVALID, "/note", "required");
    let apply = json!({"status": "applying", "note": "Take the keg back"});
    step(w, &path, "status", apply).await;

    // The complaint stays open while its return is open.
    let complaint_id = path.rsplit('/').next().unwrap();
    let mut body = json!({"customer_id": s.field_customer, "complaint_id": complaint_id,
        "warehouse_id": s.warehouse,
        "lines": [{"product_id": s.product, "quantity_expected": 1}]});
    let r = post(w, "/trade/customer-returns", body.clone()).await;
    refused(&r, INVALID, "/complaint_id", "reference_not_found");
    body["customer_id"] = json!(s.office_customer);
    let ret = created(w, "/trade/customer-returns", body.clone()).await;
    let ret = format!("/trade/customer-returns/{}", id_of(&ret));
    let close = json!({"status": "closed", "note": "New keg sent"});
    let r = step_as(w, w.admin, &path, "status", close.clone()).await;
    refused(&r, CONFLICT, "/status", "return_open");
    step(w, &ret, "cancel", json!({"reason": "Customer keeps it"})).await;
    let done = step(w, &path, "status", close).await;
    assert_eq!(done["resolution"], "New keg sent");
    assert!(done["resolved_at"].is_string(), "{done}");
    assert_eq!(done["events"].as_array().unwrap().len(), 5);
    assert_eq!(done["events"][3]["note"], "Take the keg back");

    // A closed complaint does not change and takes no return.
    let etag = get(w, &path).await.header("etag").to_owned();
    let r = patch(w, &path, json!({"severity": "low"}), &etag).await;
    refused(&r, CONFLICT, "/status", "complaint_closed");
    let r = post(w, "/trade/customer-returns", body).await;
    refused(&r, CONFLICT, "/complaint_id", "complaint_closed");

    // Names and free text are not in the audit chain.
    let audit: Vec<String> = sqlx::query_scalar(
        "SELECT coalesce(previous_value::text, '') || new_value::text FROM audit_log \
         WHERE workspace_id = $1 AND record_kind IN ('complaint', 'customer_return')",
    )
    .bind(w.ws)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(audit.len(), 8, "{audit:?}");
    for text in ["Flat", "Office Bar", "New keg sent", "Customer keeps it"] {
        assert!(!audit.iter().any(|a| a.contains(text)), "{text}");
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_returned_package_is_not_for_sale_before_the_decision(pool: PgPool) {
    let s = setup(&pool).await;
    let w = &s.w;
    s.make_sellable().await;
    assert_eq!(s.stock().await, (4, 0));

    let (path, line) = s.expected(3).await;
    let decide = |kind: &str, quantity: i32| json!({"line_id": line, "decision": kind, "quantity": quantity, "reason": "Checked"});
    let r = step_as(w, w.admin, &path, "decisions", decide("resellable", 1)).await;
    refused(&r, CONFLICT, "/status", "not_allowed_in_status");
    for (body, field, code) in [
        (json!({"lines": []}), "/lines", "required"),
        (
            json!({"lines": [{"line_id": Uuid::now_v7(), "quantity": 1}]}),
            "/lines/0/line_id",
            "reference_not_found",
        ),
        (
            json!({"lines": [{"line_id": line, "quantity": 1}, {"line_id": line, "quantity": 1}]}),
            "/lines/1/line_id",
            "duplicate",
        ),
        (
            json!({"lines": [{"line_id": line, "quantity": -1}]}),
            "/lines/0/quantity",
            "out_of_range",
        ),
    ] {
        let r = step_as(w, w.admin, &path, "receive", body).await;
        refused(&r, INVALID, field, code);
    }

    // The warehouse receives; the goods wait apart from the stock.
    w.auth.add(w.other, w.ws, WAREHOUSE);
    let body = json!({"lines": [{"line_id": line, "quantity": 3}]});
    let r = step_as(w, w.other, &path, "receive", body.clone()).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "received");
    assert_eq!(r.body["lines"][0]["quantity_held"], 3);
    assert_eq!(s.stock().await, (4, 0));
    let r = step_as(w, w.admin, &path, "receive", body).await;
    refused(&r, CONFLICT, "/status", "not_allowed_in_status");
    let r = step_as(w, w.admin, &path, "cancel", json!({"reason": "x"})).await;
    refused(&r, CONFLICT, "/status", "not_allowed_in_status");

    // The warehouse does not decide. The sales office does not put goods on sale.
    let r = step_as(w, w.other, &path, "decisions", decide("destroy", 1)).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    w.auth.add(w.other, w.ws, OFFICE);
    let r = step_as(w, w.other, &path, "decisions", decide("resellable", 1)).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    assert_eq!(s.stock().await, (4, 0));

    w.auth.add(w.other, w.ws, QUALITY);
    let r = step_as(w, w.other, &path, "decisions", decide("resellable", 4)).await;
    refused(&r, CONFLICT, "/quantity", "insufficient_stock");
    let r = step_as(w, w.other, &path, "decisions", decide("resellable", 0)).await;
    refused(&r, INVALID, "/quantity", "out_of_range");
    let bare = json!({"line_id": line, "decision": "destroy", "quantity": 1});
    let r = step_as(w, w.other, &path, "decisions", bare).await;
    refused(&r, INVALID, "/reason", "required");
    let r = step_as(w, w.other, &path, "decisions", decide("resellable", 1)).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "received");
    assert_eq!(s.stock().await, (5, 0));
    step(w, &path, "decisions", decide("destroy", 1)).await;
    let done = step(w, &path, "decisions", decide("reprocess", 1)).await;
    assert_eq!(done["status"], "decided", "{done}");
    assert_eq!(done["lines"][0]["quantity_received"], 3);
    assert_eq!(done["lines"][0]["quantity_held"], 0);
    assert_eq!(done["lines"][0]["movements"].as_array().unwrap().len(), 4);
    assert_eq!(s.stock().await, (5, 0));
    let r = step_as(w, w.admin, &path, "decisions", decide("destroy", 1)).await;
    refused(&r, CONFLICT, "/status", "not_allowed_in_status");

    // The movement of the lot names the decision.
    let lot = get(w, &format!("/trade/finished-lots/{}", s.lot)).await;
    assert_eq!(lot.body["movements"][1]["kind"], "return", "{}", lot.body);
    let linked: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM finished_goods_movements f JOIN customer_return_movements m \
             ON m.id = f.reference_id AND m.quantity = f.quantity AND m.kind = 'resellable' \
         WHERE f.reference_kind = 'customer_return_movement'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(linked, 1);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_package_goes_back_only_into_a_known_lot_that_exists(pool: PgPool) {
    let s = setup(&pool).await;
    let w = &s.w;
    // The lot waits in quarantine: a resellable package waits with it.
    let (path, line) = s.received(1).await;
    let body = json!({"line_id": line, "decision": "resellable", "quantity": 1});
    step(w, &path, "decisions", body).await;
    assert_eq!(s.stock().await, (0, 5));

    // A return without a lot.
    let r = created(
        w,
        "/trade/customer-returns",
        json!({"customer_id": s.office_customer,
               "lines": [{"product_id": s.product, "quantity_expected": 2},
                         {"product_id": s.other_product, "quantity_expected": 1}]}),
    )
    .await;
    let path = format!("/trade/customer-returns/{}", id_of(&r));
    let (line, stout) = (id_of(&r["lines"][0]), id_of(&r["lines"][1]));
    let arrive = json!({"lines": [{"line_id": line, "quantity": 2},
                                  {"line_id": stout, "quantity": 1}]});
    let r = step_as(w, w.admin, &path, "receive", arrive.clone()).await;
    refused(&r, INVALID, "/warehouse_id", "required");
    let mut arrive = arrive;
    arrive["warehouse_id"] = json!(s.warehouse);
    step(w, &path, "receive", arrive).await;
    let mut body = json!({"line_id": line, "decision": "resellable", "quantity": 1});
    let r = step_as(w, w.admin, &path, "decisions", body.clone()).await;
    refused(&r, INVALID, "/lot_id", "required");
    // The refused decision left nothing behind.
    let now = get(w, &path).await.body;
    assert_eq!(now["lines"][0]["quantity_held"], 2, "{now}");
    let wrong = json!({"line_id": stout, "decision": "resellable", "quantity": 1,
                       "lot_id": s.lot});
    let r = step_as(w, w.admin, &path, "decisions", wrong).await;
    refused(&r, INVALID, "/lot_id", "product_mismatch");
    body["lot_id"] = json!(s.lot);
    let now = step(w, &path, "decisions", body.clone()).await;
    assert_eq!(now["lines"][0]["lot_id"], s.lot);
    assert_eq!(s.stock().await, (0, 6));
    body["lot_id"] = json!(Uuid::now_v7());
    let r = step_as(w, w.admin, &path, "decisions", body.clone()).await;
    refused(&r, CONFLICT, "/lot_id", "lot_already_set");

    // A destroyed lot takes nothing.
    let lot = format!("/trade/finished-lots/{}", s.lot);
    let destroy = json!({"status": "destroyed", "reason": "Infected"});
    step(w, &lot, "status", destroy).await;
    body["lot_id"] = Value::Null;
    let r = step_as(w, w.admin, &path, "decisions", body).await;
    refused(&r, CONFLICT, "/lot_id", "lot_destroyed");
}

#[sqlx::test(migrations = "../../migrations")]
async fn an_expected_return_changes_until_it_arrives(pool: PgPool) {
    let s = setup(&pool).await;
    let w = &s.w;
    let (path, _) = s.expected(1).await;
    let change = json!({"notes": "Call first", "lines": [
        {"product_id": s.product, "quantity_expected": 2},
        {"lot_id": s.lot, "quantity_expected": 1}]});
    let r = patch(w, &path, change.clone(), "\"1\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["lines"].as_array().unwrap().len(), 2);
    assert_eq!(r.body["lines"][1]["product_id"], s.product.to_string());
    let etag = r.header("etag").to_owned();
    for (body, field, code) in [
        (json!({"lines": []}), "/lines", "out_of_range"),
        (
            json!({"lines": [{"quantity_expected": 1}]}),
            "/lines/0/product_id",
            "required",
        ),
        (
            json!({"lines": [{"lot_id": s.lot, "quantity_expected": 0}]}),
            "/lines/0/quantity_expected",
            "out_of_range",
        ),
        (
            json!({"warehouse_id": Uuid::now_v7()}),
            "/warehouse_id",
            "reference_not_found",
        ),
        (json!({"status": "decided"}), "/status", "read_only"),
    ] {
        refused(&patch(w, &path, body, &etag).await, INVALID, field, code);
    }
    step(w, &path, "cancel", json!({"reason": "Sold"})).await;
    let etag = get(w, &path).await.header("etag").to_owned();
    let r = patch(w, &path, change, &etag).await;
    refused(&r, CONFLICT, "/status", "not_allowed_in_status");
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_compensation_is_given_one_time_and_only_by_the_office(pool: PgPool) {
    let s = setup(&pool).await;
    let w = &s.w;
    let path = s.complaint(s.field_customer).await;
    let credit = json!({"kind": "credit", "amount": 45.5, "currency": "GBP"});
    let r = step_as(w, w.admin, &path, "compensation", credit.clone()).await;
    refused(&r, CONFLICT, "/status", "not_allowed_in_status");
    let ret = created(
        w,
        "/trade/customer-returns",
        json!({"customer_id": s.field_customer, "complaint_id": path.rsplit('/').next().unwrap(),
               "lines": [{"lot_id": s.lot, "quantity_expected": 1}]}),
    )
    .await;
    let ret = format!("/trade/customer-returns/{}", id_of(&ret));
    for status in ["reviewing", "decision"] {
        step(w, &path, "status", json!({"status": status})).await;
    }
    for (body, field) in [
        (json!({"kind": "gift"}), "/kind"),
        (json!({"kind": "credit", "currency": "GBP"}), "/amount"),
        (
            json!({"kind": "credit", "amount": 0.0, "currency": "GBP"}),
            "/amount",
        ),
        (json!({"kind": "credit", "amount": 5.0}), "/currency"),
        (json!({"kind": "replacement", "amount": 5.0}), "/amount"),
    ] {
        let r = step_as(w, w.admin, &path, "compensation", body).await;
        assert_eq!(r.status, INVALID, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], field, "{}", r.body);
    }
    // Field sales proposes nothing here: the office decides about money.
    let r = step_as(w, w.other, &path, "compensation", credit.clone()).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let c = step(w, &path, "compensation", credit.clone()).await;
    assert_eq!(c["compensation_amount"], 45.5);
    let replacement = json!({"kind": "replacement", "note": "Next tour"});
    let r = step_as(w, w.admin, &ret, "compensation", replacement.clone()).await;
    refused(&r, CONFLICT, "/kind", "already_compensated");
    let c = step(w, &path, "compensation", json!({"kind": "none"})).await;
    assert_eq!(c["compensation_amount"], Value::Null);
    let r = step(w, &ret, "compensation", replacement).await;
    assert_eq!(r["compensation_kind"], "replacement");
    let r = step_as(w, w.admin, &path, "compensation", credit.clone()).await;
    refused(&r, CONFLICT, "/kind", "already_compensated");
    let r = step_as(w, w.admin, &ret, "cancel", json!({"reason": "x"})).await;
    refused(&r, CONFLICT, "/status", "already_compensated");
    step(w, &ret, "compensation", credit).await;

    // The warehouse and quality see the return without the amount.
    for (rights, amount) in [
        (WAREHOUSE, Value::Null),
        (QUALITY, Value::Null),
        (FIELD, json!(45.5)),
    ] {
        w.auth.add(w.other, w.ws, rights);
        for path in [ret.as_str(), "/trade/customer-returns"] {
            let r = as_other(w, "GET", path, None).await;
            assert_eq!(r.status, StatusCode::OK, "{}", r.body);
            let row = r.body.get("items").map_or(&r.body, |i| &i[0]);
            assert_eq!(row["compensation_kind"], "credit");
            assert_eq!(row["compensation_amount"], amount, "{rights:?}");
        }
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_deviation_opens_on_the_batch_of_the_lot(pool: PgPool) {
    let s = setup(&pool).await;
    let w = &s.w;
    let path = s.complaint(s.office_customer).await;
    let c = step(w, &path, "deviation", json!({})).await;
    assert!(c["deviation_id"].is_string(), "{c}");
    let row: (Uuid, String, String, String) = sqlx::query_as(
        "SELECT batch_id, kind, severity, description FROM deviations WHERE id = $1::uuid",
    )
    .bind(c["deviation_id"].as_str())
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(row.0, s.batch);
    assert_eq!(
        (row.1.as_str(), row.2.as_str()),
        ("customer_complaint", "minor")
    );
    assert_eq!(c["number"], row.3);
    let r = step_as(w, w.admin, &path, "deviation", json!({})).await;
    refused(&r, CONFLICT, "/deviation_id", "deviation_open");
    let etag = get(w, &path).await.header("etag").to_owned();
    let r = patch(w, &path, json!({"lot_id": null}), &etag).await;
    refused(&r, CONFLICT, "/lot_id", "deviation_open");

    let body = json!({"customer_id": s.office_customer, "kind": "taste",
                      "product_id": s.product});
    let c = created(w, "/trade/complaints", body).await;
    let path = format!("/trade/complaints/{}", id_of(&c));
    let r = step_as(w, w.admin, &path, "deviation", json!({})).await;
    refused(&r, CONFLICT, "/lot_id", "lot_unknown");
}

#[sqlx::test(migrations = "../../migrations")]
async fn each_role_sees_and_changes_what_the_matrix_gives(pool: PgPool) {
    let s = setup(&pool).await;
    let w = &s.w;
    let office = s.complaint(s.office_customer).await;
    let field = s.complaint(s.field_customer).await;
    let (office_return, _) = s.expected(1).await;
    let (ok, no, gone) = (StatusCode::OK, StatusCode::FORBIDDEN, StatusCode::NOT_FOUND);

    // Field sales: only its own customers.
    assert_eq!(as_other(w, "GET", &office, None).await.status, gone);
    assert_eq!(as_other(w, "GET", &field, None).await.status, ok);
    assert_eq!(as_other(w, "GET", &office_return, None).await.status, gone);
    let r = as_other(w, "GET", "/trade/complaints", None).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1, "{}", r.body);
    let r = as_other(w, "GET", "/trade/customer-returns", None).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 0, "{}", r.body);
    let review = json!({"status": "reviewing"});
    let r = step_as(w, w.other, &office, "status", review.clone()).await;
    assert_eq!(r.status, gone);
    let r = step_as(w, w.other, &field, "status", review.clone()).await;
    assert_eq!(r.status, ok, "{}", r.body);
    let new = |customer: Uuid| json!({"customer_id": customer, "kind": "leak", "lot_id": s.lot});
    let r = as_other(w, "POST", "/trade/complaints", Some(new(s.office_customer))).await;
    refused(&r, INVALID, "/customer_id", "reference_not_found");
    let r = as_other(w, "GET", "/trade/complaints/report?group_by=customer", None).await;
    assert_eq!(r.body.as_array().unwrap().len(), 1, "{}", r.body);

    // A driver opens a complaint and reads none, nor the name of a customer.
    w.auth.add(w.other, w.ws, DRIVER);
    let r = as_other(w, "POST", "/trade/complaints", Some(new(s.office_customer))).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["customer_name"], Value::Null);
    for path in [
        "/trade/complaints",
        office.as_str(),
        "/trade/complaints/report?group_by=kind",
        "/trade/customer-returns",
    ] {
        assert_eq!(as_other(w, "GET", path, None).await.status, no, "{path}");
    }

    // The warehouse reads all and handles returns; the service role sees no customer name.
    w.auth.add(w.other, w.ws, WAREHOUSE);
    let r = as_other(w, "GET", &office, None).await;
    assert_eq!(r.body["customer_name"], "Office Bar", "{}", r.body);
    let r = step_as(w, w.other, &office, "status", review.clone()).await;
    assert_eq!(r.status, no);
    let r = as_other(w, "POST", "/trade/complaints", Some(new(s.office_customer))).await;
    assert_eq!(r.status, no);
    w.auth.add(w.other, w.ws, SERVICE);
    let r = as_other(w, "GET", &office, None).await;
    assert_eq!(r.status, ok);
    assert_eq!(r.body["customer_name"], Value::Null);
    let r = as_other(w, "GET", "/trade/complaints/report?group_by=customer", None).await;
    assert_eq!(r.body[0]["label"], Value::Null, "{}", r.body);
    let r = step_as(w, w.other, &office_return, "cancel", json!({"reason": "x"})).await;
    assert_eq!(r.status, no);

    // Another workspace sees none of it, and Home has no complaints.
    let second = setup(&pool).await;
    for path in [&office, &office_return] {
        assert_eq!(get(&second.w, path).await.status, gone);
    }
    let r = post(&second.w, "/trade/complaints", new(s.office_customer)).await;
    refused(&r, INVALID, "/customer_id", "reference_not_found");
    run(
        &pool,
        "UPDATE workspaces SET mode = 'home' WHERE id = $1",
        &[w.ws],
    )
    .await;
    assert_ne!(get(w, &office).await.status, ok);
    let kept: i64 = sqlx::query_scalar("SELECT count(*) FROM complaints WHERE workspace_id = $1")
        .bind(w.ws)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(kept, 3);
}

async fn photo(w: &World, record: &str) -> String {
    let photo = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO attachments (id, workspace_id, kind, record_kind, record_id, object_key, \
             content_type, size_bytes, sha256, uploaded_at) \
         VALUES ($1, $2, 'photo', 'complaint', $3::uuid, $1::text, 'image/jpeg', 1, \
             decode(repeat('00', 32), 'hex'), now())",
    )
    .bind(photo)
    .bind(w.ws)
    .bind(record.rsplit('/').next())
    .execute(&w.pool)
    .await
    .unwrap();
    photo.to_string()
}

#[sqlx::test(migrations = "../../migrations")]
async fn photos_need_the_right_to_read_the_complaint(pool: PgPool) {
    let s = setup(&pool).await;
    let w = &s.w;
    let office = s.complaint(s.office_customer).await;
    let field = s.complaint(s.field_customer).await;
    let (theirs, own) = (photo(w, &office).await, photo(w, &field).await);
    let (ok, no, gone) = (StatusCode::OK, StatusCode::FORBIDDEN, StatusCode::NOT_FOUND);
    for (rights, expected) in [
        (OFFICE, [ok, ok]),
        (SERVICE, [ok, ok]),
        (FIELD, [gone, ok]),
        (DRIVER, [no, no]),
        (&["recipe.view", "batch.record"], [no, no]),
    ] {
        w.auth.add(w.other, w.ws, rights);
        for (file, status) in [&theirs, &own].into_iter().zip(expected) {
            let r = as_other(w, "GET", &format!("/attachments/{file}"), None).await;
            assert_eq!(r.status, status, "{rights:?} {}", r.body);
        }
        let r = as_other(w, "GET", "/attachments?record_kind=complaint", None).await;
        let readable = expected.iter().filter(|s| **s == ok).count();
        assert_eq!(
            r.body["items"].as_array().unwrap().len(),
            readable,
            "{rights:?}"
        );
    }

    // Deleting: a reader and a stranger cannot; the driver only while its own complaint is new.
    let delete = async |file: &str| {
        let path = format!("/attachments/{file}");
        as_other(w, "DELETE", &path, None).await
    };
    for rights in [SERVICE, WAREHOUSE] {
        w.auth.add(w.other, w.ws, rights);
        assert_eq!(delete(&theirs).await.status, no, "{rights:?}");
    }
    w.auth.add(w.other, w.ws, DRIVER);
    refused(&delete(&theirs).await, INVALID, "/record_id", "not_found");
    let body = json!({"customer_id": s.office_customer, "kind": "leak", "lot_id": s.lot});
    let r = as_other(w, "POST", "/trade/complaints", Some(body)).await;
    let mine = format!("/trade/complaints/{}", id_of(&r.body));
    let (first, second) = (photo(w, &mine).await, photo(w, &mine).await);
    let r = delete(&first).await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{}", r.body);
    step(w, &mine, "status", json!({"status": "reviewing"})).await;
    let r = delete(&second).await;
    refused(&r, CONFLICT, "/record_id", "record_closed");
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_report_counts_by_kind_lot_and_customer(pool: PgPool) {
    let s = setup(&pool).await;
    let w = &s.w;
    let first = s.complaint(s.office_customer).await;
    s.complaint(s.field_customer).await;
    let late = json!({"customer_id": s.office_customer, "kind": "delivery"});
    created(w, "/trade/complaints", late).await;
    for (status, note) in [
        ("reviewing", Value::Null),
        ("decision", Value::Null),
        ("applying", json!("a")),
        ("closed", json!("b")),
    ] {
        step(w, &first, "status", json!({"status": status, "note": note})).await;
    }
    run(
        &pool,
        "UPDATE complaints SET reported_at = resolved_at - interval '36 hours' WHERE id = $1",
        &[first.rsplit('/').next().unwrap().parse().unwrap()],
    )
    .await;
    let report = async |query: &str| -> Value {
        let r = get(w, &format!("/trade/complaints/report?{query}")).await;
        assert_eq!(r.status, StatusCode::OK, "{query} {}", r.body);
        r.body
    };
    let kinds = report("group_by=kind").await;
    assert_eq!(
        kinds[0],
        json!({"key": "carbonation", "label": "carbonation", "total": 2, "open": 1,
               "mean_resolution_hours": 36.0})
    );
    assert_eq!(kinds[1]["mean_resolution_hours"], Value::Null, "{kinds}");
    let lots = report("group_by=lot").await;
    assert_eq!(lots[0]["label"], "B-1", "{lots}");
    assert_eq!(lots[1]["key"], Value::Null, "{lots}");
    let products = report("group_by=product").await;
    assert_eq!(products[0]["label"], "Pale keg", "{products}");
    let customers = report("group_by=customer").await;
    assert_eq!(customers[0]["label"], "Office Bar", "{customers}");
    assert_eq!(customers[0]["total"], 2);
    let none = report("group_by=kind&until=2020-01-01").await;
    assert_eq!(none, json!([]));
    let today = chrono::Utc::now().date_naive();
    let new = report(&format!("group_by=kind&from={today}&until={today}")).await;
    assert_eq!(new.as_array().unwrap().len(), 2, "{new}");
    let r = get(w, "/trade/complaints/report?group_by=color").await;
    refused(&r, INVALID, "group_by", "invalid_value");
}

/// The rules of the data hold without the API too.
#[sqlx::test(migrations = "../../migrations")]
async fn the_database_refuses_a_shortcut(pool: PgPool) {
    let s = setup(&pool).await;
    let (path, line) = s.expected(2).await;
    let complaint = s.complaint(s.office_customer).await;
    let id = |path: &str| -> Uuid { path.rsplit('/').next().unwrap().parse().unwrap() };
    let line: Uuid = line.parse().unwrap();
    for (sql, target) in [
        (
            "UPDATE complaints SET status = 'decision' WHERE id = $1",
            id(&complaint),
        ),
        (
            "UPDATE customer_returns SET status = 'decided', decided_at = now(), \
                 received_at = now() WHERE id = $1",
            id(&path),
        ),
        (
            "UPDATE customer_return_lines SET quantity_held = 2 WHERE id = $1",
            line,
        ),
        (
            "INSERT INTO customer_return_movements (id, workspace_id, return_line_id, kind, \
                 quantity) SELECT gen_random_uuid(), workspace_id, id, 'receive', 1 \
             FROM customer_return_lines WHERE id = $1",
            line,
        ),
    ] {
        let r = sqlx::query(sql).bind(target).execute(&pool).await;
        assert!(r.is_err(), "{sql}");
    }
    let body = json!({"lines": [{"line_id": line, "quantity": 2}]});
    step(&s.w, &path, "receive", body).await;
    // Goods that wait keep the return open, and more than they are cannot leave.
    for (sql, target) in [
        (
            "UPDATE customer_returns SET status = 'decided', decided_at = now() WHERE id = $1",
            id(&path),
        ),
        (
            "INSERT INTO customer_return_movements (id, workspace_id, return_line_id, kind, \
                 quantity) SELECT gen_random_uuid(), workspace_id, id, 'destroy', 3 \
             FROM customer_return_lines WHERE id = $1",
            line,
        ),
    ] {
        let r = sqlx::query(sql).bind(target).execute(&pool).await;
        assert!(r.is_err(), "{sql}");
    }
    // A workspace that is deleted takes its complaints and returns along.
    let r = step_as(&s.w, s.w.admin, &complaint, "deviation", json!({})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    run(&pool, "DELETE FROM workspaces WHERE id = $1", &[s.w.ws]).await;
}
