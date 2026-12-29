//! Endpoint tests of T2.22: batch from a recipe, steps, actual amounts, measurements (safe to
//! repeat), stage transitions, summary, calendar, and the signed brew day package. Needs
//! PostgreSQL (`#[sqlx::test]`); the engine runs in process.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::too_many_lines,
    clippy::float_cmp
)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::Utc;
use domain::{World, call_as, get, ipa, patch, post, post_with, published_recipe, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

static PACKAGE_KEY_TEST_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn yeast_harvest_list_pages_lineage_and_checks_workspace_permission(pool: PgPool) {
    let w = world(&pool).await;
    let other_workspace = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let (_, other_version) = published_recipe(&other_workspace, ipa()).await;
    let batch = start_batch(&w, &version, json!({})).await;
    let other_batch = start_batch(&other_workspace, &other_version, json!({})).await;
    let batch_id = Uuid::parse_str(batch["id"].as_str().unwrap()).unwrap();
    let other_batch_id = Uuid::parse_str(other_batch["id"].as_str().unwrap()).unwrap();
    let strain_id = Uuid::now_v7();
    let other_strain = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO ingredients (id, kind, name, source) VALUES \
           ($1, 'yeast', 'US-05', 'library'), ($2, 'yeast', 'S-04', 'library')",
    )
    .bind(strain_id)
    .bind(other_strain)
    .execute(&pool)
    .await
    .unwrap();

    let parent = Uuid::from_u128(1);
    let child = Uuid::from_u128(2);
    let different_strain = Uuid::from_u128(3);
    let foreign_harvest = Uuid::from_u128(4);
    sqlx::query(
        "INSERT INTO yeast_generations (id, workspace_id, yeast_ingredient_id, generation, \
             source_batch_id, parent_id, slurry_ml, viability_pct, notes, deleted_at) VALUES \
           ($1, $5, $7, 1, $9, NULL, 250.0, NULL, NULL, NULL), \
           ($2, $5, $7, 2, $9, $1, 150.0, 92.0, 'Second harvest', NULL), \
           ($3, $5, $8, 1, $9, NULL, 200.0, NULL, NULL, NULL), \
           ($4, $6, $7, 1, $10, NULL, 300.0, NULL, NULL, NULL), \
           ('00000000-0000-0000-0000-000000000005', $5, $7, 0, NULL, NULL, 225.0, NULL, NULL, NULL), \
           ('00000000-0000-0000-0000-000000000006', $5, $7, 1, $9, NULL, NULL, NULL, NULL, NULL), \
           ('00000000-0000-0000-0000-000000000007', $5, $7, 1, $9, NULL, 100.0, NULL, NULL, now())",
    )
    .bind(parent)
    .bind(child)
    .bind(different_strain)
    .bind(foreign_harvest)
    .bind(w.ws)
    .bind(other_workspace.ws)
    .bind(strain_id)
    .bind(other_strain)
    .bind(batch_id)
    .bind(other_batch_id)
    .execute(&pool)
    .await
    .unwrap();

    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let path = format!("/yeast-harvests?strain_id={strain_id}&limit=1");
    let first = call_as(&w, w.other, "GET", &path, None, &[]).await;
    assert_eq!(first.status, StatusCode::OK, "{}", first.body);
    let harvest = &first.body["items"][0];
    assert_eq!(harvest["id"], json!(child));
    assert_eq!(harvest["batch_id"], json!(batch_id));
    assert_eq!(harvest["generation"], 2);
    assert_eq!(harvest["parent_harvest_id"], json!(parent));
    assert_eq!(harvest["strain_id"], json!(strain_id));
    assert_eq!(harvest["amount_ml"], 150.0);
    assert_eq!(harvest["viability_pct"], 92.0);
    assert_eq!(harvest["notes"], "Second harvest");
    let cursor = first.body["next_cursor"].as_str().unwrap();
    let second = get(&w, &format!("{path}&cursor={cursor}")).await;
    assert_eq!(second.status, StatusCode::OK, "{}", second.body);
    assert_eq!(second.body["items"][0]["id"], json!(parent));
    assert_eq!(second.body["items"][0]["parent_harvest_id"], Value::Null);
    assert_eq!(second.body["next_cursor"], Value::Null);

    let all = get(&w, "/yeast-harvests").await;
    assert_eq!(all.status, StatusCode::OK, "{}", all.body);
    let ids: Vec<_> = all.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|row| row["id"].clone())
        .collect();
    assert_eq!(ids, [json!(different_strain), json!(child), json!(parent)]);
    assert_eq!(
        get(&w, "/yeast-harvests?cursor=bad").await.status,
        StatusCode::BAD_REQUEST
    );

    sqlx::query("DELETE FROM batches WHERE id = $1")
        .bind(batch_id)
        .execute(&pool)
        .await
        .unwrap();
    let historical = get(&w, &format!("/yeast-harvests?strain_id={strain_id}")).await;
    assert_eq!(historical.status, StatusCode::OK, "{}", historical.body);
    let items = historical.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    assert_eq!(items[0]["batch_id"], json!(batch_id));
    assert_eq!(items[0]["parent_harvest_id"], json!(parent));
    assert_eq!(items[1]["id"], json!(parent));
    assert_eq!(items[1]["batch_id"], json!(batch_id));

    w.auth.add(w.other, w.ws, &[]);
    let forbidden = call_as(&w, w.other, "GET", "/yeast-harvests", None, &[]).await;
    assert_eq!(
        forbidden.status,
        StatusCode::FORBIDDEN,
        "{}",
        forbidden.body
    );
}

async fn harvest_version(w: &World, strains: &[Uuid]) -> String {
    for id in strains {
        sqlx::query(
            "INSERT INTO ingredient_yeasts (id, form, min_attenuation_pct, max_attenuation_pct) \
             VALUES ($1, 'dry', 73, 80) ON CONFLICT (id) DO NOTHING",
        )
        .bind(id)
        .execute(&w.pool)
        .await
        .unwrap();
    }
    let mut body = ipa();
    let line = body["version"]["yeasts"][0].clone();
    body["version"]["yeasts"] = strains
        .iter()
        .map(|id| {
            let mut linked = line.clone();
            linked["ingredient_id"] = json!(id);
            linked
        })
        .collect();
    published_recipe(w, body).await.1
}

async fn harvest_batch(w: &World, version: &str, stage: &str) -> String {
    let batch = start_batch(w, version, json!({})).await;
    let id = batch["id"].as_str().unwrap().to_owned();
    sqlx::query("UPDATE batches SET stage = $2 WHERE id = $1")
        .bind(Uuid::parse_str(&id).unwrap())
        .bind(stage)
        .execute(&w.pool)
        .await
        .unwrap();
    id
}

fn harvest_body(at: &str, source_generation: i32) -> Value {
    json!({"harvested_at": at, "amount_ml": 250.0, "source_generation": source_generation})
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn yeast_harvest_create_records_generation_and_parent(pool: PgPool) {
    let w = world(&pool).await;
    let strain = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO ingredients (id, kind, name, source) VALUES ($1, 'yeast', 'US-05', 'library')",
    )
    .bind(strain)
    .execute(&pool)
    .await
    .unwrap();
    let version = harvest_version(&w, &[strain]).await;
    let batch = harvest_batch(&w, &version, "fermenting").await;
    let path = format!("/batches/{batch}/yeast-harvests");

    let home = post(&w, &path, harvest_body("2026-12-01T10:00:00Z", 0)).await;
    assert_eq!(home.status, StatusCode::FORBIDDEN, "{}", home.body);
    assert_eq!(home.body["errors"][0]["code"], "business_only");
    business(&w).await;

    let first = post(&w, &path, harvest_body("2026-12-01T10:00:00Z", 0)).await;
    assert_eq!(first.status, StatusCode::CREATED, "{}", first.body);
    assert_eq!(first.body["batch_id"], json!(batch));
    assert_eq!(first.body["generation"], 1);
    assert_eq!(first.body["parent_harvest_id"], Value::Null);
    assert_eq!(first.body["strain_id"], json!(strain));
    assert_eq!(first.body["amount_ml"], 250.0);
    assert_eq!(first.body["viability_pct"], Value::Null);

    let mut body = harvest_body("2026-12-02T10:00:00Z", 1);
    body["viability_pct"] = json!(92.0);
    body["notes"] = json!("Second harvest");
    let second = post(&w, &path, body).await;
    assert_eq!(second.status, StatusCode::CREATED, "{}", second.body);
    assert_eq!(second.body["generation"], 2);
    assert_eq!(second.body["parent_harvest_id"], first.body["id"]);
    assert_eq!(second.body["viability_pct"], 92.0);
    assert_eq!(second.body["notes"], "Second harvest");
    let list = get(&w, "/yeast-harvests").await;
    assert_eq!(list.body["items"][0], second.body, "{}", list.body);
    assert_eq!(list.body["items"][1], first.body, "{}", list.body);
    let events: i64 =
        sqlx::query_scalar("SELECT count(*) FROM outbox WHERE topic = 'batch.yeast_harvested'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(events, 2);
    let lots: Vec<(Uuid, Uuid, String, f64)> = sqlx::query_as(
        "SELECT id, ingredient_id, unit, quantity FROM stock_lots WHERE workspace_id = $1 ORDER BY id",
    )
    .bind(w.ws)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(lots.len(), 2);
    assert_eq!(json!(lots[1].0), second.body["id"]);
    assert_eq!(lots[1].1, strain);
    assert_eq!(lots[1].2, "l");
    assert_eq!(lots[1].3, 0.25);

    let mut body = harvest_body("2026-12-04T10:00:00Z", 1);
    body["parent_harvest_id"] = first.body["id"].clone();
    body["strain_id"] = json!(strain);
    let named = post(&w, &path, body.clone()).await;
    assert_eq!(named.status, StatusCode::CREATED, "{}", named.body);
    assert_eq!(named.body["parent_harvest_id"], first.body["id"]);
    // A parent of the wrong generation is not accepted.
    body["parent_harvest_id"] = second.body["id"].clone();
    let wrong = post(&w, &path, body.clone()).await;
    assert_eq!(
        wrong.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        wrong.body
    );
    assert_eq!(wrong.body["errors"][0]["field"], "/parent_harvest_id");
    body["strain_id"] = json!(Uuid::now_v7());
    let other_yeast = post(&w, &path, body).await;
    assert_eq!(other_yeast.body["errors"][0]["code"], "not_in_recipe");

    for (field, value) in [
        ("amount_ml", json!(0.0)),
        ("viability_pct", json!(100.5)),
        ("source_generation", json!(-1)),
    ] {
        let mut body = harvest_body("2026-12-03T10:00:00Z", 0);
        body[field] = value;
        let r = post(&w, &path, body).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], format!("/{field}"));
    }

    w.auth.add(w.other, w.ws, &["recipe.view", "batch.record"]);
    let key = Uuid::now_v7().to_string();
    let forbidden = call_as(
        &w,
        w.other,
        "POST",
        &path,
        Some(harvest_body("2026-12-03T10:00:00Z", 0)),
        &[("idempotency-key", &key)],
    )
    .await;
    assert_eq!(
        forbidden.status,
        StatusCode::FORBIDDEN,
        "{}",
        forbidden.body
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn yeast_harvest_create_checks_stage_and_strain(pool: PgPool) {
    let w = world(&pool).await;
    let strains = [Uuid::now_v7(), Uuid::now_v7()];
    sqlx::query(
        "INSERT INTO ingredients (id, kind, name, source) VALUES \
           ($1, 'yeast', 'US-05', 'library'), ($2, 'yeast', 'S-04', 'library')",
    )
    .bind(strains[0])
    .bind(strains[1])
    .execute(&pool)
    .await
    .unwrap();
    business(&w).await;
    let one = harvest_version(&w, &strains[..1]).await;
    let none = harvest_version(&w, &[]).await;
    let two = harvest_version(&w, &strains).await;
    let free_text = published_recipe(&w, ipa()).await.1;

    for (version, stage, code) in [
        (&one, "planned", "invalid_state"),
        (&one, "cancelled", "invalid_state"),
        (&none, "fermenting", "yeast_ambiguous"),
        (&two, "fermenting", "yeast_ambiguous"),
        (&free_text, "fermenting", "yeast_ambiguous"),
    ] {
        let batch = harvest_batch(&w, version, stage).await;
        let path = format!("/batches/{batch}/yeast-harvests");
        let r = post(&w, &path, harvest_body("2026-12-01T10:00:00Z", 0)).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], "/batch_id");
        assert_eq!(r.body["errors"][0]["code"], code, "{}", r.body);
    }
    for (version, strain) in [
        (&none, strains[0]),
        (&two, strains[1]),
        (&free_text, strains[0]),
    ] {
        let batch = harvest_batch(&w, version, "completed").await;
        let mut body = harvest_body("2026-12-01T10:00:00Z", 0);
        body["strain_id"] = json!(strain);
        let r = post(&w, &format!("/batches/{batch}/yeast-harvests"), body).await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
        assert_eq!(r.body["strain_id"], json!(strain));
    }
    let batch = harvest_batch(&w, &one, "fermenting").await;
    for (at, code) in [
        ("2999-12-01T10:00:00Z", "in_future"),
        ("1970-01-01T00:00:00Z", "too_old"),
    ] {
        let r = post(
            &w,
            &format!("/batches/{batch}/yeast-harvests"),
            harvest_body(at, 0),
        )
        .await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], "/harvested_at");
        assert_eq!(r.body["errors"][0]["code"], code, "{}", r.body);
    }
    let batch = harvest_batch(&w, &none, "fermenting").await;
    let mut body = harvest_body("2026-12-01T10:00:00Z", 0);
    body["strain_id"] = json!(Uuid::now_v7());
    let r = post(&w, &format!("/batches/{batch}/yeast-harvests"), body).await;
    assert_eq!(r.body["errors"][0]["field"], "/strain_id", "{}", r.body);
    let missing = format!("/batches/{}/yeast-harvests", Uuid::now_v7());
    let r = post(&w, &missing, harvest_body("2026-12-01T10:00:00Z", 0)).await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}

