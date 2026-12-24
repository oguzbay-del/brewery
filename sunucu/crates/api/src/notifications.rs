//! Notifications (T2.24): the inbox and its actions, the notification preferences of the caller
//! and the alert rules.
//!
//! The worker creates and delivers notifications (`notifier` crate). The inbox shows only the
//! notifications of the caller. Actions: `approve` (acknowledged), `postpone` (snoozed until a
//! time) and `ignore` (dismissed).

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, patch, post, put},
};
use chrono::{DateTime, Duration, NaiveTime, Utc};
use notifier::{alert::Condition, escalation::MAX_LEVELS};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{Concurrency, check_if_match, conditional_get, record_response},
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode},
    library::{id_cursor, issue, not_found, paging, workspace},
    pagination::{ListParams, Page},
};

/// Permission that writes alert rules.
pub const RULE_PERMISSION: &str = "batch.record";
/// Permission that reads alert rules.
pub const READ_PERMISSION: &str = "recipe.view";
/// Permission that writes the on-call shifts.
pub const SHIFT_PERMISSION: &str = "workspace.manage";

/// A notification of the caller.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Notification {
    /// Identifier.
    pub id: Uuid,
    /// 1 (critical), 2 (normal) or 3 (low).
    pub priority: i16,
    /// Kind (`alert.threshold`, `reminder`, `support.reply`).
    pub kind: String,
    /// Text key of the client catalog.
    pub text_key: String,
    /// Parameters of the text.
    #[schema(value_type = Object)]
    pub params: Value,
    /// Batch.
    pub batch_id: Option<Uuid>,
    /// Batch step.
    pub batch_step_id: Option<Uuid>,
    /// `open`, `snoozed`, `acknowledged`, `dismissed` or `resolved`.
    pub status: String,
    /// End of the postponement.
    pub snoozed_until: Option<DateTime<Utc>>,
    /// Created at.
    pub created_at: DateTime<Utc>,
    /// Record version.
    pub version: i64,
}

const COLUMNS: &str = "id, priority, kind, text_key, params, batch_id, batch_step_id, status, \
                       snoozed_until, created_at, version";

/// Filter of the inbox.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct InboxFilter {
    /// `open`, `snoozed`, `acknowledged`, `dismissed` or `resolved`.
    pub status: Option<String>,
}

/// An action on a notification.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ActionBody {
    /// `approve`, `postpone` or `ignore`.
    pub action: String,
    /// `postpone`: until this time (default one hour, at most 7 days).
    pub until: Option<DateTime<Utc>>,
}

/// Notification preferences of the caller in the workspace.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Preferences {
    /// IANA time zone for quiet hours and the summary.
    pub timezone: String,
    /// Start of the quiet hours (`HH:MM`).
    pub quiet_start: Option<String>,
    /// End of the quiet hours (`HH:MM`).
    pub quiet_end: Option<String>,
    /// Push on.
    pub push_enabled: bool,
    /// E-mail on.
    pub email_enabled: bool,
    /// Daily summary on.
    pub daily_summary: bool,
    /// Time of the summary (`HH:MM`).
    pub summary_time: String,
}

const PREF_COLUMNS: &str = "timezone, to_char(quiet_start, 'HH24:MI') AS quiet_start, \
    to_char(quiet_end, 'HH24:MI') AS quiet_end, push_enabled, email_enabled, daily_summary, \
    to_char(summary_time, 'HH24:MI') AS summary_time";

/// New values of the preferences. Absent fields keep their value.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct PreferencesBody {
    /// IANA time zone.
    pub timezone: Option<String>,
    /// Start of the quiet hours; with `quiet_end`.
    pub quiet_start: Option<String>,
    /// End of the quiet hours; with `quiet_start`.
    pub quiet_end: Option<String>,
    /// Remove the quiet hours.
    pub clear_quiet_hours: Option<bool>,
    /// Push on.
    pub push_enabled: Option<bool>,
    /// E-mail on.
    pub email_enabled: Option<bool>,
    /// Daily summary on.
    pub daily_summary: Option<bool>,
    /// Time of the summary.
    pub summary_time: Option<String>,
}

/// An alert rule.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct AlertRule {
    /// Identifier.
    pub id: Uuid,
    /// Name.
    pub name: String,
    /// Condition (`schema_version`, `measurement`, `op`, `value`, `cooldown_min`).
    #[schema(value_type = Object)]
    pub condition: Value,
    /// Priority of the notification, 1..=3.
    pub priority: i16,
    /// `batch` or `device`; empty for every batch.
    pub scope_kind: Option<String>,
    /// Batch or device.
    pub scope_id: Option<Uuid>,
    /// On.
    pub enabled: bool,
    /// Muted until.
    pub muted_until: Option<DateTime<Utc>>,
    /// Record version.
    pub version: i64,
    /// Escalation chain, in the order of the levels; empty (`null`) without a chain.
    #[schema(max_items = 5)]
    #[sqlx(json(nullable))]
    pub escalation: Option<Vec<EscalationStep>>,
}

/// Who an escalation step notifies.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum EscalationTarget {
    /// One member (`target_id` is the user id).
    User,
    /// Every member of a role (`target_id` is the role code, `roles.template_key`).
    Role,
    /// Every member on call in one shift window of the workspace schedule
    /// (`target_id` is the shift id).
    Group,
}

/// Channel of an escalation step.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "lowercase")]
pub enum EscalationChannel {
    /// Push notification.
    Push,
    /// Email.
    Email,
}

