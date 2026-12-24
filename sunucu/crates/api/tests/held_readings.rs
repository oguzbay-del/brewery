//! Held device readings (#1924): a reading of a vessel without a batch waits for a late placement,
//! transfer, split or merge entry. The API runs on PostgreSQL. The test gives the outbox events to
//! the worker handlers itself, so it needs no NATS.

#![allow(clippy::unwrap_used, clippy::expect_used)]

mod domain;
mod support;

use axum::http::StatusCode;
use chrono::{DateTime, Duration, DurationRound, Utc};
use devices::{Reading, apply::ReadingHandler, held::HeldReadingHandler, intake};
use domain::{World, ipa, post, published_recipe, world};
use events::consumer::{Event, Handler};
use notifier::alert::AlertHandler;
use serde_json::{Value, json};
use sqlx::{PgPool, postgres::PgPoolOptions};
use uuid::Uuid;

struct Setup {
    w: World,
    worker: PgPool,
    ingest: PgPool,
    version: Value,
    /// A whole minute, three hours ago.
    start: DateTime<Utc>,
}

async fn setup(pool: &PgPool) -> Setup {
    let w = world(pool).await;
    sqlx::query("UPDATE workspaces SET mode = 'business' WHERE id = $1")
        .bind(w.ws)
        .execute(pool)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO entitlements (id, workspace_id, feature, source, valid_from, valid_until)
         VALUES ($1, $2, $3, 'promo', now() - interval '1 day', now() + interval '1 day')",
    )
    .bind(Uuid::now_v7())
    .bind(w.ws)
    .bind(billing::PAID_FEATURE)
    .execute(pool)
    .await
    .unwrap();
    let worker = PgPoolOptions::new()
        .max_connections(3)
        .after_connect(|conn, _| {
            Box::pin(async move {
                sqlx::query("SET ROLE app_worker").execute(conn).await?;
                Ok(())
            })
        })
        .connect_with((*pool.connect_options()).clone())
        .await
        .unwrap();
    let ingest = support::app_pool(pool).await;
    let (_, version) = published_recipe(&w, ipa()).await;
    Setup {
        w,
        worker,
        ingest,
        version: json!(version),
        start: (Utc::now() - Duration::hours(3))
            .duration_trunc(Duration::minutes(1))
            .unwrap(),
    }
}

impl Setup {
    fn at(&self, minutes: i64) -> DateTime<Utc> {
        self.start + Duration::minutes(minutes)
    }

    async fn batch(&self) -> Uuid {
        let r = post(
            &self.w,
            "/batches",
            json!({"recipe_version_id": self.version}),
        )
        .await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
        r.body["id"].as_str().unwrap().parse().unwrap()
    }

    /// A clean vessel and a device on it.
    async fn vessel(&self, code: &str) -> (Uuid, intake::Device) {
        let (vessel, device) = (Uuid::now_v7(), Uuid::now_v7());
        sqlx::query(
            "INSERT INTO vessels (id, workspace_id, code, kind, capacity_l, cleaning_status)
             VALUES ($1, $2, $3, 'fermenter', 200, 'clean')",
        )
        .bind(vessel)
        .bind(self.w.ws)
        .bind(code)
        .execute(&self.w.pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO devices (id, workspace_id, kind, name, ingest_key_hash, vessel_id)
             VALUES ($1, $2, 'other', $3, $4, $5)",
        )
        .bind(device)
        .bind(self.w.ws)
        .bind(code)
        .bind(devices::key_hash(&devices::new_key()))
        .bind(vessel)
        .execute(&self.w.pool)
        .await
        .unwrap();
        let device = intake::Device {
            id: device,
            workspace_id: self.w.ws,
            kind: "other".to_owned(),
            calibration: None,
        };
        (vessel, device)
    }

    /// Stores one `sg` reading as `ingest` does.
    async fn send(&self, device: &intake::Device, sg: f64, at: DateTime<Utc>) {
        let mut tx = self.ingest.begin().await.unwrap();
        let reading = Reading {
            kind: "sg".to_owned(),
            value: sg,
        };
        intake::store(&mut tx, device, vec![reading], at, None)
            .await
            .unwrap();
        tx.commit().await.unwrap();
    }

