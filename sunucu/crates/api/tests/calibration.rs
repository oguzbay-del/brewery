//! Tests of the calibration suggestion of a batch (#1965). Needs PostgreSQL (`#[sqlx::test]`);
//! the engine runs in process.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::float_cmp)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::Utc;
use domain::{World, call_as, get, ipa, patch, post, published_recipe, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

async fn equipment(w: &World) -> String {
    let body = json!({"name": "Kettle", "batch_volume_l": 20.0, "efficiency_pct": 72.0});
    let r = post(w, "/equipment", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["id"].as_str().unwrap().to_owned()
}

async fn batch(w: &World, version: &str, equipment: Option<&str>) -> String {
    let body = json!({"recipe_version_id": version, "equipment_id": equipment});
    let r = post(w, "/batches", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["id"].as_str().unwrap().to_owned()
}

async fn complete(w: &World, id: &str) {
    sqlx::query("UPDATE batches SET stage = 'completed', completed_at = now() WHERE id = $1")
        .bind(Uuid::parse_str(id).unwrap())
        .execute(&w.pool)
        .await
        .unwrap();
}

/// A completed batch with an OG and 20 L in the fermenter.
async fn brewed(w: &World, version: &str, equipment: &str, og: f64) -> String {
    let id = batch(w, version, Some(equipment)).await;
    measure(w, &id, og).await;
    complete(w, &id).await;
    id
}

async fn measure(w: &World, id: &str, og: f64) {
    let item = |kind: &str, value: f64| json!({"id": Uuid::now_v7(), "kind": kind, "value": value, "measured_at": Utc::now()});
    let body = json!({"items": [item("sg", og), item("volume_l", 20.0)]});
    let r = post(w, &format!("/batches/{id}/measurements"), body).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
}

async fn suggestion(w: &World, batch: &str) -> Value {
    let r = get(w, &format!("/batches/{batch}/calibration-suggestion")).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    r.body
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn three_completed_batches_give_a_suggestion(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let eq = equipment(&w).await;

    brewed(&w, &version, &eq, 1.045).await;
    brewed(&w, &version, &eq, 1.046).await;
    // A batch without a measurement and an open batch do not count.
    let empty = batch(&w, &version, Some(&eq)).await;
    complete(&w, &empty).await;
    let open = batch(&w, &version, Some(&eq)).await;
    let few = suggestion(&w, &open).await;
    assert_eq!(few["batches_used"], 2);
    assert_eq!(few["can_suggest"], false);
    assert_eq!(few["reason"], "not_enough_batches");
    assert_eq!(few["suggested_efficiency_pct"], Value::Null);
    assert_eq!(few["current_efficiency_pct"], 72.0);

    let third = brewed(&w, &version, &eq, 1.044).await;
    let ok = suggestion(&w, &third).await;
    assert_eq!(ok["equipment_id"], json!(eq));
    assert_eq!(ok["equipment_version"], 1);
    assert_eq!(ok["batches_used"], 3);
    assert_eq!(ok["can_suggest"], true, "{ok}");
    assert_eq!(ok["reason"], Value::Null);
    // Spec 01 §4.1: mean OG 45 points; the grain bill gives 74.8 points at 100 %.
    let proposed = ok["suggested_efficiency_pct"].as_f64().unwrap();
    assert!((proposed - 60.2).abs() < 0.2, "{proposed}");

    // More actual malt in one batch lowers its efficiency: the batches agree less.
    let v = get(&w, &format!("/recipe-versions/{version}")).await;
    let malt = v.body["fermentables"][0]["id"].as_str().unwrap();
    sqlx::query(
        "INSERT INTO batch_ingredient_actuals (id, workspace_id, batch_id, line_kind, line_id, \
             actual_amount_kg) VALUES ($1, $2, $3, 'fermentable', $4, 6.0)",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(Uuid::parse_str(&third).unwrap())
    .bind(Uuid::parse_str(malt).unwrap())
    .execute(&w.pool)
    .await
    .unwrap();
    assert_eq!(
        suggestion(&w, &third).await["reason"],
        "inconsistent_batches"
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn accept_needs_the_equipment_permission(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let eq = equipment(&w).await;
    let mut last = String::new();
    for og in [1.045, 1.046, 1.044] {
        last = brewed(&w, &version, &eq, og).await;
    }
    let path = format!("/batches/{last}/calibration-suggestion");
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let read = call_as(&w, w.other, "GET", &path, None, &[]).await;
    assert_eq!(read.status, StatusCode::OK, "{}", read.body);
    let accept = json!({"efficiency_pct": read.body["suggested_efficiency_pct"]});
    let denied = call_as(
        &w,
        w.other,
        "PATCH",
        &format!("/equipment/{eq}"),
        Some(accept.clone()),
        &[("if-match", "\"1\"")],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
    w.auth.add(w.other, w.ws, &["batch.record"]);
    let hidden = call_as(&w, w.other, "GET", &path, None, &[]).await;
    assert_eq!(hidden.status, StatusCode::FORBIDDEN);

    let done = patch(&w, &format!("/equipment/{eq}"), accept, "\"1\"").await;
    assert_eq!(done.status, StatusCode::OK, "{}", done.body);
    // The same batches give no second suggestion against the new value.
    let after = suggestion(&w, &last).await;
    assert_eq!(after["equipment_version"], 2);
    assert_eq!(after["reason"], "no_consistent_difference", "{after}");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn no_equipment_and_split_efficiency_give_a_reason(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let bare = batch(&w, &version, None).await;
    let none = suggestion(&w, &bare).await;
    assert_eq!(none["reason"], "no_equipment");
    assert_eq!(none["equipment_id"], Value::Null);

    let eq = equipment(&w).await;
    sqlx::query(
        "UPDATE equipment SET conversion_efficiency_pct = 90, lauter_efficiency_pct = 80 \
         WHERE id = $1",
    )
    .bind(Uuid::parse_str(&eq).unwrap())
    .execute(&w.pool)
    .await
    .unwrap();
    let id = batch(&w, &version, Some(&eq)).await;
    assert_eq!(suggestion(&w, &id).await["reason"], "split_efficiency");

    let unknown = get(
        &w,
        &format!("/batches/{}/calibration-suggestion", Uuid::now_v7()),
    )
    .await;
    assert_eq!(unknown.status, StatusCode::NOT_FOUND);
}

/// A batch with an OG, 20 L in the fermenter and one ingredient that is not in the recipe.
async fn brewed_with(w: &World, version: &str, equipment: &str, kind: &str) {
    let detail = match kind {
        "fermentable" => json!({"grain_type": "grain", "yield_pct": 78.0, "color_srm": 3.0}),
        _ => json!({"alpha_pct": 5.0}),
    };
    let body = json!({"kind": kind, "name": format!("Extra {kind}"), "detail": detail});
    let r = post(w, "/ingredients", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let extra = json!({"substitute_ingredient_id": r.body["id"], "actual_amount_kg": 0.2});
    let id = batch(w, version, Some(equipment)).await;
    let r = post(w, &format!("/batches/{id}/actuals"), extra).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    measure(w, &id, 1.045).await;
    complete(w, &id).await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_off_recipe_malt_excludes_the_batch_and_a_hop_does_not(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let eq = equipment(&w).await;
    brewed(&w, &version, &eq, 1.045).await;
    let last = brewed(&w, &version, &eq, 1.046).await;

    brewed_with(&w, &version, &eq, "fermentable").await;
    assert_eq!(suggestion(&w, &last).await["batches_used"], 2);
    brewed_with(&w, &version, &eq, "hop").await;
    assert_eq!(suggestion(&w, &last).await["batches_used"], 3);
}

/// The planned malt is for the version volume, so a scaled batch counts only with actual amounts.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_scaled_batch_needs_the_actual_malt_amounts(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let eq = equipment(&w).await;
    brewed(&w, &version, &eq, 1.045).await;
    let last = brewed(&w, &version, &eq, 1.046).await;

    let body = json!({"recipe_version_id": version, "equipment_id": eq, "target_volume_l": 25.0});
    let r = post(&w, "/batches", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let scaled = r.body["id"].as_str().unwrap().to_owned();
    measure(&w, &scaled, 1.045).await;
    let v = get(&w, &format!("/recipe-versions/{version}")).await;
    let lines = v.body["fermentables"].as_array().unwrap().clone();
    let record = async |line: &Value| {
        let path = format!(
            "/batches/{scaled}/actuals/fermentable/{}",
            line["id"].as_str().unwrap()
        );
        let body = json!({"actual_amount_kg": 5.0});
        let r = call_as(&w, w.admin, "PUT", &path, Some(body), &[]).await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    };
    record(&lines[0]).await;
    complete(&w, &scaled).await;
    // One line has no actual amount.
    assert_eq!(suggestion(&w, &last).await["batches_used"], 2);

    sqlx::query("UPDATE batches SET stage = 'conditioning', completed_at = NULL WHERE id = $1")
        .bind(Uuid::parse_str(&scaled).unwrap())
        .execute(&w.pool)
        .await
        .unwrap();
    record(&lines[1]).await;
    complete(&w, &scaled).await;
    assert_eq!(suggestion(&w, &last).await["batches_used"], 3);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_equipment_gives_the_suggestion_only_in_its_workspace(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let eq = equipment(&w).await;
    for og in [1.045, 1.046, 1.044] {
        brewed(&w, &version, &eq, og).await;
    }
    let path = format!("/equipment/{eq}/calibration-suggestion");
    let r = get(&w, &path).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["equipment_id"], json!(eq));
    assert_eq!(r.body["batches_used"], 3);
    assert_eq!(r.body["can_suggest"], true, "{}", r.body);

    // A member of another workspace does not see the profile there.
    let other = world(&pool).await;
    let hidden = get(&other, &path).await;
    assert_eq!(hidden.status, StatusCode::NOT_FOUND, "{}", hidden.body);
}