/// One step of the escalation chain of an alert rule.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct EscalationStep {
    /// Minutes after the alert starts, when the step runs: 1 to 1440, larger than in the step
    /// before.
    #[schema(minimum = 1, maximum = 1440)]
    pub after_minutes: i32,
    /// Kind of the target.
    pub notify: EscalationTarget,
    /// User id (UUID), role code or shift id (UUID), as `notify` says.
    pub target_id: String,
    /// Channel.
    pub channel: EscalationChannel,
}

/// A shift window of the on-call schedule. An `end` before `start` crosses midnight.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct NotificationShift {
    /// Identifier.
    pub id: Uuid,
    /// Name.
    pub name: String,
    /// Days of the week, 0 (Sunday) to 6 (Saturday).
    pub days: Vec<i16>,
    /// Start, `HH:MM`.
    pub start: String,
    /// End, `HH:MM`.
    pub end: String,
    /// IANA time zone.
    pub timezone: String,
    /// Workspace member ids (`MemberResponse.id`) on call.
    pub member_ids: Vec<Uuid>,
}

/// A shift window in the body of `notificationshift_put`.
#[derive(Debug, Clone, Deserialize, ToSchema)]
pub struct NotificationShiftInput {
    /// Identifier of a stored shift. Leave it out for a new shift.
    pub id: Option<Uuid>,
    /// Name.
    pub name: String,
    /// Days of the week, 0 (Sunday) to 6 (Saturday).
    pub days: Vec<i16>,
    /// Start, `HH:MM`.
    pub start: String,
    /// End, `HH:MM`.
    pub end: String,
    /// IANA time zone.
    pub timezone: String,
    /// Workspace member ids (`MemberResponse.id`) on call, 1..=50, active members only.
    pub member_ids: Vec<Uuid>,
}

/// Body of `notificationshift_put`: the full list replaces the stored one.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NotificationShiftsBody {
    /// The shifts, at most 20. An element without `id` is new. A stored shift that is not in
    /// the list is deleted.
    pub shifts: Vec<NotificationShiftInput>,
}

const RULE_COLUMNS: &str = "id, name, condition, priority, scope_kind, scope_id, enabled, \
    muted_until, version, (SELECT jsonb_agg(jsonb_build_object('after_minutes', e.after_minutes, \
    'notify', e.notify, 'target_id', e.target_id, 'channel', e.channel) ORDER BY e.level) \
    FROM alert_rule_escalations e WHERE e.rule_id = alert_rules.id) AS escalation";

/// A new alert rule.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewAlertRule {
    /// Name, 1..=200 characters.
    pub name: String,
    /// Condition.
    #[schema(value_type = Object)]
    pub condition: Value,
    /// Priority 1..=3 (default 2).
    pub priority: Option<i16>,
    /// `batch` or `device`.
    pub scope_kind: Option<String>,
    /// Batch or device.
    pub scope_id: Option<Uuid>,
    /// Escalation chain, at most 5 steps. Business mode only.
    #[schema(max_items = 5)]
    pub escalation: Option<Vec<EscalationStep>>,
}

/// Changes of an alert rule.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct AlertRulePatch {
    /// Name.
    pub name: Option<String>,
    /// Condition.
    #[schema(value_type = Option<Object>)]
    pub condition: Option<Value>,
    /// Priority.
    pub priority: Option<i16>,
    /// On or off.
    pub enabled: Option<bool>,
    /// Mute until; the time must be in the future.
    pub muted_until: Option<DateTime<Utc>>,
    /// Escalation chain, at most 5 steps. Replaces the stored chain; an empty list removes it.
    /// A chain that already runs for an alert does not change.
    #[schema(max_items = 5)]
    pub escalation: Option<Vec<EscalationStep>>,
}

