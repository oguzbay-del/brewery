//! Corrections of the support panel (T2.30): only `app_worker` writes `subscriptions` and
//! `entitlements`; the worker applies a correction request and writes the audit row.
//! Needs PostgreSQL (`DATABASE_URL`).

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use async_nats::jetstream;
use billing::{
    Source,
    apple_sync::{
        ReverifyRequest, StoreClient, StoreClients, StoreError, StoreFuture, StoreResult,
    },
};
use common::{Seed, api_pool, nats_url, seed, wait_for, worker_pool};
use events::{consumer, relay};
use notifier::enter_workspace;
use serde_json::json;
use sqlx::PgPool;
use support::panel;
use uuid::Uuid;

async fn staff(base: &PgPool) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO staff_users (id, google_subject, email, role) VALUES ($1, $2, $3, 'support')",
    )
    .bind(id)
    .bind(format!("sub-{id}"))
    .bind(format!("{id}@company.example"))
    .execute(base)
    .await
    .unwrap();
    id
}

async fn correction(
    base: &PgPool,
    s: &Seed,
    staff: Uuid,
    kind: &str,
    params: serde_json::Value,
) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO support_corrections (id, workspace_id, staff_id, kind, params, reason)
         VALUES ($1, $2, $3, $4, $5, 'Store outage compensation')",
    )
    .bind(id)
    .bind(s.ws)
    .bind(staff)
    .bind(kind)
    .bind(params)
    .execute(base)
    .await
    .unwrap();
    id
}

/// A subscription row, as the worker writes it after a store notification.
async fn subscription(pool: &PgPool, ws: Uuid, external_id: &str) -> Uuid {
    let id = Uuid::now_v7();
    let mut tx = pool.begin().await.unwrap();
    enter_workspace(&mut tx, ws).await.unwrap();
    sqlx::query(
        "INSERT INTO subscriptions
             (id, workspace_id, source, external_id, product_key, status, period_ends_at,
              last_verified_at)
         VALUES ($1, $2, 'app_store', $3, 'app.demleme.home', 'active',
                 now() + interval '30 days', now())",
    )
    .bind(id)
    .bind(ws)
    .bind(external_id)
    .execute(&mut *tx)
    .await
    .unwrap();
    tx.commit().await.unwrap();
    id
}

async fn apply(pool: &PgPool, s: &Seed, id: Uuid) -> Option<String> {
    let mut tx = pool.begin().await.unwrap();
    enter_workspace(&mut tx, s.ws).await.unwrap();
    let out = panel::apply_correction(&mut tx, s.ws, id).await.unwrap();
    tx.commit().await.unwrap();
    out
}

/// Runs the consumer of `subscription.reverify_requested` with the fake store.
async fn reverify(pool: &PgPool, s: &Seed, id: Uuid, store: &dyn StoreClient) -> String {
    let mut tx = pool.begin().await.unwrap();
    let out = billing::apply::reverify(&mut tx, s.ws, id, store)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    out
}

async fn correction_status(base: &PgPool, id: Uuid) -> String {
    sqlx::query_scalar("SELECT status FROM support_corrections WHERE id = $1")
        .bind(id)
        .fetch_one(base)
        .await
        .unwrap()
}

async fn correction_result(base: &PgPool, id: Uuid) -> String {
    sqlx::query_scalar::<_, Option<String>>("SELECT result FROM support_corrections WHERE id = $1")
        .bind(id)
        .fetch_one(base)
        .await
        .unwrap()
        .unwrap_or_default()
}

async fn audit_rows(base: &PgPool, id: Uuid) -> i64 {
    sqlx::query_scalar(
        "SELECT count(*) FROM audit_log
         WHERE record_kind = 'support_correction' AND record_id = $1",
    )
    .bind(id)
    .fetch_one(base)
    .await
    .unwrap()
}

