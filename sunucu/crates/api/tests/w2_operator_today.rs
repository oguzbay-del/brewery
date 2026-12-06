#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::NaiveDate;
use domain::{World, call_as, get, ipa, post, published_recipe, world};
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

async fn member(w: &World, user: Uuid) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query("INSERT INTO workspace_members (id, workspace_id, user_id) VALUES ($1, $2, $3)")
        .bind(id)
        .bind(w.ws)
        .bind(user)
        .execute(&w.pool)
        .await
        .unwrap();
    id
}

async fn add_batch(w: &World, version: &str, date: &str) -> Uuid {
    let response = post(
        w,
        "/batches",
        json!({"recipe_version_id": version, "name": "Batch label", "planned_date": date}),
    )
    .await;
    assert_eq!(response.status, StatusCode::CREATED, "{}", response.body);
    Uuid::parse_str(response.body["id"].as_str().unwrap()).unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn today_defaults_to_the_workspace_date_and_requires_recipe_view(pool: PgPool) {
    let w = world(&pool).await;
    member(&w, w.admin).await;
    let date: NaiveDate = sqlx::query_scalar(
        "SELECT (now() AT TIME ZONE time_zone)::date FROM workspaces WHERE id = $1",
    )
    .bind(w.ws)
    .fetch_one(&pool)
    .await
    .unwrap();

    let response = get(&w, "/today").await;
    assert_eq!(response.status, StatusCode::OK, "{}", response.body);
    assert_eq!(
        response.body,
        json!({
            "date": date, "brew_days": [], "active_batches": [], "due_tasks": [],
            "unread_notification_count": 0, "notifications": [],
        }),
    );

    let invalid = get(&w, "/today?date=invalid").await;
    assert_eq!(invalid.status, StatusCode::BAD_REQUEST);

    w.auth.add(w.other, w.ws, &["batch.record"]);
    let denied = call_as(&w, w.other, "GET", "/today", None, &[]).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn today_aggregates_workspace_steps_and_only_the_callers_unread_inbox(pool: PgPool) {
    let w = world(&pool).await;
    let mine = member(&w, w.admin).await;
    let theirs = member(&w, w.other).await;
    let foreign = world(&pool).await;
    let foreign_member = member(&foreign, foreign.admin).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let (_, foreign_version) = published_recipe(&foreign, ipa()).await;
    let planned = add_batch(&w, &version, "2027-03-14").await;
    let no_steps = add_batch(&w, &version, "2027-03-14").await;
    let active = add_batch(&w, &version, "2027-03-01").await;
    let foreign_batch = add_batch(&foreign, &foreign_version, "2027-03-14").await;

    sqlx::query("UPDATE batch_steps SET deleted_at = now() WHERE batch_id = $1")
        .bind(no_steps)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE batches SET stage = 'fermenting' WHERE id = $1")
        .bind(active)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE batch_steps SET status = 'done' WHERE batch_id = $1")
        .bind(active)
        .execute(&pool)
        .await
        .unwrap();
    let due: Uuid = sqlx::query_scalar(
        "UPDATE batch_steps
         SET status = 'pending', planned_start_at = '2027-03-15 03:59:59+00', planned_end_at = NULL
         WHERE batch_id = $1 AND kind = 'ferment' RETURNING id",
    )
    .bind(active)
    .fetch_one(&pool)
    .await
    .unwrap();
    let outside: Uuid = sqlx::query_scalar(
        "UPDATE batch_steps
         SET status = 'pending', planned_start_at = '2027-03-15 04:00:00+00', planned_end_at = NULL
         WHERE batch_id = $1 AND kind = 'package' RETURNING id",
    )
    .bind(active)
    .fetch_one(&pool)
    .await
    .unwrap();

    let unread = Uuid::now_v7();
    let read = Uuid::now_v7();
    for (id, ws, recipient) in [
        (unread, w.ws, mine),
        (read, w.ws, mine),
        (Uuid::now_v7(), w.ws, theirs),
        (Uuid::now_v7(), foreign.ws, foreign_member),
    ] {
        sqlx::query(
            "INSERT INTO notifications (id, workspace_id, recipient_member_id, kind, text_key)
             VALUES ($1, $2, $3, 'reminder', 'notification.reminder')",
        )
        .bind(id)
        .bind(ws)
        .bind(recipient)
        .execute(&pool)
        .await
        .unwrap();
    }
    sqlx::query(
        "INSERT INTO notification_events (id, workspace_id, notification_id, kind)
         VALUES ($1, $2, $3, 'read')",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(read)
    .execute(&pool)
    .await
    .unwrap();

    // New York switches to daylight saving time on this date.
    let response = get(&w, "/today?date=2027-03-14").await;
    assert_eq!(response.status, StatusCode::OK, "{}", response.body);
    let body = response.body;
    let brew_days = body["brew_days"].as_array().unwrap();
    assert_eq!(brew_days.len(), 2);
    assert_eq!(
        brew_days[0],
        json!({"batch_id": no_steps, "recipe_name": "House IPA",
               "planned_at": "2027-03-14T05:00:00Z", "next_step": null}),
    );
    assert_eq!(brew_days[1]["batch_id"], planned.to_string());
    assert_eq!(brew_days[1]["recipe_name"], "House IPA");
    assert_eq!(brew_days[1]["planned_at"], "2027-03-14T08:00:00Z");
    assert!(brew_days[1]["next_step"].is_string());
    assert_eq!(
        body["active_batches"],
        json!([{"batch_id": active, "stage": "fermenting",
                "next_step_due_at": "2027-03-15T03:59:59Z"}]),
    );
    let tasks = body["due_tasks"].as_array().unwrap();
    assert!(tasks.iter().any(|task| {
        task == &json!({"batch_id": active, "step_id": due,
                        "due_at": "2027-03-15T03:59:59Z", "kind": "ferment"})
    }));
    assert!(
        !tasks
            .iter()
            .any(|task| task["step_id"] == outside.to_string())
    );
    assert!(
        !tasks
            .iter()
            .any(|task| task["batch_id"] == foreign_batch.to_string())
    );
    assert_eq!(body["unread_notification_count"], 1);
    let notifications = body["notifications"].as_array().unwrap();
    assert_eq!(notifications.len(), 1);
    assert_eq!(notifications[0]["id"], unread.to_string());
    assert_eq!(notifications[0]["title"], "notification.reminder");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn today_counts_unread_beyond_the_notification_list_cap(pool: PgPool) {
    let w = world(&pool).await;
    let mine = member(&w, w.admin).await;
    sqlx::query(
        "INSERT INTO notifications (id, workspace_id, recipient_member_id, kind, text_key, created_at)
         SELECT gen_random_uuid(), $1, $2, 'reminder', 'notification.reminder',
                '2027-03-14T10:00:00Z'::timestamptz + i * interval '1 second'
         FROM generate_series(1, 51) i",
    )
    .bind(w.ws)
    .bind(mine)
    .execute(&pool)
    .await
    .unwrap();

    let response = get(&w, "/today?date=2027-03-14").await;
    assert_eq!(response.status, StatusCode::OK, "{}", response.body);
    assert_eq!(response.body["unread_notification_count"], 51);
    let notifications = response.body["notifications"].as_array().unwrap();
    assert_eq!(notifications.len(), 50);
    assert_eq!(notifications[0]["created_at"], "2027-03-14T10:00:51Z");
    assert_eq!(notifications[49]["created_at"], "2027-03-14T10:00:02Z");
}
