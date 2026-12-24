//! End to end tests of T2.12 (ADR-0009 rules 5 and 7): passkey registration and verification
//! with a software authenticator, the second step on protected operations, shared devices with
//! member PINs (attempt limit, lock, idle lock) and workspace separation. Needs PostgreSQL
//! (`#[sqlx::test]`); Redis is not used.

#![allow(clippy::unwrap_used, clippy::expect_used)]
#![allow(clippy::items_after_statements, clippy::semicolon_if_nothing_returned)]

mod support;

use std::{collections::HashMap, sync::Arc};

use api::{
    ApiConfig, AppState,
    auth::{AuthServices, email::MemoryMailer, tokens::hex},
    redis_client::Redis,
};
use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use fake_oidc::{MintSpec, Provider, Running};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use support::{Reply, app_pool, send};
use uuid::Uuid;
use webauthn_authenticator_rs::{
    WebauthnAuthenticator,
    prelude::{CreationChallengeResponse, RequestChallengeResponse, Url},
    softpasskey::SoftPasskey,
};

const APPLE_AUD: &str = "com.example.brewery";
const ORIGIN: &str = "https://app.example.com";

struct World {
    app: Router,
    oidc: Running,
}

async fn world(pool: &PgPool) -> World {
    let oidc = fake_oidc::spawn_local().await;
    let map: HashMap<&str, String> = HashMap::from([
        ("DATABASE_URL", "postgres://unused".to_owned()),
        ("TRUST_FORWARDED_FOR", "true".to_owned()),
        ("APPLE_CLIENT_IDS", APPLE_AUD.to_owned()),
        ("APPLE_ISSUER", oidc.oidc.issuer(Provider::Apple)),
        ("APPLE_JWKS_URL", oidc.oidc.jwks_url(Provider::Apple)),
        ("WEB_BASE_URL", ORIGIN.to_owned()),
        ("CSRF_HMAC_KEY", "test-csrf-key-0123456789".to_owned()),
        ("JWKS_MIN_REFRESH_SECS", "0".to_owned()),
    ]);
    let cfg = ApiConfig::from_lookup(|n| map.get(n).cloned()).unwrap();
    let app_db = app_pool(pool).await;
    let svc = AuthServices::new(
        app_db.clone(),
        Redis::disabled(),
        cfg.auth.clone(),
        Arc::new(MemoryMailer::default()),
    )
    .unwrap();
    let svc = Arc::new(svc);
    let state =
        AppState::new(app_db, Redis::disabled(), svc.clone(), cfg).with_auth_services(svc.clone());
    let app = api::router(state.clone());
    World { app, oidc }
}

async fn call(
    w: &World,
    method: &str,
    path: &str,
    headers: &[(&str, &str)],
    body: Option<Value>,
) -> Reply {
    let mut b = Request::builder()
        .method(method)
        .uri(path)
        .header("x-forwarded-for", Uuid::new_v4().to_string());
    for (k, v) in headers {
        b = b.header(*k, *v);
    }
    let req = match body {
        Some(v) => b
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(v.to_string()))
            .unwrap(),
        None => b.body(Body::empty()).unwrap(),
    };
    send(&w.app, req).await
}

/// Request as the holder of `token`.
async fn as_user(w: &World, token: &str, method: &str, path: &str, body: Option<Value>) -> Reply {
    let auth = format!("Bearer {token}");
    let key = Uuid::new_v4().to_string();
    call(
        w,
        method,
        path,
        &[("authorization", &auth), ("idempotency-key", &key)],
        body,
    )
    .await
}

/// Request as a device holding `key`.
async fn as_device(w: &World, key: &str, method: &str, path: &str, body: Option<Value>) -> Reply {
    call(w, method, path, &[("x-device-key", key)], body).await
}

