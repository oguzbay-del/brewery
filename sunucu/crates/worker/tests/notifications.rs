//! Notifications (T2.24): measurement -> alert rule -> notification -> push to a fake APNs.
//! Needs PostgreSQL (`DATABASE_URL`) and NATS (`NATS_URL`, compose default).

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod common;

use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

use async_nats::jetstream;
use chrono::{DateTime, Utc};
use common::{Fake, Seed, nats_url, seed, wait_for, worker_pool};
use db::outbox::{Entity, NewOutboxEvent, enqueue};
use events::{
    consumer::{self, ConsumerConfig, Event, Handler},
    relay,
};
use notifier::{
    alert::AlertHandler,
    apns::ApnsConfig,
    deliver::{Deliverer, DeliveryHandler, Outcome, RETRY_WINDOW, deliver_one},
    enter_workspace,
    smtp::SmtpConfig,
    tick,
};
use serde_json::json;
use sqlx::PgPool;
use tokio::sync::watch;
use uuid::Uuid;

fn apns(fake: &Fake) -> Deliverer {
    Deliverer::new(
        Some(ApnsConfig {
            base_url: Some(fake.url.clone()),
            topic: "app.demleme.test".to_owned(),
            signer: None,
        }),
        None,
    )
}

async fn add_push_target(base: &PgPool, user: Uuid, token: &str) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO push_targets (id, user_id, environment, token) VALUES ($1, $2, 'sandbox', $3)",
    )
    .bind(id)
    .bind(user)
    .bind(token)
    .execute(base)
    .await
    .unwrap();
    id
}

async fn add_rule(base: &PgPool, s: &Seed, priority: i16) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO alert_rules (id, workspace_id, name, condition, priority)
         VALUES ($1, $2, 'Too warm', $3, $4)",
    )
    .bind(id)
    .bind(s.ws)
    .bind(json!({"schema_version": 1, "measurement": "temp_c", "op": "gt", "value": 22.0}))
    .bind(priority)
    .execute(base)
    .await
    .unwrap();
    id
}

async fn add_measurement(base: &PgPool, s: &Seed, value: f64) {
    sqlx::query("SELECT create_measurement_partition(current_date)")
        .execute(base)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO measurements (id, workspace_id, batch_id, kind, value, measured_at, source,
                                   created_by)
         VALUES ($1, $2, $3, 'temp_c', $4, now(), 'manual', $5)",
    )
    .bind(Uuid::now_v7())
    .bind(s.ws)
    .bind(s.batch)
    .bind(value)
    .bind(s.user)
    .execute(base)
    .await
    .unwrap();
}

