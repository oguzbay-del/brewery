//! Escalation chain of an alert rule (#1908). An alert with a chain gets one row in
//! `alert_escalations` with a copy of the levels, so a changed rule does not change a chain that
//! runs. The tick sends the next due level. A trigger on `notifications` stops the chain when a
//! notification of the alert is acknowledged, ignored or closed. The tick stops it when the batch
//! or the workspace is closed or deleted. `stopped_at` marks an answered or obsolete alert; a chain
//! whose last level ran only has no `due_at`.

use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{PgConnection, types::Json};
use uuid::Uuid;

use crate::{
    Result,
    create::{NewNotification, SCOPE_HOLDS_BATCH, create_linked},
};

/// Most levels of a chain.
pub const MAX_LEVELS: usize = 5;

/// One level of a chain.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Level {
    /// Minutes after the start of the alert.
    pub after_minutes: i32,
    /// `user`, `role` or `group`.
    pub notify: String,
    /// User id, role code (`roles.template_key`) or shift id.
    pub target_id: String,
    /// `push` or `email`.
    pub channel: String,
}

/// The chain of one alert while its first notifications are created.
#[derive(Debug)]
pub(crate) struct Chain {
    /// Identifier of the running chain of the rule and the batch, or of the new one.
    pub id: Uuid,
    /// Levels of a new chain; `None` when the chain already runs.
    levels: Option<Vec<Level>>,
    /// Cooldown window of the alert that starts the chain.
    window: Cooldown,
}

/// A cooldown window: its number and the cooldown that gives the number its meaning.
#[derive(Debug, Clone, Copy)]
pub(crate) struct Cooldown {
    /// Number of the window.
    pub number: i64,
    /// Cooldown of the rule, in minutes.
    pub minutes: i64,
}

/// The chain that the notifications of this rule and batch belong to. `None` when the rule has no
/// chain, the workspace is not in Business mode, or a chain of this `window` already ended (one
/// chain for each rule, batch and cooldown window).
///
/// The advisory lock serializes two evaluations of the same rule and batch.
pub(crate) async fn open(
    conn: &mut PgConnection,
    (workspace_id, rule_id, batch_id): (Uuid, Uuid, Uuid),
    window: Cooldown,
) -> Result<Option<Chain>> {
    let levels: Vec<(i32, String, String, String)> = sqlx::query_as(
        "SELECT e.after_minutes, e.notify, e.target_id, e.channel
         FROM alert_rule_escalations e
         JOIN workspaces w ON w.id = e.workspace_id AND w.mode = 'business'
         WHERE e.workspace_id = $1 AND e.rule_id = $2 ORDER BY e.level",
    )
    .bind(workspace_id)
    .bind(rule_id)
    .fetch_all(&mut *conn)
    .await?;
    if levels.is_empty() {
        return Ok(None);
    }
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(format!("escalation:{rule_id}:{batch_id}"))
        .execute(&mut *conn)
        .await?;
    let running: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM alert_escalations
         WHERE workspace_id = $1 AND rule_id = $2 AND batch_id = $3 AND due_at IS NOT NULL
         FOR UPDATE",
    )
    .bind(workspace_id)
    .bind(rule_id)
    .bind(batch_id)
    .fetch_optional(&mut *conn)
    .await?;
    if let Some(id) = running {
        return Ok(Some(Chain {
            id,
            levels: None,
            window,
        }));
    }
    let in_window: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM alert_escalations
         WHERE workspace_id = $1 AND rule_id = $2 AND batch_id = $3
           AND cooldown_window = $4 AND cooldown_min = $5)",
    )
    .bind(workspace_id)
    .bind(rule_id)
    .bind(batch_id)
    .bind(window.number)
    .bind(window.minutes)
    .fetch_one(&mut *conn)
    .await?;
    if in_window {
        return Ok(None);
    }
    let levels = levels
        .into_iter()
        .map(|(after_minutes, notify, target_id, channel)| Level {
            after_minutes,
            notify,
            target_id,
            channel,
        })
        .collect();
    Ok(Some(Chain {
        id: Uuid::now_v7(),
        levels: Some(levels),
        window,
    }))
}

