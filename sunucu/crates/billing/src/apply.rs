//! Write side. `ingest` calls [`store`] (role `app_api`: it inserts `external_events` and the
//! outbox row). The worker runs [`NotificationHandler`] (role `app_worker`: it writes
//! `subscriptions` and `entitlements`).
//!
//! A notification takes effect once:
//! - `external_events (source, delivery_id)` is unique, so a repeated delivery is stored once.
//! - The consumer framework records `(consumer, event id)` in `processed_events`.
//! - `external_events.processed_at` marks the event as applied.
//! - A change that is older than `subscriptions.last_verified_at` is skipped (store order). One
//!   exception: after a refund, an App Store transaction that was purchased later than the stored
//!   one applies, also when its notification was signed before the refund (late delivery).
//!
//! A refund or revocation of an App Store transaction is kept in `store_refunds`, also when it
//! changes no subscription row: a `StoreKit` transaction that was signed before the refund still
//! verifies, and it must not give the refunded period. Only the worker reads the table. The API
//! stores a synced transaction and answers `queued`; the refusal is here, in [`apply`].
//!
//! The record stops only a signature that is not later than the refund, so the record stays when
//! Apple reverses the refund: the `REFUND_REVERSED` notification is signed later and applies. It
//! applies only when the subscription still holds the reversed transaction and stays in the same
//! workspace, so it cannot replace a newer plan (#2093).
//!
//! The worker also runs [`ReverifyHandler`] (`subscription.reverify_requested`): a staff member
//! asked for a new read of the store, and the handler writes the answer through [`apply`].

use chrono::{DateTime, Utc};
use db::outbox::{Entity, NewOutboxEvent, enqueue};
use events::consumer::{BoxFuture, Event, Handler, HandlerError};
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{
    CHANGED_TOPIC, NOTIFICATION_ENTITY, NOTIFICATION_TOPIC, PAID_FEATURE, PlanKey,
    REFUND_REVERSED_PREFIX, Source, SubscriptionUpdate, UPDATE_SCHEMA_VERSION, UpdateKind,
    apple_sync::{ReverifyRequest, StoreClient},
};

/// Result of [`store`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Stored {
    /// New notification: stored, and the worker will apply it.
    Queued(Uuid),
    /// The same notification arrived before. Nothing changed.
    Duplicate,
}

/// Stores a verified update in `external_events` and writes the outbox event, in the caller's
/// transaction.
///
/// # Errors
/// Database errors.
pub async fn store(conn: &mut PgConnection, update: &SubscriptionUpdate) -> db::Result<Stored> {
    let id = Uuid::now_v7();
    let payload = serde_json::to_value(update).map_err(|e| sqlx::Error::Protocol(e.to_string()))?;
    let inserted: Option<Uuid> = sqlx::query_scalar(
        "INSERT INTO external_events (id, source, delivery_id, payload)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (source, delivery_id) DO NOTHING RETURNING id",
    )
    .bind(id)
    .bind(update.source.event_source())
    .bind(&update.notification_id)
    .bind(payload)
    .fetch_optional(&mut *conn)
    .await?;
    let Some(id) = inserted else {
        return Ok(Stored::Duplicate);
    };
    enqueue(
        conn,
        &NewOutboxEvent {
            topic: NOTIFICATION_TOPIC.to_owned(),
            workspace_id: update.workspace_id,
            entity: Some(Entity {
                kind: NOTIFICATION_ENTITY.to_owned(),
                id,
                version: 1,
            }),
            data: None,
        },
    )
    .await?;
    Ok(Stored::Queued(id))
}

/// The consumer of [`NOTIFICATION_TOPIC`] events.
#[derive(Debug, Clone, Copy, Default)]
pub struct NotificationHandler;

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

impl Handler for NotificationHandler {
    fn handle<'a>(
        &'a self,
        event: &'a Event,
        tx: &'a mut PgConnection,
    ) -> BoxFuture<'a, Result<(), HandlerError>> {
        Box::pin(async move {
            if event.topic != NOTIFICATION_TOPIC {
                return Ok(());
            }
            handle_notification(event, tx).await
        })
    }
}