/// The state that the store gives back for a subscription.
fn from_store(
    ws: Uuid,
    external_id: &str,
    occurred_at: chrono::DateTime<chrono::Utc>,
) -> billing::SubscriptionUpdate {
    billing::SubscriptionUpdate {
        schema_version: billing::UPDATE_SCHEMA_VERSION,
        source: billing::Source::AppStore,
        notification_id: format!("reverify-{external_id}"),
        kind: billing::UpdateKind::Active,
        workspace_id: Some(ws),
        external_id: external_id.to_owned(),
        product_key: "app.demleme.home".to_owned(),
        period_ends_at: Some(chrono::Utc::now() + chrono::Duration::days(30)),
        plan_key: Some(billing::PlanKey::Home),
        seats: None,
        customer_id: None,
        occurred_at,
        purchased_at: None,
    }
}

/// A fake store client: it gives one answer for each call, in the reverse order of the list.
#[derive(Debug, Default)]
struct FakeStore(std::sync::Mutex<Vec<StoreResult>>);

impl FakeStore {
    fn new(replies: Vec<StoreResult>) -> Self {
        Self(std::sync::Mutex::new(replies))
    }
}

impl StoreClient for FakeStore {
    fn reverify<'a>(&'a self, _request: &'a ReverifyRequest) -> StoreFuture<'a, StoreResult> {
        let reply = self.0.lock().ok().and_then(|mut replies| replies.pop());
        Box::pin(async move {
            reply.unwrap_or_else(|| Err(StoreError::Call("the fake store has no reply".to_owned())))
        })
    }
}