/// New user (Apple sign-in on iOS); returns the session token.
async fn sign_in(w: &World, sub: &str) -> String {
    let n = call(w, "POST", "/v1/auth/nonce", &[], None).await.body["nonce"]
        .as_str()
        .unwrap()
        .to_owned();
    let token = w.oidc.oidc.mint(
        Provider::Apple,
        &MintSpec {
            sub: sub.to_owned(),
            aud: APPLE_AUD.to_owned(),
            nonce: Some(hex(&Sha256::digest(n.as_bytes()))),
            ..MintSpec::default()
        },
    );
    let r = call(
        w,
        "POST",
        "/v1/auth/apple",
        &[],
        Some(json!({"id_token": token, "nonce": n, "client": "ios", "display_name": sub})),
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    r.body["session"]["token"].as_str().unwrap().to_owned()
}

async fn new_workspace(w: &World, token: &str) -> Uuid {
    let r = as_user(
        w,
        token,
        "POST",
        "/v1/workspaces",
        Some(
            json!({"name": "Brewery", "mode": "business", "region": "us",
                    "country": "US", "time_zone": "America/New_York"}),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    r.body["id"].as_str().unwrap().parse().unwrap()
}

fn code(r: &Reply) -> &str {
    r.body["errors"][0]["code"].as_str().unwrap_or_default()
}

fn device_key() -> String {
    format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple())
}

/// Registers a passkey for the holder of `token`; returns the replacement token.
async fn register(w: &World, token: &str, soft: &mut SoftPasskey) -> String {
    let start = as_user(w, token, "POST", "/v1/me/passkeys/registration/start", None).await;
    assert_eq!(start.status, StatusCode::OK, "{:?}", start.body);
    let ccr: CreationChallengeResponse =
        serde_json::from_value(start.body["options"].clone()).unwrap();
    let credential = soft
        .do_registration(Url::parse(ORIGIN).unwrap(), ccr)
        .unwrap();
    let done = as_user(
        w,
        token,
        "POST",
        "/v1/me/passkeys/registration/finish",
        Some(json!({"challenge_id": start.body["challenge_id"], "credential": credential, "name": "Test key"})),
    )
    .await;
    assert_eq!(done.status, StatusCode::CREATED, "{:?}", done.body);
    done.body["session"]["token"].as_str().unwrap().to_owned()
}

/// Runs the second step; returns the replacement token.
async fn step_up(w: &World, token: &str, soft: &mut SoftPasskey) -> String {
    let start = as_user(w, token, "POST", "/v1/me/step-up/start", None).await;
    assert_eq!(start.status, StatusCode::OK, "{:?}", start.body);
    let rcr: RequestChallengeResponse =
        serde_json::from_value(start.body["options"].clone()).unwrap();
    let credential = soft
        .do_authentication(Url::parse(ORIGIN).unwrap(), rcr)
        .unwrap();
    let done = as_user(
        w,
        token,
        "POST",
        "/v1/me/step-up/finish",
        Some(json!({"challenge_id": start.body["challenge_id"], "credential": credential})),
    )
    .await;
    assert_eq!(done.status, StatusCode::OK, "{:?}", done.body);
    done.body["session"]["token"].as_str().unwrap().to_owned()
}

fn soft() -> SoftPasskey {
    SoftPasskey::new(true)
}

// --- passkey and second step -----------------------------------------------------------------

#[sqlx::test(migrations = "../../migrations")]
async fn admin_needs_a_passkey_and_a_fresh_second_step(pool: PgPool) {
    let w = world(&pool).await;
    let mut key = soft();
    let token = sign_in(&w, "admin-1").await;
    let ws = new_workspace(&w, &token).await;
    let body = json!({"name": "iPad", "device_key": device_key()});
    let path = format!("/v1/workspaces/{ws}/shared-devices");

    // No passkey: 403 step_up_required, enrollment first.
    let r = as_user(&w, &token, "POST", &path, Some(body.clone())).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    assert_eq!(r.body["code"], "step_up_required");
    assert_eq!(code(&r), "passkey_enrollment_required");

    // Registering counts as the second step.
    let token = register(&w, &token, &mut key).await;
    let r = as_user(&w, &token, "POST", &path, Some(body)).await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);

    // The list shows the passkey; the old token no longer works.
    let list = as_user(&w, &token, "GET", "/v1/me/passkeys", None).await;
    assert_eq!(list.body.as_array().unwrap().len(), 1);
    assert_eq!(list.body[0]["name"], "Test key");

    // Second step older than 15 minutes: refused again, a new check restores it.
    sqlx::query("UPDATE sessions SET step_up_at = now() - interval '16 minutes'")
        .execute(&pool)
        .await
        .unwrap();
    let again = json!({"name": "iPad 2", "device_key": device_key()});
    let r = as_user(&w, &token, "POST", &path, Some(again.clone())).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    assert_eq!(code(&r), "passkey_required");
    let token = step_up(&w, &token, &mut key).await;
    let r = as_user(&w, &token, "POST", &path, Some(again)).await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    let (counter,): (i64,) = sqlx::query_as("SELECT sign_count FROM passkeys")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(counter >= 1, "sign count is stored");
}

#[sqlx::test(migrations = "../../migrations")]
async fn broken_or_replayed_ceremonies_are_refused(pool: PgPool) {
    let w = world(&pool).await;
    let mut key = soft();
    let token = sign_in(&w, "admin-2").await;

    // Registration: replay of the same challenge and a credential of another challenge.
    let start = as_user(
        &w,
        &token,
        "POST",
        "/v1/me/passkeys/registration/start",
        None,
    )
    .await;
    let ccr: CreationChallengeResponse =
        serde_json::from_value(start.body["options"].clone()).unwrap();
    let credential = key
        .do_registration(Url::parse(ORIGIN).unwrap(), ccr)
        .unwrap();
    let finish = json!({"challenge_id": start.body["challenge_id"], "credential": credential});
    let ok = as_user(
        &w,
        &token,
        "POST",
        "/v1/me/passkeys/registration/finish",
        Some(finish.clone()),
    )
    .await;
    assert_eq!(ok.status, StatusCode::CREATED);
    let token = ok.body["session"]["token"].as_str().unwrap().to_owned();
    let replay = as_user(
        &w,
        &token,
        "POST",
        "/v1/me/passkeys/registration/finish",
        Some(finish),
    )
    .await;
    assert_eq!(replay.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(code(&replay), "challenge_invalid");

    // Verification: an answer to another challenge is refused and uses the challenge up.
    let first = as_user(&w, &token, "POST", "/v1/me/step-up/start", None).await;
    let second = as_user(&w, &token, "POST", "/v1/me/step-up/start", None).await;
    let rcr: RequestChallengeResponse =
        serde_json::from_value(second.body["options"].clone()).unwrap();
    let credential = key
        .do_authentication(Url::parse(ORIGIN).unwrap(), rcr)
        .unwrap();
    let body = json!({"challenge_id": first.body["challenge_id"], "credential": credential});
    let r = as_user(
        &w,
        &token,
        "POST",
        "/v1/me/step-up/finish",
        Some(body.clone()),
    )
    .await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(code(&r), "passkey_invalid");
    let r = as_user(&w, &token, "POST", "/v1/me/step-up/finish", Some(body)).await;
    assert_eq!(code(&r), "challenge_invalid");

    // Garbage credential.
    let start = as_user(&w, &token, "POST", "/v1/me/step-up/start", None).await;
    let r = as_user(
        &w,
        &token,
        "POST",
        "/v1/me/step-up/finish",
        Some(json!({"challenge_id": start.body["challenge_id"], "credential": {"x": 1}})),
    )
    .await;
    assert_eq!(code(&r), "credential_invalid");

    // A user without a passkey has nothing to verify.
    let other = sign_in(&w, "no-key").await;
    let r = as_user(&w, &other, "POST", "/v1/me/step-up/start", None).await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(code(&r), "no_passkey");
}

// --- shared device ---------------------------------------------------------------------------

struct Setup {
    ws: Uuid,
    admin: String,
    device_id: Uuid,
    key: String,
    member_id: Uuid,
}

/// Admin with a passkey, one device, and a PIN (123456) set by the admin.
async fn shared_setup(w: &World, pool: &PgPool, sub: &str) -> Setup {
    let mut soft = soft();
    let token = sign_in(w, sub).await;
    let ws = new_workspace(w, &token).await;
    let admin = register(w, &token, &mut soft).await;
    let key = device_key();
    let r = as_user(
        w,
        &admin,
        "POST",
        &format!("/v1/workspaces/{ws}/shared-devices"),
        Some(json!({"name": "Brewhouse iPad", "device_key": key, "idle_timeout_min": 5})),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    let device_id = r.body["id"].as_str().unwrap().parse().unwrap();
    let r = as_user(
        w,
        &admin,
        "PUT",
        &format!("/v1/workspaces/{ws}/me/pin"),
        Some(json!({"pin": "123456"})),
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);
    let (member_id,): (Uuid,) =
        sqlx::query_as("SELECT member_id FROM member_pins WHERE workspace_id = $1")
            .bind(ws)
            .fetch_one(pool)
            .await
            .unwrap();
    Setup {
        ws,
        admin,
        device_id,
        key,
        member_id,
    }
}

async fn switch(w: &World, s: &Setup, pin: &str) -> Reply {
    as_device(
        w,
        &s.key,
        "POST",
        &format!("/v1/shared-devices/{}/switch", s.device_id),
        Some(json!({"member_id": s.member_id, "pin": pin})),
    )
    .await
}

#[sqlx::test(migrations = "../../migrations")]
async fn pin_switch_lock_and_idle_timeout(pool: PgPool) {
    let w = world(&pool).await;
    let s = shared_setup(&w, &pool, "admin-3").await;

    // The PIN is stored as Argon2id.
    let (hash,): (String,) = sqlx::query_as("SELECT pin_hash FROM member_pins")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert!(hash.starts_with("$argon2id$") && !hash.contains("123456"));

    // Tiles list the member with a PIN.
    let tiles = as_device(
        &w,
        &s.key,
        "GET",
        &format!("/v1/shared-devices/{}/members", s.device_id),
        None,
    )
    .await;
    assert_eq!(tiles.status, StatusCode::OK, "{:?}", tiles.body);
    assert_eq!(tiles.body[0]["display_name"], "admin-3");

    // Switch: a device session with the member's permissions.
    let r = switch(&w, &s, "123456").await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    assert_eq!(r.body["session"]["client"], "shared_device");
    let user_token = r.body["session"]["token"].as_str().unwrap().to_owned();
    let me = as_user(&w, &user_token, "GET", "/v1/me/session", None).await;
    assert_eq!(me.status, StatusCode::OK, "{:?}", me.body);
    assert_eq!(me.body["session"]["client"], "shared_device");
    let (open,): (i64,) =
        sqlx::query_as("SELECT count(*) FROM device_sessions WHERE ended_at IS NULL")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(open, 1);

    // A device session cannot do the second step or set PINs.
    let r = as_user(&w, &user_token, "POST", "/v1/me/step-up/start", None).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = as_user(
        &w,
        &user_token,
        "PUT",
        &format!("/v1/workspaces/{}/me/pin", s.ws),
        Some(json!({"pin": "654321"})),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    // Idle lock: after the device's idle time the session is over (server side).
    sqlx::query("UPDATE sessions SET last_activity_at = now() - interval '6 minutes' WHERE client_kind = 'shared_device'")
        .execute(&pool)
        .await
        .unwrap();
    let me = as_user(&w, &user_token, "GET", "/v1/me/session", None).await;
    assert_eq!(me.status, StatusCode::UNAUTHORIZED);

    // Inside the idle time the session stays; locking ends it at once and closes the record.
    let r = switch(&w, &s, "123456").await;
    let user_token = r.body["session"]["token"].as_str().unwrap().to_owned();
    sqlx::query("UPDATE sessions SET last_activity_at = now() - interval '4 minutes' WHERE client_kind = 'shared_device' AND revoked_at IS NULL")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(
        as_user(&w, &user_token, "GET", "/v1/me/session", None)
            .await
            .status,
        StatusCode::OK
    );
    let lock = as_device(
        &w,
        &s.key,
        "POST",
        &format!("/v1/shared-devices/{}/lock", s.device_id),
        None,
    )
    .await;
    assert_eq!(lock.status, StatusCode::NO_CONTENT);
    assert_eq!(
        as_user(&w, &user_token, "GET", "/v1/me/session", None)
            .await
            .status,
        StatusCode::UNAUTHORIZED
    );
    let (open,): (i64,) =
        sqlx::query_as("SELECT count(*) FROM device_sessions WHERE ended_at IS NULL")
            .fetch_one(&pool)
            .await
            .unwrap();
    assert_eq!(open, 0);

    // A new switch closes the previous user's session.
    let first = switch(&w, &s, "123456").await;
    let first_token = first.body["session"]["token"].as_str().unwrap().to_owned();
    let second = switch(&w, &s, "123456").await;
    assert_eq!(second.status, StatusCode::OK);
    assert_eq!(
        as_user(&w, &first_token, "GET", "/v1/me/session", None)
            .await
            .status,
        StatusCode::UNAUTHORIZED
    );
}

#[sqlx::test(migrations = "../../migrations")]
async fn home_mode_closes_shared_device_sessions_and_keeps_the_device(pool: PgPool) {
    let w = world(&pool).await;
    let s = shared_setup(&w, &pool, "admin-mode").await;
    let r = switch(&w, &s, "123456").await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let device_token = r.body["session"]["token"].as_str().unwrap().to_owned();
    let path = format!("/v1/workspaces/{}/mode", s.ws);

    let set = async |token: &str, mode: &str| {
        let current = as_user(&w, &s.admin, "GET", &path, None).await;
        assert_eq!(current.body["shared_devices"], 1, "{:?}", current.body);
        let etag = format!("\"{}\"", current.body["version"]);
        let auth = format!("Bearer {token}");
        call(
            &w,
            "PUT",
            &path,
            &[("authorization", &auth), ("if-match", &etag)],
            Some(json!({"mode": mode})),
        )
        .await
    };

    // The user session on the shared device cannot change the mode.
    let r = set(&device_token, "home").await;
    assert_eq!(r.status, StatusCode::FORBIDDEN, "{:?}", r.body);

    let r = set(&s.admin, "home").await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let me = as_user(&w, &device_token, "GET", "/v1/me/session", None).await;
    assert_eq!(me.status, StatusCode::UNAUTHORIZED);
    let r = switch(&w, &s, "123456").await;
    assert_eq!(
        (r.status, r.body["code"].as_str().unwrap_or_default()),
        (StatusCode::FORBIDDEN, "module_disabled")
    );

    // Back in Business the same device and PIN work again.
    let r = set(&s.admin, "business").await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    assert_eq!(switch(&w, &s, "123456").await.status, StatusCode::OK);
}

/// The PIN opens a fresh session, but it proves less than a sign-in: a coworker at the device
/// must not change the account of the member with it.
#[sqlx::test(migrations = "../../migrations")]
async fn a_device_session_cannot_change_the_account(pool: PgPool) {
    let w = world(&pool).await;
    let s = shared_setup(&w, &pool, "admin-account").await;
    // A member without a passkey and without `users.manage`: for this user a sign-in in the last
    // ten minutes counts as the second step, so the PIN session looks fresh enough.
    sqlx::query("DELETE FROM passkeys")
        .execute(&pool)
        .await
        .unwrap();
    sqlx::query("DELETE FROM role_permissions WHERE permission = 'users.manage'")
        .execute(&pool)
        .await
        .unwrap();
    let user: Uuid = sqlx::query_scalar("SELECT user_id FROM workspace_members WHERE id = $1")
        .bind(s.member_id)
        .fetch_one(&pool)
        .await
        .unwrap();
    let second = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO user_identities (id, user_id, provider, subject) \
         VALUES ($1, $2, 'email', 'member@example.com')",
    )
    .bind(second)
    .bind(user)
    .execute(&pool)
    .await
    .unwrap();
    let r = switch(&w, &s, "123456").await;
    assert_eq!(r.status, StatusCode::OK, "{:?}", r.body);
    let device = r.body["session"]["token"].as_str().unwrap().to_owned();
    let own_id = r.body["session"]["id"].as_str().unwrap().to_owned();
    let admin_session: Uuid = sqlx::query_scalar(
        "SELECT id FROM sessions WHERE client_kind = 'ios' AND revoked_at IS NULL",
    )
    .fetch_one(&pool)
    .await
    .unwrap();

    let workspace = json!({"name": "Own", "mode": "home", "region": "us", "country": "US",
                           "time_zone": "America/New_York"});
    let link = json!({"provider": "email", "token": "x"});
    let refused = [
        ("POST", "/v1/me/identities".to_owned(), Some(link)),
        ("DELETE", format!("/v1/me/identities/{second}"), None),
        ("POST", "/v1/me/deletion".to_owned(), None),
        ("DELETE", "/v1/me/deletion".to_owned(), None),
        ("DELETE", "/v1/me/sessions".to_owned(), None),
        ("DELETE", format!("/v1/me/sessions/{admin_session}"), None),
        ("POST", "/v1/workspaces".to_owned(), Some(workspace)),
        (
            "PUT",
            format!("/v1/workspaces/{}/mcp", s.ws),
            Some(json!({"enabled": true})),
        ),
        ("GET", "/v1/me/connected-apps".to_owned(), None),
        ("GET", "/v1/me/oauth/requests/x".to_owned(), None),
    ];
    for (method, path, body) in refused {
        let r = as_user(&w, &device, method, &path, body).await;
        assert_eq!(
            r.status,
            StatusCode::FORBIDDEN,
            "{method} {path}: {:?}",
            r.body
        );
        // The consent endpoints refuse without a field code.
        if !path.contains("connected-apps") && !path.contains("oauth") {
            assert_eq!(code(&r), "shared_device_session", "{method} {path}");
        }
    }
    let kept: (i64, i64, i64) = sqlx::query_as(
        "SELECT (SELECT count(*) FROM user_identities), \
                (SELECT count(*) FROM account_deletion_requests), \
                (SELECT count(*) FROM sessions WHERE id = $1 AND revoked_at IS NULL)",
    )
    .bind(admin_session)
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(kept, (2, 0, 1));

    // The device session can close itself.
    let r = as_user(
        &w,
        &device,
        "DELETE",
        &format!("/v1/me/sessions/{own_id}"),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);

    // The same member on an own device passes the same second step.
    let r = as_user(
        &w,
        &s.admin,
        "DELETE",
        &format!("/v1/me/identities/{second}"),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);
}

#[sqlx::test(migrations = "../../migrations")]
async fn a_device_session_opens_only_the_workspace_of_the_device(pool: PgPool) {
    let w = world(&pool).await;
    let s = shared_setup(&w, &pool, "admin-scope").await;
    let other = new_workspace(&w, &s.admin).await;
    let r = switch(&w, &s, "123456").await;
    let device = r.body["session"]["token"].as_str().unwrap().to_owned();
    let listed = async |token: &str| -> Vec<String> {
        let me = as_user(&w, token, "GET", "/v1/me/session", None).await;
        assert_eq!(me.status, StatusCode::OK, "{:?}", me.body);
        me.body["workspaces"]
            .as_array()
            .unwrap()
            .iter()
            .map(|w| w["id"].as_str().unwrap().to_owned())
            .collect()
    };
    let read = async |token: &str, ws: Uuid| {
        as_user(
            &w,
            token,
            "GET",
            &format!("/v1/workspaces/{ws}/shared-devices"),
            None,
        )
        .await
        .status
    };

    assert_eq!(listed(&device).await, [s.ws.to_string()]);
    assert_eq!(listed(&s.admin).await.len(), 2);
    assert_eq!(read(&device, s.ws).await, StatusCode::OK);
    assert_eq!(read(&device, other).await, StatusCode::NOT_FOUND);
    assert_eq!(read(&s.admin, other).await, StatusCode::OK);
    // The workspace in a query, not in the path.
    let meta = as_user(
        &w,
        &device,
        "GET",
        &format!("/v1/meta?workspace_id={other}"),
        None,
    )
    .await;
    assert_eq!(meta.status, StatusCode::NOT_FOUND);

    // A PIN switch that raced with the change to Home: the session is open, the mode is Home.
    let mode = async |value: &str| {
        sqlx::query("UPDATE workspaces SET mode = $2 WHERE id = $1")
            .bind(s.ws)
            .bind(value)
            .execute(&pool)
            .await
            .unwrap();
    };
    mode("home").await;
    assert_eq!(read(&device, s.ws).await, StatusCode::NOT_FOUND);
    assert_eq!(listed(&device).await, Vec::<String>::new());
    mode("business").await;
    assert_eq!(read(&device, s.ws).await, StatusCode::OK);

    // The same for a race with the revocation of the device.
    sqlx::query("UPDATE shared_devices SET revoked_at = now()")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(read(&device, s.ws).await, StatusCode::NOT_FOUND);
    assert_eq!(read(&s.admin, s.ws).await, StatusCode::OK);
}

/// A one minute lock: requests each 20 seconds keep the session open.
#[sqlx::test(migrations = "../../migrations")]
async fn a_one_minute_lock_does_not_end_a_session_in_use(pool: PgPool) {
    let w = world(&pool).await;
    let s = shared_setup(&w, &pool, "admin-minute").await;
    sqlx::query("UPDATE shared_devices SET idle_timeout_min = 1")
        .execute(&pool)
        .await
        .unwrap();
    let r = switch(&w, &s, "123456").await;
    let token = r.body["session"]["token"].as_str().unwrap().to_owned();
    for _ in 0..4 {
        // 20 seconds go by.
        sqlx::query(
            "UPDATE sessions SET last_activity_at = last_activity_at - interval '20 seconds' \
             WHERE client_kind = 'shared_device'",
        )
        .execute(&pool)
        .await
        .unwrap();
        let me = as_user(&w, &token, "GET", "/v1/me/session", None).await;
        assert_eq!(me.status, StatusCode::OK, "{:?}", me.body);
    }
}

#[sqlx::test(migrations = "../../migrations")]
async fn pin_attempts_are_limited_and_the_member_is_locked(pool: PgPool) {
    let w = world(&pool).await;
    let s = shared_setup(&w, &pool, "admin-4").await;

    // Four wrong PINs: still 401; the correct one resets the counter.
    for _ in 0..4 {
        let r = switch(&w, &s, "000000").await;
        assert_eq!(r.status, StatusCode::UNAUTHORIZED);
        assert_eq!(code(&r), "pin_invalid");
    }
    assert_eq!(switch(&w, &s, "123456").await.status, StatusCode::OK);
    let (failed,): (i32,) = sqlx::query_as("SELECT failed_attempts FROM member_pins")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(failed, 0);

    // Five in a row lock the member for 15 minutes; even the right PIN is refused.
    for i in 0..5 {
        let r = switch(&w, &s, "000000").await;
        if i < 4 {
            assert_eq!(r.status, StatusCode::UNAUTHORIZED);
        } else {
            assert_eq!(r.status, StatusCode::TOO_MANY_REQUESTS);
            assert_eq!(code(&r), "pin_locked");
        }
    }
    let r = switch(&w, &s, "123456").await;
    assert_eq!(r.status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(code(&r), "pin_locked");
    let (minutes,): (f64,) = sqlx::query_as(
        "SELECT (extract(epoch FROM locked_until - now()) / 60)::float8 FROM member_pins",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(
        (14.0..=15.0).contains(&minutes),
        "locked for {minutes} minutes"
    );

    // After the lock the right PIN works again.
    sqlx::query("UPDATE member_pins SET locked_until = now() - interval '1 second'")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(switch(&w, &s, "123456").await.status, StatusCode::OK);

    // An administrator clears a PIN; until a new one is set the member has no tile.
    let r = as_user(
        &w,
        &s.admin,
        "DELETE",
        &format!("/v1/workspaces/{}/members/{}/pin", s.ws, s.member_id),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    let r = switch(&w, &s, "123456").await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    assert_eq!(code(&r), "pin_invalid");

    // Bad shapes are validation errors, not attempts.
    let r = switch(&w, &s, "12345").await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
}

#[sqlx::test(migrations = "../../migrations")]
async fn other_workspaces_cannot_see_or_use_the_device(pool: PgPool) {
    let w = world(&pool).await;
    let a = shared_setup(&w, &pool, "admin-a").await;
    let b = shared_setup(&w, &pool, "admin-b").await;

    // B's administrator addresses A's device through B's workspace: 404, and through A's: 404.
    let r = as_user(
        &w,
        &b.admin,
        "DELETE",
        &format!("/v1/workspaces/{}/shared-devices/{}", b.ws, a.device_id),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = as_user(
        &w,
        &b.admin,
        "DELETE",
        &format!("/v1/workspaces/{}/shared-devices/{}", a.ws, a.device_id),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = as_user(
        &w,
        &b.admin,
        "GET",
        &format!("/v1/workspaces/{}/shared-devices", a.ws),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let list = as_user(
        &w,
        &b.admin,
        "GET",
        &format!("/v1/workspaces/{}/shared-devices", b.ws),
        None,
    )
    .await;
    assert_eq!(list.body.as_array().unwrap().len(), 1);
    assert_eq!(list.body[0]["id"], json!(b.device_id));

    // Device keys: B's key on A's device is a 404, a wrong key is a 401.
    let r = as_device(
        &w,
        &b.key,
        "GET",
        &format!("/v1/shared-devices/{}/members", a.device_id),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = as_device(
        &w,
        &device_key(),
        "GET",
        &format!("/v1/shared-devices/{}/members", a.device_id),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    let r = call(
        &w,
        "GET",
        &format!("/v1/shared-devices/{}/members", a.device_id),
        &[],
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);

    // A member of A (switch on A's device) is no member of B: B's endpoints answer 404.
    let r = switch(&w, &a, "123456").await;
    let a_user = r.body["session"]["token"].as_str().unwrap().to_owned();
    let r = as_user(
        &w,
        &a_user,
        "GET",
        &format!("/v1/workspaces/{}/shared-devices", b.ws),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);

    // Tiles of each device show only their own workspace.
    let tiles = as_device(
        &w,
        &b.key,
        "GET",
        &format!("/v1/shared-devices/{}/members", b.device_id),
        None,
    )
    .await;
    assert_eq!(tiles.body.as_array().unwrap().len(), 1);
    assert_eq!(tiles.body[0]["display_name"], "admin-b");

    // Revoking A's device kills its key and its sessions.
    let r = as_user(
        &w,
        &a.admin,
        "DELETE",
        &format!("/v1/workspaces/{}/shared-devices/{}", a.ws, a.device_id),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT);
    assert_eq!(
        as_user(&w, &a_user, "GET", "/v1/me/session", None)
            .await
            .status,
        StatusCode::UNAUTHORIZED
    );
    let r = as_device(
        &w,
        &a.key,
        "GET",
        &format!("/v1/shared-devices/{}/members", a.device_id),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
}

#[sqlx::test(migrations = "../../migrations")]
async fn key_rotation_needs_the_second_step_and_ends_the_old_key(pool: PgPool) {
    let w = world(&pool).await;
    let s = shared_setup(&w, &pool, "admin-5").await;
    let path = format!(
        "/v1/workspaces/{}/shared-devices/{}/rotate-key",
        s.ws, s.device_id
    );
    let new_key = device_key();
    sqlx::query("UPDATE sessions SET step_up_at = now() - interval '20 minutes'")
        .execute(&pool)
        .await
        .unwrap();
    let r = as_user(
        &w,
        &s.admin,
        "POST",
        &path,
        Some(json!({"device_key": new_key})),
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    assert_eq!(r.body["code"], "step_up_required");
    sqlx::query("UPDATE sessions SET step_up_at = now()")
        .execute(&pool)
        .await
        .unwrap();
    // The session cache is off (no Redis), so the database change is seen at once.
    let r = as_user(
        &w,
        &s.admin,
        "POST",
        &path,
        Some(json!({"device_key": new_key})),
    )
    .await;
    assert_eq!(r.status, StatusCode::NO_CONTENT, "{:?}", r.body);
    let r = as_device(
        &w,
        &s.key,
        "GET",
        &format!("/v1/shared-devices/{}/members", s.device_id),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    let r = as_device(
        &w,
        &new_key,
        "GET",
        &format!("/v1/shared-devices/{}/members", s.device_id),
        None,
    )
    .await;
    assert_eq!(r.status, StatusCode::OK);
}

#[sqlx::test(migrations = "../../migrations")]
async fn role_creation_and_copy_require_real_passkey(pool: PgPool) {
    let w = world(&pool).await;
    let mut key = soft();
    let token = sign_in(&w, "access-admin").await;
    let ws = new_workspace(&w, &token).await;
    let base = format!("/v1/workspaces/{ws}/roles");
    let role: Uuid = sqlx::query_scalar(
        "SELECT id FROM roles WHERE workspace_id = $1 AND template_key = 'operator'",
    )
    .bind(ws)
    .fetch_one(&pool)
    .await
    .unwrap();
    let cases = [
        (base.clone(), json!({"name": "New role", "permissions": []})),
        (format!("{base}/{role}/copy"), json!({"name": "New copy"})),
    ];
    for (path, body) in &cases {
        let r = as_user(&w, &token, "POST", path, Some(body.clone())).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{:?}", r.body);
        assert_eq!(r.body["code"], "step_up_required");
        assert_eq!(code(&r), "passkey_enrollment_required");
    }
    let mut token = register(&w, &token, &mut key).await;
    for (path, body) in cases {
        sqlx::query("UPDATE sessions SET step_up_at = now() - interval '16 minutes'")
            .execute(&pool)
            .await
            .unwrap();
        let r = as_user(&w, &token, "POST", &path, Some(body.clone())).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{:?}", r.body);
        assert_eq!(code(&r), "passkey_required");
        token = step_up(&w, &token, &mut key).await;
        let r = as_user(&w, &token, "POST", &path, Some(body)).await;
        assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    }
}
