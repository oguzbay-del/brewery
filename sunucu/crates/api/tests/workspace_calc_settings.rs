//! The calculation settings of the workspace in the recipe calculation (E08, #2306). Needs
//! PostgreSQL; the engine runs in process.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, ipa, post, post_with, world};
use serde_json::{Value, json};
use sqlx::PgPool;

async fn draft(w: &World, body: Value) -> String {
    let r = post(w, "/recipes", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body["draft_version_id"].as_str().unwrap().to_owned()
}

async fn calculate(w: &World, id: &str) -> Value {
    let r = post(w, &format!("/recipe-versions/{id}/calculate"), json!({})).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let mut summary = r.body;
    summary.as_object_mut().unwrap().remove("source");
    summary
}

async fn set(w: &World, settings: Value) {
    let r = call_as(w, w.admin, "PATCH", "/settings", Some(settings), &[]).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
}

fn with_options(options: Value) -> Value {
    let mut v = ipa();
    v["version"]["options"] = options;
    v
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_setting_is_the_default_of_a_recipe_option(pool: PgPool) {
    let w = world(&pool).await;
    let mut perms = domain::ALL.to_vec();
    perms.push("workspace.manage");
    w.auth.add(w.admin, w.ws, &perms);
    let plain = draft(&w, ipa()).await;
    let rager = draft(&w, with_options(json!({"ibu_equation": "rager"}))).await;
    let tinseth = draft(&w, with_options(json!({"ibu_equation": "tinseth"}))).await;
    let before = calculate(&w, &plain).await;
    assert!(before.get("workspace_options").is_none(), "{before}");
    let rager_ibu = calculate(&w, &rager).await["ibu"].clone();
    assert_ne!(before["ibu"], rager_ibu);

    // A setting that has nothing to do with the calculation changes no result.
    set(&w, json!({"unit_system": "us"})).await;
    assert_eq!(calculate(&w, &plain).await, before);

    set(
        &w,
        json!({"ibu_equation": "rager", "mash_fg_adjust": false}),
    )
    .await;
    let after = calculate(&w, &plain).await;
    assert_eq!(after["ibu"], rager_ibu);
    assert_eq!(after["og_sg"], before["og_sg"]);
    assert_eq!(
        after["workspace_options"],
        json!({"ibu_equation": "rager", "mash_fg_adjust": false})
    );
    // The option of the recipe wins.
    assert_eq!(calculate(&w, &tinseth).await["ibu"], before["ibu"]);

    // An empty setting gives the earlier result again.
    set(&w, json!({"ibu_equation": null, "mash_fg_adjust": null})).await;
    assert_eq!(calculate(&w, &plain).await, before);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_published_version_keeps_its_settings(pool: PgPool) {
    let w = world(&pool).await;
    let mut perms = domain::ALL.to_vec();
    perms.push("workspace.manage");
    w.auth.add(w.admin, w.ws, &perms);
    set(&w, json!({"ibu_equation": "rager"})).await;
    let id = draft(&w, ipa()).await;
    let summary = calculate(&w, &id).await;
    let version = get(&w, &format!("/recipe-versions/{id}")).await;
    let r = post_with(
        &w,
        &format!("/recipe-versions/{id}/publish"),
        json!({}),
        &[("if-match", version.header("etag"))],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);

    set(&w, json!({"ibu_equation": "garetz"})).await;
    assert_eq!(calculate(&w, &id).await["ibu"], summary["ibu"]);
    // A new calculation from the published version (a scale by 1) has the same bitterness.
    let r = post(
        &w,
        &format!("/recipe-versions/{id}/scale"),
        json!({"factor": 1.0}),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let scaled = r.body["summary"]["ibu"].as_f64().unwrap();
    assert!((scaled - summary["ibu"].as_f64().unwrap()).abs() < 1e-6);
}