#[sqlx::test(migrator = "db::MIGRATOR")]
#[allow(clippy::too_many_lines)]
async fn the_worker_applies_corrections_and_the_api_cannot_write_entitlements(base: PgPool) {
    let s = seed(&base).await;
    let staff = staff(&base).await;
    let worker = worker_pool(&base).await;
    let api = api_pool(&base).await;

    // The API role has no write right on the entitlement tables.
    let mut tx = api.begin().await.unwrap();
    enter_workspace(&mut tx, s.ws).await.unwrap();
    let denied = sqlx::query(
        "INSERT INTO entitlements (id, workspace_id, feature, source, reason, corrected_by_staff_id)
         VALUES ($1, $2, 'paid_features', 'manual', 'x', $3)",
    )
    .bind(Uuid::now_v7())
    .bind(s.ws)
    .bind(staff)
    .execute(&mut *tx)
    .await;
    assert!(denied.is_err(), "app_api must not write entitlements");
    drop(tx);

    // A grant: a manual entitlement with the reason and the staff member, and an audit row.
    let id = correction(
        &base,
        &s,
        staff,
        "entitlement_grant",
        json!({"schema_version": 1}),
    )
    .await;
    assert_eq!(
        apply(&worker, &s, id).await.as_deref(),
        Some("manual entitlement written")
    );
    let (source, reason, by, open): (String, String, Uuid, bool) = sqlx::query_as(
        "SELECT source, reason, corrected_by_staff_id, valid_until > now() FROM entitlements",
    )
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(
        (source.as_str(), reason.as_str(), by, open),
        ("manual", "Store outage compensation", staff, true)
    );
    let audit: (String, Option<String>) = sqlx::query_as(
        "SELECT actor_kind, reason FROM audit_log WHERE action = 'entitlement.manual_adjust'",
    )
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(audit.0, "support");
    assert_eq!(audit.1.as_deref(), Some("Store outage compensation"));
    let status: String = sqlx::query_scalar("SELECT status FROM support_corrections WHERE id = $1")
        .bind(id)
        .fetch_one(&base)
        .await
        .unwrap();
    assert_eq!(status, "applied");
    // A second run does nothing.
    assert_eq!(apply(&worker, &s, id).await, None);
    assert_eq!(
        sqlx::query_scalar::<_, i64>("SELECT count(*) FROM entitlements")
            .fetch_one(&base)
            .await
            .unwrap(),
        1
    );

    // Revoke ends it.
    let id = correction(
        &base,
        &s,
        staff,
        "entitlement_revoke",
        json!({"schema_version": 1}),
    )
    .await;
    assert_eq!(
        apply(&worker, &s, id).await.as_deref(),
        Some("1 entitlements ended")
    );
    let open: bool = sqlx::query_scalar("SELECT valid_until > now() FROM entitlements")
        .fetch_one(&base)
        .await
        .unwrap();
    assert!(!open);

    // Re-verification: the worker queues the request and keeps the correction open.
    let subscription = subscription(&worker, s.ws, "tx-reverify").await;
    let id = correction(
        &base,
        &s,
        staff,
        "subscription_reverify",
        json!({"schema_version": 1}),
    )
    .await;
    assert_eq!(
        apply(&worker, &s, id).await.as_deref(),
        Some("re-verification queued")
    );
    assert_eq!(correction_status(&base, id).await, "pending");
    assert_eq!(
        sqlx::query_scalar::<_, i64>(
            "SELECT count(*) FROM outbox WHERE topic = 'subscription.reverify_requested'"
        )
        .fetch_one(&base)
        .await
        .unwrap(),
        1
    );

    // Success: the store gives a newer state, and the normal apply path writes it.
    let store = FakeStore::new(vec![Ok(from_store(
        s.ws,
        "tx-reverify",
        chrono::Utc::now(),
    ))]);
    assert_eq!(
        reverify(&worker, &s, id, &store).await,
        "1 subscription re-verified"
    );
    assert_eq!(correction_status(&base, id).await, "applied");
    assert_eq!(audit_rows(&base, id).await, 1);
    let (status, plan): (String, Option<String>) =
        sqlx::query_as("SELECT status, plan_key FROM subscriptions WHERE id = $1")
            .bind(subscription)
            .fetch_one(&base)
            .await
            .unwrap();
    assert_eq!(status, "active");
    assert_eq!(plan.as_deref(), Some("home"));
    // A second run does nothing: the correction is not pending.
    assert!(
        reverify(&worker, &s, id, &store)
            .await
            .contains("is applied")
    );

    // A state older than `last_verified_at` does not change the row: the correction ends applied.
    let id = correction(
        &base,
        &s,
        staff,
        "subscription_reverify",
        json!({"schema_version": 1}),
    )
    .await;
    assert_eq!(
        apply(&worker, &s, id).await.as_deref(),
        Some("re-verification queued")
    );
    let older = FakeStore::new(vec![Ok(from_store(
        s.ws,
        "tx-reverify",
        chrono::Utc::now() - chrono::Duration::days(1),
    ))]);
    assert!(
        reverify(&worker, &s, id, &older)
            .await
            .starts_with("no change applied")
    );
    assert_eq!(correction_status(&base, id).await, "applied");
    assert_eq!(
        correction_result(&base, id).await,
        "no change applied: the store state is older, or another subscription is live"
    );
    assert_eq!(audit_rows(&base, id).await, 1);

    // A store error ends the correction as failed, with the error text and an audit row.
    let id = correction(
        &base,
        &s,
        staff,
        "subscription_reverify",
        json!({"schema_version": 1}),
    )
    .await;
    assert_eq!(
        apply(&worker, &s, id).await.as_deref(),
        Some("re-verification queued")
    );
    let down = FakeStore::new(vec![Err(StoreError::Call("store is down".to_owned()))]);
    let result = reverify(&worker, &s, id, &down).await;
    assert!(result.contains("store is down"), "{result}");
    assert_eq!(correction_status(&base, id).await, "failed");
    assert_eq!(audit_rows(&base, id).await, 1);
    // The subscription keeps the stored state.
    let status: String = sqlx::query_scalar("SELECT status FROM subscriptions WHERE id = $1")
        .bind(subscription)
        .fetch_one(&base)
        .await
        .unwrap();
    assert_eq!(status, "active");

    // A deletion request waits for a person.
    let id = correction(
        &base,
        &s,
        staff,
        "deletion_request",
        json!({"schema_version": 1, "user_id": s.user}),
    )
    .await;
    let result = apply(&worker, &s, id).await.unwrap();
    assert!(result.starts_with("account deletion scheduled until "));
    let status: String = sqlx::query_scalar("SELECT status FROM support_corrections WHERE id = $1")
        .bind(id)
        .fetch_one(&base)
        .await
        .unwrap();
    assert_eq!(status, "applied");
    let target_retained: bool =
        sqlx::query_scalar("SELECT params ? 'user_id' FROM support_corrections WHERE id = $1")
            .bind(id)
            .fetch_one(&base)
            .await
            .unwrap();
    assert!(!target_retained);
    let (request_status, purge_at): (String, chrono::DateTime<chrono::Utc>) =
        sqlx::query_as("SELECT status, purge_at FROM account_deletion_requests WHERE user_id = $1")
            .bind(s.user)
            .fetch_one(&base)
            .await
            .unwrap();
    assert_eq!(request_status, "pending");
    assert!(purge_at > chrono::Utc::now());
}