async fn handle_notification(event: &Event, tx: &mut PgConnection) -> Result<(), HandlerError> {
    let external_id = event
        .body
        .pointer("/entity/id")
        .and_then(Value::as_str)
        .and_then(|s| Uuid::parse_str(s).ok())
        .ok_or_else(|| HandlerError::Permanent("event has no external event id".to_owned()))?;
    let row: Option<(Value, bool)> = sqlx::query_as(
        "SELECT payload, processed_at IS NOT NULL FROM external_events
         WHERE id = $1 FOR UPDATE",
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
    let update: SubscriptionUpdate = serde_json::from_value(payload)
        .map_err(|e| HandlerError::Permanent(format!("bad stored update: {e}")))?;
    if update.schema_version != UPDATE_SCHEMA_VERSION {
        return Err(HandlerError::Permanent(format!(
            "unknown update schema {}",
            update.schema_version
        )));
    }
    apply(tx, &update).await?;
    sqlx::query("UPDATE external_events SET processed_at = now() WHERE id = $1")
        .bind(external_id)
        .execute(&mut *tx)
        .await
        .map_err(dberr)?;
    Ok(())
}

/// Stored entitlement values, for the audit row.
type EntitlementRow = (Uuid, Option<String>, Option<i32>, Option<DateTime<Utc>>);

async fn write_entitlement(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    subscription_id: Uuid,
    update: &SubscriptionUpdate,
    until: DateTime<Utc>,
) -> Result<(), HandlerError> {
    // The entitlement takes the plan and seats of the subscription row (a change without a
    // plan keeps the stored one).
    let previous: Option<EntitlementRow> = sqlx::query_as(
        "SELECT id, plan_key, seats, valid_until FROM entitlements
             WHERE workspace_id = $1 AND subscription_id = $2 AND feature = $3
               AND deleted_at IS NULL",
    )
    .bind(workspace_id)
    .bind(subscription_id)
    .bind(PAID_FEATURE)
    .fetch_optional(&mut *tx)
    .await
    .map_err(dberr)?;
    let (entitlement_id, new_plan, new_seats): (Uuid, Option<String>, Option<i32>) =
        sqlx::query_as(
            "INSERT INTO entitlements
                 (id, workspace_id, feature, source, subscription_id, valid_from, valid_until,
                  plan_key, seats)
             SELECT $1, $2, $3, 'subscription', $4, LEAST(now(), $5 - interval '1 second'), $5,
                    s.plan_key, s.seats
             FROM subscriptions s WHERE s.id = $4
             ON CONFLICT (workspace_id, subscription_id, feature)
                 WHERE subscription_id IS NOT NULL AND deleted_at IS NULL
             DO UPDATE SET valid_until = EXCLUDED.valid_until,
                           plan_key = EXCLUDED.plan_key,
                           seats = EXCLUDED.seats,
                           valid_from = LEAST(entitlements.valid_from,
                                              EXCLUDED.valid_until - interval '1 second')
             RETURNING id, plan_key, seats",
        )
        .bind(Uuid::now_v7())
        .bind(workspace_id)
        .bind(PAID_FEATURE)
        .bind(subscription_id)
        .bind(until)
        .fetch_one(&mut *tx)
        .await
        .map_err(dberr)?;
    db::append_audit(
        tx,
        workspace_id,
        &db::NewAuditEntry {
            actor_kind: db::ActorKind::System,
            actor_id: None,
            event: db::AuditEvent::EntitlementChange,
            record_kind: "entitlement".to_owned(),
            record_id: Some(entitlement_id),
            previous_value: previous.map(|(_, plan, seats, valid_until)| {
                json!({ "plan_key": plan, "seats": seats, "valid_until": valid_until })
            }),
            new_value: Some(json!({
                "plan_key": new_plan,
                "seats": new_seats,
                "valid_until": until,
                "status": update.kind.status(),
            })),
            reason: None,
        },
    )
    .await
    .map_err(|e| HandlerError::Retry(e.to_string()))?;

    Ok(())
}

/// Whether the update gives paid access now (not an end, not a period in the past).
fn is_live(update: &SubscriptionUpdate) -> bool {
    matches!(update.kind, UpdateKind::Active | UpdateKind::Grace)
        && update.period_ends_at.is_some_and(|end| end > Utc::now())
}

/// The store transaction of an App Store update. The two App Store paths put it in the delivery
/// id: `sync:{id}[:revoked:..]` (the app) and `{notificationUUID}:tx:{id}` (the notification).
fn transaction_id(update: &SubscriptionUpdate) -> Option<&str> {
    if update.source.subscription_source() != "app_store" {
        return None;
    }
    let id = &update.notification_id;
    id.strip_prefix("sync:")
        .and_then(|rest| rest.split(':').next())
        .or_else(|| id.split_once(":tx:").map(|(_, tx)| tx))
        .filter(|tx| !tx.is_empty())
}

/// One subscription change of a workspace at a time. [`apply`] takes it before
/// [`lock_store_subscription`].
async fn lock_workspace(tx: &mut PgConnection, workspace_id: Uuid) -> Result<(), HandlerError> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(workspace_id.to_string())
        .execute(&mut *tx)
        .await
        .map_err(dberr)?;
    Ok(())
}

