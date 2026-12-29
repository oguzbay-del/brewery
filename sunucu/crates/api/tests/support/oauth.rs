//! OAuth and sign-in helpers shared by `tests/oauth.rs` and `tests/mcp.rs`.

use super::{Reply, send};

use api::auth::tokens::hex;
use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header},
};
use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use fake_oidc::{MintSpec, Provider, Running};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use url::Url;
use uuid::Uuid;

pub const APPLE_AUD: &str = "com.example.brewery";
pub const API_RESOURCE: &str = "https://api.gristora.com/v1";
pub const MCP_RESOURCE: &str = "https://api.gristora.com/mcp";
pub const REDIRECT: &str = "https://agent.example/cb";
pub const VERIFIER: &str = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";

/// The two parts of a test world that the helpers read: the API router and the fake OIDC
/// provider. Each test file keeps its own world struct and implements this trait for it.
pub trait TestWorld {
    fn app(&self) -> &Router;
    fn oidc(&self) -> &Running;
}

pub async fn call<W: TestWorld>(
    w: &W,
    method: &str,
    path: &str,
    token: Option<&str>,
    body: Option<Value>,
) -> Reply {
    let mut b = Request::builder()
        .method(method)
        .uri(path)
        .header("x-forwarded-for", Uuid::new_v4().to_string());
    if let Some(token) = token {
        b = b.header(header::AUTHORIZATION, format!("Bearer {token}"));
    }
    if method == "POST" {
        b = b.header("idempotency-key", Uuid::new_v4().to_string());
    }
    let req = match body {
        Some(value) => b
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(value.to_string()))
            .unwrap(),
        None => b.body(Body::empty()).unwrap(),
    };
    send(w.app(), req).await
}

pub async fn form<W: TestWorld>(w: &W, path: &str, pairs: &[(&str, &str)]) -> Reply {
    let body = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs(pairs)
        .finish();
    let req = Request::builder()
        .method("POST")
        .uri(path)
        .header("x-forwarded-for", Uuid::new_v4().to_string())
        .header(header::CONTENT_TYPE, "application/x-www-form-urlencoded")
        .body(Body::from(body))
        .unwrap();
    send(w.app(), req).await
}

pub async fn get_plain<W: TestWorld>(w: &W, path_and_query: &str) -> Reply {
    let req = Request::builder()
        .method("GET")
        .uri(path_and_query)
        .header("x-forwarded-for", Uuid::new_v4().to_string())
        .body(Body::empty())
        .unwrap();
    send(w.app(), req).await
}

pub async fn sign_in<W: TestWorld>(w: &W, subject: &str) -> String {
    let nonce = call(w, "POST", "/v1/auth/nonce", None, None).await.body["nonce"]
        .as_str()
        .unwrap()
        .to_owned();
    let id_token = w.oidc().oidc.mint(
        Provider::Apple,
        &MintSpec {
            sub: subject.to_owned(),
            aud: APPLE_AUD.to_owned(),
            nonce: Some(hex(&Sha256::digest(nonce.as_bytes()))),
            ..MintSpec::default()
        },
    );
    let reply = call(
        w,
        "POST",
        "/v1/auth/apple",
        None,
        Some(
            json!({"id_token": id_token, "nonce": nonce, "client": "ios", "display_name": subject}),
        ),
    )
    .await;
    assert_eq!(reply.status, StatusCode::OK, "{:?}", reply.body);
    reply.body["session"]["token"].as_str().unwrap().to_owned()
}

pub async fn new_workspace<W: TestWorld>(w: &W, session: &str, mode: &str) -> Uuid {
    let reply = call(
        w,
        "POST",
        "/v1/workspaces",
        Some(session),
        Some(
            json!({"name": "Brewery", "mode": mode, "region": "us", "country": "US",
                    "time_zone": "America/New_York"}),
        ),
    )
    .await;
    assert_eq!(reply.status, StatusCode::CREATED, "{:?}", reply.body);
    reply.body["id"].as_str().unwrap().parse().unwrap()
}

