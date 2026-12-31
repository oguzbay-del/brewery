//! Endpoint tests of the own style guides (E38, #2306). Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::float_cmp)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{World, call_as, get, ipa, patch, post, world};
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

async fn delete(w: &World, path: &str, etag: &str) -> support::Reply {
    call_as(w, w.admin, "DELETE", path, None, &[("if-match", etag)]).await
}

fn text(v: &Value) -> String {
    v.as_str().unwrap().to_owned()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_own_guide_is_created_changed_and_deleted(pool: PgPool) {
    let w = world(&pool).await;
    let guide = post(
        &w,
        "/style-guides",
        json!({"name": " House ", "year": 2026}),
    )
    .await;
    assert_eq!(guide.status, StatusCode::CREATED, "{}", guide.body);
    assert_eq!(guide.body["name"], "House");
    assert_eq!(guide.body["source"], "user");
    let guide_path = format!("/style-guides/{}", text(&guide.body["id"]));
    let renamed = patch(
        &w,
        &guide_path,
        json!({"name": "House styles", "year": null}),
        guide.header("etag"),
    )
    .await;
    assert_eq!(renamed.status, StatusCode::OK, "{}", renamed.body);
    assert_eq!(renamed.body["year"], Value::Null);

    let styles_path = format!("{guide_path}/styles");
    let style = post(
        &w,
        &styles_path,
        json!({"name": "Pale", "code": "H1",
        "og_min_sg": 1.045, "og_max_sg": 1.056, "ibu_min": 30}),
    )
    .await;
    assert_eq!(style.status, StatusCode::CREATED, "{}", style.body);
    let style_id = text(&style.body["id"]);
    let style_path = format!("/styles/{style_id}");
    let changed = patch(
        &w,
        &style_path,
        json!({"og_max_sg": 1.06, "ibu_min": null}),
        style.header("etag"),
    )
    .await;
    assert_eq!(changed.status, StatusCode::OK, "{}", changed.body);
    assert_eq!(changed.body["og_max_sg"], 1.06);
    assert_eq!(changed.body["ibu_min"], Value::Null);
    assert_eq!(changed.body["og_min_sg"], 1.045);
    let stale = patch(&w, &style_path, json!({"name": "X"}), style.header("etag")).await;
    assert_eq!(stale.status, StatusCode::PRECONDITION_FAILED);
    let list = get(&w, &styles_path).await;
    assert_eq!(list.body["items"].as_array().unwrap().len(), 1);

    // A recipe uses the style: the style and its guide stay.
    let mut body = ipa();
    body["version"]["style_id"] = json!(style_id);
    let recipe = post(&w, "/recipes", body).await;
    assert_eq!(recipe.status, StatusCode::CREATED, "{}", recipe.body);
    sqlx::query("UPDATE recipe_versions SET style_id = $1 WHERE id = $2")
        .bind(Uuid::parse_str(&style_id).unwrap())
        .bind(Uuid::parse_str(&text(&recipe.body["draft_version_id"])).unwrap())
        .execute(&pool)
        .await
        .unwrap();
    for (path, etag) in [
        (&style_path, changed.header("etag")),
        (&guide_path, renamed.header("etag")),
    ] {
        let used = delete(&w, path, etag).await;
        assert_eq!(used.status, StatusCode::CONFLICT, "{}", used.body);
        assert_eq!(used.body["errors"][0]["code"], "style_in_use");
    }
    sqlx::query("UPDATE recipe_versions SET style_id = NULL")
        .execute(&pool)
        .await
        .unwrap();
    let gone = delete(&w, &guide_path, renamed.header("etag")).await;
    assert_eq!(gone.status, StatusCode::NO_CONTENT, "{}", gone.body);
    assert_eq!(get(&w, &guide_path).await.status, StatusCode::NOT_FOUND);
    assert_eq!(get(&w, &style_path).await.status, StatusCode::NOT_FOUND);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn bad_values_shared_rows_and_a_missing_permission_are_refused(pool: PgPool) {
    let w = world(&pool).await;
    let guide = post(&w, "/style-guides", json!({"name": "House"})).await;
    let styles_path = format!("/style-guides/{}/styles", text(&guide.body["id"]));
    for (body, field, code) in [
        (json!({"name": " "}), "/name", "required"),
        (
            json!({"name": "A", "og_min_sg": 1.06, "og_max_sg": 1.05}),
            "/og_min_sg",
            "min_over_max",
        ),
        (
            json!({"name": "A", "fg_max_sg": 12}),
            "/fg_max_sg",
            "out_of_range",
        ),
    ] {
        let r = post(&w, &styles_path, body).await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], field, "{}", r.body);
        assert_eq!(r.body["errors"][0]["code"], code, "{}", r.body);
    }

    let (shared, shared_style) = (Uuid::now_v7(), Uuid::now_v7());
    sqlx::query("INSERT INTO style_guides (id, name) VALUES ($1, 'Shared')")
        .bind(shared)
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("INSERT INTO styles (id, guide_id, name) VALUES ($1, $2, 'Shared style')")
        .bind(shared_style)
        .bind(shared)
        .execute(&pool)
        .await
        .unwrap();
    let shared_path = format!("/style-guides/{shared}");
    let style_path = format!("/styles/{shared_style}");
    for r in [
        post(&w, &format!("{shared_path}/styles"), json!({"name": "A"})).await,
        patch(&w, &shared_path, json!({"name": "A"}), "\"1\"").await,
        delete(&w, &shared_path, "\"1\"").await,
        patch(&w, &style_path, json!({"name": "A"}), "\"1\"").await,
        delete(&w, &style_path, "\"1\"").await,
    ] {
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{}", r.body);
    }

    w.auth.add(w.other, w.ws, &["recipe.view"]);
    let key = Uuid::now_v7().to_string();
    let denied = call_as(
        &w,
        w.other,
        "POST",
        "/style-guides",
        Some(json!({"name": "A"})),
        &[("idempotency-key", &key)],
    )
    .await;
    assert_eq!(denied.status, StatusCode::FORBIDDEN, "{}", denied.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_file_is_imported_in_full_or_not_at_all(pool: PgPool) {
    let w = world(&pool).await;
    let file = |styles: Value| json!({"beerjson": {"version": 1, "styles": styles}}).to_string();
    let good = file(json!([
        {"name": "Pale", "category": "Ales", "style_id": "H1", "aroma": "A copyrighted text",
         "original_gravity": {"minimum": {"unit": "sg", "value": 1.045}, "maximum": {"unit": "sg", "value": 1.056}},
         "carbonation": {"minimum": {"unit": "bar", "value": 1}}},
        {"name": "Stout"}
    ]));
    let done = post(
        &w,
        "/style-guides/import",
        json!({"name": "Club", "year": 2025, "content": good}),
    )
    .await;
    assert_eq!(done.status, StatusCode::CREATED, "{}", done.body);
    assert_eq!(done.body["style_count"], 2);
    assert_eq!(done.body["incomplete"], json!(["Pale"]));
    let guide = text(&done.body["guide"]["id"]);
    let styles = get(&w, &format!("/style-guides/{guide}/styles")).await;
    let pale = &styles.body["items"][0];
    assert_eq!(
        (&pale["code"], &pale["og_max_sg"]),
        (&json!("H1"), &json!(1.056))
    );
    assert_eq!(pale["notes"], Value::Null);

    let bad = file(json!([{"name": "Pale"}, {"name": ""}]));
    for (content, field) in [
        (bad.as_str(), "/styles/1/name"),
        ("{}", "/content"),
        ("x", "/content"),
    ] {
        let r = post(
            &w,
            "/style-guides/import",
            json!({"name": "Bad", "content": content}),
        )
        .await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
        assert_eq!(r.body["errors"][0]["field"], field, "{}", r.body);
    }
    let own = get(&w, "/style-guides?source=user").await;
    assert_eq!(own.body["items"].as_array().unwrap().len(), 1);
}