/// A `subscription_reverify` correction that waits for the store.
async fn queued_reverification(base: &PgPool, worker: &PgPool, s: &Seed) -> Uuid {
    let staff = staff(base).await;
    let id = correction(
        base,
        s,
        staff,
        "subscription_reverify",
        json!({"schema_version": 1}),
    )
    .await;
    assert_eq!(
        apply(worker, s, id).await.as_deref(),
        Some("re-verification queued")
    );
    id
}

/// The path of production without a store client: outbox, NATS, the registered consumer. The
/// request ends as `failed` with the reason; it is not lost, not dead-lettered and not retried.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_reverification_without_a_store_client_fails_in_the_open(base: PgPool) {
    let s = seed(&base).await;
    let worker = worker_pool(&base).await;
    let subscription = subscription(&worker, s.ws, "tx-no-client").await;
    let id = queued_reverification(&base, &worker, &s).await;

    let js = jetstream::new(events::connect(&nats_url()).await.unwrap());
    events::ensure_streams(&js, 1).await.unwrap();
    let (stop_tx, stop_rx) = tokio::sync::watch::channel(false);
    let stopped = |mut rx: tokio::sync::watch::Receiver<bool>| async move {
        let _ = rx.wait_for(|stop| *stop).await;
    };
    let relay_task = tokio::spawn(relay::run(
        worker.clone(),
        js.clone(),
        relay::RelayConfig::default(),
        stopped(stop_rx.clone()),
    ));
    // The registered settings; only the durable name is new, because the NATS server is shared.
    let (mut config, handler) = worker::background::reverify_consumer();
    config.name = format!("test-reverify-{}", s.ws);
    let name = config.name.clone();
    let consumer_task = tokio::spawn(consumer::run(
        worker.clone(),
        js.clone(),
        config,
        handler,
        stopped(stop_rx.clone()),
    ));

    assert!(
        wait_for(15, || async {
            correction_status(&base, id).await != "pending"
        })
        .await,
        "the request has no consumer"
    );
    assert_eq!(correction_status(&base, id).await, "failed");
    let result = correction_result(&base, id).await;
    assert!(
        result.contains("no store client is configured for \"app_store\""),
        "{result}"
    );
    assert_eq!(audit_rows(&base, id).await, 1);
    // The event is done: the marker is committed with the final state, so there is no retry.
    let done: i64 = sqlx::query_scalar("SELECT count(*) FROM processed_events WHERE consumer = $1")
        .bind(&name)
        .fetch_one(&base)
        .await
        .unwrap();
    assert_eq!(done, 1);
    // Fail closed: the stored subscription did not change and no entitlement appeared.
    let (status, entitlements): (String, i64) = sqlx::query_as(
        "SELECT status, (SELECT count(*) FROM entitlements) FROM subscriptions WHERE id = $1",
    )
    .bind(subscription)
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!((status.as_str(), entitlements), ("active", 0));

    stop_tx.send(true).unwrap();
    let _ = tokio::join!(relay_task, consumer_task);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn the_store_client_follows_the_source_and_a_bad_answer_ends_the_request(base: PgPool) {
    let s = seed(&base).await;
    let worker = worker_pool(&base).await;
    subscription(&worker, s.ws, "tx-source").await;
    let clients = |source, reply| {
        StoreClients::default().with(source, std::sync::Arc::new(FakeStore::new(vec![reply])))
    };
    let answer = from_store(s.ws, "tx-source", chrono::Utc::now());

    // A client of another source is not used.
    let id = queued_reverification(&base, &worker, &s).await;
    let result = reverify(&worker, &s, id, &clients(Source::Web, Ok(answer.clone()))).await;
    assert!(result.contains("no store client"), "{result}");
    assert_eq!(correction_status(&base, id).await, "failed");

    // An answer that cannot apply, and an error text longer than the column.
    let mut endless = answer.clone();
    endless.period_ends_at = None;
    for reply in [Ok(endless), Err(StoreError::Call("x".repeat(2000)))] {
        let id = queued_reverification(&base, &worker, &s).await;
        reverify(&worker, &s, id, &clients(Source::AppStore, reply)).await;
        assert_eq!(correction_status(&base, id).await, "failed");
        assert_eq!(audit_rows(&base, id).await, 1);
    }

    let id = queued_reverification(&base, &worker, &s).await;
    assert_eq!(
        reverify(&worker, &s, id, &clients(Source::AppStore, Ok(answer))).await,
        "1 subscription re-verified"
    );
    assert_eq!(correction_status(&base, id).await, "applied");
}

