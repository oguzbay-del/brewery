#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{get, ipa, post, published_recipe, world};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn calendar_window_includes_only_planned_batches(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;

    let inside = post(
        &w,
        "/batches",
        json!({"recipe_version_id": version, "planned_date": "2027-01-15"}),
    )
    .await;
    assert_eq!(inside.status, StatusCode::CREATED, "{}", inside.body);
    let inside_id = inside.body["id"].as_str().unwrap();

    let outside = post(
        &w,
        "/batches",
        json!({"recipe_version_id": version, "planned_date": "2027-02-15"}),
    )
    .await;
    assert_eq!(outside.status, StatusCode::CREATED, "{}", outside.body);

    let cal = get(&w, "/calendar?from=2027-01-01&to=2027-01-31").await;
    assert_eq!(cal.status, StatusCode::OK, "{}", cal.body);
    let items = cal.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0]["batch_id"], inside_id);
    assert_eq!(items[0]["planned_date"], "2027-01-15");
    assert_eq!(items[0]["steps"].as_array().unwrap().len(), 6);

    sqlx::query("UPDATE batches SET deleted_at = now() WHERE id = $1")
        .bind(Uuid::parse_str(inside_id).unwrap())
        .execute(&pool)
        .await
        .unwrap();
    let deleted = get(&w, "/calendar?from=2027-01-01&to=2027-01-31").await;
    assert_eq!(deleted.status, StatusCode::OK, "{}", deleted.body);
    assert!(deleted.body["items"].as_array().unwrap().is_empty());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn calendar_window_limits_and_backward_plan_errors(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;

    let reversed = get(&w, "/calendar?from=2027-02-01&to=2027-01-01").await;
    assert_eq!(reversed.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(reversed.body["code"], "validation_failed");
    assert_eq!(reversed.body["errors"][0]["field"], "to");
    assert_eq!(reversed.body["errors"][0]["code"], "out_of_range");

    let too_long = get(&w, "/calendar?from=2027-01-01&to=2028-01-31").await;
    assert_eq!(too_long.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(too_long.body["errors"][0]["field"], "to");

    let bad_date = get(&w, "/calendar?from=not-a-date&to=2027-01-31").await;
    assert_eq!(bad_date.status, StatusCode::BAD_REQUEST);
    assert_eq!(bad_date.body["code"], "malformed_request");

    let plan = post(
        &w,
        "/calendar/backward-plan",
        json!({"recipe_version_id": version, "ready_date": "2027-02-07"}),
    )
    .await;
    assert_eq!(plan.status, StatusCode::OK, "{}", plan.body);
    assert_eq!(plan.body["brew_date"], "2027-01-10");
    assert_eq!(plan.body["fermentation_days"], 14);
    assert_eq!(plan.body["conditioning_days"], 14);

    let missing = post(
        &w,
        "/calendar/backward-plan",
        json!({"recipe_version_id": Uuid::now_v7(), "ready_date": "2027-02-07"}),
    )
    .await;
    assert_eq!(missing.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(missing.body["errors"][0]["field"], "/recipe_version_id");
    assert_eq!(missing.body["errors"][0]["code"], "not_found");
}