    /// Gives every new outbox event to both handlers, also the events that they write.
    /// Returns the topics.
    async fn pump(&self) -> Vec<String> {
        let mut topics = Vec::new();
        loop {
            let rows: Vec<(Uuid, String, Option<Uuid>, Value)> = sqlx::query_as(
                "UPDATE outbox SET published_at = now() WHERE published_at IS NULL
                 RETURNING id, topic, workspace_id, payload",
            )
            .fetch_all(&self.w.pool)
            .await
            .unwrap();
            if rows.is_empty() {
                return topics;
            }
            for (id, topic, workspace_id, payload) in rows {
                let event = Event {
                    id,
                    subject: String::new(),
                    body: events::envelope(&topic, workspace_id, &payload, Utc::now()),
                    topic: topic.clone(),
                    workspace_id,
                    attempt: 1,
                };
                let mut tx = self.worker.begin().await.unwrap();
                ReadingHandler.handle(&event, &mut tx).await.unwrap();
                HeldReadingHandler.handle(&event, &mut tx).await.unwrap();
                AlertHandler.handle(&event, &mut tx).await.unwrap();
                tx.commit().await.unwrap();
                topics.push(topic);
            }
        }
    }

    async fn place(&self, vessel: Uuid, batch: Uuid, at: DateTime<Utc>) {
        let r = post(
            &self.w,
            &format!("/vessels/{vessel}/placements"),
            json!({"batch_id": batch, "volume_l": 50, "occurred_at": at}),
        )
        .await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.body);
    }

    async fn transfer(&self, kind: &str, from: Uuid, to: Uuid, volume: f64, at: DateTime<Utc>) {
        let r = post(
            &self.w,
            &format!("/vessels/{from}/transfers"),
            json!({"target_vessel_id": to, "volume_l": volume, "kind": kind, "occurred_at": at}),
        )
        .await;
        assert_eq!(r.status, StatusCode::CREATED, "{kind}: {}", r.body);
    }

    async fn values(&self, device: &intake::Device) -> Vec<(Uuid, f64)> {
        sqlx::query_as(
            "SELECT batch_id, value FROM measurements WHERE device_id = $1 ORDER BY measured_at",
        )
        .bind(device.id)
        .fetch_all(&self.w.pool)
        .await
        .unwrap()
    }

    /// An alert rule that every `sg` reading of the test fires, and a member who gets it.
    async fn alert_rule(&self) {
        sqlx::query(
            "INSERT INTO workspace_members (id, workspace_id, user_id) VALUES ($1, $2, $3)",
        )
        .bind(Uuid::now_v7())
        .bind(self.w.ws)
        .bind(self.w.admin)
        .execute(&self.w.pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO alert_rules (id, workspace_id, name, condition, priority)
             VALUES ($1, $2, 'Gravity', $3, 2)",
        )
        .bind(Uuid::now_v7())
        .bind(self.w.ws)
        .bind(json!({"schema_version": 1, "measurement": "sg", "op": "gt", "value": 1.0}))
        .execute(&self.w.pool)
        .await
        .unwrap();
    }

    async fn alerts(&self) -> i64 {
        sqlx::query_scalar("SELECT count(*) FROM notifications WHERE kind = 'alert.threshold'")
            .fetch_one(&self.w.pool)
            .await
            .unwrap()
    }

    async fn held(&self) -> i64 {
        sqlx::query_scalar(
            "SELECT count(*) FROM external_events
             WHERE held_vessel_id IS NOT NULL AND processed_at IS NULL AND payload <> '{}'",
        )
        .fetch_one(&self.w.pool)
        .await
        .unwrap()
    }
}

