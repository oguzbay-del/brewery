//! Creating a notification.

use db::outbox::{Entity, NewOutboxEvent, enqueue};
use serde_json::{Value, json};
use sqlx::PgConnection;
use uuid::Uuid;

use crate::{CREATED_TOPIC, ENTITY, Result};

/// A notification to create.
#[derive(Debug, Clone)]
pub struct NewNotification {
    /// Workspace.
    pub workspace_id: Uuid,
    /// Member who receives it.
    pub recipient_member_id: Uuid,
    /// 1 (critical), 2 (normal) or 3 (low).
    pub priority: i16,
    /// Kind (`alert.threshold`, `reminder`, `support.reply`).
    pub kind: String,
    /// Text key of the client catalog.
    pub text_key: String,
    /// Parameters of the text. `schema_version` is added.
    pub params: Value,
    /// Batch the notification is about.
    pub batch_id: Option<Uuid>,
    /// Batch step the notification is about.
    pub batch_step_id: Option<Uuid>,
    /// A second notification with the same key in the workspace is not created.
    pub dedupe_key: Option<String>,
}

/// Inserts the notification and the outbox event. Returns `None` when `dedupe_key` exists.
///
/// # Errors
/// Database errors.
pub async fn create(conn: &mut PgConnection, n: &NewNotification) -> Result<Option<Uuid>> {
    create_linked(conn, n, None, None).await
}

/// [`create`] for a notification of an alert with an escalation chain. `channel` limits the
/// delivery to `push` or `email`.
pub(crate) async fn create_linked(
    conn: &mut PgConnection,
    n: &NewNotification,
    alert_escalation_id: Option<Uuid>,
    channel: Option<&str>,
) -> Result<Option<Uuid>> {
    let mut params = n.params.clone();
    if let Value::Object(map) = &mut params {
        map.entry("schema_version").or_insert(json!(1));
    } else {
        params = json!({"schema_version": 1});
    }
    let id = Uuid::now_v7();
    let inserted: Option<(Uuid, i64)> = sqlx::query_as(
        "INSERT INTO notifications
             (id, workspace_id, recipient_member_id, priority, kind, text_key, params,
              batch_id, batch_step_id, dedupe_key, alert_escalation_id, channel)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (workspace_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
         RETURNING id, version",
    )
    .bind(id)
    .bind(n.workspace_id)
    .bind(n.recipient_member_id)
    .bind(n.priority)
    .bind(&n.kind)
    .bind(&n.text_key)
    .bind(params)
    .bind(n.batch_id)
    .bind(n.batch_step_id)
    .bind(&n.dedupe_key)
    .bind(alert_escalation_id)
    .bind(channel)
    .fetch_optional(&mut *conn)
    .await?;
    let Some((id, version)) = inserted else {
        return Ok(None);
    };
    enqueue(
        conn,
        &NewOutboxEvent {
            topic: CREATED_TOPIC.to_owned(),
            workspace_id: Some(n.workspace_id),
            entity: Some(Entity {
                kind: ENTITY.to_owned(),
                id,
                version,
            }),
            data: Some(json!({"priority": n.priority})),
        },
    )
    .await?;
    Ok(Some(id))
}

/// SQL condition on a role assignment `ra` with the workspace in `$1` and the batch in `$3`: the
/// assignment has no scope, or its scope holds the batch (the batch, its recipe, a vessel that holds
/// it now, or the area of that vessel). Without a batch (`$3` is null) each assignment counts.
pub(crate) const SCOPE_HOLDS_BATCH: &str = "(ra.scope_kind IS NULL OR $3::uuid IS NULL
    OR (ra.scope_kind = 'batch' AND ra.scope_id = $3)
    OR (ra.scope_kind = 'recipe' AND ra.scope_id =
        (SELECT v.recipe_id FROM batches b
         JOIN recipe_versions v ON v.workspace_id = b.workspace_id AND v.id = b.recipe_version_id
         WHERE b.workspace_id = $1 AND b.id = $3))
    OR EXISTS (SELECT 1 FROM vessel_occupancies o
        JOIN vessels ve ON ve.workspace_id = o.workspace_id AND ve.id = o.vessel_id
        WHERE o.workspace_id = $1 AND o.batch_id = $3 AND o.status = 'actual'
          AND o.deleted_at IS NULL AND upper_inf(o.period)
          AND ((ra.scope_kind = 'vessel' AND ra.scope_id = ve.id)
               OR (ra.scope_kind = 'area' AND ra.scope_id = ve.area_id))))";

/// Active members who record brewing data, for `batch_id` when the caller has one. When nobody
/// holds the permission, every active member.
///
/// # Errors
/// Database errors.
pub async fn recipients(
    conn: &mut PgConnection,
    workspace_id: Uuid,
    batch_id: Option<Uuid>,
) -> Result<Vec<Uuid>> {
    let with_permission: Vec<Uuid> = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "SELECT DISTINCT m.id
         FROM workspace_members m
         JOIN role_assignments ra ON ra.workspace_id = m.workspace_id AND ra.member_id = m.id
              AND ra.deleted_at IS NULL
         JOIN role_permissions rp ON rp.workspace_id = ra.workspace_id AND rp.role_id = ra.role_id
         WHERE m.workspace_id = $1 AND m.status = 'active' AND m.deleted_at IS NULL
           AND rp.permission = $2 AND {SCOPE_HOLDS_BATCH}"
    )))
    .bind(workspace_id)
    .bind("batch.record")
    .bind(batch_id)
    .fetch_all(&mut *conn)
    .await?;
    if !with_permission.is_empty() {
        return Ok(with_permission);
    }
    Ok(sqlx::query_scalar(
        "SELECT id FROM workspace_members
         WHERE workspace_id = $1 AND status = 'active' AND deleted_at IS NULL",
    )
    .bind(workspace_id)
    .fetch_all(&mut *conn)
    .await?)
}
