//! Tank plan and planned placements, on PostgreSQL with the Production module enabled.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{Duration, NaiveDate, Utc};
use domain::{World, call_as, get, ipa, post, published_recipe, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

async fn vessel(pool: &PgPool, ws: Uuid, code: &str, kind: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO vessels (id, workspace_id, code, kind, capacity_l, cleaning_status)
         VALUES ($1, $2, $3, $4, 80, 'clean')",
    )
    .bind(id)
    .bind(ws)
    .bind(code)
    .bind(kind)
    .execute(pool)
    .await
    .unwrap();
    id
}

async fn batch(w: &World, version: &Value) -> Uuid {
    let created = post(w, "/batches", json!({"recipe_version_id": version})).await;
    assert_eq!(created.status, StatusCode::CREATED, "{}", created.body);
    created.body["id"].as_str().unwrap().parse().unwrap()
}

/// A Business workspace with two batches and the vessels `FV1` and `FV2`.
async fn plan_world(pool: &PgPool) -> (World, [Uuid; 2], [Uuid; 2]) {
    let w = world(pool).await;
    // `plan` takes its days from the UTC date. The workspace uses the same zone, else the test
    // fails in the hours when the two dates differ.
    sqlx::query("UPDATE workspaces SET mode = 'business', time_zone = 'UTC' WHERE id = $1")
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
    let mut admin = domain::ALL.to_vec();
    admin.push("batch.plan");
    w.auth.add(w.admin, w.ws, &admin);
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let (_, version) = published_recipe(&w, ipa()).await;
    let version = json!(version);
    let batches = [batch(&w, &version).await, batch(&w, &version).await];
    let vessels = [
        vessel(pool, w.ws, "FV1", "fermenter").await,
        vessel(pool, w.ws, "FV2", "fermenter").await,
    ];
    // Not a place for a beer: it is not in the plan.
    vessel(pool, w.ws, "HLT", "hlt").await;
    (w, batches, vessels)
}

fn plan(batch_id: Uuid, from: i64, to: i64) -> Value {
    let day = |n: i64| -> NaiveDate { (Utc::now() + Duration::days(n)).date_naive() };
    json!({"batch_id": batch_id, "starts_on": day(from), "ends_on": day(to), "volume_l": 40})
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn plan_shows_actual_planned_and_conflicts(pool: PgPool) {
    let (w, [first, second], [fv1, fv2]) = plan_world(&pool).await;
    let placed = post(
        &w,
        &format!("/vessels/{fv1}/placements"),
        json!({"batch_id": first, "volume_l": 40, "occurred_at": Utc::now() - Duration::hours(1)}),
    )
    .await;
    assert_eq!(placed.status, StatusCode::CREATED, "{}", placed.body);

    // A plan into an occupied vessel is allowed and is a conflict.
    let path = format!("/vessels/{fv1}/planned-placements");
    let planned = post(&w, &path, plan(second, 0, 10)).await;
    assert_eq!(planned.status, StatusCode::CREATED, "{}", planned.body);
    let occupancy = planned.body["occupancy_id"].as_str().unwrap().to_owned();

    let read = get(&w, "/tank-plan").await;
    assert_eq!(read.status, StatusCode::OK, "{}", read.body);
    assert_eq!(read.body["days"], 28);
    let names: Vec<&str> = read.body["vessels"]
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v["name"].as_str().unwrap())
        .collect();
    assert_eq!(names, ["FV1", "FV2"]);
    assert_eq!(read.body["entries"].as_array().unwrap().len(), 2);
    assert_eq!(read.body["conflicts"].as_array().unwrap().len(), 1);
    assert_eq!(read.body["summary"]["occupied_count"], 1);
    assert_eq!(read.body["summary"]["fill_percent"], 25);

    // A plan does not block the actual placement in an empty vessel.
    let ahead = post(
        &w,
        &format!("/vessels/{fv2}/planned-placements"),
        plan(first, 20, 30),
    )
    .await;
    assert_eq!(ahead.status, StatusCode::CREATED, "{}", ahead.body);

    let removed = call_as(
        &w,
        w.admin,
        "DELETE",
        &format!("{path}/{occupancy}"),
        None,
        &[],
    )
    .await;
    assert_eq!(removed.status, StatusCode::NO_CONTENT, "{}", removed.body);
    let read = get(&w, "/tank-plan").await;
    assert_eq!(read.body["conflicts"], json!([]));
    let again = call_as(
        &w,
        w.admin,
        "DELETE",
        &format!("{path}/{occupancy}"),
        None,
        &[],
    )
    .await;
    assert_eq!(again.status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn plan_refusals(pool: PgPool) {
    let (w, [first, _], [fv1, _]) = plan_world(&pool).await;
    let path = format!("/vessels/{fv1}/planned-placements");
    for (body, code) in [
        (plan(first, 5, 5), "before_start"),
        (plan(first, -9, -2), "in_past"),
        (plan(first, 0, 500), "out_of_range"),
    ] {
        let refused = post(&w, &path, body).await;
        assert_eq!(
            refused.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{}",
            refused.body
        );
        assert!(
            refused.body.to_string().contains(code),
            "{code}: {}",
            refused.body
        );
    }
    let denied = call_as(
        &w,
        w.other,
        "POST",
        &path,
        Some(plan(first, 1, 5)),
        &[("idempotency-key", "0192f1c0-7a3b-7000-8000-0000000000aa")],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
    let unknown = post(&w, &path, plan(Uuid::now_v7(), 1, 5)).await;
    assert_eq!(unknown.status, StatusCode::NOT_FOUND);
    assert_eq!(
        get(&w, "/tank-plan?days=90").await.status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
}