fn added(topics: &[String]) -> usize {
    topics
        .iter()
        .filter(|t| *t == "batch.measurement_added")
        .count()
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn late_placement_takes_the_held_readings_of_its_period(pool: PgPool) {
    let s = setup(&pool).await;
    let batch = s.batch().await;
    let (fv1, device) = s.vessel("FV1").await;
    let (fv2, _) = s.vessel("FV2").await;
    s.alert_rule().await;
    s.send(&device, 1.060, s.at(0)).await; // before the placement
    s.send(&device, 1.050, s.at(90)).await;
    s.send(&device, 1.049, s.at(90) + Duration::seconds(20))
        .await; // same minute (K50)
    s.send(&device, 1.040, s.at(110)).await;
    s.pump().await;
    assert_eq!(s.values(&device).await, []);
    assert_eq!(s.held().await, 4);
    // The device moves before the entry. Its old readings stay with the old vessel.
    sqlx::query("UPDATE devices SET vessel_id = $2 WHERE id = $1")
        .bind(device.id)
        .bind(fv2)
        .execute(&pool)
        .await
        .unwrap();

    s.place(fv1, batch, s.at(60)).await;
    let topics = s.pump().await;
    assert_eq!(s.values(&device).await, [(batch, 1.050), (batch, 1.040)]);
    // The event stays for the live update, but old values raise no alert.
    assert_eq!(added(&topics), 1);
    assert_eq!(s.alerts().await, 0);
    assert_eq!(s.held().await, 1);
    let used: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM external_events
         WHERE processed_at IS NOT NULL AND payload = '{}' AND held_vessel_id IS NULL",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert_eq!(used, 3);

    // The same event again changes nothing.
    let mut tx = s.worker.begin().await.unwrap();
    let again = devices::held::apply_held(&mut tx, s.w.ws, fv1)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    assert_eq!(again, 0);
    assert_eq!(s.values(&device).await.len(), 2);

    // A live reading of the vessel still raises the alert.
    sqlx::query("UPDATE devices SET vessel_id = $2 WHERE id = $1")
        .bind(device.id)
        .bind(fv1)
        .execute(&pool)
        .await
        .unwrap();
    s.send(&device, 1.030, s.at(150)).await;
    s.pump().await;
    assert!(s.alerts().await > 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn late_transfer_and_split_take_the_readings_of_the_target_only(pool: PgPool) {
    let s = setup(&pool).await;
    let batch = s.batch().await;
    let (fv1, source) = s.vessel("FV1").await;
    let (fv2, split_target) = s.vessel("FV2").await;
    let (fv3, transfer_target) = s.vessel("FV3").await;
    s.place(fv1, batch, s.at(0)).await;
    s.send(&source, 1.050, s.at(40)).await;
    s.send(&split_target, 1.041, s.at(40)).await;
    s.send(&transfer_target, 1.031, s.at(80)).await;
    s.pump().await;
    assert_eq!(s.held().await, 2);

    s.transfer("split", fv1, fv2, 20.0, s.at(30)).await;
    s.pump().await;
    assert_eq!(s.values(&split_target).await, [(batch, 1.041)]);
    assert_eq!(s.held().await, 1);
    s.transfer("transfer", fv1, fv3, 30.0, s.at(35)).await;
    s.pump().await;
    assert_eq!(s.values(&transfer_target).await, [(batch, 1.031)]);
    assert_eq!(s.held().await, 0);
    // The batch had this reading before the late entry. It does not change.
    assert_eq!(s.values(&source).await, [(batch, 1.050)]);
}

/// The placement and the merge are entered together, before the worker runs. The source batch is
/// closed then, but the readings from its time in the vessel are still its history.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn late_merge_leaves_the_source_readings_with_the_closed_batch(pool: PgPool) {
    let s = setup(&pool).await;
    let (a, b) = (s.batch().await, s.batch().await);
    let (fv1, source) = s.vessel("FV1").await;
    let (fv2, target) = s.vessel("FV2").await;
    s.send(&source, 1.050, s.at(10)).await;
    s.send(&source, 1.000, s.at(70)).await; // after the merge: the vessel is empty
    s.send(&target, 1.052, s.at(10)).await;
    s.send(&target, 1.048, s.at(70)).await;
    s.pump().await;
    assert_eq!(s.held().await, 4);

    s.place(fv1, a, s.at(0)).await;
    s.place(fv2, b, s.at(0)).await;
    s.transfer("merge", fv1, fv2, 50.0, s.at(60)).await;
    let topics = s.pump().await;
    assert_eq!(s.values(&source).await, [(a, 1.050)]);
    assert_eq!(s.values(&target).await, [(b, 1.052), (b, 1.048)]);
    assert_eq!(s.held().await, 1);
    // No event for the closed batch, so it raises no alert.
    assert_eq!(added(&topics), 1);
}

/// More held readings than one pass applies.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn many_held_readings_are_applied_in_passes(pool: PgPool) {
    let s = setup(&pool).await;
    let batch = s.batch().await;
    let (fv1, device) = s.vessel("FV1").await;
    s.alert_rule().await;
    let start = s.start - Duration::hours(5);
    let count = devices::held::PASS_LIMIT + 5;
    for n in 0..count {
        s.send(&device, 1.050, start + Duration::minutes(n)).await;
    }
    s.pump().await;
    assert_eq!(s.held().await, count);
    s.place(fv1, batch, start).await;
    let topics = s.pump().await;
    assert_eq!(s.held().await, 0);
    assert_eq!(i64::try_from(s.values(&device).await.len()).unwrap(), count);
    assert_eq!(added(&topics), 2);
    // Each pass marks its event: no alert between the two passes either.
    assert_eq!(s.alerts().await, 0);
}

#[sqlx::test(migrator = "db::MIGRATOR")]
async fn another_workspace_cannot_take_held_readings(pool: PgPool) {
    let s = setup(&pool).await;
    let batch = s.batch().await;
    let (fv1, device) = s.vessel("FV1").await;
    s.send(&device, 1.050, s.at(60)).await;
    s.pump().await;
    s.place(fv1, batch, s.at(0)).await;
    let other_ws = Uuid::now_v7();
    support::insert_workspace(&pool, other_ws).await;
    let mut tx = s.worker.begin().await.unwrap();
    let taken = devices::held::apply_held(&mut tx, other_ws, fv1)
        .await
        .unwrap();
    tx.commit().await.unwrap();
    assert_eq!(taken, 0);
    assert_eq!(s.held().await, 1);
    // The API role cannot read which readings are held.
    let denied = sqlx::query("SELECT held_vessel_id FROM external_events")
        .execute(&s.ingest)
        .await;
    assert!(denied.is_err());
}

/// The worker handles a reading while the API places the batch: it waits for the vessel lock and
/// then sees the occupancy, so the reading is not held after the event.
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_reading_during_a_placement_waits_and_reaches_the_batch(pool: PgPool) {
    let s = setup(&pool).await;
    let batch = s.batch().await;
    let (fv1, device) = s.vessel("FV1").await;
    s.pump().await;
    s.send(&device, 1.050, s.at(60)).await;

    // The locks and the row of an open placement.
    let mut placement = pool.begin().await.unwrap();
    sqlx::query("SELECT id FROM vessels WHERE id = $1 FOR UPDATE")
        .bind(fv1)
        .execute(&mut *placement)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO vessel_occupancies
             (id, workspace_id, batch_id, vessel_id, status, period, volume_l)
         VALUES ($1, $2, $3, $4, 'actual', tstzrange($5, NULL, '[)'), 50)",
    )
    .bind(Uuid::now_v7())
    .bind(s.w.ws)
    .bind(batch)
    .bind(fv1)
    .bind(s.at(0))
    .execute(&mut *placement)
    .await
    .unwrap();
    let commit = async {
        // Commit only when the consumer waits for a lock.
        loop {
            let waiting: bool = sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM pg_stat_activity
                 WHERE datname = current_database() AND wait_event_type = 'Lock')",
            )
            .fetch_one(&pool)
            .await
            .unwrap();
            if waiting {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        }
        placement.commit().await.unwrap();
    };
    tokio::time::timeout(std::time::Duration::from_secs(20), async {
        tokio::join!(s.pump(), commit)
    })
    .await
    .expect("the reading consumer waits for the placement");
    assert_eq!(s.values(&device).await, [(batch, 1.050)]);
    assert_eq!(s.held().await, 0);
}