pub(crate) async fn member_id(tx: &mut PgConnection, ctx: &RequestContext) -> ApiResult<Uuid> {
    let workspace_id = ctx.workspace_id.ok_or_else(not_found)?;
    sqlx::query_scalar(
        "SELECT id FROM workspace_members WHERE user_id = $1 AND status = 'active'
           AND workspace_id = $2 AND deleted_at IS NULL",
    )
    .bind(ctx.identity.user_id)
    .bind(workspace_id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

fn example() -> Value {
    json!({"id": "0192f1c07a3b7000800000000000000b", "priority": 1, "kind": "alert.threshold",
        "text_key": "notification.alert.threshold",
        "params": {"schema_version": 1, "rule_name": "Too warm", "value": 23.4},
        "batch_id": "0192f1c07a3b7000800000000000000c", "batch_step_id": null, "status": "open",
        "snoozed_until": null, "created_at": "2026-11-28T12:00:00Z", "version": 1})
}

// --- inbox --------------------------------------------------------------------------------

/// The inbox of the caller, newest first.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/notifications",
    tag = "notifications",
    operation_id = "notification_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "Status filter"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")
    ),
    responses((status = 200, description = "A page of notifications", body = Page<Notification>,
        example = json!({"items": [example()], "next_cursor": null})))
)]
pub async fn notification_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<InboxFilter>,
) -> ApiResult<Json<Page<Notification>>> {
    let paging = paging(&params, &["id"], "-id")?;
    if filter
        .status
        .as_deref()
        .is_some_and(|s| !["open", "snoozed", "acknowledged", "dismissed", "resolved"].contains(&s))
    {
        return Err(issue("status", "invalid_value"));
    }
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {COLUMNS} FROM notifications WHERE recipient_member_id = $1 AND deleted_at IS NULL \
           AND ($2::text IS NULL OR status = $2) AND ($3::uuid IS NULL OR id {cmp} $3) \
         ORDER BY id {dir} LIMIT $4"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let member = member_id(&mut tx, &ctx).await?;
    let rows: Vec<Notification> = sqlx::query_as(sql)
        .bind(member)
        .bind(&filter.status)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

/// Approves, postpones or ignores a notification.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/notifications/{id}/actions",
    tag = "notifications",
    operation_id = "notification_action",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Notification")
    ),
    request_body = ActionBody,
    responses((status = 200, description = "The notification after the action",
        body = Notification, example = json!(example())))
)]
pub async fn notification_action(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<ActionBody>,
) -> ApiResult<Json<Notification>> {
    let now = Utc::now();
    let (status, event, until) = match body.action.as_str() {
        "approve" => ("acknowledged", "acknowledged", None),
        "ignore" => ("dismissed", "dismissed", None),
        "postpone" => {
            let until = body.until.unwrap_or_else(|| now + Duration::hours(1));
            if until <= now || until > now + Duration::days(7) {
                return Err(issue("/until", "out_of_range"));
            }
            ("snoozed", "snoozed", Some(until))
        }
        _ => return Err(issue("/action", "invalid_value")),
    };
    let mut tx = ctx.begin(&state.db).await?;
    let member = member_id(&mut tx, &ctx).await?;
    let sql = sqlx::AssertSqlSafe(format!(
        "UPDATE notifications SET status = $3, snoozed_until = $4, updated_by = $5
         WHERE id = $1 AND recipient_member_id = $2 AND deleted_at IS NULL
           AND status IN ('open', 'snoozed') RETURNING {COLUMNS}"
    ));
    let updated: Option<Notification> = sqlx::query_as(sql)
        .bind(id)
        .bind(member)
        .bind(status)
        .bind(until)
        .bind(ctx.identity.user_id)
        .fetch_optional(&mut *tx)
        .await?;
    let Some(updated) = updated else {
        let exists: Option<i32> = sqlx::query_scalar(
            "SELECT 1 FROM notifications WHERE id = $1 AND recipient_member_id = $2
               AND deleted_at IS NULL",
        )
        .bind(id)
        .bind(member)
        .fetch_optional(&mut *tx)
        .await?;
        return Err(if exists.is_some() {
            ApiError::new(ErrorCode::Conflict)
        } else {
            not_found()
        });
    };
    sqlx::query(
        "INSERT INTO notification_events (id, workspace_id, notification_id, kind, created_by)
         VALUES ($1, $2, $3, $4, $5)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(id)
    .bind(event)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Json(updated))
}

// --- preferences --------------------------------------------------------------------------

fn parse_time(field: &str, v: &str) -> ApiResult<NaiveTime> {
    NaiveTime::parse_from_str(v, "%H:%M").map_err(|_| issue(field, "invalid_value"))
}

/// The notification preferences of the caller. Defaults when nothing is saved.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/me/notification-preferences",
    tag = "notifications",
    operation_id = "notificationpreference_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "The preferences", body = Preferences,
        example = json!({"timezone": "America/New_York", "quiet_start": "22:00",
            "quiet_end": "07:00", "push_enabled": true, "email_enabled": true,
            "daily_summary": false, "summary_time": "08:00"})))
)]
pub async fn notificationpreference_get(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Json<Preferences>> {
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    Ok(Json(
        read_preferences(&mut tx, ws, ctx.identity.user_id).await?,
    ))
}

async fn read_preferences(tx: &mut PgConnection, ws: Uuid, user: Uuid) -> ApiResult<Preferences> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {PREF_COLUMNS} FROM notification_preferences
         WHERE workspace_id = $1 AND user_id = $2 AND deleted_at IS NULL"
    ));
    let row: Option<Preferences> = sqlx::query_as(sql)
        .bind(ws)
        .bind(user)
        .fetch_optional(&mut *tx)
        .await?;
    if let Some(row) = row {
        return Ok(row);
    }
    let timezone: String = sqlx::query_scalar("SELECT time_zone FROM workspaces WHERE id = $1")
        .bind(ws)
        .fetch_one(tx)
        .await?;
    Ok(Preferences {
        timezone,
        quiet_start: None,
        quiet_end: None,
        push_enabled: true,
        email_enabled: true,
        daily_summary: false,
        summary_time: "08:00".to_owned(),
    })
}

