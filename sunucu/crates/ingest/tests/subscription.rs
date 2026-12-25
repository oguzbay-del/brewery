//! Subscription end to end (T2.28): a signed App Store notification enters `ingest`, goes through
//! `external_events`, the outbox, NATS `JetStream` and the worker consumer, and changes the
//! entitlement. Needs PostgreSQL (`DATABASE_URL`) and NATS (`NATS_URL`, default
//! `nats://127.0.0.1:4222`).

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod support;

use std::{sync::Arc, time::Duration};

use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode},
};
use billing::{
    Source, SubscriptionUpdate, UpdateKind,
    access::{self, AccessLevel, AccessSource},
    provider::FakeProvider,
};
use chrono::Utc;
use db::{ActorKind, DbContext};
use events::{
    consumer::{self, Handler},
    relay,
};
use futures_util::StreamExt;
use http_body_util::BodyExt;
use ingest::{IngestState, jws::JwsVerifier};
use serde_json::{Value, json};
use sqlx::{PgPool, postgres::PgPoolOptions};
use support::{Notification, Pki};
use tokio::sync::watch;
use tower::ServiceExt;
use uuid::Uuid;

const DAY_MS: i64 = 86_400_000;

fn nats_url() -> String {
    std::env::var("NATS_URL").unwrap_or_else(|_| "nats://127.0.0.1:4222".to_owned())
}

async fn pool_as(base: &PgPool, role: &'static str) -> PgPool {
    PgPoolOptions::new()
        .max_connections(6)
        .after_connect(move |conn, _| {
            Box::pin(async move {
                sqlx::query(sqlx::AssertSqlSafe(format!("SET ROLE {role}")))
                    .execute(conn)
                    .await?;
                Ok(())
            })
        })
        .connect_with((*base.connect_options()).clone())
        .await
        .unwrap()
}

struct World {
    base: PgPool,
    api: PgPool,
    worker: PgPool,
    app: Router,
    pki: Pki,
    fake: Arc<FakeProvider>,
    js: async_nats::jetstream::Context,
    ws: Uuid,
    consumer_name: String,
    stop: watch::Sender<bool>,
    task: tokio::task::JoinHandle<()>,
}

impl World {
    /// A workspace whose trial ended (created two months ago) and a running consumer.
    async fn new(base: PgPool, trial_over: bool) -> Self {
        Self::with_product_ids(base, trial_over, Vec::new()).await
    }