/// An open `other_workspace` request of `ws`, as the refused sync leaves it.
async fn waiting_request(base: &PgPool, ws: Uuid, external_id: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO support_requests (id, workspace_id, topic, title, diagnostics)
         VALUES ($1, $2, 'subscription', 'Subscription is live in another workspace', $3)",
    )
    .bind(id)
    .bind(ws)
    .bind(
        json!({"schema_version": 1, "kind": "other_workspace", "source": "app_store",
                 "external_id": external_id}),
    )
    .execute(base)
    .await
    .unwrap();
    id
}

async fn request_status(base: &PgPool, id: Uuid) -> String {
    sqlx::query_scalar("SELECT status FROM support_requests WHERE id = $1")
        .bind(id)
        .fetch_one(base)
        .await
        .unwrap()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_waiting_subscription_is_applied_when_the_other_workspace_ends(base: PgPool) {
    let s = seed(&base).await;
    let other = seed(&base).await;
    let worker = worker_pool(&base).await;
    let held = subscription(&worker, other.ws, "tx-wait").await;
    let request = waiting_request(&base, s.ws, "tx-wait").await;
    let answer = from_store(s.ws, "tx-wait", chrono::Utc::now());

    // A member's own request with the same diagnostics is not in the queue.
    let forged = waiting_request(&base, s.ws, "tx-wait").await;
    sqlx::query("UPDATE support_requests SET created_by = $2 WHERE id = $1")
        .bind(forged)
        .bind(s.user)
        .execute(&base)
        .await
        .unwrap();

    // Live in the other workspace: the store is not asked.
    let none = FakeStore::default();
    assert_eq!(
        billing::apply::apply_waiting(&worker, &none).await.unwrap(),
        0
    );
    assert_eq!(request_status(&base, request).await, "open");

    sqlx::query("UPDATE subscriptions SET status = 'expired' WHERE id = $1")
        .bind(held)
        .execute(&base)
        .await
        .unwrap();

    // The token of another workspace changes nothing.
    let wrong = from_store(other.ws, "tx-wait", chrono::Utc::now());
    let store = FakeStore::new(vec![Ok(wrong)]);
    assert_eq!(
        billing::apply::apply_waiting(&worker, &store)
            .await
            .unwrap(),
        0
    );
    assert_eq!(request_status(&base, request).await, "open");

    let store = FakeStore::new(vec![Ok(answer)]);
    assert_eq!(
        billing::apply::apply_waiting(&worker, &store)
            .await
            .unwrap(),
        1
    );
    assert_eq!(request_status(&base, request).await, "resolved");
    let live: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM subscriptions
         WHERE workspace_id = $1 AND external_id = 'tx-wait' AND status = 'active'",
    )
    .bind(s.ws)
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(live, 1);
    let messages: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM support_messages WHERE request_id = $1 AND author_kind = 'system'",
    )
    .bind(request)
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(messages, 1);

    // A reopened request is not applied again.
    sqlx::query("UPDATE support_requests SET status = 'open' WHERE id = $1")
        .bind(request)
        .execute(&base)
        .await
        .unwrap();

    // A second run finds no waiting request.
    assert_eq!(
        billing::apply::apply_waiting(&worker, &none).await.unwrap(),
        0
    );
}
