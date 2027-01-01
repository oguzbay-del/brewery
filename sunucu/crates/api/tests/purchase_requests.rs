//! Endpoint tests of the purchase requests, the reorder suggestions, the order PDF and the
//! supplier performance (PS4, #2265). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, ipa, patch, post, published_recipe, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::Reply;
use uuid::Uuid;

const BUYER: &[&str] = &[
    "purchasing.view",
    "purchasing.manage",
    "purchasing.approve",
    "purchasing.request",
    "cost.view",
    "workspace.manage",
    "stock.move",
    "recipe.view",
    "recipe.edit",
    "recipe.approve",
    "batch.plan",
    "batch.record",
];

async fn buying_world(pool: &PgPool) -> World {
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
    w.auth.add(w.admin, w.ws, BUYER);
    w.auth.add(w.other, w.ws, &["purchasing.request"]);
    w
}

async fn created(w: &World, path: &str, body: Value) -> Value {
    let r = post(w, path, body).await;
    assert!(r.status.is_success(), "{} {}", r.status, r.body);
    r.body
}

fn id(v: &Value) -> &str {
    v["id"].as_str().unwrap()
}

async fn as_user(w: &World, user: Uuid, method: &str, path: &str, body: Value) -> Reply {
    let key = Uuid::now_v7().to_string();
    let body = (method != "GET").then_some(body);
    call_as(w, user, method, path, body, &[("idempotency-key", &key)]).await
}

/// One step on the current version of a document.
async fn step(w: &World, user: Uuid, path: &str, tail: &str, body: Value) -> Reply {
    let etag = get(w, path).await.header("etag").to_owned();
    call_as(
        w,
        user,
        "POST",
        &format!("{path}/{tail}"),
        Some(body),
        &[("if-match", &etag)],
    )
    .await
}

async fn supplier(w: &World, code: &str, currency: &str) -> String {
    let body = json!({"code": code, "legal_name": code, "currency": currency});
    id(&created(w, "/trade/suppliers", body).await).to_owned()
}

async fn ingredient(w: &World, name: &str) -> String {
    let detail = json!({"grain_type": "grain", "yield_pct": 80.0, "color_srm": 2.0});
    let body = json!({"kind": "fermentable", "name": name, "detail": detail});
    id(&created(w, "/ingredients", body).await).to_owned()
}

/// An item in kg with a 25 kg bag.
async fn item(w: &World, code: &str, min_stock: f64, ingredient: Option<&str>) -> String {
    let body = json!({"code": code, "name": code, "base_unit": "kg", "min_stock": min_stock,
        "ingredient_id": ingredient, "units": [{"unit": "bag", "factor": 25.0}]});
    id(&created(w, "/trade/purchase-items", body).await).to_owned()
}

async fn price(w: &World, supplier: &str, item: &str, price: f64, currency: &str) {
    let body = json!({"item_id": item, "price": price, "currency": currency,
        "valid_from": "2020-01-01"});
    created(w, &format!("/trade/suppliers/{supplier}/prices"), body).await;
}

fn body(item: &str) -> Value {
    json!({"title": "Malt", "lines": [{"item_id": item, "quantity": 4.0, "unit": "bag"}]})
}

