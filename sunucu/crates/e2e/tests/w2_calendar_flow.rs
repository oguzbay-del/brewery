#![allow(clippy::unwrap_used, clippy::expect_used)]

use e2e::Context;
use reqwest::{
    Method, StatusCode,
    header::{ETAG, IF_MATCH},
};
use serde_json::json;

#[tokio::test]
async fn calendar_backward_plan_flow() {
    let Some(ctx) = Context::from_env() else {
        eprintln!("skipping E2E: E2E_BASE_URL is not set");
        return;
    };
    let user = ctx.login().await.unwrap();
    let workspace = ctx
        .create_workspace(&user, "home", "E2E Calendar")
        .await
        .unwrap();
    let ws = workspace["id"].as_str().unwrap();
    let recipe = ctx
        .create_recipe(&user, ws, "E2E Calendar Recipe")
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json::<serde_json::Value>()
        .await
        .unwrap();
    let version = recipe["draft_version_id"].as_str().unwrap();

    let version_path = format!("/v1/workspaces/{ws}/recipe-versions/{version}");
    let version_get = ctx
        .request(Method::GET, &version_path, Some(&user))
        .send()
        .await
        .unwrap();
    assert_eq!(version_get.status(), StatusCode::OK);
    let etag = version_get.headers().get(ETAG).unwrap();

    let publish = ctx
        .request(
            Method::POST,
            &format!("{version_path}/publish"),
            Some(&user),
        )
        .header(IF_MATCH, etag)
        .header("Idempotency-Key", uuid::Uuid::new_v4().to_string())
        .json(&json!({}))
        .send()
        .await
        .unwrap();
    assert_eq!(publish.status(), StatusCode::OK);

    let plan = ctx
        .request(
            Method::POST,
            &format!("/v1/workspaces/{ws}/calendar/backward-plan"),
            Some(&user),
        )
        .json(&json!({
            "recipe_version_id": version,
            "ready_date": "2027-02-07"
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(plan.status(), StatusCode::OK);
    let plan: serde_json::Value = plan.json().await.unwrap();
    let brew_date = plan["brew_date"].as_str().unwrap();

    let batch = ctx
        .request(
            Method::POST,
            &format!("/v1/workspaces/{ws}/batches"),
            Some(&user),
        )
        .header("Idempotency-Key", uuid::Uuid::new_v4().to_string())
        .json(&json!({
            "recipe_version_id": version,
            "planned_date": brew_date
        }))
        .send()
        .await
        .unwrap();
    assert_eq!(batch.status(), StatusCode::CREATED);

    let calendar = ctx
        .request(
            Method::GET,
            &format!("/v1/workspaces/{ws}/calendar?from=2027-01-01&to=2027-01-31"),
            Some(&user),
        )
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json::<serde_json::Value>()
        .await
        .unwrap();
    let items = calendar["items"].as_array().unwrap();
    assert_eq!(items.len(), 1);
    assert_eq!(items[0]["planned_date"], brew_date);
}