fn challenge() -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(VERIFIER.as_bytes()))
}

pub async fn register<W: TestWorld>(w: &W) -> String {
    let r = call(
        w,
        "POST",
        "/register",
        None,
        Some(
            json!({"client_name": "Test Agent", "redirect_uris": [REDIRECT],
                    "token_endpoint_auth_method": "none"}),
        ),
    )
    .await;
    assert_eq!(r.status, StatusCode::CREATED, "{:?}", r.body);
    r.body["client_id"].as_str().unwrap().to_owned()
}

pub fn authorize_query(client: &str, scope: &str, resource: &str, method: &str) -> String {
    let q = url::form_urlencoded::Serializer::new(String::new())
        .extend_pairs([
            ("response_type", "code"),
            ("client_id", client),
            ("redirect_uri", REDIRECT),
            ("scope", scope),
            ("state", "st-1"),
            ("code_challenge", challenge().as_str()),
            ("code_challenge_method", method),
            ("resource", resource),
        ])
        .finish();
    format!("/authorize?{q}")
}

pub fn query_of(location: &str, name: &str) -> Option<String> {
    Url::parse(location)
        .unwrap()
        .query_pairs()
        .find(|(k, _)| k == name)
        .map(|(_, v)| v.into_owned())
}

pub fn location(r: &Reply) -> String {
    r.header("location").to_owned()
}

/// Runs `/authorize` and returns the consent request id.
pub async fn start<W: TestWorld>(w: &W, client: &str, scope: &str, resource: &str) -> String {
    let r = get_plain(w, &authorize_query(client, scope, resource, "S256")).await;
    assert!(r.status.is_redirection(), "{:?} {:?}", r.status, r.body);
    let loc = location(&r);
    assert!(
        loc.starts_with("https://app.example.com/oauth/consent"),
        "{loc}"
    );
    query_of(&loc, "request").unwrap()
}

pub async fn approve<W: TestWorld>(
    w: &W,
    session: &str,
    request: &str,
    ws: Uuid,
    scopes: Option<Vec<&str>>,
) -> Reply {
    let mut body = json!({"decision": "approve", "workspace_id": ws});
    if let Some(s) = scopes {
        body["scopes"] = json!(s);
    }
    call(
        w,
        "POST",
        &format!("/v1/me/oauth/requests/{request}/decision"),
        Some(session),
        Some(body),
    )
    .await
}

pub async fn exchange<W: TestWorld>(w: &W, client: &str, code: &str, verifier: &str) -> Reply {
    form(
        w,
        "/token",
        &[
            ("grant_type", "authorization_code"),
            ("client_id", client),
            ("code", code),
            ("redirect_uri", REDIRECT),
            ("code_verifier", verifier),
        ],
    )
    .await
}

pub struct Tokens {
    pub client: String,
    pub access: String,
    pub refresh: String,
}

/// The full flow with a fresh dynamic client.
pub async fn connect<W: TestWorld>(
    w: &W,
    session: &str,
    ws: Uuid,
    scope: &str,
    resource: &str,
) -> Tokens {
    let client = register(w).await;
    let request = start(w, &client, scope, resource).await;
    let decision = approve(w, session, &request, ws, None).await;
    assert_eq!(decision.status, StatusCode::OK, "{:?}", decision.body);
    let to = decision.body["redirect_to"].as_str().unwrap().to_owned();
    assert_eq!(query_of(&to, "state").as_deref(), Some("st-1"));
    assert_eq!(
        query_of(&to, "iss").as_deref(),
        Some("https://auth.gristora.com")
    );
    let code = query_of(&to, "code").unwrap();
    let t = exchange(w, &client, &code, VERIFIER).await;
    assert_eq!(t.status, StatusCode::OK, "{:?}", t.body);
    assert_eq!(t.body["token_type"], "Bearer");
    assert_eq!(t.body["expires_in"], 3600);
    Tokens {
        client,
        access: t.body["access_token"].as_str().unwrap().to_owned(),
        refresh: t.body["refresh_token"].as_str().unwrap().to_owned(),
    }
}