/// Changes the notification preferences of the caller.
#[utoipa::path(
    put,
    path = "/v1/workspaces/{workspace_id}/me/notification-preferences",
    tag = "notifications",
    operation_id = "notificationpreference_put",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = PreferencesBody,
    responses((status = 200, description = "The preferences after the change", body = Preferences,
        example = json!({"timezone": "America/New_York", "quiet_start": "22:00",
            "quiet_end": "07:00", "push_enabled": true, "email_enabled": true,
            "daily_summary": true, "summary_time": "08:00"})))
)]
pub async fn notificationpreference_put(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<PreferencesBody>,
) -> ApiResult<Json<Preferences>> {
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let mut p = read_preferences(&mut tx, ws, user).await?;
    if let Some(tz) = body.timezone {
        let known: bool =
            sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = $1)")
                .bind(&tz)
                .fetch_one(&mut *tx)
                .await?;
        if !known {
            return Err(issue("/timezone", "invalid_value"));
        }
        p.timezone = tz;
    }
    if body.clear_quiet_hours == Some(true) {
        p.quiet_start = None;
        p.quiet_end = None;
    }
    match (body.quiet_start, body.quiet_end) {
        (None, None) => {}
        (Some(a), Some(b)) => {
            parse_time("/quiet_start", &a)?;
            parse_time("/quiet_end", &b)?;
            p.quiet_start = Some(a);
            p.quiet_end = Some(b);
        }
        _ => return Err(issue("/quiet_end", "required_together")),
    }
    if let Some(v) = body.push_enabled {
        p.push_enabled = v;
    }
    if let Some(v) = body.email_enabled {
        p.email_enabled = v;
    }
    if let Some(v) = body.daily_summary {
        p.daily_summary = v;
    }
    if let Some(v) = body.summary_time {
        parse_time("/summary_time", &v)?;
        p.summary_time = v;
    }
    let sql = sqlx::AssertSqlSafe(format!(
        "INSERT INTO notification_preferences
             (id, workspace_id, user_id, timezone, quiet_start, quiet_end, push_enabled,
              email_enabled, daily_summary, summary_time, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5::time, $6::time, $7, $8, $9, $10::time, $3, $3)
         ON CONFLICT (workspace_id, user_id) DO UPDATE SET
             timezone = EXCLUDED.timezone, quiet_start = EXCLUDED.quiet_start,
             quiet_end = EXCLUDED.quiet_end, push_enabled = EXCLUDED.push_enabled,
             email_enabled = EXCLUDED.email_enabled, daily_summary = EXCLUDED.daily_summary,
             summary_time = EXCLUDED.summary_time, updated_by = EXCLUDED.updated_by
         RETURNING {PREF_COLUMNS}"
    ));
    let saved: Preferences = sqlx::query_as(sql)
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(user)
        .bind(&p.timezone)
        .bind(&p.quiet_start)
        .bind(&p.quiet_end)
        .bind(p.push_enabled)
        .bind(p.email_enabled)
        .bind(p.daily_summary)
        .bind(&p.summary_time)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(saved))
}

// --- alert rules --------------------------------------------------------------------------

fn rule_example() -> Value {
    json!({"id": "0192f1c07a3b7000800000000000000b", "name": "Too warm",
        "condition": {"schema_version": 1, "measurement": "temp_c", "op": "gt", "value": 22.0,
            "cooldown_min": 60},
        "priority": 1, "scope_kind": null, "scope_id": null, "enabled": true,
        "muted_until": null, "version": 1, "escalation": null})
}

/// Shifts and escalation are Business only (owner decision 2026-12-12, #1007).
async fn require_business(tx: &mut PgConnection, ws: Uuid) -> ApiResult<()> {
    let mode: String = sqlx::query_scalar("SELECT mode FROM workspaces WHERE id = $1")
        .bind(ws)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)?;
    if mode != "business" {
        return Err(ApiError::new(ErrorCode::Forbidden)
            .with_errors(vec![crate::error::FieldIssue::new("/", "business_only")]));
    }
    Ok(())
}

/// Checks the parts of an escalation chain that need no database.
fn check_escalation_fields(
    ctx: &RequestContext,
    steps: Option<&[EscalationStep]>,
) -> ApiResult<()> {
    let Some(steps) = steps else {
        return Ok(());
    };
    ctx.require(SHIFT_PERMISSION)?;
    if steps.len() > MAX_LEVELS {
        return Err(issue("/escalation", "too_many_items"));
    }
    let mut before = 0;
    for (i, step) in steps.iter().enumerate() {
        let field = format!("/escalation/{i}/after_minutes");
        if !(1..=1440).contains(&step.after_minutes) {
            return Err(issue(&field, "out_of_range"));
        }
        if step.after_minutes <= before {
            return Err(issue(&field, "invalid_value"));
        }
        before = step.after_minutes;
    }
    Ok(())
}

/// Replaces the chain of a rule. Each target must exist in the workspace.
async fn store_escalation(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    rule: Uuid,
    steps: &[EscalationStep],
) -> ApiResult<()> {
    if !steps.is_empty() {
        require_business(tx, ws).await?;
    }
    // Lock order (#1977): the shifts of a chain are locked in id order, as `notificationshift_put`
    // does. The row lock keeps each shift until the chain that names it is stored.
    let groups: Vec<String> = steps
        .iter()
        .filter(|s| matches!(s.notify, EscalationTarget::Group))
        .filter_map(|s| Uuid::parse_str(&s.target_id).ok())
        .map(|id| id.to_string())
        .collect();
    if !groups.is_empty() {
        sqlx::query(
            "SELECT id FROM notification_shifts WHERE workspace_id = $1 AND id::text = ANY ($2)
                 AND deleted_at IS NULL ORDER BY id FOR SHARE",
        )
        .bind(ws)
        .bind(&groups)
        .fetch_all(&mut *tx)
        .await?;
    }
    sqlx::query("DELETE FROM alert_rule_escalations WHERE rule_id = $1")
        .bind(rule)
        .execute(&mut *tx)
        .await?;
    for (level, (i, step)) in (1_i16..).zip(steps.iter().enumerate()) {
        let (notify, sql) = match step.notify {
            EscalationTarget::User => (
                "user",
                "SELECT EXISTS (SELECT 1 FROM workspace_members WHERE workspace_id = $1
                     AND user_id::text = $2 AND status = 'active' AND deleted_at IS NULL)",
            ),
            EscalationTarget::Role => (
                "role",
                "SELECT EXISTS (SELECT 1 FROM roles WHERE workspace_id = $1
                     AND template_key = $2 AND deleted_at IS NULL)",
            ),
            EscalationTarget::Group => (
                "group",
                // The lock above holds the row already.
                "SELECT true FROM notification_shifts WHERE workspace_id = $1
                     AND id::text = $2 AND deleted_at IS NULL FOR SHARE",
            ),
        };
        // Ids are stored in the canonical form, which the worker compares.
        let target = Uuid::parse_str(&step.target_id)
            .map_or_else(|_| step.target_id.clone(), |id| id.to_string());
        let known: Option<bool> = sqlx::query_scalar(sql)
            .bind(ws)
            .bind(&target)
            .fetch_optional(&mut *tx)
            .await?;
        if known != Some(true) {
            let field = format!("/escalation/{i}/target_id");
            return Err(issue(&field, "reference_not_found"));
        }
        let channel = match step.channel {
            EscalationChannel::Push => "push",
            EscalationChannel::Email => "email",
        };
        sqlx::query(
            "INSERT INTO alert_rule_escalations
                 (workspace_id, rule_id, level, after_minutes, notify, target_id, channel,
                  created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        )
        .bind(ws)
        .bind(rule)
        .bind(level)
        .bind(step.after_minutes)
        .bind(notify)
        .bind(&target)
        .bind(channel)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await?;
    }
    Ok(())
}

