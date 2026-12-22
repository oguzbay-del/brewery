#![allow(clippy::unwrap_used, clippy::expect_used)]

//! A web client signs in with a cookie session and writes with the CSRF token (#1883).

use e2e::{Context, WebUser};
use reqwest::{Method, Response, StatusCode};
use serde_json::{Value, json};
use uuid::Uuid;

async fn create_workspace(ctx: &Context, user: &WebUser, name: &str, csrf: bool) -> Response {
    ctx.web_request(Method::POST, "/v1/workspaces", user, csrf)
        .header("Idempotency-Key", Uuid::new_v4().to_string())
        .json(&json!({
            "name": name,
            "mode": "home",
            "region": "us",
            "country": "US",
            "time_zone": "America/New_York"
        }))
        .send()
        .await
        .unwrap()
}

#[tokio::test]
async fn web_cookie_session_write_needs_the_csrf_token() {
    let Some(ctx) = Context::from_env() else {
        eprintln!("skipping E2E: E2E_BASE_URL is not set");
        return;
    };
    let user = ctx.login_web().await.unwrap();

    // A safe read works with the cookie alone and reports the web client.
    let session: Value = ctx
        .web_request(Method::GET, "/v1/me/session", &user, false)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(session["session"]["client"], "web");
    assert!(session["workspaces"].as_array().unwrap().is_empty());

    // A write without X-CSRF-Token is refused, even with an allowed Origin.
    let refused = create_workspace(&ctx, &user, "Web E2E refused", false).await;
    assert_eq!(refused.status(), StatusCode::FORBIDDEN);
    let body: Value = refused.json().await.unwrap();
    assert_eq!(body["errors"][0]["code"], "csrf_invalid", "{body}");

    // A wrong token is refused too.
    let mut forged = user.clone();
    forged.csrf_token = "not-a-valid-token".to_owned();
    let refused = create_workspace(&ctx, &forged, "Web E2E forged", true).await;
    assert_eq!(refused.status(), StatusCode::FORBIDDEN);

    // The same write with the token from the sign-in answer succeeds.
    let created = create_workspace(&ctx, &user, "Web E2E", true).await;
    let status = created.status();
    let workspace: Value = created.json().await.unwrap();
    assert!(status.is_success(), "{status}: {workspace}");
    assert_eq!(workspace["name"], "Web E2E");

    // Only the accepted write made a workspace.
    let session: Value = ctx
        .web_request(Method::GET, "/v1/me/session", &user, false)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert_eq!(session["workspaces"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn web_passkey_list_is_an_array() {
    let Some(ctx) = Context::from_env() else {
        eprintln!("skipping E2E: E2E_BASE_URL is not set");
        return;
    };
    let user = ctx.login_web().await.unwrap();
    let list: Value = ctx
        .web_request(Method::GET, "/v1/me/passkeys", &user, false)
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap();
    assert!(list.is_array(), "passkey list must be a JSON array: {list}");
    assert!(list.as_array().unwrap().is_empty());
}
