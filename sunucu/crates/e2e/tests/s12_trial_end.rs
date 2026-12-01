#![allow(clippy::unwrap_used, clippy::expect_used)]

use e2e::{Context, User};
use reqwest::{Method, StatusCode};
use serde_json::{Value, json};
use uuid::Uuid;

async fn assert_production_state(ctx: &Context, owner: &User, id: &str, read_only: bool) -> Value {
    let response = ctx
        .request(
            Method::GET,
            &format!("/v1/meta?workspace_id={id}"),
            Some(owner),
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
    // `enabled` is only true for `Full` access; an expired trial leaves the module `ReadOnly`,
    // which the meta payload reports as `enabled: false, read_only: true` (see s11_modules.rs).
    assert_eq!(production["enabled"], !read_only);
    assert_eq!(production["read_only"], read_only);

    let response = ctx
        .request(
            Method::GET,
            &format!("/v1/workspaces/{id}/containers"),
            Some(owner),
        )
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    response.json().await.unwrap()
}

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
        .post_json(
            &format!("/v1/workspaces/{id}/package-types"),
            Some(&owner),
            &json!({"kind": "keg", "name": "Trial test keg", "volume_l": 20.0}),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::CREATED);
    let package: Value = response.json().await.unwrap();
    let package_id = package["id"].as_str().unwrap();
    let response = ctx
        .post_json(
            &format!("/v1/workspaces/{id}/containers"),
            Some(&owner),
            &json!({"package_type_id": package_id, "serial_numbers": ["TRIAL-01"]}),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::CREATED);
    let before_expiry = assert_production_state(&ctx, &owner, id, false).await;

    let Ok(database_url) = std::env::var("E2E_DATABASE_URL") else {
        eprintln!("skipping trial expiry: E2E_DATABASE_URL is not set");
        return;
    };
    let workspace_id = Uuid::parse_str(id).unwrap();
    let pool = sqlx::PgPool::connect(&database_url).await.unwrap();
    let updated =
        sqlx::query("UPDATE workspaces SET created_at = now() - interval '4 months' WHERE id = $1")
            .bind(workspace_id)
            .execute(&pool)
            .await
            .unwrap();
    assert_eq!(updated.rows_affected(), 1);
    pool.close().await;

    let after_expiry = assert_production_state(&ctx, &owner, id, true).await;
    assert_eq!(after_expiry, before_expiry);

    let response = ctx
        .post_json(
            &format!("/v1/workspaces/{id}/containers"),
            Some(&owner),
            &json!({"package_type_id": package_id, "serial_numbers": ["TRIAL-02"]}),
        )
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let problem: Value = response.json().await.unwrap();
    // The contract only defines `module_disabled` for blocked module writes; a read-only
    // module rejects writes with the same code as a disabled one (sozlesme/openapi).
    assert_eq!(problem["code"], "module_disabled");

    let after_denied_write = assert_production_state(&ctx, &owner, id, true).await;
    assert_eq!(after_denied_write, before_expiry);
}