async fn read_rule(tx: &mut PgConnection, id: Uuid) -> ApiResult<AlertRule> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {RULE_COLUMNS} FROM alert_rules WHERE id = $1"
    ));
    Ok(sqlx::query_as(sql).bind(id).fetch_one(tx).await?)
}

fn check_priority(p: i16) -> ApiResult<()> {
    if (1..=3).contains(&p) {
        Ok(())
    } else {
        Err(issue("/priority", "out_of_range"))
    }
}

fn check_condition(v: &Value) -> ApiResult<()> {
    Condition::parse(v)
        .map(|_| ())
        .map_err(|pointer| issue(pointer, "invalid_value"))
}

/// The alert rules of the workspace.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/alert-rules",
    tag = "notifications",
    operation_id = "alertrule_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "The rules", body = Vec<AlertRule>,
        example = json!([rule_example()])))
)]
pub async fn alertrule_list(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Json<Vec<AlertRule>>> {
    ctx.require(READ_PERMISSION)?;
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {RULE_COLUMNS} FROM alert_rules WHERE deleted_at IS NULL ORDER BY id"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    Ok(Json(sqlx::query_as(sql).fetch_all(&mut *tx).await?))
}

/// Creates an alert rule. An escalation chain also requires `workspace.manage` and Business mode.
/// The worker sends each step `after_minutes` after the alert, until a notification of the alert
/// is approved, ignored or closed.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/alert-rules",
    tag = "notifications",
    operation_id = "alertrule_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewAlertRule,
    responses((status = 201, description = "The rule", body = AlertRule, example = json!(rule_example())))
)]
pub async fn alertrule_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(new): ApiJson<NewAlertRule>,
) -> ApiResult<Response> {
    ctx.require(RULE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_escalation_fields(&ctx, new.escalation.as_deref())?;
    if !(1..=200).contains(&new.name.chars().count()) {
        return Err(issue("/name", "length_out_of_range"));
    }
    check_condition(&new.condition)?;
    let priority = new.priority.unwrap_or(2);
    check_priority(priority)?;
    if new.scope_kind.is_some() != new.scope_id.is_some()
        || new
            .scope_kind
            .as_deref()
            .is_some_and(|k| !["batch", "device"].contains(&k))
    {
        return Err(issue("/scope_kind", "invalid_value"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO alert_rules (id, workspace_id, name, condition, priority, scope_kind,
             scope_id, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)",
    )
    .bind(id)
    .bind(ws)
    .bind(&new.name)
    .bind(&new.condition)
    .bind(priority)
    .bind(&new.scope_kind)
    .bind(new.scope_id)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
        if crate::library::sqlstate(&e).as_deref() == Some("23503") {
            issue("/scope_id", "not_found")
        } else {
            e.into()
        }
    })?;
    if let Some(steps) = &new.escalation {
        store_escalation(&mut tx, &ctx, ws, id, steps).await?;
    }
    let rule = read_rule(&mut tx, id).await?;
    tx.commit().await?;
    let location = format!("/v1/workspaces/{ws}/alert-rules/{}", rule.id);
    Ok(crate::library::created_response(
        &location,
        rule.version,
        &rule,
    ))
}

/// Changes an alert rule. An escalation chain also requires `workspace.manage`; a chain with
/// steps also requires Business mode. `If-Match` is optional; a stale version gives `412` with the
/// current rule.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/alert-rules/{id}",
    tag = "notifications",
    operation_id = "alertrule_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Rule"),
        ("If-Match" = Option<String>, Header, description = "Version `ETag` of the rule")
    ),
    request_body = AlertRulePatch,
    responses((status = 200, description = "The rule", body = AlertRule, example = json!(rule_example())))
)]
pub async fn alertrule_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(patch): ApiJson<AlertRulePatch>,
) -> ApiResult<Json<AlertRule>> {
    ctx.require(RULE_PERMISSION)?;
    check_escalation_fields(&ctx, patch.escalation.as_deref())?;
    if let Some(name) = &patch.name
        && !(1..=200).contains(&name.chars().count())
    {
        return Err(issue("/name", "length_out_of_range"));
    }
    if let Some(c) = &patch.condition {
        check_condition(c)?;
    }
    if let Some(p) = patch.priority {
        check_priority(p)?;
    }
    if patch.muted_until.is_some_and(|t| t <= Utc::now()) {
        return Err(issue("/muted_until", "must_be_in_the_future"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    // The lock comes first, so the version that the next read sees stays until the commit.
    sqlx::query("SELECT 1 FROM alert_rules WHERE id = $1 AND deleted_at IS NULL FOR UPDATE")
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    let before = read_rule(&mut tx, id).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    sqlx::query(
        "UPDATE alert_rules SET name = COALESCE($2, name), condition = COALESCE($3, condition),
             priority = COALESCE($4, priority), enabled = COALESCE($5, enabled),
             muted_until = COALESCE($6, muted_until), updated_by = $7
         WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(id)
    .bind(&patch.name)
    .bind(&patch.condition)
    .bind(patch.priority)
    .bind(patch.enabled)
    .bind(patch.muted_until)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?;
    if let Some(steps) = &patch.escalation {
        store_escalation(&mut tx, &ctx, ws, id, steps).await?;
    }
    let rule = read_rule(&mut tx, id).await?;
    tx.commit().await?;
    Ok(Json(rule))
}

/// Deletes an alert rule.
#[utoipa::path(
    delete,
    path = "/v1/workspaces/{workspace_id}/alert-rules/{id}",
    tag = "notifications",
    operation_id = "alertrule_delete",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Rule")
    ),
    responses((status = 204, description = "Deleted"))
)]
pub async fn alertrule_delete(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    ctx.require(RULE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let n = sqlx::query(
        "UPDATE alert_rules SET deleted_at = now(), updated_by = $2
         WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(id)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if n == 0 {
        return Err(not_found());
    }
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

// --- on-call shifts ----------------------------------------------------------------------

/// Most shift windows of a workspace.
const MAX_SHIFTS: usize = 20;
/// Most members on call in one shift window.
const MAX_SHIFT_MEMBERS: usize = 50;

/// The stored shifts with their active members only: a member who left or is disabled is not
/// on call, and `notificationshift_put` rejects such a member, so a GET-then-PUT round trip
/// works.
const SHIFT_SELECT: &str = "SELECT s.id, s.name, s.days, to_char(s.start_time, 'HH24:MI') AS start,
        to_char(s.end_time, 'HH24:MI') AS \"end\", s.timezone,
        COALESCE(array_agg(m.member_id ORDER BY m.member_id)
                 FILTER (WHERE m.member_id IS NOT NULL), '{}') AS member_ids
     FROM notification_shifts s
     LEFT JOIN (notification_shift_members m
                JOIN workspace_members wm ON wm.id = m.member_id AND wm.status = 'active'
                                         AND wm.deleted_at IS NULL)
            ON m.shift_id = s.id
     WHERE s.deleted_at IS NULL
     GROUP BY s.id ORDER BY s.id";

async fn read_shifts(tx: &mut PgConnection) -> ApiResult<Vec<NotificationShift>> {
    Ok(sqlx::query_as(SHIFT_SELECT).fetch_all(tx).await?)
}

/// Version of the shift list of the workspace (the `ETag`); 0 before the first write.
async fn shift_list_version(tx: &mut PgConnection) -> ApiResult<i64> {
    let v: Option<i64> = sqlx::query_scalar("SELECT version FROM notification_shift_schedules")
        .fetch_optional(tx)
        .await?;
    Ok(v.unwrap_or(0))
}

/// The on-call shift windows of the workspace, oldest first.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/notification-shifts",
    tag = "notifications",
    operation_id = "notificationshift_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "The shifts. The `ETag` is the version of the whole \
        list: send it in `If-Match` of `notificationshift_put`", body = Vec<NotificationShift>,
        example = json!([shift_example()])))
)]
pub async fn notificationshift_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    headers: HeaderMap,
) -> ApiResult<Response> {
    workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let version = shift_list_version(&mut tx).await?;
    let shifts = read_shifts(&mut tx).await?;
    Ok(conditional_get(&headers, version, &shifts))
}