async fn emit_measurement_event(base: &PgPool, s: &Seed) {
    let mut tx = base.begin().await.unwrap();
    enqueue(
        &mut tx,
        &NewOutboxEvent {
            topic: "batch.measurement_added".to_owned(),
            workspace_id: Some(s.ws),
            entity: Some(Entity {
                kind: "batch".to_owned(),
                id: s.batch,
                version: 1,
            }),
            data: Some(json!({"count": 1})),
        },
    )
    .await
    .unwrap();
    tx.commit().await.unwrap();
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn measurement_to_rule_to_notification_to_apns(base: PgPool) {
    let s = seed(&base).await;
    let fake = Fake::start(|_| (200, json!({}))).await;
    add_push_target(&base, s.user, "abcdef0123456789").await;
    add_rule(&base, &s, 1).await;
    let pool = worker_pool(&base).await;

    let client = events::connect(&nats_url()).await.unwrap();
    let js = jetstream::new(client);
    events::ensure_streams(&js, 1).await.unwrap();
    let (stop_tx, stop_rx) = watch::channel(false);
    let stopped = |mut rx: watch::Receiver<bool>| async move {
        while !*rx.borrow() {
            if rx.changed().await.is_err() {
                return;
            }
        }
    };
    let relay_task = tokio::spawn(relay::run(
        pool.clone(),
        js.clone(),
        relay::RelayConfig::default(),
        stopped(stop_rx.clone()),
    ));
    let alert_task = tokio::spawn(consumer::run(
        pool.clone(),
        js.clone(),
        ConsumerConfig::new(
            &format!("test-alerts-{}", s.ws),
            &format!("ev.{}.batch.>", s.ws),
        ),
        Arc::new(AlertHandler),
        stopped(stop_rx.clone()),
    ));
    let delivery_task = tokio::spawn(consumer::run(
        pool.clone(),
        js.clone(),
        ConsumerConfig::new(
            &format!("test-delivery-{}", s.ws),
            &format!("ev.{}.notification.>", s.ws),
        ),
        Arc::new(DeliveryHandler::new(Arc::new(apns(&fake)))),
        stopped(stop_rx.clone()),
    ));

    // A cool measurement fires nothing; a warm one fires the rule.
    add_measurement(&base, &s, 19.0).await;
    emit_measurement_event(&base, &s).await;
    tokio::time::sleep(std::time::Duration::from_millis(800)).await;
    assert!(fake.seen().is_empty());

    add_measurement(&base, &s, 23.4).await;
    emit_measurement_event(&base, &s).await;
    assert!(
        wait_for(15, || async { !fake.seen().is_empty() }).await,
        "no push arrived"
    );

    let push = fake.seen().remove(0);
    assert_eq!(push.method, "POST");
    assert_eq!(push.path, "/3/device/abcdef0123456789");
    assert_eq!(push.header("apns-topic"), Some("app.demleme.test"));
    assert_eq!(push.header("apns-priority"), Some("10"));
    assert_eq!(push.body["aps"]["interruption-level"], "time-sensitive");
    assert_eq!(
        push.body["aps"]["alert"]["title-loc-key"],
        "notification.alert.threshold"
    );

    // The push reaches the fake before the consumer transaction commits: wait for the commit.
    let committed = wait_for(10, || {
        let base = base.clone();
        async move {
            sqlx::query_scalar::<_, i64>(
                "SELECT count(*) FROM notifications WHERE delivered_at IS NOT NULL",
            )
            .fetch_one(&base)
            .await
            .unwrap()
                == 1
        }
    })
    .await;
    assert!(committed, "delivery was not committed");
    let (status, delivered, kind): (String, bool, String) = sqlx::query_as(
        "SELECT status, delivered_at IS NOT NULL, kind FROM notifications WHERE workspace_id = $1",
    )
    .bind(s.ws)
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(
        (status.as_str(), delivered, kind.as_str()),
        ("open", true, "alert.threshold")
    );
    let sent: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM notification_events WHERE workspace_id = $1 AND kind = 'sent'",
    )
    .bind(s.ws)
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(sent, 1);

    // The same event again in the same cooldown window: no second notification, no second push.
    emit_measurement_event(&base, &s).await;
    tokio::time::sleep(std::time::Duration::from_millis(1500)).await;
    let count: i64 =
        sqlx::query_scalar("SELECT count(*) FROM notifications WHERE workspace_id = $1")
            .bind(s.ws)
            .fetch_one(&base)
            .await
            .unwrap();
    assert_eq!(count, 1);
    assert_eq!(fake.seen().len(), 1);

    stop_tx.send(true).unwrap();
    let _ = tokio::join!(relay_task, alert_task, delivery_task);
}

async fn insert_notification(base: &PgPool, s: &Seed, priority: i16) -> Uuid {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO notifications (id, workspace_id, recipient_member_id, priority, kind, text_key,
                                   deliver_after)
         VALUES ($1, $2, $3, $4, 'alert.threshold', 'notification.alert.threshold', '2000-01-01')",
    )
    .bind(id)
    .bind(s.ws)
    .bind(s.member)
    .bind(priority)
    .execute(base)
    .await
    .unwrap();
    id
}