/// A held value of a few minutes ago is a present state: it raises the alert (#1955).
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn a_fresh_held_reading_raises_an_alert(pool: PgPool) {
    let s = setup(&pool).await;
    let batch = s.batch().await;
    let (fv1, device) = s.vessel("FV1").await;
    s.alert_rule().await;
    s.send(&device, 1.050, Utc::now() - Duration::minutes(1))
        .await;
    s.pump().await;
    assert_eq!(s.held().await, 1);
    s.place(fv1, batch, s.at(0)).await;
    s.pump().await;
    assert_eq!(s.held().await, 0);
    assert!(s.alerts().await > 0);
}

/// A later live event does not turn an old backfilled value into an alert (#1955).
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn an_old_value_raises_no_alert_on_a_later_event(pool: PgPool) {
    let s = setup(&pool).await;
    let batch = s.batch().await;
    let (fv1, device) = s.vessel("FV1").await;
    s.alert_rule().await;
    let old = s.start - Duration::hours(27); // 30 hours ago
    s.send(&device, 1.050, old).await;
    s.pump().await;
    s.place(fv1, batch, old - Duration::minutes(1)).await;
    s.pump().await;
    assert_eq!(s.values(&device).await, [(batch, 1.050)]);

    let manual = async |kind: &str, value: f64| {
        let item = json!({"id": Uuid::now_v7(), "kind": kind, "value": value,
            "measured_at": Utc::now()});
        let r = post(
            &s.w,
            &format!("/batches/{batch}/measurements"),
            json!({"items": [item]}),
        )
        .await;
        assert_eq!(r.status, StatusCode::OK, "{}", r.body);
        assert_eq!(added(&s.pump().await), 1);
    };
    manual("ph", 4.4).await;
    assert_eq!(s.alerts().await, 0);
    manual("sg", 1.030).await;
    assert!(s.alerts().await > 0);
}