/// Checks the fields of each shift that need no database.
fn check_shift_fields(shifts: &[NotificationShiftInput]) -> ApiResult<()> {
    if shifts.len() > MAX_SHIFTS {
        return Err(issue("/shifts", "too_many_items"));
    }
    let mut ids = std::collections::HashSet::new();
    for (i, s) in shifts.iter().enumerate() {
        let at = |field: &str| format!("/shifts/{i}/{field}");
        if let Some(id) = s.id
            && !ids.insert(id)
        {
            return Err(issue(&at("id"), "duplicate"));
        }
        if !(1..=100).contains(&s.name.trim().chars().count()) {
            return Err(issue(&at("name"), "length_out_of_range"));
        }
        if s.days.is_empty() {
            return Err(issue(&at("days"), "required"));
        }
        let mut days = std::collections::HashSet::new();
        for (j, d) in s.days.iter().enumerate() {
            if !(0..=6).contains(d) {
                return Err(issue(&format!("/shifts/{i}/days/{j}"), "out_of_range"));
            }
            if !days.insert(*d) {
                return Err(issue(&format!("/shifts/{i}/days/{j}"), "duplicate"));
            }
        }
        let start = parse_time(&at("start"), &s.start)?;
        let end = parse_time(&at("end"), &s.end)?;
        if start == end {
            return Err(issue(&at("end"), "invalid_value"));
        }
        if s.member_ids.is_empty() {
            return Err(issue(&at("member_ids"), "required"));
        }
        if s.member_ids.len() > MAX_SHIFT_MEMBERS {
            return Err(issue(&at("member_ids"), "too_many_items"));
        }
        let mut members = std::collections::HashSet::new();
        for (j, m) in s.member_ids.iter().enumerate() {
            if !members.insert(*m) {
                return Err(issue(&format!("/shifts/{i}/member_ids/{j}"), "duplicate"));
            }
        }
    }
    Ok(())
}

