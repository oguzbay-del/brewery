#![cfg(feature = "http")]

use axum::body::{Body, to_bytes};
use axum::http::{Request, StatusCode};
use common::http::health_router;
use tower::ServiceExt;

#[tokio::test]
async fn healthz_returns_ok() {
    let app = health_router("svc", "1.2.3");
    let request = Request::builder()
        .method("GET")
        .uri("/healthz")
        .body(Body::empty())
        .unwrap();

    let response = app.oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);

    let bytes = to_bytes(response.into_body(), usize::MAX).await.unwrap();
    let value: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
    assert_eq!(
        value,
        serde_json::json!({
            "status": "ok",
            "service": "svc",
            "version": "1.2.3",
        })
    );
}

#[tokio::test]
async fn healthz_rejects_post() {
    let app = health_router("svc", "1.2.3");
    let request = Request::builder()
        .method("POST")
        .uri("/healthz")
        .body(Body::empty())
        .unwrap();

    let response = app.oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::METHOD_NOT_ALLOWED);
}
