//! Endpoint tests of the suppliers module. Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod support;
mod trade;

use axum::http::StatusCode;
use serde_json::json;
use sqlx::PgPool;
use trade::{call, get, id, item, patch, post, supplier, version, world};
use uuid::Uuid;

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn duplicate_tax_number_is_rejected_and_updates_need_the_version(pool: PgPool) {
    let w = world(&pool).await;
    let body = json!({"code": "S1", "legal_name": "Malt Co", "tax_number": "123"});
    let first = post(&w, w.buyer, "/suppliers", body).await;
    assert_eq!(first.status, StatusCode::CREATED, "{}", first.body);
    let dup = post(
        &w,
        w.buyer,
        "/suppliers",
        json!({"code": "S2", "legal_name": "Other", "tax_number": " 123 "}),
    )
    .await;
    assert_eq!(dup.status, StatusCode::CONFLICT, "{}", dup.body);
    assert_eq!(dup.body["errors"][0]["field"], "/tax_number");

    let path = format!("/suppliers/{}", id(&first));
    let stale = patch(&w, w.buyer, &path, 99, json!({"status": "suspended"})).await;
    assert_eq!(stale.status, StatusCode::PRECONDITION_FAILED);
    let updated = patch(
        &w,
        w.buyer,
        &path,
        version(&first),
        json!({"status": "passive", "city": "Izmir"}),
    )
    .await;
    assert_eq!(updated.status, StatusCode::OK, "{}", updated.body);
    assert_eq!(updated.body["status"], "passive");
    assert_eq!(updated.body["tax_number"], "123");
    assert_eq!(version(&updated), version(&first) + 1);

    let denied = post(
        &w,
        w.clerk,
        "/suppliers",
        json!({"code": "S3", "legal_name": "X"}),
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let list = get(&w, w.clerk, "/suppliers?status=passive").await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 1);
    let missing = get(&w, w.buyer, &format!("/suppliers/{}", Uuid::now_v7())).await;
    assert_eq!(missing.status, StatusCode::NOT_FOUND);
    let audits: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND action = 'trade.write'",
    )
    .bind(w.ws)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(audits, 2);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn price_history_is_ordered_and_cost_view_guards_prices(pool: PgPool) {
    let w = world(&pool).await;
    let malt = item(&w, "M1", "Pale malt", 0.0).await;
    let (a, b) = (supplier(&w, "A").await, supplier(&w, "B").await);
    for (s, price, from) in [
        (&a, 2.0, "2020-01-01"),
        (&a, 3.0, "2021-01-01"),
        (&b, 2.5, "2020-06-01"),
    ] {
        let r = post(
            &w,
            w.buyer,
            &format!("/suppliers/{s}/prices"),
            json!({"item_id": malt, "price": price, "currency": "TRY", "valid_from": from}),
        )
        .await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    }
    let page = get(&w, w.buyer, &format!("/suppliers/{a}/prices?limit=1")).await;
    assert_eq!(
        page.body["items"][0]["valid_from"], "2021-01-01",
        "{}",
        page.body
    );
    let cursor = page.body["next_cursor"].as_str().unwrap();
    let next = get(
        &w,
        w.buyer,
        &format!("/suppliers/{a}/prices?limit=1&cursor={cursor}"),
    )
    .await;
    assert_eq!(
        next.body["items"][0]["valid_from"], "2020-01-01",
        "{}",
        next.body
    );
    assert_eq!(next.body["next_cursor"], serde_json::Value::Null);

    let compare = get(
        &w,
        w.buyer,
        &format!("/supplier-price-comparison?item_id={malt}"),
    )
    .await;
    assert_eq!(compare.status, StatusCode::OK, "{}", compare.body);
    let prices: Vec<f64> = compare.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| p["price"].as_f64().unwrap())
        .collect();
    assert_eq!(prices, [2.5, 3.0]);

    let hidden = get(&w, w.clerk, &format!("/suppliers/{a}/prices")).await;
    assert_eq!(hidden.status, StatusCode::OK);
    assert!(
        hidden.body["items"][0].get("price").is_none(),
        "{}",
        hidden.body
    );
    assert!(hidden.body["items"][0].get("currency").is_none());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn contacts_and_expiring_documents(pool: PgPool) {
    let w = world(&pool).await;
    let s = supplier(&w, "A").await;
    let contact = post(
        &w,
        w.buyer,
        &format!("/suppliers/{s}/contacts"),
        json!({"full_name": "Ada", "is_primary": true}),
    )
    .await;
    assert_eq!(contact.status, StatusCode::CREATED, "{}", contact.body);
    let second = post(
        &w,
        w.buyer,
        &format!("/suppliers/{s}/contacts"),
        json!({"full_name": "Bo", "is_primary": true}),
    )
    .await;
    assert_eq!(second.status, StatusCode::CONFLICT, "{}", second.body);
    let contacts = get(&w, w.buyer, &format!("/suppliers/{s}/contacts")).await;
    assert_eq!(contacts.body["items"].as_array().unwrap().len(), 1);

    for (title, expires) in [("Old", "2020-01-01"), ("Far", "2999-01-01")] {
        let r = post(
            &w,
            w.buyer,
            &format!("/suppliers/{s}/documents"),
            json!({"kind": "contract", "title": title, "expires_on": expires}),
        )
        .await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    }
    let expiring = get(&w, w.buyer, "/supplier-documents/expiring?days=60").await;
    assert_eq!(expiring.status, StatusCode::OK, "{}", expiring.body);
    assert_eq!(expiring.body["items"].as_array().unwrap().len(), 1);
    assert_eq!(expiring.body["items"][0]["title"], "Old");
    let all = get(&w, w.buyer, &format!("/suppliers/{s}/documents")).await;
    assert_eq!(all.body["items"].as_array().unwrap().len(), 2);
    let no_key = call(&w, w.buyer, "POST", "/suppliers", Some(json!({})), &[]).await;
    assert_eq!(no_key.status, StatusCode::PRECONDITION_REQUIRED);
}