async fn deliver(pool: &PgPool, d: &Deliverer, s: &Seed, id: Uuid, now: DateTime<Utc>) -> Outcome {
    let mut tx = pool.begin().await.unwrap();
    enter_workspace(&mut tx, s.ws).await.unwrap();
    let out = deliver_one(&mut tx, d, s.ws, id, now).await.unwrap();
    tx.commit().await.unwrap();
    out
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn transient_push_stays_due_until_accepted(base: PgPool) {
    let s = seed(&base).await;
    let fail_once = AtomicBool::new(true);
    let fake = Fake::start(move |_| {
        if fail_once.swap(false, Ordering::Relaxed) {
            (503, json!({"reason": "ServiceUnavailable"}))
        } else {
            (200, json!({}))
        }
    })
    .await;
    add_push_target(&base, s.user, "aa22").await;
    let pool = worker_pool(&base).await;
    let d = apns(&fake);
    let id = insert_notification(&base, &s, 1).await;
    let now = Utc::now();

    assert_eq!(tick::run_due(&pool, &d, now).await.unwrap(), 0);
    assert_eq!(fake.seen().len(), 1);
    let delivered_at: Option<DateTime<Utc>> =
        sqlx::query_scalar("SELECT delivered_at FROM notifications WHERE id = $1")
            .bind(id)
            .fetch_one(&base)
            .await
            .unwrap();
    assert!(delivered_at.is_none());

    assert_eq!(tick::run_due(&pool, &d, now).await.unwrap(), 1);
    assert_eq!(tick::run_due(&pool, &d, now).await.unwrap(), 0);
    assert_eq!(fake.seen().len(), 2);
    let sent_events: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM notification_events WHERE notification_id = $1 AND kind = 'sent'",
    )
    .bind(id)
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(sent_events, 1);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn quiet_hours_defer_but_critical_goes_through(base: PgPool) {
    let s = seed(&base).await;
    let fake = Fake::start(|_| (200, json!({}))).await;
    add_push_target(&base, s.user, "aa11").await;
    sqlx::query(
        "INSERT INTO notification_preferences (id, workspace_id, user_id, timezone, quiet_start,
                                                quiet_end)
         VALUES ($1, $2, $3, 'UTC', '22:00', '07:00')",
    )
    .bind(Uuid::now_v7())
    .bind(s.ws)
    .bind(s.user)
    .execute(&base)
    .await
    .unwrap();
    let pool = worker_pool(&base).await;
    let d = apns(&fake);
    let night: DateTime<Utc> = "2026-11-20T23:30:00Z".parse().unwrap();
    let morning: DateTime<Utc> = "2026-11-21T07:00:00Z".parse().unwrap();

    let normal = insert_notification(&base, &s, 2).await;
    let critical = insert_notification(&base, &s, 1).await;
    assert_eq!(
        deliver(&pool, &d, &s, normal, night).await,
        Outcome::Deferred(morning)
    );
    assert!(matches!(
        deliver(&pool, &d, &s, critical, night).await,
        Outcome::Delivered { pushes: 1, .. }
    ));
    assert_eq!(fake.seen().len(), 1);

    // The tick delivers the deferred one once the quiet time is over, and only once.
    let handled = tick::run_due(&pool, &d, night).await.unwrap();
    assert_eq!(handled, 0);
    assert_eq!(tick::run_due(&pool, &d, morning).await.unwrap(), 1);
    assert_eq!(fake.seen().len(), 2);
    assert_eq!(tick::run_due(&pool, &d, morning).await.unwrap(), 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn low_priority_goes_to_the_summary_and_snooze_wakes(base: PgPool) {
    let s = seed(&base).await;
    let fake = Fake::start(|_| (200, json!({}))).await;
    add_push_target(&base, s.user, "bb22").await;
    sqlx::query(
        "INSERT INTO notification_preferences (id, workspace_id, user_id, timezone, daily_summary)
         VALUES ($1, $2, $3, 'UTC', true)",
    )
    .bind(Uuid::now_v7())
    .bind(s.ws)
    .bind(s.user)
    .execute(&base)
    .await
    .unwrap();
    let pool = worker_pool(&base).await;
    let d = apns(&fake);
    let now: DateTime<Utc> = "2026-11-20T12:00:00Z".parse().unwrap();

    let low = insert_notification(&base, &s, 3).await;
    assert!(matches!(
        deliver(&pool, &d, &s, low, now).await,
        Outcome::Delivered { pushes: 0, .. }
    ));
    assert!(fake.seen().is_empty());
    let suppressed: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM notification_events WHERE notification_id = $1 AND kind = 'suppressed'",
    )
    .bind(low)
    .fetch_one(&base)
    .await
    .unwrap();
    assert_eq!(suppressed, 1);

    // The summary is due once per local day.
    let handled = tick::run_due(&pool, &d, now).await.unwrap();
    assert_eq!(handled, 1);
    assert_eq!(tick::run_due(&pool, &d, now).await.unwrap(), 0);

    // A snoozed notification wakes up and is pushed.
    let snoozed = insert_notification(&base, &s, 2).await;
    sqlx::query(
        "UPDATE notifications SET status = 'snoozed', snoozed_until = $2, delivered_at = $2
         WHERE id = $1",
    )
    .bind(snoozed)
    .bind(now)
    .execute(&base)
    .await
    .unwrap();
    assert_eq!(
        tick::run_due(&pool, &d, now + chrono::Duration::minutes(1))
            .await
            .unwrap(),
        1
    );
    assert_eq!(fake.seen().len(), 1);
    let status: String = sqlx::query_scalar("SELECT status FROM notifications WHERE id = $1")
        .bind(snoozed)
        .fetch_one(&base)
        .await
        .unwrap();
    assert_eq!(status, "open");
}

/// How many pushes the fake APNs got for one token.
fn pushes_to(fake: &Fake, token: &str) -> usize {
    let path = format!("/3/device/{token}");
    fake.seen().iter().filter(|s| s.path == path).count()
}

async fn is_delivered(base: &PgPool, id: Uuid) -> bool {
    sqlx::query_scalar("SELECT delivered_at IS NOT NULL FROM notifications WHERE id = $1")
        .bind(id)
        .fetch_one(base)
        .await
        .unwrap()
}

/// A fake APNs that accepts each token, but `flaky` gets 503 while `down` is true.
async fn flaky_apns(flaky: &'static str, down: Arc<AtomicBool>) -> Fake {
    Fake::start(move |seen| {
        if seen.path.ends_with(flaky) && down.load(Ordering::Relaxed) {
            (503, json!({"reason": "ServiceUnavailable"}))
        } else {
            (200, json!({}))
        }
    })
    .await
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_retry_reaches_only_the_target_that_did_not_accept(base: PgPool) {
    let s = seed(&base).await;
    let down = Arc::new(AtomicBool::new(true));
    let fake = flaky_apns("bb02", down.clone()).await;
    add_push_target(&base, s.user, "aa01").await;
    add_push_target(&base, s.user, "bb02").await;
    let id = insert_notification(&base, &s, 1).await;
    let now = Utc::now();

    // The consumer of `notification.created` makes the first attempt. The event is done, but the
    // notification stays due for the tick.
    {
        let pool = worker_pool(&base).await;
        let handler = DeliveryHandler::new(Arc::new(apns(&fake)));
        let event = Event {
            id: Uuid::now_v7(),
            subject: String::new(),
            topic: notifier::CREATED_TOPIC.to_owned(),
            workspace_id: Some(s.ws),
            body: json!({"entity": {"id": id}}),
            attempt: 1,
        };
        let mut tx = pool.begin().await.unwrap();
        handler.handle(&event, &mut tx).await.unwrap();
        tx.commit().await.unwrap();
        pool.close().await;
    }
    assert_eq!((pushes_to(&fake, "aa01"), pushes_to(&fake, "bb02")), (1, 1));
    assert!(!is_delivered(&base, id).await, "one target is still open");

    // A new pool and a new deliverer: the state survives a restart of the worker.
    let pool = worker_pool(&base).await;
    let d = apns(&fake);
    let later = now + chrono::Duration::seconds(30);
    assert_eq!(tick::run_due(&pool, &d, later).await.unwrap(), 0);
    assert_eq!((pushes_to(&fake, "aa01"), pushes_to(&fake, "bb02")), (1, 2));

    down.store(false, Ordering::Relaxed);
    let later = later + chrono::Duration::seconds(30);
    assert_eq!(tick::run_due(&pool, &d, later).await.unwrap(), 1);
    assert_eq!((pushes_to(&fake, "aa01"), pushes_to(&fake, "bb02")), (1, 3));
    assert!(is_delivered(&base, id).await);
    assert_eq!(tick::run_due(&pool, &d, later).await.unwrap(), 0);
    assert_eq!(fake.seen().len(), 4);
    // A repeat in the crash window replaces the first alert on the device.
    let collapse = id.to_string();
    assert!(
        fake.seen()
            .iter()
            .all(|p| p.header("apns-collapse-id") == Some(collapse.as_str()))
    );
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_permanent_push_failure_is_not_retried(base: PgPool) {
    let s = seed(&base).await;
    let fake = Fake::start(|seen| match seen.path.rsplit('/').next() {
        Some("cc01") => (410, json!({"reason": "Unregistered"})),
        Some("cc02") => (400, json!({"reason": "DeviceTokenNotForTopic"})),
        _ => (503, json!({"reason": "ServiceUnavailable"})),
    })
    .await;
    for token in ["cc01", "cc02", "cc03"] {
        add_push_target(&base, s.user, token).await;
    }
    let pool = worker_pool(&base).await;
    let d = apns(&fake);
    let id = insert_notification(&base, &s, 1).await;
    let now = Utc::now();
    for step in 0..3 {
        tick::run_due(&pool, &d, now + chrono::Duration::seconds(30 * step))
            .await
            .unwrap();
    }
    assert_eq!(pushes_to(&fake, "cc01"), 1);
    assert_eq!(pushes_to(&fake, "cc02"), 1);
    assert_eq!(pushes_to(&fake, "cc03"), 3);
    assert!(!is_delivered(&base, id).await);
    let left: Vec<String> = sqlx::query_scalar("SELECT token FROM push_targets ORDER BY token")
        .fetch_all(&base)
        .await
        .unwrap();
    assert_eq!(left, ["cc02", "cc03"], "the dead token is deleted");
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_partial_delivery_gives_up_after_the_retry_window(base: PgPool) {
    let s = seed(&base).await;
    let fake = flaky_apns("dd02", Arc::new(AtomicBool::new(true))).await;
    add_push_target(&base, s.user, "dd01").await;
    let bad = add_push_target(&base, s.user, "dd02").await;
    let pool = worker_pool(&base).await;
    let d = apns(&fake);
    let id = insert_notification(&base, &s, 1).await;
    let now = Utc::now();

    assert_eq!(tick::run_due(&pool, &d, now).await.unwrap(), 1);
    let last = now + RETRY_WINDOW;
    assert_eq!(tick::run_due(&pool, &d, last).await.unwrap(), 1);
    assert!(is_delivered(&base, id).await);
    assert_eq!(tick::run_due(&pool, &d, last).await.unwrap(), 0);
    assert_eq!((pushes_to(&fake, "dd01"), pushes_to(&fake, "dd02")), (1, 2));
    // The failure is on record, not silent.
    let result: String = sqlx::query_scalar(
        "SELECT push_result FROM notification_events
         WHERE notification_id = $1 AND push_target_id = $2",
    )
    .bind(id)
    .bind(bad)
    .fetch_one(&base)
    .await
    .unwrap();
    assert!(result.starts_with("gave up: 503"), "{result}");
    let error: Option<String> =
        sqlx::query_scalar("SELECT last_error FROM push_targets WHERE id = $1")
            .bind(bad)
            .fetch_one(&base)
            .await
            .unwrap();
    assert!(error.unwrap().starts_with("503"));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_snoozed_notification_wakes_on_every_target(base: PgPool) {
    let s = seed(&base).await;
    let down = Arc::new(AtomicBool::new(true));
    let fake = flaky_apns("ee02", down.clone()).await;
    add_push_target(&base, s.user, "ee01").await;
    add_push_target(&base, s.user, "ee02").await;
    let pool = worker_pool(&base).await;
    let d = apns(&fake);
    let id = insert_notification(&base, &s, 1).await;
    let now = Utc::now();
    assert_eq!(tick::run_due(&pool, &d, now).await.unwrap(), 1);

    // The user postpones it while one target is still open: no retry until it wakes. The API
    // writes the status and the `snoozed` event in one transaction.
    let wake = now + chrono::Duration::minutes(10);
    sqlx::query(
        "INSERT INTO notification_events (id, workspace_id, notification_id, kind)
         VALUES ($1, $2, $3, 'snoozed')",
    )
    .bind(Uuid::now_v7())
    .bind(s.ws)
    .bind(id)
    .execute(&base)
    .await
    .unwrap();
    sqlx::query("UPDATE notifications SET status = 'snoozed', snoozed_until = $2 WHERE id = $1")
        .bind(id)
        .bind(wake)
        .execute(&base)
        .await
        .unwrap();
    let early = now + chrono::Duration::minutes(1);
    assert_eq!(tick::run_due(&pool, &d, early).await.unwrap(), 0);
    assert_eq!((pushes_to(&fake, "ee01"), pushes_to(&fake, "ee02")), (1, 1));

    // The wake-up is a new round: both targets get it, and its retry skips the accepted one.
    assert_eq!(tick::run_due(&pool, &d, wake).await.unwrap(), 1);
    assert_eq!((pushes_to(&fake, "ee01"), pushes_to(&fake, "ee02")), (2, 2));
    down.store(false, Ordering::Relaxed);
    let later = wake + chrono::Duration::seconds(30);
    assert_eq!(tick::run_due(&pool, &d, later).await.unwrap(), 1);
    assert_eq!((pushes_to(&fake, "ee01"), pushes_to(&fake, "ee02")), (2, 3));
    assert!(is_delivered(&base, id).await);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn quiet_hours_during_a_retry_do_not_repeat_the_accepted_push(base: PgPool) {
    let s = seed(&base).await;
    let down = Arc::new(AtomicBool::new(true));
    let fake = flaky_apns("ff02", down.clone()).await;
    add_push_target(&base, s.user, "ff01").await;
    add_push_target(&base, s.user, "ff02").await;
    sqlx::query(
        "INSERT INTO notification_preferences (id, workspace_id, user_id, timezone, quiet_start,
                                                quiet_end)
         VALUES ($1, $2, $3, 'UTC', '22:00', '07:00')",
    )
    .bind(Uuid::now_v7())
    .bind(s.ws)
    .bind(s.user)
    .execute(&base)
    .await
    .unwrap();
    let pool = worker_pool(&base).await;
    let d = apns(&fake);
    let id = insert_notification(&base, &s, 2).await;
    let evening: DateTime<Utc> = "2026-11-20T21:59:45Z".parse().unwrap();
    let night: DateTime<Utc> = "2026-11-20T22:00:15Z".parse().unwrap();
    let morning: DateTime<Utc> = "2026-11-21T07:00:00Z".parse().unwrap();

    assert!(matches!(
        deliver(&pool, &d, &s, id, evening).await,
        Outcome::Partial { pushes: 1, .. }
    ));
    down.store(false, Ordering::Relaxed);
    assert_eq!(
        deliver(&pool, &d, &s, id, night).await,
        Outcome::Deferred(morning)
    );
    assert_eq!((pushes_to(&fake, "ff01"), pushes_to(&fake, "ff02")), (1, 1));
    assert!(matches!(
        deliver(&pool, &d, &s, id, morning).await,
        Outcome::Delivered { pushes: 1, .. }
    ));
    assert_eq!((pushes_to(&fake, "ff01"), pushes_to(&fake, "ff02")), (1, 2));
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_mail_failure_does_not_repeat_the_accepted_push(base: PgPool) {
    let s = seed(&base).await;
    let fake = Fake::start(|_| (200, json!({}))).await;
    add_push_target(&base, s.user, "ab01").await;
    let id = insert_notification(&base, &s, 1).await;
    sqlx::query("UPDATE notifications SET kind = 'support.reply' WHERE id = $1")
        .bind(id)
        .execute(&base)
        .await
        .unwrap();
    // A closed port: the relay is down.
    let port = {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        listener.local_addr().unwrap().port()
    };
    let d = Deliverer::new(
        Some(ApnsConfig {
            base_url: Some(fake.url.clone()),
            topic: "app.demleme.test".to_owned(),
            signer: None,
        }),
        Some(SmtpConfig {
            host: "127.0.0.1".to_owned(),
            port,
            from: "no-reply@gristora.local".to_owned(),
        }),
    );
    let pool = worker_pool(&base).await;
    let now = Utc::now();
    for step in 0..3 {
        tick::run_due(&pool, &d, now + chrono::Duration::seconds(30 * step))
            .await
            .unwrap();
    }
    assert_eq!(pushes_to(&fake, "ab01"), 1);
    assert!(!is_delivered(&base, id).await, "the mail is still open");
}
