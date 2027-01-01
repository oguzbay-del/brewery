//! Endpoint tests of the customers and the price lists (PS5, #2267). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, patch, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::Reply;
use uuid::Uuid;

const OFFICE: &[&str] = &["sales.view", "sales.manage", "sales.approve"];
/// The office that also sets the discount limit of a price list.
const ADMIN: &[&str] = &[
    "sales.view",
    "sales.manage",
    "sales.approve",
    "workspace.manage",
];
const FIELD: &[&str] = &["sales.view", "sales.manage"];

/// The administrator is the sales office; the other user is field sales and a member.
async fn sales_world(pool: &PgPool) -> World {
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
    w.auth.add(w.admin, w.ws, OFFICE);
    w.auth.add(w.other, w.ws, FIELD);
    w
}

async fn created(w: &World, path: &str, body: Value) -> Value {
    let r = post(w, path, body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body
}

async fn field(w: &World, method: &str, path: &str, body: Option<Value>) -> Reply {
    let key = Uuid::now_v7().to_string();
    call_as(
        w,
        w.other,
        method,
        path,
        body,
        &[("idempotency-key", key.as_str())],
    )
    .await
}

fn card(code: &str, name: &str) -> Value {
    json!({"code": code, "kind": "bar", "legal_name": name})
}

fn id(v: &Value) -> &str {
    v["id"].as_str().unwrap()
}

async fn product(pool: &PgPool, ws: Uuid, code: &str) -> Uuid {
    let (package, product) = (Uuid::now_v7(), Uuid::now_v7());
    sqlx::query(
        "INSERT INTO package_types (id, workspace_id, name, kind, volume_l) \
         VALUES ($1, $2, $3, 'keg', 30)",
    )
    .bind(package)
    .bind(ws)
    .bind(code)
    .execute(pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO finished_products (id, workspace_id, code, name, package_type_id) \
         VALUES ($1, $2, $3, $3, $4)",
    )
    .bind(product)
    .bind(ws)
    .bind(code)
    .bind(package)
    .execute(pool)
    .await
    .unwrap();
    product
}

#[sqlx::test(migrations = "../../migrations")]
async fn customer_is_created_blocked_with_a_reason_and_filtered(pool: PgPool) {
    let w = sales_world(&pool).await;
    let mut body = card("C-1", "Example Bar");
    body["tax_number"] = json!("123");
    body["contacts"] = json!([
        {"full_name": "A. Manager", "phone": "555", "is_primary": true},
        {"full_name": "B. Cellar"}
    ]);
    let row = created(&w, "/trade/customers", body).await;
    assert_eq!(row["status"], "candidate");
    assert_eq!(row["contacts"][0]["full_name"], "A. Manager");
    let path = format!("/trade/customers/{}", id(&row));

    let r = patch(&w, &path, json!({"status": "blocked"}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/block_reason");
    let block = json!({"status": "blocked", "block_reason": "Late payment"});
    let r = patch(&w, &path, block, "\"1\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["contacts"].as_array().unwrap().len(), 2);
    // The old version is refused.
    let r = patch(&w, &path, json!({"city": "York"}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::PRECONDITION_FAILED, "{}", r.body);
    // Another status removes the reason; a contact that is not in the list is gone.
    let open = json!({"status": "active", "contacts": [{"full_name": "B. Cellar"}]});
    let r = patch(&w, &path, open, "\"2\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["block_reason"], Value::Null);
    let left: i64 = sqlx::query_scalar("SELECT count(*) FROM customer_contacts")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(left, 1);

    let r = get(&w, "/trade/customers?status=active&kind=bar&q=EXAMPLE").await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1, "{}", r.body);
    let r = get(&w, "/trade/customers?status=passive").await;
    assert_eq!(r.body["items"], json!([]));
    let r = get(&w, "/trade/customers?kind=shop").await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);

    let mut twin = card("C-2", "Other");
    twin["tax_number"] = json!(" 123 ");
    let r = post(&w, "/trade/customers", twin).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/tax_number");
    let r = post(&w, "/trade/customers", card("c-1", "Other")).await;
    assert_eq!(r.body["errors"][0]["field"], "/code", "{}", r.body);

    // Another workspace does not see the customer.
    let other = sales_world(&pool).await;
    let r = get(&other, &path).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn field_sales_works_with_its_own_customers_only(pool: PgPool) {
    let w = sales_world(&pool).await;
    let foreign = created(&w, "/trade/customers", card("C-1", "Office Bar")).await;
    let foreign = format!("/trade/customers/{}", id(&foreign));

    let r = field(&w, "POST", "/trade/customers", Some(card("C-2", "Own Bar"))).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["sales_rep_id"], json!(w.other));
    let own = format!("/trade/customers/{}", id(&r.body));

    let r = field(&w, "GET", "/trade/customers", None).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1, "{}", r.body);
    for (method, path, body) in [
        ("GET", foreign.clone(), None),
        ("PATCH", foreign.clone(), Some(json!({"city": "York"}))),
        ("GET", format!("{foreign}/delivery-points"), None),
        ("GET", format!("{foreign}/prices"), None),
        (
            "POST",
            format!("{foreign}/visits"),
            Some(json!({"planned_on": "2027-01-05"})),
        ),
    ] {
        let r = field(&w, method, &path, body).await;
        assert_eq!(
            r.status,
            StatusCode::NOT_FOUND,
            "{method} {path} {}",
            r.body
        );
    }
    // It cannot give its customer away.
    for rep in [json!(w.admin), Value::Null] {
        let r = field(&w, "PATCH", &own, Some(json!({"sales_rep_id": rep}))).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    }
    // The office gives a customer only to a member.
    let r = patch(
        &w,
        &foreign,
        json!({"sales_rep_id": Uuid::now_v7()}),
        "\"1\"",
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let r = patch(&w, &foreign, json!({"sales_rep_id": w.other}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let r = field(&w, "GET", &foreign, None).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn personal_data_and_prices_need_the_sales_rights(pool: PgPool) {
    let w = sales_world(&pool).await;
    let mut body = card("C-1", "Secret Bar");
    body["address"] = json!("1 Hidden Street");
    body["contacts"] = json!([{"full_name": "Jane Hidden", "email": "jane@example.com"}]);
    let row = created(&w, "/trade/customers", body).await;
    let path = format!("/trade/customers/{}", id(&row));
    created(
        &w,
        &format!("{path}/delivery-points"),
        json!({"name": "Hidden cellar", "entry_note": "Hidden door"}),
    )
    .await;
    created(
        &w,
        &format!("{path}/visits"),
        json!({"status": "done", "note": "Hidden talk"}),
    )
    .await;
    let r = patch(&w, &path, json!({"phone": "555-Hidden"}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);

    // The audit chain says that a field changed and not its value.
    let audit: Vec<String> = sqlx::query_scalar(
        "SELECT coalesce(previous_value::text, '') || coalesce(new_value::text, '') \
         FROM audit_log WHERE workspace_id = $1",
    )
    .bind(w.ws)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(audit.len(), 4);
    for value in &audit {
        for secret in ["Hidden", "Secret", "example.com"] {
            assert!(!value.contains(secret), "{value}");
        }
    }

    let personal = |rights: &[&str]| rights.contains(&"sales.approve");
    for (rights, customer, price) in [
        (&["packaging.view"][..], false, false),
        // The driver sees customers only through a stop, and no price.
        (&["sales.view", "delivery.perform"], false, false),
        (
            &["sales.view", "delivery.perform", "warehouse.manage"],
            true,
            false,
        ),
        (&["sales.view"], true, false),
        (&["sales.view", "sales.approve"], true, false),
    ] {
        w.auth.add(w.other, w.ws, rights);
        for (path, allowed) in [
            ("/trade/customers".to_owned(), customer),
            (path.clone(), customer),
            (format!("{path}/delivery-points"), customer),
            ("/trade/customer-visits".to_owned(), personal(rights)),
            (format!("{path}/prices"), price),
            ("/trade/price-lists".to_owned(), price),
        ] {
            let r = field(&w, "GET", &path, None).await;
            let expected = if allowed {
                StatusCode::OK
            } else {
                StatusCode::FORBIDDEN
            };
            assert_eq!(r.status, expected, "{rights:?} {path} {}", r.body);
        }
        let r = field(&w, "PATCH", &path, Some(json!({"city": "York"}))).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{rights:?} {}", r.body);
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_role_that_only_reads_gets_no_personal_data(pool: PgPool) {
    let w = sales_world(&pool).await;
    let mut body = card("C-1", "Example Bar");
    for (name, value) in [
        ("tax_number", "Hidden 1"),
        ("tax_office", "Hidden 2"),
        ("email", "hidden@example.com"),
        ("phone", "Hidden 3"),
        ("address", "Hidden 4"),
        ("alcohol_licence_no", "Hidden 5"),
        ("alcohol_licence_expires_on", "2028-03-31"),
        ("notes", "Hidden 6"),
        ("status", "blocked"),
        ("block_reason", "Hidden 7"),
        ("city", "Leeds"),
    ] {
        body[name] = json!(value);
    }
    body["contacts"] = json!([{"full_name": "Hidden Person"}]);
    let row = created(&w, "/trade/customers", body).await;
    let path = format!("/trade/customers/{}", id(&row));
    let points = format!("{path}/delivery-points");
    created(
        &w,
        &points,
        json!({"name": "Cellar", "address": "Street 1", "city": "Leeds", "latitude": 53.8,
               "longitude": -1.55, "entry_note": "Hidden door"}),
    )
    .await;

    let preset = |key: &str| -> Vec<&'static str> {
        let role = api::authz::PRESETS.iter().find(|r| r.key == key).unwrap();
        role.permissions.iter().map(|p| p.as_str()).collect()
    };
    for (role, street) in [
        ("brewmaster", false),
        ("accounting", false),
        ("quality", false),
        ("viewer", false),
        ("warehouse", true),
    ] {
        w.auth.add(w.other, w.ws, &preset(role));
        let list = field(&w, "GET", "/trade/customers", None).await;
        let one = field(&w, "GET", &path, None).await;
        for (r, row) in [(&list, &list.body["items"][0]), (&one, &one.body)] {
            assert_eq!(r.status, StatusCode::OK, "{role} {}", r.body);
            assert!(!r.body.to_string().to_lowercase().contains("hidden"));
            assert_eq!(row["alcohol_licence_expires_on"], Value::Null);
            assert_eq!(row["contacts"], json!([]));
            assert_eq!(row["code"], "C-1");
            assert_eq!(row["legal_name"], "Example Bar");
            assert_eq!(row["kind"], "bar");
            assert_eq!(row["status"], "blocked");
            assert_eq!(row["city"], "Leeds");
        }
        let r = field(&w, "GET", &points, None).await;
        assert_eq!(r.status, StatusCode::OK, "{role} {}", r.body);
        assert_eq!(r.body[0]["name"], "Cellar");
        assert_eq!(r.body[0]["entry_note"], Value::Null);
        assert_eq!(r.body[0]["address"].is_string(), street, "{role}");
        assert_eq!(r.body[0]["latitude"].is_number(), street, "{role}");
        let r = field(&w, "GET", "/trade/customer-visits", None).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{role} {}", r.body);
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn only_the_office_opens_a_blocked_customer_and_changes_the_kind(pool: PgPool) {
    let w = sales_world(&pool).await;
    let r = field(&w, "POST", "/trade/customers", Some(card("C-1", "Own Bar"))).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let path = format!("/trade/customers/{}", id(&r.body));
    let r = field(&w, "PATCH", &path, Some(json!({"kind": "hotel"}))).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let block = json!({"status": "blocked", "block_reason": "Late payment"});
    let r = field(&w, "PATCH", &path, Some(block)).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    for status in ["active", "candidate", "passive"] {
        let r = field(&w, "PATCH", &path, Some(json!({"status": status}))).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{status} {}", r.body);
    }
    let r = field(&w, "PATCH", &path, Some(json!({"city": "York"}))).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let etag = r.header("etag").to_owned();
    let r = patch(
        &w,
        &path,
        json!({"status": "active", "kind": "hotel"}),
        &etag,
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn delivery_points_and_visits_are_checked_and_changed(pool: PgPool) {
    let w = sales_world(&pool).await;
    let row = created(&w, "/trade/customers", card("C-1", "Example Bar")).await;
    let path = format!("/trade/customers/{}", id(&row));
    let points = format!("{path}/delivery-points");
    let point = created(
        &w,
        &points,
        json!({"name": "Cellar", "latitude": 53.8, "longitude": -1.55,
               "window_from": "09:00", "window_to": "11:30"}),
    )
    .await;
    assert_eq!(point["window_from"], "09:00");
    assert_eq!(point["active"], true);
    for bad in [
        json!({"name": "X", "latitude": 53.8}),
        json!({"name": "X", "latitude": 99.0, "longitude": 0.0}),
        json!({"name": "X", "window_from": "11:00", "window_to": "09:00"}),
        json!({"name": "X", "window_from": "09:00"}),
        json!({"name": "X", "window_from": "9 am", "window_to": "11:00"}),
    ] {
        let r = post(&w, &points, bad).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    }
    let r = post(&w, &points, json!({"name": "cellar"})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let one = format!("{points}/{}", id(&point));
    let r = patch(&w, &one, json!({"active": false}), "\"1\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    created(&w, &points, json!({"name": "cellar"})).await;
    let r = get(&w, &points).await;
    assert_eq!(r.body.as_array().unwrap().len(), 2);
    assert_eq!(r.body[1]["active"], false);

    let visits = format!("{path}/visits");
    let r = post(&w, &visits, json!({})).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let visit = created(
        &w,
        &visits,
        json!({"planned_on": "2027-01-05", "assigned_to": w.other}),
    )
    .await;
    assert_eq!(visit["customer_name"], "Example Bar");
    // The person of the visit sees it and reports it, also for a customer of the office.
    let one = format!("/trade/customer-visits/{}", id(&visit));
    let r = field(
        &w,
        "PATCH",
        &one,
        Some(
            json!({"status": "done", "note": "Good", "follow_up": "Send prices",
                    "follow_up_on": "2027-01-12"}),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!(r.body["visited_at"].is_string(), "{}", r.body);
    let open = "/trade/customer-visits?open_follow_up=true&planned_from=2027-01-01";
    let r = get(&w, open).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1, "{}", r.body);
    let r = field(&w, "PATCH", &one, Some(json!({"follow_up_done": true}))).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let r = get(&w, open).await;
    assert_eq!(r.body["items"], json!([]));
}

#[sqlx::test(migrations = "../../migrations")]
async fn price_comes_from_the_nearest_valid_list_and_step(pool: PgPool) {
    let w = sales_world(&pool).await;
    w.auth.add(w.admin, w.ws, ADMIN);
    let ipa = product(&pool, w.ws, "IPA").await;
    let ale = product(&pool, w.ws, "ALE").await;
    let row = created(&w, "/trade/customers", card("C-1", "Example Bar")).await;
    let list = |code: &str, extra: Value, items: Value| {
        let mut body = json!({"code": code, "name": code, "currency": "GBP",
                              "valid_from": "2026-01-01", "items": items});
        for (k, v) in extra.as_object().unwrap() {
            body[k] = v.clone();
        }
        body
    };
    created(
        &w,
        "/trade/price-lists",
        list(
            "ALL",
            json!({}),
            json!([{"product_id": ipa, "unit_price": 100}, {"product_id": ale, "unit_price": 80}]),
        ),
    )
    .await;
    let bars = created(
        &w,
        "/trade/price-lists",
        list(
            "BARS",
            json!({"customer_kind": "bar", "max_discount_pct": 5}),
            json!([{"product_id": ipa, "unit_price": 95},
                   {"product_id": ipa, "min_quantity": 10, "unit_price": 90.25}]),
        ),
    )
    .await;
    created(
        &w,
        "/trade/price-lists",
        list(
            "OWN",
            json!({"customer_id": row["id"], "valid_from": "2026-06-01",
                   "valid_until": "2026-06-30"}),
            json!([{"product_id": ipa, "unit_price": 70}]),
        ),
    )
    .await;
    let prices = format!("/trade/customers/{}/prices", id(&row));
    for (query, expected) in [
        ("on=2026-07-01", vec![80.0, 95.0]),
        ("on=2026-07-01&quantity=10", vec![80.0, 90.25]),
        ("on=2026-06-30&quantity=10", vec![80.0, 70.0]),
        ("on=2025-12-31", vec![]),
    ] {
        let r = get(&w, &format!("{prices}?{query}")).await;
        let found: Vec<Value> = r
            .body
            .as_array()
            .unwrap()
            .iter()
            .map(|p| p["unit_price"].clone())
            .collect();
        assert_eq!(json!(found), json!(expected), "{query} {}", r.body);
    }
    let r = get(&w, &format!("{prices}?product_id={ipa}&on=2026-07-01")).await;
    assert_eq!(r.body[0]["max_discount_pct"], 5.0, "{}", r.body);
    let r = get(&w, &format!("{prices}?quantity=0")).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);

    // An update needs the version and replaces all lines.
    let path = format!("/trade/price-lists/{}", id(&bars));
    let body = json!({"items": [{"product_id": ipa, "unit_price": 99}]});
    let r = call_as(&w, w.admin, "PATCH", &path, Some(body.clone()), &[]).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED, "{}", r.body);
    let r = patch(&w, &path, body, "\"1\"").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["items"].as_array().unwrap().len(), 1);
    assert_eq!(r.body["version"], 2);

    for (bad, at) in [
        (
            list(
                "X",
                json!({"customer_kind": "bar", "customer_id": row["id"]}),
                json!([]),
            ),
            "/customer_kind",
        ),
        (
            list("X", json!({"customer_id": Uuid::now_v7()}), json!([])),
            "/customer_id",
        ),
        (
            list("X", json!({"valid_until": "2025-01-01"}), json!([])),
            "/valid_until",
        ),
        (
            list(
                "X",
                json!({}),
                json!([{"product_id": Uuid::now_v7(), "unit_price": 1}]),
            ),
            "/items/0/product_id",
        ),
        (
            list(
                "X",
                json!({}),
                json!([{"product_id": ipa, "unit_price": 1}, {"product_id": ipa, "unit_price": 2}]),
            ),
            "/items/1/min_quantity",
        ),
    ] {
        let r = post(&w, "/trade/price-lists", bad).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], at, "{}", r.body);
    }

    // Who approves orders cannot write a price list: not a price, not a limit, not the name.
    w.auth.add(w.admin, w.ws, OFFICE);
    let limit = json!({"max_discount_pct": 50});
    let r = post(
        &w,
        "/trade/price-lists",
        list("Z", limit.clone(), json!([])),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let etag = get(&w, &path).await.header("etag").to_owned();
    let r = patch(&w, &path, limit, &etag).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let r = patch(&w, &path, json!({"name": "Bars and pubs"}), &etag).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let r = post(&w, "/trade/price-lists", list("Z", json!({}), json!([]))).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);

    // Field sales reads the lists except the one of a customer that is not its own.
    let r = field(&w, "GET", "/trade/price-lists", None).await;
    assert_eq!(r.body["items"].as_array().unwrap().len(), 2, "{}", r.body);
    let r = field(
        &w,
        "POST",
        "/trade/price-lists",
        Some(list("Y", json!({}), json!([]))),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn csv_import_saves_all_rows_or_none(pool: PgPool) {
    let w = sales_world(&pool).await;
    let path = "/trade/customers/import";
    let csv = "code;kind;legal_name;payment_term_days;contact_name;contact_phone\r\n\
               C-1;bar;\"Bar; One\";30;A. Manager;555\r\n\
               C-2;hotel;Hotel Two;;;\r\n";
    let r = post(&w, path, json!({"csv": csv, "dry_run": true})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body, json!({"rows": 2, "created": 0}));
    let r = get(&w, "/trade/customers").await;
    assert_eq!(r.body["items"], json!([]));

    let bad = "code,kind,legal_name\nC-1,bar,One\nC-2,shop,Two\n";
    let r = post(&w, path, json!({"csv": bad})).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/csv/3/kind");
    let r = get(&w, "/trade/customers").await;
    assert_eq!(r.body["items"], json!([]));

    let r = post(&w, path, json!({"csv": csv})).await;
    assert_eq!(r.body, json!({"rows": 2, "created": 2}));
    let r = get(&w, "/trade/customers").await;
    assert_eq!(r.body["items"][0]["legal_name"], "Bar; One", "{}", r.body);
    assert_eq!(r.body["items"][0]["contacts"][0]["phone"], "555");
    assert_eq!(r.body["items"][0]["payment_term_days"], 30);

    let r = post(&w, path, json!({"csv": csv})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/csv/2/code");
    for bad in ["", "code,kind,legal_name", "code,secret\nC,x", "code\nC-9"] {
        let r = post(&w, path, json!({"csv": bad})).await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{bad} {}",
            r.body
        );
    }
}
