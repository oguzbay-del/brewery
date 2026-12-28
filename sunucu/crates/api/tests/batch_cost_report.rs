//! Endpoint tests of `batch_cost_report` (spec 08 §1.5).
//!
//! Needs PostgreSQL (`#[sqlx::test]`); the engine runs in process.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, get, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

async fn cost_world(pool: &PgPool) -> World {
    let w = world(pool).await;
    let mut perms: Vec<&str> = domain::ALL.to_vec();
    perms.extend(["stock.move", "cost.view"]);
    w.auth.add(w.admin, w.ws, &perms);
    business(pool, &w).await;
    w
}

/// The cost report is part of the paid `cost_reports` module.
async fn business(pool: &PgPool, w: &World) {
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(w.ws)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO entitlements (id, workspace_id, feature, source, valid_from, valid_until) \
         VALUES ($1, $2, $3, 'promo', now() - interval '1 day', now() + interval '1 day')",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(billing::PAID_FEATURE)
    .execute(pool)
    .await
    .unwrap();
}

async fn report(w: &World, query: &str) -> (StatusCode, Value) {
    let r = get(w, &format!("/batch-costs{query}")).await;
    (r.status, r.body)
}

async fn ok(w: &World, path: &str, body: Value) -> Value {
    let r = post(w, path, body).await;
    assert!(r.status.is_success(), "{path}: {}", r.body);
    r.body
}

/// Decimal text as a number: the engine does not pad to a fixed scale.
fn n(v: &Value) -> f64 {
    v.as_str().unwrap().parse().unwrap()
}

fn close(v: &Value, expected: f64) {
    assert!((n(v) - expected).abs() < 1e-9, "{v} != {expected}");
}

/// A completed batch of `version` that consumed `kg` of `lot`.
async fn batch(pool: &PgPool, w: &World, version: &str, lot: &str, code: &str, kg: f64) {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO batches (id, workspace_id, code, recipe_version_id, stage, completed_at, \
             actual_volume_l) \
         VALUES ($1, $2, $3, $4::uuid, 'completed', now(), 20)",
    )
    .bind(id)
    .bind(w.ws)
    .bind(code)
    .bind(version)
    .execute(pool)
    .await
    .unwrap();
    if kg > 0.0 {
        sqlx::query(
            "INSERT INTO stock_movements (id, workspace_id, lot_id, kind, quantity, batch_id) \
             VALUES ($1, $2, $3::uuid, 'consume', $4, $5)",
        )
        .bind(Uuid::now_v7())
        .bind(w.ws)
        .bind(lot)
        .bind(-kg)
        .bind(id)
        .execute(pool)
        .await
        .unwrap();
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn report_gives_litre_cost_and_marks_the_outlier(pool: PgPool) {
    let w = cost_world(&pool).await;
    let pale = ok(
        &w,
        "/ingredients",
        json!({"kind": "fermentable", "name": "Pale malt",
               "detail": {"grain_type": "grain", "yield_pct": 80.0, "color_srm": 2.0}}),
    )
    .await["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let receipt = ok(
        &w,
        "/stock/receipts",
        json!({"ingredient_id": pale, "quantity": 100.0, "lot_code": "P-1",
               "received_on": "2026-01-01", "unit_cost": 2.0, "cost_currency": "USD"}),
    )
    .await;
    let lot: Uuid = sqlx::query_scalar("SELECT id FROM stock_lots WHERE lot_code = 'P-1'")
        .fetch_one(&pool)
        .await
        .unwrap_or_else(|e| panic!("{e}: {receipt}"));
    let lot = lot.to_string();
    let recipe = ok(
        &w,
        "/recipes",
        json!({"name": "Pale Ale", "version": {
            "kind": "all_grain", "batch_volume_l": 20.0, "boil_time_min": 60.0,
            "efficiency_pct": 72.0,
            "fermentables": [{"ingredient_id": pale, "amount_kg": 4.5}]
        }}),
    )
    .await;
    let version = recipe["draft_version_id"].as_str().unwrap().to_owned();
    sqlx::query(
        "UPDATE recipe_versions SET status = 'approved', approved_at = now(), approved_by = $2 \
         WHERE id = $1::uuid",
    )
    .bind(&version)
    .bind(w.admin)
    .execute(&pool)
    .await
    .unwrap();

    // 10, 11 and 15 kg at 2.00 over 20 L: 1.000, 1.100 and 1.500 per litre.
    batch(&pool, &w, &version, &lot, "B-1", 10.0).await;
    batch(&pool, &w, &version, &lot, "B-2", 11.0).await;
    batch(&pool, &w, &version, &lot, "B-3", 15.0).await;
    batch(&pool, &w, &version, &lot, "B-4", 0.0).await;

    let (status, body) = report(&w, "").await;
    assert_eq!(status, StatusCode::OK, "{body}");
    assert_eq!(body["currency"], "USD", "{body}");
    close(&body["total_cost"], 72.0);
    close(&body["cost_per_l"], 1.2);
    assert_eq!(body["recipes"][0]["name"], "Pale Ale");
    let rows = body["batches"].as_array().unwrap();
    assert_eq!(rows.len(), 4, "{body}");
    let row = |code: &str| rows.iter().find(|r| r["code"] == code).unwrap();
    close(&row("B-1")["cost_per_l"], 1.0);
    assert_eq!(row("B-1")["outlier"], false);
    close(&row("B-3")["baseline_per_l"], 1.1);
    close(&row("B-3")["deviation_pct"], 36.4);
    assert_eq!(row("B-3")["outlier"], true);
    assert_eq!(row("B-4")["status"], "no_consumption");
    assert_eq!(row("B-4")["cost_per_l"], Value::Null);

    let (status, body) = report(&w, "?from=2026-02-01&to=2026-01-01").await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{body}");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn report_needs_the_cost_permission(pool: PgPool) {
    let w = world(&pool).await;
    w.auth.add(w.admin, w.ws, domain::ALL);
    business(&pool, &w).await;
    let (status, body) = report(&w, "").await;
    assert_eq!(status, StatusCode::FORBIDDEN, "{body}");
}
