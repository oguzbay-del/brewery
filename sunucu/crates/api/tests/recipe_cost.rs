//! Endpoint tests of `recipe_version_cost` (#1878, E02 cost line).
//!
//! Needs PostgreSQL (`#[sqlx::test]`); the engine runs in process.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;

async fn cost_world(pool: &PgPool) -> World {
    let w = world(pool).await;
    let mut perms: Vec<&str> = domain::ALL.to_vec();
    perms.extend(["stock.move", "cost.view"]);
    w.auth.add(w.admin, w.ws, &perms);
    w
}

async fn ingredient(w: &World, body: Value) -> String {
    let r = post(w, "/ingredients", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["id"].as_str().unwrap().to_owned()
}

async fn receive(w: &World, ingredient: &str, lot: &str, kg: f64, cost: f64, day: &str) {
    receive_in(w, ingredient, lot, kg, (cost, "USD"), day).await;
}

async fn receive_in(
    w: &World,
    ingredient: &str,
    lot: &str,
    kg: f64,
    (cost, currency): (f64, &str),
    day: &str,
) {
    let r = post(
        w,
        "/stock/receipts",
        json!({"ingredient_id": ingredient, "quantity": kg, "lot_code": lot,
               "received_on": day, "unit_cost": cost, "cost_currency": currency}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn cost_draws_fifo_then_uses_the_last_price(pool: PgPool) {
    let w = cost_world(&pool).await;
    let pale = ingredient(
        &w,
        json!({"kind": "fermentable", "name": "Pale malt",
               "detail": {"grain_type": "grain", "yield_pct": 80.0, "color_srm": 2.0}}),
    )
    .await;
    let crystal = ingredient(
        &w,
        json!({"kind": "fermentable", "name": "Crystal 60", "price": "3", "price_currency": "USD",
               "detail": {"grain_type": "grain", "yield_pct": 74.0, "color_srm": 60.0}}),
    )
    .await;
    let citra = ingredient(
        &w,
        json!({"kind": "hop", "name": "Citra", "detail": {"alpha_pct": 12.0}}),
    )
    .await;
    // Spec 08 §1.2 example: 1.5 kg at 1.25 gives 1.875, rounded to 1.88 on the row. The newer
    // lot is received first: FIFO goes by the day of receipt.
    receive(&w, &pale, "P-2", 5.0, 2.0, "2026-02-01").await;
    receive(&w, &pale, "P-1", 1.5, 1.25, "2026-01-01").await;
    let r = post(
        &w,
        "/recipes",
        json!({"name": "Cost IPA", "version": {
            "kind": "all_grain", "batch_volume_l": 20.0, "boil_time_min": 60.0,
            "efficiency_pct": 72.0,
            "fermentables": [{"ingredient_id": pale, "amount_kg": 4.5},
                             {"ingredient_id": crystal, "amount_kg": 0.4}],
            "hops": [{"ingredient_id": citra, "amount_kg": 0.05, "usage": "boil",
                      "time_min": 5.0}],
            "yeasts": [{"name": "US-05", "form": "dry", "min_attenuation_pct": 73.0,
                        "max_attenuation_pct": 80.0, "total_cells_billion": 200.0,
                        "packs": 1.0}]
        }}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let version = r.body["draft_version_id"].as_str().unwrap().to_owned();

    let c = post(&w, &format!("/recipe-versions/{version}/cost"), json!({})).await;
    assert_eq!(c.status, StatusCode::OK, "{}", c.body);
    let b = &c.body;
    assert_eq!(b["currency"], "USD", "{b}");
    assert_eq!(b["volume_l"], 20.0);
    // Pale: 1.5 kg at 1.25 (1.88) + 3 kg at 2.00 (6.00) = 7.88. Crystal: no stock, ingredient
    // price 3.00 x 0.4 kg = 1.20 (estimated). Total 9.08; 9.08 / 20 L = 0.454.
    let lines = b["lines"].as_array().unwrap();
    assert_eq!(lines.len(), 2, "{b}");
    assert_eq!(lines[0]["name"], "Pale malt");
    assert_eq!(lines[0]["cost"], "7.88");
    assert_eq!(lines[0]["estimated"], false);
    assert_eq!(lines[0]["unit"], "kg");
    assert_eq!(lines[1]["cost"], "1.20");
    assert_eq!(lines[1]["estimated"], true);
    assert_eq!(b["ingredients_cost"], "9.08");
    assert_eq!(b["total_cost"], "9.08");
    assert_eq!(b["cost_per_l"], "0.454");
    assert_eq!(b["estimated"], true);
    let unpriced: Vec<(&str, &str)> = b["unpriced"]
        .as_array()
        .unwrap()
        .iter()
        .map(|u| (u["kind"].as_str().unwrap(), u["reason"].as_str().unwrap()))
        .collect();
    assert_eq!(unpriced, [("hop", "no_price"), ("yeast", "no_ingredient")]);

    // A member without `cost.view` gets no cost.
    let denied = call_as(
        &w,
        w.other,
        "POST",
        &format!("/recipe-versions/{version}/cost"),
        Some(json!({})),
        &[],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn cost_without_prices_has_no_money_values(pool: PgPool) {
    let w = cost_world(&pool).await;
    let r = post(&w, "/recipes", domain::ipa()).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let version = r.body["draft_version_id"].as_str().unwrap().to_owned();
    let c = post(&w, &format!("/recipe-versions/{version}/cost"), json!({})).await;
    assert_eq!(c.status, StatusCode::OK, "{}", c.body);
    assert_eq!(c.body["cost_per_l"], Value::Null);
    assert_eq!(c.body["currency"], Value::Null);
    assert_eq!(c.body["lines"], json!([]));
    assert_eq!(
        c.body["unpriced"].as_array().unwrap().len(),
        5,
        "{}",
        c.body
    );
}

/// Two hop additions of one hop share the lots, and the part without stock uses the newest price
/// in the currency of the line.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn lines_of_one_ingredient_share_the_stock(pool: PgPool) {
    let w = cost_world(&pool).await;
    let citra = ingredient(
        &w,
        json!({"kind": "hop", "name": "Citra", "detail": {"alpha_pct": 12.0}}),
    )
    .await;
    let pale = ingredient(
        &w,
        json!({"kind": "fermentable", "name": "Pale malt",
               "detail": {"grain_type": "grain", "yield_pct": 80.0, "color_srm": 2.0}}),
    )
    .await;
    receive(&w, &citra, "C-1", 0.05, 20.0, "2026-01-01").await;
    receive(&w, &citra, "C-2", 0.07, 60.0, "2026-02-01").await;
    receive(&w, &pale, "P-1", 1.0, 2.0, "2026-01-01").await;
    receive_in(&w, &pale, "P-2", 10.0, (3.0, "EUR"), "2026-02-01").await;
    let hop = |time: f64| {
        json!({"ingredient_id": citra, "amount_kg": 0.05, "usage": "boil",
               "time_min": time})
    };
    let r = post(
        &w,
        "/recipes",
        json!({"name": "Citra IPA", "version": {
            "kind": "all_grain", "batch_volume_l": 20.0, "boil_time_min": 60.0,
            "efficiency_pct": 72.0,
            "fermentables": [{"ingredient_id": pale, "amount_kg": 4.5}],
            "hops": [hop(60.0), hop(15.0), hop(5.0)]
        }}),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let version = r.body["draft_version_id"].as_str().unwrap().to_owned();
    let c = post(&w, &format!("/recipe-versions/{version}/cost"), json!({})).await;
    assert_eq!(c.status, StatusCode::OK, "{}", c.body);
    let got: Vec<(&str, &str, f64, bool)> = c.body["lines"]
        .as_array()
        .unwrap()
        .iter()
        .map(|l| {
            (
                l["name"].as_str().unwrap(),
                l["cost"].as_str().unwrap(),
                l["missing"].as_str().unwrap().parse().unwrap(),
                l["estimated"].as_bool().unwrap(),
            )
        })
        .collect();
    // Pale: 1 kg at 2.00 from the USD lot + 3.5 kg at 2.00 (last USD price). Citra: 0.05 at 20,
    // 0.05 at 60, then 0.02 at 60 from the stock and 0.03 at 60 without stock.
    assert_eq!(
        got,
        [
            ("Pale malt", "9.00", 0.0, true),
            ("Citra", "1.00", 0.0, false),
            ("Citra", "3.00", 0.0, false),
            ("Citra", "3.00", 0.0, true),
        ],
        "{}",
        c.body
    );
    assert_eq!(c.body["ingredients_cost"], "16.00");
}
