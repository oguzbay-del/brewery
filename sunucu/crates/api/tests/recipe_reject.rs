//! Endpoint tests of issue #2007: `POST /recipe-versions/{id}/reject`
//! (`recipe_version_reject`). Needs PostgreSQL (`#[sqlx::test]`); the engine runs in process.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{call_as, get, ipa, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

/// Business mode: the review steps run with a workspace approver.
async fn set_mode(w: &domain::World, mode: &str) {
    sqlx::query("UPDATE workspaces SET mode = $2 WHERE id = $1")
        .bind(w.ws)
        .bind(mode)
        .execute(&w.pool)
        .await
        .unwrap();
}

async fn new_user(w: &domain::World, perms: &[&str]) -> Uuid {
    let user = Uuid::now_v7();
    sqlx::query("INSERT INTO users (id, display_name) VALUES ($1, 'R')")
        .bind(user)
        .execute(&w.pool)
        .await
        .unwrap();
    w.auth.add(user, w.ws, perms);
    user
}

/// A new recipe; returns (recipe id, draft version id).
async fn draft_recipe(w: &domain::World) -> (String, String) {
    let r = post(w, "/recipes", ipa()).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    (
        r.body["id"].as_str().unwrap().to_owned(),
        r.body["draft_version_id"].as_str().unwrap().to_owned(),
    )
}

async fn etag_of(w: &domain::World, version: &str) -> String {
    get(w, &format!("/recipe-versions/{version}"))
        .await
        .header("etag")
        .to_owned()
}

/// Runs one review step as `user` with the current `ETag`.
async fn step(
    w: &domain::World,
    user: Uuid,
    version: &str,
    op: &str,
    body: Value,
) -> support::Reply {
    let etag = etag_of(w, version).await;
    call_as(
        w,
        user,
        "POST",
        &format!("/recipe-versions/{version}/{op}"),
        Some(body),
        &[("if-match", &etag)],
    )
    .await
}

fn states(reply: &support::Reply) -> Vec<String> {
    reply.body["review_history"]
        .as_array()
        .unwrap()
        .iter()
        .map(|e| e["state"].as_str().unwrap().to_owned())
        .collect()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn submitted_version_is_rejected_and_keeps_the_reason(pool: PgPool) {
    let w = world(&pool).await;
    set_mode(&w, "business").await;
    let (_recipe, v) = draft_recipe(&w).await;

    let submitted = step(
        &w,
        w.admin,
        &v,
        "submit-review",
        json!({"note": "Please check hops"}),
    )
    .await;
    assert_eq!(submitted.status, StatusCode::OK, "{}", submitted.body);
    assert_eq!(submitted.body["review_state"], "in_review");

    let rejected = step(&w, w.admin, &v, "reject", json!({"reason": "Too bitter"})).await;
    assert_eq!(rejected.status, StatusCode::OK, "{}", rejected.body);
    assert_eq!(rejected.body["review_state"], "rejected");
    assert_eq!(states(&rejected), ["in_review", "rejected"]);
    let last = &rejected.body["review_history"][1];
    assert_eq!(last["state"], "rejected");
    assert_eq!(last["actor_id"], json!(w.admin));
    assert_eq!(last["note"], "Too bitter");

    // The reject state is stored in the review events of the version.
    let vid = Uuid::parse_str(&v).unwrap();
    let stored: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM recipe_review_events \
         WHERE recipe_version_id = $1 AND state = 'rejected'",
    )
    .bind(vid)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(stored, 1);

    // A rejected version is final: a repeated reject is a conflict.
    let again = step(&w, w.admin, &v, "reject", json!({"reason": "Again"})).await;
    assert_eq!(again.status, StatusCode::CONFLICT, "{}", again.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn reject_of_a_draft_is_an_invalid_transition(pool: PgPool) {
    let w = world(&pool).await;
    set_mode(&w, "business").await;
    let (_recipe, v) = draft_recipe(&w).await;

    // The version was not submitted: the handler refuses the step.
    let r = step(&w, w.admin, &v, "reject", json!({"reason": "Too bitter"})).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "invalid_transition");

    // The reason is required: a missing field is a bad request, a blank reason is invalid.
    let (_other_recipe, other) = draft_recipe(&w).await;
    let submitted = step(&w, w.admin, &other, "submit-review", json!({})).await;
    assert_eq!(submitted.status, StatusCode::OK, "{}", submitted.body);
    let missing = step(&w, w.admin, &other, "reject", json!({})).await;
    assert_eq!(missing.status, StatusCode::BAD_REQUEST, "{}", missing.body);
    let blank = step(&w, w.admin, &other, "reject", json!({"reason": "   "})).await;
    assert_eq!(
        blank.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        blank.body
    );
    assert_eq!(blank.body["errors"][0]["field"], "/reason");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn reject_needs_the_approver_permission(pool: PgPool) {
    let w = world(&pool).await;
    set_mode(&w, "business").await;
    let viewer = new_user(&w, &["recipe.view"]).await;
    let editor = new_user(&w, &["recipe.view", "recipe.edit"]).await;
    let (_recipe, v) = draft_recipe(&w).await;
    let submitted = step(&w, editor, &v, "submit-review", json!({})).await;
    assert_eq!(submitted.status, StatusCode::OK, "{}", submitted.body);

    // The author submits; the author cannot reject.
    for user in [viewer, editor] {
        let r = step(&w, user, &v, "reject", json!({"reason": "Too bitter"})).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    }
    // The denied attempts leave the version in review.
    let current = get(&w, &format!("/recipe-versions/{v}")).await;
    assert_eq!(current.status, StatusCode::OK, "{}", current.body);
    assert_eq!(current.body["status"], "in_review", "{}", current.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn reject_from_another_workspace_is_hidden(pool: PgPool) {
    let w = world(&pool).await;
    set_mode(&w, "business").await;
    let (_recipe, v) = draft_recipe(&w).await;
    let submitted = step(&w, w.admin, &v, "submit-review", json!({})).await;
    assert_eq!(submitted.status, StatusCode::OK, "{}", submitted.body);

    // A user that is not a member of the workspace does not see the version. The release route
    // hides it the same way (403 or 404), so the same pair is accepted here.
    let outsider = Uuid::now_v7();
    sqlx::query("INSERT INTO users (id, display_name) VALUES ($1, 'O')")
        .bind(outsider)
        .execute(&pool)
        .await
        .unwrap();
    let r = call_as(
        &w,
        outsider,
        "POST",
        &format!("/recipe-versions/{v}/reject"),
        Some(json!({"reason": "Too bitter"})),
        &[("if-match", "\"1\"")],
    )
    .await;
    assert!(
        matches!(
            r.status,
            StatusCode::NOT_FOUND | StatusCode::FORBIDDEN
        ),
        "{}: {}",
        r.status,
        r.body
    );
    let current = get(&w, &format!("/recipe-versions/{v}")).await;
    assert_eq!(current.body["status"], "in_review", "{}", current.body);
}
