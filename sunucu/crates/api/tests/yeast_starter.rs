//! Endpoint tests of `yeast_starter_calculate` (#1008): the API loads the yeast and the recipe
//! version values and the real engine in process does the maths. Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{call_as, get, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

const PATH: &str = "/yeast-starters/calculate";

fn recipe(og: Option<f64>) -> Value {
    json!({
        "name": "Starter ale",
        "version": {
            "kind": "all_grain", "batch_volume_l": 20.0, "boil_volume_l": 25.0,
            "boil_time_min": 60.0, "efficiency_pct": 72.0, "target_og_sg": og,
            "fermentables": [
                {"name": "Pale malt", "amount_kg": 4.5, "grain_type": "grain",
                 "yield_pct": 80.0, "color_srm": 2.0}
            ],
            "yeasts": [
                {"name": "WLP001", "form": "liquid", "min_attenuation_pct": 73.0,
                 "max_attenuation_pct": 80.0, "total_cells_billion": 100.0, "packs": 1.0}
            ]
        }
    })
}

/// Creates a recipe; returns (version id, yeast line id).
async fn make(w: &domain::World, og: Option<f64>) -> (String, String) {
    let r = post(w, "/recipes", recipe(og)).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    let version = r.body["draft_version_id"].as_str().unwrap().to_owned();
    let v = get(w, &format!("/recipe-versions/{version}")).await;
    let line = v.body["yeasts"][0]["id"].as_str().unwrap().to_owned();
    (version, line)
}

#[allow(clippy::needless_pass_by_value)]
fn body(line: &str, extra: Value) -> Value {
    let mut b = json!({"yeast_line_id": line, "packaged_on": "2026-11-01", "quantity": 1,
        "method": "stir_plate"});
    for (k, v) in extra.as_object().unwrap() {
        b[k] = v.clone();
    }
    b
}