/// An approved request of `other`; returns its path and its body.
async fn approved(w: &World, body: Value) -> (String, Value) {
    let r = as_user(w, w.other, "POST", "/trade/purchase-requests", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let path = format!("/trade/purchase-requests/{}", id(&r.body));
    let r = step(w, w.other, &path, "status", json!({"action": "submit"})).await;
    assert_eq!(r.body["status"], "submitted", "{}", r.body);
    let r = step(
        w,
        w.admin,
        &path,
        "decision",
        json!({"decision": "approve"}),
    )
    .await;
    assert_eq!(r.body["status"], "approved", "{}", r.body);
    (path, r.body)
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_requester_sees_and_edits_only_the_own_requests(pool: PgPool) {
    let w = buying_world(&pool).await;
    let malt = item(&w, "MALT", 0.0, None).await;
    let mine = as_user(&w, w.other, "POST", "/trade/purchase-requests", body(&malt)).await;
    assert_eq!(mine.status, StatusCode::CREATED, "{}", mine.body);
    assert!(
        mine.body["request_number"]
            .as_str()
            .unwrap()
            .starts_with("ST-"),
        "{}",
        mine.body
    );
    assert_eq!(mine.body["lines"][0]["item_name"], "MALT");
    assert!(!mine.body.to_string().contains("price"), "{}", mine.body);
    let theirs = created(&w, "/trade/purchase-requests", body(&malt)).await;

    let list = |user, query: &'static str| {
        let w = &w;
        async move {
            let path = format!("/trade/purchase-requests{query}");
            let r = call_as(w, user, "GET", &path, None, &[]).await;
            assert_eq!(r.status, StatusCode::OK, "{}", r.body);
            r.body["items"].as_array().unwrap().len()
        }
    };
    assert_eq!(list(w.other, "").await, 1);
    assert_eq!(list(w.admin, "").await, 2);
    assert_eq!(list(w.admin, "?mine=true").await, 1);
    let path = format!("/trade/purchase-requests/{}", id(&theirs));
    let r = call_as(&w, w.other, "GET", &path, None, &[]).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    let r = step(&w, w.other, &path, "status", json!({"action": "cancel"})).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);

    // The reader sees all of them and changes none.
    w.auth.add(w.other, w.ws, &["purchasing.view"]);
    let r = step(&w, w.other, &path, "status", json!({"action": "cancel"})).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let r = as_user(&w, w.other, "POST", "/trade/purchase-requests", body(&malt)).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);

    // A unit that the item does not have, and a line without an item or a text.
    for line in [
        json!({"item_id": malt, "quantity": 1.0, "unit": "box"}),
        json!({"quantity": 1.0, "unit": "kg"}),
        json!({"item_id": malt, "quantity": 0.0, "unit": "kg"}),
    ] {
        let r = post(
            &w,
            "/trade/purchase-requests",
            json!({"title": "x", "lines": [line]}),
        )
        .await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    }

    let second = buying_world(&pool).await;
    let r = get(&second, &path).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn rejection_correction_and_approval(pool: PgPool) {
    let w = buying_world(&pool).await;
    let malt = item(&w, "MALT", 0.0, None).await;
    let r = as_user(&w, w.other, "POST", "/trade/purchase-requests", body(&malt)).await;
    let path = format!("/trade/purchase-requests/{}", id(&r.body));
    let approve = json!({"decision": "approve"});
    let r = step(&w, w.admin, &path, "decision", approve.clone()).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    step(&w, w.other, &path, "status", json!({"action": "submit"})).await;

    // A submitted request does not change, and a decision needs the version.
    let etag = get(&w, &path).await.header("etag").to_owned();
    let r = patch(&w, &path, json!({"title": "New"}), &etag).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    let r = post(&w, &format!("{path}/decision"), approve.clone()).await;
    assert_eq!(r.status, StatusCode::PRECONDITION_REQUIRED, "{}", r.body);
    let r = step(&w, w.other, &path, "decision", approve.clone()).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    let reject = |reason: Value| json!({"decision": "reject", "reason": reason});
    let r = step(&w, w.admin, &path, "decision", reject(Value::Null)).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let r = step(&w, w.admin, &path, "decision", reject(json!("too much"))).await;
    assert_eq!(r.body["status"], "rejected", "{}", r.body);
    assert_eq!(r.body["rejection_reason"], "too much");

    // The approver changes the lines: the request is then the own one of the approver too.
    let etag = get(&w, &path).await.header("etag").to_owned();
    let lines = json!([{"item_id": malt, "quantity": 2.0, "unit": "bag"}]);
    let r = patch(&w, &path, json!({"lines": lines}), &etag).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["lines"].as_array().unwrap().len(), 1);
    let r = step(&w, w.other, &path, "status", json!({"action": "submit"})).await;
    assert_eq!(r.body["rejection_reason"], Value::Null, "{}", r.body);
    let r = step(&w, w.admin, &path, "decision", approve).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let only = json!({"decision": "approve", "reason": "only buyer"});
    let r = step(&w, w.admin, &path, "decision", only).await;
    assert_eq!(r.body["status"], "approved", "{}", r.body);
    let r = step(&w, w.other, &path, "status", json!({"action": "cancel"})).await;
    assert_eq!(r.body["status"], "cancelled", "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_request_becomes_one_draft_order_for_each_supplier(pool: PgPool) {
    let w = buying_world(&pool).await;
    created(
        &w,
        "/trade/purchase-approval-settings",
        json!({"base_currency": "GBP", "auto_approve_limit": 500.0}),
    )
    .await;
    let (home, abroad) = (
        supplier(&w, "HOME", "GBP").await,
        supplier(&w, "ABROAD", "EUR").await,
    );
    let malt = item(&w, "MALT", 0.0, None).await;
    let hops = item(&w, "HOPS", 0.0, None).await;
    price(&w, &home, &malt, 1.2, "GBP").await;
    price(&w, &abroad, &hops, 20.0, "EUR").await;
    let (path, request) = approved(
        &w,
        json!({"title": "January", "needed_by": "2099-01-05", "lines": [
            {"item_id": malt, "quantity": 4.0, "unit": "bag"},
            {"item_id": hops, "quantity": 5.0, "unit": "kg"},
            {"description": "Pallet", "quantity": 1.0, "unit": "piece"}]}),
    )
    .await;

    // The free text line has no supplier, then no price.
    let pallet = &request["lines"][2]["id"];
    let r = step(&w, w.admin, &path, "orders", json!({})).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(r.body["errors"][0]["field"], "/lines/2/supplier_id");
    let mut chosen = json!({"lines": [{"line_id": pallet, "supplier_id": home}]});
    let r = step(&w, w.admin, &path, "orders", chosen.clone()).await;
    assert_eq!(r.body["errors"][0]["field"], "/lines/2/unit_price");
    chosen["lines"][0]["unit_price"] = json!(8.0);
    let r = step(&w, w.admin, &path, "orders", chosen.clone()).await;
    assert_eq!(r.body["errors"][0]["field"], "/exchange_rates/EUR");
    let r = step(&w, w.other, &path, "orders", chosen.clone()).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);

    // Nothing was written by the failed calls.
    let orders = get(&w, "/trade/purchase-orders").await;
    assert_eq!(orders.body["items"], json!([]));

    chosen["exchange_rates"] = json!({"EUR": 0.9});
    let r = step(&w, w.admin, &path, "orders", chosen.clone()).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["request"]["status"], "converted");
    let orders = r.body["orders"].as_array().unwrap();
    assert_eq!(orders.len(), 2);
    let of = |s: &str| orders.iter().find(|o| o["supplier_id"] == s).unwrap();
    // 4 bags of 25 kg at 1.2 a kg, and the pallet.
    assert_eq!(of(&home)["lines"][0]["unit_price"], 30.0);
    assert_eq!(of(&home)["total_amount"], 128.0);
    assert_eq!(of(&home)["expected_date"], "2099-01-05");
    assert_eq!(of(&home)["request_id"], request["id"]);
    assert_eq!(of(&abroad)["currency"], "EUR");
    assert_eq!(of(&abroad)["base_amount"], 90.0);
    // The approval of the request is not an approval of the orders.
    assert!(orders.iter().all(|o| o["status"] == "draft"));
    let r = get(&w, &path).await;
    assert_eq!(r.body["orders"].as_array().unwrap().len(), 2, "{}", r.body);

    let r = step(&w, w.admin, &path, "orders", chosen).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);

    // Below the limit of 500: a typed price needs an approval, the list price does not.
    let submit = json!({"action": "submit"});
    let typed = format!("/trade/purchase-orders/{}", id(of(&home)));
    let r = step(&w, w.admin, &typed, "status", submit.clone()).await;
    assert_eq!(r.body["status"], "pending_approval", "{}", r.body);
    for (price, status) in [(None, "approved"), (Some(0.5), "pending_approval")] {
        let (path, request) = approved(&w, body(&malt)).await;
        let line = json!({"line_id": request["lines"][0]["id"], "unit_price": price});
        let r = step(&w, w.admin, &path, "orders", json!({"lines": [line]})).await;
        let order = format!("/trade/purchase-orders/{}", id(&r.body["orders"][0]));
        let r = step(&w, w.admin, &order, "status", submit.clone()).await;
        assert_eq!(r.body["status"], status, "{}", r.body);
    }

    // A blocked supplier gets no order.
    let (path, _) = approved(
        &w,
        json!({"title": "x", "supplier_id": home,
               "lines": [{"item_id": malt, "quantity": 1.0, "unit": "kg"}]}),
    )
    .await;
    let s = format!("/trade/suppliers/{home}");
    let etag = get(&w, &s).await.header("etag").to_owned();
    patch(&w, &s, json!({"status": "suspended"}), &etag).await;
    let r = step(&w, w.admin, &path, "orders", json!({})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn suggestions_are_need_plus_minimum_minus_stock_minus_open_orders(pool: PgPool) {
    let w = buying_world(&pool).await;
    let malt = ingredient(&w, "Pale malt").await;
    let card = item(&w, "MALT", 10.0, Some(&malt)).await;
    let s = supplier(&w, "S-1", "GBP").await;
    price(&w, &s, &card, 1.0, "GBP").await;
    let suggestion = || async {
        let r = get(&w, "/trade/reorder-suggestions").await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.body);
        r.body[0].clone()
    };
    let first = suggestion().await;
    assert_eq!(first["suggested_quantity"], 10.0, "{first}");
    assert_eq!(first["supplier_id"], json!(s));

    let mut recipe = ipa();
    recipe["version"]["fermentables"][0]["ingredient_id"] = json!(malt);
    let (_, version) = published_recipe(&w, recipe).await;
    created(
        &w,
        "/stock/receipts",
        json!({"ingredient_id": malt, "quantity": 2.0, "unit": "kg"}),
    )
    .await;
    assert_eq!(suggestion().await["suggested_quantity"], 8.0);

    // The recipe needs 4.5: the list says 2.5, because 2 are on hand. They are not subtracted
    // a second time.
    created(
        &w,
        "/shopping-list/from-recipe",
        json!({"recipe_version_id": version}),
    )
    .await;
    let now = suggestion().await;
    assert_eq!(now["shopping_need"], 4.5, "{now}");
    assert_eq!(now["suggested_quantity"], 12.5, "{now}");

    // A planned batch of the double volume replaces the list of the same recipe.
    created(
        &w,
        "/batches",
        json!({"recipe_version_id": version, "target_volume_l": 40.0}),
    )
    .await;
    let now = suggestion().await;
    assert_eq!(now["batch_need"], 9.0, "{now}");
    assert_eq!(now["shopping_need"], 0.0, "{now}");
    assert_eq!(now["suggested_quantity"], 17.0, "{now}");

    // A draft is shown and not subtracted; an order on its way is.
    let line = json!([{"item_id": card, "quantity": 0.4, "unit": "bag", "unit_price": 25.0}]);
    let o = created(
        &w,
        "/trade/purchase-orders",
        json!({"supplier_id": s, "currency": "GBP", "lines": line}),
    )
    .await;
    let now = suggestion().await;
    assert_eq!(now["in_preparation"], 10.0, "{now}");
    assert_eq!(now["suggested_quantity"], 17.0, "{now}");
    let path = format!("/trade/purchase-orders/{}", id(&o));
    step(&w, w.admin, &path, "status", json!({"action": "submit"})).await;
    let now = suggestion().await;
    assert_eq!(now["on_order"], 10.0, "{now}");
    assert_eq!(now["suggested_quantity"], 7.0, "{now}");

    let r = call_as(&w, w.other, "GET", "/trade/reorder-suggestions", None, &[]).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn photos_follow_the_request(pool: PgPool) {
    let w = buying_world(&pool).await;
    let malt = item(&w, "MALT", 0.0, None).await;
    let theirs = created(&w, "/trade/purchase-requests", body(&malt)).await;
    let photo = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO attachments (id, workspace_id, kind, record_kind, record_id, object_key, \
             content_type, size_bytes, sha256, uploaded_at) \
         VALUES ($1, $2, 'photo', 'purchase_request', $3::uuid, $1::text, 'image/jpeg', 1, \
             decode(repeat('00', 32), 'hex'), now())",
    )
    .bind(photo)
    .bind(w.ws)
    .bind(id(&theirs))
    .execute(&pool)
    .await
    .unwrap();
    let path = "/attachments?record_kind=purchase_request";
    let count = |r: Reply| r.body["items"].as_array().unwrap().len();
    assert_eq!(count(get(&w, path).await), 1);
    assert_eq!(
        count(call_as(&w, w.other, "GET", path, None, &[]).await),
        0,
        "the photo of somebody else"
    );
    let file = format!("/attachments/{photo}");
    let r = call_as(&w, w.other, "DELETE", &file, None, &[]).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
    let request = format!("/trade/purchase-requests/{}", id(&theirs));
    step(&w, w.admin, &request, "status", json!({"action": "submit"})).await;
    let r = domain::delete(&w, &file).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn the_pdf_and_the_performance_of_a_supplier(pool: PgPool) {
    let w = buying_world(&pool).await;
    let s = supplier(&w, "S-1", "GBP").await;
    let malt = item(&w, "MALT", 0.0, None).await;
    price(&w, &s, &malt, 1.0, "GBP").await;
    let o = created(
        &w,
        "/trade/purchase-orders",
        json!({"supplier_id": s, "currency": "GBP", "notes": "secret", "lines": [
            {"item_id": malt, "quantity": 4.0, "unit": "bag", "unit_price": 27.5}]}),
    )
    .await;
    let path = format!("/trade/purchase-orders/{}", id(&o));
    let r = get(&w, &format!("{path}/pdf")).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    step(&w, w.admin, &path, "status", json!({"action": "submit"})).await;
    let approve = json!({"decision": "approve", "reason": "only buyer"});
    step(&w, w.admin, &path, "decision", approve).await;
    for lang in ["en", "tr"] {
        let r = get(&w, &format!("{path}/pdf?lang={lang}")).await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.body);
        assert_eq!(r.header("content-type"), "application/pdf");
    }
    let r = get(&w, &format!("{path}/pdf?lang=de")).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    w.auth.add(w.other, w.ws, &["purchasing.view"]);
    let r = call_as(&w, w.other, "GET", &format!("{path}/pdf"), None, &[]).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);

    let report = format!("/trade/suppliers/{s}/performance");
    let r = get(&w, &report).await;
    assert_eq!(r.body["finished_orders"], 0, "{}", r.body);
    assert_eq!(r.body["on_time_pct"], Value::Null);

    step(&w, w.admin, &path, "status", json!({"action": "send"})).await;
    step(
        &w,
        w.admin,
        &path,
        "status",
        json!({"action": "confirm", "confirmed_date": "2099-01-12"}),
    )
    .await;
    let line = &o["lines"][0]["id"];
    created(
        &w,
        "/trade/receipts",
        json!({"client_receipt_id": "c-1", "order_id": o["id"],
               "lines": [{"order_line_id": line, "quantity": 3.0}]}),
    )
    .await;
    step(
        &w,
        w.admin,
        &path,
        "status",
        json!({"action": "close", "reason": "rest not needed"}),
    )
    .await;
    let r = get(&w, &report).await;
    assert_eq!(r.body["finished_orders"], 1, "{}", r.body);
    assert_eq!(r.body["on_time_pct"], 100.0);
    assert_eq!(r.body["complete_pct"], 0.0);
    // 27.5 for a bag of 25 kg at a list price of 1.
    assert_eq!(r.body["price_variance_pct"], 10.0);
    let r = call_as(&w, w.other, "GET", &report, None, &[]).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["price_variance_pct"], Value::Null);
}