fn key() {
    api::brew_day::set_signing_key(b"test-signing-key-of-the-brew-day-package", "k-test");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn today_lists_only_visible_open_steps_for_the_day(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let batch = start_batch(&w, &version, json!({"planned_date": "2027-01-10"})).await;
    let batch_id = batch["id"].as_str().unwrap();

    let today = get(&w, "/production/today?date=2027-01-10").await;
    assert_eq!(today.status, StatusCode::OK, "{}", today.body);
    assert_eq!(today.body["date"], "2027-01-10");
    assert_eq!(today.body["items"].as_array().unwrap().len(), 6);
    assert_eq!(today.body["items"][0]["batch_id"], json!(batch_id));

    sqlx::query(
        "UPDATE batch_steps SET status = 'done' \
         WHERE id = (SELECT id FROM batch_steps WHERE batch_id = $1 ORDER BY position LIMIT 1)",
    )
    .bind(Uuid::parse_str(batch_id).unwrap())
    .execute(&pool)
    .await
    .unwrap();
    let after_done = get(&w, "/production/today?date=2027-01-10").await;
    assert_eq!(
        after_done.body["items"].as_array().unwrap().len(),
        5,
        "{}",
        after_done.body
    );
    let other_date = get(&w, "/production/today?date=2027-01-11").await;
    assert_eq!(other_date.body["items"], json!([]));
    let invalid = get(&w, "/production/today").await;
    assert_eq!(invalid.status, StatusCode::BAD_REQUEST);

    w.auth.add(w.other, w.ws, &[]);
    let forbidden = call_as(
        &w,
        w.other,
        "GET",
        "/production/today?date=2027-01-10",
        None,
        &[],
    )
    .await;
    assert_eq!(
        forbidden.status,
        StatusCode::FORBIDDEN,
        "{}",
        forbidden.body
    );
}

async fn today_member(w: &World, user: Uuid) -> Uuid {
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

async fn today_notify(pool: &PgPool, ws: Uuid, member: Uuid) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO notifications (id, workspace_id, recipient_member_id, kind, text_key) \
         VALUES ($1, $2, $3, 'reminder', 'notification.reminder')",
    )
    .bind(id)
    .bind(ws)
    .bind(member)
    .execute(pool)
    .await
    .unwrap();
    id
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn today_returns_200_with_recipe_view_and_403_without_it(pool: PgPool) {
    let w = world(&pool).await;
    today_member(&w, w.admin).await;
    let ok = get(&w, "/today?date=2027-01-10").await;
    assert_eq!(ok.status, StatusCode::OK, "{}", ok.body);
    assert_eq!(ok.body["date"], "2027-01-10");

    w.auth.add(w.other, w.ws, &["batch.record"]);
    let denied = call_as(&w, w.other, "GET", "/today?date=2027-01-10", None, &[]).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);

    w.auth.add(w.other, w.ws, &["recipe.view"]);
    today_member(&w, w.other).await;
    let viewer = call_as(&w, w.other, "GET", "/today?date=2027-01-10", None, &[]).await;
    assert_eq!(viewer.status, StatusCode::OK, "{}", viewer.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn today_returns_404_for_missing_workspace(pool: PgPool) {
    let mut w = world(&pool).await;
    w.ws = Uuid::now_v7();
    w.auth.add(w.admin, w.ws, &["recipe.view"]);

    for path in ["/today", "/today?date=2027-01-10"] {
        let response = get(&w, path).await;
        assert_eq!(response.status, StatusCode::NOT_FOUND, "{}", response.body);
        assert_eq!(response.body["code"], "not_found");
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn today_is_empty_on_a_day_without_work(pool: PgPool) {
    let w = world(&pool).await;
    today_member(&w, w.admin).await;
    let r = get(&w, "/today?date=2027-01-10").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(
        r.body,
        json!({
            "date": "2027-01-10", "brew_days": [], "active_batches": [], "due_tasks": [],
            "unread_notification_count": 0, "notifications": [],
        })
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn today_shows_brew_day_active_batch_due_step_and_unread_notification(pool: PgPool) {
    let w = world(&pool).await;
    let mine = today_member(&w, w.admin).await;
    let theirs = today_member(&w, w.other).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let brew = start_batch(&w, &version, json!({"planned_date": "2027-01-10"})).await;
    let brew_id = Uuid::parse_str(brew["id"].as_str().unwrap()).unwrap();
    let active = start_batch(&w, &version, json!({"planned_date": "2027-01-01"})).await;
    let active_id = Uuid::parse_str(active["id"].as_str().unwrap()).unwrap();
    sqlx::query("UPDATE batches SET stage = 'fermenting' WHERE id = $1")
        .bind(active_id)
        .execute(&pool)
        .await
        .unwrap();
    // The active batch is not date limited. Its due step is in the day of the query.
    let due: Uuid = sqlx::query_scalar(
        "UPDATE batch_steps SET status = 'pending', planned_start_at = '2027-01-10 12:00:00+00', \
                planned_end_at = NULL \
         WHERE id = (SELECT id FROM batch_steps WHERE batch_id = $1 ORDER BY position LIMIT 1) \
         RETURNING id",
    )
    .bind(active_id)
    .fetch_one(&pool)
    .await
    .unwrap();
    let unread = today_notify(&pool, w.ws, mine).await;
    today_notify(&pool, w.ws, theirs).await;

    let r = get(&w, "/today?date=2027-01-10").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let brew_days = r.body["brew_days"].as_array().unwrap();
    assert_eq!(brew_days.len(), 1, "{}", r.body);
    assert_eq!(brew_days[0]["batch_id"], json!(brew_id));
    assert_eq!(brew_days[0]["recipe_name"], "House IPA");
    let active_list = r.body["active_batches"].as_array().unwrap();
    assert_eq!(active_list.len(), 1, "{}", r.body);
    assert_eq!(active_list[0]["batch_id"], json!(active_id));
    assert_eq!(active_list[0]["stage"], "fermenting");
    let tasks = r.body["due_tasks"].as_array().unwrap();
    assert!(
        tasks
            .iter()
            .any(|t| t["step_id"] == json!(due) && t["batch_id"] == json!(active_id)),
        "{}",
        r.body
    );
    assert_eq!(r.body["unread_notification_count"], 1);
    let notifications = r.body["notifications"].as_array().unwrap();
    assert_eq!(notifications.len(), 1);
    assert_eq!(notifications[0]["id"], json!(unread));

    // The active batch stays in the list on another date.
    let other_day = get(&w, "/today?date=2027-02-20").await;
    assert_eq!(other_day.body["brew_days"], json!([]));
    assert_eq!(other_day.body["due_tasks"], json!([]));
    assert_eq!(
        other_day.body["active_batches"].as_array().unwrap().len(),
        1
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn today_does_not_leak_data_of_a_second_workspace(pool: PgPool) {
    let w = world(&pool).await;
    let foreign = world(&pool).await;
    today_member(&w, w.admin).await;
    let foreign_member = today_member(&foreign, foreign.admin).await;
    let (_, foreign_version) = published_recipe(&foreign, ipa()).await;
    let batch = start_batch(
        &foreign,
        &foreign_version,
        json!({"planned_date": "2027-01-10"}),
    )
    .await;
    let batch_id = Uuid::parse_str(batch["id"].as_str().unwrap()).unwrap();
    sqlx::query("UPDATE batches SET stage = 'fermenting' WHERE id = $1")
        .bind(batch_id)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query(
        "UPDATE batch_steps SET status = 'pending', planned_start_at = '2027-01-10 12:00:00+00', \
                planned_end_at = NULL \
         WHERE batch_id = $1",
    )
    .bind(batch_id)
    .execute(&pool)
    .await
    .unwrap();
    today_notify(&pool, foreign.ws, foreign_member).await;

    let mine = get(&w, "/today?date=2027-01-10").await;
    assert_eq!(mine.status, StatusCode::OK, "{}", mine.body);
    assert_eq!(mine.body["brew_days"], json!([]));
    assert_eq!(mine.body["active_batches"], json!([]));
    assert_eq!(mine.body["due_tasks"], json!([]));
    assert_eq!(mine.body["unread_notification_count"], 0);
    assert_eq!(mine.body["notifications"], json!([]));

    let theirs = get(&foreign, "/today?date=2027-01-10").await;
    assert_eq!(theirs.status, StatusCode::OK, "{}", theirs.body);
    assert_eq!(theirs.body["brew_days"].as_array().unwrap().len(), 1);
    assert_eq!(theirs.body["unread_notification_count"], 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn today_uses_the_workspace_time_zone_near_midnight(pool: PgPool) {
    let w = world(&pool).await;
    today_member(&w, w.admin).await;
    sqlx::query("UPDATE workspaces SET time_zone = 'Asia/Tokyo' WHERE id = $1")
        .bind(w.ws)
        .execute(&pool)
        .await
        .unwrap();
    let (_, version) = published_recipe(&w, ipa()).await;
    let batch = start_batch(&w, &version, json!({"planned_date": "2027-06-10"})).await;
    let batch_id = Uuid::parse_str(batch["id"].as_str().unwrap()).unwrap();
    sqlx::query("UPDATE batches SET stage = 'fermenting' WHERE id = $1")
        .bind(batch_id)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("UPDATE batch_steps SET status = 'done' WHERE batch_id = $1")
        .bind(batch_id)
        .execute(&pool)
        .await
        .unwrap();
    // Tokyo is UTC+9. The local day 2027-06-10 runs from 06-09 15:00 UTC to 06-10 15:00 UTC.
    let mut ids = Vec::new();
    for at in [
        "2027-06-09 14:59:59+00",
        "2027-06-09 15:00:00+00",
        "2027-06-10 14:59:59+00",
        "2027-06-10 15:00:00+00",
    ] {
        let id: Uuid = sqlx::query_scalar(
            "INSERT INTO batch_steps (id, workspace_id, batch_id, position, name, kind, status, \
                    planned_start_at) \
             SELECT gen_random_uuid(), workspace_id, batch_id, 100 + (SELECT count(*) \
                    FROM batch_steps WHERE batch_id = $1), 'edge', kind, 'pending', $2::timestamptz \
             FROM batch_steps WHERE batch_id = $1 LIMIT 1 RETURNING id",
        )
        .bind(batch_id)
        .bind(at)
        .fetch_one(&pool)
        .await
        .unwrap();
        ids.push(id);
    }

    let r = get(&w, "/today?date=2027-06-10").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let due: Vec<Value> = r.body["due_tasks"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["step_id"].clone())
        .collect();
    assert_eq!(due, [json!(ids[1]), json!(ids[2])], "{}", r.body);
    assert_eq!(r.body["brew_days"][0]["batch_id"], json!(batch_id));

    let previous = get(&w, "/today?date=2027-06-09").await;
    let due: Vec<Value> = previous.body["due_tasks"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["step_id"].clone())
        .collect();
    assert_eq!(due, [json!(ids[0])], "{}", previous.body);
}

// --- daily tank tour (E45, #1340) ---------------------------------------------------------

async fn tour_vessel(pool: &PgPool, ws: Uuid, code: &str, area: Option<Uuid>) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO vessels (id, workspace_id, code, kind, capacity_l, cleaning_status, area_id) \
         VALUES ($1, $2, $3, 'fermenter', 80, 'clean', $4)",
    )
    .bind(id)
    .bind(ws)
    .bind(code)
    .bind(area)
    .execute(pool)
    .await
    .unwrap();
    id
}

async fn tour_area(pool: &PgPool, ws: Uuid, name: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query("INSERT INTO production_areas (id, workspace_id, name) VALUES ($1, $2, $3)")
        .bind(id)
        .bind(ws)
        .bind(name)
        .execute(pool)
        .await
        .unwrap();
    id
}

/// Fills the vessel with the batch from `from` (UTC text) with no end.
async fn tour_fill(pool: &PgPool, ws: Uuid, batch: Uuid, vessel: Uuid, from: &str) {
    sqlx::query(
        "INSERT INTO vessel_occupancies (id, workspace_id, batch_id, vessel_id, status, period, \
                volume_l) \
         VALUES ($1, $2, $3, $4, 'actual', tstzrange($5::timestamptz, NULL, '[)'), 20)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(batch)
    .bind(vessel)
    .bind(from)
    .execute(pool)
    .await
    .unwrap();
}

async fn tour_measure(pool: &PgPool, ws: Uuid, batch: Uuid, kind: &str, value: f64, at: &str) {
    sqlx::query("SELECT create_measurement_partition($1::timestamptz::date)")
        .bind(at)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO measurements (id, workspace_id, batch_id, kind, value, measured_at, source) \
         VALUES ($1, $2, $3, $4, $5, $6::timestamptz, 'manual')",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(batch)
    .bind(kind)
    .bind(value)
    .bind(at)
    .execute(pool)
    .await
    .unwrap();
}

async fn tour_batch(w: &World, version: &str, stage: &str) -> Uuid {
    let batch = start_batch(w, version, json!({})).await;
    let id = Uuid::parse_str(batch["id"].as_str().unwrap()).unwrap();
    sqlx::query("UPDATE batches SET stage = $2 WHERE id = $1")
        .bind(id)
        .bind(stage)
        .execute(&w.pool)
        .await
        .unwrap();
    // Plan steps far in the future: no overdue alert unless a test sets one.
    sqlx::query(
        "UPDATE batch_steps SET status = 'pending', \
                planned_start_at = '2099-01-01 00:00:00+00'::timestamptz + make_interval(hours => position), \
                planned_end_at = '2099-01-01 00:30:00+00'::timestamptz + make_interval(hours => position) \
         WHERE batch_id = $1",
    )
    .bind(id)
    .execute(&w.pool)
    .await
    .unwrap();
    id
}

fn tour_codes(item: &Value) -> Vec<(String, String)> {
    item["alerts"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| {
            (
                a["code"].as_str().unwrap().to_owned(),
                a["severity"].as_str().unwrap().to_owned(),
            )
        })
        .collect()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn tank_tour_lists_empty_and_full_vessels_with_measurement_and_days(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let batch = tour_batch(&w, &version, "fermenting").await;
    let empty = tour_vessel(&pool, w.ws, "FV-2", None).await;
    let full = tour_vessel(&pool, w.ws, "FV-1", None).await;
    tour_fill(&pool, w.ws, batch, full, "2026-01-06 10:00:00+00").await;
    tour_measure(
        &pool,
        w.ws,
        batch,
        "battery_v",
        3.1,
        "2026-01-10 09:00:00+00",
    )
    .await;
    tour_measure(&pool, w.ws, batch, "sg", 1.020, "2026-01-10 07:30:00+00").await;
    tour_measure(&pool, w.ws, batch, "temp_c", 19.5, "2026-01-09 07:30:00+00").await;
    // A measurement after the end of the tour date is not in the tour of that date.
    tour_measure(&pool, w.ws, batch, "ph", 4.4, "2026-01-11 07:30:00+00").await;

    let r = get(&w, "/tank-tour?date=2026-01-10").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["date"], "2026-01-10");
    let items = r.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 2, "{}", r.body);
    let first = &items[0];
    assert_eq!(first["vessel_id"], json!(full));
    assert_eq!(first["vessel_name"], "FV-1");
    assert_eq!(first["batch_id"], json!(batch));
    assert_eq!(first["status"], "fermenting");
    // 2026-01-06 10:00 to the end of 2026-01-10 (UTC workspace) is 4.58 days.
    assert_eq!(first["days_in_vessel"], 4);
    assert_eq!(
        first["last_measurement"],
        json!({"kind": "sg", "value": 1.02, "unit": "SG", "at": "2026-01-10T07:30:00Z"})
    );
    assert_eq!(first["next_task"]["planned_end_at"], "2099-01-01T00:30:00Z");
    assert!(first["next_task"]["step_id"].is_string(), "{}", r.body);
    assert_eq!(tour_codes(first), []);
    let second = &items[1];
    assert_eq!(
        second,
        &json!({"vessel_id": empty, "vessel_name": "FV-2", "batch_id": null,
            "batch_name": null, "status": "empty", "days_in_vessel": null,
            "last_measurement": null, "next_task": null, "alerts": []})
    );

    let next_day = get(&w, "/tank-tour?date=2026-01-11").await;
    assert_eq!(
        next_day.body["items"][0]["last_measurement"]["kind"], "ph",
        "{}",
        next_day.body
    );
    assert_eq!(next_day.body["items"][0]["last_measurement"]["unit"], "pH");
    // Before the batch came into the vessel, the vessel is empty.
    let before = get(&w, "/tank-tour?date=2026-01-05").await;
    assert_eq!(
        before.body["items"][0]["status"], "empty",
        "{}",
        before.body
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn tank_tour_gives_the_three_alerts(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let quiet = tour_batch(&w, &version, "fermenting").await;
    let noisy = tour_batch(&w, &version, "conditioning").await;
    let fresh = tour_vessel(&pool, w.ws, "FV-1", None).await;
    let loud = tour_vessel(&pool, w.ws, "FV-2", None).await;
    tour_fill(&pool, w.ws, quiet, fresh, "2026-01-08 10:00:00+00").await;
    tour_fill(&pool, w.ws, noisy, loud, "2026-01-08 10:00:00+00").await;
    tour_measure(&pool, w.ws, quiet, "temp_c", 18.0, "2026-01-10 20:00:00+00").await;
    // Older than 24 hours at the end of the day, and too warm.
    tour_measure(&pool, w.ws, noisy, "temp_c", 25.0, "2026-01-09 08:00:00+00").await;
    sqlx::query(
        "UPDATE batch_steps SET planned_end_at = '2026-01-10 12:00:00+00', \
                planned_start_at = '2026-01-10 11:00:00+00' \
         WHERE batch_id = $1 AND position = (SELECT min(position) FROM batch_steps \
                                             WHERE batch_id = $1)",
    )
    .bind(noisy)
    .execute(&pool)
    .await
    .unwrap();
    // A workspace rule (priority 1) and a rule of another vessel (priority 3).
    for (priority, scope_kind, scope_id) in
        [(1_i16, None, None), (3_i16, Some("vessel"), Some(fresh))]
    {
        sqlx::query(
            "INSERT INTO alert_rules (id, workspace_id, name, condition, priority, scope_kind, \
                    scope_id) \
             VALUES ($1, $2, 'Too warm', \
                     '{\"schema_version\": 1, \"measurement\": \"temp_c\", \"op\": \"gt\", \
                       \"value\": 22.0}', $3, $4, $5)",
        )
        .bind(Uuid::now_v7())
        .bind(w.ws)
        .bind(priority)
        .bind(scope_kind)
        .bind(scope_id)
        .execute(&pool)
        .await
        .unwrap();
    }

    let r = get(&w, "/tank-tour?date=2026-01-10").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let items = r.body["items"].as_array().unwrap();
    assert_eq!(tour_codes(&items[0]), [], "{}", r.body);
    assert_eq!(
        tour_codes(&items[1]),
        [
            ("stale_measurement".to_owned(), "warning".to_owned()),
            ("temperature_out_of_range".to_owned(), "critical".to_owned()),
            ("overdue_task".to_owned(), "warning".to_owned()),
        ],
        "{}",
        r.body
    );
    // The next task is the overdue step: the first open step by position.
    assert_eq!(
        items[1]["next_task"]["planned_end_at"],
        "2026-01-10T12:00:00Z"
    );

    // A batch without a measurement is stale.
    let none = tour_batch(&w, &version, "fermenting").await;
    let third = tour_vessel(&pool, w.ws, "FV-3", None).await;
    tour_fill(&pool, w.ws, none, third, "2026-01-09 10:00:00+00").await;
    let r = get(&w, "/tank-tour?date=2026-01-10").await;
    let item = &r.body["items"][2];
    assert_eq!(item["last_measurement"], Value::Null, "{}", r.body);
    assert_eq!(
        tour_codes(item),
        [("stale_measurement".to_owned(), "warning".to_owned())]
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn tank_tour_freshness_uses_any_kind_but_shows_a_displayable_kind(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let batch = tour_batch(&w, &version, "fermenting").await;
    let vessel = tour_vessel(&pool, w.ws, "FV-1", None).await;
    tour_fill(&pool, w.ws, batch, vessel, "2026-01-08 10:00:00+00").await;
    // The gravity is older than 24 hours, but the device sent a reading today.
    tour_measure(&pool, w.ws, batch, "sg", 1.030, "2026-01-08 12:00:00+00").await;
    tour_measure(
        &pool,
        w.ws,
        batch,
        "battery_v",
        3.0,
        "2026-01-10 20:00:00+00",
    )
    .await;

    let r = get(&w, "/tank-tour?date=2026-01-10").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let item = &r.body["items"][0];
    assert_eq!(item["last_measurement"]["kind"], "sg", "{}", r.body);
    assert_eq!(tour_codes(item), [], "{}", r.body);

    // Without a recent reading of any kind, the vessel is stale.
    let r = get(&w, "/tank-tour?date=2026-01-12").await;
    assert_eq!(
        tour_codes(&r.body["items"][0]),
        [("stale_measurement".to_owned(), "warning".to_owned())],
        "{}",
        r.body
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn tank_tour_filters_by_site_and_checks_access(pool: PgPool) {
    let w = world(&pool).await;
    let cellar = tour_area(&pool, w.ws, "Cellar").await;
    let hall = tour_area(&pool, w.ws, "Hall").await;
    let mut in_cellar = Vec::new();
    for code in ["FV-1", "FV-2", "FV-3"] {
        in_cellar.push(tour_vessel(&pool, w.ws, code, Some(cellar)).await);
    }
    let in_hall = tour_vessel(&pool, w.ws, "BBT-1", Some(hall)).await;

    let all = get(&w, "/tank-tour?date=2026-01-10").await;
    assert_eq!(all.status, StatusCode::OK, "{}", all.body);
    assert_eq!(all.body["items"].as_array().unwrap().len(), 4);
    assert_eq!(all.body["items"][0]["vessel_id"], json!(in_hall));
    let cellar_only = get(&w, &format!("/tank-tour?date=2026-01-10&site_id={cellar}")).await;
    let ids: Vec<Value> = cellar_only.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| i["vessel_id"].clone())
        .collect();
    let expected: Vec<Value> = in_cellar.iter().map(|id| json!(id)).collect();
    assert_eq!(ids, expected, "{}", cellar_only.body);
    let unknown = get(
        &w,
        &format!("/tank-tour?date=2026-01-10&site_id={}", Uuid::now_v7()),
    )
    .await;
    assert_eq!(unknown.status, StatusCode::OK, "{}", unknown.body);
    assert_eq!(unknown.body["items"], json!([]));
    assert_eq!(get(&w, "/tank-tour").await.status, StatusCode::BAD_REQUEST);

    // A second workspace sees none of these vessels.
    let foreign = world(&pool).await;
    let theirs = get(&foreign, "/tank-tour?date=2026-01-10").await;
    assert_eq!(theirs.status, StatusCode::OK, "{}", theirs.body);
    assert_eq!(theirs.body["items"], json!([]));

    w.auth.add(w.other, w.ws, &["batch.record"]);
    let denied = call_as(&w, w.other, "GET", "/tank-tour?date=2026-01-10", None, &[]).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);

    let mut missing = world(&pool).await;
    missing.ws = Uuid::now_v7();
    missing
        .auth
        .add(missing.admin, missing.ws, &["recipe.view"]);
    let r = get(&missing, "/tank-tour?date=2026-01-10").await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}

async fn start_batch(w: &World, version: &str, extra: Value) -> Value {
    let mut body = json!({"recipe_version_id": version});
    if let (Some(b), Some(e)) = (body.as_object_mut(), extra.as_object()) {
        b.extend(e.clone());
    }
    let r = post(w, "/batches", body).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body
}

async fn make_package(w: &World, batch: &str) -> Value {
    let r = post(w, &format!("/batches/{batch}/brew-day-package"), json!({})).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    r.body
}

fn measurement(id: Uuid, value: f64, package: Option<&str>) -> Value {
    json!({"items": [{"id": id, "kind": "sg", "value": value,
        "measured_at": Utc::now().to_rfc3339(), "package_id": package}]})
}

async fn put_actual(w: &World, id: &str, line: &str, amount: f64) -> support::Reply {
    let path = format!("/batches/{id}/actuals/fermentable/{line}");
    call_as(
        w,
        w.admin,
        "PUT",
        &path,
        Some(json!({"actual_amount_kg": amount})),
        &[],
    )
    .await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batchdeviation_list_reads_open_and_legacy_resolved_records(pool: PgPool) {
    let w = world(&pool).await;
    business(&w).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let version_body = get(&w, &format!("/recipe-versions/{version}")).await.body;
    let malt = version_body["fermentables"][0]["id"].as_str().unwrap();
    let batch = start_batch(&w, &version, json!({})).await;
    let id = batch["id"].as_str().unwrap();
    let path = format!("/batches/{id}/deviations");

    let actual = put_actual(&w, id, malt, 4.95).await;
    assert_eq!(actual.status, StatusCode::OK, "{}", actual.body);
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let list = call_as(
        &w,
        w.other,
        "GET",
        &format!("{path}?status=open"),
        None,
        &[],
    )
    .await;
    assert_eq!(list.status, StatusCode::OK, "{}", list.body);
    let items = list.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 1);
    let open = &items[0];
    assert_eq!(open["kind"], "ingredient_amount");
    assert_eq!(open["status"], "open");
    assert_eq!(open["line_ref"], format!("fermentable:{malt}"));
    assert_eq!(open["planned"], 4.5);
    assert_eq!(open["actual"], 4.95);
    assert!((open["percent"].as_f64().unwrap() - 10.0).abs() < 1e-9);
    assert_eq!(open["resolved_at"], Value::Null);

    sqlx::query(
        "UPDATE deviations SET status = 'closed', closed_at = now(), closed_by = $1, \
                closure_note = 'Verified by operator' WHERE id = $2",
    )
    .bind(w.admin)
    .bind(Uuid::parse_str(open["id"].as_str().unwrap()).unwrap())
    .execute(&pool)
    .await
    .unwrap();
    let actual = put_actual(&w, id, malt, 4.6).await;
    assert_eq!(actual.status, StatusCode::OK, "{}", actual.body);
    let list = get(&w, &format!("{path}?status=resolved")).await;
    assert_eq!(list.status, StatusCode::OK, "{}", list.body);
    let items = list.body["items"].as_array().unwrap();
    assert_eq!(items.len(), 1);
    let resolved = &items[0];
    assert_eq!(resolved["id"], open["id"]);
    assert_eq!(resolved["status"], "resolved");
    assert_eq!(resolved["note"], "Verified by operator");
    assert_eq!(resolved["resolved_by"], json!(w.admin));
    assert!(resolved["resolved_at"].is_string());
    assert_eq!(resolved["actual"], Value::Null);
    assert_eq!(resolved["percent"], Value::Null);

    let empty = get(&w, &format!("{path}?status=open")).await;
    assert_eq!(empty.status, StatusCode::OK, "{}", empty.body);
    assert_eq!(empty.body["items"], json!([]));
    assert_eq!(
        get(&w, &format!("{path}?status=acknowledged")).await.status,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        get(&w, &format!("{path}?status=invalid")).await.status,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        get(&w, &format!("/batches/{}/deviations", Uuid::now_v7()))
            .await
            .status,
        StatusCode::NOT_FOUND
    );
    w.auth.add(w.other, w.ws, &[]);
    let forbidden = call_as(&w, w.other, "GET", &path, None, &[]).await;
    assert_eq!(
        forbidden.status,
        StatusCode::FORBIDDEN,
        "{}",
        forbidden.body
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batchdeviation_endpoints_are_business_only(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let version_body = get(&w, &format!("/recipe-versions/{version}")).await.body;
    let malt = version_body["fermentables"][0]["id"].as_str().unwrap();
    let batch = start_batch(&w, &version, json!({})).await;
    let id = batch["id"].as_str().unwrap();
    assert_eq!(put_actual(&w, id, malt, 4.95).await.status, StatusCode::OK);
    let deviation: Uuid = sqlx::query_scalar("SELECT id FROM deviations WHERE workspace_id = $1")
        .bind(w.ws)
        .fetch_one(&pool)
        .await
        .unwrap();
    let list_path = format!("/batches/{id}/deviations");
    let path = format!("{list_path}/{deviation}");
    let resolution = json!({"status": "resolved", "note": "Verified"});

    let list = get(&w, &list_path).await;
    let patched = deviation_patch(&w, &path, resolution.clone()).await;
    for denied in [list, patched] {
        assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
        assert_eq!(denied.body["errors"][0]["code"], "business_only");
    }
    let stored: String = sqlx::query_scalar("SELECT status FROM deviations WHERE id = $1")
        .bind(deviation)
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(stored, "open");

    business(&w).await;
    let list = get(&w, &list_path).await;
    assert_eq!(list.status, StatusCode::OK, "{}", list.body);
    assert_eq!(list.body["items"][0]["status"], "open");
    let patched = deviation_patch(&w, &path, resolution).await;
    assert_eq!(patched.status, StatusCode::OK, "{}", patched.body);
    assert_eq!(patched.body["status"], "resolved");
}

#[test]
fn batchdeviation_status_schema_has_the_two_states() {
    let document: Value = serde_json::from_str(&api::openapi_json().unwrap()).unwrap();
    let schemas = &document["components"]["schemas"];
    let status = &schemas["BatchDeviation"]["properties"]["status"];
    let name = status["$ref"].as_str().unwrap().rsplit('/').next().unwrap();
    assert_eq!(schemas[name]["enum"], json!(["open", "resolved"]));
}

// --- quality and release (E21, #1607, #1608) ------------------------------------------------

async fn quality_spec(pool: &PgPool, ws: Uuid, recipe: &str, parameter: &str, min: f64, max: f64) {
    sqlx::query(
        "INSERT INTO quality_specs (id, workspace_id, recipe_id, parameter, min_value, max_value) \
         VALUES ($1, $2, $3::uuid, $4, $5, $6)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(recipe)
    .bind(parameter)
    .bind(min)
    .bind(max)
    .execute(pool)
    .await
    .unwrap();
}

async fn put_result(w: &World, batch: &str, parameter: &str, body: Value) -> support::Reply {
    call_as(
        w,
        w.admin,
        "PUT",
        &format!("/batches/{batch}/quality/results/{parameter}"),
        Some(body),
        &[],
    )
    .await
}

fn lab(value: f64, unit: &str) -> Value {
    json!({"value": value, "unit": unit, "measured_at": "2026-12-01T09:00:00Z"})
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batchquality_results_give_outcome_and_supersede(pool: PgPool) {
    let w = world(&pool).await;
    let (recipe, version) = published_recipe(&w, ipa()).await;
    let batch = start_batch(&w, &version, json!({})).await;
    let id = batch["id"].as_str().unwrap();
    quality_spec(&pool, w.ws, &recipe, "og", 1.048, 1.054).await;
    quality_spec(&pool, w.ws, &recipe, "srm", 6.0, 9.0).await;

    let empty = get(&w, &format!("/batches/{id}/quality")).await;
    assert_eq!(empty.status, StatusCode::OK, "{}", empty.body);
    assert_eq!(
        empty.body,
        json!({"batch_id": id, "limits": [
            {"parameter": "color", "min": 6.0, "max": 9.0, "unit": "SRM"},
            {"parameter": "og", "min": 1.048, "max": 1.054, "unit": "sg"}],
            "results": [], "release_state": "pending", "release": null})
    );

    let inside = put_result(&w, id, "og", lab(1.050, "sg")).await;
    assert_eq!(inside.status, StatusCode::OK, "{}", inside.body);
    assert_eq!(
        inside.body,
        json!({"parameter": "og", "value": 1.05, "unit": "sg", "method": "in_house",
            "measured_at": "2026-12-01T09:00:00Z", "note": null, "outcome": "pass",
            "deviation_id": null})
    );
    let mut outside = lab(10.5, "SRM");
    outside["method"] = json!("lab");
    outside["note"] = json!("Darker than planned");
    let outside = put_result(&w, id, "color", outside).await;
    assert_eq!(outside.status, StatusCode::OK, "{}", outside.body);
    assert_eq!(outside.body["outcome"], "fail");
    assert_eq!(outside.body["method"], "lab");
    assert_eq!(outside.body["note"], "Darker than planned");
    // No recipe limit: `unknown`, not `pass`.
    let no_limit = put_result(&w, id, "ph", lab(4.3, "pH")).await;
    assert_eq!(no_limit.status, StatusCode::OK, "{}", no_limit.body);
    assert_eq!(no_limit.body["outcome"], "unknown");

    // A second result for `og` supersedes the first; the first stays for audit.
    let second = put_result(&w, id, "og", lab(1.058, "sg")).await;
    assert_eq!(second.body["outcome"], "fail", "{}", second.body);
    let q = get(&w, &format!("/batches/{id}/quality")).await;
    let results = q.body["results"].as_array().unwrap();
    let params: Vec<&str> = results
        .iter()
        .map(|r| r["parameter"].as_str().unwrap())
        .collect();
    assert_eq!(params, ["color", "og", "ph"], "{}", q.body);
    assert_eq!(results[1]["value"], 1.058);
    let rows: Vec<(f64, Option<Uuid>)> = sqlx::query_as(
        "SELECT value, corrects_id FROM lab_results WHERE batch_id = $1::uuid \
         AND parameter = 'og' ORDER BY created_at, id",
    )
    .bind(id)
    .fetch_all(&pool)
    .await
    .unwrap();
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0].1, None);
    assert!(rows[1].1.is_some());
    let color: String = sqlx::query_scalar(
        "SELECT parameter FROM lab_results WHERE batch_id = $1::uuid AND value = 10.5",
    )
    .bind(id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(color, "srm");

    for (parameter, body, field) in [
        ("co2", lab(2.4, "vol"), "/parameter"),
        ("og", lab(12.0, "plato"), "/unit"),
        (
            "og",
            json!({"value": 1.05, "unit": "sg", "method": "hydrometer",
            "measured_at": "2026-12-01T09:00:00Z"}),
            "/method",
        ),
    ] {
        let r = put_result(&w, id, parameter, body).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], field, "{}", r.body);
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batchquality_permissions_missing_batch_and_second_workspace(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let batch = start_batch(&w, &version, json!({})).await;
    let id = batch["id"].as_str().unwrap();
    assert_eq!(
        put_result(&w, id, "og", lab(1.05, "sg")).await.status,
        StatusCode::OK
    );

    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let path = format!("/batches/{id}/quality/results/og");
    let denied = call_as(&w, w.other, "PUT", &path, Some(lab(1.05, "sg")), &[]).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
    let key = Uuid::now_v7().to_string();
    let denied = call_as(
        &w,
        w.other,
        "POST",
        &format!("/batches/{id}/quality/release"),
        Some(json!({"decision": "released"})),
        &[("idempotency-key", &key)],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
    let viewer = call_as(
        &w,
        w.other,
        "GET",
        &format!("/batches/{id}/quality"),
        None,
        &[],
    )
    .await;
    assert_eq!(viewer.status, StatusCode::OK, "{}", viewer.body);
    w.auth.add(w.other, w.ws, &["batch.record"]);
    let denied = call_as(
        &w,
        w.other,
        "GET",
        &format!("/batches/{id}/quality"),
        None,
        &[],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);

    let missing = Uuid::now_v7();
    assert_eq!(
        get(&w, &format!("/batches/{missing}/quality")).await.status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        put_result(&w, &missing.to_string(), "og", lab(1.05, "sg"))
            .await
            .status,
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        post(
            &w,
            &format!("/batches/{missing}/quality/release"),
            json!({"decision": "released"})
        )
        .await
        .status,
        StatusCode::NOT_FOUND
    );

    let foreign = world(&pool).await;
    let theirs = get(&foreign, &format!("/batches/{id}/quality")).await;
    assert_eq!(theirs.status, StatusCode::NOT_FOUND, "{}", theirs.body);
    let theirs = put_result(&foreign, id, "og", lab(1.05, "sg")).await;
    assert_eq!(theirs.status, StatusCode::NOT_FOUND, "{}", theirs.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batchquality_release_rules_and_idempotency(pool: PgPool) {
    let w = world(&pool).await;
    let (recipe, version) = published_recipe(&w, ipa()).await;
    let batch = start_batch(&w, &version, json!({})).await;
    let id = batch["id"].as_str().unwrap();
    let path = format!("/batches/{id}/quality/release");
    quality_spec(&pool, w.ws, &recipe, "og", 1.048, 1.054).await;

    let held = post(&w, &path, json!({"decision": "held"})).await;
    assert_eq!(
        held.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        held.body
    );
    assert_eq!(held.body["errors"][0]["field"], "/reason");
    let blank = post(&w, &path, json!({"decision": "rejected", "reason": "  "})).await;
    assert_eq!(blank.status, StatusCode::UNPROCESSABLE_ENTITY);
    let unknown = post(&w, &path, json!({"decision": "approved"})).await;
    assert_eq!(unknown.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(unknown.body["errors"][0]["field"], "/decision");

    // A `fail` result blocks the release (K29); `held` stays possible.
    put_result(&w, id, "og", lab(1.060, "sg")).await;
    let blocked = post(&w, &path, json!({"decision": "released"})).await;
    assert_eq!(blocked.status, StatusCode::CONFLICT, "{}", blocked.body);
    assert_eq!(blocked.body["errors"][0]["code"], "quality_result_failed");
    assert_eq!(
        post(
            &w,
            &path,
            json!({"decision": "held", "reason": "OG too high"})
        )
        .await
        .status,
        StatusCode::CREATED
    );
    let q = get(&w, &format!("/batches/{id}/quality")).await;
    assert_eq!(q.body["release_state"], "held", "{}", q.body);
    assert_eq!(q.body["release"]["reason"], "OG too high");

    // A new passing result supersedes the failed one; the release goes through.
    put_result(&w, id, "og", lab(1.050, "sg")).await;
    let key = Uuid::now_v7().to_string();
    let headers = [("idempotency-key", key.as_str())];
    let body = json!({"decision": "released"});
    let released = call_as(&w, w.admin, "POST", &path, Some(body.clone()), &headers).await;
    assert_eq!(released.status, StatusCode::CREATED, "{}", released.body);
    assert_eq!(released.body["decision"], "released");
    assert_eq!(released.body["reason"], Value::Null);
    assert_eq!(released.body["decided_by"], json!(w.admin));
    let again = call_as(&w, w.admin, "POST", &path, Some(body), &headers).await;
    assert_eq!(again.status, StatusCode::CREATED, "{}", again.body);
    assert_eq!(again.body, released.body);
    let count: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM releases WHERE batch_id = $1::uuid AND decision = 'released'",
    )
    .bind(id)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(count, 1);
    let q = get(&w, &format!("/batches/{id}/quality")).await;
    assert_eq!(q.body["release_state"], "released", "{}", q.body);

    // A later `rejected` replaces `released`.
    let rejected = post(
        &w,
        &path,
        json!({"decision": "rejected", "reason": "Infection"}),
    )
    .await;
    assert_eq!(rejected.status, StatusCode::CREATED, "{}", rejected.body);
    let q = get(&w, &format!("/batches/{id}/quality")).await;
    assert_eq!(q.body["release_state"], "rejected", "{}", q.body);
    assert_eq!(q.body["release"]["decision"], "rejected");
    assert_eq!(q.body["release"]["reason"], "Infection");
}

async fn post_m(
    w: &World,
    id: &str,
    kind: &str,
    value: f64,
    at: chrono::DateTime<Utc>,
) -> support::Reply {
    let path = format!("/batches/{id}/measurements");
    let body = json!({"items": [
        {"id": Uuid::now_v7(), "kind": kind, "value": value, "measured_at": at.to_rfc3339()}]});
    post(w, &path, body).await
}

async fn count_measurements(pool: &PgPool, id: Uuid) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM measurements WHERE id = $1")
        .bind(id)
        .fetch_one(pool)
        .await
        .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn package_verification_uses_previous_key_and_new_packages_use_current_key(pool: PgPool) {
    const OLD_KEY: &[u8] = b"old-brew-package-signing-key";
    const NEW_KEY: &[u8] = b"new-brew-package-signing-key";
    let _key_guard = PACKAGE_KEY_TEST_LOCK.lock().await;

    api::brew_day::set_signing_key(OLD_KEY, "k1");
    api::brew_day::set_previous_keys(&[]);
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let batch = start_batch(&w, &version, json!({})).await;
    let batch_id = batch["id"].as_str().unwrap();
    let old_package = make_package(&w, batch_id).await;
    let old_package_id = old_package["id"].as_str().unwrap();
    assert_eq!(old_package["key_id"], "k1");

    api::brew_day::set_signing_key(NEW_KEY, "k2");
    api::brew_day::set_previous_keys(&[("k1", OLD_KEY)]);

    let accepted = post(
        &w,
        &format!("/batches/{batch_id}/measurements"),
        measurement(Uuid::now_v7(), 1.05, Some(old_package_id)),
    )
    .await;
    assert_eq!(accepted.status, StatusCode::OK, "{}", accepted.body);

    api::brew_day::set_previous_keys(&[]);
    let missing_previous = post(
        &w,
        &format!("/batches/{batch_id}/measurements"),
        measurement(Uuid::now_v7(), 1.05, Some(old_package_id)),
    )
    .await;
    assert_eq!(
        missing_previous.body["errors"][0]["code"],
        "package_signature_invalid"
    );

    api::brew_day::set_previous_keys(&[("k1", OLD_KEY)]);
    sqlx::query("UPDATE brew_day_packages SET key_id = 'k2' WHERE id = $1")
        .bind(Uuid::parse_str(old_package_id).unwrap())
        .execute(&pool)
        .await
        .unwrap();
    let changed_id = post(
        &w,
        &format!("/batches/{batch_id}/measurements"),
        measurement(Uuid::now_v7(), 1.05, Some(old_package_id)),
    )
    .await;
    assert_eq!(
        changed_id.body["errors"][0]["code"],
        "package_signature_invalid"
    );

    let new_package = make_package(&w, batch_id).await;
    assert_eq!(new_package["key_id"], "k2");
    let new_package_id = new_package["id"].as_str().unwrap();
    let accepted_new = post(
        &w,
        &format!("/batches/{batch_id}/measurements"),
        measurement(Uuid::now_v7(), 1.05, Some(new_package_id)),
    )
    .await;
    assert_eq!(accepted_new.status, StatusCode::OK, "{}", accepted_new.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batch_starts_only_from_an_approved_version(pool: PgPool) {
    let w = world(&pool).await;
    let draft = post(&w, "/recipes", ipa()).await;
    let draft_version = draft.body["draft_version_id"].as_str().unwrap();
    let denied = post(&w, "/batches", json!({"recipe_version_id": draft_version})).await;
    assert_eq!(denied.status, StatusCode::CONFLICT, "{}", denied.body);
    let missing = post(&w, "/batches", json!({"recipe_version_id": Uuid::now_v7()})).await;
    assert_eq!(missing.status, StatusCode::UNPROCESSABLE_ENTITY);

    let (recipe, version) = published_recipe(&w, ipa()).await;
    let b = start_batch(&w, &version, json!({"planned_date": "2027-01-10"})).await;
    assert_eq!(b["code"], "B-0001");
    assert_eq!(b["stage"], "planned");
    assert_eq!(b["name"], "House IPA");
    assert_eq!(b["recipe_id"], json!(recipe));
    assert_eq!(b["target_volume_l"], 20.0);
    let second = start_batch(&w, &version, json!({})).await;
    assert_eq!(second["code"], "B-0002");

    let id = b["id"].as_str().unwrap();
    let steps = get(&w, &format!("/batches/{id}/steps")).await;
    let kinds: Vec<&str> = steps.body["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| s["kind"].as_str().unwrap())
        .collect();
    assert_eq!(
        kinds,
        ["prepare", "boil", "cool", "pitch", "ferment", "package"]
    );
    assert!(steps.body["items"][0]["planned_start_at"].is_string());
    let list = get(&w, &format!("/batches?recipe_id={recipe}")).await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 2);
    assert_eq!(list.body["items"][0]["code"], "B-0002");

    // The backward plan: ready on 2027-02-07 with 14 + 14 days.
    let plan = post(
        &w,
        "/calendar/backward-plan",
        json!({"recipe_version_id": version, "ready_date": "2027-02-07"}),
    )
    .await;
    assert_eq!(plan.status, StatusCode::OK, "{}", plan.body);
    assert_eq!(plan.body["brew_date"], "2027-01-10");
    let by_ready = start_batch(&w, &version, json!({"ready_date": "2027-02-07"})).await;
    assert_eq!(by_ready["planned_date"], "2027-01-10");
    let cal = get(&w, "/calendar?from=2027-01-01&to=2027-01-31").await;
    assert_eq!(cal.status, StatusCode::OK, "{}", cal.body);
    assert_eq!(cal.body["items"].as_array().unwrap().len(), 2);
    assert_eq!(cal.body["items"][0]["steps"].as_array().unwrap().len(), 6);
}

async fn review_step(w: &World, version: &str, op: &str, body: Value) {
    let etag = get(w, &format!("/recipe-versions/{version}"))
        .await
        .header("etag")
        .to_owned();
    let path = format!("/recipe-versions/{version}/{op}");
    let reply = post_with(w, &path, body, &[("if-match", &etag)]).await;
    assert_eq!(reply.status, StatusCode::OK, "{op}: {}", reply.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batch_starts_from_a_released_version_of_its_workspace_only(pool: PgPool) {
    let w = world(&pool).await;
    business(&w).await;
    let (_, released) = published_recipe(&w, ipa()).await;
    review_step(&w, &released, "release", json!({})).await;
    let batch = start_batch(&w, &released, json!({})).await;
    assert_eq!(batch["stage"], "planned");

    let draft = post(&w, "/recipes", ipa()).await;
    let rejected = draft.body["draft_version_id"].as_str().unwrap();
    let denied = post(&w, "/batches", json!({"recipe_version_id": rejected})).await;
    assert_eq!(denied.status, StatusCode::CONFLICT, "{}", denied.body);
    assert_eq!(denied.body["errors"][0]["code"], "version_not_approved");
    review_step(&w, rejected, "submit-review", json!({})).await;
    review_step(&w, rejected, "reject", json!({"reason": "Too bitter"})).await;
    let denied = post(&w, "/batches", json!({"recipe_version_id": rejected})).await;
    assert_eq!(denied.status, StatusCode::CONFLICT, "{}", denied.body);
    assert_eq!(denied.body["errors"][0]["code"], "version_not_approved");

    let other = world(&pool).await;
    business(&other).await;
    let foreign = post(&other, "/batches", json!({"recipe_version_id": released})).await;
    assert_eq!(
        foreign.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        foreign.body
    );
    assert_eq!(foreign.body["errors"][0]["code"], "not_found");
    let batches: i64 = sqlx::query_scalar("SELECT count(*) FROM batches")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(batches, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn same_measurement_twice_gives_one_record(pool: PgPool) {
    let _key_guard = PACKAGE_KEY_TEST_LOCK.lock().await;
    key();
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let b = start_batch(&w, &version, json!({})).await;
    let id = b["id"].as_str().unwrap();
    let package = make_package(&w, id).await;
    let pid = package["id"].as_str().unwrap();

    let mid = Uuid::now_v7();
    let body = measurement(mid, 1.052, Some(pid));
    let first = post(&w, &format!("/batches/{id}/measurements"), body.clone()).await;
    assert_eq!(first.status, StatusCode::OK, "{}", first.body);
    assert_eq!(first.body["created"], 1);
    assert_eq!(first.body["items"][0]["status"], "created");
    let again = post(&w, &format!("/batches/{id}/measurements"), body).await;
    assert_eq!(again.status, StatusCode::OK, "{}", again.body);
    assert_eq!(again.body["created"], 0);
    assert_eq!(again.body["duplicates"], 1);
    assert_eq!(again.body["items"][0]["status"], "duplicate");
    assert_eq!(count_measurements(&pool, mid).await, 1);
    // The same ID with another time does not make a second record either.
    let moved = json!({"items": [{"id": mid, "kind": "sg", "value": 1.052,
        "measured_at": (Utc::now() - chrono::Duration::days(40)).to_rfc3339()}]});
    let third = post(&w, &format!("/batches/{id}/measurements"), moved).await;
    assert_eq!(third.status, StatusCode::OK, "{}", third.body);
    assert_eq!(count_measurements(&pool, mid).await, 1);

    let list = get(&w, &format!("/batches/{id}/measurements?kind=sg")).await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 1);
    assert_eq!(list.body["items"][0]["package_id"], json!(pid));
    // One outbox event for the one stored measurement.
    let events: i64 =
        sqlx::query_scalar("SELECT count(*) FROM outbox WHERE topic = 'batch.measurement_added'")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(events, 1);

    // A clock that was reset and a time far ahead are refused (db::validate_measured_at).
    let old = json!({"items": [{"id": Uuid::now_v7(), "kind": "sg", "value": 1.0,
        "measured_at": "1970-01-01T00:00:00Z"}]});
    let r = post(&w, &format!("/batches/{id}/measurements"), old).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(r.body["errors"][0]["field"], "/items/0/measured_at");
    assert_eq!(r.body["errors"][0]["code"], "too_old");
    let future = json!({"items": [{"id": Uuid::now_v7(), "kind": "sg", "value": 1.0,
        "measured_at": (Utc::now() + chrono::Duration::days(3)).to_rfc3339()}]});
    let r = post(&w, &format!("/batches/{id}/measurements"), future).await;
    assert_eq!(r.body["errors"][0]["code"], "in_future");
    let bad_kind = json!({"items": [{"id": Uuid::now_v7(), "kind": "battery_v", "value": 3.0,
        "measured_at": Utc::now().to_rfc3339()}]});
    assert_eq!(
        post(&w, &format!("/batches/{id}/measurements"), bad_kind)
            .await
            .status,
        StatusCode::UNPROCESSABLE_ENTITY
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn package_of_another_batch_expired_or_changed_is_rejected(pool: PgPool) {
    let _key_guard = PACKAGE_KEY_TEST_LOCK.lock().await;
    key();
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let a = start_batch(&w, &version, json!({})).await;
    let b = start_batch(&w, &version, json!({})).await;
    let (a_id, b_id) = (a["id"].as_str().unwrap(), b["id"].as_str().unwrap());
    let pkg_a = make_package(&w, a_id).await;
    let pkg_b = make_package(&w, b_id).await;
    let (pa, pb) = (pkg_a["id"].as_str().unwrap(), pkg_b["id"].as_str().unwrap());
    assert_eq!(pkg_a["key_id"], "k-test");
    assert!(pkg_a["signature"].as_str().unwrap().len() > 20);
    assert_eq!(pkg_a["content"]["batch"]["code"], "B-0001");
    assert!(pkg_a["content"]["targets"]["og_sg"].as_f64().unwrap() > 1.04);
    let boil = pkg_a["content"]["steps"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["kind"] == "boil")
        .unwrap();
    assert_eq!(boil["timers"].as_array().unwrap().len(), 2);
    assert_eq!(boil["timers"][1]["at_min"], 55.0);
    let latest = get(&w, &format!("/batches/{a_id}/brew-day-package")).await;
    assert_eq!(latest.body["id"], json!(pa));

    // Package of a different batch.
    let mismatch = post(
        &w,
        &format!("/batches/{a_id}/measurements"),
        measurement(Uuid::now_v7(), 1.05, Some(pb)),
    )
    .await;
    assert_eq!(
        mismatch.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        mismatch.body
    );
    assert_eq!(mismatch.body["errors"][0]["code"], "package_batch_mismatch");
    assert_eq!(mismatch.body["errors"][0]["field"], "/items/0/package_id");
    // An unknown package.
    let unknown = post(
        &w,
        &format!("/batches/{a_id}/measurements"),
        measurement(Uuid::now_v7(), 1.05, Some(&Uuid::now_v7().to_string())),
    )
    .await;
    assert_eq!(unknown.body["errors"][0]["code"], "package_not_found");
    let rejected: i64 = sqlx::query_scalar("SELECT count(*) FROM measurements")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(rejected, 0);

    // A changed package is not accepted: the signature does not match.
    sqlx::query("UPDATE brew_day_packages SET content = jsonb_set(content, '{targets,og_sg}', '1.2') WHERE id = $1")
        .bind(Uuid::parse_str(pb).unwrap())
        .execute(&pool)
        .await
        .unwrap();
    let tampered = post(
        &w,
        &format!("/batches/{b_id}/measurements"),
        measurement(Uuid::now_v7(), 1.05, Some(pb)),
    )
    .await;
    assert_eq!(
        tampered.body["errors"][0]["code"],
        "package_signature_invalid"
    );

    // Expired package.
    sqlx::query(
        "UPDATE brew_day_packages SET expires_at = now() - interval '1 minute' WHERE id = $1",
    )
    .bind(Uuid::parse_str(pa).unwrap())
    .execute(&pool)
    .await
    .unwrap();
    let expired = post(
        &w,
        &format!("/batches/{a_id}/measurements"),
        measurement(Uuid::now_v7(), 1.05, Some(pa)),
    )
    .await;
    assert_eq!(
        expired.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        expired.body
    );
    assert_eq!(expired.body["errors"][0]["code"], "package_expired");

    // A new package works; a revoked one does not.
    let fresh = make_package(&w, a_id).await;
    assert_eq!(fresh["content_version"], 2);
    let fid = fresh["id"].as_str().unwrap();
    let ok = post(
        &w,
        &format!("/batches/{a_id}/measurements"),
        measurement(Uuid::now_v7(), 1.05, Some(fid)),
    )
    .await;
    assert_eq!(ok.status, StatusCode::OK, "{}", ok.body);
    let revoke = post(&w, &format!("/brew-day-packages/{fid}/revoke"), json!({})).await;
    assert_eq!(revoke.status, StatusCode::OK, "{}", revoke.body);
    assert!(revoke.body["revoked_at"].is_string());
    let revoked = post(
        &w,
        &format!("/batches/{a_id}/measurements"),
        measurement(Uuid::now_v7(), 1.05, Some(fid)),
    )
    .await;
    assert_eq!(revoked.body["errors"][0]["code"], "package_revoked");
    // No package at all is fine.
    let none = post(
        &w,
        &format!("/batches/{a_id}/measurements"),
        measurement(Uuid::now_v7(), 1.05, None),
    )
    .await;
    assert_eq!(none.status, StatusCode::OK);
    let long = post(
        &w,
        &format!("/batches/{a_id}/brew-day-package"),
        json!({"valid_hours": 1000}),
    )
    .await;
    assert_eq!(long.status, StatusCode::UNPROCESSABLE_ENTITY);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn stages_steps_actuals_and_summary(pool: PgPool) {
    let _key_guard = PACKAGE_KEY_TEST_LOCK.lock().await;
    key();
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let v = get(&w, &format!("/recipe-versions/{version}")).await.body;
    let malt = v["fermentables"][0]["id"].as_str().unwrap().to_owned();
    let b = start_batch(&w, &version, json!({"planned_date": "2027-03-01"})).await;
    let id = b["id"].as_str().unwrap();

    // Actual amounts: a deviation above 5 percent opens a deviation record.
    let a = put_actual(&w, id, &malt, 4.95).await;
    assert_eq!(a.status, StatusCode::OK, "{}", a.body);
    assert_eq!(a.body["planned_amount_kg"], 4.5);
    assert!((a.body["deviation_kg"].as_f64().unwrap() - 0.45).abs() < 1e-9);
    assert!((a.body["deviation_pct"].as_f64().unwrap() - 10.0).abs() < 1e-9);
    let open: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM deviations WHERE kind = 'ingredient_amount' AND status = 'open'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(open, 1);
    let a = put_actual(&w, id, &malt, 4.6).await;
    assert!((a.body["deviation_pct"].as_f64().unwrap() - 2.2222).abs() < 1e-3);
    let open: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM deviations WHERE kind = 'ingredient_amount' AND status = 'open'",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(open, 0);
    let list = get(&w, &format!("/batches/{id}/actuals")).await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 1);
    let stranger = call_as(
        &w,
        w.admin,
        "PUT",
        &format!("/batches/{id}/actuals/hop/{malt}"),
        Some(json!({"actual_amount_kg": 0.1})),
        &[],
    )
    .await;
    assert_eq!(
        stranger.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        stranger.body
    );

    // Steps.
    let steps = get(&w, &format!("/batches/{id}/steps")).await;
    let step = steps.body["items"][0]["id"].as_str().unwrap();
    let s = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/batches/{id}/steps/{step}"),
        Some(json!({"status": "running"})),
        &[],
    )
    .await;
    assert_eq!(s.status, StatusCode::OK, "{}", s.body);
    assert_eq!(s.body["status"], "running");
    assert!(s.body["actual_start_at"].is_string());
    let s = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("/batches/{id}/steps/{step}"),
        Some(json!({"status": "done", "input_source": "timer"})),
        &[],
    )
    .await;
    assert_eq!(s.body["status"], "done");
    assert!(s.body["actual_end_at"].is_string());

    // Stage transitions need If-Match and follow the order.
    let etag = get(&w, &format!("/batches/{id}"))
        .await
        .header("etag")
        .to_owned();
    let no_header = post(
        &w,
        &format!("/batches/{id}/transitions"),
        json!({"to_stage": "brewing"}),
    )
    .await;
    assert_eq!(no_header.status, StatusCode::PRECONDITION_REQUIRED);
    let skip = post_with(
        &w,
        &format!("/batches/{id}/transitions"),
        json!({"to_stage": "fermenting"}),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(skip.status, StatusCode::CONFLICT, "{}", skip.body);
    assert_eq!(skip.body["errors"][0]["code"], "invalid_transition");
    let t = post_with(
        &w,
        &format!("/batches/{id}/transitions"),
        json!({"to_stage": "brewing"}),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(t.status, StatusCode::OK, "{}", t.body);
    assert_eq!(t.body["stage"], "brewing");
    assert!(t.body["started_at"].is_string());
    let stale = post_with(
        &w,
        &format!("/batches/{id}/transitions"),
        json!({"to_stage": "fermenting"}),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(stale.status, StatusCode::PRECONDITION_FAILED);
    let mut etag = t.header("etag").to_owned();
    for stage in ["fermenting", "conditioning", "packaging"] {
        let t = post_with(
            &w,
            &format!("/batches/{id}/transitions"),
            json!({"to_stage": stage}),
            &[("if-match", &etag)],
        )
        .await;
        assert_eq!(t.status, StatusCode::OK, "{}", t.body);
        etag = t.header("etag").to_owned();
    }

    // Measurements and the summary: plan against actual.
    let now = Utc::now();
    assert_eq!(
        post_m(&w, id, "sg", 1.060, now - chrono::Duration::days(10))
            .await
            .status,
        StatusCode::OK
    );
    assert_eq!(
        post_m(&w, id, "sg", 1.011, now - chrono::Duration::days(1))
            .await
            .status,
        StatusCode::OK
    );
    assert_eq!(
        post_m(&w, id, "volume_l", 19.5, now).await.status,
        StatusCode::OK
    );
    let sum = get(&w, &format!("/batches/{id}/summary")).await;
    assert_eq!(sum.status, StatusCode::OK, "{}", sum.body);
    let plan_og = sum.body["plan"]["og_sg"].as_f64().unwrap();
    assert!(plan_og > 1.04);
    assert_eq!(sum.body["actual"]["og_sg"], 1.06);
    assert_eq!(sum.body["actual"]["fg_sg"], 1.011);
    assert!((sum.body["difference"]["og_sg"].as_f64().unwrap() - (1.06 - plan_og)).abs() < 1e-9);
    assert_eq!(sum.body["actual"]["volume_l"], 19.5);
    assert_eq!(sum.body["difference"]["volume_l"], -0.5);
    assert_eq!(sum.body["ingredients"].as_array().unwrap().len(), 1);
    assert_eq!(sum.body["steps"]["done"], 1);
    assert_eq!(sum.body["stage_events"].as_array().unwrap().len(), 5);

    // Close the batch; a closed batch refuses changes.
    let t = post_with(
        &w,
        &format!("/batches/{id}/transitions"),
        json!({"to_stage": "completed"}),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(t.status, StatusCode::OK, "{}", t.body);
    assert!(t.body["completed_at"].is_string());
    let etag = t.header("etag").to_owned();
    let closed = patch(
        &w,
        &format!("/batches/{id}"),
        json!({"notes": "late"}),
        &etag,
    )
    .await;
    assert_eq!(closed.status, StatusCode::CONFLICT);
    let again = post_with(
        &w,
        &format!("/batches/{id}/transitions"),
        json!({"to_stage": "cancelled"}),
        &[("if-match", &etag)],
    )
    .await;
    assert_eq!(again.status, StatusCode::CONFLICT);
    assert_eq!(
        put_actual(&w, id, &malt, 5.0).await.status,
        StatusCode::CONFLICT
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batch_update_and_permissions(pool: PgPool) {
    let _key_guard = PACKAGE_KEY_TEST_LOCK.lock().await;
    key();
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let b = start_batch(&w, &version, json!({})).await;
    let id = b["id"].as_str().unwrap();
    let etag = get(&w, &format!("/batches/{id}"))
        .await
        .header("etag")
        .to_owned();
    let up = patch(
        &w,
        &format!("/batches/{id}"),
        json!({"name": "Renamed", "planned_date": "2027-05-01"}),
        &etag,
    )
    .await;
    assert_eq!(up.status, StatusCode::OK, "{}", up.body);
    assert_eq!(up.body["name"], "Renamed");
    let stale = patch(
        &w,
        &format!("/batches/{id}"),
        json!({"name": "Other"}),
        &etag,
    )
    .await;
    assert_eq!(stale.status, StatusCode::PRECONDITION_FAILED);
    assert_eq!(stale.body["current"]["name"], "Renamed");

    // A user with only recipe.view reads but does not record or plan.
    let viewer = Uuid::now_v7();
    sqlx::query("INSERT INTO users (id, display_name) VALUES ($1, 'V')")
        .bind(viewer)
        .execute(&pool)
        .await
        .unwrap();
    w.auth.add(viewer, w.ws, &["recipe.view"]);
    assert_eq!(
        call_as(&w, viewer, "GET", &format!("/batches/{id}"), None, &[])
            .await
            .status,
        StatusCode::OK
    );
    let m = call_as(
        &w,
        viewer,
        "POST",
        &format!("/batches/{id}/measurements"),
        Some(measurement(Uuid::now_v7(), 1.0, None)),
        &[],
    )
    .await;
    assert_eq!(m.status, StatusCode::FORBIDDEN);
    let p = call_as(
        &w,
        viewer,
        "POST",
        &format!("/batches/{id}/brew-day-package"),
        Some(json!({})),
        &[("idempotency-key", "k9")],
    )
    .await;
    assert_eq!(p.status, StatusCode::FORBIDDEN);

    let del = call_as(
        &w,
        w.admin,
        "DELETE",
        &format!("/batches/{id}"),
        None,
        &[("if-match", up.header("etag"))],
    )
    .await;
    assert_eq!(del.status, StatusCode::NO_CONTENT);
    assert_eq!(
        get(&w, &format!("/batches/{id}")).await.status,
        StatusCode::NOT_FOUND
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batch_tasting_note_permissions_limit_and_clear(pool: PgPool) {
    let _key_guard = PACKAGE_KEY_TEST_LOCK.lock().await;
    key();
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let b = start_batch(&w, &version, json!({})).await;
    let id = b["id"].as_str().unwrap();
    assert!(b["tasting_note"].is_null());
    let path = format!("/batches/{id}");
    let etag = |r: &support::Reply| r.header("etag").to_owned();

    // Write and read back.
    let tag = get(&w, &path).await.header("etag").to_owned();
    let up = patch(
        &w,
        &path,
        json!({"tasting_note": "Citrus, light body"}),
        &tag,
    )
    .await;
    assert_eq!(up.status, StatusCode::OK, "{}", up.body);
    assert_eq!(up.body["tasting_note"], "Citrus, light body");
    assert_eq!(
        get(&w, &path).await.body["tasting_note"],
        "Citrus, light body"
    );

    // 4001 characters: 422 with an issue at /tasting_note. 4000 characters pass.
    let tag = etag(&up);
    let long = "\u{e9}".repeat(4001);
    let bad = patch(&w, &path, json!({"tasting_note": long}), &tag).await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", bad.body);
    assert!(
        bad.body.to_string().contains("/tasting_note"),
        "{}",
        bad.body
    );
    let ok = patch(&w, &path, json!({"tasting_note": "x".repeat(4000)}), &tag).await;
    assert_eq!(ok.status, StatusCode::OK, "{}", ok.body);

    // Only batch.record: the note passes, any other field is 403. Neither permission: 403.
    let recorder = Uuid::now_v7();
    let nobody = Uuid::now_v7();
    for (u, n) in [(recorder, "R"), (nobody, "N")] {
        sqlx::query("INSERT INTO users (id, display_name) VALUES ($1, $2)")
            .bind(u)
            .bind(n)
            .execute(&pool)
            .await
            .unwrap();
    }
    w.auth.add(recorder, w.ws, &["recipe.view", "batch.record"]);
    w.auth.add(nobody, w.ws, &["recipe.view"]);
    let tag = etag(&ok);
    let as_user = |u: Uuid, body: Value, tag: String| {
        let w = &w;
        let path = path.clone();
        async move { call_as(w, u, "PATCH", &path, Some(body), &[("if-match", &tag)]).await }
    };
    let r = as_user(recorder, json!({"tasting_note": "Dry finish"}), tag.clone()).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let tag = etag(&r);
    let r = as_user(recorder, json!({"name": "Nope"}), tag.clone()).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = as_user(
        recorder,
        json!({"name": "Nope", "tasting_note": "x"}),
        tag.clone(),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = as_user(nobody, json!({"tasting_note": "x"}), tag.clone()).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    // null clears the note.
    let cleared = patch(&w, &path, json!({"tasting_note": null}), &tag).await;
    assert_eq!(cleared.status, StatusCode::OK, "{}", cleared.body);
    assert!(cleared.body["tasting_note"].is_null());

    // Calibration acceptance stays batchstep_update with status done.
    let steps = get(&w, &format!("{path}/steps")).await;
    let step = steps.body["items"][0]["id"].as_str().unwrap();
    let s = call_as(
        &w,
        w.admin,
        "PATCH",
        &format!("{path}/steps/{step}"),
        Some(json!({"status": "done"})),
        &[],
    )
    .await;
    assert_eq!(s.status, StatusCode::OK, "{}", s.body);
    assert!(s.body["actual_end_at"].is_string());
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batch_tasting_note_on_a_closed_batch(pool: PgPool) {
    let _key_guard = PACKAGE_KEY_TEST_LOCK.lock().await;
    key();
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;

    let done = start_batch(&w, &version, json!({})).await;
    let done_id = done["id"].as_str().unwrap();
    set_stage(&pool, done_id.parse().unwrap(), "completed", 0).await;
    let path = format!("/batches/{done_id}");
    let tag = get(&w, &path).await.header("etag").to_owned();

    // Any other field stays closed, alone or with the note.
    for body in [
        json!({"name": "Nope"}),
        json!({"name": "Nope", "tasting_note": "x"}),
        json!({}),
    ] {
        let r = patch(&w, &path, body, &tag).await;
        assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    }

    let r = patch(&w, &path, json!({"tasting_note": "Pine, dry"}), &tag).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["tasting_note"], "Pine, dry");
    assert_eq!(r.body["stage"], "completed");
    assert_eq!(r.body["name"], done["name"]);

    // The old ETag is stale after the write.
    let stale = patch(&w, &path, json!({"tasting_note": "x"}), &tag).await;
    assert_eq!(
        stale.status,
        StatusCode::PRECONDITION_FAILED,
        "{}",
        stale.body
    );

    let cancelled = start_batch(&w, &version, json!({})).await;
    let cancelled_id = cancelled["id"].as_str().unwrap();
    set_stage(&pool, cancelled_id.parse().unwrap(), "cancelled", 0).await;
    let path = format!("/batches/{cancelled_id}");
    let tag = get(&w, &path).await.header("etag").to_owned();
    let r = patch(&w, &path, json!({"tasting_note": "x"}), &tag).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
}

// --- production board (E09, #1601) ----------------------------------------------------------

async fn business(w: &World) {
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(w.ws)
        .execute(&w.pool)
        .await
        .unwrap();
}

async fn board_vessel(pool: &PgPool, ws: Uuid, code: &str, kind: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO vessels (id, workspace_id, code, kind, capacity_l, cleaning_status) \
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

async fn occupy(pool: &PgPool, ws: Uuid, batch: Uuid, vessel: Uuid, hours_ago: i64) {
    sqlx::query(
        "INSERT INTO vessel_occupancies (id, workspace_id, batch_id, vessel_id, status, period, \
                volume_l) \
         VALUES ($1, $2, $3, $4, 'actual', \
                 tstzrange(now() - make_interval(hours => $5::int), NULL, '[)'), 20)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(batch)
    .bind(vessel)
    .bind(i32::try_from(hours_ago).unwrap())
    .execute(pool)
    .await
    .unwrap();
}

async fn set_stage(pool: &PgPool, batch: Uuid, stage: &str, days_ago: i32) {
    sqlx::query("UPDATE batches SET stage = $2 WHERE id = $1")
        .bind(batch)
        .bind(stage)
        .execute(pool)
        .await
        .unwrap();
    // The create event of the batch is older than the stage event.
    sqlx::query(
        "UPDATE stage_events SET occurred_at = now() - make_interval(days => $2 + 1) \
         WHERE batch_id = $1",
    )
    .bind(batch)
    .bind(days_ago)
    .execute(pool)
    .await
    .unwrap();
    sqlx::query(
        "INSERT INTO stage_events (id, workspace_id, batch_id, to_stage, occurred_at) \
         SELECT gen_random_uuid(), workspace_id, id, $2, now() - make_interval(days => $3) \
         FROM batches WHERE id = $1",
    )
    .bind(batch)
    .bind(stage)
    .bind(days_ago)
    .execute(pool)
    .await
    .unwrap();
}

async fn batch_uuid(w: &World, version: &str) -> Uuid {
    let batch = start_batch(w, version, json!({})).await;
    Uuid::parse_str(batch["id"].as_str().unwrap()).unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn production_board_groups_by_stage_and_splits_vessels(pool: PgPool) {
    let w = world(&pool).await;
    business(&w).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let planned = batch_uuid(&w, &version).await;
    let fermenting = batch_uuid(&w, &version).await;
    let done = batch_uuid(&w, &version).await;
    set_stage(&pool, fermenting, "fermenting", 3).await;
    set_stage(&pool, done, "completed", 1).await;
    let fv1 = board_vessel(&pool, w.ws, "FV-1", "fermenter").await;
    let fv2 = board_vessel(&pool, w.ws, "FV-2", "fermenter").await;
    let free = board_vessel(&pool, w.ws, "BBT-1", "brite").await;
    board_vessel(&pool, w.ws, "KEG", "keg_store").await;
    occupy(&pool, w.ws, fermenting, fv1, 48).await;
    occupy(&pool, w.ws, fermenting, fv2, 24).await;
    // The plan gives the next step: the first pending or running step by position.
    sqlx::query(
        "UPDATE batch_steps SET status = 'done' WHERE batch_id = $1 AND position = \
         (SELECT min(position) FROM batch_steps WHERE batch_id = $1)",
    )
    .bind(fermenting)
    .execute(&pool)
    .await
    .unwrap();
    let (step_name, step_kind, due): (String, String, Option<chrono::DateTime<Utc>>) =
        sqlx::query_as(
            "SELECT name, kind, planned_start_at FROM batch_steps \
             WHERE batch_id = $1 AND status IN ('pending', 'running') \
             ORDER BY position LIMIT 1",
        )
        .bind(fermenting)
        .fetch_one(&pool)
        .await
        .unwrap();
    let expected_step = if step_name.is_empty() {
        step_kind
    } else {
        step_name
    };
    // The last measurement is 30 hours old: the board marks it as stale (24-hour rule).
    let old_reading = (Utc::now() - chrono::Duration::hours(30)).to_rfc3339();
    let last_reading = (Utc::now() - chrono::Duration::hours(26)).to_rfc3339();
    tour_measure(&pool, w.ws, fermenting, "temp_c", 19.5, &old_reading).await;
    tour_measure(&pool, w.ws, fermenting, "sg", 1.020, &last_reading).await;

    let r = get(&w, "/production/board").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let columns = r.body["columns"].as_array().unwrap();
    let stages: Vec<&str> = columns
        .iter()
        .map(|c| c["stage"].as_str().unwrap())
        .collect();
    assert_eq!(stages, ["planned", "fermenting"], "{}", r.body);
    let planned_rows = columns[0]["batches"].as_array().unwrap();
    assert_eq!(planned_rows.len(), 1);
    assert_eq!(planned_rows[0]["batch_id"], json!(planned));
    assert_eq!(planned_rows[0]["vessel"], Value::Null);
    assert_eq!(planned_rows[0]["recipe_name"], "House IPA");
    assert_eq!(planned_rows[0]["day"], 0);
    assert_eq!(planned_rows[0]["last_reading_at"], Value::Null);
    assert_eq!(planned_rows[0]["reading_stale"], false);
    let split = columns[1]["batches"].as_array().unwrap();
    assert_eq!(split.len(), 2, "{}", r.body);
    assert_eq!(split[0]["batch_id"], json!(fermenting));
    assert_eq!(split[1]["batch_id"], json!(fermenting));
    assert_eq!(split[0]["vessel"], json!({"id": fv1, "name": "FV-1"}));
    assert_eq!(split[1]["vessel"], json!({"id": fv2, "name": "FV-2"}));
    assert_eq!(split[0]["day"], 3);
    assert_eq!(split[0]["next_step"], json!(expected_step));
    let at = split[0]["last_reading_at"]
        .as_str()
        .map(|s| s.parse::<chrono::DateTime<Utc>>().unwrap())
        .unwrap();
    let expected_at = last_reading.parse::<chrono::DateTime<Utc>>().unwrap();
    assert!(
        (at - expected_at).num_milliseconds().abs() < 1,
        "{}",
        r.body
    );
    assert_eq!(split[0]["reading_stale"], true);
    assert_eq!(split[1]["reading_stale"], true);
    assert_eq!(
        split[0]["due_at"]
            .as_str()
            .map(|s| s.parse::<chrono::DateTime<Utc>>().unwrap()),
        due
    );
    // The keg store and the vessels with a batch are not unassigned.
    assert_eq!(
        r.body["unassigned_vessels"],
        json!([{"id": free, "name": "BBT-1"}])
    );

    // An open task is not a plan step: no next step when the plan has no open step.
    sqlx::query("UPDATE batch_steps SET status = 'done' WHERE batch_id = $1")
        .bind(fermenting)
        .execute(&pool)
        .await
        .unwrap();
    // A new measurement makes the data fresh again.
    let fresh = (Utc::now() - chrono::Duration::hours(1)).to_rfc3339();
    tour_measure(&pool, w.ws, fermenting, "temp_c", 19.0, &fresh).await;
    let r = get(&w, "/production/board?status=fermenting").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let rows = r.body["columns"][0]["batches"].as_array().unwrap();
    assert_eq!(rows.len(), 2);
    assert_eq!(rows[0]["reading_stale"], false, "{}", r.body);
    assert_eq!(rows[0]["next_step"], Value::Null);
    assert_eq!(rows[0]["due_at"], Value::Null);

    let all = get(&w, "/production/board?status=all").await;
    let stages: Vec<&str> = all.body["columns"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["stage"].as_str().unwrap())
        .collect();
    assert_eq!(
        stages,
        ["planned", "fermenting", "completed"],
        "{}",
        all.body
    );
    let bad = get(&w, "/production/board?status=open").await;
    assert_eq!(bad.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", bad.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn production_board_gives_the_last_gravity_and_temperature(pool: PgPool) {
    let w = world(&pool).await;
    business(&w).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let measured = batch_uuid(&w, &version).await;
    let empty = batch_uuid(&w, &version).await;
    let at = |hours: i64| (Utc::now() + chrono::Duration::hours(hours)).to_rfc3339();
    tour_measure(&pool, w.ws, measured, "sg", 1.048, &at(-72)).await;
    tour_measure(&pool, w.ws, measured, "sg", 1.012, &at(-3)).await;
    tour_measure(&pool, w.ws, measured, "temp_c", 21.0, &at(-48)).await;
    tour_measure(&pool, w.ws, measured, "temp_c", 19.5, &at(-2)).await;
    // A newer value of another kind and a value with a future time are not used.
    tour_measure(&pool, w.ws, measured, "ph", 4.4, &at(-1)).await;
    tour_measure(&pool, w.ws, measured, "sg", 1.001, &at(2)).await;
    tour_measure(&pool, w.ws, measured, "temp_c", 5.0, &at(2)).await;

    let r = get(&w, "/production/board").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let rows = r.body["columns"][0]["batches"].as_array().unwrap();
    let row = |id: Uuid| rows.iter().find(|b| b["batch_id"] == json!(id)).unwrap();
    assert_eq!(row(measured)["last_gravity_sg"], 1.012, "{}", r.body);
    assert_eq!(row(measured)["last_temperature_c"], 19.5, "{}", r.body);
    assert_eq!(row(empty)["last_gravity_sg"], Value::Null, "{}", r.body);
    assert_eq!(row(empty)["last_temperature_c"], Value::Null, "{}", r.body);

    // One kind only: the other value stays empty.
    tour_measure(&pool, w.ws, empty, "temp_c", 4.0, &at(-1)).await;
    let r = get(&w, "/production/board").await;
    let rows = r.body["columns"][0]["batches"].as_array().unwrap();
    let row = rows.iter().find(|b| b["batch_id"] == json!(empty)).unwrap();
    assert_eq!(row["last_gravity_sg"], Value::Null, "{}", r.body);
    assert_eq!(row["last_temperature_c"], 4.0, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn production_board_filters_by_vessel_and_limits(pool: PgPool) {
    let w = world(&pool).await;
    business(&w).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let first = batch_uuid(&w, &version).await;
    let second = batch_uuid(&w, &version).await;
    let fv1 = board_vessel(&pool, w.ws, "FV-1", "fermenter").await;
    let fv2 = board_vessel(&pool, w.ws, "FV-2", "fermenter").await;
    occupy(&pool, w.ws, first, fv1, 5).await;
    occupy(&pool, w.ws, first, fv2, 5).await;

    let r = get(&w, &format!("/production/board?vessel_id={fv1}")).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    let rows = r.body["columns"][0]["batches"].as_array().unwrap();
    assert_eq!(rows.len(), 1, "{}", r.body);
    assert_eq!(rows[0]["batch_id"], json!(first));
    assert_eq!(rows[0]["vessel"]["id"], json!(fv1));
    assert_eq!(r.body["unassigned_vessels"], json!([]));
    let whole = get(&w, "/production/board").await;
    let rows = whole.body["columns"][0]["batches"].as_array().unwrap();
    assert_eq!(rows.len(), 3, "{}", whole.body);
    assert_eq!(rows[2]["batch_id"], json!(second));
    assert_eq!(rows[2]["vessel"], Value::Null);

    let limited = get(&w, "/production/board?limit=1").await;
    assert_eq!(limited.status, StatusCode::OK, "{}", limited.body);
    let ids: Vec<&Value> = limited.body["columns"][0]["batches"]
        .as_array()
        .unwrap()
        .iter()
        .map(|b| &b["batch_id"])
        .collect();
    assert!(
        ids.iter().all(|id| **id == json!(first)),
        "{}",
        limited.body
    );
    for bad in ["0", "501"] {
        let r = get(&w, &format!("/production/board?limit={bad}")).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["code"], "out_of_range");
    }
    assert_eq!(
        get(&w, "/production/board?limit=500").await.status,
        StatusCode::OK
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn production_board_is_business_only_and_needs_recipe_view(pool: PgPool) {
    let w = world(&pool).await;
    // `world` gives a Home workspace: no board (owner decision K21).
    let home = get(&w, "/production/board").await;
    assert_eq!(home.status, StatusCode::FORBIDDEN, "{}", home.body);
    assert_eq!(home.body["errors"][0]["code"], "business_only");

    business(&w).await;
    let ok = get(&w, "/production/board").await;
    assert_eq!(ok.status, StatusCode::OK, "{}", ok.body);
    assert_eq!(ok.body, json!({"columns": [], "unassigned_vessels": []}));

    w.auth.add(w.other, w.ws, &["batch.record"]);
    let denied = call_as(&w, w.other, "GET", "/production/board", None, &[]).await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);

    // A second workspace sees nothing of this one.
    let foreign = world(&pool).await;
    business(&foreign).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    batch_uuid(&w, &version).await;
    board_vessel(&pool, w.ws, "FV-1", "fermenter").await;
    let theirs = get(&foreign, "/production/board").await;
    assert_eq!(theirs.status, StatusCode::OK, "{}", theirs.body);
    assert_eq!(
        theirs.body,
        json!({"columns": [], "unassigned_vessels": []})
    );

    let mut missing = world(&pool).await;
    missing.ws = Uuid::now_v7();
    missing
        .auth
        .add(missing.admin, missing.ws, &["recipe.view"]);
    let r = get(&missing, "/production/board").await;
    assert_eq!(r.status, StatusCode::NOT_FOUND, "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn batchdeviation_resolve_requires_note_and_permission_and_cannot_reopen(pool: PgPool) {
    let w = world(&pool).await;
    business(&w).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let version_body = get(&w, &format!("/recipe-versions/{version}")).await.body;
    let malt = version_body["fermentables"][0]["id"].as_str().unwrap();
    let batch = start_batch(&w, &version, json!({})).await;
    let id = batch["id"].as_str().unwrap();
    assert_eq!(put_actual(&w, id, malt, 4.95).await.status, StatusCode::OK);
    let list_path = format!("/batches/{id}/deviations");
    let list = get(&w, &list_path).await;
    let deviation = list.body["items"][0]["id"].as_str().unwrap();
    let path = format!("{list_path}/{deviation}");
    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let forbidden = call_as(
        &w,
        w.other,
        "PATCH",
        &path,
        Some(json!({"status": "resolved", "note": "Verified"})),
        &[],
    )
    .await;
    assert_eq!(
        forbidden.status,
        StatusCode::FORBIDDEN,
        "{}",
        forbidden.body
    );
    for body in [
        json!({"status": "resolved"}),
        json!({"status": "resolved", "note": " \n\t"}),
    ] {
        let invalid = deviation_patch(&w, &path, body).await;
        assert_eq!(
            invalid.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{}",
            invalid.body
        );
        assert_eq!(invalid.body["errors"][0]["field"], "/note");
    }
    for status in ["acknowledged", "closed", "invalid"] {
        let invalid = deviation_patch(&w, &path, json!({"status": status})).await;
        assert_eq!(
            invalid.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{}",
            invalid.body
        );
        assert_eq!(invalid.body["errors"][0]["field"], "/status");
    }
    let noted = deviation_patch(&w, &path, json!({"note": " Check scale "})).await;
    assert_eq!(noted.status, StatusCode::OK, "{}", noted.body);
    assert_eq!(noted.body["note"], "Check scale");
    assert_eq!(noted.body["status"], "open");
    assert_eq!(noted.body["resolved_at"], Value::Null);
    assert_eq!(noted.body["resolved_by"], Value::Null);
    let resolved = deviation_patch(
        &w,
        &path,
        json!({"status": "resolved", "note": " Verified "}),
    )
    .await;
    assert_eq!(resolved.status, StatusCode::OK, "{}", resolved.body);
    assert_eq!(resolved.body["status"], "resolved");
    assert_eq!(resolved.body["note"], "Verified");
    assert_eq!(resolved.body["resolved_by"], json!(w.admin));
    assert!(resolved.body["resolved_at"].is_string());
    let persisted = get(&w, &format!("{list_path}?status=resolved")).await;
    assert_eq!(persisted.body["items"][0], resolved.body);
    let repeated =
        deviation_patch(&w, &path, json!({"status": "resolved", "note": "Verified"})).await;
    assert_eq!(repeated.status, StatusCode::OK, "{}", repeated.body);
    assert_eq!(repeated.body, resolved.body);
    let reopen = deviation_patch(&w, &path, json!({"status": "open", "note": "Change"})).await;
    assert_eq!(
        reopen.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        reopen.body
    );
    assert_eq!(reopen.body["errors"][0]["field"], "/status");
    let renote = deviation_patch(&w, &path, json!({"note": "Other reason"})).await;
    assert_eq!(
        renote.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        renote.body
    );
    assert_eq!(renote.body["errors"][0]["field"], "/note");
    let before_manual = get(&w, &list_path).await;
    assert_eq!(before_manual.status, StatusCode::OK);
    assert_eq!(before_manual.body["items"][0], resolved.body);
    // The router uses the same structured 404 for missing handlers and methods.
    let manual = post(
        &w,
        &list_path,
        json!({"kind": "gravity_miss", "note": "Manual"}),
    )
    .await;
    assert_eq!(manual.status, StatusCode::NOT_FOUND, "{}", manual.body);
    assert_eq!(manual.body["code"], "not_found");
    let after_manual = get(&w, &list_path).await;
    assert_eq!(after_manual.status, StatusCode::OK);
    assert_eq!(after_manual.body["items"], before_manual.body["items"]);
    let other_batch = start_batch(&w, &version, json!({})).await;
    let wrong_batch = format!(
        "/batches/{}/deviations/{deviation}",
        other_batch["id"].as_str().unwrap()
    );
    assert_eq!(
        deviation_patch(&w, &wrong_batch, json!({"note": "Wrong batch"}))
            .await
            .status,
        StatusCode::NOT_FOUND
    );
    let foreign = world(&pool).await;
    business(&foreign).await;
    assert_eq!(
        deviation_patch(&foreign, &path, json!({"note": "Wrong tenant"}))
            .await
            .status,
        StatusCode::NOT_FOUND
    );
    sqlx::query("UPDATE deviations SET deleted_at = now() WHERE id = $1")
        .bind(Uuid::parse_str(deviation).unwrap())
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        deviation_patch(&w, &path, json!({"note": "Deleted"}))
            .await
            .status,
        StatusCode::NOT_FOUND
    );
}

async fn deviation_patch(w: &World, path: &str, body: Value) -> support::Reply {
    call_as(w, w.admin, "PATCH", path, Some(body), &[]).await
}

/// #1890: a manual measurement uses the same limits as a device reading (`devices::formats`).
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn measurements_outside_the_physical_range_are_rejected(pool: PgPool) {
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let batch = start_batch(&w, &version, json!({})).await;
    let id = batch["id"].as_str().unwrap();
    for (kind, value, min, max) in [
        ("sg", 99.0, 0.98, 1.2),
        ("sg", -1.0, 0.98, 1.2),
        ("ph", 40.0, 0.0, 14.0),
        ("temp_c", 250.0, -10.0, 100.0),
        ("pressure_bar", -0.5, 0.0, 10.0),
    ] {
        let r = post_m(&w, id, kind, value, Utc::now()).await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "{kind} {value}: {}",
            r.body
        );
        assert_eq!(
            r.body["errors"],
            json!([{"field": "/items/0/value", "code": "out_of_range",
                "params": {"min": min, "max": max}}])
        );
    }
    // The limits are valid values.
    for (kind, value) in [
        ("sg", 0.98),
        ("sg", 1.2),
        ("ph", 0.0),
        ("ph", 14.0),
        ("temp_c", 100.0),
        ("volume_l", 5000.0),
        ("abv_pct", 5.2),
    ] {
        let r = post_m(&w, id, kind, value, Utc::now()).await;
        assert_eq!(r.status, StatusCode::OK, "{kind} {value}: {}", r.body);
    }
}

/// #1890: a new save of an actual amount keeps the note of the open deviation, and the same
/// amount does not open a resolved deviation again.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn saving_an_actual_keeps_the_deviation_note_and_resolution(pool: PgPool) {
    let w = world(&pool).await;
    business(&w).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let v = get(&w, &format!("/recipe-versions/{version}")).await.body;
    let malt = v["fermentables"][0]["id"].as_str().unwrap();
    let batch = start_batch(&w, &version, json!({})).await;
    let id = batch["id"].as_str().unwrap();
    let list = format!("/batches/{id}/deviations");

    assert_eq!(put_actual(&w, id, malt, 4.95).await.status, StatusCode::OK);
    let first = get(&w, &list).await.body["items"][0].clone();
    let path = format!("{list}/{}", first["id"].as_str().unwrap());
    let noted = deviation_patch(&w, &path, json!({"note": "Check the scale"})).await;
    assert_eq!(noted.status, StatusCode::OK, "{}", noted.body);

    // The same amount and a changed amount keep the open record and its note.
    for (amount, percent, severity) in [(4.95, 10.0, "minor"), (4.77, 6.0, "info")] {
        assert_eq!(
            put_actual(&w, id, malt, amount).await.status,
            StatusCode::OK
        );
        let items = get(&w, &list).await.body["items"].clone();
        assert_eq!(items.as_array().unwrap().len(), 1, "{items}");
        assert_eq!(items[0]["id"], first["id"]);
        assert_eq!(items[0]["note"], "Check the scale");
        assert_eq!(items[0]["opened_at"], first["opened_at"]);
        assert!((items[0]["percent"].as_f64().unwrap() - percent).abs() < 1e-6);
        let stored: (String, String) =
            sqlx::query_as("SELECT severity, description FROM deviations WHERE id = $1::uuid")
                .bind(first["id"].as_str())
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(stored.0, severity);
        assert!(
            stored.1.contains(&format!("{percent:+.1} percent")),
            "{}",
            stored.1
        );
    }

    let resolved = deviation_patch(
        &w,
        &path,
        json!({"status": "resolved", "note": "Scale fixed"}),
    )
    .await;
    assert_eq!(resolved.status, StatusCode::OK, "{}", resolved.body);
    // The same amount again: the resolution stays, no new record opens.
    assert_eq!(put_actual(&w, id, malt, 4.77).await.status, StatusCode::OK);
    let items = get(&w, &list).await.body["items"].clone();
    assert_eq!(items, json!([resolved.body]));
    // Another amount with a deviation is a new record.
    assert_eq!(put_actual(&w, id, malt, 5.4).await.status, StatusCode::OK);
    let open = get(&w, &format!("{list}?status=open")).await.body["items"].clone();
    assert_eq!(open.as_array().unwrap().len(), 1, "{open}");
    assert_ne!(open[0]["id"], first["id"]);
    assert_eq!(open[0]["note"], Value::Null);
}

/// #1890: a patch writes `updated_by`, and `note: null` clears the note (RFC 7396).
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn deviation_patch_writes_the_user_and_null_clears_the_note(pool: PgPool) {
    let w = world(&pool).await;
    business(&w).await;
    w.auth.add(w.other, w.ws, &["recipe.view", "batch.record"]);
    let (_, version) = published_recipe(&w, ipa()).await;
    let v = get(&w, &format!("/recipe-versions/{version}")).await.body;
    let malt = v["fermentables"][0]["id"].as_str().unwrap();
    let batch = start_batch(&w, &version, json!({})).await;
    let id = batch["id"].as_str().unwrap();
    assert_eq!(put_actual(&w, id, malt, 4.95).await.status, StatusCode::OK);
    let list = format!("/batches/{id}/deviations");
    let deviation = get(&w, &list).await.body["items"][0]["id"]
        .as_str()
        .unwrap()
        .to_owned();
    let path = format!("{list}/{deviation}");
    let noted = call_as(
        &w,
        w.other,
        "PATCH",
        &path,
        Some(json!({"note": "Check"})),
        &[],
    )
    .await;
    assert_eq!(noted.status, StatusCode::OK, "{}", noted.body);
    let updated_by: Option<Uuid> =
        sqlx::query_scalar("SELECT updated_by FROM deviations WHERE id = $1::uuid")
            .bind(&deviation)
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(updated_by, Some(w.other));

    // A patch without the member keeps the note; `null` clears it.
    let kept = deviation_patch(&w, &path, json!({"status": "open"})).await;
    assert_eq!(kept.body["note"], "Check", "{}", kept.body);
    let cleared = deviation_patch(&w, &path, json!({"note": null})).await;
    assert_eq!(cleared.status, StatusCode::OK, "{}", cleared.body);
    assert_eq!(cleared.body["note"], Value::Null);
    // A resolution still needs a note, and its note is final.
    let missing = deviation_patch(&w, &path, json!({"status": "resolved", "note": null})).await;
    assert_eq!(missing.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(missing.body["errors"][0]["field"], "/note");
    let done = deviation_patch(&w, &path, json!({"status": "resolved", "note": "Done"})).await;
    assert_eq!(done.status, StatusCode::OK, "{}", done.body);
    let erased = deviation_patch(&w, &path, json!({"note": null})).await;
    assert_eq!(
        erased.status,
        StatusCode::UNPROCESSABLE_ENTITY,
        "{}",
        erased.body
    );
    assert_eq!(erased.body["errors"][0]["code"], "resolved_read_only");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_step_of_a_completed_batch_needs_the_correction_permission_and_a_reason(pool: PgPool) {
    let _key_guard = PACKAGE_KEY_TEST_LOCK.lock().await;
    key();
    let w = world(&pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    let batch = start_batch(&w, &version, json!({})).await;
    let id: Uuid = batch["id"].as_str().unwrap().parse().unwrap();
    let steps = get(&w, &format!("/batches/{id}/steps")).await;
    let step = steps.body["items"][0]["id"].as_str().unwrap().to_owned();
    set_stage(&pool, id, "completed", 0).await;
    let path = format!("/batches/{id}/steps/{step}");

    w.auth.add(w.other, w.ws, &["recipe.view", "batch.record"]);
    let body = json!({"status": "done", "reason": "Wrong time on the sheet"});
    let r = call_as(&w, w.other, "PATCH", &path, Some(body.clone()), &[]).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);

    w.auth.add(
        w.other,
        w.ws,
        &["recipe.view", "batch.record", "batch.correct_closed"],
    );
    let no_reason = json!({"status": "done", "reason": "  "});
    let r = call_as(&w, w.other, "PATCH", &path, Some(no_reason), &[]).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    let audited = "SELECT count(*) FROM audit_log WHERE action = 'batch.closed_correction'";
    let count: i64 = sqlx::query_scalar(audited).fetch_one(&pool).await.unwrap();
    assert_eq!(count, 0);

    let r = call_as(&w, w.other, "PATCH", &path, Some(body), &[]).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["status"], "done");
    let count: i64 = sqlx::query_scalar(audited).fetch_one(&pool).await.unwrap();
    assert_eq!(count, 1);
}