/// Checks the time zones, the stored shift ids and the members of each shift.
async fn check_shift_references(
    tx: &mut PgConnection,
    shifts: &[NotificationShiftInput],
) -> ApiResult<()> {
    for (i, s) in shifts.iter().enumerate() {
        let known: bool =
            sqlx::query_scalar("SELECT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = $1)")
                .bind(&s.timezone)
                .fetch_one(&mut *tx)
                .await?;
        if !known {
            return Err(issue(&format!("/shifts/{i}/timezone"), "invalid_value"));
        }
        if let Some(id) = s.id {
            let stored: bool = sqlx::query_scalar(
                "SELECT EXISTS (SELECT 1 FROM notification_shifts
                                WHERE id = $1 AND deleted_at IS NULL)",
            )
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
            if !stored {
                return Err(issue(&format!("/shifts/{i}/id"), "reference_not_found"));
            }
        }
        // RLS limits the members to the workspace of the request.
        let missing: Option<i32> = sqlx::query_scalar(
            "SELECT ord::int - 1 FROM unnest($1::uuid[]) WITH ORDINALITY AS t(member_id, ord)
             WHERE NOT EXISTS (SELECT 1 FROM workspace_members wm WHERE wm.id = t.member_id
                               AND wm.status = 'active' AND wm.deleted_at IS NULL)
             ORDER BY ord LIMIT 1",
        )
        .bind(&s.member_ids)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some(j) = missing {
            return Err(issue(
                &format!("/shifts/{i}/member_ids/{j}"),
                "reference_not_found",
            ));
        }
    }
    Ok(())
}

/// Refuses the removal of a shift that an escalation step of a rule names: `409` with one
/// `shift_in_use` issue (`params.shift_id`, `params.rule_name`) for each such shift.
async fn refuse_used_shifts(tx: &mut PgConnection, removed: &[Uuid]) -> ApiResult<()> {
    let targets: Vec<String> = removed.iter().map(Uuid::to_string).collect();
    let used: Vec<(String, String)> = sqlx::query_as(
        "SELECT DISTINCT ON (e.target_id) e.target_id, r.name FROM alert_rule_escalations e
         JOIN alert_rules r ON r.workspace_id = e.workspace_id AND r.id = e.rule_id
              AND r.deleted_at IS NULL
         WHERE e.notify = 'group' AND e.target_id = ANY ($1)
         ORDER BY e.target_id, r.name",
    )
    .bind(&targets)
    .fetch_all(tx)
    .await?;
    if used.is_empty() {
        return Ok(());
    }
    let issues = used
        .into_iter()
        .map(|(shift_id, rule_name)| {
            crate::error::FieldIssue::new("/shifts", "shift_in_use")
                .with_params(json!({"shift_id": shift_id, "rule_name": rule_name}))
        })
        .collect();
    Err(ApiError::new(ErrorCode::Conflict).with_errors(issues))
}

/// Replaces the full list of on-call shift windows. A stored shift that is not in the list is
/// deleted; a shift that an escalation step of a rule names cannot be deleted (`409`). Business
/// mode only. `If-Match` must hold the list version of `notificationshift_list`
/// (`428` without it, `412` with the current list when another write came first).
#[utoipa::path(
    put,
    path = "/v1/workspaces/{workspace_id}/notification-shifts",
    tag = "notifications",
    operation_id = "notificationshift_put",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)"),
        ("If-Match" = String, Header, description = "Version `ETag` of the shift list")
    ),
    request_body = NotificationShiftsBody,
    responses((status = 200, description = "The shifts after the change",
        body = Vec<NotificationShift>, example = json!([shift_example()])))
)]
pub async fn notificationshift_put(
    State(state): State<AppState>,
    ctx: RequestContext,
    headers: HeaderMap,
    ApiJson(body): ApiJson<NotificationShiftsBody>,
) -> ApiResult<Response> {
    ctx.require(SHIFT_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_shift_fields(&body.shifts)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    require_business(&mut tx, ws).await?;
    // The list row serializes the writers of one workspace: a second PUT waits here and then
    // reads the new version (412), so two writers never insert the same member rows.
    sqlx::query(
        "INSERT INTO notification_shift_schedules (workspace_id, version, created_by, updated_by)
         VALUES ($1, 0, $2, $2) ON CONFLICT (workspace_id) DO NOTHING",
    )
    .bind(ws)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    let version: i64 = sqlx::query_scalar(
        "SELECT version FROM notification_shift_schedules WHERE workspace_id = $1 FOR UPDATE",
    )
    .bind(ws)
    .fetch_one(&mut *tx)
    .await?;
    if let Err(e) = check_if_match(Concurrency::Optimistic, &headers, version, || Value::Null) {
        if e.code() != ErrorCode::VersionMismatch {
            return Err(e);
        }
        let current = read_shifts(&mut tx).await?;
        return Err(ApiError::version_mismatch(json!(current)));
    }
    check_shift_references(&mut tx, &body.shifts).await?;
    let ids: Vec<Uuid> = body
        .shifts
        .iter()
        .map(|s| s.id.unwrap_or_else(Uuid::now_v7))
        .collect();
    // Lock order (#1977): every live shift in id order, as `store_escalation` does. A rule save
    // that holds one of them ends first, so its chain is visible below.
    sqlx::query(
        "SELECT id FROM notification_shifts WHERE workspace_id = $1 AND deleted_at IS NULL
         ORDER BY id FOR NO KEY UPDATE",
    )
    .bind(ws)
    .fetch_all(&mut *tx)
    .await?;
    let removed: Vec<Uuid> = sqlx::query_scalar(
        "UPDATE notification_shifts SET deleted_at = now(), updated_by = $2
         WHERE deleted_at IS NULL AND id <> ALL ($1) RETURNING id",
    )
    .bind(&ids)
    .bind(user)
    .fetch_all(&mut *tx)
    .await?;
    refuse_used_shifts(&mut tx, &removed).await?;
    sqlx::query("DELETE FROM notification_shift_members WHERE workspace_id = $1")
        .bind(ws)
        .execute(&mut *tx)
        .await?;
    for (s, id) in body.shifts.iter().zip(&ids) {
        sqlx::query(
            "INSERT INTO notification_shifts
                 (id, workspace_id, name, days, start_time, end_time, timezone, created_by,
                  updated_by)
             VALUES ($1, $2, $3, $4, $5::time, $6::time, $7, $8, $8)
             ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, days = EXCLUDED.days,
                 start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time,
                 timezone = EXCLUDED.timezone, updated_by = EXCLUDED.updated_by",
        )
        .bind(id)
        .bind(ws)
        .bind(s.name.trim())
        .bind(&s.days)
        .bind(&s.start)
        .bind(&s.end)
        .bind(&s.timezone)
        .bind(user)
        .execute(&mut *tx)
        .await?;
        sqlx::query(
            "INSERT INTO notification_shift_members (workspace_id, shift_id, member_id, created_by)
             SELECT $1, $2, member_id, $4 FROM unnest($3::uuid[]) AS t(member_id)",
        )
        .bind(ws)
        .bind(id)
        .bind(&s.member_ids)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(unique_conflict)?;
    }
    let version: i64 = sqlx::query_scalar(
        "UPDATE notification_shift_schedules SET updated_by = $2 WHERE workspace_id = $1
         RETURNING version",
    )
    .bind(ws)
    .bind(user)
    .fetch_one(&mut *tx)
    .await?;
    let saved = read_shifts(&mut tx).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, version, &saved))
}