/// Looks for another subscription of the workspace that still gives access. A workspace has one
/// live subscription: a second one (another source, or another id at the same source) is not
/// applied. The caller holds [`lock_workspace`].
async fn has_other_live_subscription(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    update: &SubscriptionUpdate,
) -> Result<bool, HandlerError> {
    let other: Option<String> = sqlx::query_scalar(
        "SELECT source FROM subscriptions
         WHERE workspace_id = $1 AND deleted_at IS NULL
           AND NOT (source = $2 AND external_id = $3)
           AND status IN ('active', 'grace')
           AND (period_ends_at IS NULL OR period_ends_at > now())
         LIMIT 1",
    )
    .bind(workspace_id)
    .bind(update.source.subscription_source())
    .bind(&update.external_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(dberr)?;
    Ok(other.is_some())
}

/// Why a live update is not applied: the kind and the title of its support request.
#[derive(Debug, Clone, Copy)]
enum Conflict {
    /// The workspace has another live subscription.
    DoubleSource,
    /// The subscription is live in another workspace.
    OtherWorkspace,
}

impl Conflict {
    const fn request(self) -> (&'static str, &'static str) {
        match self {
            Self::DoubleSource => ("double_source", "Second active subscription source"),
            Self::OtherWorkspace => (
                "other_workspace",
                "Subscription is live in another workspace",
            ),
        }
    }
}

/// Opens a support request for a live update that is not applied (the actor is the system: the
/// request has no user author). The worker syncs it to the tracker. A second source gets one open
/// request for each subscription. A payment for another workspace gets one request for each
/// transaction: a closed request stays closed, but it does not hide the next payment.
async fn open_conflict_item(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    update: &SubscriptionUpdate,
    conflict: Conflict,
) -> Result<(), HandlerError> {
    let (kind, title) = conflict.request();
    tracing::warn!(
        source = update.source.subscription_source(),
        external_id = %update.external_id,
        kind,
        "live subscription update not applied"
    );
    let open: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM support_requests
         WHERE workspace_id = $1 AND topic = 'subscription' AND deleted_at IS NULL
           AND CASE WHEN $4 = 'other_workspace'
                    THEN diagnostics ->> 'transaction_id' IS NOT DISTINCT FROM $5
                    ELSE status IN ('open', 'answered') END
           AND diagnostics ->> 'kind' = $4
           AND diagnostics ->> 'source' = $2 AND diagnostics ->> 'external_id' = $3
         LIMIT 1",
    )
    .bind(workspace_id)
    .bind(update.source.subscription_source())
    .bind(&update.external_id)
    .bind(kind)
    .bind(transaction_id(update))
    .fetch_optional(&mut *tx)
    .await
    .map_err(dberr)?;
    if open.is_some() {
        return Ok(());
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO support_requests (id, workspace_id, topic, title, diagnostics)
         VALUES ($1, $2, 'subscription', $3, $4)",
    )
    .bind(id)
    .bind(workspace_id)
    .bind(title)
    .bind(json!({
        "schema_version": 1,
        "kind": kind,
        "source": update.source.subscription_source(),
        "external_id": update.external_id,
        "transaction_id": transaction_id(update),
        "product_key": update.product_key,
    }))
    .execute(&mut *tx)
    .await
    .map_err(dberr)?;
    support::reply::enqueue_sync(tx, workspace_id, id)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    Ok(())
}

/// Whether the subscription of `update` gives access now in a workspace that is not
/// `workspace_id`. The answer names no workspace. `conn` has `workspace_id` as its RLS context.
///
/// # Errors
/// Database errors.
pub async fn live_in_other_workspace(
    conn: &mut PgConnection,
    update: &SubscriptionUpdate,
    workspace_id: Uuid,
) -> db::Result<bool> {
    Ok(
        sqlx::query_scalar("SELECT subscription_live_elsewhere($1, $2, $3)")
            .bind(update.source.subscription_source())
            .bind(&update.external_id)
            .bind(workspace_id)
            .fetch_one(conn)
            .await?,
    )
}

/// One claim or report of a store subscription at a time.
async fn lock_store_subscription(
    tx: &mut PgConnection,
    update: &SubscriptionUpdate,
) -> Result<(), HandlerError> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 1))")
        .bind(format!(
            "{}:{}",
            update.source.subscription_source(),
            update.external_id
        ))
        .execute(&mut *tx)
        .await
        .map_err(dberr)?;
    Ok(())
}

/// Keeps the refund of one store transaction. A second refund of it (after a reversal) moves the
/// time forward. The caller holds [`lock_store_subscription`].
async fn record_refund(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    update: &SubscriptionUpdate,
) -> Result<(), HandlerError> {
    let (UpdateKind::Refunded, Some(transaction)) = (update.kind, transaction_id(update)) else {
        return Ok(());
    };
    let inserted = sqlx::query(
        "INSERT INTO store_refunds
             (id, workspace_id, source, external_id, store_transaction_id, refunded_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (source, external_id, store_transaction_id) DO NOTHING",
    )
    .bind(Uuid::now_v7())
    .bind(workspace_id)
    .bind(update.source.subscription_source())
    .bind(&update.external_id)
    .bind(transaction)
    .bind(update.occurred_at)
    .execute(&mut *tx)
    .await
    .map_err(dberr)?;
    if inserted.rows_affected() == 0 {
        sqlx::query(
            "UPDATE store_refunds SET refunded_at = $4
             WHERE source = $1 AND external_id = $2 AND store_transaction_id = $3
               AND refunded_at < $4",
        )
        .bind(update.source.subscription_source())
        .bind(&update.external_id)
        .bind(transaction)
        .bind(update.occurred_at)
        .execute(&mut *tx)
        .await
        .map_err(dberr)?;
    }
    Ok(())
}

/// Whether the update gives access with a transaction that the store refunded at the time of its
/// signature or later. The caller holds [`lock_store_subscription`].
async fn is_refunded(
    tx: &mut PgConnection,
    update: &SubscriptionUpdate,
) -> Result<bool, HandlerError> {
    let (UpdateKind::Active | UpdateKind::Grace, Some(transaction)) =
        (update.kind, transaction_id(update))
    else {
        return Ok(false);
    };
    sqlx::query_scalar(
        "SELECT EXISTS (
             SELECT 1 FROM store_refunds
             WHERE source = $1 AND external_id = $2 AND store_transaction_id = $3
               AND refunded_at >= $4)",
    )
    .bind(update.source.subscription_source())
    .bind(&update.external_id)
    .bind(transaction)
    .bind(update.occurred_at)
    .fetch_one(&mut *tx)
    .await
    .map_err(dberr)
}

