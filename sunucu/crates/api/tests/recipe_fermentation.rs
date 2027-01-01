//! Endpoint tests of the fermentation profile of a recipe draft (E27, #2306). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::float_cmp)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, ipa, patch, post, post_with, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

async fn set(w: &World, user: Uuid, version_id: &str, etag: &str, body: Value) -> support::Reply {
    let path = format!("/recipe-versions/{version_id}/fermentation-profile");
    call_as(w, user, "PUT", &path, Some(body), &[("if-match", etag)]).await
}

async fn profile(pool: &PgPool, ws: Uuid, name: &str, steps: &[(&str, f64, f64)]) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query("INSERT INTO fermentation_profiles (id, workspace_id, name) VALUES ($1, $2, $3)")
        .bind(id)
        .bind(ws)
        .bind(name)
        .execute(pool)
        .await
        .unwrap();
    for (i, (step, temp, minutes)) in steps.iter().enumerate() {
        sqlx::query(
            "INSERT INTO fermentation_profile_steps
                 (id, workspace_id, profile_id, position, name, temp_c, duration_min, ramp_min)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 30)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(id)
        .bind(i32::try_from(i).unwrap())
        .bind(step)
        .bind(temp)
        .bind(minutes)
        .execute(pool)
        .await
        .unwrap();
    }
    id
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_draft_gets_a_copy_of_the_profile_and_the_batch_uses_it(pool: PgPool) {
    let w = world(&pool).await;
    let recipe = post(&w, "/recipes", ipa()).await;
    let draft = recipe.body["draft_version_id"].as_str().unwrap().to_owned();
    let path = format!("/recipe-versions/{draft}");
    let first = get(&w, &path).await;
    // A value of the old profile must not stay with the new one.
    let old = patch(
        &w,
        &path,
        json!({"fermentation_snapshot": {"conditioning_days": 40, "steps": [
            {"name": "Old", "days": 3, "temp_c": 25}]}}),
        first.header("etag"),
    )
    .await;
    assert_eq!(old.status, StatusCode::OK, "{}", old.body);
    let id = profile(
        &pool,
        w.ws,
        "Ale with rest",
        &[("Primary", 19.0, 5760.0), ("Rest", 21.0, 2160.0)],
    )
    .await;

    let done = set(
        &w,
        w.admin,
        &draft,
        old.header("etag"),
        json!({"profile_id": id}),
    )
    .await;
    assert_eq!(done.status, StatusCode::OK, "{}", done.body);
    assert_eq!(
        done.body["fermentation_snapshot"],
        json!({"schema_version": 1, "profile_id": id, "name": "Ale with rest", "steps": [
            {"name": "Primary", "temp_c": 19.0, "days": 4.0, "ramp_min": 30.0},
            {"name": "Rest", "temp_c": 21.0, "days": 1.5, "ramp_min": 30.0}]})
    );
    // The other content of the draft stays.
    assert_eq!(done.body["hops"], old.body["hops"]);
    assert_ne!(done.header("etag"), old.header("etag"));

    // The copy does not follow the saved profile.
    sqlx::query("UPDATE fermentation_profiles SET name = 'Changed' WHERE id = $1")
        .bind(id)
        .execute(&pool)
        .await
        .unwrap();
    let again = get(&w, &path).await;
    assert_eq!(again.body["fermentation_snapshot"]["name"], "Ale with rest");

    let published = post_with(
        &w,
        &format!("{path}/publish"),
        json!({}),
        &[("if-match", again.header("etag"))],
    )
    .await;
    assert_eq!(published.status, StatusCode::OK, "{}", published.body);
    let batch = post(
        &w,
        "/batches",
        json!({"recipe_version_id": draft, "planned_date": "2027-01-10"}),
    )
    .await;
    assert_eq!(batch.status, StatusCode::CREATED, "{}", batch.body);
    let minutes: f64 = sqlx::query_scalar(
        "SELECT extract(epoch FROM planned_end_at - planned_start_at)::float8 / 60
         FROM batch_steps WHERE batch_id = $1 AND kind = 'ferment'",
    )
    .bind(Uuid::parse_str(batch.body["id"].as_str().unwrap()).unwrap())
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(minutes, 5.5 * 1440.0);

    // A published version is fixed.
    let fixed = set(
        &w,
        w.admin,
        &draft,
        published.header("etag"),
        json!({"profile_id": null}),
    )
    .await;
    assert_eq!(fixed.status, StatusCode::CONFLICT, "{}", fixed.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_profile_can_be_removed_and_bad_requests_change_nothing(pool: PgPool) {
    let w = world(&pool).await;
    let recipe = post(&w, "/recipes", ipa()).await;
    let draft = recipe.body["draft_version_id"].as_str().unwrap().to_owned();
    let path = format!("/recipe-versions/{draft}");
    let first = get(&w, &path).await;
    let id = profile(&pool, w.ws, "Lager", &[("Primary", 10.0, 14400.0)]).await;
    let with = set(
        &w,
        w.admin,
        &draft,
        first.header("etag"),
        json!({"profile_id": id}),
    )
    .await;
    assert_eq!(with.status, StatusCode::OK, "{}", with.body);
    let etag = with.header("etag").to_owned();

    let stale = set(
        &w,
        w.admin,
        &draft,
        first.header("etag"),
        json!({"profile_id": null}),
    )
    .await;
    assert_eq!(
        stale.status,
        StatusCode::PRECONDITION_FAILED,
        "{}",
        stale.body
    );
    let empty = profile(&pool, w.ws, "Empty", &[]).await;
    for (body, code) in [
        (json!({"profile_id": Uuid::now_v7()}), "not_found"),
        (json!({"profile_id": empty}), "profile_without_steps"),
    ] {
        let r = set(&w, w.admin, &draft, &etag, body).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["code"], code, "{}", r.body);
    }
    // A missing key is not a removal.
    let missing = set(&w, w.admin, &draft, &etag, json!({})).await;
    assert!(missing.status.is_client_error(), "{}", missing.body);
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let denied = set(&w, w.other, &draft, &etag, json!({"profile_id": null})).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
    assert_eq!(get(&w, &path).await.header("etag"), etag);

    let removed = set(&w, w.admin, &draft, &etag, json!({"profile_id": null})).await;
    assert_eq!(removed.status, StatusCode::OK, "{}", removed.body);
    assert_eq!(removed.body["fermentation_snapshot"], Value::Null);
}
