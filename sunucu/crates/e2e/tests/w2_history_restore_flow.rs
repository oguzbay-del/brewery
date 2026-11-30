//! History and restore through HTTP (W2-RS-23): a mash profile and an equipment record. Runs
//! only when `E2E_BASE_URL` is set and skips cleanly otherwise. Style follows
//! `tests/s9_idempotency_and_etag.rs`.

#![allow(clippy::unwrap_used, clippy::expect_used)]

use e2e::{Context, User};
use reqwest::{Method, StatusCode, header::CONTENT_TYPE};
use serde_json::{Value, json};

const MERGE_PATCH: &str = "application/merge-patch+json";

async fn patch_field(ctx: &Context, user: &User, path: &str, body: &Value) {
    let r = ctx
        .request(Method::PATCH, path, Some(user))
        .header(CONTENT_TYPE, MERGE_PATCH)
        .json(body)
        .send()
        .await
        .unwrap();
    assert_eq!(r.status(), StatusCode::OK);
}

async fn get_json(ctx: &Context, user: &User, path: &str) -> Value {
    ctx.request(Method::GET, path, Some(user))
        .send()
        .await
        .unwrap()
        .error_for_status()
        .unwrap()
        .json()
        .await
        .unwrap()
}

async fn restore_oldest(ctx: &Context, user: &User, path: &str) -> Value {
    let r = ctx
        .request(Method::POST, path, Some(user))
        .send()
        .await
        .unwrap();
    assert_eq!(r.status(), StatusCode::OK);
    r.json().await.unwrap()
}

fn oldest(items: &[Value]) -> &Value {
    items.last().unwrap()
}

#[tokio::test]
async fn w2_history_restore_flow() {
    let Some(ctx) = Context::from_env() else {
        eprintln!("skipping E2E: E2E_BASE_URL is not set");
        return;
    };
    let user = ctx.login().await.unwrap();
    let workspace = ctx
        .create_workspace(&user, "home", "W2 History Restore")
        .await
        .unwrap();
    let ws = workspace["id"].as_str().unwrap();

    // Mash profile: create, change the name twice, restore the oldest change.
    let created = ctx
        .request(
            Method::POST,
            &format!("/v1/workspaces/{ws}/mash-profiles"),
            Some(&user),
        )
        .header("Idempotency-Key", uuid::Uuid::new_v4().to_string())
        .json(&json!({"name": "Base mash"}))
        .send()
        .await
        .unwrap();
    assert_eq!(created.status(), StatusCode::CREATED);
    let created: Value = created.json().await.unwrap();
    let mash_id = created["id"].as_str().unwrap();
    let first_version = created["version"].as_i64().unwrap();
    let mash_path = format!("/v1/workspaces/{ws}/mash-profiles/{mash_id}");

    patch_field(&ctx, &user, &mash_path, &json!({"name": "Mash one"})).await;
    patch_field(&ctx, &user, &mash_path, &json!({"name": "Mash two"})).await;

    let history = get_json(&ctx, &user, &format!("{mash_path}/history")).await;
    let items = history["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    assert!(
        items[0]["record_version"].as_i64().unwrap() > items[1]["record_version"].as_i64().unwrap()
    );
    assert_eq!(items[0]["previous_value"]["name"], "Mash one");
    assert_eq!(items[1]["previous_value"]["name"], "Base mash");
    let hid = oldest(items)["id"].as_str().unwrap().to_owned();

    let restore_path = format!("{mash_path}/history/{hid}/restore");
    let restored = restore_oldest(&ctx, &user, &restore_path).await;
    assert_eq!(restored["name"], "Base mash");
    assert_eq!(restored["version"].as_i64().unwrap(), first_version + 3);

    let history = get_json(&ctx, &user, &format!("{mash_path}/history")).await;
    let items = history["items"].as_array().unwrap();
    assert_eq!(items.len(), 3);
    assert_eq!(items[0]["previous_value"]["name"], "Mash two");

    // Equipment: the same story with a numeric field.
    let created = ctx
        .request(
            Method::POST,
            &format!("/v1/workspaces/{ws}/equipment"),
            Some(&user),
        )
        .header("Idempotency-Key", uuid::Uuid::new_v4().to_string())
        .json(&json!({"name": "Brewhouse", "batch_volume_l": 20.0, "efficiency_pct": 72.0}))
        .send()
        .await
        .unwrap();
    assert_eq!(created.status(), StatusCode::CREATED);
    let created: Value = created.json().await.unwrap();
    let eq_id = created["id"].as_str().unwrap();
    let first_version = created["version"].as_i64().unwrap();
    let eq_path = format!("/v1/workspaces/{ws}/equipment/{eq_id}");

    patch_field(&ctx, &user, &eq_path, &json!({"efficiency_pct": 80.0})).await;
    patch_field(&ctx, &user, &eq_path, &json!({"efficiency_pct": 85.0})).await;

    let history = get_json(&ctx, &user, &format!("{eq_path}/history")).await;
    let items = history["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    let previous_pct = items[0]["previous_value"]["efficiency_pct"]
        .as_f64()
        .unwrap();
    assert!((previous_pct - 80.0).abs() < 1e-9);
    let hid = oldest(items)["id"].as_str().unwrap().to_owned();

    let restore_path = format!("{eq_path}/history/{hid}/restore");
    let restored = restore_oldest(&ctx, &user, &restore_path).await;
    assert!((restored["efficiency_pct"].as_f64().unwrap() - 72.0).abs() < 1e-9);
    assert_eq!(restored["version"].as_i64().unwrap(), first_version + 3);

    let history = get_json(&ctx, &user, &format!("{eq_path}/history")).await;
    assert_eq!(history["items"].as_array().unwrap().len(), 3);
}