/// The check of the sync path: whether the subscription is live in another workspace. A paid
/// update is then lost for `workspace_id`, so it opens the support request of the notification
/// path (K65). The caller commits the transaction.
///
/// # Errors
/// [`HandlerError::Retry`] for a database error.
pub async fn refuse_other_workspace(
    tx: &mut PgConnection,
    update: &SubscriptionUpdate,
    workspace_id: Uuid,
) -> Result<bool, HandlerError> {
    if !live_in_other_workspace(tx, update, workspace_id)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?
    {
        return Ok(false);
    }
    if is_live(update) {
        lock_store_subscription(tx, update).await?;
        open_conflict_item(tx, workspace_id, update, Conflict::OtherWorkspace).await?;
    }
    Ok(true)
}

/// The stored row of a subscription that another workspace holds.
type HeldRow = (
    Uuid,
    i64,
    String,
    Option<DateTime<Utc>>,
    Option<DateTime<Utc>>,
    bool,
    bool,
);

/// What to do with a subscription that another workspace holds (K65).
enum Held {
    /// The old row is retired: the new workspace gets its own row.
    Released,
    /// The old subscription is live: nothing changes.
    Live,
    /// The update is older than the stored state.
    Stale,
}

async fn use_workspace(tx: &mut PgConnection, workspace_id: Uuid) -> Result<(), HandlerError> {
    db::set_workspace_id(tx, workspace_id)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))
}

/// Retires the subscription row of `holder` when it gives no access: the workspace loses the
/// entitlement, and its row gives up the store id. Runs in the RLS context of `holder`.
async fn release(
    tx: &mut PgConnection,
    holder: Uuid,
    update: &SubscriptionUpdate,
) -> Result<Held, HandlerError> {
    let row: Option<HeldRow> = sqlx::query_as(
        "SELECT id, version, status, period_ends_at, last_verified_at,
                deleted_at IS NULL AND status IN ('active', 'grace')
                    AND (period_ends_at IS NULL OR period_ends_at > now()),
                COALESCE(status = 'cancelled' AND store_purchased_at < $3, false)
         FROM subscriptions WHERE source = $1 AND external_id = $2 FOR UPDATE",
    )
    .bind(update.source.subscription_source())
    .bind(&update.external_id)
    .bind(update.purchased_at)
    .fetch_optional(&mut *tx)
    .await
    .map_err(dberr)?;
    let Some((id, version, status, period_ends_at, verified_at, live, bought_later)) = row else {
        return Ok(Held::Released);
    };
    if !bought_later && verified_at.is_some_and(|at| at > update.occurred_at) {
        return Ok(Held::Stale);
    }
    if live {
        return Ok(Held::Live);
    }
    sqlx::query(
        "UPDATE subscriptions SET external_id = 'moved:' || id,
                deleted_at = COALESCE(deleted_at, now())
         WHERE id = $1",
    )
    .bind(id)
    .execute(&mut *tx)
    .await
    .map_err(dberr)?;
    sqlx::query(
        "UPDATE entitlements SET deleted_at = now()
         WHERE subscription_id = $1 AND deleted_at IS NULL",
    )
    .bind(id)
    .execute(&mut *tx)
    .await
    .map_err(dberr)?;
    // The audit row of the old workspace names no other workspace.
    db::append_audit(
        tx,
        holder,
        &db::NewAuditEntry {
            actor_kind: db::ActorKind::System,
            actor_id: None,
            event: db::AuditEvent::EntitlementChange,
            record_kind: "subscription".to_owned(),
            record_id: Some(id),
            previous_value: Some(json!({
                "external_id": update.external_id,
                "status": status,
                "period_ends_at": period_ends_at,
            })),
            new_value: Some(json!({ "entitlement": null, "moved_to_another_workspace": true })),
            reason: None,
        },
    )
    .await
    .map_err(|e| HandlerError::Retry(e.to_string()))?;
    enqueue(
        tx,
        &NewOutboxEvent {
            topic: CHANGED_TOPIC.to_owned(),
            workspace_id: Some(holder),
            entity: Some(Entity {
                kind: "subscription".to_owned(),
                id,
                version: version + 1,
            }),
            data: Some(json!({ "status": "expired" })),
        },
    )
    .await
    .map_err(|e| HandlerError::Retry(e.to_string()))?;
    Ok(Held::Released)
}