    async fn with_product_ids(
        base: PgPool,
        trial_over: bool,
        apple_product_ids: Vec<String>,
    ) -> Self {
        let ws = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO workspaces (id, name, mode, region, country, time_zone, support_pseudonym,
                                     created_at)
             VALUES ($1, 'W', 'business', 'us', 'US', 'America/New_York', $2,
                     now() - make_interval(months => $3))",
        )
        .bind(ws)
        .bind(format!("pseudonym-{ws}"))
        .bind(if trial_over { 2 } else { 0 })
        .execute(&base)
        .await
        .unwrap();
        let api = pool_as(&base, "app_api").await;
        let worker = pool_as(&base, "app_worker").await;
        let pki = Pki::new(true);
        let fake = Arc::new(FakeProvider::new("s3cret"));
        let app = ingest::router_with(IngestState {
            pool: api.clone(),
            apple: JwsVerifier::with_roots(vec![pki.root_der.clone()], true),
            bundle_id: Some("app.demleme".to_owned()),
            apple_environment: "Production".to_owned(),
            apple_product_ids,
            apple_product_plans: std::collections::HashMap::new(),
            web_payment: Some(fake.clone()),
            github_secret: None,
        });
        let client = events::connect(&nats_url()).await.unwrap();
        let js = async_nats::jetstream::new(client);
        events::ensure_streams(&js, 1).await.unwrap();
        let (stop, rx) = watch::channel(false);
        let consumer_name = format!("sub-{}", Uuid::now_v7().simple());
        let task = tokio::spawn(consumer::run(
            worker.clone(),
            js.clone(),
            consumer::ConsumerConfig::new(&consumer_name, &events::workspace_filter(ws)),
            Arc::new(billing::apply::NotificationHandler),
            async move {
                let mut rx = rx;
                let _ = rx.wait_for(|s| *s).await;
            },
        ));
        Self {
            base,
            api,
            worker,
            app,
            pki,
            fake,
            js,
            ws,
            consumer_name,
            stop,
            task,
        }
    }

    async fn finish(self) {
        let _ = self.stop.send(true);
        let _ = self.task.await;
    }

    fn note(&self, id: &str, kind: &'static str, signed_ms: i64, expires_ms: i64) -> Notification {
        Notification {
            id: id.to_owned(),
            kind,
            subtype: None,
            workspace: self.ws.to_string(),
            original_transaction_id: format!("otx-{}", self.ws.simple()),
            transaction_id: None,
            product_id: "pro.monthly",
            signed_ms,
            expires_ms,
        }
    }

    async fn post(&self, signed_payload: &str) -> (StatusCode, Value) {
        let request = Request::post("/v1/webhooks/app-store")
            .header("content-type", "application/json")
            .body(Body::from(
                json!({ "signedPayload": signed_payload }).to_string(),
            ))
            .unwrap();
        self.send(request).await
    }

    async fn send(&self, request: Request<Body>) -> (StatusCode, Value) {
        let response = self.app.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        (
            status,
            serde_json::from_slice(&bytes).unwrap_or(Value::Null),
        )
    }

    async fn relay(&self) {
        relay::run_once(&self.worker, &self.js, 100).await.unwrap();
    }

    async fn access(&self) -> access::Access {
        let mut tx = db::begin(
            &self.api,
            &DbContext {
                user_id: None,
                workspace_id: Some(self.ws),
                actor_kind: ActorKind::System,
            },
        )
        .await
        .unwrap();
        access::access(&mut tx, self.ws).await.unwrap()
    }

    async fn count(&self, sql: &'static str) -> i64 {
        sqlx::query_scalar(sql).fetch_one(&self.base).await.unwrap()
    }

    /// Relays the outbox and waits until every external event is processed.
    async fn settle(&self, expected_processed: i64) {
        for _ in 0..200 {
            self.relay().await;
            let n = self
                .count("SELECT count(*) FROM external_events WHERE processed_at IS NOT NULL")
                .await;
            if n >= expected_processed {
                return;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        panic!("notifications were not processed");
    }
}

fn now_ms() -> i64 {
    Utc::now().timestamp_millis()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn purchase_renewal_and_refund(base: PgPool) {
    let w = World::new(base, true).await;
    assert_eq!(
        w.access().await.level,
        AccessLevel::ReadOnly,
        "trial is over"
    );

    // The store signs in the past: signed dates are before the database time.
    let t = now_ms() - 60_000;
    let buy = w
        .pki
        .notification(&w.note("n-buy", "SUBSCRIBED", t, t + 30 * DAY_MS));
    assert_eq!(w.post(&buy).await.0, StatusCode::OK);
    w.settle(1).await;
    let a = w.access().await;
    assert_eq!(
        (a.level, a.source),
        (AccessLevel::Full, AccessSource::Subscription)
    );

    // Renewal: the paid period moves forward, there is still one subscription and one entitlement.
    let renew = w
        .pki
        .notification(&w.note("n-renew", "DID_RENEW", t + 1000, t + 60 * DAY_MS));
    assert_eq!(w.post(&renew).await.0, StatusCode::OK);
    w.settle(2).await;
    let until = w.access().await.valid_until.unwrap().timestamp_millis();
    assert!(
        (until - (t + 60 * DAY_MS)).abs() < 1000,
        "renewed to 60 days"
    );
    assert_eq!(w.count("SELECT count(*) FROM subscriptions").await, 1);
    assert_eq!(w.count("SELECT count(*) FROM entitlements").await, 1);

    // Refund: access ends at once.
    let mut refund = w.note("n-refund", "REFUND", t + 2000, t + 60 * DAY_MS);
    // The store names the refunded transaction: the one of the renewal.
    refund.transaction_id = Some("n-renew-tx".to_owned());
    let refund = w.pki.notification(&refund);
    assert_eq!(w.post(&refund).await.0, StatusCode::OK);
    w.settle(3).await;
    let a = w.access().await;
    assert_eq!(
        (a.level, a.source),
        (AccessLevel::ReadOnly, AccessSource::None)
    );
    let status: String = sqlx::query_scalar("SELECT status FROM subscriptions")
        .fetch_one(&w.base)
        .await
        .unwrap();
    assert_eq!(status, "cancelled");
    // Each change wrote a `subscription.changed` event for the clients.
    assert_eq!(
        w.count("SELECT count(*) FROM outbox WHERE topic = 'subscription.changed'")
            .await,
        3
    );

    // Apple reverses the refund: the same period gives access again.
    let mut reversed = w.note("n-reversed", "REFUND_REVERSED", t + 3000, t + 60 * DAY_MS);
    reversed.transaction_id = Some("n-renew-tx".to_owned());
    let reversed = w.pki.notification(&reversed);
    assert_eq!(w.post(&reversed).await.0, StatusCode::OK);
    w.settle(4).await;
    let a = w.access().await;
    assert_eq!(
        (a.level, a.source),
        (AccessLevel::Full, AccessSource::Subscription)
    );
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_reversed_refund_of_an_old_transaction_changes_nothing(base: PgPool) {
    let ws = workspace(&base).await;
    let worker = pool_as(&base, "app_worker").await;
    let reversal = |tx: &str| {
        let mut u = store_update(ws, UpdateKind::Active, 1000, 60);
        u.notification_id = format!("reversed:{}:tx:{tx}", Uuid::now_v7());
        u
    };
    let current = of_transaction(store_update(ws, UpdateKind::Active, 5000, 30), "t2");
    assert!(apply_as_worker(&worker, &current).await);
    let refund = of_transaction(store_update(ws, UpdateKind::Refunded, 4000, 30), "t2");
    assert!(apply_as_worker(&worker, &refund).await);

    // T1 is not the transaction of the row.
    assert!(!apply_as_worker(&worker, &reversal("t1")).await);
    assert_eq!(scalar(&base, ACTIVE, ws).await, 0);
    assert!(apply_as_worker(&worker, &reversal("t2")).await);
    assert_eq!(scalar(&base, ACTIVE, ws).await, 1);

    // T3 was bought before the reversal and arrives after it: it still applies.
    let late = of_transaction(store_update(ws, UpdateKind::Active, 2000, 90), "t3");
    assert!(apply_as_worker(&worker, &late).await);

    // The refund of a renewal that did not arrive yet, then its reversal.
    let refund = of_transaction(store_update(ws, UpdateKind::Refunded, 500, 120), "t4");
    assert!(apply_as_worker(&worker, &refund).await);
    assert_eq!(scalar(&base, ACTIVE, ws).await, 0);
    let mut back = reversal("t4");
    back.occurred_at = Utc::now();
    back.period_ends_at = Some(Utc::now() + chrono::Duration::days(120));
    assert!(apply_as_worker(&worker, &back).await);
    assert_eq!(scalar(&base, ACTIVE, ws).await, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn only_allowed_apple_products_are_stored(base: PgPool) {
    let w = World::with_product_ids(base, true, vec!["pro.monthly".to_owned()]).await;
    let t = now_ms() - 60_000;
    let mut unknown = w.note("n-unknown", "SUBSCRIBED", t, t + 30 * DAY_MS);
    unknown.product_id = "other.monthly";
    let (status, body) = w.post(&w.pki.notification(&unknown)).await;
    assert_eq!(
        (status, body["status"].as_str()),
        (StatusCode::OK, Some("ignored"))
    );
    assert_eq!(w.count("SELECT count(*) FROM external_events").await, 0);
    assert_eq!(w.count("SELECT count(*) FROM outbox").await, 0);
    assert_eq!(w.count("SELECT count(*) FROM subscriptions").await, 0);

    let allowed = w.note("n-allowed", "SUBSCRIBED", t, t + 30 * DAY_MS);
    let (status, body) = w.post(&w.pki.notification(&allowed)).await;
    assert_eq!(
        (status, body["status"].as_str()),
        (StatusCode::OK, Some("accepted"))
    );
    w.settle(1).await;
    assert_eq!(w.count("SELECT count(*) FROM subscriptions").await, 1);
    assert_eq!(w.access().await.source, AccessSource::Subscription);
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_same_notification_is_not_processed_twice(base: PgPool) {
    let w = World::new(base, true).await;
    let t = now_ms();
    let buy = w
        .pki
        .notification(&w.note("n-dup", "SUBSCRIBED", t, t + 30 * DAY_MS));

    let (s1, b1) = w.post(&buy).await;
    let (s2, b2) = w.post(&buy).await;
    assert_eq!(
        (s1, b1["status"].as_str()),
        (StatusCode::OK, Some("accepted"))
    );
    assert_eq!(
        (s2, b2["status"].as_str()),
        (StatusCode::OK, Some("duplicate"))
    );
    assert_eq!(w.count("SELECT count(*) FROM external_events").await, 1);
    assert_eq!(
        w.count("SELECT count(*) FROM outbox WHERE topic = 'subscription.notification_received'")
            .await,
        1
    );
    w.settle(1).await;
    // A third delivery after processing is a duplicate too.
    assert_eq!(w.post(&buy).await.1["status"], "duplicate");
    w.relay().await;
    tokio::time::sleep(Duration::from_millis(300)).await;
    assert_eq!(w.count("SELECT count(*) FROM subscriptions").await, 1);
    assert_eq!(w.count("SELECT count(*) FROM entitlements").await, 1);
    assert_eq!(
        w.count("SELECT count(*) FROM outbox WHERE topic = 'subscription.changed'")
            .await,
        1,
        "the effect happened once"
    );

    // The worker replays the stored event (a lost acknowledgement): the marker stops it.
    let event_id: Uuid = sqlx::query_scalar("SELECT id FROM external_events")
        .fetch_one(&w.base)
        .await
        .unwrap();
    let event = consumer::Event {
        id: Uuid::now_v7(),
        subject: String::new(),
        topic: billing::NOTIFICATION_TOPIC.to_owned(),
        workspace_id: Some(w.ws),
        body: json!({ "entity": { "kind": "external_event", "id": event_id } }),
        attempt: 1,
    };
    let mut conn = w.worker.acquire().await.unwrap();
    billing::apply::NotificationHandler
        .handle(&event, &mut conn)
        .await
        .unwrap();
    drop(conn);
    assert_eq!(
        w.count("SELECT count(*) FROM outbox WHERE topic = 'subscription.changed'")
            .await,
        1
    );
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_older_notification_does_not_undo_a_newer_one(base: PgPool) {
    let w = World::new(base, true).await;
    let t = now_ms();
    let renew = w
        .pki
        .notification(&w.note("n-new", "DID_RENEW", t + 5000, t + 30 * DAY_MS));
    let late_expired = w
        .pki
        .notification(&w.note("n-old", "EXPIRED", t + 1000, t + DAY_MS));
    w.post(&renew).await;
    w.settle(1).await;
    w.post(&late_expired).await;
    w.settle(2).await;
    assert_eq!(w.access().await.level, AccessLevel::Full);
    let status: String = sqlx::query_scalar("SELECT status FROM subscriptions")
        .fetch_one(&w.base)
        .await
        .unwrap();
    assert_eq!(status, "active");
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn grace_keeps_access_and_expiry_ends_it(base: PgPool) {
    let w = World::new(base, true).await;
    let t = now_ms();
    let mut grace = w.note("n-grace", "DID_FAIL_TO_RENEW", t, t - DAY_MS);
    grace.subtype = Some("GRACE_PERIOD");
    w.post(&w.pki.notification(&grace)).await;
    w.settle(1).await;
    assert_eq!(
        w.access().await.level,
        AccessLevel::Full,
        "default grace of 16 days"
    );

    let expired =
        w.pki
            .notification(&w.note("n-exp", "GRACE_PERIOD_EXPIRED", t + 1000, t - DAY_MS));
    w.post(&expired).await;
    w.settle(2).await;
    assert_eq!(w.access().await.level, AccessLevel::ReadOnly);
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn trial_lasts_one_month_then_paid_features_are_read_only(base: PgPool) {
    let w = World::new(base.clone(), false).await;
    let a = w.access().await;
    assert_eq!(
        (a.level, a.source),
        (AccessLevel::Full, AccessSource::Trial)
    );
    let span = a.trial_ends_at - Utc::now();
    assert!((27..=31).contains(&span.num_days()), "about one month");

    // Time passes: the workspace is now 32 days old.
    sqlx::query("UPDATE workspaces SET created_at = now() - interval '32 days' WHERE id = $1")
        .bind(w.ws)
        .execute(&base)
        .await
        .unwrap();
    let a = w.access().await;
    assert_eq!(
        (a.level, a.source),
        (AccessLevel::ReadOnly, AccessSource::None)
    );

    // A manual correction by support reopens access (valid, with reason and staff user is
    // required by the table; a promo entitlement needs neither).
    sqlx::query(
        "INSERT INTO entitlements (id, workspace_id, feature, source, valid_until)
         VALUES ($1, $2, 'paid_features', 'promo', now() + interval '7 days')",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .execute(&base)
    .await
    .unwrap();
    let a = w.access().await;
    assert_eq!(
        (a.level, a.source),
        (AccessLevel::Full, AccessSource::Promo)
    );
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn bad_signature_and_bad_chain_are_rejected_and_nothing_is_stored(base: PgPool) {
    let w = World::new(base, true).await;
    let t = now_ms();
    let good = w
        .pki
        .notification(&w.note("n-1", "SUBSCRIBED", t, t + DAY_MS));

    // Tampered payload.
    let other = w
        .pki
        .notification(&w.note("n-2", "SUBSCRIBED", t, t + 400 * DAY_MS));
    let mut parts: Vec<&str> = good.split('.').collect();
    parts[1] = other.split('.').nth(1).unwrap();
    assert_eq!(w.post(&parts.join(".")).await.0, StatusCode::UNAUTHORIZED);

    // A chain of another root.
    let stranger = Pki::new(true);
    let forged = stranger.notification(&w.note("n-3", "SUBSCRIBED", t, t + DAY_MS));
    assert_eq!(w.post(&forged).await.0, StatusCode::UNAUTHORIZED);

    // Not a JWS.
    assert_eq!(w.post("garbage").await.0, StatusCode::BAD_REQUEST);
    // Not the JSON body.
    let request = Request::post("/v1/webhooks/app-store")
        .header("content-type", "application/json")
        .body(Body::from("{}"))
        .unwrap();
    assert!(w.send(request).await.0.is_client_error());

    assert_eq!(w.count("SELECT count(*) FROM external_events").await, 0);
    assert_eq!(w.count("SELECT count(*) FROM outbox").await, 0);
    assert_eq!(w.post(&good).await.0, StatusCode::OK);
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn ignored_notification_types_store_nothing(base: PgPool) {
    let w = World::new(base, true).await;
    let t = now_ms();
    let test = w
        .pki
        .notification(&w.note("n-t", "DID_CHANGE_RENEWAL_STATUS", t, t));
    let (status, body) = w.post(&test).await;
    assert_eq!(
        (status, body["status"].as_str()),
        (StatusCode::OK, Some("ignored"))
    );
    assert_eq!(w.count("SELECT count(*) FROM external_events").await, 0);
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn web_payment_provider_flows_through_the_same_path(base: PgPool) {
    let w = World::new(base, true).await;
    let t = Utc::now();
    let update = billing::SubscriptionUpdate {
        schema_version: 1,
        source: billing::Source::Web,
        notification_id: "web-evt-1".to_owned(),
        kind: billing::UpdateKind::Active,
        workspace_id: Some(w.ws),
        external_id: "sub_web_1".to_owned(),
        product_key: "pro.monthly".to_owned(),
        period_ends_at: Some(t + chrono::Duration::days(30)),
        plan_key: None,
        seats: None,
        customer_id: None,
        occurred_at: t,
        purchased_at: None,
    };
    let post = |signature: Option<&'static str>, body: String| {
        let mut b = Request::post("/v1/webhooks/web-payment");
        if let Some(s) = signature {
            b = b.header("x-signature", s);
        }
        w.send(b.body(Body::from(body)).unwrap())
    };
    let body = serde_json::to_string(&update).unwrap();
    assert_eq!(
        post(Some("wrong"), body.clone()).await.0,
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(post(None, body.clone()).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(
        post(Some("s3cret"), "nope".into()).await.0,
        StatusCode::BAD_REQUEST
    );
    assert_eq!(
        post(Some("s3cret"), r#"{"ignore":true}"#.into()).await.1["status"],
        "ignored"
    );
    assert_eq!(
        post(Some("s3cret"), body.clone()).await.1["status"],
        "accepted"
    );
    assert_eq!(post(Some("s3cret"), body).await.1["status"], "duplicate");
    w.settle(1).await;
    let a = w.access().await;
    assert_eq!(
        (a.level, a.source),
        (AccessLevel::Full, AccessSource::Subscription)
    );
    let source: String = sqlx::query_scalar("SELECT source FROM subscriptions")
        .fetch_one(&w.base)
        .await
        .unwrap();
    assert_eq!(source, "web");
    assert_eq!(w.fake.accepted(), 3);
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn plan_and_seats_reach_the_entitlement_and_each_change_is_audited(base: PgPool) {
    let w = World::new(base, true).await;
    let t = Utc::now();
    let mut update = billing::SubscriptionUpdate {
        schema_version: 1,
        source: billing::Source::Web,
        notification_id: "web-plan-1".to_owned(),
        kind: billing::UpdateKind::Active,
        workspace_id: Some(w.ws),
        external_id: "sub_plan_1".to_owned(),
        product_key: "pro.monthly".to_owned(),
        period_ends_at: Some(t + chrono::Duration::days(30)),
        plan_key: Some(billing::PlanKey::Business),
        seats: Some(5),
        customer_id: None,
        occurred_at: t - chrono::Duration::seconds(60),
        purchased_at: None,
    };
    let send = |u: &billing::SubscriptionUpdate| {
        let request = Request::post("/v1/webhooks/web-payment")
            .header("x-signature", "s3cret")
            .body(Body::from(serde_json::to_string(u).unwrap()))
            .unwrap();
        w.send(request)
    };
    assert_eq!(send(&update).await.1["status"], "accepted");
    w.settle(1).await;
    let a = w.access().await;
    assert_eq!(a.plan_key.as_deref(), Some("business"));
    assert_eq!(a.seats, Some(5));

    // A later change without a plan keeps the stored plan; the seat count changes.
    update.notification_id = "web-plan-2".to_owned();
    update.plan_key = None;
    update.seats = Some(8);
    update.occurred_at = t - chrono::Duration::seconds(30);
    assert_eq!(send(&update).await.1["status"], "accepted");
    w.settle(2).await;
    let a = w.access().await;
    assert_eq!(
        (a.plan_key.as_deref(), a.seats),
        (Some("business"), Some(8))
    );
    assert_eq!(
        w.count("SELECT count(*) FROM audit_log WHERE action = 'entitlement.change'")
            .await,
        2,
        "one audit row for each change"
    );
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn second_active_source_is_not_applied_and_opens_one_support_item(base: PgPool) {
    let w = World::new(base, true).await;
    let t = now_ms() - 60_000;
    let buy = w
        .pki
        .notification(&w.note("n-apple", "SUBSCRIBED", t, t + 30 * DAY_MS));
    assert_eq!(w.post(&buy).await.0, StatusCode::OK);
    w.settle(1).await;

    let now = Utc::now();
    let web = |id: &str| billing::SubscriptionUpdate {
        schema_version: 1,
        source: billing::Source::Web,
        notification_id: id.to_owned(),
        kind: billing::UpdateKind::Active,
        workspace_id: Some(w.ws),
        external_id: "sub_web_double".to_owned(),
        product_key: "pro.monthly".to_owned(),
        period_ends_at: Some(now + chrono::Duration::days(30)),
        plan_key: None,
        seats: None,
        customer_id: None,
        occurred_at: now - chrono::Duration::seconds(5),
        purchased_at: None,
    };
    for (n, id) in ["web-double-1", "web-double-2"].into_iter().enumerate() {
        let request = Request::post("/v1/webhooks/web-payment")
            .header("x-signature", "s3cret")
            .body(Body::from(serde_json::to_string(&web(id)).unwrap()))
            .unwrap();
        assert_eq!(w.send(request).await.1["status"], "accepted");
        w.settle(2 + i64::try_from(n).unwrap()).await;
    }
    assert_eq!(w.count("SELECT count(*) FROM subscriptions").await, 1);
    assert_eq!(
        w.count("SELECT count(*) FROM subscriptions WHERE source = 'app_store'")
            .await,
        1
    );
    assert_eq!(
        w.count(
            "SELECT count(*) FROM support_requests
             WHERE topic = 'subscription' AND diagnostics ->> 'kind' = 'double_source'
               AND created_by IS NULL"
        )
        .await,
        1,
        "one support item for the same second subscription"
    );
    let a = w.access().await;
    assert_eq!(a.source, AccessSource::Subscription);
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn notification_without_a_known_workspace_goes_to_the_dead_letter_path(base: PgPool) {
    let w = World::new(base, true).await;
    let t = now_ms();
    let mut n = w.note("n-lost", "SUBSCRIBED", t, t + DAY_MS);
    n.workspace = Uuid::now_v7().to_string();
    let (status, _) = w.post(&w.pki.notification(&n)).await;
    assert_eq!(status, StatusCode::OK);
    // The relay publishes under the unknown workspace, so this consumer never sees it. The
    // handler rejects it for good when it does (permanent error, no retry).
    let event_id: Uuid = sqlx::query_scalar("SELECT id FROM external_events")
        .fetch_one(&w.base)
        .await
        .unwrap();
    let event = consumer::Event {
        id: Uuid::now_v7(),
        subject: String::new(),
        topic: billing::NOTIFICATION_TOPIC.to_owned(),
        workspace_id: None,
        body: json!({ "entity": { "kind": "external_event", "id": event_id } }),
        attempt: 1,
    };
    let mut conn = w.worker.acquire().await.unwrap();
    let result = billing::apply::NotificationHandler
        .handle(&event, &mut conn)
        .await;
    assert!(
        matches!(result, Err(consumer::HandlerError::Permanent(_))),
        "{result:?}"
    );
    drop(conn);
    assert_eq!(w.count("SELECT count(*) FROM subscriptions").await, 0);
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn database_lock_failure_keeps_notification_pending_and_retry_applies_once(base: PgPool) {
    let w = World::new(base, true).await;
    let t = now_ms();
    let signed = w
        .pki
        .notification(&w.note("lock-retry", "SUBSCRIBED", t, t + DAY_MS));
    assert_eq!(w.post(&signed).await.1["status"], "accepted");
    let external_id: Uuid = sqlx::query_scalar("SELECT id FROM external_events")
        .fetch_one(&w.base)
        .await
        .unwrap();
    let event = consumer::Event {
        id: Uuid::now_v7(),
        subject: String::new(),
        topic: billing::NOTIFICATION_TOPIC.to_owned(),
        workspace_id: Some(w.ws),
        body: json!({"entity": {"kind": "external_event", "id": external_id}}),
        attempt: 1,
    };
    let mut lock = w.base.begin().await.unwrap();
    sqlx::query("SELECT id FROM external_events WHERE id = $1 FOR UPDATE")
        .bind(external_id)
        .fetch_one(&mut *lock)
        .await
        .unwrap();
    let mut tx = w.worker.begin().await.unwrap();
    sqlx::query("SET LOCAL lock_timeout = '20ms'")
        .execute(&mut *tx)
        .await
        .unwrap();
    let result = billing::apply::NotificationHandler
        .handle(&event, &mut tx)
        .await;
    assert!(
        matches!(result, Err(consumer::HandlerError::Retry(_))),
        "{result:?}"
    );
    tx.rollback().await.unwrap();
    lock.rollback().await.unwrap();
    assert_eq!(
        w.count("SELECT count(*) FROM external_events WHERE processed_at IS NULL")
            .await,
        1
    );
    assert_eq!(w.count("SELECT count(*) FROM subscriptions").await, 0);
    assert_eq!(w.count("SELECT count(*) FROM entitlements").await, 0);

    // Use the real relay and consumer after the database lock is gone.
    w.settle(1).await;
    let mut tx = w.worker.begin().await.unwrap();
    billing::apply::NotificationHandler
        .handle(&event, &mut tx)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    assert_eq!(w.post(&signed).await.1["status"], "duplicate");
    assert_eq!(w.count("SELECT count(*) FROM external_events").await, 1);
    assert_eq!(w.count("SELECT count(*) FROM subscriptions").await, 1);
    assert_eq!(w.count("SELECT count(*) FROM entitlements").await, 1);
    assert_eq!(
        w.count("SELECT count(*) FROM audit_log WHERE action = 'entitlement.change'")
            .await,
        1
    );
    assert_eq!(w.access().await.level, AccessLevel::Full);
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn malformed_stored_notification_is_dead_lettered_and_next_notification_succeeds(
    base: PgPool,
) {
    let w = World::new(base, true).await;
    let dlq = w.js.get_stream(events::DLQ_STREAM).await.unwrap();
    let dead = dlq
        .create_consumer(async_nats::jetstream::consumer::pull::Config {
            filter_subject: format!("dlq.{}.>", w.consumer_name),
            ..Default::default()
        })
        .await
        .unwrap();
    let mut messages = dead.messages().await.unwrap();
    let t = now_ms();
    let bad = w
        .pki
        .notification(&w.note("bad-schema", "SUBSCRIBED", t, t + DAY_MS));
    assert_eq!(w.post(&bad).await.1["status"], "accepted");
    sqlx::query(
        "UPDATE external_events SET payload = jsonb_set(payload, '{schema_version}', '999')",
    )
    .execute(&w.base)
    .await
    .unwrap();
    w.relay().await;
    let message = tokio::time::timeout(Duration::from_secs(10), messages.next())
        .await
        .expect("permanent failure reaches the dead letter stream")
        .unwrap()
        .unwrap();
    let reason = message
        .headers
        .as_ref()
        .unwrap()
        .get("X-Dead-Reason")
        .unwrap()
        .as_str();
    assert!(reason.contains("unknown update schema 999"), "{reason}");
    message.ack().await.unwrap();
    assert_eq!(w.count("SELECT count(*) FROM subscriptions").await, 0);
    assert_eq!(
        w.count("SELECT count(*) FROM external_events WHERE processed_at IS NULL")
            .await,
        1
    );

    let good = w
        .pki
        .notification(&w.note("after-bad", "SUBSCRIBED", t + 1, t + DAY_MS));
    assert_eq!(w.post(&good).await.1["status"], "accepted");
    w.settle(1).await;
    assert_eq!(
        w.count("SELECT count(*) FROM external_events WHERE processed_at IS NULL")
            .await,
        1
    );
    assert_eq!(w.count("SELECT count(*) FROM subscriptions").await, 1);
    assert_eq!(w.access().await.level, AccessLevel::Full);
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn signed_paddle_downgrade_then_cancellation_keeps_the_final_entitlement(base: PgPool) {
    use billing::{PlanKey, paddle::PaddleProvider};
    use ring::hmac;
    use std::{collections::HashMap, fmt::Write as _};

    let mut w = World::new(base, true).await;
    let provider = PaddleProvider::new("local-test-secret", HashMap::new(), 16, 300).with_plans(
        HashMap::from([
            ("pri_business".to_owned(), PlanKey::Business),
            ("pri_home".to_owned(), PlanKey::Home),
        ]),
    );
    w.app = ingest::router_with(IngestState {
        pool: w.api.clone(),
        apple: JwsVerifier::with_roots(vec![w.pki.root_der.clone()], true),
        bundle_id: Some("app.demleme".to_owned()),
        apple_environment: "Production".to_owned(),
        apple_product_ids: Vec::new(),
        apple_product_plans: HashMap::new(),
        web_payment: Some(Arc::new(provider)),
        github_secret: None,
    });
    let t = Utc::now() - chrono::Duration::minutes(5);
    for (index, (kind, status, price, seats)) in [
        ("subscription.activated", "active", "pri_business", 8),
        ("subscription.updated", "active", "pri_home", 1),
        ("subscription.canceled", "canceled", "pri_home", 1),
    ]
    .into_iter()
    .enumerate()
    {
        let occurred = t + chrono::Duration::seconds(i64::try_from(index).unwrap());
        let body = serde_json::to_vec(&json!({
            "event_id": format!("evt_change_{index}"),
            "event_type": kind,
            "occurred_at": occurred.to_rfc3339(),
            "data": {
                "id": format!("sub_{}", w.ws.simple()),
                "status": status,
                "items": [{"price": {"id": price}, "quantity": seats}],
                "custom_data": {"workspace_id": w.ws},
                "current_billing_period": {"ends_at": (t + chrono::Duration::days(30)).to_rfc3339()},
                "canceled_at": if status == "canceled" { Some(occurred.to_rfc3339()) } else { None },
            }
        })).unwrap();
        let timestamp = Utc::now().timestamp();
        let mut signed = format!("{timestamp}:").into_bytes();
        signed.extend_from_slice(&body);
        let tag = hmac::sign(
            &hmac::Key::new(hmac::HMAC_SHA256, b"local-test-secret"),
            &signed,
        );
        let signature = tag.as_ref().iter().fold(String::new(), |mut out, byte| {
            write!(&mut out, "{byte:02x}").unwrap();
            out
        });
        let request = || {
            Request::post("/v1/webhooks/web-payment")
                .header("paddle-signature", format!("ts={timestamp};h1={signature}"))
                .body(Body::from(body.clone()))
                .unwrap()
        };
        assert_eq!(w.send(request()).await.1["status"], "accepted");
        w.settle(i64::try_from(index + 1).unwrap()).await;
        assert_eq!(w.send(request()).await.1["status"], "duplicate");
        let (plan, stored_seats): (String, i32) =
            sqlx::query_as("SELECT plan_key, seats FROM entitlements WHERE workspace_id = $1")
                .bind(w.ws)
                .fetch_one(&w.base)
                .await
                .unwrap();
        assert_eq!(plan, if index == 0 { "business" } else { "home" });
        assert_eq!(stored_seats, seats);
        assert_eq!(
            w.access().await.level,
            if index == 2 {
                AccessLevel::ReadOnly
            } else {
                AccessLevel::Full
            }
        );
    }
    assert_eq!(
        w.count("SELECT count(*) FROM subscriptions WHERE status = 'expired'")
            .await,
        1
    );
    assert_eq!(
        w.count("SELECT count(*) FROM external_events WHERE processed_at IS NOT NULL")
            .await,
        3
    );
    assert_eq!(
        w.count("SELECT count(*) FROM audit_log WHERE action = 'entitlement.change'")
            .await,
        3
    );
    w.finish().await;
}

/// A workspace without a trial.
async fn workspace(base: &PgPool) -> Uuid {
    let ws = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO workspaces (id, name, mode, region, country, time_zone, support_pseudonym,
                                 created_at)
         VALUES ($1, 'W', 'business', 'us', 'US', 'America/New_York', $2,
                 now() - interval '2 months')",
    )
    .bind(ws)
    .bind(format!("pseudonym-{ws}"))
    .execute(base)
    .await
    .unwrap();
    ws
}

fn store_update(
    ws: Uuid,
    kind: UpdateKind,
    signed_ms_ago: i64,
    ends_in_days: i64,
) -> SubscriptionUpdate {
    let now = Utc::now();
    SubscriptionUpdate {
        schema_version: billing::UPDATE_SCHEMA_VERSION,
        source: Source::AppStore,
        notification_id: Uuid::now_v7().to_string(),
        kind,
        workspace_id: Some(ws),
        external_id: "1000000000001".to_owned(),
        product_key: "home.monthly".to_owned(),
        period_ends_at: Some(now + chrono::Duration::days(ends_in_days)),
        plan_key: None,
        seats: None,
        customer_id: None,
        occurred_at: now - chrono::Duration::milliseconds(signed_ms_ago),
        purchased_at: None,
    }
}

async fn apply_as_worker(worker: &PgPool, update: &SubscriptionUpdate) -> bool {
    let mut tx = worker.begin().await.unwrap();
    let applied = billing::apply::apply(&mut tx, update).await.unwrap();
    tx.commit().await.unwrap();
    applied
}

async fn elsewhere(api: &PgPool, update: &SubscriptionUpdate, ws: Uuid) -> bool {
    let mut tx = db::begin(
        api,
        &DbContext {
            user_id: None,
            workspace_id: Some(ws),
            actor_kind: ActorKind::System,
        },
    )
    .await
    .unwrap();
    billing::apply::live_in_other_workspace(&mut tx, update, ws)
        .await
        .unwrap()
}

async fn scalar(base: &PgPool, sql: &'static str, ws: Uuid) -> i64 {
    sqlx::query_scalar(sql)
        .bind(ws)
        .fetch_one(base)
        .await
        .unwrap()
}

const LIVE_ENTITLEMENTS: &str =
    "SELECT count(*) FROM entitlements WHERE workspace_id = $1 AND deleted_at IS NULL";

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_live_subscription_stays_in_its_workspace(base: PgPool) {
    let (old, new) = (workspace(&base).await, workspace(&base).await);
    let (api, worker) = (
        pool_as(&base, "app_api").await,
        pool_as(&base, "app_worker").await,
    );
    assert!(apply_as_worker(&worker, &store_update(old, UpdateKind::Active, 5000, 30)).await);
    let other = store_update(new, UpdateKind::Active, 1000, 30);
    assert!(elsewhere(&api, &other, new).await);
    assert!(!elsewhere(&api, &other, old).await, "the own subscription");

    assert!(!apply_as_worker(&worker, &other).await);
    assert!(!apply_as_worker(&worker, &other).await);
    assert_eq!(scalar(&base, LIVE_ENTITLEMENTS, old).await, 1);
    assert_eq!(scalar(&base, LIVE_ENTITLEMENTS, new).await, 0);
    let requests = "SELECT count(*) FROM support_requests WHERE workspace_id = $1 \
                    AND diagnostics ->> 'kind' = 'other_workspace'";
    assert_eq!(scalar(&base, requests, new).await, 1, "one request");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_ended_subscription_moves_to_the_new_workspace(base: PgPool) {
    let (old, new) = (workspace(&base).await, workspace(&base).await);
    let (api, worker) = (
        pool_as(&base, "app_api").await,
        pool_as(&base, "app_worker").await,
    );
    // The paid period of the old workspace ended yesterday.
    assert!(apply_as_worker(&worker, &store_update(old, UpdateKind::Active, 5000, -1)).await);
    let resubscribe = store_update(new, UpdateKind::Active, 1000, 30);
    assert!(!elsewhere(&api, &resubscribe, new).await);
    assert!(apply_as_worker(&worker, &resubscribe).await);
    assert_eq!(scalar(&base, LIVE_ENTITLEMENTS, old).await, 0);
    assert_eq!(scalar(&base, LIVE_ENTITLEMENTS, new).await, 1);
    let audit = "SELECT count(*) FROM audit_log WHERE workspace_id = $1 \
                 AND record_kind = 'subscription' \
                 AND new_value ->> 'moved_to_another_workspace' = 'true'";
    assert_eq!(scalar(&base, audit, old).await, 1);
    let audit_new =
        "SELECT count(*) FROM audit_log WHERE workspace_id = $1 AND record_kind = 'entitlement'";
    assert_eq!(scalar(&base, audit_new, new).await, 1);
    // A late notification of the old workspace changes nothing.
    assert!(!apply_as_worker(&worker, &store_update(old, UpdateKind::Active, 3000, 30)).await);
    assert_eq!(scalar(&base, LIVE_ENTITLEMENTS, new).await, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_older_period_does_not_replace_a_newer_one(base: PgPool) {
    let ws = workspace(&base).await;
    let worker = pool_as(&base, "app_worker").await;
    assert!(apply_as_worker(&worker, &store_update(ws, UpdateKind::Active, 5000, 30)).await);
    // The older transaction is signed later.
    assert!(!apply_as_worker(&worker, &store_update(ws, UpdateKind::Expired, 3000, -1)).await);
    assert!(!apply_as_worker(&worker, &store_update(ws, UpdateKind::Active, 2000, 10)).await);
    assert_eq!(scalar(&base, LIVE_ENTITLEMENTS, ws).await, 1);
    // A change of plan can have a shorter period.
    let mut change = store_update(ws, UpdateKind::Active, 1500, 10);
    change.product_key = "business.monthly".to_owned();
    assert!(apply_as_worker(&worker, &change).await);
    // The refund of an older period does not end the current one.
    assert!(!apply_as_worker(&worker, &store_update(ws, UpdateKind::Refunded, 1000, 5)).await);
    assert_eq!(scalar(&base, LIVE_ENTITLEMENTS, ws).await, 1);
    assert_eq!(scalar(&base, ACTIVE, ws).await, 1);
}

const ACTIVE: &str =
    "SELECT count(*) FROM subscriptions WHERE workspace_id = $1 AND status IN ('active', 'grace')";

/// An update of one transaction, as the sync path names it.
fn of_transaction(mut update: SubscriptionUpdate, transaction: &str) -> SubscriptionUpdate {
    update.notification_id = format!("sync:{transaction}");
    update
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_refund_of_an_old_transaction_keeps_the_current_one(base: PgPool) {
    let worker = pool_as(&base, "app_worker").await;
    for kind in [UpdateKind::Active, UpdateKind::Grace] {
        let ws = workspace(&base).await;
        let update = |k, ago, days, tx: &str| {
            let mut u = of_transaction(store_update(ws, k, ago, days), tx);
            u.external_id = ws.to_string();
            u
        };
        assert!(apply_as_worker(&worker, &update(kind, 5000, 30, "feb")).await);
        assert!(!apply_as_worker(&worker, &update(UpdateKind::Refunded, 3000, -2, "jan")).await);
        assert_eq!(scalar(&base, ACTIVE, ws).await, 1);
        // The refund of the current transaction ends the access at once.
        assert!(apply_as_worker(&worker, &update(UpdateKind::Refunded, 1000, 30, "feb")).await);
        assert_eq!(scalar(&base, ACTIVE, ws).await, 0);
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_refund_of_the_plan_before_a_change_keeps_the_new_plan(base: PgPool) {
    let worker = pool_as(&base, "app_worker").await;
    let ws = workspace(&base).await;
    let yearly = of_transaction(store_update(ws, UpdateKind::Active, 9000, 300), "y1");
    assert!(apply_as_worker(&worker, &yearly).await);
    let mut monthly = of_transaction(store_update(ws, UpdateKind::Active, 5000, 20), "m1");
    monthly.product_key = "business.monthly".to_owned();
    assert!(apply_as_worker(&worker, &monthly).await);
    // The old yearly period ends later than the new one: the period alone would not tell.
    let refund = of_transaction(store_update(ws, UpdateKind::Refunded, 1000, 300), "y1");
    assert!(!apply_as_worker(&worker, &refund).await);
    assert_eq!(scalar(&base, ACTIVE, ws).await, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_refund_notification_of_an_old_transaction_keeps_the_access(base: PgPool) {
    let w = World::new(base, true).await;
    let t = now_ms() - 60_000;
    let renew = w.note("n-renew", "DID_RENEW", t, t + 30 * DAY_MS);
    w.post(&w.pki.notification(&renew)).await;
    w.settle(1).await;
    let mut old = w.note("n-old", "REFUND", t + 1000, t - DAY_MS);
    old.transaction_id = Some("january".to_owned());
    w.post(&w.pki.notification(&old)).await;
    w.settle(2).await;
    assert_eq!(w.access().await.level, AccessLevel::Full);
    let mut current = w.note("n-current", "REFUND", t + 2000, t + 30 * DAY_MS);
    current.transaction_id = Some("n-renew-tx".to_owned());
    w.post(&w.pki.notification(&current)).await;
    w.settle(3).await;
    assert_eq!(w.access().await.level, AccessLevel::ReadOnly);
    w.finish().await;
}

/// Stores a `StoreKit` transaction as `POST /v1/billing/apple/sync` does: the signature is
/// checked, and the role `app_api` writes the event.
async fn sync_as_api(w: &World, transaction: &Value) {
    let settings = billing::apple_sync::AppleSyncSettings {
        verifier: JwsVerifier::with_roots(vec![w.pki.root_der.clone()], true),
        bundle_id: "app.demleme".to_owned(),
        environment: "Production".to_owned(),
        product_ids: Vec::new(),
        plans: std::collections::HashMap::new(),
    };
    let jws = w.pki.sign(transaction);
    let now = Utc::now().timestamp();
    let update = billing::apple_sync::parse_transaction(&settings, &jws, now, w.ws).unwrap();
    let mut tx = w.api.begin().await.unwrap();
    let stored = billing::apply::store(&mut tx, &update).await.unwrap();
    tx.commit().await.unwrap();
    assert!(matches!(stored, billing::apply::Stored::Queued(_)));
}

/// The row holds T1. The server did not see the upgrade to T2, and T2 is refunded: the old signed
/// T2 of the device must not open the refunded period.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_signed_transaction_from_before_its_refund_gives_no_access(base: PgPool) {
    let w = World::new(base, true).await;
    let t = now_ms() - 60_000;
    let mut first = w.note("n-t1", "SUBSCRIBED", t, t + 20 * DAY_MS);
    first.transaction_id = Some("t1".to_owned());
    w.post(&w.pki.notification(&first)).await;
    w.settle(1).await;
    let mut refund = w.note("n-t2-refund", "REFUND", t + 2000, t + 365 * DAY_MS);
    refund.transaction_id = Some("t2".to_owned());
    refund.product_id = "business.yearly";
    w.post(&w.pki.notification(&refund)).await;
    w.settle(2).await;
    sync_as_api(
        &w,
        &json!({
            "bundleId": "app.demleme",
            "environment": "Production",
            "productId": "business.yearly",
            "originalTransactionId": first.original_transaction_id,
            "transactionId": "t2",
            "appAccountToken": w.ws.to_string(),
            "signedDate": t + 1000,
            "expiresDate": t + 365 * DAY_MS,
        }),
    )
    .await;
    w.settle(3).await;
    let row: (String, String) = sqlx::query_as("SELECT product_key, status FROM subscriptions")
        .fetch_one(&w.base)
        .await
        .unwrap();
    assert_eq!(row, ("pro.monthly".to_owned(), "active".to_owned()));
    let until = w.access().await.valid_until.unwrap().timestamp_millis();
    assert!(
        (until - (t + 20 * DAY_MS)).abs() < 1000,
        "the period of T1 stays"
    );
    w.finish().await;
}

/// T9 for the new workspace is refused while the subscription is live in the old one, and T9 is
/// refunded. The end of the old period must not let the old signed T9 move the subscription.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_refunded_transaction_does_not_move_the_subscription(base: PgPool) {
    let (old, new) = (workspace(&base).await, workspace(&base).await);
    let worker = pool_as(&base, "app_worker").await;
    let live = of_transaction(store_update(old, UpdateKind::Active, 9000, 30), "t1");
    assert!(apply_as_worker(&worker, &live).await);
    let t9 = of_transaction(store_update(new, UpdateKind::Active, 5000, 60), "t9");
    assert!(!apply_as_worker(&worker, &t9).await);
    let refund = of_transaction(store_update(new, UpdateKind::Refunded, 3000, 60), "t9");
    assert!(!apply_as_worker(&worker, &refund).await);
    sqlx::query("UPDATE subscriptions SET period_ends_at = now() - interval '1 minute'")
        .execute(&base)
        .await
        .unwrap();

    assert!(!apply_as_worker(&worker, &t9).await);
    assert_eq!(scalar(&base, ACTIVE, new).await, 0);
    assert_eq!(scalar(&base, LIVE_ENTITLEMENTS, new).await, 0);
    assert_eq!(
        scalar(&base, LIVE_ENTITLEMENTS, old).await,
        1,
        "the old row did not move"
    );
    // Another transaction of the subscription still moves it.
    let t10 = of_transaction(store_update(new, UpdateKind::Active, 1000, 60), "t10");
    assert!(apply_as_worker(&worker, &t10).await);
    assert_eq!(scalar(&base, ACTIVE, new).await, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn only_a_signature_after_the_last_refund_gives_access(base: PgPool) {
    let ws = workspace(&base).await;
    let worker = pool_as(&base, "app_worker").await;
    let now = Utc::now();
    let of = |kind, tx: &str, ago_s: i64| {
        let mut u = of_transaction(store_update(ws, kind, 0, 30), tx);
        u.occurred_at = now - chrono::Duration::seconds(ago_s);
        u
    };
    assert!(apply_as_worker(&worker, &of(UpdateKind::Refunded, "t2", 50)).await);
    // Signed at the same time as the refund, or in the grace period before it.
    assert!(!apply_as_worker(&worker, &of(UpdateKind::Active, "t2", 50)).await);
    assert!(!apply_as_worker(&worker, &of(UpdateKind::Grace, "t2", 50)).await);
    assert_eq!(scalar(&base, ACTIVE, ws).await, 0);
    // Apple reversed the refund: the transaction is signed again, later and without a revocation.
    assert!(apply_as_worker(&worker, &of(UpdateKind::Active, "t2", 40)).await);
    assert_eq!(scalar(&base, ACTIVE, ws).await, 1);
    // A newer transaction is live, then T2 is refunded again: the later refund counts.
    let mut t3 = of(UpdateKind::Active, "t3", 35);
    t3.product_key = "business.yearly".to_owned();
    assert!(apply_as_worker(&worker, &t3).await);
    assert!(!apply_as_worker(&worker, &of(UpdateKind::Refunded, "t2", 20)).await);
    let mut again = of(UpdateKind::Active, "t2", 30);
    again.period_ends_at = Some(now + chrono::Duration::days(90));
    assert!(!apply_as_worker(&worker, &again).await);
    let current: String = sqlx::query_scalar("SELECT store_transaction_id FROM subscriptions")
        .fetch_one(&base)
        .await
        .unwrap();
    assert_eq!(current, "t3");
    let refunded_at: chrono::DateTime<Utc> = sqlx::query_scalar(
        "SELECT refunded_at FROM store_refunds WHERE store_transaction_id = 't2'",
    )
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!((now - refunded_at).num_seconds(), 20);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_refund_ends_an_old_grace_row_without_a_transaction_id(base: PgPool) {
    let ws = workspace(&base).await;
    let worker = pool_as(&base, "app_worker").await;
    // A row from before the transaction ids: the grace ends after the paid period.
    assert!(apply_as_worker(&worker, &store_update(ws, UpdateKind::Grace, 5000, 16)).await);
    let refund = of_transaction(store_update(ws, UpdateKind::Refunded, 1000, 1), "t1");
    assert!(apply_as_worker(&worker, &refund).await);
    assert_eq!(scalar(&base, ACTIVE, ws).await, 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_upgrade_notification_makes_its_refund_end_the_access(base: PgPool) {
    let w = World::new(base, true).await;
    let t = now_ms() - 60_000;
    let send = async |id: &str, kind, subtype, tx: &str, product, signed, days: i64, n| {
        let mut note = w.note(id, kind, signed, t + days * DAY_MS);
        note.subtype = subtype;
        note.transaction_id = Some(tx.to_owned());
        note.product_id = product;
        assert_eq!(
            w.post(&w.pki.notification(&note)).await.1["status"],
            "accepted",
            "{id}"
        );
        w.settle(n).await;
    };
    send("n-1", "SUBSCRIBED", None, "t1", "home.monthly", t, 30, 1).await;
    let pref = "DID_CHANGE_RENEWAL_PREF";
    let yearly = "business.yearly";
    send("n-2", pref, Some("UPGRADE"), "t2", yearly, t + 1000, 365, 2).await;
    let row: (String, String) =
        sqlx::query_as("SELECT product_key, store_transaction_id FROM subscriptions")
            .fetch_one(&w.base)
            .await
            .unwrap();
    assert_eq!(row, (yearly.to_owned(), "t2".to_owned()));
    // Apple refunds the unused part of T1: the upgrade stays.
    send("n-3", "REFUND", None, "t1", "home.monthly", t + 2000, 30, 3).await;
    assert_eq!(w.access().await.level, AccessLevel::Full);
    send("n-4", "REFUND", None, "t2", yearly, t + 3000, 365, 4).await;
    assert_eq!(w.access().await.level, AccessLevel::ReadOnly);
    w.finish().await;
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_closed_request_does_not_hide_a_new_payment(base: PgPool) {
    let (old, new) = (workspace(&base).await, workspace(&base).await);
    let worker = pool_as(&base, "app_worker").await;
    assert!(apply_as_worker(&worker, &store_update(old, UpdateKind::Active, 9000, 30)).await);
    let paid = |tx: &str| of_transaction(store_update(new, UpdateKind::Active, 1000, 30), tx);
    let requests = "SELECT count(*) FROM support_requests WHERE workspace_id = $1 \
                    AND diagnostics ->> 'kind' = 'other_workspace'";
    assert!(!apply_as_worker(&worker, &paid("t1")).await);
    assert!(!apply_as_worker(&worker, &paid("t1")).await);
    assert_eq!(scalar(&base, requests, new).await, 1);
    sqlx::query("UPDATE support_requests SET status = 'closed'")
        .execute(&base)
        .await
        .unwrap();
    assert!(!apply_as_worker(&worker, &paid("t1")).await);
    assert_eq!(scalar(&base, requests, new).await, 1, "the same payment");
    assert!(!apply_as_worker(&worker, &paid("t2")).await);
    assert!(!apply_as_worker(&worker, &paid("t2")).await);
    assert_eq!(scalar(&base, requests, new).await, 2, "a new payment");
    let transactions: Vec<Option<String>> = sqlx::query_scalar(
        "SELECT diagnostics ->> 'transaction_id' FROM support_requests ORDER BY public_number",
    )
    .fetch_all(&base)
    .await
    .unwrap();
    assert_eq!(transactions, [Some("t1".to_owned()), Some("t2".to_owned())]);
}

/// The refund of the old transaction is signed after the upgrade, but it arrives first. The new
/// purchase still applies; an earlier purchase does not.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_late_upgrade_applies_after_the_refund_of_the_old_plan(base: PgPool) {
    let ws = workspace(&base).await;
    let worker = pool_as(&base, "app_worker").await;
    let bought = |mut u: SubscriptionUpdate, days_ago: i64| {
        u.purchased_at = Some(Utc::now() - chrono::Duration::days(days_ago));
        u
    };
    let first = bought(store_update(ws, UpdateKind::Active, 9_000, 20), 10);
    assert!(apply_as_worker(&worker, &of_transaction(first, "t1")).await);
    let refund = bought(store_update(ws, UpdateKind::Refunded, 1_000, 20), 10);
    assert!(apply_as_worker(&worker, &of_transaction(refund, "t1")).await);

    let older = bought(store_update(ws, UpdateKind::Active, 3_000, 300), 40);
    assert!(!apply_as_worker(&worker, &of_transaction(older, "t0")).await);
    let upgrade = bought(store_update(ws, UpdateKind::Active, 2_000, 15), 1);
    assert!(apply_as_worker(&worker, &of_transaction(upgrade, "t2")).await);
    let live = "SELECT count(*) FROM subscriptions
                WHERE workspace_id = $1 AND status = 'active' AND store_transaction_id = 't2'";
    assert_eq!(scalar(&base, live, ws).await, 1);
    // Later events of the late purchase apply, also when they are older than the old refund.
    let refund = bought(store_update(ws, UpdateKind::Refunded, 1_500, 15), 1);
    assert!(apply_as_worker(&worker, &of_transaction(refund, "t2")).await);
    assert_eq!(scalar(&base, ACTIVE, ws).await, 0);
}

/// A synced transaction past its period does not end a grace period; a store notification does.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_synced_ended_transaction_keeps_the_grace_period(base: PgPool) {
    let ws = workspace(&base).await;
    let worker = pool_as(&base, "app_worker").await;
    let grace = store_update(ws, UpdateKind::Grace, 5_000, 16);
    assert!(apply_as_worker(&worker, &of_transaction(grace, "t1")).await);
    let mut synced = store_update(ws, UpdateKind::Expired, 2_000, -1);
    synced.notification_id = "sync:t1".to_owned();
    assert!(!apply_as_worker(&worker, &synced).await);
    let ended = store_update(ws, UpdateKind::Expired, 1_000, -1);
    let mut ended = of_transaction(ended, "t1");
    ended.notification_id = "n-expired:tx:t1".to_owned();
    assert!(apply_as_worker(&worker, &ended).await);
}