/// Sends `count` readings, one per minute, the last 3 minutes ago, then places the batch. Returns
/// for each measurement event whether it is a backfill.
async fn apply_recent_readings(s: &Setup, count: i64) -> Vec<bool> {
    let batch = s.batch().await;
    let (fv1, device) = s.vessel("FV1").await;
    s.alert_rule().await;
    let start = Utc::now() - Duration::minutes(count + 2);
    for n in 0..count {
        s.send(&device, 1.050, start + Duration::minutes(n)).await;
    }
    s.pump().await;
    s.place(fv1, batch, start - Duration::minutes(1)).await;
    s.pump().await;
    assert_eq!(s.held().await, 0);
    sqlx::query_scalar(
        "SELECT COALESCE((payload #>> '{data,backfill}')::boolean, false) FROM outbox
         WHERE topic = 'batch.measurement_added' ORDER BY id",
    )
    .fetch_all(&s.w.pool)
    .await
    .unwrap()
}

/// A value that a later pass replaces raises no alert: only the last pass is live (#1955).
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn only_the_last_pass_can_raise_an_alert(pool: PgPool) {
    let s = setup(&pool).await;
    let marks = apply_recent_readings(&s, devices::held::PASS_LIMIT + 5).await;
    assert_eq!(marks, [true, false]);
    assert!(s.alerts().await > 0);
}

/// Exactly one full pass is the last pass: the alert is not lost (#1955).
#[sqlx::test(migrator = "db::MIGRATOR")]
async fn one_full_pass_raises_its_alert(pool: PgPool) {
    let s = setup(&pool).await;
    let marks = apply_recent_readings(&s, devices::held::PASS_LIMIT).await;
    assert_eq!(marks, [false]);
    assert!(s.alerts().await > 0);
}