/// Makes the store id free for `workspace_id` when another workspace holds it. Returns `false`
/// when the update must not apply. The caller holds [`lock_store_subscription`].
async fn claim(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    update: &SubscriptionUpdate,
) -> Result<bool, HandlerError> {
    let holder: Option<Uuid> = sqlx::query_scalar("SELECT subscription_holder($1, $2)")
        .bind(update.source.subscription_source())
        .bind(&update.external_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(dberr)?;
    let Some(holder) = holder.filter(|h| *h != workspace_id) else {
        return Ok(true);
    };
    if !is_live(update) {
        tracing::info!(
            external_id = %update.external_id,
            "subscription update skipped: another workspace holds the subscription"
        );
        return Ok(false);
    }
    use_workspace(tx, holder).await?;
    let held = release(tx, holder, update).await;
    use_workspace(tx, workspace_id).await?;
    match held? {
        Held::Released => Ok(true),
        Held::Live => {
            open_conflict_item(tx, workspace_id, update, Conflict::OtherWorkspace).await?;
            Ok(false)
        }
        Held::Stale => {
            tracing::info!(
                external_id = %update.external_id,
                "subscription update skipped: older than the stored state"
            );
            Ok(false)
        }
    }
}

/// Writes the subscription row. `None`: the update is older than the stored state.
async fn upsert(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    update: &SubscriptionUpdate,
) -> Result<Option<(Uuid, i64)>, HandlerError> {
    let plan = update.plan_key.map(PlanKey::as_str);
    let seats = update.seats.map(|n| i32::try_from(n).unwrap_or(i32::MAX));
    sqlx::query_as(
        "INSERT INTO subscriptions
             (id, workspace_id, source, external_id, product_key, status, period_ends_at,
              last_verified_at, plan_key, seats, paddle_customer_id, store_transaction_id,
              store_purchased_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         ON CONFLICT (source, external_id) DO UPDATE
         SET product_key = EXCLUDED.product_key,
             plan_key = COALESCE(EXCLUDED.plan_key, subscriptions.plan_key),
             seats = COALESCE(EXCLUDED.seats, subscriptions.seats),
             paddle_customer_id = COALESCE(EXCLUDED.paddle_customer_id,
                                           subscriptions.paddle_customer_id),
             status = EXCLUDED.status,
             period_ends_at = EXCLUDED.period_ends_at,
             -- A reversed refund brings back an old purchase. It keeps the time of the stored
             -- state, so a later purchase that arrives after it still applies.
             last_verified_at = COALESCE(CASE WHEN $15 THEN subscriptions.last_verified_at END,
                                         EXCLUDED.last_verified_at),
             -- The transaction that gives the access; an end keeps it. A refund names its
             -- own transaction, so that its reversal is found.
             store_transaction_id = CASE
                 WHEN EXCLUDED.status IN ('active', 'grace') THEN EXCLUDED.store_transaction_id
                 WHEN EXCLUDED.status = 'cancelled'
                     THEN COALESCE(EXCLUDED.store_transaction_id,
                                   subscriptions.store_transaction_id)
                 ELSE subscriptions.store_transaction_id END,
             store_purchased_at = CASE WHEN EXCLUDED.status IN ('active', 'grace')
                 THEN EXCLUDED.store_purchased_at
                 ELSE subscriptions.store_purchased_at END
         WHERE subscriptions.workspace_id = EXCLUDED.workspace_id
           AND (subscriptions.last_verified_at IS NULL
                OR subscriptions.last_verified_at <= EXCLUDED.last_verified_at
                -- App Store: a purchase that is later than the refunded one, delivered late.
                OR COALESCE(subscriptions.source = 'app_store'
                            AND subscriptions.status = 'cancelled'
                            AND EXCLUDED.status IN ('active', 'grace')
                            AND EXCLUDED.store_purchased_at > subscriptions.store_purchased_at,
                            false))
           -- App Store: a synced transaction has no renewal state, so its end does not end a
           -- grace period that still runs.
           AND NOT COALESCE(
                   subscriptions.source = 'app_store'
                   AND subscriptions.status = 'grace'
                   AND subscriptions.period_ends_at > now()
                   AND EXCLUDED.status = 'expired'
                   AND $14,
                   false)
           -- App Store: two transactions of one subscription can arrive with the older period
           -- signed later. It does not replace a newer active period; a revocation does. Another
           -- product can have a shorter period (a change of plan).
           AND NOT COALESCE(
                   subscriptions.source = 'app_store'
                   AND subscriptions.status = 'active'
                   AND EXCLUDED.status <> 'cancelled'
                   AND EXCLUDED.period_ends_at < subscriptions.period_ends_at
                   AND (EXCLUDED.status = 'expired'
                        OR EXCLUDED.product_key = subscriptions.product_key),
                   false)
           -- App Store: a refund names one transaction. Another one than the current does not
           -- end the access, whatever its period (a change of plan); only a later period of the
           -- same product is a newer transaction. Without the ids the period of an active row
           -- decides; the end of a grace period is not the end of its transaction.
           AND NOT COALESCE(
                   subscriptions.source = 'app_store'
                   AND subscriptions.status IN ('active', 'grace')
                   AND EXCLUDED.status = 'cancelled'
                   AND CASE
                       WHEN subscriptions.store_transaction_id <> EXCLUDED.store_transaction_id
                           THEN NOT (EXCLUDED.product_key = subscriptions.product_key
                                     AND EXCLUDED.period_ends_at > subscriptions.period_ends_at)
                       WHEN subscriptions.store_transaction_id = EXCLUDED.store_transaction_id
                           THEN false
                       ELSE subscriptions.status = 'active'
                            AND EXCLUDED.period_ends_at < subscriptions.period_ends_at
                   END,
                   false)
         RETURNING id, version",
    )
    .bind(Uuid::now_v7())
    .bind(workspace_id)
    .bind(update.source.subscription_source())
    .bind(&update.external_id)
    .bind(&update.product_key)
    .bind(update.kind.status())
    .bind(update.period_ends_at)
    .bind(update.occurred_at)
    .bind(plan)
    .bind(seats)
    .bind(&update.customer_id)
    .bind(transaction_id(update))
    .bind(update.purchased_at)
    .bind(update.notification_id.starts_with("sync:"))
    .bind(update.notification_id.starts_with(REFUND_REVERSED_PREFIX))
    .fetch_optional(&mut *tx)
    .await
    .map_err(dberr)
}

/// Whether a reversed refund is for a state that is gone: another workspace holds the
/// subscription now, or its row holds another transaction. `false` for any other update. The
/// caller holds [`lock_store_subscription`] and has the RLS context of `workspace_id`.
async fn is_outdated_reversal(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    update: &SubscriptionUpdate,
) -> Result<bool, HandlerError> {
    if !update.notification_id.starts_with(REFUND_REVERSED_PREFIX) {
        return Ok(false);
    }
    let holder: Option<Uuid> = sqlx::query_scalar("SELECT subscription_holder($1, $2)")
        .bind(update.source.subscription_source())
        .bind(&update.external_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(dberr)?;
    if holder.is_some_and(|h| h != workspace_id) {
        return Ok(true);
    }
    let stored: Option<String> = sqlx::query_scalar(
        "SELECT store_transaction_id FROM subscriptions WHERE source = $1 AND external_id = $2",
    )
    .bind(update.source.subscription_source())
    .bind(&update.external_id)
    .fetch_optional(&mut *tx)
    .await
    .map_err(dberr)?
    .flatten();
    Ok(stored.is_some_and(|t| Some(t.as_str()) != transaction_id(update)))
}

/// Applies one update: upserts the subscription and its entitlement and writes the
/// `subscription.changed` event. Returns `false` when the update is older than the stored state,
/// when the store refunded its transaction, or when another live subscription exists (a support
/// request is opened).
///
/// # Errors
/// [`HandlerError::Permanent`] for an update that cannot apply (no workspace, unknown
/// workspace); [`HandlerError::Retry`] for a transient database error.
pub async fn apply(
    tx: &mut PgConnection,
    update: &SubscriptionUpdate,
) -> Result<bool, HandlerError> {
    let workspace_id = update.workspace_id.ok_or_else(|| {
        HandlerError::Permanent("notification has no workspace (appAccountToken)".to_owned())
    })?;
    let until = update
        .entitlement_until()
        .ok_or_else(|| HandlerError::Permanent("update has no period end".to_owned()))?;
    db::set_actor_kind(tx, db::ActorKind::System)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    db::set_workspace_id(tx, workspace_id)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    let exists: Option<i32> = sqlx::query_scalar("SELECT 1 FROM workspaces WHERE id = $1")
        .bind(workspace_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(dberr)?;
    if exists.is_none() {
        return Err(HandlerError::Permanent(format!(
            "workspace {workspace_id} not found"
        )));
    }

    lock_workspace(tx, workspace_id).await?;
    lock_store_subscription(tx, update).await?;
    record_refund(tx, workspace_id, update).await?;
    if is_refunded(tx, update).await? {
        tracing::info!(
            external_id = %update.external_id,
            "subscription update skipped: the store refunded the transaction"
        );
        return Ok(false);
    }
    if is_outdated_reversal(tx, workspace_id, update).await? {
        tracing::info!(
            external_id = %update.external_id,
            "reversed refund skipped: the subscription holds another transaction"
        );
        return Ok(false);
    }
    if is_live(update) && has_other_live_subscription(tx, workspace_id, update).await? {
        open_conflict_item(tx, workspace_id, update, Conflict::DoubleSource).await?;
        return Ok(false);
    }
    if !claim(tx, workspace_id, update).await? {
        return Ok(false);
    }

    let upserted = upsert(tx, workspace_id, update).await?;
    let Some((subscription_id, version)) = upserted else {
        tracing::info!(
            external_id = %update.external_id,
            "subscription update skipped: older than the stored state"
        );
        return Ok(false);
    };

    write_entitlement(tx, workspace_id, subscription_id, update, until).await?;

    enqueue(
        tx,
        &NewOutboxEvent {
            topic: CHANGED_TOPIC.to_owned(),
            workspace_id: Some(workspace_id),
            entity: Some(Entity {
                kind: "subscription".to_owned(),
                id: subscription_id,
                version,
            }),
            data: Some(json!({ "status": update.kind.status() })),
        },
    )
    .await
    .map_err(|e| HandlerError::Retry(e.to_string()))?;
    Ok(true)
}

/// The system message that closes a request after the subscription is applied.
const APPLIED_MESSAGE: &str = "Aboneliğiniz artık bu çalışma alanında etkin.\n\n\
                               Your subscription is now active in this workspace.";

/// Applies an App Store subscription that was refused because it was live in another workspace,
/// for each open support request whose subscription is not live elsewhere now (#2071). The state
/// comes from the store. It returns the number of closed requests. A request that fails stays
/// open for the next run.
///
/// # Errors
/// Database errors of the list of requests.
pub async fn apply_waiting(pool: &PgPool, store: &dyn StoreClient) -> db::Result<u64> {
    let waiting: Vec<(Uuid, Uuid, String)> = sqlx::query_as(
        "SELECT workspace_id, id, external_id FROM subscription_requests_now_free()",
    )
    .fetch_all(pool)
    .await?;
    let mut closed = 0_u64;
    for (workspace_id, request_id, external_id) in waiting {
        match apply_one_waiting(pool, store, workspace_id, request_id, &external_id).await {
            Ok(true) => closed += 1,
            Ok(false) => {}
            Err(e) => {
                tracing::warn!(%request_id, error = ?e, "waiting subscription not applied");
            }
        }
    }
    Ok(closed)
}

/// One waiting request in its own transaction. Nothing changes and the answer is `false` when the
/// store gives no live state of this subscription for this workspace (`appAccountToken`).
async fn apply_one_waiting(
    pool: &PgPool,
    store: &dyn StoreClient,
    workspace_id: Uuid,
    request_id: Uuid,
    external_id: &str,
) -> Result<bool, HandlerError> {
    let request = ReverifyRequest {
        workspace_id,
        source: Source::AppStore.subscription_source().to_owned(),
        external_id: external_id.to_owned(),
    };
    // The store call is before the transaction: no lock waits for the network.
    let update = store
        .reverify(&request)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    if update.workspace_id != Some(workspace_id)
        || update.external_id != external_id
        || update.source != Source::AppStore
        || !is_live(&update)
    {
        return Ok(false);
    }
    let mut tx = pool.begin().await.map_err(dberr)?;
    apply(&mut tx, &update).await?;
    // `apply` can refuse (refund, a second live source). Only a live row here closes the request.
    let holds: bool = sqlx::query_scalar(
        "SELECT EXISTS (
             SELECT 1 FROM subscriptions
             WHERE workspace_id = $1 AND source = $2 AND external_id = $3
               AND deleted_at IS NULL AND status IN ('active', 'grace')
               AND (period_ends_at IS NULL OR period_ends_at > now()))",
    )
    .bind(workspace_id)
    .bind(&request.source)
    .bind(external_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(dberr)?;
    if !holds {
        tx.commit().await.map_err(dberr)?;
        return Ok(false);
    }
    let resolved = sqlx::query(
        "UPDATE support_requests SET status = 'resolved', resolved_at = now(), updated_by = NULL,
                diagnostics = diagnostics || jsonb_build_object('applied_at', now())
         WHERE id = $1 AND deleted_at IS NULL AND status IN ('open', 'answered')",
    )
    .bind(request_id)
    .execute(&mut *tx)
    .await
    .map_err(dberr)?;
    if resolved.rows_affected() == 0 {
        tx.commit().await.map_err(dberr)?;
        return Ok(false);
    }
    sqlx::query(
        "INSERT INTO support_messages (id, workspace_id, request_id, author_kind, body)
         VALUES ($1, $2, $3, 'system', $4)",
    )
    .bind(Uuid::now_v7())
    .bind(workspace_id)
    .bind(request_id)
    .bind(APPLIED_MESSAGE)
    .execute(&mut *tx)
    .await
    .map_err(dberr)?;
    support::reply::enqueue_sync(&mut tx, workspace_id, request_id)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    tx.commit().await.map_err(dberr)?;
    Ok(true)
}

/// Outbox topic of a staff request for a store re-verification
/// (`support::panel::REVERIFY_TOPIC`).
pub const REVERIFY_TOPIC: &str = "subscription.reverify_requested";

/// Durable name of the re-verification consumer.
pub const REVERIFY_CONSUMER: &str = "subscription-reverify";

/// NATS subject filter of the [`REVERIFY_TOPIC`] events (any workspace, any correction).
#[must_use]
pub fn reverify_filter() -> String {
    format!(
        "{}.*.{}.*.{REVERIFY_TOPIC}",
        events::SUBJECT_PREFIX,
        support::panel::CORRECTION_ENTITY
    )
}

/// The consumer of [`REVERIFY_TOPIC`] events: it reads the state of each subscription of the
/// workspace from the store and writes the answer through [`apply`]. It ends the correction with
/// `support::panel::finish_reverification`.
#[derive(Clone)]
pub struct ReverifyHandler {
    store: std::sync::Arc<dyn StoreClient>,
}

impl ReverifyHandler {
    /// A consumer with the store client.
    #[must_use]
    pub fn new(store: std::sync::Arc<dyn StoreClient>) -> Self {
        Self { store }
    }
}

impl std::fmt::Debug for ReverifyHandler {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ReverifyHandler").finish_non_exhaustive()
    }
}

impl Handler for ReverifyHandler {
    fn handle<'a>(
        &'a self,
        event: &'a Event,
        tx: &'a mut PgConnection,
    ) -> BoxFuture<'a, Result<(), HandlerError>> {
        Box::pin(async move {
            if event.topic != REVERIFY_TOPIC {
                return Ok(());
            }
            let Some(workspace_id) = event.workspace_id else {
                return Err(HandlerError::Permanent("event has no workspace".to_owned()));
            };
            let id = event
                .body
                .pointer("/entity/id")
                .and_then(Value::as_str)
                .and_then(|s| Uuid::parse_str(s).ok())
                .ok_or_else(|| HandlerError::Permanent("event has no correction".to_owned()))?;
            reverify(tx, workspace_id, id, self.store.as_ref()).await?;
            Ok(())
        })
    }
}

/// Reads the current state of each subscription of the workspace from the store, applies it
/// through [`apply`], and ends the correction. It returns the result text. A store error ends the
/// correction with the state `failed`.
///
/// # Errors
/// [`HandlerError::Permanent`] for an unknown correction or a correction of another kind;
/// [`HandlerError::Retry`] for a database error.
pub async fn reverify(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    correction_id: Uuid,
    store: &dyn StoreClient,
) -> Result<String, HandlerError> {
    db::set_actor_kind(tx, db::ActorKind::System)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    db::set_workspace_id(tx, workspace_id)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    let row: Option<(String, String)> =
        sqlx::query_as("SELECT kind, status FROM support_corrections WHERE id = $1")
            .bind(correction_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(dberr)?;
    let Some((kind, status)) = row else {
        return Err(HandlerError::Permanent(format!(
            "correction {correction_id} not found"
        )));
    };
    if kind != "subscription_reverify" {
        return Ok(format!(
            "correction {correction_id} is not a store re-verification"
        ));
    }
    if status != "pending" {
        return Ok(format!("correction {correction_id} is {status}"));
    }
    let targets: Vec<(String, String)> = sqlx::query_as(
        "SELECT source, external_id FROM subscriptions
         WHERE workspace_id = $1 AND deleted_at IS NULL
         ORDER BY last_verified_at DESC NULLS LAST, id",
    )
    .bind(workspace_id)
    .fetch_all(&mut *tx)
    .await
    .map_err(dberr)?;
    if targets.is_empty() {
        let result = "no subscription to re-verify".to_owned();
        finish(tx, workspace_id, correction_id, false, &result).await?;
        return Ok(result);
    }

    let mut changed = 0_usize;
    for (source, external_id) in targets {
        let request = ReverifyRequest {
            workspace_id,
            source: source.clone(),
            external_id: external_id.clone(),
        };
        let update = match store.reverify(&request).await {
            Ok(update) => update,
            Err(e) => {
                let result = format!("store error for {source}/{external_id}: {e}");
                finish(tx, workspace_id, correction_id, false, &result).await?;
                return Ok(result);
            }
        };
        if update.workspace_id != Some(workspace_id) {
            let result =
                format!("the store gave the state of another workspace for {source}/{external_id}");
            finish(tx, workspace_id, correction_id, false, &result).await?;
            return Ok(result);
        }
        if update.entitlement_until().is_none() {
            // `apply` refuses it for good: end the correction here, or it stays pending.
            let result = format!("the store gave no period end for {source}/{external_id}");
            finish(tx, workspace_id, correction_id, false, &result).await?;
            return Ok(result);
        }
        if apply(tx, &update).await? {
            changed += 1;
        }
    }
    let result = match changed {
        0 => "no change applied: the store state is older, or another subscription is live"
            .to_owned(),
        1 => "1 subscription re-verified".to_owned(),
        n => format!("{n} subscriptions re-verified"),
    };
    finish(tx, workspace_id, correction_id, true, &result).await?;
    Ok(result)
}

async fn finish(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    correction_id: Uuid,
    applied: bool,
    result: &str,
) -> Result<(), HandlerError> {
    // `support_corrections.result` holds 500 characters; a store error text can be longer.
    let result: String = result.chars().take(500).collect();
    support::panel::finish_reverification(tx, workspace_id, correction_id, applied, &result)
        .await
        .map_err(|e| HandlerError::Retry(e.to_string()))?;
    Ok(())
}
