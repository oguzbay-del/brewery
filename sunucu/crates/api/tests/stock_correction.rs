//! Endpoint tests of the stock correction (API-GAP E05, #996): the movement keeps the link to
//! a scanned document. Needs PostgreSQL (`#[sqlx::test]`).

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

async fn stock_world(pool: &PgPool) -> World {
    let w = world(pool).await;
    let mut perms: Vec<&str> = domain::ALL.to_vec();
    perms.push("stock.move");
    w.auth.add(w.admin, w.ws, &perms);
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    w
}

/// A lot of 10 kg malt.
async fn lot(w: &World) -> String {
    let i = post(
        w,
        "/ingredients",
        json!({"kind": "fermentable", "name": "Vienna malt",
            "detail": {"grain_type": "grain", "yield_pct": 80.0, "color_srm": 3.0}}),
    )
    .await;
    assert_eq!(i.status, StatusCode::CREATED, "{}", i.body);
    let r = post(
        w,
        "/stock/receipts",
        json!({"ingredient_id": i.body["id"], "quantity": 10.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["lot"]["id"].as_str().unwrap().to_owned()
}

async fn scanned_document(pool: &PgPool, ws: Uuid) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO scanned_documents (id, workspace_id, form_type, object_key, content_type,
            size_bytes, sha256, uploaded_at)
         VALUES ($1, $2, 'stock_transfer', $3, 'application/pdf', 4,
            decode(repeat('55', 32), 'hex'), now())",
    )
    .bind(id)
    .bind(ws)
    .bind(format!("{ws}/documents/{id}"))
    .execute(pool)
    .await
    .unwrap();
    id
}

async fn stored_document(pool: &PgPool, movement: &Value) -> Option<Uuid> {
    let id: Uuid = movement["id"].as_str().unwrap().parse().unwrap();
    sqlx::query_scalar("SELECT scanned_document_id FROM stock_movements WHERE id = $1")
        .bind(id)
        .fetch_one(pool)
        .await
        .unwrap()
}

fn adjust(lot: &str, quantity: f64, document: Option<Uuid>) -> Value {
    json!({"lot_id": lot, "scanned_document_id": document,
        "movement": {"kind": "adjust", "quantity": quantity, "unit": "kg"},
        "reason": "Paper record 14"})
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn correction_keeps_the_document_link(pool: PgPool) {
    let w = stock_world(&pool).await;
    let lot = lot(&w).await;
    let doc = scanned_document(&pool, w.ws).await;

    // With a document: the movement keeps the identifier.
    let r = post(&w, "/stock/corrections", adjust(&lot, -2.5, Some(doc))).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    assert_eq!(r.body["scanned_document_id"], json!(doc));
    assert_eq!(r.body["movement"]["kind"], "adjust");
    assert_eq!(r.body["movement"]["quantity"], -2.5);
    assert!(r.body["negative_stock"].is_null());
    assert_eq!(stored_document(&pool, &r.body["movement"]).await, Some(doc));

    // Without a document: a count. The server calculates the difference.
    let c = post(
        &w,
        "/stock/corrections",
        json!({"lot_id": lot, "movement": {"kind": "count", "quantity": 4.0, "unit": "kg"},
            "reason": "Count on paper"}),
    )
    .await;
    assert_eq!(c.status, StatusCode::CREATED, "{}", c.body);
    assert!(c.body["scanned_document_id"].is_null());
    assert_eq!(c.body["movement"]["quantity"], -3.5);
    assert_eq!(c.body["movement"]["counted_quantity"], 4.0);
    assert_eq!(stored_document(&pool, &c.body["movement"]).await, None);

    // Negative stock is allowed and warns.
    let n = post(&w, "/stock/corrections", adjust(&lot, -5.0, None)).await;
    assert_eq!(n.status, StatusCode::CREATED, "{}", n.body);
    assert_eq!(n.body["negative_stock"]["kind"], "negative_stock");
    assert_eq!(n.body["negative_stock"]["quantity"], -1.0);

    // The same key gives the first answer and writes one row.
    let key = [("idempotency-key", "k-correction")];
    let body = adjust(&lot, 1.0, Some(doc));
    let first = call_as(
        &w,
        w.admin,
        "POST",
        "/stock/corrections",
        Some(body.clone()),
        &key,
    )
    .await;
    assert_eq!(first.status, StatusCode::CREATED, "{}", first.body);
    let again = call_as(&w, w.admin, "POST", "/stock/corrections", Some(body), &key).await;
    assert_eq!(again.status, StatusCode::CREATED, "{}", again.body);
    assert_eq!(again.body["movement"]["id"], first.body["movement"]["id"]);
    let l = get(&w, &format!("/stock/lots/{lot}")).await;
    assert_eq!(l.body["quantity"], 0.0);

    // A document under legal hold can be linked.
    let held = scanned_document(&pool, w.ws).await;
    sqlx::query("UPDATE scanned_documents SET legal_hold = true WHERE id = $1")
        .bind(held)
        .execute(&pool)
        .await
        .unwrap();
    let h = post(&w, "/stock/corrections", adjust(&lot, 1.0, Some(held))).await;
    assert_eq!(h.status, StatusCode::CREATED, "{}", h.body);

    // Validation: reason, kind, unit and quantity.
    for (movement, reason) in [
        (
            json!({"kind": "adjust", "quantity": 1.0, "unit": "kg"}),
            "  ",
        ),
        (
            json!({"kind": "receive", "quantity": 1.0, "unit": "kg"}),
            "x",
        ),
        (json!({"kind": "adjust", "quantity": 1.0, "unit": "l"}), "x"),
        (
            json!({"kind": "adjust", "quantity": 0.0, "unit": "kg"}),
            "x",
        ),
        (
            json!({"kind": "count", "quantity": -1.0, "unit": "kg"}),
            "x",
        ),
    ] {
        let r = post(
            &w,
            "/stock/corrections",
            json!({"lot_id": lot, "movement": movement, "reason": reason}),
        )
        .await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn correction_refuses_a_foreign_document_and_needs_stock_move(pool: PgPool) {
    let w = stock_world(&pool).await;
    let lot = lot(&w).await;

    // A document of another workspace: the handler refuses it before the insert.
    let other_ws = Uuid::now_v7();
    support::insert_workspace(&pool, other_ws).await;
    let foreign = scanned_document(&pool, other_ws).await;
    let r = post(&w, "/stock/corrections", adjust(&lot, 1.0, Some(foreign))).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert!(
        r.body.to_string().contains("/scanned_document_id"),
        "{}",
        r.body
    );

    // The foreign key also refuses it without the handler.
    let lot_id: Uuid = lot.parse().unwrap();
    let direct = sqlx::query(
        "INSERT INTO stock_movements (id, workspace_id, lot_id, kind, quantity, reason,
            scanned_document_id)
         VALUES ($1, $2, $3, 'adjust', 1, 'x', $4)",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(lot_id)
    .bind(foreign)
    .execute(&pool)
    .await
    .unwrap_err();
    assert_eq!(
        direct
            .as_database_error()
            .and_then(|d| d.constraint())
            .unwrap(),
        "stock_movements_workspace_id_scanned_document_id_fkey"
    );

    // A soft-deleted document.
    let deleted = scanned_document(&pool, w.ws).await;
    sqlx::query("UPDATE scanned_documents SET deleted_at = now() WHERE id = $1")
        .bind(deleted)
        .execute(&pool)
        .await
        .unwrap();
    let r = post(&w, "/stock/corrections", adjust(&lot, 1.0, Some(deleted))).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);

    // A lot that does not exist.
    let r = post(
        &w,
        "/stock/corrections",
        adjust(&Uuid::now_v7().to_string(), 1.0, None),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);

    // A member without `stock.move`.
    let doc = scanned_document(&pool, w.ws).await;
    let denied = call_as(
        &w,
        w.other,
        "POST",
        "/stock/corrections",
        Some(adjust(&lot, 1.0, Some(doc))),
        &[("idempotency-key", "k-correction-denied")],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
    let linked: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM stock_movements WHERE scanned_document_id IS NOT NULL",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(linked, 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn correction_refuses_an_unfinished_document_without_changing_stock(pool: PgPool) {
    let w = stock_world(&pool).await;
    let lot = lot(&w).await;
    let doc = scanned_document(&pool, w.ws).await;
    sqlx::query("UPDATE scanned_documents SET uploaded_at = NULL WHERE id = $1")
        .bind(doc)
        .execute(&pool)
        .await
        .unwrap();

    let lot_id: Uuid = lot.parse().unwrap();
    let before: i64 = sqlx::query_scalar("SELECT count(*) FROM stock_movements WHERE lot_id = $1")
        .bind(lot_id)
        .fetch_one(&pool)
        .await
        .unwrap();

    let r = post(&w, "/stock/corrections", adjust(&lot, -2.0, Some(doc))).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert!(
        r.body.to_string().contains("/scanned_document_id"),
        "{}",
        r.body
    );

    let after: i64 = sqlx::query_scalar("SELECT count(*) FROM stock_movements WHERE lot_id = $1")
        .bind(lot_id)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(before, after);
    let current = get(&w, &format!("/stock/lots/{lot}")).await;
    assert_eq!(current.status, StatusCode::OK, "{}", current.body);
    assert_eq!(current.body["quantity"], 10.0);
}
