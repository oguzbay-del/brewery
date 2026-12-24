//! Held readings (#1924, role `app_worker`).
//!
//! A reading of a vessel-linked device is held when no batch is in the vessel at the measured
//! time ([`hold`]). The stored payload in `external_events` stays, because `processed_at` stays
//! empty. The retention job clears it 30 days after arrival.
//!
//! The API writes the event [`OCCUPANCY_TOPIC`] in the transaction that opens an actual occupancy.
//! [`HeldReadingHandler`] then gives the held readings of that vessel to the batch that is now in
//! the vessel at the measured time.
//!
//! - The API holds the `FOR UPDATE` lock of the vessel row while it changes occupancies. The
//!   reading consumer takes `FOR SHARE` before it holds a reading. So a reading either sees the
//!   new occupancy, or it is held before the event exists.
//! - A held reading stays with the vessel of its arrival, also when the device moves later.
//! - A batch that is closed now still takes a reading from before its closing time.
//! - Measurements that exist do not change. A reading that a batch already took stays there.

use std::collections::{BTreeMap, BTreeSet};

use chrono::{DateTime, TimeDelta, Utc};
use db::outbox::{Entity, NewOutboxEvent, enqueue};
use events::consumer::{BoxFuture, Event, Handler, HandlerError};
use serde_json::Value;
use sqlx::{FromRow, PgConnection};
use uuid::Uuid;

use crate::{
    ReadingBatch,
    apply::{dberr, enqueue_added, insert_values, parse_payload},
};

/// Topic of the outbox event for a new actual occupancy (entity: the vessel).
pub const OCCUPANCY_TOPIC: &str = "vessel.occupancy_recorded";
/// Entity kind of that event.
pub const VESSEL_ENTITY: &str = "vessel";
/// Durable name of the worker consumer.
pub const CONSUMER_NAME: &str = "device-held-readings";
/// Held readings that one transaction applies. When more remain, the pass queues the event again.
pub const PASS_LIMIT: i64 = 200;
/// When the newest written value of a batch is older than this, its event is a backfill
/// ([`events::BACKFILL_KEY`]) and raises no alert.
pub const BACKFILL_AFTER: TimeDelta = TimeDelta::hours(1);

/// NATS subject filter of the vessel events (any workspace).
#[must_use]
pub fn occupancy_filter() -> String {
    format!("{}.*.{VESSEL_ENTITY}.>", events::SUBJECT_PREFIX)
}

/// Writes the event [`OCCUPANCY_TOPIC`] in the caller's transaction.
///
/// # Errors
/// Database errors.
pub async fn enqueue_occupancy(
    conn: &mut PgConnection,
    workspace_id: Uuid,
    vessel_id: Uuid,
) -> db::Result<()> {
    let version: i64 =
        sqlx::query_scalar("SELECT version FROM vessels WHERE workspace_id = $1 AND id = $2")
            .bind(workspace_id)
            .bind(vessel_id)
            .fetch_one(&mut *conn)
            .await?;
    enqueue(
        conn,
        &NewOutboxEvent {
            topic: OCCUPANCY_TOPIC.to_owned(),
            workspace_id: Some(workspace_id),
            entity: Some(Entity {
                kind: VESSEL_ENTITY.to_owned(),
                id: vessel_id,
                version,
            }),
            data: None,
        },
    )
    .await?;
    Ok(())
}

/// Marks a stored reading as held for the vessel.
pub(crate) async fn hold(
    tx: &mut PgConnection,
    external_id: Uuid,
    workspace_id: Uuid,
    vessel_id: Uuid,
    measured_at: DateTime<Utc>,
) -> Result<(), HandlerError> {
    sqlx::query(
        "UPDATE external_events
         SET held_workspace_id = $2, held_vessel_id = $3, held_measured_at = $4 WHERE id = $1",
    )
    .bind(external_id)
    .bind(workspace_id)
    .bind(vessel_id)
    .bind(measured_at)
    .execute(tx)
    .await
    .map_err(dberr)?;
    Ok(())
}

/// The consumer of [`OCCUPANCY_TOPIC`] events.
#[derive(Debug, Clone, Copy, Default)]
pub struct HeldReadingHandler;

impl Handler for HeldReadingHandler {
    fn handle<'a>(
        &'a self,
        event: &'a Event,
        tx: &'a mut PgConnection,
    ) -> BoxFuture<'a, Result<(), HandlerError>> {
        Box::pin(async move {
            if event.topic != OCCUPANCY_TOPIC {
                return Ok(());
            }
            let vessel_id = event
                .body
                .pointer("/entity/id")
                .and_then(Value::as_str)
                .and_then(|s| Uuid::parse_str(s).ok());
            let (Some(workspace_id), Some(vessel_id)) = (event.workspace_id, vessel_id) else {
                return Err(HandlerError::Permanent("event has no vessel".to_owned()));
            };
            apply_held(tx, workspace_id, vessel_id).await?;
            Ok(())
        })
    }
}

#[derive(FromRow)]
struct HeldRow {
    id: Uuid,
    payload: Value,
    measured_at: DateTime<Utc>,
    batch_id: Uuid,
    batch_version: i64,
    batch_open: bool,
}

