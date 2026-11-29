#![allow(clippy::unwrap_used, clippy::expect_used)]

use e2e::Context;
use reqwest::{Method, StatusCode};
use serde_json::Value;

#[tokio::test]
async fn business_trial_container_read_is_available() {
    let Some(ctx) = Context::from_env() else {
        eprintln!("skipping E2E: E2E_BASE_URL is not set");
        return;
    };
    let owner = ctx.login().await.unwrap();
    let ws = ctx
        .create_workspace(&owner, "business", "E2E Trial End")
        .await
        .unwrap();
    let id = ws["id"].as_str().unwrap();

    let response = ctx
        .request(
            Method::GET,
            &format!("/v1/meta?workspace_id={id}"),
            Some(&owner),
        )
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let meta: Value = response.json().await.unwrap();
    let production = meta["modules"]
        .as_array()
        .unwrap()
        .iter()
        .find(|entry| entry["id"] == "production")
        .unwrap();
    assert_eq!(production["enabled"], true);
    assert_eq!(production["read_only"], false);

    let response = ctx
        .request(
            Method::GET,
            &format!("/v1/workspaces/{id}/containers"),
            Some(&owner),
        )
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
}
