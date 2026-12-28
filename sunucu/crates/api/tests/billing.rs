//! Billing endpoints (B3): `GET /v1/billing`, checkout and portal against a fake Paddle API.
//! Needs PostgreSQL.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod support;

use std::sync::{Arc, Mutex};

use api::{billing_api::PaddleApi, redis_client::Redis};
use axum::{Json, Router, body::Body, extract::Path, http::StatusCode, routing::post};
use serde_json::{Value, json};
use sqlx::PgPool;
use support::{FakeAuth, config, insert_user, insert_workspace, json_post, req, send, state_with};
use uuid::Uuid;

type Seen = Arc<Mutex<Vec<(String, Value)>>>;

/// A fake Paddle API in the test process. Returns its base address and the requests it saw.
async fn fake_paddle() -> (String, Seen) {
    let seen: Seen = Arc::default();
    let log = seen.clone();
    let log2 = seen.clone();
    let router = Router::new()
        .route(
            "/transactions",
            post(move |Json(body): Json<Value>| async move {
                log.lock().unwrap().push(("transactions".to_owned(), body));
                Json(json!({"data": {"checkout": {"url": "https://checkout.example/pay?_ptxn=txn_1"}}}))
            }),
        )
        .route(
            "/customers/{id}/portal-sessions",
            post(move |Path(id): Path<String>, Json(body): Json<Value>| async move {
                log2.lock().unwrap().push((format!("portal:{id}"), body));
                Json(json!({"data": {"urls": {"general": {"overview": "https://portal.example/s1"}}}}))
            }),
        );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move {
        axum::serve(listener, router).await.unwrap();
    });
    (base, seen)
}

/// Serves a test router on a free local port and returns its base address.
async fn serve(router: Router) -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move {
        axum::serve(listener, router).await.unwrap();
    });
    base
}

/// A fake Paddle API that fails checkout with HTTP 500.
async fn fake_paddle_error() -> String {
    serve(Router::new().route(
        "/transactions",
        post(|| async { (StatusCode::INTERNAL_SERVER_ERROR, "paddle error") }),
    ))
    .await
}

/// A fake Paddle API that answers checkout with HTTP 200 and a plain text body.
async fn fake_paddle_text() -> String {
    serve(Router::new().route(
        "/transactions",
        post(|| async { (StatusCode::OK, "not json") }),
    ))
    .await
}

/// A fake Paddle API that answers checkout with JSON but no checkout address.
async fn fake_paddle_without_url() -> String {
    serve(Router::new().route(
        "/transactions",
        post(|| async { Json(json!({"data": {}})) }),
    ))
    .await
}

/// A fake Paddle API that fails the customer portal with HTTP 500.
async fn fake_paddle_portal_error() -> String {
    serve(Router::new().route(
        "/customers/{id}/portal-sessions",
        post(|| async { (StatusCode::INTERNAL_SERVER_ERROR, "paddle error") }),
    ))
    .await
}

struct World {
    pool: PgPool,
    app: Router,
    ws: Uuid,
    user: Uuid,
    auth: Arc<FakeAuth>,
    seen: Seen,
}

async fn world(pool: PgPool, configured: bool, permissions: &[&str]) -> World {
    let (ws, user) = (Uuid::now_v7(), Uuid::now_v7());
    insert_workspace(&pool, ws).await;
    insert_user(&pool, user).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(user, ws, permissions);
    let mut state = state_with(
        &pool,
        Redis::disabled(),
        auth.clone(),
        config("postgres://unused"),
    )
    .await;
    let (base, seen) = fake_paddle().await;
    if configured {
        state = state.with_paddle(PaddleApi::new(&base, "key", "pri_home", "pri_business"));
    }
    World {
        app: api::build(state, Router::new()),
        pool,
        ws,
        user,
        auth,
        seen,
    }
}

