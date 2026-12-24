//! Worker side (role `app_worker`): turns a stored reading into `measurements` rows.
//!
//! - The device must still exist. A deleted device drops the reading.
//! - A vessel target uses the actual occupancy at the reading timestamp. Without one, the
//!   reading is held for a late placement or transfer entry (see [`crate::held`]).
//! - A device without an active target only gets `last_data_at`; its values are dropped.
//! - A batch in stage `completed` or `cancelled` takes no new values.
//! - Each value becomes one measurement with source `device`. The event
//!   `batch.measurement_added` then reaches the SSE stream.
//! - The time of a measurement is the device time when the device sends a usable one, else the
//!   receive time.
//! - A second value of the same device and kind in the same UTC minute is a repeat and is dropped
//!   (K50). The update of the device row locks it until commit, so two workers cannot both insert.
//!
//! `external_events.processed_at` and the framework record `processed_events` make the work run
//! once, also when NATS delivers an event two times.

use chrono::{DateTime, Duration, Utc};
use db::outbox::{Entity, NewOutboxEvent, enqueue};
use events::consumer::{BoxFuture, Event, Handler, HandlerError};
use serde_json::{Value, json};
use sqlx::PgConnection;
use uuid::Uuid;

use crate::{ENTITY, ReadingBatch, SCHEMA_VERSION, TOPIC, held};

/// The consumer of [`TOPIC`] events.
#[derive(Debug, Clone, Copy, Default)]
pub struct ReadingHandler;

fn classify(e: &sqlx::Error) -> HandlerError {
    // Constraint violations (class 23) never succeed on a retry.
    let permanent = e
        .as_database_error()
        .and_then(sqlx::error::DatabaseError::code)
        .is_some_and(|c| c.starts_with("23"));
    if permanent {
        HandlerError::Permanent(e.to_string())
    } else {
        HandlerError::Retry(e.to_string())
    }
}

pub(crate) fn dberr(e: impl Into<sqlx::Error>) -> HandlerError {
    classify(&e.into())
}

impl Handler for ReadingHandler {
    fn handle<'a>(
        &'a self,
        event: &'a Event,
        tx: &'a mut PgConnection,
    ) -> BoxFuture<'a, Result<(), HandlerError>> {
        Box::pin(async move {
            if event.topic != TOPIC {
                return Ok(());
            }
            handle_reading(event, tx).await
        })
    }
}