/// Stores a new chain. Call it in the same transaction after the first notifications.
pub(crate) async fn start(
    conn: &mut PgConnection,
    chain: Chain,
    (workspace_id, rule_id, batch_id): (Uuid, Uuid, Uuid),
    priority: i16,
    params: &Value,
    now: DateTime<Utc>,
) -> Result<()> {
    let Some(levels) = chain.levels else {
        return Ok(());
    };
    let Some(first) = levels.first() else {
        return Ok(());
    };
    let due_at = now + Duration::minutes(first.after_minutes.into());
    sqlx::query(
        "INSERT INTO alert_escalations
             (id, workspace_id, rule_id, batch_id, levels, params, priority, started_at, due_at,
              cooldown_window, cooldown_min)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
    )
    .bind(chain.id)
    .bind(workspace_id)
    .bind(rule_id)
    .bind(batch_id)
    .bind(Json(&levels))
    .bind(params)
    .bind(priority)
    .bind(now)
    .bind(due_at)
    .bind(chain.window.number)
    .bind(chain.window.minutes)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// The active members that a level names now. A target that no longer exists gives none. A role
/// assignment counts when it has no scope or its scope holds the batch.
async fn members(
    conn: &mut PgConnection,
    workspace_id: Uuid,
    batch_id: Uuid,
    level: &Level,
) -> Result<Vec<Uuid>> {
    let by_role = format!(
        "SELECT DISTINCT m.id FROM workspace_members m
         JOIN role_assignments ra ON ra.workspace_id = m.workspace_id AND ra.member_id = m.id
              AND ra.deleted_at IS NULL
         JOIN roles r ON r.workspace_id = ra.workspace_id AND r.id = ra.role_id
              AND r.deleted_at IS NULL
         WHERE m.workspace_id = $1 AND r.template_key = $2 AND m.status = 'active'
           AND m.deleted_at IS NULL AND {SCOPE_HOLDS_BATCH}"
    );
    let sql = match level.notify.as_str() {
        "user" => {
            "SELECT m.id FROM workspace_members m
             WHERE m.workspace_id = $1 AND m.user_id::text = $2 AND m.status = 'active'
               AND m.deleted_at IS NULL"
        }
        "role" => by_role.as_str(),
        _ => {
            "SELECT m.id FROM notification_shifts s
             JOIN notification_shift_members sm ON sm.shift_id = s.id
             JOIN workspace_members m ON m.id = sm.member_id AND m.status = 'active'
                  AND m.deleted_at IS NULL
             WHERE s.workspace_id = $1 AND s.id::text = $2 AND s.deleted_at IS NULL"
        }
    };
    let mut query = sqlx::query_scalar(sqlx::AssertSqlSafe(sql.to_owned()))
        .bind(workspace_id)
        .bind(&level.target_id);
    if level.notify == "role" {
        query = query.bind(batch_id);
    }
    Ok(query.fetch_all(conn).await?)
}

type StateRow = (Json<Vec<Level>>, Value, i16, Uuid, i16, DateTime<Utc>);

/// Sends the next due level of one chain and moves the chain on, in the transaction of the caller.
/// A row that another worker holds, or that stopped, is left alone.
///
/// # Errors
/// Database errors.
pub(crate) async fn run_level(
    conn: &mut PgConnection,
    workspace_id: Uuid,
    id: Uuid,
    now: DateTime<Utc>,
) -> Result<()> {
    let row: Option<StateRow> = sqlx::query_as(
        "SELECT levels, params, priority, batch_id, next_level, started_at
         FROM alert_escalations
         WHERE id = $1 AND stopped_at IS NULL AND due_at <= $2
         FOR UPDATE SKIP LOCKED",
    )
    .bind(id)
    .bind(now)
    .fetch_optional(&mut *conn)
    .await?;
    let Some((Json(levels), mut params, priority, batch_id, next, started_at)) = row else {
        return Ok(());
    };
    // An alert about a closed or deleted batch, or in a deleted workspace, is over.
    let open: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM batches b JOIN workspaces w ON w.id = b.workspace_id
         WHERE b.workspace_id = $1 AND b.id = $2 AND b.deleted_at IS NULL
           AND b.stage NOT IN ('completed', 'cancelled') AND w.deleted_at IS NULL)",
    )
    .bind(workspace_id)
    .bind(batch_id)
    .fetch_one(&mut *conn)
    .await?;
    if !open {
        sqlx::query("UPDATE alert_escalations SET stopped_at = now(), due_at = NULL WHERE id = $1")
            .bind(id)
            .execute(&mut *conn)
            .await?;
        return Ok(());
    }
    let index = usize::try_from(next - 1).unwrap_or(usize::MAX);
    if let Some(level) = levels.get(index) {
        let members = members(conn, workspace_id, batch_id, level).await?;
        if members.is_empty() {
            tracing::warn!(escalation = %id, level = next, "escalation level has no member");
        }
        if let Value::Object(map) = &mut params {
            map.insert("escalation_level".to_owned(), json!(next));
        }
        for member in members {
            let n = NewNotification {
                workspace_id,
                recipient_member_id: member,
                priority,
                kind: "alert.threshold".to_owned(),
                text_key: "notification.alert.threshold".to_owned(),
                params: params.clone(),
                batch_id: Some(batch_id),
                batch_step_id: None,
                dedupe_key: Some(format!("escalation:{id}:{next}:{member}")),
            };
            create_linked(conn, &n, Some(id), Some(&level.channel)).await?;
        }
    }
    // An overdue following level goes out with the next tick.
    let due_at = levels
        .get(index.saturating_add(1))
        .map(|l| started_at + Duration::minutes(l.after_minutes.into()));
    sqlx::query("UPDATE alert_escalations SET next_level = $2, due_at = $3 WHERE id = $1")
        .bind(id)
        .bind(next.saturating_add(1).min(6))
        .bind(due_at)
        .execute(&mut *conn)
        .await?;
    Ok(())
}
