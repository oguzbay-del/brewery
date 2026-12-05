#![allow(clippy::unwrap_used, clippy::expect_used, clippy::too_many_lines)]

use e2e::{Context, User};
use reqwest::{Method, StatusCode};
use serde_json::json;

async fn create_scanned_document(ctx: &Context, workspace_id: &str, user: &User) -> String {
    let response = ctx
        .post_json(
            &format!("/v1/workspaces/{workspace_id}/scanned-documents"),
            Some(user),
            &json!({
                "form_type": "brew_log",
                "content_type": "application/pdf",
                "size_bytes": 1,
                "sha256": "6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d"
            }),
        )
        .await
        .unwrap()
        .error_for_status()
        .unwrap();
    let document: serde_json::Value = response.json().await.unwrap();
    document["document"]["id"].as_str().unwrap().to_owned()
}

async fn assert_scanned_document_isolation(
    ctx: &Context,
    workspace_id: &str,
    user: &User,
    document_id: &str,
) {
    let list = ctx
        .request(
            Method::GET,
            &format!("/v1/workspaces/{workspace_id}/scanned-documents"),
            Some(user),
        )
        .send()
        .await
        .unwrap();
    assert_eq!(list.status(), StatusCode::NOT_FOUND);

    let get = ctx
        .request(
            Method::GET,
            &format!("/v1/workspaces/{workspace_id}/scanned-documents/{document_id}"),
            Some(user),
        )
        .send()
        .await
        .unwrap();
    assert_eq!(get.status(), StatusCode::NOT_FOUND);

    let create = ctx
        .post_json(
            &format!("/v1/workspaces/{workspace_id}/scanned-documents"),
            Some(user),
            &json!({
                "form_type": "brew_log",
                "content_type": "application/pdf",
                "size_bytes": 1,
                "sha256": "6e340b9cffb37a989ca544e6bb780a2c78901d3fb33738768511a30617afa01d"
            }),
        )
        .await
        .unwrap();
    assert_eq!(create.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn user_cannot_read_or_change_another_workspace() {
    let Some(ctx) = Context::from_env() else {
        eprintln!("skipping E2E: E2E_BASE_URL is not set");
        return;
    };
    let user_a = ctx.login().await.unwrap();
    let user_b = ctx.login().await.unwrap();
    ctx.create_workspace(&user_a, "home", "E2E Workspace A")
        .await
        .unwrap();
    let workspace_b = ctx
        .create_workspace(&user_b, "home", "E2E Workspace B")
        .await
        .unwrap();
    let ws_b = workspace_b["id"].as_str().unwrap();
    let recipe_response = ctx
        .create_recipe(&user_b, ws_b, "Private Recipe B")
        .await
        .unwrap()
        .error_for_status()
        .unwrap();
    let etag = recipe_response
        .headers()
        .get("etag")
        .map_or_else(|| "\"1\"".to_owned(), |v| v.to_str().unwrap().to_owned());
    let recipe: serde_json::Value = recipe_response.json().await.unwrap();
    let recipe_id = recipe["id"].as_str().unwrap();

    let document_id = create_scanned_document(&ctx, ws_b, &user_b).await;

    for endpoint in [
        format!("/v1/workspaces/{ws_b}/recipes"),
        format!("/v1/workspaces/{ws_b}/batches"),
        format!("/v1/workspaces/{ws_b}/notifications"),
        format!("/v1/workspaces/{ws_b}/support/requests"),
    ] {
        let response = ctx
            .request(Method::GET, &endpoint, Some(&user_a))
            .send()
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::NOT_FOUND, "{endpoint}");
    }
    let recipe_get = ctx
        .request(
            Method::GET,
            &format!("/v1/workspaces/{ws_b}/recipes/{recipe_id}"),
            Some(&user_a),
        )
        .send()
        .await
        .unwrap();
    assert_eq!(recipe_get.status(), StatusCode::NOT_FOUND);

    assert_scanned_document_isolation(&ctx, ws_b, &user_a, &document_id).await;

    let create = ctx
        .post_json(
            &format!("/v1/workspaces/{ws_b}/recipes"),
            Some(&user_a),
            &json!({"name": "Unauthorized recipe"}),
        )
        .await
        .unwrap();
    assert_eq!(create.status(), StatusCode::NOT_FOUND);

    let update = ctx
        .request(
            Method::PATCH,
            &format!("/v1/workspaces/{ws_b}/recipes/{recipe_id}"),
            Some(&user_a),
        )
        .header("Content-Type", "application/merge-patch+json")
        .header("If-Match", etag)
        .body(r#"{"name":"Unauthorized update"}"#)
        .send()
        .await
        .unwrap();
    assert_eq!(update.status(), StatusCode::NOT_FOUND);

    let owner_get = ctx
        .request(
            Method::GET,
            &format!("/v1/workspaces/{ws_b}/recipes/{recipe_id}"),
            Some(&user_b),
        )
        .send()
        .await
        .unwrap();
    assert_eq!(owner_get.status(), StatusCode::OK);
    let owner_recipe: serde_json::Value = owner_get.json().await.unwrap();
    assert_eq!(owner_recipe["name"], "Private Recipe B");
    assert_eq!(owner_recipe["version"], recipe["version"]);
}
