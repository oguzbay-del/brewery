//! Endpoint tests of the purchase orders module. Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod support;
mod trade;

use axum::http::StatusCode;
use serde_json::{Value, json};
use sqlx::PgPool;
use trade::{World, act, call, get, id, item, patch, post, supplier, version, world};
use uuid::Uuid;

async fn order(w: &World, supplier: &str, item: Uuid, quantity: f64, price: f64) -> support::Reply {
    let r = post(
        w,
        w.buyer,
        "/purchase-orders",
        json!({"supplier_id": supplier, "lines": [
            {"item_id": item, "quantity": quantity, "unit": "kg", "unit_price": price,
             "tax_rate": 10.0}]}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn approval_limit_and_no_approval_of_the_own_order(pool: PgPool) {
    let w = world(&pool).await;
    let malt = item(&w, "M1", "Pale malt", 0.0).await;
    let s = supplier(&w, "A").await;

    // 100 * 10 + 10 % = 1100, below the default limit of 25000: approved at once.
    let small = order(&w, &s, malt, 100.0, 10.0).await;
    assert_eq!(small.body["total_amount"], 1100.0);
    assert!(small.body["order_number"].as_str().unwrap().starts_with("SA-"));
    let path = format!("/purchase-orders/{}", id(&small));
    let submitted = act(&w, w.buyer, &format!("{path}/submit"), version(&small), json!({})).await;
    assert_eq!(submitted.status, StatusCode::OK, "{}", submitted.body);
    assert_eq!(submitted.body["status"], "approved");
    assert_eq!(submitted.body["approval_level"], "none");

    let large = order(&w, &s, malt, 10_000.0, 10.0).await;
    let path = format!("/purchase-orders/{}", id(&large));
    let waiting = act(&w, w.buyer, &format!("{path}/submit"), version(&large), json!({})).await;
    assert_eq!(waiting.body["status"], "pending_approval", "{}", waiting.body);
    let early = act(&w, w.buyer, &format!("{path}/send"), version(&waiting), json!({})).await;
    assert_eq!(early.status, StatusCode::CONFLICT);
    add_approver(&w, w.boss).await;
    let own = act(&w, w.buyer, &format!("{path}/approve"), version(&waiting), json!({"self_approval_reason": "x"})).await;
    assert_eq!(own.status, StatusCode::CONFLICT, "{}", own.body);
    assert_eq!(own.body["errors"][0]["code"], "own_order");
    let clerk = act(&w, w.clerk, &format!("{path}/approve"), version(&waiting), json!({})).await;
    assert_eq!(clerk.status, StatusCode::FORBIDDEN);
    let approved = act(&w, w.boss, &format!("{path}/approve"), version(&waiting), json!({})).await;
    assert_eq!(approved.status, StatusCode::OK, "{}", approved.body);
    assert_eq!(approved.body["status"], "approved");
    let again = act(&w, w.boss, &format!("{path}/approve"), version(&waiting), json!({})).await;
    assert_eq!(again.status, StatusCode::PRECONDITION_FAILED);
    let sent = act(&w, w.buyer, &format!("{path}/send"), version(&approved), json!({})).await;
    assert_eq!(sent.body["status"], "sent", "{}", sent.body);
    let confirmed = act(
        &w,
        w.buyer,
        &format!("{path}/confirm"),
        version(&sent),
        json!({"confirmed_date": "2999-01-01"}),
    )
    .await;
    assert_eq!(confirmed.body["status"], "confirmed", "{}", confirmed.body);
    assert_eq!(confirmed.body["confirmed_date"], "2999-01-01");

    let hidden = get(&w, w.clerk, &path).await;
    assert_eq!(hidden.status, StatusCode::OK);
    assert!(hidden.body.get("total_amount").is_none(), "{}", hidden.body);
    assert!(hidden.body["lines"][0].get("unit_price").is_none());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_only_approver_approves_the_own_order_with_a_reason(pool: PgPool) {
    let w = world(&pool).await;
    let malt = item(&w, "M1", "Pale malt", 0.0).await;
    let s = supplier(&w, "A").await;
    let large = order(&w, &s, malt, 10_000.0, 10.0).await;
    let path = format!("/purchase-orders/{}", id(&large));
    let waiting = act(&w, w.buyer, &format!("{path}/submit"), version(&large), json!({})).await;
    let silent = act(&w, w.buyer, &format!("{path}/approve"), version(&waiting), json!({})).await;
    assert_eq!(silent.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", silent.body);
    let approved = act(
        &w,
        w.buyer,
        &format!("{path}/approve"),
        version(&waiting),
        json!({"self_approval_reason": "only manager"}),
    )
    .await;
    assert_eq!(approved.status, StatusCode::OK, "{}", approved.body);
    assert_eq!(approved.body["status"], "approved");
    assert_eq!(approved.body["self_approval_reason"], "only manager");
}

/// Gives `user` a membership with `purchasing.approve` in the database.
async fn add_approver(w: &World, user: Uuid) {
    let (member, role) = (Uuid::now_v7(), Uuid::now_v7());
    sqlx::query("INSERT INTO workspace_members (id, workspace_id, user_id) VALUES ($1, $2, $3)")
        .bind(member)
        .bind(w.ws)
        .bind(user)
        .execute(&w.pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO roles (id, workspace_id, name) VALUES ($1, $2, 'Approver')")
        .bind(role)
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO role_permissions (workspace_id, role_id, permission)
         VALUES ($1, $2, 'purchasing.approve')",
    )
    .bind(w.ws)
    .bind(role)
    .execute(&w.pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO role_assignments (id, workspace_id, member_id, role_id)
         VALUES ($1, $2, $3, $4)",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(member)
    .bind(role)
    .execute(&w.pool)
    .await
    .unwrap();
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn revision_after_approval_and_received_lines_cannot_shrink(pool: PgPool) {
    let w = world(&pool).await;
    let malt = item(&w, "M1", "Pale malt", 0.0).await;
    let s = supplier(&w, "A").await;
    let draft = order(&w, &s, malt, 100.0, 10.0).await;
    let path = format!("/purchase-orders/{}", id(&draft));
    let approved = act(&w, w.buyer, &format!("{path}/submit"), version(&draft), json!({})).await;
    let line = approved.body["lines"][0].clone();

    // Above the limit after the change: the approval is needed again.
    let mut bigger = line.clone();
    bigger["quantity"] = json!(5000.0);
    let changed = patch(&w, w.buyer, &path, version(&approved), json!({"lines": [bigger]})).await;
    assert_eq!(changed.status, StatusCode::OK, "{}", changed.body);
    assert_eq!(changed.body["status"], "pending_approval");
    assert_eq!(changed.body["total_amount"], 55_000.0);
    let revisions = get(&w, w.buyer, &format!("{path}/revisions")).await;
    assert_eq!(revisions.body["items"][0]["revision_no"], 1, "{}", revisions.body);
    assert_eq!(revisions.body["items"][0]["snapshot"]["total_amount"], 1100.0);
    let approved = act(&w, w.boss, &format!("{path}/approve"), version(&changed), json!({})).await;
    assert_eq!(approved.body["status"], "approved", "{}", approved.body);

    // Accepted quantity (set as the receiving module does).
    sqlx::query("UPDATE purchase_order_lines SET received_quantity = 60 WHERE workspace_id = $1")
        .bind(w.ws)
        .execute(&pool)
        .await
        .unwrap();
    let current = get(&w, w.buyer, &path).await;
    let mut smaller = current.body["lines"][0].clone();
    smaller["quantity"] = json!(50.0);
    let refused = patch(&w, w.buyer, &path, version(&current), json!({"lines": [smaller]})).await;
    assert_eq!(refused.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", refused.body);
    assert_eq!(refused.body["errors"][0]["code"], "below_received");
    let removed = patch(
        &w,
        w.buyer,
        &path,
        version(&current),
        json!({"lines": [{"item_id": malt, "quantity": 1.0, "unit": "kg"}]}),
    )
    .await;
    assert_eq!(removed.status, StatusCode::CONFLICT, "{}", removed.body);
    let cancel = act(&w, w.buyer, &format!("{path}/cancel"), version(&current), json!({"reason": "x"})).await;
    assert_eq!(cancel.status, StatusCode::CONFLICT);
    let closed = act(&w, w.buyer, &format!("{path}/close"), version(&current), json!({"reason": "enough"})).await;
    assert_eq!(closed.body["status"], "closed", "{}", closed.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn request_to_order_suppliers_and_suggestions(pool: PgPool) {
    let w = world(&pool).await;
    let malt = item(&w, "M1", "Pale malt", 500.0).await;
    let s = supplier(&w, "A").await;
    let price = post(
        &w,
        w.buyer,
        &format!("/suppliers/{s}/prices"),
        json!({"item_id": malt, "price": 2.0, "currency": "TRY", "valid_from": "2020-01-01"}),
    )
    .await;
    assert_eq!(price.status, StatusCode::CREATED, "{}", price.body);

    let before = get(&w, w.buyer, "/purchase-suggestions").await;
    assert_eq!(before.status, StatusCode::OK, "{}", before.body);
    // No stock card is linked to the item: the server does not invent a number.
    assert_eq!(before.body["items"][0]["suggested_quantity"], Value::Null);
    assert_eq!(before.body["items"][0]["supplier_id"], s.as_str());

    let request = post(
        &w,
        w.buyer,
        "/purchase-requests",
        json!({"title": "Malt", "lines": [{"item_id": malt, "quantity": 4.0, "unit": "sack"}]}),
    )
    .await;
    assert_eq!(request.status, StatusCode::CREATED, "{}", request.body);
    let path = format!("/purchase-requests/{}", id(&request));
    let own = act(&w, w.buyer, &format!("{path}/reject"), version(&request), json!({"reason": "no"})).await;
    assert_eq!(own.status, StatusCode::CONFLICT, "{}", own.body);
    let order = act(
        &w,
        w.buyer,
        &format!("{path}/convert"),
        version(&request),
        json!({"supplier_id": s}),
    )
    .await;
    assert_eq!(order.status, StatusCode::CREATED, "{}", order.body);
    // 4 sacks of 25 kg at 2 per kg.
    assert_eq!(order.body["lines"][0]["unit_price"], 50.0);
    assert_eq!(order.body["total_amount"], 200.0);
    let done = get(&w, w.buyer, &path).await;
    assert_eq!(done.body["status"], "converted");
    let list = get(&w, w.buyer, "/purchase-orders?status=draft").await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 1, "{}", list.body);

    let second = post(
        &w,
        w.buyer,
        "/purchase-requests",
        json!({"title": "Misc", "lines": [{"description": "Gloves", "quantity": 1.0, "unit": "box"}]}),
    )
    .await;
    let path = format!("/purchase-requests/{}", id(&second));
    let rejected = act(&w, w.boss, &format!("{path}/reject"), version(&second), json!({"reason": "no"})).await;
    assert_eq!(rejected.body["status"], "rejected", "{}", rejected.body);
    let cancel = act(&w, w.buyer, &format!("{path}/cancel"), version(&rejected), json!({})).await;
    assert_eq!(cancel.status, StatusCode::CONFLICT);

    let suspend = patch(&w, w.buyer, &format!("/suppliers/{s}"), 1, json!({"status": "suspended"})).await;
    assert_eq!(suspend.status, StatusCode::OK, "{}", suspend.body);
    let refused = post(
        &w,
        w.buyer,
        "/purchase-orders",
        json!({"supplier_id": s, "lines": [{"item_id": malt, "quantity": 1.0, "unit": "kg"}]}),
    )
    .await;
    assert_eq!(refused.status, StatusCode::CONFLICT, "{}", refused.body);
    let requests = get(&w, w.buyer, "/purchase-requests").await;
    assert_eq!(requests.body["items"].as_array().unwrap().len(), 2);
    let denied = call(&w, w.clerk, "POST", "/purchase-orders", Some(json!({})), &[]).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
}