async fn world_with_base(pool: PgPool, base: &str, permissions: &[&str]) -> World {
    let (ws, user) = (Uuid::now_v7(), Uuid::now_v7());
    insert_workspace(&pool, ws).await;
    insert_user(&pool, user).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(user, ws, permissions);
    let state = state_with(
        &pool,
        Redis::disabled(),
        auth.clone(),
        config("postgres://unused"),
    )
    .await
    .with_paddle(PaddleApi::new(base, "key", "pri_home", "pri_business"));
    World {
        app: api::build(state, Router::new()),
        pool,
        ws,
        user,
        auth,
        seen: Arc::default(),
    }
}

async fn add_subscription(w: &World, source: &str, customer: Option<&str>) {
    sqlx::query(
        "INSERT INTO subscriptions (id, workspace_id, source, external_id, product_key, status,
                                    period_ends_at, paddle_customer_id)
         VALUES ($1, $2, $3, $4, 'home', 'active', now() + interval '20 days', $5)",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(source)
    .bind(format!("ext-{}", Uuid::now_v7()))
    .bind(customer)
    .execute(&w.pool)
    .await
    .unwrap();
}

async fn subscription_count(w: &World) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM subscriptions WHERE workspace_id = $1")
        .bind(w.ws)
        .fetch_one(&w.pool)
        .await
        .unwrap()
}

