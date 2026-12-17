//! Endpoint test of the query checks of global search (T2.27, issue #1586): text over 200
//! characters, `limit` outside 1 to 50, and a text with no word. Needs PostgreSQL
//! (`#[sqlx::test]`); the engine runs in process.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use domain::{get, world};
use serde_json::json;
use sqlx::PgPool;

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn text_over_200_characters_is_422_invalid_length(pool: PgPool) {
    let w = world(&pool).await;

    let long = "a".repeat(201);
    let r = get(&w, &format!("/search?q={long}")).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(
        r.body["errors"][0]["code"],
        json!("invalid_length"),
        "{}",
        r.body
    );

    let allowed = "a".repeat(200);
    let r = get(&w, &format!("/search?q={allowed}")).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["items"], json!([]), "{}", r.body);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn limit_outside_1_to_50_is_422_out_of_range(pool: PgPool) {
    let w = world(&pool).await;

    for limit in ["0", "51"] {
        let r = get(&w, &format!("/search?q=zyth&limit={limit}")).await;
        assert_eq!(
            r.status,
            StatusCode::UNPROCESSABLE_ENTITY,
            "limit={limit}: {}",
            r.body
        );
        assert_eq!(
            r.body["errors"][0]["code"],
            json!("out_of_range"),
            "limit={limit}: {}",
            r.body
        );
    }

    for limit in ["1", "50"] {
        let r = get(&w, &format!("/search?q=zyth&limit={limit}")).await;
        assert_eq!(r.status, StatusCode::OK, "limit={limit}: {}", r.body);
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn text_without_a_word_gives_an_empty_list(pool: PgPool) {
    let w = world(&pool).await;

    let r = get(&w, "/search?q=!!!").await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.body);
    assert_eq!(r.body["items"], json!([]), "{}", r.body);

    let r = get(&w, "/search?q=%20%20").await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.body);
    assert_eq!(
        r.body["errors"][0]["code"],
        json!("required"),
        "{}",
        r.body
    );
}