async fn handle_reading(event: &Event, tx: &mut PgConnection) -> Result<(), HandlerError> {
    let external_id = event
        .body
        .pointer("/entity/id")
        .and_then(Value::as_str)
        .and_then(|s| Uuid::parse_str(s).ok())
        .ok_or_else(|| HandlerError::Permanent("event has no external event id".to_owned()))?;
    if event.body.pointer("/entity/kind").and_then(Value::as_str) != Some(ENTITY) {
        return Ok(());
    }
    let row: Option<(Value, bool)> = sqlx::query_as(
        "SELECT payload, processed_at IS NOT NULL OR held_vessel_id IS NOT NULL
         FROM external_events
         WHERE id = $1 AND source = 'device' FOR UPDATE",
    )
    .bind(external_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(dberr)?;
    let Some((payload, handled)) = row else {
        return Err(HandlerError::Permanent(format!(
            "external event {external_id} not found"
        )));
    };
    if handled {
        return Ok(());
    }
    let batch = parse_payload(payload)?;
    if let Applied::Unplaced(vessel_id, measured_at) = apply_live(tx, &batch).await? {
        return held::hold(tx, external_id, batch.workspace_id, vessel_id, measured_at).await;
    }
    sqlx::query("UPDATE external_events SET processed_at = now() WHERE id = $1")
        .bind(external_id)
        .execute(&mut *tx)
        .await
        .map_err(dberr)?;
    Ok(())
}

/// Reads a stored payload.
pub(crate) fn parse_payload(payload: Value) -> Result<ReadingBatch, HandlerError> {
    let batch: ReadingBatch = serde_json::from_value(payload)
        .map_err(|e| HandlerError::Permanent(format!("bad stored reading: {e}")))?;
    if batch.schema_version != SCHEMA_VERSION {
        return Err(HandlerError::Permanent(format!(
            "unknown reading schema {}",
            batch.schema_version
        )));
    }
    Ok(batch)
}

/// Where a reading goes.
enum Target {
    /// The batch link of the device, or the batch in its vessel at the measured time.
    Batch(Uuid),
    /// The vessel of the device holds no batch at the measured time.
    EmptyVessel(Uuid),
    /// No active target: the reading is dropped.
    None,
}

async fn batch_in_vessel(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    vessel_id: Uuid,
    at: DateTime<Utc>,
) -> Result<Option<Uuid>, HandlerError> {
    sqlx::query_scalar(
        "SELECT o.batch_id FROM vessel_occupancies o
             JOIN vessels v ON v.id = o.vessel_id AND v.workspace_id = o.workspace_id
             WHERE o.vessel_id = $1 AND o.workspace_id = $2
               AND o.status = 'actual' AND o.deleted_at IS NULL
               AND v.deleted_at IS NULL AND o.period @> $3::timestamptz",
    )
    .bind(vessel_id)
    .bind(workspace_id)
    .bind(at)
    .fetch_optional(tx)
    .await
    .map_err(dberr)
}

/// The target of a vessel-linked device.
async fn vessel_target(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    vessel_id: Uuid,
    at: DateTime<Utc>,
) -> Result<Target, HandlerError> {
    if let Some(id) = batch_in_vessel(tx, workspace_id, vessel_id, at).await? {
        return Ok(Target::Batch(id));
    }
    // Wait for an API call that places a batch in this vessel now, then look again.
    let vessel: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM vessels
         WHERE id = $1 AND workspace_id = $2 AND deleted_at IS NULL FOR SHARE",
    )
    .bind(vessel_id)
    .bind(workspace_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(dberr)?;
    if vessel.is_none() {
        return Ok(Target::None);
    }
    Ok(batch_in_vessel(tx, workspace_id, vessel_id, at)
        .await?
        .map_or(Target::EmptyVessel(vessel_id), Target::Batch))
}

async fn find_target(
    tx: &mut PgConnection,
    batch: &ReadingBatch,
    at: DateTime<Utc>,
) -> Result<Target, HandlerError> {
    let device: Option<(Option<Uuid>, Option<Uuid>)> = sqlx::query_as(
        "UPDATE devices SET last_data_at = $2 WHERE id = $1 AND deleted_at IS NULL
         RETURNING batch_id, vessel_id",
    )
    .bind(batch.device_id)
    .bind(batch.received_at)
    .fetch_optional(&mut *tx)
    .await
    .map_err(dberr)?;
    match device {
        Some((Some(id), None)) => Ok(Target::Batch(id)),
        Some((None, Some(vessel_id))) => vessel_target(tx, batch.workspace_id, vessel_id, at).await,
        // Fail closed for legacy rows with two targets. Do not resume a stale batch link.
        _ => Ok(Target::None),
    }
}

/// Inserts one reading, except when the device already has a value of this kind in the same UTC
/// minute (K50). `$8` and `$9` are [`minute_bounds`] of `$6`: a plain range on `measured_at` lets
/// PostgreSQL prune the partitions and use `measurements_device_idx`.
pub const INSERT_READING_SQL: &str = "INSERT INTO measurements (id, workspace_id, batch_id, kind, \
         value, measured_at, source, device_id) \
     SELECT $1, $2, $3, $4, $5, $6, 'device', $7 \
     WHERE NOT EXISTS (SELECT 1 FROM measurements \
         WHERE workspace_id = $2 AND batch_id = $3 AND device_id = $7 AND kind = $4 \
           AND measured_at >= $8 AND measured_at < $9) \
     ON CONFLICT DO NOTHING";

/// The UTC minute that holds `at`: start (inclusive) and end (exclusive).
#[must_use]
pub fn minute_bounds(at: DateTime<Utc>) -> (DateTime<Utc>, DateTime<Utc>) {
    let into_minute = Duration::seconds(at.timestamp().rem_euclid(60))
        + Duration::nanoseconds(i64::from(at.timestamp_subsec_nanos()));
    let start = at - into_minute;
    (start, start + Duration::minutes(1))
}

/// Result of one reading.
enum Applied {
    /// The number of measurements written. Zero also stands for a dropped reading.
    Written(u32),
    /// No batch was in the vessel at the measured time.
    Unplaced(Uuid, DateTime<Utc>),
}

/// Writes the measurements of one reading. Returns how many it wrote: 0 when the reading has no
/// batch. This function does not hold a reading; [`ReadingHandler`] does.
///
/// # Errors
/// [`HandlerError`] for database errors.
pub async fn apply(tx: &mut PgConnection, batch: &ReadingBatch) -> Result<u32, HandlerError> {
    Ok(match apply_live(tx, batch).await? {
        Applied::Written(n) => n,
        Applied::Unplaced(..) => 0,
    })
}

async fn apply_live(tx: &mut PgConnection, batch: &ReadingBatch) -> Result<Applied, HandlerError> {
    db::set_actor_kind(tx, db::ActorKind::System)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    db::set_workspace_id(tx, batch.workspace_id)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    let now = Utc::now();
    let measured_at = batch
        .device_time
        .filter(|t| db::validate_measured_at(*t, now).is_ok())
        .unwrap_or(batch.received_at);
    let target = find_target(tx, batch, measured_at).await?;
    if db::validate_measured_at(measured_at, now).is_err() {
        tracing::warn!(device_id = %batch.device_id, "reading dropped: time out of range");
        return Ok(Applied::Written(0));
    }
    let batch_id = match target {
        Target::Batch(id) => id,
        Target::EmptyVessel(vessel_id) => return Ok(Applied::Unplaced(vessel_id, measured_at)),
        Target::None => {
            tracing::info!(device_id = %batch.device_id, "reading dropped: no active target");
            return Ok(Applied::Written(0));
        }
    };
    let row: Option<(String, i64)> =
        sqlx::query_as("SELECT stage, version FROM batches WHERE id = $1 AND deleted_at IS NULL")
            .bind(batch_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(dberr)?;
    let Some((stage, version)) = row else {
        return Ok(Applied::Written(0));
    };
    if matches!(stage.as_str(), "completed" | "cancelled") {
        return Ok(Applied::Written(0));
    }
    let written = insert_values(tx, batch, batch_id, measured_at).await?;
    if written > 0 {
        enqueue_added(tx, batch.workspace_id, batch_id, version, written, false).await?;
    }
    Ok(Applied::Written(written))
}

/// Inserts the values of one reading for a batch. Returns how many are new (K50). The caller
/// holds the lock of the device row.
pub(crate) async fn insert_values(
    tx: &mut PgConnection,
    batch: &ReadingBatch,
    batch_id: Uuid,
    measured_at: DateTime<Utc>,
) -> Result<u32, HandlerError> {
    let (minute_start, minute_end) = minute_bounds(measured_at);
    let mut written = 0_u32;
    for r in &batch.readings {
        let n = sqlx::query(INSERT_READING_SQL)
            .bind(Uuid::now_v7())
            .bind(batch.workspace_id)
            .bind(batch_id)
            .bind(&r.kind)
            .bind(r.value)
            .bind(measured_at)
            .bind(batch.device_id)
            .bind(minute_start)
            .bind(minute_end)
            .execute(&mut *tx)
            .await
            .map_err(dberr)?
            .rows_affected();
        written += u32::try_from(n).unwrap_or(0);
    }
    Ok(written)
}

/// Writes the event `batch.measurement_added`. `backfill` sets [`events::BACKFILL_KEY`].
pub(crate) async fn enqueue_added(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    batch_id: Uuid,
    version: i64,
    count: u32,
    backfill: bool,
) -> Result<(), HandlerError> {
    let mut data = json!({"count": count, "source": "device"});
    if backfill {
        data[events::BACKFILL_KEY] = json!(true);
    }
    enqueue(
        tx,
        &NewOutboxEvent {
            topic: "batch.measurement_added".to_owned(),
            workspace_id: Some(workspace_id),
            entity: Some(Entity {
                kind: "batch".to_owned(),
                id: batch_id,
                version,
            }),
            data: Some(data),
        },
    )
    .await
    .map_err(|e| HandlerError::Retry(e.to_string()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use chrono::{DateTime, NaiveDate, TimeZone, Utc};
    use events::consumer::HandlerError;

    use super::{minute_bounds, parse_payload};

    fn utc(y: i32, mo: u32, d: u32, h: u32, mi: u32, s: u32, ns: u32) -> DateTime<Utc> {
        Utc
            .from_utc_datetime(&NaiveDate::from_ymd_opt(y, mo, d).unwrap().and_hms_nano_opt(
                h,
                mi,
                s,
                ns,
            ).unwrap())
    }

    #[test]
    fn minute_bounds_mid_minute_with_nanoseconds() {
        let at = DateTime::parse_from_rfc3339("2024-06-15T10:30:45.123456789Z")
            .unwrap()
            .with_timezone(&Utc);
        let (start, end) = minute_bounds(at);
        assert_eq!(start, utc(2024, 6, 15, 10, 30, 0, 0));
        assert_eq!(end, utc(2024, 6, 15, 10, 31, 0, 0));
    }

    #[test]
    fn minute_bounds_exact_second_zero() {
        let at = DateTime::parse_from_rfc3339("2024-01-01T00:05:00Z")
            .unwrap()
            .with_timezone(&Utc);
        let (start, end) = minute_bounds(at);
        assert_eq!(start, utc(2024, 1, 1, 0, 5, 0, 0));
        assert_eq!(end, utc(2024, 1, 1, 0, 6, 0, 0));
    }

    #[test]
    fn parse_payload_rejects_non_reading_json() {
        let result = parse_payload(serde_json::json!({"x": 1}));
        assert!(matches!(result, Err(HandlerError::Permanent(_))));
    }
}