fn num(v: &Value, key: &str) -> f64 {
    v[key].as_f64().unwrap_or_else(|| panic!("{key} in {v}"))
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn plan_from_explicit_volume_and_og(pool: PgPool) {
    let w = world(&pool).await;
    let (_, line) = make(&w, None).await;
    let r = post(
        &w,
        PATH,
        body(&line, json!({"volume_l": 20.0, "og_sg": 1.060})),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let viability = num(&r.body, "viability_pct");
    assert!(viability > 0.0 && viability <= 100.0, "{}", r.body);
    assert!(num(&r.body, "required_cells_billion") > 0.0);
    let steps = r.body["steps"].as_array().unwrap();
    assert_eq!(steps.len(), 1, "{}", r.body);
    let dme: f64 = steps.iter().map(|s| num(s, "dme_g")).sum();
    assert!((num(&r.body, "total_dme_g") - dme).abs() < 1e-9);
    assert!(num(&steps[0], "volume_l") > 0.0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn recipe_version_supplies_volume_and_og(pool: PgPool) {
    let w = world(&pool).await;
    let (version, line) = make(&w, Some(1.060)).await;
    let from_recipe = post(&w, PATH, body(&line, json!({"recipe_version_id": version}))).await;
    assert_eq!(from_recipe.status, StatusCode::OK, "{}", from_recipe.body);
    // The line alone also finds its version.
    let from_line = post(&w, PATH, body(&line, json!({}))).await;
    assert_eq!(from_line.status, StatusCode::OK, "{}", from_line.body);
    let explicit = post(
        &w,
        PATH,
        body(&line, json!({"volume_l": 20.0, "og_sg": 1.060})),
    )
    .await;
    assert_eq!(explicit.body["steps"], from_recipe.body["steps"]);
    assert_eq!(explicit.body["steps"], from_line.body["steps"]);
    // A request value wins over the recipe value.
    let own = post(
        &w,
        PATH,
        body(
            &line,
            json!({"recipe_version_id": version, "volume_l": 40.0}),
        ),
    )
    .await;
    assert!(
        num(&own.body, "required_cells_billion") > num(&from_recipe.body, "required_cells_billion")
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn explicit_target_replaces_derived_need_and_two_stages(pool: PgPool) {
    let w = world(&pool).await;
    let (_, line) = make(&w, None).await;
    let r = post(
        &w,
        PATH,
        body(
            &line,
            json!({"volume_l": 20.0, "og_sg": 1.060, "target_cells_billion": 300.0,
                "max_steps": 2}),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert!((num(&r.body, "required_cells_billion") - 300.0).abs() < 1e-9);
    assert_eq!(r.body["steps"].as_array().unwrap().len(), 2, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn missing_volume_or_og_is_a_field_error(pool: PgPool) {
    let w = world(&pool).await;
    let (version, line) = make(&w, None).await; // no target OG on the version
    let r = post(&w, PATH, body(&line, json!({"recipe_version_id": version}))).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert!(r.body.to_string().contains("/og_sg"), "{}", r.body);
    assert!(!r.body.to_string().contains("/volume_l"), "{}", r.body);
    // No recipe at all: a library yeast with neither value.
    let r = post(&w, PATH, body(&Uuid::now_v7().to_string(), json!({}))).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn bad_input_is_refused(pool: PgPool) {
    let w = world(&pool).await;
    let (_, line) = make(&w, Some(1.060)).await;
    for extra in [
        json!({"max_steps": 3}),
        json!({"quantity": 0}),
        json!({"og_sg": 9.0}),
        json!({"yeast_id": Uuid::now_v7().to_string()}),
    ] {
        let r = post(&w, PATH, body(&line, extra.clone())).await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{extra}: {}",
            r.body
        );
    }
    let none = json!({"packaged_on": "2026-11-01", "quantity": 1, "method": "still"});
    let r = post(&w, PATH, none).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    // Unknown line and unknown version.
    let r = post(
        &w,
        PATH,
        body(
            &line,
            json!({"recipe_version_id": Uuid::now_v7().to_string()}),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn needs_recipe_view(pool: PgPool) {
    let w = world(&pool).await;
    let (_, line) = make(&w, Some(1.060)).await;
    w.auth.add(w.other, w.ws, &[]);
    let r = call_as(&w, w.other, "POST", PATH, Some(body(&line, json!({}))), &[]).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn cells_per_pack_of_the_request_cover_a_yeast_without_a_value(pool: PgPool) {
    let w = world(&pool).await;
    // A yeast as in the library seed: no cell count.
    let yeast = post(
        &w,
        "/ingredients",
        json!({"kind": "yeast", "name": "Seed yeast", "detail": {"form": "liquid", "min_attenuation_pct": 73.0,
            "max_attenuation_pct": 80.0}}),
    )
    .await;
    assert_eq!(yeast.status, StatusCode::CREATED, "{}", yeast.body);
    let request = |cells: Value| {
        json!({"yeast_id": yeast.body["id"], "packaged_on": "2026-11-01", "quantity": 1,
            "method": "stir_plate", "volume_l": 20.0, "og_sg": 1.060,
            "cells_per_pack_billion": cells})
    };
    let missing = post(&w, PATH, request(Value::Null)).await;
    assert_eq!(
        missing.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        missing.body
    );
    assert_eq!(missing.body["errors"][0]["code"], "yeast_cells_missing");
    let bad = post(&w, PATH, request(json!(0.0))).await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", bad.body);
    assert_eq!(bad.body["errors"][0]["field"], "/cells_per_pack_billion");
    let ok = post(&w, PATH, request(json!(100.0))).await;
    assert_eq!(ok.status, StatusCode::OK, "{}", ok.body);

    // Above the limit of the catalog.
    let huge = post(&w, PATH, request(json!(10_001.0))).await;
    assert_eq!(
        huge.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        huge.body
    );
    assert_eq!(huge.body["errors"][0]["field"], "/cells_per_pack_billion");

    // The value of the request has priority over the value of the yeast (100 on this line).
    let (_, line) = make(&w, Some(1.060)).await;
    let own = post(&w, PATH, body(&line, json!({}))).await;
    assert_eq!(own.status, StatusCode::OK, "{}", own.body);
    let same = post(
        &w,
        PATH,
        body(&line, json!({"cells_per_pack_billion": 100.0})),
    )
    .await;
    assert_eq!(same.body, own.body);
    let more = post(
        &w,
        PATH,
        body(&line, json!({"cells_per_pack_billion": 400.0})),
    )
    .await;
    assert_eq!(more.status, StatusCode::OK, "{}", more.body);
    assert_ne!(more.body, own.body);
}
