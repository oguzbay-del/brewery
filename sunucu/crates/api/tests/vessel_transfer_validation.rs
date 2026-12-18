//! Vessel transfer request validation (issue #1582): same vessel, volume and future time.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{Duration, Utc};
use domain::{World, post, world};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

async fn production_world(pool: &PgPool) -> World {
    let w = world(pool).await;
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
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
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    w
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn same_source_and_target_is_422_same_vessel(pool: PgPool) {
    let w = production_world(&pool).await;
    let vessel = Uuid::now_v7();
    let reply = post(
        &w,
        &format!("/vessels/{vessel}/transfers"),
        json!({
            "target_vessel_id": vessel,
            "volume_l": 10.0,
            "kind": "transfer",
            "occurred_at": (Utc::now() - Duration::hours(1)).to_rfc3339(),
        }),
    )
    .await;
    assert_eq!(
        reply.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        reply.body
    );
    assert_eq!(reply.body["errors"][0]["code"], "same_vessel");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn volume_must_be_positive(pool: PgPool) {
    let w = production_world(&pool).await;
    let source = Uuid::now_v7();
    let target = Uuid::now_v7();
    let occurred_at = (Utc::now() - Duration::hours(1)).to_rfc3339();
    for volume_l in [0.0, -5.0] {
        let reply = post(
            &w,
            &format!("/vessels/{source}/transfers"),
            json!({
                "target_vessel_id": target,
                "volume_l": volume_l,
                "kind": "transfer",
                "occurred_at": occurred_at,
            }),
        )
        .await;
        assert_eq!(
            reply.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{volume_l}: {}",
            reply.body
        );
        assert_eq!(reply.body["errors"][0]["code"], "out_of_range");
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn time_in_the_future_is_422_in_future(pool: PgPool) {
    let w = production_world(&pool).await;
    let source = Uuid::now_v7();
    let target = Uuid::now_v7();
    let reply = post(
        &w,
        &format!("/vessels/{source}/transfers"),
        json!({
            "target_vessel_id": target,
            "volume_l": 10.0,
            "kind": "transfer",
            "occurred_at": (Utc::now() + Duration::days(1)).to_rfc3339(),
        }),
    )
    .await;
    assert_eq!(
        reply.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        reply.body
    );
    assert_eq!(reply.body["errors"][0]["code"], "in_future");
}
