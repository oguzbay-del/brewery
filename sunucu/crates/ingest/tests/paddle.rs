//! Paddle webhook ingestion test. Requires PostgreSQL and NATS.

#![allow(clippy::unwrap_used, clippy::expect_used)]

use axum::{
    body::Body,
    http::{Request, StatusCode},
};
use billing::paddle::PaddleProvider;
use ingest::{IngestState, jws::JwsVerifier};
use ring::hmac;
use serde_json::{Value, json};
use sqlx::{PgPool, postgres::PgPoolOptions};
use std::{collections::HashMap, fmt::Write as _, sync::Arc};
use tower::ServiceExt;

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn signed_delivery_is_deduplicated_and_bad_signature_is_rejected(base: PgPool) {
    let nats_url = std::env::var("NATS_URL").unwrap_or_else(|_| "nats://127.0.0.1:4222".to_owned());
    let nats = events::connect(&nats_url).await.unwrap();
    let jetstream = async_nats::jetstream::new(nats);
    events::ensure_streams(&jetstream, 1).await.unwrap();

    let api = PgPoolOptions::new()
        .max_connections(4)
        .after_connect(|conn, _| {
            Box::pin(async move {
                sqlx::query("SET ROLE app_api").execute(conn).await?;
                Ok(())
            })
        })
        .connect_with((*base.connect_options()).clone())
        .await
        .unwrap();
    let provider = PaddleProvider::new(
        "test-secret",
        HashMap::from([("pri_home".to_owned(), "home_pro".to_owned())]),
        16,
        300,
    );
    let app = ingest::router_with(IngestState {
        pool: api,
        apple: JwsVerifier::apple(),
        bundle_id: None,
        apple_environment: "Production".to_owned(),
        apple_product_ids: Vec::new(),
        apple_product_plans: std::collections::HashMap::new(),
        web_payment: Some(Arc::new(provider)),
        github_secret: None,
    });

    let event_id = format!("evt_{}", uuid::Uuid::now_v7().simple());
    let body = serde_json::to_vec(&json!({
        "event_id": event_id,
        "event_type": "subscription.activated",
        "occurred_at": "2026-11-25T12:00:00Z",
        "notification_id": "ntf_different",
        "data": {
            "id": "sub_test",
            "status": "active",
            "items": [{"price": {"id": "pri_home"}}],
            "custom_data": null,
            "current_billing_period": {"ends_at": "2026-12-25T12:00:00Z"}
        }
    }))
    .unwrap();
    let timestamp = chrono::Utc::now().timestamp();
    let sign = |payload: &[u8]| {
        let mut signed = timestamp.to_string().into_bytes();
        signed.push(b':');
        signed.extend_from_slice(payload);
        let tag = hmac::sign(&hmac::Key::new(hmac::HMAC_SHA256, b"test-secret"), &signed);
        let hex = tag.as_ref().iter().fold(String::new(), |mut output, byte| {
            let _ = write!(&mut output, "{byte:02x}");
            output
        });
        format!("ts={timestamp};h1={hex}")
    };
    let signature = sign(&body);
    let retry_body = serde_json::to_vec(&json!({
        "event_id": event_id,
        "event_type": "subscription.activated",
        "occurred_at": "2026-11-25T12:00:00Z",
        "notification_id": "ntf_second_delivery",
        "data": {
            "id": "sub_test",
            "status": "active",
            "items": [{"price": {"id": "pri_home"}}],
            "custom_data": null,
            "current_billing_period": {"ends_at": "2026-12-25T00:00:00Z"}
        }
    }))
    .unwrap();
    let retry_signature = sign(&retry_body);

    let send = |sig: String, payload: Vec<u8>| {
        let app = app.clone();
        async move {
            let response = app
                .oneshot(
                    Request::post("/v1/webhooks/web-payment")
                        .header("paddle-signature", sig)
                        .body(Body::from(payload))
                        .unwrap(),
                )
                .await
                .unwrap();
            let status = response.status();
            let bytes = http_body_util::BodyExt::collect(response.into_body())
                .await
                .unwrap()
                .to_bytes();
            (status, serde_json::from_slice::<Value>(&bytes).unwrap())
        }
    };

    let (first_status, first_body) = send(signature, body.clone()).await;
    assert_eq!(first_status, StatusCode::OK);
    assert_eq!(first_body["status"], "accepted");

    let (second_status, second_body) = send(retry_signature, retry_body).await;
    assert_eq!(second_status, StatusCode::OK);
    assert_eq!(second_body["status"], "duplicate");

    let count: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM external_events WHERE source='web_payment' AND delivery_id=$1",
    )
    .bind(&event_id)
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(count, 1);

    let rejected_id = format!("evt_{}", uuid::Uuid::now_v7().simple());
    let mut rejected: Value = serde_json::from_slice(&body).unwrap();
    rejected["event_id"] = json!(rejected_id);
    let rejected_body = serde_json::to_vec(&rejected).unwrap();
    let (bad_status, _) = send(format!("ts={timestamp};h1=00"), rejected_body).await;
    assert_eq!(bad_status, StatusCode::UNAUTHORIZED);
    let count: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM external_events WHERE source='web_payment' AND delivery_id=$1",
    )
    .bind(&rejected_id)
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(count, 0);
}