/// A unique violation (`23505`) of a concurrent write is a `409 conflict`, not a `500`.
fn unique_conflict(e: sqlx::Error) -> ApiError {
    if crate::library::sqlstate(&e).as_deref() == Some("23505") {
        ApiError::new(ErrorCode::Conflict)
    } else {
        e.into()
    }
}

fn shift_example() -> Value {
    json!({"id": "0192f1c07a3b7000800000000000000c", "name": "Weekday morning",
        "days": [1, 2, 3, 4, 5], "start": "06:00", "end": "14:00",
        "timezone": "America/New_York", "member_ids": ["0192f1c07a3b7000800000000000000d"]})
}

/// Routes of this module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/alert-rules"), post(alertrule_create))
            .route(
                &format!("{WS}/notification-shifts"),
                put(notificationshift_put),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/notifications"), get(notification_list))
        .route(
            &format!("{WS}/notifications/{{id}}/actions"),
            post(notification_action),
        )
        .route(
            &format!("{WS}/me/notification-preferences"),
            get(notificationpreference_get).put(notificationpreference_put),
        )
        .route(
            &format!("{WS}/notification-shifts"),
            get(notificationshift_list),
        )
        .route(&format!("{WS}/alert-rules"), get(alertrule_list))
        .route(
            &format!("{WS}/alert-rules/{{id}}"),
            patch(alertrule_update).delete(alertrule_delete),
        );
    crate::authenticated(state, creates.merge(others))
}

// --- registry entry ----------------------------------------------------------------------

mod spec {
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch, Internal,
        MalformedRequest, NotFound, PayloadTooLarge, PreconditionRequired, RateLimited,
        Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
        VersionMismatch,
    };
    use crate::openapi::{OperationSpec, file_op};

    const READ: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        ValidationFailed,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    const WRITE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    const CREATE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        IdempotencyInProgress,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        IdempotencyMismatch,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    const RULE_UPDATE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        VersionMismatch,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    const SHIFT_PUT: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        VersionMismatch,
        IdempotencyInProgress,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        PreconditionRequired,
        IdempotencyMismatch,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("notification_list", None, None, READ),
        file_op(
            "notification_action",
            None,
            Some(Concurrency::FieldLww),
            WRITE,
        ),
        file_op("notificationpreference_get", None, None, READ),
        file_op(
            "notificationpreference_put",
            None,
            Some(Concurrency::FieldLww),
            WRITE,
        ),
        file_op("notificationshift_list", None, None, READ),
        file_op(
            "notificationshift_put",
            Some("workspace.manage"),
            Some(Concurrency::Optimistic),
            SHIFT_PUT,
        ),
        file_op("alertrule_list", Some("recipe.view"), None, READ),
        file_op(
            "alertrule_create",
            Some("batch.record"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op(
            "alertrule_update",
            Some("batch.record"),
            Some(Concurrency::FieldLww),
            RULE_UPDATE,
        ),
        file_op(
            "alertrule_delete",
            Some("batch.record"),
            Some(Concurrency::FieldLww),
            WRITE,
        ),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        notification_list,
        notification_action,
        notificationpreference_get,
        notificationpreference_put,
        notificationshift_list,
        notificationshift_put,
        alertrule_list,
        alertrule_create,
        alertrule_update,
        alertrule_delete
    ),
    components(schemas(
        Notification,
        ActionBody,
        Preferences,
        PreferencesBody,
        AlertRule,
        NewAlertRule,
        AlertRulePatch,
        EscalationStep,
        EscalationTarget,
        EscalationChannel,
        NotificationShift,
        NotificationShiftInput,
        NotificationShiftsBody
    )),
    tags((name = "notifications", description = "Notification inbox, preferences and alert rules"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "notifications",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
