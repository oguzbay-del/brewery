//! P1 module map, entitlement gate, metadata endpoint and `OpenAPI` extension tests.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod support;

use std::sync::Arc;

use api::{
    AppState,
    modules::{self, MODULES},
    redis_client::Redis,
};
use axum::{Router, body::Body, http::StatusCode, middleware::from_fn_with_state, routing::get};
use serde_json::Value;
use sqlx::PgPool;
use support::{FakeAuth, insert_user, insert_workspace, send, state_with};
use uuid::Uuid;

fn with_team_services(mut state: AppState) -> AppState {
    let cfg = api::ApiConfig::from_lookup(|name| match name {
        "DATABASE_URL" => Some("postgres://unused".to_owned()),
        "CSRF_HMAC_KEY" => Some("test-csrf-key-0123456789".to_owned()),
        _ => None,
    })
    .unwrap();
    let services = api::auth::AuthServices::new(
        state.db.clone(),
        Redis::disabled(),
        cfg.auth,
        Arc::new(api::auth::email::MemoryMailer::default()),
    )
    .unwrap();
    state = state.with_auth_services(Arc::new(services));
    state
}

fn ends_workspace_access(method: &str, template: &str) -> bool {
    let segments: Vec<_> = template.trim_start_matches('/').split('/').collect();
    match segments.as_slice() {
        ["v1", "workspaces", _, "shared-devices" | "invitations", _] => method == "delete",
        ["v1", "workspaces", _, "members", _] => method == "delete" || method == "patch",
        _ => false,
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn real_team_routes_reach_input_validation_and_keep_reads_open(pool: PgPool) {
    for access in ["trial", "expired", "entitled"] {
        let (workspace, user) = (Uuid::now_v7(), Uuid::now_v7());
        insert_user(&pool, user).await;
        insert_workspace(&pool, workspace).await;
        if access != "trial" {
            expire_trial(&pool, workspace).await;
        }
        if access == "entitled" {
            insert_paid_feature(&pool, workspace).await;
        }
        let auth = Arc::new(FakeAuth::default());
        auth.add(user, workspace, &["users.manage"]);
        let state = state_with(
            &pool,
            Redis::disabled(),
            auth,
            support::config("postgres://unused"),
        )
        .await;
        let app = api::build(with_team_services(state), Router::new());
        let path = format!("/v1/workspaces/{workspace}/roles");
        let key = Uuid::now_v7().to_string();
        let reply = send(
            &app,
            support::json_post(&path, user, Some(&key), &serde_json::json!({})),
        )
        .await;
        if access == "expired" {
            assert_eq!(reply.status, StatusCode::FORBIDDEN, "{}", reply.body);
            assert_eq!(reply.body["code"], "entitlement_required");
        } else {
            // Missing name and permissions are rejected by the real request extractor.
            // This proves the gate opened, not successful role creation or step-up.
            assert_eq!(reply.status, StatusCode::BAD_REQUEST, "{}", reply.body);
            assert_eq!(reply.body["code"], "malformed_request");
        }
        let reply = send(
            &app,
            support::req("GET", &path, Some(user))
                .body(Body::empty())
                .unwrap(),
        )
        .await;
        assert_eq!(reply.status, StatusCode::OK, "{access}: {}", reply.body);
        assert!(reply.body["items"].is_array());
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn expired_workspace_can_queue_and_read_a_real_export(pool: PgPool) {
    let (workspace, user) = (Uuid::now_v7(), Uuid::now_v7());
    insert_user(&pool, user).await;
    insert_workspace(&pool, workspace).await;
    expire_trial(&pool, workspace).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(user, workspace, &["reports.export"]);
    let state = state_with(
        &pool,
        Redis::disabled(),
        auth,
        support::config("postgres://unused"),
    )
    .await;
    // The existing FakeAuth fixture does not exercise step-up; export itself is real.
    let app = api::build(state, Router::new());
    let path = format!("/v1/workspaces/{workspace}/exports");
    let key = Uuid::now_v7().to_string();
    let reply = send(
        &app,
        support::json_post(
            &path,
            user,
            Some(&key),
            &serde_json::json!({"scope": "workspace", "format": "zip"}),
        ),
    )
    .await;
    assert_eq!(reply.status, StatusCode::ACCEPTED, "{}", reply.body);
    let id = reply.body["id"].as_str().unwrap();
    let reply = send(
        &app,
        support::req("GET", &format!("{path}/{id}"), Some(user))
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(reply.status, StatusCode::OK, "{}", reply.body);
    assert_eq!(reply.body["id"], id);
}

fn team_path_template() -> String {
    let module = MODULES
        .iter()
        .find(|module| module.name == "access")
        .unwrap();
    let document = (module.openapi)();
    document
        .paths
        .paths
        .keys()
        .find(|path| path.starts_with("/v1/workspaces/"))
        .unwrap()
        .clone()
}

fn export_path_template() -> String {
    let module = MODULES
        .iter()
        .find(|module| module.name == "import-export")
        .unwrap();
    let document = (module.openapi)();
    document
        .paths
        .paths
        .keys()
        .find(|path| path.ends_with("/exports"))
        .unwrap()
        .clone()
}

fn concrete_path(template: &str, workspace_id: Uuid) -> String {
    template
        .split('/')
        .map(|segment| {
            if segment.starts_with('{') && segment.ends_with('}') {
                workspace_id.to_string()
            } else {
                segment.to_owned()
            }
        })
        .collect::<Vec<_>>()
        .join("/")
}

async fn expire_trial(pool: &PgPool, workspace: Uuid) {
    sqlx::query("UPDATE workspaces SET created_at = now() - interval '2 months' WHERE id = $1")
        .bind(workspace)
        .execute(pool)
        .await
        .unwrap();
}

async fn insert_paid_feature(pool: &PgPool, workspace_id: Uuid) {
    sqlx::query(
        "INSERT INTO entitlements (id, workspace_id, feature, source, valid_from, valid_until)
         VALUES ($1, $2, $3, 'promo', now() - interval '1 day', now() + interval '1 day')",
    )
    .bind(Uuid::now_v7())
    .bind(workspace_id)
    .bind(billing::PAID_FEATURE)
    .execute(pool)
    .await
    .unwrap();
}

fn module_gate_router(state: AppState, path: &str) -> Router {
    Router::new()
        .route(
            path,
            get(|| async { StatusCode::OK }).post(|| async { StatusCode::OK }),
        )
        .route_layer(from_fn_with_state(state.clone(), api::context::layer))
        .with_state(state)
}

#[test]
fn every_registered_api_module_has_a_product_module_mapping() {
    for module in MODULES {
        assert!(
            modules::module_id_for_name(module.name).is_some(),
            "missing product module mapping for {}",
            module.name
        );
    }
}

#[test]
fn home_business_and_single_paid_feature_rules_are_stable() {
    for module in ["core", "devices", "stock"] {
        assert!(modules::is_module_enabled(module, "home", false));
        assert!(modules::is_module_enabled(module, "business", false));
    }
    assert!(!modules::is_module_enabled("team", "home", true));
    assert!(!modules::is_module_enabled("team", "business", false));
    assert!(modules::is_module_enabled("team", "business", true));
    assert!(!modules::is_module_enabled("production", "home", true));
    assert!(modules::is_module_enabled("production", "business", true));
    assert!(!modules::is_module_enabled("unknown", "business", true));
}

#[test]
fn paths_resolve_to_product_modules_and_exports_are_exempt() {
    let team_path = team_path_template();
    assert_eq!(modules::module_for_path(&team_path), Some("team"));
    assert_eq!(
        modules::module_for_path("/v1/shared-devices/{id}/members"),
        Some("team")
    );
    assert_eq!(
        modules::module_for_path("/v1/invitations/accept"),
        Some("core")
    );
    // Home sharing is core; the other access routes stay in Team.
    assert_eq!(
        modules::module_for_path("/v1/workspaces/{workspace_id}/shares"),
        Some("core")
    );
    assert_eq!(
        modules::module_for_path("/v1/workspaces/{workspace_id}/shares/{id}"),
        Some("core")
    );
    for team in [
        "roles",
        "roles/{id}",
        "members",
        "members/{id}",
        "members/{id}/assignments",
        "invitations",
        "invitations/{id}",
    ] {
        assert_eq!(
            modules::module_for_path(&format!("/v1/workspaces/{{workspace_id}}/{team}")),
            Some("team"),
            "{team}"
        );
    }
    assert_eq!(
        modules::module_for_path("/v1/workspaces/{workspace_id}/vessels"),
        Some("production")
    );
    assert!(modules::is_export_path(
        "/v1/workspaces/{workspace_id}/exports"
    ));
    assert!(!modules::is_export_path(
        "/v1/workspaces/{workspace_id}/stock/lots"
    ));
}

#[test]
fn every_openapi_operation_has_a_product_module_extension() {
    let document: Value = serde_json::from_str(&api::openapi_json().unwrap()).unwrap();
    for (path, item) in document["paths"].as_object().unwrap() {
        for (method, operation) in item.as_object().unwrap() {
            if !matches!(
                method.as_str(),
                "get" | "post" | "put" | "patch" | "delete" | "head" | "options" | "trace"
            ) {
                continue;
            }
            let module_id = operation["x-module"]
                .as_str()
                .unwrap_or_else(|| panic!("missing x-module for {method} {path}"));
            if !modules::is_free_module(module_id) {
                assert!(
                    operation["responses"]["403"]["content"]["application/problem+json"]
                        ["examples"]["module_disabled"]
                        .is_object(),
                    "missing module_disabled response for {method} {path}"
                );
            }
        }
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn team_routes_require_business_mode_and_one_active_paid_feature(pool: PgPool) {
    let user = Uuid::now_v7();
    let workspace = Uuid::now_v7();
    insert_user(&pool, user).await;
    insert_workspace(&pool, workspace).await;
    expire_trial(&pool, workspace).await;

    let auth = Arc::new(FakeAuth::default());
    auth.add(user, workspace, &[]);
    let state = state_with(
        &pool,
        Redis::disabled(),
        auth,
        support::config("postgres://unused"),
    )
    .await;

    let template = team_path_template();
    let path = concrete_path(&template, workspace);
    let app = module_gate_router(state, &template);
    for method in ["GET", "HEAD"] {
        let request = support::req(method, &path, Some(user))
            .body(Body::empty())
            .unwrap();
        assert_eq!(send(&app, request).await.status, StatusCode::OK);
    }
    let request = support::req("POST", &path, Some(user))
        .body(Body::empty())
        .unwrap();
    let read_only = send(&app, request).await;
    assert_eq!(read_only.status, StatusCode::FORBIDDEN);
    assert_eq!(read_only.body["code"], "entitlement_required");

    insert_paid_feature(&pool, workspace).await;
    let request = support::req("POST", &path, Some(user))
        .body(Body::empty())
        .unwrap();
    let enabled = send(&app, request).await;
    assert_eq!(enabled.status, StatusCode::OK);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn meta_endpoint_returns_the_callers_workspace_module_state(pool: PgPool) {
    let user = Uuid::now_v7();
    let workspace = Uuid::now_v7();
    insert_user(&pool, user).await;
    insert_workspace(&pool, workspace).await;
    expire_trial(&pool, workspace).await;

    let auth = Arc::new(FakeAuth::default());
    auth.add(user, workspace, &[]);
    let state = state_with(
        &pool,
        Redis::disabled(),
        auth,
        support::config("postgres://unused"),
    )
    .await;
    let app = api::build(state, Router::new());

    let request = support::req(
        "GET",
        &format!("/v1/meta?workspace_id={workspace}"),
        Some(user),
    )
    .body(Body::empty())
    .unwrap();
    let reply = send(&app, request).await;
    assert_eq!(reply.status, StatusCode::OK, "{:?}", reply.body);
    let modules = reply.body["modules"].as_array().unwrap();
    let enabled = |id: &str| {
        modules
            .iter()
            .find(|module| module["id"] == id)
            .and_then(|module| module["enabled"].as_bool())
            .unwrap()
    };
    assert!(enabled("core"));
    assert!(enabled("devices"));
    assert!(enabled("stock"));
    assert!(!enabled("team"));
    let team = modules
        .iter()
        .find(|module| module["id"] == "team")
        .unwrap();
    assert_eq!(team["read_only"], true);

    insert_paid_feature(&pool, workspace).await;
    let request = support::req(
        "GET",
        &format!("/v1/meta?workspace_id={workspace}"),
        Some(user),
    )
    .body(Body::empty())
    .unwrap();
    let paid_reply = send(&app, request).await;
    assert_eq!(paid_reply.status, StatusCode::OK);
    let paid_modules = paid_reply.body["modules"].as_array().unwrap();
    assert!(
        paid_modules
            .iter()
            .find(|module| module["id"] == "team")
            .is_some_and(|module| module["enabled"] == true && module["read_only"] == false)
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn export_routes_remain_available_without_a_paid_entitlement(pool: PgPool) {
    let user = Uuid::now_v7();
    let workspace = Uuid::now_v7();
    insert_user(&pool, user).await;
    insert_workspace(&pool, workspace).await;
    expire_trial(&pool, workspace).await;

    let auth = Arc::new(FakeAuth::default());
    auth.add(user, workspace, &[]);
    let state = state_with(
        &pool,
        Redis::disabled(),
        auth,
        support::config("postgres://unused"),
    )
    .await;

    let template = export_path_template();
    let path = concrete_path(&template, workspace);
    let app = module_gate_router(state, &template);
    let request = support::req("GET", &path, Some(user))
        .body(Body::empty())
        .unwrap();
    let response = send(&app, request).await;
    assert_eq!(response.status, StatusCode::OK, "{:?}", response.body);
}

/// Real Production handlers, with valid bodies and permissions. This complements the
/// middleware probes above; it does not stand in for Team or every paid write.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn production_creates_and_reads_follow_trial_and_entitlement(pool: PgPool) {
    for access in ["trial", "expired", "entitled"] {
        let (workspace, user, package_type) = (Uuid::now_v7(), Uuid::now_v7(), Uuid::now_v7());
        insert_user(&pool, user).await;
        insert_workspace(&pool, workspace).await;
        if access != "trial" {
            expire_trial(&pool, workspace).await;
        }
        if access == "entitled" {
            insert_paid_feature(&pool, workspace).await;
        }
        sqlx::query(
            "INSERT INTO package_types (id, workspace_id, kind, name, volume_l)
             VALUES ($1, $2, 'keg', 'Seed keg', 30)",
        )
        .bind(package_type)
        .bind(workspace)
        .execute(&pool)
        .await
        .unwrap();
        let auth = Arc::new(FakeAuth::default());
        auth.add(user, workspace, &["container.manage", "field.view"]);
        let state = state_with(
            &pool,
            Redis::disabled(),
            auth,
            support::config("postgres://unused"),
        )
        .await;
        let app = api::build(state, Router::new());
        for (resource, body) in [
            (
                "package-types",
                serde_json::json!({"kind": "keg", "name": "HTTP keg", "volume_l": 30.0}),
            ),
            (
                "containers",
                serde_json::json!({"package_type_id": package_type, "prefix": "TRIAL-", "count": 1}),
            ),
        ] {
            let path = format!("/v1/workspaces/{workspace}/{resource}");
            let key = Uuid::now_v7().to_string();
            let reply = send(&app, support::json_post(&path, user, Some(&key), &body)).await;
            if access == "expired" {
                assert_eq!(
                    reply.status,
                    StatusCode::FORBIDDEN,
                    "{resource}: {}",
                    reply.body
                );
                assert_eq!(reply.body["code"], "entitlement_required", "{resource}");
            } else {
                assert_eq!(
                    reply.status,
                    StatusCode::CREATED,
                    "{access} {resource}: {}",
                    reply.body
                );
            }
            let request = support::req("GET", &path, Some(user))
                .body(Body::empty())
                .unwrap();
            let reply = send(&app, request).await;
            assert_eq!(
                reply.status,
                StatusCode::OK,
                "{access} {resource}: {}",
                reply.body
            );
            if access == "expired" && resource == "containers" {
                assert!(reply.body["items"].as_array().unwrap().is_empty());
            }
        }
    }
}

/// Discover paid workspace writes from the real registry. A newly registered route
/// joins this test automatically, including routes in mixed modules such as settings.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn every_registered_paid_workspace_write_is_blocked_after_expiry(pool: PgPool) {
    let (workspace, user) = (Uuid::now_v7(), Uuid::now_v7());
    insert_user(&pool, user).await;
    insert_workspace(&pool, workspace).await;
    expire_trial(&pool, workspace).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(
        user,
        workspace,
        &["container.manage", "container.status", "field.view"],
    );
    let state = state_with(
        &pool,
        Redis::disabled(),
        auth,
        support::config("postgres://unused"),
    )
    .await;
    let app = api::build(with_team_services(state), Router::new());
    let document: Value = serde_json::from_str(&api::openapi_json().unwrap()).unwrap();
    let mut checked = 0;
    for (template, item) in document["paths"].as_object().unwrap() {
        let Some(module_id) = modules::module_for_path(template) else {
            continue;
        };
        if !template.starts_with("/v1/workspaces/")
            || modules::is_free_module(module_id)
            || modules::is_export_path(template)
        {
            continue;
        }
        for method in ["post", "put", "patch", "delete"] {
            if item.get(method).is_none() || ends_workspace_access(method, template) {
                continue;
            }
            let path = concrete_path(template, workspace);
            let request = support::req(&method.to_ascii_uppercase(), &path, Some(user))
                .header("content-type", "application/json")
                .header("idempotency-key", Uuid::now_v7().to_string())
                .header("if-match", "\"1\"")
                .body(Body::from("{}"))
                .unwrap();
            let reply = send(&app, request).await;
            assert_eq!(
                reply.status,
                StatusCode::FORBIDDEN,
                "{method} {template}: {}",
                reply.body
            );
            assert_eq!(
                reply.body["code"], "entitlement_required",
                "{method} {template}"
            );
            checked += 1;
        }
    }
    assert!(
        checked > 0,
        "the paid workspace write inventory must not be empty"
    );
}