/// The held readings of vessel `$2` in workspace `$1` that a batch can take now.
const APPLICABLE: &str = "external_events e
         JOIN vessel_occupancies o ON o.workspace_id = e.held_workspace_id
              AND o.vessel_id = e.held_vessel_id AND o.status = 'actual'
              AND o.deleted_at IS NULL AND o.period @> e.held_measured_at
         JOIN batches b ON b.workspace_id = o.workspace_id AND b.id = o.batch_id
              AND b.deleted_at IS NULL
              AND (b.stage NOT IN ('completed', 'cancelled')
                   OR e.held_measured_at < b.completed_at)
         WHERE e.held_workspace_id = $1 AND e.held_vessel_id = $2
           AND e.processed_at IS NULL AND e.payload_cleared_at IS NULL";

/// Gives at most [`PASS_LIMIT`] held readings of the vessel to their batches. Returns the number
/// of measurements it wrote. A reading with no batch at its time stays held.
///
/// # Errors
/// [`HandlerError`] for database errors.
pub async fn apply_held(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    vessel_id: Uuid,
) -> Result<u32, HandlerError> {
    db::set_actor_kind(tx, db::ActorKind::System)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    db::set_workspace_id(tx, workspace_id)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    let rows: Vec<HeldRow> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT e.id, e.payload, e.held_measured_at AS measured_at, o.batch_id,
                b.version AS batch_version,
                b.stage NOT IN ('completed', 'cancelled') AS batch_open
         FROM {APPLICABLE}
         ORDER BY e.held_measured_at, e.id LIMIT $3
         FOR UPDATE OF e"
    )))
    .bind(workspace_id)
    .bind(vessel_id)
    .bind(PASS_LIMIT)
    .fetch_all(&mut *tx)
    .await
    .map_err(dberr)?;
    if rows.is_empty() {
        return Ok(0);
    }

    let mut readings: Vec<(&HeldRow, ReadingBatch)> = Vec::with_capacity(rows.len());
    for row in &rows {
        // One bad row must not stop the other readings of the vessel.
        if let Ok(batch) = parse_payload(row.payload.clone()) {
            readings.push((row, batch));
        } else {
            tracing::warn!(external_event = %row.id, "held reading dropped: bad payload");
        }
    }
    // The device lock serializes the minute check with the live consumer. One order for all
    // passes, so two passes cannot block each other.
    let devices: BTreeSet<Uuid> = readings.iter().map(|(_, r)| r.device_id).collect();
    let known: BTreeSet<Uuid> = sqlx::query_scalar::<_, Uuid>(
        "SELECT id FROM devices WHERE workspace_id = $1 AND id = ANY($2) ORDER BY id FOR UPDATE",
    )
    .bind(workspace_id)
    .bind(devices.into_iter().collect::<Vec<_>>())
    .fetch_all(&mut *tx)
    .await
    .map_err(dberr)?
    .into_iter()
    .collect();

    let mut total = 0;
    // Batch: version, number of new values, time of the newest new value.
    let mut added: BTreeMap<Uuid, (i64, u32, DateTime<Utc>)> = BTreeMap::new();
    for (row, batch) in &readings {
        // The row of a removed device is gone, so its measurements cannot point to it.
        if !known.contains(&batch.device_id) {
            continue;
        }
        let written = insert_values(tx, batch, row.batch_id, row.measured_at).await?;
        total += written;
        // A closed batch gets its history, but no event: there is no open screen to update.
        if row.batch_open && written > 0 {
            let entry =
                added
                    .entry(row.batch_id)
                    .or_insert((row.batch_version, 0, row.measured_at));
            entry.1 += written;
            entry.2 = entry.2.max(row.measured_at);
        }
    }
    let ids: Vec<Uuid> = rows.iter().map(|r| r.id).collect();
    sqlx::query(
        "UPDATE external_events SET processed_at = now(), held_workspace_id = NULL,
                held_vessel_id = NULL, held_measured_at = NULL WHERE id = ANY($1)",
    )
    .bind(&ids)
    .execute(&mut *tx)
    .await
    .map_err(dberr)?;
    // The batches that a later pass still gives readings to.
    let remaining: BTreeSet<Uuid> = sqlx::query_scalar::<_, Uuid>(sqlx::AssertSqlSafe(format!(
        "SELECT DISTINCT o.batch_id FROM {APPLICABLE}"
    )))
    .bind(workspace_id)
    .bind(vessel_id)
    .fetch_all(&mut *tx)
    .await
    .map_err(dberr)?
    .into_iter()
    .collect();
    for (batch_id, (version, count, newest)) in added {
        // Old values must not fire an alert; a value of a few minutes ago must. A value that a
        // later pass replaces is not the present state: the last pass decides.
        let backfill = remaining.contains(&batch_id) || Utc::now() - newest > BACKFILL_AFTER;
        enqueue_added(tx, workspace_id, batch_id, version, count, backfill).await?;
    }
    if !remaining.is_empty() {
        enqueue_occupancy(tx, workspace_id, vessel_id)
            .await
            .map_err(|e| HandlerError::Retry(e.to_string()))?;
    }
    tracing::info!(%vessel_id, readings = rows.len(), measurements = total, "held readings applied");
    Ok(total)
}