/// Build the ingest router with the Paddle web provider enabled.
///
/// The provider uses the secret `test-secret` and a tolerance of 300 seconds.
async fn paddle_app(base: &PgPool) -> axum::Router {
    let nats_url = std::env::var("NATS_URL").unwrap_or_else(|_| "nats://127.0.0.1:4222".to_owned());
    let nats = events::connect(&nats_url).await.unwrap();
    let jetstream = async_nats::jetstream::new(nats);
    events::ensure_streams(&jetstream, 1).await.unwrap();

    let api = PgPoolOptions::new()
        .max_connections(4)
        .after_connect(|conn, _| {
            Box::pin(async move {
                sqlx::query("SET ROLE app_api").execute(conn).await?;
                Ok(())
            })
        })
        .connect_with((*base.connect_options()).clone())
        .await
        .unwrap();
    let provider = PaddleProvider::new(
        "test-secret",
        HashMap::from([("pri_home".to_owned(), "home_pro".to_owned())]),
        16,
        300,
    );
    ingest::router_with(IngestState {
        pool: api,
        apple: JwsVerifier::apple(),
        bundle_id: None,
        apple_environment: "Production".to_owned(),
        apple_product_ids: Vec::new(),
        apple_product_plans: std::collections::HashMap::new(),
        web_payment: Some(Arc::new(provider)),
        github_secret: None,
    })
}

/// Sign the exact body bytes with the Paddle signature format `ts=<timestamp>;h1=<hex>`.
fn signed_header(payload: &[u8], timestamp: i64) -> String {
    let mut signed = timestamp.to_string().into_bytes();
    signed.push(b':');
    signed.extend_from_slice(payload);
    let tag = hmac::sign(&hmac::Key::new(hmac::HMAC_SHA256, b"test-secret"), &signed);
    let hex = tag.as_ref().iter().fold(String::new(), |mut output, byte| {
        let _ = write!(&mut output, "{byte:02x}");
        output
    });
    format!("ts={timestamp};h1={hex}")
}

async fn send_delivery(app: &axum::Router, sig: String, payload: Vec<u8>) -> (StatusCode, Value) {
    let response = app
        .clone()
        .oneshot(
            Request::post("/v1/webhooks/web-payment")
                .header("paddle-signature", sig)
                .body(Body::from(payload))
                .unwrap(),
        )
        .await
        .unwrap();
    let status = response.status();
    let bytes = http_body_util::BodyExt::collect(response.into_body())
        .await
        .unwrap()
        .to_bytes();
    (status, serde_json::from_slice::<Value>(&bytes).unwrap())
}

/// Count the stored web payment deliveries.
///
/// The test database starts empty, so a rejected delivery keeps this count at 0.
async fn web_payment_rows(base: &PgPool) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM external_events WHERE source='web_payment'")
        .fetch_one(base)
        .await
        .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn malformed_body_with_valid_signature_is_400_and_stores_nothing(base: PgPool) {
    let app = paddle_app(&base).await;
    let body = b"this is not json".to_vec();
    let signature = signed_header(&body, chrono::Utc::now().timestamp());

    let (status, response) = send_delivery(&app, signature, body).await;

    assert_eq!(status, StatusCode::BAD_REQUEST);
    assert_eq!(response["status"], "malformed");
    assert_eq!(web_payment_rows(&base).await, 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn stale_timestamp_is_401_and_stores_nothing(base: PgPool) {
    let app = paddle_app(&base).await;
    let event_id = format!("evt_{}", uuid::Uuid::now_v7().simple());
    let body = serde_json::to_vec(&json!({
        "event_id": event_id,
        "event_type": "subscription.activated",
        "occurred_at": "2026-11-25T12:00:00Z",
        "notification_id": "ntf_stale",
        "data": {
            "id": "sub_test",
            "status": "active",
            "items": [{"price": {"id": "pri_home"}}],
            "custom_data": null,
            "current_billing_period": {"ends_at": "2026-12-25T12:00:00Z"}
        }
    }))
    .unwrap();
    let timestamp = chrono::Utc::now().timestamp() - 301;
    let signature = signed_header(&body, timestamp);

    let (status, response) = send_delivery(&app, signature, body).await;

    assert_eq!(status, StatusCode::UNAUTHORIZED);
    assert_eq!(response["status"], "rejected");
    assert_eq!(web_payment_rows(&base).await, 0);
}
