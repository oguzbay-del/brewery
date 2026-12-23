//! Worker side (role `app_worker`): turns a stored reading into `measurements` rows.
//!
//! - The device must still exist. A deleted device drops the reading.
//! - A vessel target uses the actual occupancy at the reading timestamp.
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

use crate::{ENTITY, ReadingBatch, SCHEMA_VERSION, TOPIC};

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

fn dberr(e: impl Into<sqlx::Error>) -> HandlerError {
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
        "SELECT payload, processed_at IS NOT NULL FROM external_events
         WHERE id = $1 AND source = 'device' FOR UPDATE",
    )
    .bind(external_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(dberr)?;
    let Some((payload, processed)) = row else {
        return Err(HandlerError::Permanent(format!(
            "external event {external_id} not found"
        )));
    };
    if processed {
        return Ok(());
    }
    let batch: ReadingBatch = serde_json::from_value(payload)
        .map_err(|e| HandlerError::Permanent(format!("bad stored reading: {e}")))?;
    if batch.schema_version != SCHEMA_VERSION {
        return Err(HandlerError::Permanent(format!(
            "unknown reading schema {}",
            batch.schema_version
        )));
    }
    apply(tx, &batch).await?;
    sqlx::query("UPDATE external_events SET processed_at = now() WHERE id = $1")
        .bind(external_id)
        .execute(&mut *tx)
        .await
        .map_err(dberr)?;
    Ok(())
}

/// The batch that takes the reading: the batch link of the device, or the batch in actual
/// occupancy of its vessel at the measured time. `None` drops the reading.
async fn target_batch(
    tx: &mut PgConnection,
    batch: &ReadingBatch,
    at: DateTime<Utc>,
) -> Result<Option<Uuid>, HandlerError> {
    let device: Option<(Option<Uuid>, Option<Uuid>)> = sqlx::query_as(
        "UPDATE devices SET last_data_at = $2 WHERE id = $1 AND deleted_at IS NULL
         RETURNING batch_id, vessel_id",
    )
    .bind(batch.device_id)
    .bind(batch.received_at)
    .fetch_optional(&mut *tx)
    .await
    .map_err(dberr)?;
    Ok(match device {
        Some((Some(id), None)) => Some(id),
        Some((None, Some(vessel_id))) => sqlx::query_scalar(
            "SELECT o.batch_id FROM vessel_occupancies o
                 JOIN vessels v ON v.id = o.vessel_id AND v.workspace_id = o.workspace_id
                 WHERE o.vessel_id = $1 AND o.workspace_id = $2
                   AND o.status = 'actual' AND o.deleted_at IS NULL
                   AND v.deleted_at IS NULL AND o.period @> $3::timestamptz",
        )
        .bind(vessel_id)
        .bind(batch.workspace_id)
        .bind(at)
        .fetch_optional(&mut *tx)
        .await
        .map_err(dberr)?,
        // Fail closed for legacy rows with two targets. Do not resume a stale batch link.
        _ => None,
    })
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

/// Writes the measurements of one reading. Returns how many it wrote.
///
/// # Errors
/// [`HandlerError`] for database errors.
pub async fn apply(tx: &mut PgConnection, batch: &ReadingBatch) -> Result<u32, HandlerError> {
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
    let batch_id = target_batch(tx, batch, measured_at).await?;
    let Some(batch_id) = batch_id else {
        tracing::info!(device_id = %batch.device_id, "reading dropped: no active target");
        return Ok(0);
    };
    let row: Option<(String, i64)> =
        sqlx::query_as("SELECT stage, version FROM batches WHERE id = $1 AND deleted_at IS NULL")
            .bind(batch_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(dberr)?;
    let Some((stage, version)) = row else {
        return Ok(0);
    };
    if matches!(stage.as_str(), "completed" | "cancelled") {
        return Ok(0);
    }
    if db::validate_measured_at(measured_at, now).is_err() {
        tracing::warn!(device_id = %batch.device_id, "reading dropped: time out of range");
        return Ok(0);
    }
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
    if written > 0 {
        enqueue(
            tx,
            &NewOutboxEvent {
                topic: "batch.measurement_added".to_owned(),
                workspace_id: Some(batch.workspace_id),
                entity: Some(Entity {
                    kind: "batch".to_owned(),
                    id: batch_id,
                    version,
                }),
                data: Some(json!({"count": written, "source": "device"})),
            },
        )
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    }
    Ok(written)
}