async fn post_json(w: &World, path: &str, body: &Value) -> support::Reply {
    send(&w.app, json_post(path, w.user, None, body)).await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn get_shows_state_and_live_source(pool: PgPool) {
    let w = world(pool, true, &[]).await;
    let path = format!("/v1/billing?workspace_id={}", w.ws);
    let get = || async {
        send(
            &w.app,
            req("GET", &path, Some(w.user)).body(Body::empty()).unwrap(),
        )
        .await
    };
    let r = get().await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["subscription"]["access_source"], "trial");
    assert_eq!(r.body["active_source"], Value::Null);
    assert_eq!(r.body["web_billing_available"], true);
    assert_eq!(r.body["paddle_client_token"], Value::Null);

    add_subscription(&w, "web", Some("ctm_1")).await;
    assert_eq!(get().await.body["active_source"], "web");

    // A workspace of another account is not visible; no sign-in is refused.
    let other = format!("/v1/billing?workspace_id={}", Uuid::now_v7());
    let r = send(
        &w.app,
        req("GET", &other, Some(w.user))
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = send(&w.app, req("GET", &path, None).body(Body::empty()).unwrap()).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn checkout_returns_the_provider_address(pool: PgPool) {
    let w = world(pool, true, &["billing.manage"]).await;
    let body = json!({"workspace_id": w.ws, "plan": "business", "seats": 4});
    let r = post_json(&w, "/v1/billing/checkout", &body).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(
        r.body["checkout_url"],
        "https://checkout.example/pay?_ptxn=txn_1"
    );
    let seen = w.seen.lock().unwrap();
    let (kind, sent) = &seen[0];
    assert_eq!(kind, "transactions");
    assert_eq!(sent["items"][0]["price_id"], "pri_business");
    assert_eq!(sent["items"][0]["quantity"], 4);
    assert_eq!(sent["custom_data"]["workspace_id"], w.ws.to_string());
}

async fn post_keyed(w: &World, path: &str, body: &Value, key: &str) -> support::Reply {
    let mut r = json_post(path, w.user, None, body);
    r.headers_mut()
        .insert("idempotency-key", key.parse().unwrap());
    send(&w.app, r).await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn billing_posts_replay_the_answer_of_a_key(pool: PgPool) {
    let w = world(pool, true, &["billing.manage"]).await;
    let body = json!({"workspace_id": w.ws, "plan": "home"});

    let first = post_keyed(&w, "/v1/billing/checkout", &body, "k-checkout").await;
    let again = post_keyed(&w, "/v1/billing/checkout", &body, "k-checkout").await;
    assert_eq!(first.status, StatusCode::OK, "{}", first.body);
    assert_eq!(again.status, StatusCode::OK);
    assert_eq!(again.body, first.body);
    assert_eq!(again.header("idempotent-replayed"), "true");
    assert_eq!(w.seen.lock().unwrap().len(), 1, "one call to the provider");

    // The same key with another request is refused, also on the other billing routes.
    let other = json!({"workspace_id": w.ws, "plan": "business"});
    for (path, body) in [
        ("/v1/billing/checkout", other),
        (
            "/v1/billing/apple/sync",
            json!({"workspace_id": w.ws, "signed_transaction": "a.b.c"}),
        ),
    ] {
        let r = post_keyed(&w, path, &body, "k-checkout").await;
        assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{path}");
        assert_eq!(r.body["code"], "idempotency_mismatch", "{path}");
    }

    add_subscription(&w, "web", Some("ctm_9")).await;
    let portal = json!({"workspace_id": w.ws});
    // The portal has no replay: each request gets a new session, also with a used key.
    for key in ["k-portal", "k-portal", "k-checkout"] {
        let r = post_keyed(&w, "/v1/billing/portal", &portal, key).await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.body);
        assert_eq!(r.header("idempotent-replayed"), "");
    }
    assert_eq!(w.seen.lock().unwrap().len(), 4);

    // A refused request releases its key; a client without a key continues to work.
    let refused = post_keyed(&w, "/v1/billing/checkout", &body, "k-refused").await;
    assert_eq!(refused.status, StatusCode::CONFLICT);
    let keys: i64 = sqlx::query_scalar("SELECT count(*) FROM idempotency_keys WHERE key = $1")
        .bind("k-refused")
        .fetch_one(&w.pool)
        .await
        .unwrap();
    assert_eq!(keys, 0);
    let r = post_json(&w, "/v1/billing/portal", &portal).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(w.seen.lock().unwrap().len(), 5);
}

/// A stored answer is not given to a caller who lost `billing.manage` or the membership.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_replay_needs_the_permission_of_today(pool: PgPool) {
    let w = world(pool, true, &["billing.manage"]).await;
    let body = json!({"workspace_id": w.ws, "plan": "home"});
    let first = post_keyed(&w, "/v1/billing/checkout", &body, "k-lost").await;
    assert_eq!(first.status, StatusCode::OK, "{}", first.body);

    w.auth.add(w.user, w.ws, &[]);
    let again = post_keyed(&w, "/v1/billing/checkout", &body, "k-lost").await;
    assert_eq!(again.status, StatusCode::FORBIDDEN, "{}", again.body);
    assert_eq!(again.header("idempotent-replayed"), "");
    assert_eq!(w.seen.lock().unwrap().len(), 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn checkout_rules(pool: PgPool) {
    let w = world(pool, true, &["billing.manage"]).await;
    let ok = json!({"workspace_id": w.ws, "plan": "home"});
    let code = |r: &support::Reply| {
        (
            r.status.as_u16(),
            r.body["code"].as_str().unwrap_or_default().to_owned(),
            r.body["errors"][0]["code"]
                .as_str()
                .unwrap_or_default()
                .to_owned(),
        )
    };

    let bad_plan = post_json(
        &w,
        "/v1/billing/checkout",
        &json!({"workspace_id": w.ws, "plan": "gold"}),
    )
    .await;
    assert_eq!(code(&bad_plan).0, 422);
    let bad_seats = post_json(
        &w,
        "/v1/billing/checkout",
        &json!({"workspace_id": w.ws, "plan": "home", "seats": 0}),
    )
    .await;
    assert_eq!(code(&bad_seats).0, 422);

    // iOS clients buy with StoreKit.
    let mut ios = json_post("/v1/billing/checkout", w.user, None, &ok);
    ios.headers_mut()
        .insert("x-app-version", "ios/1.0.0+1".parse().unwrap());
    let r = send(&w.app, ios).await;
    assert_eq!(
        code(&r),
        (409, "conflict".to_owned(), "web_only".to_owned())
    );

    // The other source is live.
    add_subscription(&w, "app_store", None).await;
    let r = post_json(&w, "/v1/billing/checkout", &ok).await;
    assert_eq!(
        code(&r),
        (409, "conflict".to_owned(), "other_source_active".to_owned())
    );
    assert!(w.seen.lock().unwrap().is_empty(), "no call to the provider");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn checkout_and_portal_need_permission_and_configuration(pool: PgPool) {
    // No permission.
    let w = world(pool.clone(), true, &[]).await;
    let ok = json!({"workspace_id": w.ws, "plan": "home"});
    assert_eq!(
        post_json(&w, "/v1/billing/checkout", &ok).await.status,
        StatusCode::FORBIDDEN
    );
    assert_eq!(
        post_json(&w, "/v1/billing/portal", &json!({"workspace_id": w.ws}))
            .await
            .status,
        StatusCode::FORBIDDEN
    );
    // No Paddle settings.
    let w = world(pool, false, &["billing.manage"]).await;
    let ok = json!({"workspace_id": w.ws, "plan": "home"});
    let r = post_json(&w, "/v1/billing/checkout", &ok).await;
    assert_eq!(
        (r.status, r.body["code"].as_str()),
        (StatusCode::SERVICE_UNAVAILABLE, Some("billing_unavailable"))
    );
    let r = post_json(&w, "/v1/billing/portal", &json!({"workspace_id": w.ws})).await;
    assert_eq!(r.body["code"], "billing_unavailable");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn portal_uses_the_customer_of_the_web_subscription(pool: PgPool) {
    let w = world(pool, true, &["billing.manage"]).await;
    let body = json!({"workspace_id": w.ws});

    // No web subscription yet.
    let r = post_json(&w, "/v1/billing/portal", &body).await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.body["errors"][0]["code"], "no_web_subscription");

    add_subscription(&w, "web", Some("ctm_77")).await;
    let r = post_json(&w, "/v1/billing/portal", &body).await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.body["portal_url"], "https://portal.example/s1");
    assert_eq!(w.seen.lock().unwrap()[0].0, "portal:ctm_77");
}

/// A world where the `StoreKit` sync is on (the real Apple root: only failure paths are tested
/// here; the success path is in `crates/ingest/tests/apple_sync.rs`).
async fn apple_world(pool: PgPool, permissions: &[&str]) -> World {
    let w = world(pool, true, permissions).await;
    let settings = billing::apple_sync::AppleSyncSettings::from_lookup(|n| match n {
        "APPLE_BUNDLE_ID" => Some("app.demleme".to_owned()),
        _ => None,
    })
    .unwrap()
    .unwrap();
    let auth = Arc::new(FakeAuth::default());
    auth.add(w.user, w.ws, permissions);
    let state = state_with(
        &w.pool,
        Redis::disabled(),
        auth,
        config("postgres://unused"),
    )
    .await
    .with_apple_sync(settings);
    World {
        app: api::build(state, Router::new()),
        ..w
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn apple_sync_rules(pool: PgPool) {
    let body = |ws: Uuid| json!({"workspace_id": ws, "signed_transaction": "not.a.jws"});

    // No permission.
    let w = apple_world(pool.clone(), &[]).await;
    let r = post_json(&w, "/v1/billing/apple/sync", &body(w.ws)).await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);

    // A bad transaction is a validation error, and nothing is stored.
    let w = apple_world(pool.clone(), &["billing.manage"]).await;
    let r = post_json(&w, "/v1/billing/apple/sync", &body(w.ws)).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(r.body["errors"][0]["code"], "invalid_transaction");
    let stored: i64 = sqlx::query_scalar("SELECT count(*) FROM external_events")
        .fetch_one(&w.pool)
        .await
        .unwrap();
    assert_eq!(stored, 0);

    // No settings: 503.
    let w = world(pool, true, &["billing.manage"]).await;
    let r = post_json(&w, "/v1/billing/apple/sync", &body(w.ws)).await;
    assert_eq!(
        (r.status, r.body["code"].as_str()),
        (StatusCode::SERVICE_UNAVAILABLE, Some("billing_unavailable"))
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn portal_refuses_when_the_app_store_is_live(pool: PgPool) {
    let w = world(pool, true, &["billing.manage"]).await;
    add_subscription(&w, "app_store", None).await;
    let r = post_json(&w, "/v1/billing/portal", &json!({"workspace_id": w.ws})).await;
    assert_eq!(r.status, StatusCode::CONFLICT);
    assert_eq!(r.body["errors"][0]["code"], "other_source_active");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn checkout_fails_closed_when_paddle_returns_an_error(pool: PgPool) {
    let base = fake_paddle_error().await;
    let w = world_with_base(pool, &base, &["billing.manage"]).await;
    let r = post_json(
        &w,
        "/v1/billing/checkout",
        &json!({"workspace_id": w.ws, "plan": "home"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(r.body["code"], "billing_unavailable");
    assert_eq!(subscription_count(&w).await, 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn checkout_fails_closed_when_paddle_answers_no_json(pool: PgPool) {
    let base = fake_paddle_text().await;
    let w = world_with_base(pool, &base, &["billing.manage"]).await;
    let r = post_json(
        &w,
        "/v1/billing/checkout",
        &json!({"workspace_id": w.ws, "plan": "home"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(r.body["code"], "billing_unavailable");
    assert_eq!(subscription_count(&w).await, 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn checkout_fails_closed_when_paddle_answer_has_no_url(pool: PgPool) {
    let base = fake_paddle_without_url().await;
    let w = world_with_base(pool, &base, &["billing.manage"]).await;
    let r = post_json(
        &w,
        "/v1/billing/checkout",
        &json!({"workspace_id": w.ws, "plan": "home"}),
    )
    .await;
    assert_eq!(r.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(r.body["code"], "billing_unavailable");
    assert_eq!(subscription_count(&w).await, 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn portal_fails_closed_when_paddle_is_unreachable(pool: PgPool) {
    let w = world_with_base(pool, "http://127.0.0.1:1", &["billing.manage"]).await;
    add_subscription(&w, "web", Some("ctm_1")).await;
    let before_rows = sqlx::query_scalar::<_, Value>(
        "SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.id), '[]'::jsonb)
         FROM subscriptions s WHERE workspace_id = $1",
    )
    .bind(w.ws)
    .fetch_one(&w.pool)
    .await
    .unwrap();
    let before_count = subscription_count(&w).await;
    let r = post_json(&w, "/v1/billing/portal", &json!({"workspace_id": w.ws})).await;
    assert_eq!(r.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(r.body["code"], "billing_unavailable");
    assert_eq!(subscription_count(&w).await, before_count);
    let after_rows = sqlx::query_scalar::<_, Value>(
        "SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.id), '[]'::jsonb)
         FROM subscriptions s WHERE workspace_id = $1",
    )
    .bind(w.ws)
    .fetch_one(&w.pool)
    .await
    .unwrap();
    assert_eq!(after_rows, before_rows);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn portal_fails_closed_when_paddle_returns_an_error(pool: PgPool) {
    let base = fake_paddle_portal_error().await;
    let w = world_with_base(pool, &base, &["billing.manage"]).await;
    add_subscription(&w, "web", Some("ctm_1")).await;
    let before_rows = sqlx::query_scalar::<_, Value>(
        "SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.id), '[]'::jsonb)
         FROM subscriptions s WHERE workspace_id = $1",
    )
    .bind(w.ws)
    .fetch_one(&w.pool)
    .await
    .unwrap();
    let before_count = subscription_count(&w).await;
    let r = post_json(&w, "/v1/billing/portal", &json!({"workspace_id": w.ws})).await;
    assert_eq!(r.status, StatusCode::SERVICE_UNAVAILABLE);
    assert_eq!(r.body["code"], "billing_unavailable");
    assert_eq!(subscription_count(&w).await, before_count);
    let after_rows = sqlx::query_scalar::<_, Value>(
        "SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.id), '[]'::jsonb)
         FROM subscriptions s WHERE workspace_id = $1",
    )
    .bind(w.ws)
    .fetch_one(&w.pool)
    .await
    .unwrap();
    assert_eq!(after_rows, before_rows);
}

/// The workspace of the signed transaction in `fixtures/`.
const FIXTURE_WORKSPACE: Uuid = Uuid::from_u128(0x0192_f1c0_7a3b_7000_8000_0000_0000_b0b0);

/// The sync path with a signed, live transaction. The chain is a test root (`fixtures/`, made
/// once with the test PKI of `ingest`; the transaction expires in 2100).
async fn signed_sync_world(pool: PgPool) -> World {
    let ws = FIXTURE_WORKSPACE;
    let user = Uuid::now_v7();
    insert_workspace(&pool, ws).await;
    insert_user(&pool, user).await;
    let auth = Arc::new(FakeAuth::default());
    auth.add(user, ws, &["billing.manage"]);
    let hex = include_str!("fixtures/apple_root.hex").trim();
    let root: Vec<u8> = (0..hex.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&hex[i..i + 2], 16).unwrap())
        .collect();
    let settings = billing::apple_sync::AppleSyncSettings {
        verifier: billing::jws::JwsVerifier::with_roots(vec![root], true),
        bundle_id: "app.demleme".to_owned(),
        environment: "Production".to_owned(),
        product_ids: Vec::new(),
        plans: std::collections::HashMap::new(),
    };
    let state = state_with(
        &pool,
        Redis::disabled(),
        auth.clone(),
        config("postgres://unused"),
    )
    .await
    .with_apple_sync(settings);
    World {
        app: api::build(state, Router::new()),
        pool,
        ws,
        user,
        auth,
        seen: Arc::default(),
    }
}

/// A live web subscription refuses a paid App Store transaction.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_live_web_source_refuses_a_paid_sync(pool: PgPool) {
    let w = signed_sync_world(pool).await;
    add_subscription(&w, "web", Some("ctm_1")).await;
    let body = json!({"workspace_id": w.ws,
        "signed_transaction": include_str!("fixtures/apple_live_transaction.jws").trim()});
    let r = post_json(&w, "/v1/billing/apple/sync", &body).await;
    assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
    assert_eq!(r.body["errors"][0]["code"], "other_source_active");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_refused_sync_opens_one_support_request(pool: PgPool) {
    let other = Uuid::now_v7();
    insert_workspace(&pool, other).await;
    sqlx::query(
        "INSERT INTO subscriptions (id, workspace_id, source, external_id, product_key, status,
                                    period_ends_at)
         VALUES ($1, $2, 'app_store', '1000000000001', 'home.monthly', 'active',
                 now() + interval '20 days')",
    )
    .bind(Uuid::now_v7())
    .bind(other)
    .execute(&pool)
    .await
    .unwrap();
    let w = signed_sync_world(pool).await;
    let body = json!({"workspace_id": w.ws,
        "signed_transaction": include_str!("fixtures/apple_live_transaction.jws").trim()});
    for _ in 0..2 {
        let r = post_json(&w, "/v1/billing/apple/sync", &body).await;
        assert_eq!(r.status, StatusCode::CONFLICT, "{}", r.body);
        assert_eq!(
            r.body["errors"][0]["code"],
            "subscription_in_other_workspace"
        );
    }
    let requests: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM support_requests WHERE workspace_id = $1
         AND diagnostics ->> 'kind' = 'other_workspace'",
    )
    .bind(w.ws)
    .fetch_one(&w.pool)
    .await
    .unwrap();
    assert_eq!(requests, 1);
    // A request that support closed is not opened again for the same transaction.
    sqlx::query("UPDATE support_requests SET status = 'closed'")
        .execute(&w.pool)
        .await
        .unwrap();
    post_json(&w, "/v1/billing/apple/sync", &body).await;
    let requests: i64 = sqlx::query_scalar("SELECT count(*) FROM support_requests")
        .fetch_one(&w.pool)
        .await
        .unwrap();
    assert_eq!(requests, 1);
    let stored: i64 = sqlx::query_scalar("SELECT count(*) FROM external_events")
        .fetch_one(&w.pool)
        .await
        .unwrap();
    assert_eq!(stored, 0, "the transaction is not stored");
}
