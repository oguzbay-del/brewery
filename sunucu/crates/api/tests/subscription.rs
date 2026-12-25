//! Subscription state endpoint and the read-only guard (T2.28). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod support;

use std::sync::Arc;

use api::{error::ErrorCode, redis_client::Redis, subscription::require_paid_write};
use axum::http::StatusCode;
use db::{ActorKind, DbContext};
use sqlx::PgPool;
use support::{
    FakeAuth, config, insert_user, insert_workspace, insert_workspace_in, req, send, state_with,
};
use uuid::Uuid;

async fn app(pool: &PgPool, auth: Arc<FakeAuth>) -> axum::Router {
    let state = state_with(pool, Redis::disabled(), auth, config("postgres://unused")).await;
    api::build(state, axum::Router::new())
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn state_endpoint_shows_trial_then_read_only_then_subscription(pool: PgPool) {
    let (ws, other_ws, user) = (Uuid::now_v7(), Uuid::now_v7(), Uuid::now_v7());
    insert_workspace(&pool, ws).await;
    insert_workspace(&pool, other_ws).await;
    insert_user(&pool, user).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(user, ws, &[]);
    let app = app(&pool, auth).await;
    let path = format!("/v1/workspaces/{ws}/subscription");

    let r = send(
        &app,
        req("GET", &path, Some(user))
            .body(axum::body::Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["access"], "full");
    assert_eq!(r.body["access_source"], "trial");
    assert_eq!(r.body["subscriptions"].as_array().unwrap().len(), 0);

    sqlx::query("UPDATE workspaces SET created_at = now() - interval '40 days' WHERE id = $1")
        .bind(ws)
        .execute(&pool)
        .await
        .unwrap();
    let r = send(
        &app,
        req("GET", &path, Some(user))
            .body(axum::body::Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(r.body["access"], "read_only");
    assert_eq!(r.body["access_source"], "none");

    let sub = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO subscriptions (id, workspace_id, source, external_id, product_key, status,
                                    period_ends_at)
         VALUES ($1, $2, 'app_store', 'otx-1', 'pro.monthly', 'active', now() + interval '20 days')",
    )
    .bind(sub)
    .bind(ws)
    .execute(&pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO entitlements (id, workspace_id, feature, source, subscription_id, valid_until)
         VALUES ($1, $2, 'paid_features', 'subscription', $3, now() + interval '20 days')",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(sub)
    .execute(&pool)
    .await
    .unwrap();
    let r = send(
        &app,
        req("GET", &path, Some(user))
            .body(axum::body::Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(r.body["access"], "full");
    assert_eq!(r.body["access_source"], "subscription");
    assert_eq!(r.body["subscriptions"][0]["status"], "active");

    // Another workspace is not visible.
    let other = format!("/v1/workspaces/{other_ws}/subscription");
    let r = send(
        &app,
        req("GET", &other, Some(user))
            .body(axum::body::Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    // No sign-in.
    let r = send(
        &app,
        req("GET", &path, None)
            .body(axum::body::Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn guard_blocks_paid_writes_after_the_trial(pool: PgPool) {
    let (ws, user) = (Uuid::now_v7(), Uuid::now_v7());
    insert_workspace(&pool, ws).await;
    insert_user(&pool, user).await;
    let api = support::app_pool(&pool).await;
    let ctx = DbContext {
        user_id: Some(user),
        workspace_id: Some(ws),
        actor_kind: ActorKind::User,
    };

    let mut tx = db::begin(&api, &ctx).await.unwrap();
    require_paid_write(&mut tx, ws)
        .await
        .expect("trial allows writes");
    drop(tx);

    sqlx::query("UPDATE workspaces SET created_at = now() - interval '2 months' WHERE id = $1")
        .bind(ws)
        .execute(&pool)
        .await
        .unwrap();
    let mut tx = db::begin(&api, &ctx).await.unwrap();
    let err = require_paid_write(&mut tx, ws).await.unwrap_err();
    assert_eq!(err.code(), ErrorCode::EntitlementRequired);
}

/// Creates a workspace with the given mode and age, then runs the paid write guard.
async fn guard_after(
    pool: &PgPool,
    mode: &str,
    age_months: i32,
) -> Result<(), api::error::ApiError> {
    let (ws, user) = (Uuid::now_v7(), Uuid::now_v7());
    insert_workspace_in(pool, ws, mode).await;
    insert_user(pool, user).await;
    sqlx::query(
        "UPDATE workspaces SET created_at = now() - make_interval(months => $2)
         WHERE id = $1",
    )
    .bind(ws)
    .bind(age_months)
    .execute(pool)
    .await
    .unwrap();
    let api = support::app_pool(pool).await;
    let ctx = DbContext {
        user_id: Some(user),
        workspace_id: Some(ws),
        actor_kind: ActorKind::User,
    };
    let mut tx = db::begin(&api, &ctx).await.unwrap();
    require_paid_write(&mut tx, ws).await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn home_trial_is_three_months(pool: PgPool) {
    guard_after(&pool, "home", 2)
        .await
        .expect("home workspace of 2 months has full access");
    let err = guard_after(&pool, "home", 4).await.unwrap_err();
    assert_eq!(err.code(), ErrorCode::EntitlementRequired);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn business_trial_is_one_month(pool: PgPool) {
    let err = guard_after(&pool, "business", 2).await.unwrap_err();
    assert_eq!(err.code(), ErrorCode::EntitlementRequired);
    guard_after(&pool, "business", 0)
        .await
        .expect("new business workspace has full access");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn mode_change_does_not_move_the_end_of_the_trial(pool: PgPool) {
    let (ws, user) = (Uuid::now_v7(), Uuid::now_v7());
    insert_workspace_in(&pool, ws, "home").await;
    insert_user(&pool, user).await;
    sqlx::query(
        "UPDATE workspaces SET created_at = now() - interval '2 months'
         WHERE id = $1",
    )
    .bind(ws)
    .execute(&pool)
    .await
    .unwrap();
    let api = support::app_pool(&pool).await;
    let ctx = DbContext {
        user_id: Some(user),
        workspace_id: Some(ws),
        actor_kind: ActorKind::User,
    };
    let mut tx = db::begin(&api, &ctx).await.unwrap();
    require_paid_write(&mut tx, ws)
        .await
        .expect("home trial is open");
    drop(tx);
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(ws)
        .execute(&pool)
        .await
        .unwrap();
    let mut tx = db::begin(&api, &ctx).await.unwrap();
    require_paid_write(&mut tx, ws)
        .await
        .expect("the first mode was Home: the trial stays open");
    drop(tx);
    // The 3 months of the first mode still close the trial.
    sqlx::query("UPDATE workspaces SET created_at = now() - interval '4 months' WHERE id = $1")
        .bind(ws)
        .execute(&pool)
        .await
        .unwrap();
    let mut tx = db::begin(&api, &ctx).await.unwrap();
    assert!(require_paid_write(&mut tx, ws).await.is_err());
}

/// Exercise the database predicates through the same guard used by paid handlers.
/// Keep invalid entitlements in the table: their mere presence must not unlock writes.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn paid_write_guard_checks_entitlement_lifecycle(pool: PgPool) {
    let api = support::app_pool(&pool).await;
    let staff_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO staff_users (id, google_subject, email, role)
         VALUES ($1, $2, $3, 'support')",
    )
    .bind(staff_id)
    .bind("paid-write-lifecycle-staff")
    .bind("paid-write-lifecycle@example.test")
    .execute(&pool)
    .await
    .unwrap();
    for (name, source, starts_in_days, ends_in_days, deleted, allowed) in [
        ("expired", "promo", -20, Some(-1), false, false),
        ("future", "promo", 1, Some(20), false, false),
        ("deleted", "manual", -1, Some(20), true, false),
        ("promo", "promo", -1, Some(20), false, true),
        ("manual", "manual", -1, Some(20), false, true),
        ("open-ended", "manual", -1, None, false, true),
    ] {
        let (ws, user) = (Uuid::now_v7(), Uuid::now_v7());
        insert_workspace(&pool, ws).await;
        insert_user(&pool, user).await;
        sqlx::query("UPDATE workspaces SET created_at = now() - interval '1 year' WHERE id = $1")
            .bind(ws)
            .execute(&pool)
            .await
            .unwrap();
        sqlx::query(
            "INSERT INTO entitlements
             (id, workspace_id, feature, source, valid_from, valid_until, deleted_at,
              reason, corrected_by_staff_id)
             VALUES ($1, $2, $3, $4, now() + make_interval(days => $5),
                     now() + make_interval(days => $6),
                     CASE WHEN $7 THEN now() ELSE NULL END,
                     CASE WHEN $4 = 'manual' THEN 'Test support correction' ELSE NULL END,
                     $8)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(billing::PAID_FEATURE)
        .bind(source)
        .bind(starts_in_days)
        .bind(ends_in_days)
        .bind(deleted)
        .bind((source == "manual").then_some(staff_id))
        .execute(&pool)
        .await
        .unwrap();
        let ctx = DbContext {
            user_id: Some(user),
            workspace_id: Some(ws),
            actor_kind: ActorKind::User,
        };
        let mut tx = db::begin(&api, &ctx).await.unwrap();
        let result = require_paid_write(&mut tx, ws).await;
        if allowed {
            result.unwrap_or_else(|err| panic!("{name}: {err:?}"));
        } else {
            assert_eq!(
                result.unwrap_err().code(),
                ErrorCode::EntitlementRequired,
                "{name}"
            );
        }
    }
}
