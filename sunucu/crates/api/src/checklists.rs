//! Work instructions and checklists (PS15, #2279; migration 0309): versioned instructions
//! (draft > approved > archived), checklist templates, triggers (time or event), the tasks of the
//! Today list and the filled checklists. A finished checklist keeps the instruction version that
//! it used and never changes. A number outside its limits only suggests a deviation record.
//!
//! No job makes the tasks: a schedule trigger has one open task, and the next one opens when that
//! one is finished or skipped. A daily list that nobody fills stays one late task.
//!
//! Who does what: `checklists.manage` manages everything. A role with `checklists.view` and a
//! right to do some work fills lists and sees its own ones. A role that only reads sees all lists
//! and fills none (scope document, section 7).

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
};
use chrono::{DateTime, Days, SecondsFormat, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection, types::Json as Jsonb};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue, MergePatch},
    library::{created_response, id_cursor, issue, name_cursor, not_found, paging, workspace},
    pagination::{Cursor, ListParams, Page},
    recipe_org::conflict,
    trade_master::{CardFilter, audit, constraint_error, done, optional, patched, text},
};

const READ_PERMISSION: &str = "checklists.view";
const MANAGE_PERMISSION: &str = "checklists.manage";
const MAX_BODY: usize = 20_000;
const MAX_STEPS: usize = 200;
const MAX_OPTIONS: usize = 50;
const SHORT_TEXT: usize = 200;

/// Attachment record kind of the photos of an instruction version.
pub(crate) const VERSION_FILES: &str = "work_instruction_version";
/// Attachment record kind of the photos of a filled checklist.
pub(crate) const RUN_FILES: &str = "checklist_run";
/// Event of a CIP run on containers.
pub(crate) const KEG_WASH: &str = "keg_wash";

/// What the caller may do with tasks and filled checklists.
#[derive(Debug, Clone, Copy)]
struct Access {
    /// Sees the records of everybody.
    all: bool,
    /// Fills checklists.
    fill: bool,
    /// Manages the records of everybody.
    manage: bool,
}

fn access(ctx: &RequestContext) -> ApiResult<Access> {
    ctx.require(READ_PERMISSION)?;
    let manage = ctx.has_permission(MANAGE_PERMISSION);
    // The viewer role holds only `*.view` and the export right.
    let works = ctx
        .permissions
        .iter()
        .any(|p| p != "reports.export" && p.rsplit('.').next() != Some("view"));
    Ok(Access {
        all: manage || !works,
        fill: manage || works,
        manage,
    })
}

/// One writer of tasks at a time in a workspace. Take it before any row lock: the writes lock
/// templates, triggers, tasks and checklists in different orders.
pub(crate) async fn lock_checklists(tx: &mut PgConnection, ws: Uuid) -> ApiResult<()> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1::text || ':checklists', 0))")
        .bind(ws)
        .execute(tx)
        .await?;
    Ok(())
}

/// Which checklist files the caller reads: any at all, and those of everybody's checklists.
pub(crate) fn file_access(ctx: &RequestContext) -> (bool, bool, bool) {
    access(ctx).map_or((false, false, false), |a| (true, a.all, a.manage))
}

fn fill_access(ctx: &RequestContext) -> ApiResult<Access> {
    let a = access(ctx)?;
    if a.fill {
        Ok(a)
    } else {
        Err(ApiError::new(ErrorCode::Forbidden))
    }
}

/// An instruction.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct WorkInstruction {
    /// Identifier.
    pub id: Uuid,
    /// Code, unique in the workspace.
    pub code: String,
    /// Title.
    pub title: String,
    /// Description.
    pub description: Option<String>,
    /// Whether it is in use.
    pub active: bool,
    /// The approved version.
    pub approved_version_id: Option<Uuid>,
    /// Number of the approved version.
    pub approved_version_no: Option<i32>,
    /// Version of this record (`ETag`).
    pub version: i64,
}

/// Body of a new instruction. It starts with version 1 as a draft.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewWorkInstruction {
    /// Up to 100 characters.
    pub code: String,
    /// Up to 200 characters.
    pub title: String,
    /// Up to 2000 characters.
    pub description: Option<String>,
    /// Text of version 1, up to 20000 characters.
    pub body: String,
}

/// The fields of an instruction that a change may set.
#[derive(Debug, Deserialize, Serialize)]
struct InstructionFields {
    code: String,
    title: String,
    description: Option<String>,
    active: bool,
}

/// A version of an instruction. Its photos are attachments with `record_kind`
/// `work_instruction_version`.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct InstructionVersion {
    /// Identifier.
    pub id: Uuid,
    /// The instruction.
    pub instruction_id: Uuid,
    /// Number, from 1.
    pub version_no: i32,
    /// `draft`, `approved` or `archived`.
    pub status: String,
    /// Text.
    pub body: String,
    /// When it was approved.
    pub approved_at: Option<DateTime<Utc>>,
    /// Who approved it.
    pub approved_by: Option<Uuid>,
    /// When it was written.
    pub created_at: DateTime<Utc>,
    /// Version of this record (`ETag`).
    pub version: i64,
}

/// Text of an instruction version.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct InstructionText {
    /// Up to 20000 characters.
    pub body: String,
}

/// The versions of an instruction, newest first.
#[derive(Debug, Serialize, ToSchema)]
pub struct InstructionVersionList {
    /// The versions.
    pub items: Vec<InstructionVersion>,
}

/// A step of an instruction version.
#[derive(Debug, Deserialize, ToSchema)]
pub struct InstructionVersionAction {
    /// `approve` (a draft; the approved version goes to the archive) or `archive`.
    pub action: String,
}

/// A step of a checklist template.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct ChecklistStep {
    /// `checkbox`, `number`, `choice`, `photo` or `signature`.
    pub kind: String,
    /// Text of the step, up to 500 characters.
    pub prompt: String,
    /// Without an answer to this step the checklist cannot be completed.
    #[serde(default = "yes")]
    pub required: bool,
    /// Lower limit of a `number` step.
    #[serde(default)]
    pub min_value: Option<f64>,
    /// Upper limit of a `number` step.
    #[serde(default)]
    pub max_value: Option<f64>,
    /// Options of a `choice` step, 1 to 50.
    #[serde(default)]
    pub options: Vec<String>,
}

const fn yes() -> bool {
    true
}

/// A checklist template.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ChecklistTemplate {
    /// Identifier.
    pub id: Uuid,
    /// Code, unique in the workspace.
    pub code: String,
    /// Name.
    pub name: String,
    /// Description.
    pub description: Option<String>,
    /// Instruction; a checklist keeps the version that is approved when it starts.
    pub instruction_id: Option<Uuid>,
    /// Whether it is in use.
    pub active: bool,
    /// Version (`ETag`).
    pub version: i64,
    /// Steps in order.
    #[sqlx(skip)]
    pub steps: Vec<ChecklistStep>,
}

/// Body of a checklist template.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewChecklistTemplate {
    /// Up to 100 characters.
    pub code: String,
    /// Up to 200 characters.
    pub name: String,
    /// Up to 2000 characters.
    pub description: Option<String>,
    /// Instruction of the list.
    pub instruction_id: Option<Uuid>,
    /// Default: `true`.
    #[serde(default = "yes")]
    pub active: bool,
    /// 1 to 200 steps.
    pub steps: Vec<ChecklistStep>,
}

/// A rule that opens tasks for a template.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ChecklistTrigger {
    /// Identifier.
    pub id: Uuid,
    /// Template of the tasks.
    pub template_id: Uuid,
    /// Name.
    pub name: String,
    /// `schedule` or `event`.
    pub trigger_kind: String,
    /// `before_fill`, `vehicle_departure`, `keg_wash` or `service_visit`; only for `event`.
    pub event_type: Option<String>,
    /// First time; only for `schedule`.
    pub starts_at: Option<DateTime<Utc>>,
    /// `day`, `week` or `month`; `null`: one time.
    pub recurrence_unit: Option<String>,
    /// Every how many units.
    pub recurrence_interval: Option<i32>,
    /// Member who gets the tasks; `null`: anybody.
    pub assigned_to: Option<Uuid>,
    /// Whether it opens tasks.
    pub active: bool,
    /// Version (`ETag`).
    pub version: i64,
}

/// Body of a trigger. `template_id` and `trigger_kind` do not change later.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewChecklistTrigger {
    /// Template of the tasks.
    pub template_id: Uuid,
    /// Up to 200 characters.
    pub name: String,
    /// `schedule` or `event`.
    pub trigger_kind: String,
    /// Required for `event`: `before_fill`, `vehicle_departure`, `keg_wash` or `service_visit`.
    pub event_type: Option<String>,
    /// Required for `schedule`. A repeated task keeps this local time of the workspace; the first
    /// one is due at the first time of the series after now.
    pub starts_at: Option<DateTime<Utc>>,
    /// `day`, `week` or `month`.
    pub recurrence_unit: Option<String>,
    /// 1 to 365; required with `recurrence_unit`.
    pub recurrence_interval: Option<i32>,
    /// An active member.
    pub assigned_to: Option<Uuid>,
    /// Default: `true`.
    #[serde(default = "yes")]
    pub active: bool,
}

/// A checklist to fill.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct ChecklistTask {
    /// Identifier.
    pub id: Uuid,
    /// Template.
    pub template_id: Uuid,
    /// Name of the template.
    pub template_name: String,
    /// Trigger that opened it.
    pub trigger_id: Uuid,
    /// What it is about, such as a vehicle plate.
    pub subject: Option<String>,
    /// When it is due.
    pub due_at: DateTime<Utc>,
    /// `open`, `done` or `cancelled`.
    pub status: String,
    /// Whether it is open after its due time.
    pub overdue: bool,
    /// Member who does it; `null`: anybody.
    pub assigned_to: Option<Uuid>,
    /// The checklist, once somebody started it.
    pub run_id: Option<Uuid>,
    /// When it was done.
    pub completed_at: Option<DateTime<Utc>>,
    /// Who did it.
    pub completed_by: Option<Uuid>,
    /// Version (`ETag`).
    pub version: i64,
}

/// A step of a task.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ChecklistTaskAction {
    /// `cancel`: skips the task. A schedule opens its next one.
    pub action: String,
}

/// Something happened that may need a checklist.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ChecklistEvent {
    /// `before_fill`, `vehicle_departure`, `keg_wash` or `service_visit`.
    pub event_type: String,
    /// What it is about, such as a vehicle plate; up to 200 characters.
    pub subject: Option<String>,
}

/// The open tasks of an event.
#[derive(Debug, Serialize, ToSchema)]
pub struct ChecklistTaskList {
    /// The tasks.
    pub items: Vec<ChecklistTask>,
}

/// A step of a filled checklist: a copy of the template step and the answer.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ChecklistRunStep {
    /// Identifier.
    pub id: Uuid,
    /// Position, from 1.
    pub position: i32,
    /// `checkbox`, `number`, `choice`, `photo` or `signature`.
    pub kind: String,
    /// Text of the step.
    pub prompt: String,
    /// Whether an answer is required.
    pub required: bool,
    /// Lower limit.
    pub min_value: Option<f64>,
    /// Upper limit.
    pub max_value: Option<f64>,
    /// Options of a choice.
    #[schema(value_type = Vec<String>)]
    pub options: Jsonb<Vec<String>>,
    /// Answer of a `checkbox`.
    pub checked: Option<bool>,
    /// Answer of a `number`.
    pub number: Option<f64>,
    /// Chosen option, or the name of who signed.
    pub text: Option<String>,
    /// Photo.
    pub attachment_id: Option<Uuid>,
    /// When it was answered.
    pub answered_at: Option<DateTime<Utc>>,
    /// Who answered.
    pub answered_by: Option<Uuid>,
    /// The number is outside its limits: offer a deviation record.
    pub deviation_suggested: bool,
}

/// A filled checklist. Its photos are attachments with `record_kind` `checklist_run`.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ChecklistRun {
    /// Identifier.
    pub id: Uuid,
    /// Template.
    pub template_id: Uuid,
    /// Name of the template at the start.
    pub template_name: String,
    /// What it is about.
    pub subject: Option<String>,
    /// Instruction version that was approved at the start.
    pub instruction_version_id: Option<Uuid>,
    /// Its number.
    pub instruction_version_no: Option<i32>,
    /// Title of the instruction at the start.
    pub instruction_title: Option<String>,
    /// `in_progress`, `completed` or `abandoned`.
    pub status: String,
    /// At least one number is outside its limits.
    pub deviation_suggested: bool,
    /// Who started it.
    pub created_by: Option<Uuid>,
    /// When.
    pub created_at: DateTime<Utc>,
    /// Who completed it.
    pub completed_by: Option<Uuid>,
    /// When.
    pub completed_at: Option<DateTime<Utc>>,
    /// Version (`ETag`).
    pub version: i64,
    /// Steps in order.
    #[sqlx(skip)]
    pub steps: Vec<ChecklistRunStep>,
}

/// Starts a checklist from a task or, without a task, from a template.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewChecklistRun {
    /// Open task. Then `template_id` and `subject` come from it.
    pub task_id: Option<Uuid>,
    /// Template, without a task.
    pub template_id: Option<Uuid>,
    /// What it is about; up to 200 characters.
    pub subject: Option<String>,
}

/// The answer to one step. Without a value the answer is cleared.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ChecklistAnswer {
    /// Step of the checklist.
    pub step_id: Uuid,
    /// For `checkbox`.
    pub checked: Option<bool>,
    /// For `number`.
    pub number: Option<f64>,
    /// For `choice` (one of the options) and `signature` (the name of who signs).
    pub text: Option<String>,
    /// For `photo`: an uploaded photo of this checklist.
    pub attachment_id: Option<Uuid>,
}

/// Answers to save.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ChecklistAnswers {
    /// 1 to 200 answers.
    pub answers: Vec<ChecklistAnswer>,
}

/// A step of a filled checklist.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ChecklistRunAction {
    /// `complete` or `abandon`. An abandoned task is free again.
    pub action: String,
}

/// Filter of the trigger list.
#[derive(Debug, Default, Deserialize)]
pub struct TriggerFilter {
    /// Only this template.
    pub template_id: Option<Uuid>,
}

/// Filter of the task list.
#[derive(Debug, Default, Deserialize)]
pub struct TaskFilter {
    /// Only this status.
    pub status: Option<String>,
    /// Only open tasks that are due before the end of today.
    pub today: Option<bool>,
}

/// Filter of the filled checklists.
#[derive(Debug, Default, Deserialize)]
pub struct RunFilter {
    /// Only this status.
    pub status: Option<String>,
    /// Only this template.
    pub template_id: Option<Uuid>,
    /// Only checklists with (or without) a number outside its limits.
    pub deviation: Option<bool>,
}

const INSTRUCTION_SELECT: &str = "SELECT i.id, i.code, i.title, i.description, i.active, \
     v.id AS approved_version_id, v.version_no AS approved_version_no, i.version \
     FROM work_instructions i LEFT JOIN work_instruction_versions v \
         ON v.workspace_id = i.workspace_id AND v.instruction_id = i.id \
         AND v.status = 'approved' AND v.deleted_at IS NULL \
     WHERE i.deleted_at IS NULL";
const VERSION_COLUMNS: &str = "id, instruction_id, version_no, status, body, approved_at, \
     approved_by, created_at, version";
const TEMPLATE_COLUMNS: &str = "id, code, name, description, instruction_id, active, version";
const TRIGGER_COLUMNS: &str = "id, template_id, name, trigger_kind, event_type, starts_at, \
     recurrence_unit, recurrence_interval, assigned_to, active, version";
const TASK_SELECT: &str = "SELECT t.id, t.template_id, p.name AS template_name, t.trigger_id, \
     t.subject, t.due_at, t.status, (t.status = 'open' AND t.due_at < now()) AS overdue, \
     t.assigned_to, t.run_id, t.completed_at, t.completed_by, t.version \
     FROM checklist_tasks t JOIN checklist_templates p \
         ON p.workspace_id = t.workspace_id AND p.id = t.template_id \
     WHERE t.deleted_at IS NULL";
/// The tasks a caller without the manage right sees (`$1`: everybody's, `$2`: the caller).
const OWN_TASKS: &str = "($1 OR t.assigned_to = $2 OR t.completed_by = $2 \
     OR (t.assigned_to IS NULL AND t.status = 'open'))";
const DEVIATION: &str = "EXISTS (SELECT 1 FROM checklist_run_steps s \
     WHERE s.workspace_id = r.workspace_id AND s.run_id = r.id AND s.deviation_suggested)";
const RUN_COLUMNS: &str = "r.id, r.template_id, r.template_name, r.subject, \
     r.instruction_version_id, r.instruction_version_no, r.instruction_title, r.status, \
     r.created_by, r.created_at, r.completed_by, r.completed_at, r.version";

const fn lock_clause(lock: bool) -> &'static str {
    if lock { " FOR UPDATE" } else { "" }
}

// --- reads --------------------------------------------------------------------------------

async fn instruction(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<WorkInstruction> {
    let sql = sqlx::AssertSqlSafe(format!(
        "{INSTRUCTION_SELECT} AND i.id = $1{}",
        if lock { " FOR UPDATE OF i" } else { "" }
    ));
    sqlx::query_as(sql)
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

async fn version_of(
    tx: &mut PgConnection,
    instruction_id: Uuid,
    id: Uuid,
    lock: bool,
) -> ApiResult<InstructionVersion> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {VERSION_COLUMNS} FROM work_instruction_versions \
         WHERE instruction_id = $1 AND id = $2 AND deleted_at IS NULL{}",
        lock_clause(lock)
    ));
    sqlx::query_as(sql)
        .bind(instruction_id)
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

async fn steps_of(tx: &mut PgConnection, templates: &mut [ChecklistTemplate]) -> ApiResult<()> {
    #[derive(FromRow)]
    struct Row {
        template_id: Uuid,
        kind: String,
        prompt: String,
        required: bool,
        min_value: Option<f64>,
        max_value: Option<f64>,
        options: Jsonb<Vec<String>>,
    }
    let ids: Vec<Uuid> = templates.iter().map(|t| t.id).collect();
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT template_id, kind, prompt, required, min_value::float8 AS min_value, \
             max_value::float8 AS max_value, options \
         FROM checklist_template_steps WHERE template_id = ANY($1) AND deleted_at IS NULL \
         ORDER BY position",
    )
    .bind(&ids)
    .fetch_all(tx)
    .await?;
    for r in rows {
        if let Some(t) = templates.iter_mut().find(|t| t.id == r.template_id) {
            t.steps.push(ChecklistStep {
                kind: r.kind,
                prompt: r.prompt,
                required: r.required,
                min_value: r.min_value,
                max_value: r.max_value,
                options: r.options.0,
            });
        }
    }
    Ok(())
}

async fn template(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<ChecklistTemplate> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {TEMPLATE_COLUMNS} FROM checklist_templates \
         WHERE id = $1 AND deleted_at IS NULL{}",
        lock_clause(lock)
    ));
    let mut row: ChecklistTemplate = sqlx::query_as(sql)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    steps_of(tx, std::slice::from_mut(&mut row)).await?;
    Ok(row)
}

async fn trigger(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<ChecklistTrigger> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {TRIGGER_COLUMNS} FROM checklist_triggers \
         WHERE id = $1 AND deleted_at IS NULL{}",
        lock_clause(lock)
    ));
    sqlx::query_as(sql)
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

async fn task(
    tx: &mut PgConnection,
    id: Uuid,
    access: Access,
    user: Uuid,
    lock: bool,
) -> ApiResult<ChecklistTask> {
    let sql = sqlx::AssertSqlSafe(format!(
        "{TASK_SELECT} AND {OWN_TASKS} AND t.id = $3{}",
        if lock { " FOR UPDATE OF t" } else { "" }
    ));
    sqlx::query_as(sql)
        .bind(access.all)
        .bind(user)
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

/// The open tasks that are due before `end`, for the Today view.
pub(crate) async fn tasks_due_before(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    end: DateTime<Utc>,
    limit: i64,
) -> ApiResult<Vec<ChecklistTask>> {
    let sql = sqlx::AssertSqlSafe(format!(
        "{TASK_SELECT} AND {OWN_TASKS} AND t.status = 'open' AND t.due_at < $3 \
         ORDER BY t.due_at, t.id LIMIT $4"
    ));
    Ok(sqlx::query_as(sql)
        .bind(access(ctx)?.all)
        .bind(ctx.identity.user_id)
        .bind(end)
        .bind(limit)
        .fetch_all(tx)
        .await?)
}

async fn run_steps(tx: &mut PgConnection, run_id: Uuid) -> ApiResult<Vec<ChecklistRunStep>> {
    Ok(sqlx::query_as(
        "SELECT id, position, kind, prompt, required, min_value::float8 AS min_value, \
             max_value::float8 AS max_value, options, answer_boolean AS checked, \
             answer_number::float8 AS number, answer_text AS text, attachment_id, answered_at, \
             answered_by, deviation_suggested \
         FROM checklist_run_steps WHERE run_id = $1 AND deleted_at IS NULL ORDER BY position",
    )
    .bind(run_id)
    .fetch_all(tx)
    .await?)
}

async fn run(
    tx: &mut PgConnection,
    id: Uuid,
    access: Access,
    user: Uuid,
    lock: bool,
) -> ApiResult<ChecklistRun> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {RUN_COLUMNS}, {DEVIATION} AS deviation_suggested FROM checklist_runs r \
         WHERE r.id = $1 AND r.deleted_at IS NULL AND ($2 OR r.created_by = $3){}",
        lock_clause(lock)
    ));
    let mut row: ChecklistRun = sqlx::query_as(sql)
        .bind(id)
        .bind(access.all)
        .bind(user)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    row.steps = run_steps(tx, id).await?;
    Ok(row)
}

// --- rules --------------------------------------------------------------------------------

fn check_body(issues: &mut Vec<FieldIssue>, body: &str) {
    if body.trim().is_empty() || body.contains('\0') {
        issues.push(FieldIssue::new("/body", "invalid_value"));
    } else if body.chars().count() > MAX_BODY {
        issues.push(FieldIssue::new("/body", "too_long"));
    }
}

fn check_template(body: &NewChecklistTemplate) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/code", &body.code, 100);
    text(&mut issues, "/name", &body.name, SHORT_TEXT);
    optional(
        &mut issues,
        "/description",
        body.description.as_deref(),
        2000,
    );
    if body.steps.is_empty() || body.steps.len() > MAX_STEPS {
        issues.push(FieldIssue::new("/steps", "out_of_range"));
    }
    for (i, s) in body.steps.iter().take(MAX_STEPS).enumerate() {
        let at = |field: &str| format!("/steps/{i}/{field}");
        text(&mut issues, &at("prompt"), &s.prompt, 500);
        if !matches!(
            s.kind.as_str(),
            "checkbox" | "number" | "choice" | "photo" | "signature"
        ) {
            issues.push(FieldIssue::new(at("kind"), "invalid_value"));
        }
        for (field, value) in [("min_value", s.min_value), ("max_value", s.max_value)] {
            if value.is_some_and(|v| s.kind != "number" || !(-1e12..=1e12).contains(&v)) {
                issues.push(FieldIssue::new(at(field), "invalid_value"));
            }
        }
        if let (Some(lo), Some(hi)) = (s.min_value, s.max_value)
            && lo > hi
        {
            issues.push(FieldIssue::new(at("max_value"), "out_of_range"));
        }
        let choice = s.kind == "choice";
        if choice == s.options.is_empty() || s.options.len() > MAX_OPTIONS {
            issues.push(FieldIssue::new(at("options"), "invalid_value"));
        }
        for (n, option) in s.options.iter().take(MAX_OPTIONS).enumerate() {
            text(
                &mut issues,
                &format!("/steps/{i}/options/{n}"),
                option,
                SHORT_TEXT,
            );
            if s.options.iter().take(n).any(|o| o.trim() == option.trim()) {
                issues.push(FieldIssue::new(
                    format!("/steps/{i}/options/{n}"),
                    "duplicate",
                ));
            }
        }
    }
    done(issues)
}

fn known_event(event: &str) -> bool {
    matches!(
        event,
        "before_fill" | "vehicle_departure" | "keg_wash" | "service_visit"
    )
}

fn check_subject(subject: Option<&str>) -> ApiResult<()> {
    let mut issues = Vec::new();
    if let Some(s) = subject {
        text(&mut issues, "/subject", s, SHORT_TEXT);
    }
    done(issues)
}

fn check_trigger(body: &NewChecklistTrigger) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/name", &body.name, SHORT_TEXT);
    match body.trigger_kind.as_str() {
        "schedule" => {
            if body.event_type.is_some() {
                issues.push(FieldIssue::new("/event_type", "invalid_value"));
            }
            // Ten years around today: far dates are typing errors.
            let years = Days::new(3653);
            let now = Utc::now();
            match body.starts_at {
                None => issues.push(FieldIssue::new("/starts_at", "required")),
                Some(t) if t < now - years || t > now + years => {
                    issues.push(FieldIssue::new("/starts_at", "out_of_range"));
                }
                Some(_) => {}
            }
        }
        "event" => {
            if !body.event_type.as_deref().is_some_and(known_event) {
                issues.push(FieldIssue::new("/event_type", "invalid_value"));
            }
            if body.starts_at.is_some() {
                issues.push(FieldIssue::new("/starts_at", "invalid_value"));
            }
            if body.recurrence_unit.is_some() {
                issues.push(FieldIssue::new("/recurrence_unit", "invalid_value"));
            }
        }
        _ => issues.push(FieldIssue::new("/trigger_kind", "invalid_value")),
    }
    if body
        .recurrence_unit
        .as_deref()
        .is_some_and(|u| !matches!(u, "day" | "week" | "month"))
    {
        issues.push(FieldIssue::new("/recurrence_unit", "invalid_value"));
    }
    match body.recurrence_interval {
        Some(n) if body.recurrence_unit.is_none() || !(1..=365).contains(&n) => {
            issues.push(FieldIssue::new("/recurrence_interval", "out_of_range"));
        }
        None if body.recurrence_unit.is_some() => {
            issues.push(FieldIssue::new("/recurrence_interval", "required"));
        }
        _ => {}
    }
    done(issues)
}

async fn check_member(tx: &mut PgConnection, user: Option<Uuid>) -> ApiResult<()> {
    let Some(user) = user else { return Ok(()) };
    let known: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM workspace_members \
         WHERE user_id = $1 AND status = 'active' AND deleted_at IS NULL)",
    )
    .bind(user)
    .fetch_one(tx)
    .await?;
    if known {
        Ok(())
    } else {
        Err(issue("/assigned_to", "reference_not_found"))
    }
}

/// Who may add, confirm or delete a file of a checklist record, and until when: the photos of an
/// instruction change only in the draft, the photos of a checklist only while it is open.
pub(crate) async fn check_file_change(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    record_kind: &str,
    record_id: Uuid,
) -> ApiResult<()> {
    let status: Option<String> = if record_kind == VERSION_FILES {
        ctx.require(MANAGE_PERMISSION)?;
        sqlx::query_scalar(
            "SELECT status FROM work_instruction_versions \
             WHERE id = $1 AND deleted_at IS NULL FOR SHARE",
        )
        .bind(record_id)
        .fetch_optional(tx)
        .await?
    } else {
        let access = fill_access(ctx)?;
        sqlx::query_scalar(
            "SELECT status FROM checklist_runs \
             WHERE id = $1 AND deleted_at IS NULL AND ($2 OR created_by = $3) FOR SHARE",
        )
        .bind(record_id)
        .bind(access.manage)
        .bind(ctx.identity.user_id)
        .fetch_optional(tx)
        .await?
    };
    match status.as_deref() {
        None => Err(issue("/record_id", "not_found")),
        Some("draft" | "in_progress") => Ok(()),
        Some(_) => Err(conflict("/record_id", "record_closed")),
    }
}

/// Who may read a file of a checklist record: the photos of a filled checklist follow the rule of
/// the checklist, and the photos of a draft instruction need the manage right, as its text does.
pub(crate) async fn check_file_read(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    record_kind: &str,
    record_id: Uuid,
) -> ApiResult<()> {
    let access = access(ctx)?;
    if access.manage {
        return Ok(());
    }
    if record_kind == VERSION_FILES {
        let published: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM work_instruction_versions \
             WHERE id = $1 AND deleted_at IS NULL AND status <> 'draft')",
        )
        .bind(record_id)
        .fetch_one(tx)
        .await?;
        return if published { Ok(()) } else { Err(not_found()) };
    }
    if access.all {
        return Ok(());
    }
    let own: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM checklist_runs \
         WHERE id = $1 AND deleted_at IS NULL AND created_by = $2)",
    )
    .bind(record_id)
    .bind(ctx.identity.user_id)
    .fetch_one(tx)
    .await?;
    if own { Ok(()) } else { Err(not_found()) }
}

/// Whether a file is the answer to a checklist step. Clear the answer before you delete it.
pub(crate) async fn is_answer(tx: &mut PgConnection, attachment_id: Uuid) -> ApiResult<bool> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM checklist_run_steps WHERE attachment_id = $1)",
    )
    .bind(attachment_id)
    .fetch_one(tx)
    .await?)
}

// --- tasks -------------------------------------------------------------------------------

/// Opens the next task of a schedule. The caller holds the lock of the trigger. `after` is the
/// due time of the task that was finished or skipped. A task that is still open, started or not,
/// keeps the next one back. A single task comes back only when `starts_at` was moved meanwhile.
async fn open_next(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    trigger_id: Uuid,
    after: Option<DateTime<Utc>>,
) -> ApiResult<()> {
    // The series counts from `starts_at` in local time, so 08:00 stays 08:00 after a clock change
    // and the 31st comes back after February. `first` skips the past part of the series.
    sqlx::query(
        "WITH base AS ( \
             SELECT g.*, w.time_zone, \
                 greatest(now(), $4::timestamptz, \
                     (SELECT max(d.due_at) FROM checklist_tasks d \
                      WHERE d.workspace_id = g.workspace_id AND d.trigger_id = g.id \
                          AND d.status = 'done')) AS from_time, \
                 CASE g.recurrence_unit WHEN 'day' THEN interval '1 day' \
                     WHEN 'week' THEN interval '7 days' WHEN 'month' THEN interval '1 month' \
                 END * g.recurrence_interval AS step, \
                 CASE g.recurrence_unit WHEN 'day' THEN 86400 WHEN 'week' THEN 604800 \
                     ELSE 2678400 END * g.recurrence_interval::bigint AS step_seconds \
             FROM checklist_triggers g \
             JOIN checklist_templates p ON p.workspace_id = g.workspace_id \
                 AND p.id = g.template_id AND p.active AND p.deleted_at IS NULL \
             JOIN workspaces w ON w.id = g.workspace_id \
             WHERE g.id = $3 AND g.active AND g.deleted_at IS NULL \
                 AND g.trigger_kind = 'schedule' \
                 AND NOT EXISTS (SELECT 1 FROM checklist_tasks o \
                     WHERE o.workspace_id = g.workspace_id AND o.trigger_id = g.id \
                         AND o.status = 'open' AND o.deleted_at IS NULL) \
         ), due AS ( \
             SELECT b.*, CASE WHEN b.recurrence_unit IS NULL THEN \
                 CASE WHEN $4::timestamptz IS DISTINCT FROM b.starts_at AND NOT EXISTS ( \
                     SELECT 1 FROM checklist_tasks d WHERE d.workspace_id = b.workspace_id \
                         AND d.trigger_id = b.id AND d.status = 'done' \
                         AND d.due_at = b.starts_at) THEN b.starts_at END \
             ELSE (SELECT min(s.at) FROM ( \
                 SELECT ((b.starts_at AT TIME ZONE b.time_zone) + b.step * k) \
                            AT TIME ZONE b.time_zone AS at \
                 FROM generate_series( \
                     greatest(0, floor(extract(epoch FROM b.from_time - b.starts_at) \
                         / b.step_seconds)::int - 1), \
                     greatest(0, floor(extract(epoch FROM b.from_time - b.starts_at) \
                         / b.step_seconds)::int - 1) + 60) AS k) s \
                 WHERE s.at > b.from_time) \
             END AS due_at FROM base b \
         ) \
         INSERT INTO checklist_tasks (id, workspace_id, template_id, trigger_id, due_at, \
             assigned_to, created_by, updated_by) \
         SELECT $1, $2, template_id, id, due_at, assigned_to, $5, $5 FROM due \
         WHERE due_at IS NOT NULL \
         ON CONFLICT DO NOTHING",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(trigger_id)
    .bind(after)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

/// Cancels the open tasks of the triggers that nobody started.
async fn cancel_unstarted(tx: &mut PgConnection, user: Uuid, triggers: &[Uuid]) -> ApiResult<()> {
    sqlx::query(
        "UPDATE checklist_tasks SET status = 'cancelled', updated_by = $2 \
         WHERE trigger_id = ANY($1) AND status = 'open' AND run_id IS NULL \
             AND deleted_at IS NULL",
    )
    .bind(triggers)
    .bind(user)
    .execute(tx)
    .await?;
    Ok(())
}

/// Opens a task for each active trigger of an event. A trigger that still has an open task for
/// the same subject that nobody started gets no second one. The caller holds [`lock_checklists`].
pub(crate) async fn fire_event(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    event: &str,
    subject: Option<&str>,
) -> ApiResult<()> {
    sqlx::query(
        "INSERT INTO checklist_tasks (id, workspace_id, template_id, trigger_id, subject, due_at, \
             assigned_to, created_by, updated_by) \
         SELECT gen_random_uuid(), $1, g.template_id, g.id, $3, now(), g.assigned_to, $4, $4 \
         FROM checklist_triggers g JOIN checklist_templates p \
             ON p.workspace_id = g.workspace_id AND p.id = g.template_id \
         WHERE g.workspace_id = $1 AND g.trigger_kind = 'event' AND g.event_type = $2 \
             AND g.active AND g.deleted_at IS NULL AND p.active AND p.deleted_at IS NULL \
         ON CONFLICT DO NOTHING",
    )
    .bind(ws)
    .bind(event)
    .bind(subject)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

// --- examples ----------------------------------------------------------------------------

fn instruction_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000a", "code": "CLN-01", "title": "Keg washing",
        "description": null, "active": true,
        "approved_version_id": "0192f1c07a3b7000800000000000000b", "approved_version_no": 2,
        "version": 1
    })
}

fn version_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000b",
        "instruction_id": "0192f1c07a3b7000800000000000000a", "version_no": 2,
        "status": "approved", "body": "Rinse, wash with caustic, rinse again.",
        "approved_at": "2027-01-05T09:00:00Z",
        "approved_by": "0192f1c07a3b7000800000000000000c",
        "created_at": "2027-01-04T09:00:00Z", "version": 2
    })
}

fn template_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000d", "code": "KW", "name": "Keg washing check",
        "description": null, "instruction_id": "0192f1c07a3b7000800000000000000a",
        "active": true, "version": 1,
        "steps": [
            {"kind": "number", "prompt": "Caustic temperature", "required": true,
             "min_value": 70.0, "max_value": 85.0, "options": []},
            {"kind": "signature", "prompt": "Washed by", "required": true,
             "min_value": null, "max_value": null, "options": []}
        ]
    })
}

fn trigger_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000e",
        "template_id": "0192f1c07a3b7000800000000000000d", "name": "Every morning",
        "trigger_kind": "schedule", "event_type": null, "starts_at": "2027-01-05T08:00:00Z",
        "recurrence_unit": "day", "recurrence_interval": 1, "assigned_to": null,
        "active": true, "version": 1
    })
}

pub(crate) fn task_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000f",
        "template_id": "0192f1c07a3b7000800000000000000d",
        "template_name": "Keg washing check",
        "trigger_id": "0192f1c07a3b7000800000000000000e", "subject": null,
        "due_at": "2027-01-06T08:00:00Z", "status": "open", "overdue": false,
        "assigned_to": null, "run_id": null, "completed_at": null, "completed_by": null,
        "version": 1
    })
}

fn run_example() -> Value {
    json!({
        "id": "0192f1c07a3b70008000000000000010",
        "template_id": "0192f1c07a3b7000800000000000000d",
        "template_name": "Keg washing check", "subject": null,
        "instruction_version_id": "0192f1c07a3b7000800000000000000b",
        "instruction_version_no": 2, "instruction_title": "Keg washing",
        "status": "in_progress", "deviation_suggested": true,
        "created_by": "0192f1c07a3b7000800000000000000c",
        "created_at": "2027-01-06T08:05:00Z", "completed_by": null, "completed_at": null,
        "version": 2,
        "steps": [{"id": "0192f1c07a3b70008000000000000011", "position": 1, "kind": "number",
            "prompt": "Caustic temperature", "required": true, "min_value": 70.0,
            "max_value": 85.0, "options": [], "checked": null, "number": 65.0, "text": null,
            "attachment_id": null, "answered_at": "2027-01-06T08:06:00Z",
            "answered_by": "0192f1c07a3b7000800000000000000c", "deviation_suggested": true}]
    })
}

// --- instructions ------------------------------------------------------------------------
/// Lists the instructions.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/work-instructions",
    tag = "trade",
    operation_id = "workinstruction_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("q" = Option<String>, Query, description = "Text in the code or the name"),
        ("active" = Option<bool>, Query, description = "Only active or only inactive ones"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`title` (default) or `-title`")
    ),
    responses((status = 200, description = "A page of instructions", body = Page<WorkInstruction>,
        example = json!({"items": [instruction_example()], "next_cursor": null})))
)]
pub async fn workinstruction_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CardFilter>,
) -> ApiResult<Json<Page<WorkInstruction>>> {
    ctx.require(READ_PERMISSION)?;
    let paging = paging(&params, &["title"], "title")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{INSTRUCTION_SELECT} \
           AND ($1::text IS NULL OR strpos(lower(i.code || ' ' || i.title), lower($1)) > 0) \
           AND ($2::boolean IS NULL OR i.active = $2) \
           AND ($3::text IS NULL OR (i.title, i.id) {cmp} ($3, $4)) \
         ORDER BY i.title {dir}, i.id {dir} LIMIT $5"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<WorkInstruction> = sqlx::query_as(sql)
        .bind(filter.q.as_deref())
        .bind(filter.active)
        .bind(paging.key.as_deref())
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| name_cursor(&r.title, r.id),
    )))
}

/// Inserts a draft.
async fn insert_version(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    instruction_id: Uuid,
    body: &str,
) -> ApiResult<Uuid> {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO work_instruction_versions (id, workspace_id, instruction_id, version_no, \
             body, created_by, updated_by) \
         SELECT $1, $2, $3, coalesce(max(version_no), 0) + 1, $4, $5, $5 \
         FROM work_instruction_versions WHERE instruction_id = $3",
    )
    .bind(id)
    .bind(ws)
    .bind(instruction_id)
    .bind(body)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(id)
}

/// Creates an instruction and its first draft.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/work-instructions",
    tag = "trade",
    operation_id = "workinstruction_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewWorkInstruction,
    responses((status = 201, description = "The instruction with a draft version 1", body = WorkInstruction,
        example = json!(instruction_example())))
)]
pub async fn workinstruction_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewWorkInstruction>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut issues = Vec::new();
    text(&mut issues, "/code", &body.code, 100);
    text(&mut issues, "/title", &body.title, SHORT_TEXT);
    optional(
        &mut issues,
        "/description",
        body.description.as_deref(),
        2000,
    );
    check_body(&mut issues, &body.body);
    done(issues)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query(
        "INSERT INTO work_instructions (id, workspace_id, code, title, description, created_by, \
             updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.code.trim())
    .bind(body.title.trim())
    .bind(&body.description)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let version_id = insert_version(&mut tx, ws, user, id, &body.body).await?;
    let version = version_of(&mut tx, id, version_id, false).await?;
    let row = instruction(&mut tx, id, false).await?;
    audit(&mut tx, &ctx, ws, "work_instruction", id, None, &row).await?;
    audit(&mut tx, &ctx, ws, VERSION_FILES, version_id, None, &version).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/work-instructions/{id}"),
        row.version,
        &row,
    ))
}

/// Reads an instruction.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/work-instructions/{id}",
    tag = "trade",
    operation_id = "workinstruction_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "The instruction")
    ),
    responses(
        (status = 200, description = "The instruction", body = WorkInstruction,
        example = json!(instruction_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn workinstruction_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = instruction(&mut tx, id, false).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

/// Changes the code, the title, the description or `active`. The text changes in a version.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/work-instructions/{id}",
    tag = "trade",
    operation_id = "workinstruction_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Instruction")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The changed instruction", body = WorkInstruction,
        example = json!(instruction_example())))
)]
pub async fn workinstruction_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = instruction(&mut tx, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let body: InstructionFields =
        patched(&before, &["code", "title", "description", "active"], &patch)?;
    let mut issues = Vec::new();
    text(&mut issues, "/code", &body.code, 100);
    text(&mut issues, "/title", &body.title, SHORT_TEXT);
    optional(
        &mut issues,
        "/description",
        body.description.as_deref(),
        2000,
    );
    done(issues)?;
    sqlx::query(
        "UPDATE work_instructions SET code = $2, title = $3, description = $4, active = $5, \
             updated_by = $6 WHERE id = $1",
    )
    .bind(id)
    .bind(body.code.trim())
    .bind(body.title.trim())
    .bind(&body.description)
    .bind(body.active)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = instruction(&mut tx, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        "work_instruction",
        id,
        Some(&before),
        &row,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// Lists the versions of an instruction. Without the manage right the drafts are left out.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/work-instructions/{id}/versions",
    tag = "trade",
    operation_id = "workinstructionversion_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Instruction")
    ),
    responses((status = 200, description = "The versions, newest first", body = InstructionVersionList,
        example = json!({"items": [version_example()]})))
)]
pub async fn workinstructionversion_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<InstructionVersionList>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    instruction(&mut tx, id, false).await?;
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {VERSION_COLUMNS} FROM work_instruction_versions \
         WHERE instruction_id = $1 AND deleted_at IS NULL AND ($2 OR status <> 'draft') \
         ORDER BY version_no DESC"
    ));
    let items = sqlx::query_as(sql)
        .bind(id)
        .bind(ctx.has_permission(MANAGE_PERMISSION))
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(InstructionVersionList { items }))
}

/// Writes a new draft. An instruction has one draft at a time.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/work-instructions/{id}/versions",
    tag = "trade",
    operation_id = "workinstructionversion_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Instruction"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = InstructionText,
    responses((status = 201, description = "The draft", body = InstructionVersion,
        example = json!(version_example())))
)]
pub async fn workinstructionversion_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<InstructionText>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut issues = Vec::new();
    check_body(&mut issues, &body.body);
    done(issues)?;
    let mut tx = ctx.begin(&state.db).await?;
    instruction(&mut tx, id, true).await?;
    let drafted: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM work_instruction_versions \
         WHERE instruction_id = $1 AND status = 'draft' AND deleted_at IS NULL)",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    if drafted {
        return Err(conflict("/status", "draft_exists"));
    }
    let version_id = insert_version(&mut tx, ws, ctx.identity.user_id, id, &body.body).await?;
    let row = version_of(&mut tx, id, version_id, false).await?;
    audit(&mut tx, &ctx, ws, VERSION_FILES, version_id, None, &row).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/work-instructions/{id}/versions/{version_id}"),
        row.version,
        &row,
    ))
}

/// Reads a version, also the archived one that a finished checklist used.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/work-instructions/{id}/versions/{version_id}",
    tag = "trade",
    operation_id = "workinstructionversion_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Instruction"),
        ("version_id" = Uuid, Path, description = "Version of the instruction")
    ),
    responses(
        (status = 200, description = "The version", body = InstructionVersion,
        example = json!(version_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn workinstructionversion_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, version_id)): Path<(Uuid, Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = version_of(&mut tx, id, version_id, false).await?;
    if row.status == "draft" && !ctx.has_permission(MANAGE_PERMISSION) {
        return Err(not_found());
    }
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

/// Changes the text of a draft.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/work-instructions/{id}/versions/{version_id}",
    tag = "trade",
    operation_id = "workinstructionversion_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Instruction"),
        ("version_id" = Uuid, Path, description = "Version of the instruction")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The changed draft", body = InstructionVersion,
        example = json!(version_example())))
)]
pub async fn workinstructionversion_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, version_id)): Path<(Uuid, Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = version_of(&mut tx, id, version_id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    if before.status != "draft" {
        return Err(conflict("/status", "not_editable"));
    }
    let body: InstructionText = patched(&before, &["body"], &patch)?;
    let mut issues = Vec::new();
    check_body(&mut issues, &body.body);
    done(issues)?;
    sqlx::query("UPDATE work_instruction_versions SET body = $2, updated_by = $3 WHERE id = $1")
        .bind(version_id)
        .bind(&body.body)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    let row = version_of(&mut tx, id, version_id, false).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        VERSION_FILES,
        version_id,
        Some(&before),
        &row,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// Approves a draft or archives the approved version.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/work-instructions/{id}/versions/{version_id}/status",
    tag = "trade",
    operation_id = "workinstructionversion_status",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Instruction"),
        ("version_id" = Uuid, Path, description = "Version of the instruction")
    ),
    request_body = InstructionVersionAction,
    responses((status = 200, description = "The version after the step", body = InstructionVersion,
        example = json!(version_example())))
)]
pub async fn workinstructionversion_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, version_id)): Path<(Uuid, Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<InstructionVersionAction>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let (from, to) = match body.action.as_str() {
        "approve" => ("draft", "approved"),
        "archive" => ("approved", "archived"),
        _ => return Err(issue("/action", "invalid_value")),
    };
    let mut tx = ctx.begin(&state.db).await?;
    // One approval at a time.
    instruction(&mut tx, id, true).await?;
    let before = version_of(&mut tx, id, version_id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if before.status != from {
        return Err(conflict("/action", "not_allowed_in_status"));
    }
    if to == "approved" {
        let old: Option<Uuid> = sqlx::query_scalar(
            "SELECT id FROM work_instruction_versions \
             WHERE instruction_id = $1 AND status = 'approved' AND deleted_at IS NULL",
        )
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?;
        if let Some(old) = old {
            set_version_status(&mut tx, &ctx, ws, user, (id, old), "archived").await?;
        }
    }
    let row = set_version_status(&mut tx, &ctx, ws, user, (id, version_id), to).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

async fn set_version_status(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    user: Uuid,
    (instruction_id, id): (Uuid, Uuid),
    status: &str,
) -> ApiResult<InstructionVersion> {
    let before = version_of(tx, instruction_id, id, true).await?;
    // The guard of the table fills `approved_at` and `approved_by`.
    sqlx::query("UPDATE work_instruction_versions SET status = $2, updated_by = $3 WHERE id = $1")
        .bind(id)
        .bind(status)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    let row = version_of(tx, instruction_id, id, false).await?;
    audit(tx, ctx, ws, VERSION_FILES, id, Some(&before), &row).await?;
    Ok(row)
}

// --- templates ---------------------------------------------------------------------------

/// Lists the checklist templates.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-templates",
    tag = "trade",
    operation_id = "checklisttemplate_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("q" = Option<String>, Query, description = "Text in the code or the name"),
        ("active" = Option<bool>, Query, description = "Only active or only inactive ones"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`name` (default) or `-name`")
    ),
    responses((status = 200, description = "A page of templates", body = Page<ChecklistTemplate>,
        example = json!({"items": [template_example()], "next_cursor": null})))
)]
pub async fn checklisttemplate_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CardFilter>,
) -> ApiResult<Json<Page<ChecklistTemplate>>> {
    ctx.require(READ_PERMISSION)?;
    let paging = paging(&params, &["name"], "name")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {TEMPLATE_COLUMNS} FROM checklist_templates WHERE deleted_at IS NULL \
           AND ($1::text IS NULL OR strpos(lower(code || ' ' || name), lower($1)) > 0) \
           AND ($2::boolean IS NULL OR active = $2) \
           AND ($3::text IS NULL OR (name, id) {cmp} ($3, $4)) \
         ORDER BY name {dir}, id {dir} LIMIT $5"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<ChecklistTemplate> = sqlx::query_as(sql)
        .bind(filter.q.as_deref())
        .bind(filter.active)
        .bind(paging.key.as_deref())
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    steps_of(&mut tx, &mut rows).await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| name_cursor(&r.name, r.id),
    )))
}

/// Replaces the steps of a template. Started checklists keep their own copy.
async fn set_steps(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    template_id: Uuid,
    steps: &[ChecklistStep],
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE checklist_template_steps SET deleted_at = now(), updated_by = $2 \
         WHERE template_id = $1 AND deleted_at IS NULL",
    )
    .bind(template_id)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    for (i, s) in steps.iter().enumerate() {
        let options: Vec<&str> = s.options.iter().map(|o| o.trim()).collect();
        sqlx::query(
            "INSERT INTO checklist_template_steps (id, workspace_id, template_id, position, kind, \
                 prompt, required, min_value, max_value, options, created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8::float8, $9::float8, $10, $11, $11)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(template_id)
        .bind(i32::try_from(i + 1).unwrap_or(i32::MAX))
        .bind(&s.kind)
        .bind(s.prompt.trim())
        .bind(s.required)
        .bind(s.min_value)
        .bind(s.max_value)
        .bind(Jsonb(options))
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    Ok(())
}

/// Creates a checklist template.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-templates",
    tag = "trade",
    operation_id = "checklisttemplate_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewChecklistTemplate,
    responses((status = 201, description = "The template", body = ChecklistTemplate,
        example = json!(template_example())))
)]
pub async fn checklisttemplate_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewChecklistTemplate>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_template(&body)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query(
        "INSERT INTO checklist_templates (id, workspace_id, code, name, description, \
             instruction_id, active, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.code.trim())
    .bind(body.name.trim())
    .bind(&body.description)
    .bind(body.instruction_id)
    .bind(body.active)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    set_steps(&mut tx, ws, user, id, &body.steps).await?;
    let row = template(&mut tx, id, false).await?;
    audit(&mut tx, &ctx, ws, "checklist_template", id, None, &row).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/checklist-templates/{id}"),
        row.version,
        &row,
    ))
}

/// Reads a checklist template.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-templates/{id}",
    tag = "trade",
    operation_id = "checklisttemplate_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "The template")
    ),
    responses(
        (status = 200, description = "The template", body = ChecklistTemplate,
        example = json!(template_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn checklisttemplate_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = template(&mut tx, id, false).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

/// Changes a template. `steps` replaces all steps. An inactive template opens no tasks.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-templates/{id}",
    tag = "trade",
    operation_id = "checklisttemplate_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Template")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The changed template", body = ChecklistTemplate,
        example = json!(template_example())))
)]
pub async fn checklisttemplate_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    lock_checklists(&mut tx, ws).await?;
    let before = template(&mut tx, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let body: NewChecklistTemplate = patched(
        &before,
        &[
            "code",
            "name",
            "description",
            "instruction_id",
            "active",
            "steps",
        ],
        &patch,
    )?;
    check_template(&body)?;
    sqlx::query(
        "UPDATE checklist_templates SET code = $2, name = $3, description = $4, \
             instruction_id = $5, active = $6, updated_by = $7 WHERE id = $1",
    )
    .bind(id)
    .bind(body.code.trim())
    .bind(body.name.trim())
    .bind(&body.description)
    .bind(body.instruction_id)
    .bind(body.active)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    if patch.get("steps").is_some() {
        set_steps(&mut tx, ws, user, id, &body.steps).await?;
    }
    if body.active != before.active {
        let triggers: Vec<Uuid> = sqlx::query_scalar(
            "SELECT id FROM checklist_triggers WHERE template_id = $1 AND deleted_at IS NULL \
             ORDER BY id FOR UPDATE",
        )
        .bind(id)
        .fetch_all(&mut *tx)
        .await?;
        if body.active {
            for t in triggers {
                open_next(&mut tx, ws, user, t, None).await?;
            }
        } else {
            cancel_unstarted(&mut tx, user, &triggers).await?;
        }
    }
    let row = template(&mut tx, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        "checklist_template",
        id,
        Some(&before),
        &row,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

// --- triggers ----------------------------------------------------------------------------

/// Lists the triggers.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-triggers",
    tag = "trade",
    operation_id = "checklisttrigger_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("template_id" = Option<Uuid>, Query, description = "Only this template"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of triggers", body = Page<ChecklistTrigger>,
        example = json!({"items": [trigger_example()], "next_cursor": null})))
)]
pub async fn checklisttrigger_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<TriggerFilter>,
) -> ApiResult<Json<Page<ChecklistTrigger>>> {
    ctx.require(READ_PERMISSION)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {TRIGGER_COLUMNS} FROM checklist_triggers WHERE deleted_at IS NULL \
           AND ($1::uuid IS NULL OR template_id = $1) \
           AND ($2::uuid IS NULL OR id {cmp} $2) ORDER BY id {dir} LIMIT $3"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<ChecklistTrigger> = sqlx::query_as(sql)
        .bind(filter.template_id)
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

/// Creates a trigger. A schedule opens its first task at once.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-triggers",
    tag = "trade",
    operation_id = "checklisttrigger_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewChecklistTrigger,
    responses((status = 201, description = "The trigger", body = ChecklistTrigger,
        example = json!(trigger_example())))
)]
pub async fn checklisttrigger_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewChecklistTrigger>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_trigger(&body)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    lock_checklists(&mut tx, ws).await?;
    check_member(&mut tx, body.assigned_to).await?;
    sqlx::query(
        "INSERT INTO checklist_triggers (id, workspace_id, template_id, name, trigger_kind, \
             event_type, starts_at, recurrence_unit, recurrence_interval, assigned_to, active, \
             created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.template_id)
    .bind(body.name.trim())
    .bind(&body.trigger_kind)
    .bind(&body.event_type)
    .bind(body.starts_at)
    .bind(&body.recurrence_unit)
    .bind(body.recurrence_interval)
    .bind(body.assigned_to)
    .bind(body.active)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    open_next(&mut tx, ws, user, id, None).await?;
    let row = trigger(&mut tx, id, false).await?;
    audit(&mut tx, &ctx, ws, "checklist_trigger", id, None, &row).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/checklist-triggers/{id}"),
        row.version,
        &row,
    ))
}

/// Reads a trigger.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-triggers/{id}",
    tag = "trade",
    operation_id = "checklisttrigger_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "The trigger")
    ),
    responses(
        (status = 200, description = "The trigger", body = ChecklistTrigger,
        example = json!(trigger_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn checklisttrigger_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = trigger(&mut tx, id, false).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

/// Changes a trigger. A new time or `active` replaces its open task that nobody started.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-triggers/{id}",
    tag = "trade",
    operation_id = "checklisttrigger_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Trigger")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The changed trigger", body = ChecklistTrigger,
        example = json!(trigger_example())))
)]
pub async fn checklisttrigger_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    lock_checklists(&mut tx, ws).await?;
    let before = trigger(&mut tx, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let body: NewChecklistTrigger = patched(
        &before,
        &[
            "name",
            "event_type",
            "starts_at",
            "recurrence_unit",
            "recurrence_interval",
            "assigned_to",
            "active",
        ],
        &patch,
    )?;
    check_trigger(&body)?;
    if body.assigned_to != before.assigned_to {
        check_member(&mut tx, body.assigned_to).await?;
    }
    sqlx::query(
        "UPDATE checklist_triggers SET name = $2, event_type = $3, starts_at = $4, \
             recurrence_unit = $5, recurrence_interval = $6, assigned_to = $7, active = $8, \
             updated_by = $9 WHERE id = $1",
    )
    .bind(id)
    .bind(body.name.trim())
    .bind(&body.event_type)
    .bind(body.starts_at)
    .bind(&body.recurrence_unit)
    .bind(body.recurrence_interval)
    .bind(body.assigned_to)
    .bind(body.active)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    if body.active != before.active
        || body.event_type != before.event_type
        || body.starts_at != before.starts_at
        || body.recurrence_unit != before.recurrence_unit
        || body.recurrence_interval != before.recurrence_interval
    {
        cancel_unstarted(&mut tx, user, &[id]).await?;
        open_next(&mut tx, ws, user, id, None).await?;
    } else if body.assigned_to != before.assigned_to {
        sqlx::query(
            "UPDATE checklist_tasks SET assigned_to = $2, updated_by = $3 \
             WHERE trigger_id = $1 AND status = 'open' AND run_id IS NULL \
                 AND deleted_at IS NULL",
        )
        .bind(id)
        .bind(body.assigned_to)
        .bind(user)
        .execute(&mut *tx)
        .await?;
    }
    let row = trigger(&mut tx, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        "checklist_trigger",
        id,
        Some(&before),
        &row,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

// --- tasks -------------------------------------------------------------------------------

/// Reports an event and opens the tasks of its triggers. The server reports `keg_wash` itself when a CIP run on containers is saved.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-events",
    tag = "trade",
    operation_id = "checklistevent_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = ChecklistEvent,
    responses((status = 200, description = "The open tasks of the event for this subject", body = ChecklistTaskList,
        example = json!({"items": [task_example()]})))
)]
pub async fn checklistevent_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<ChecklistEvent>,
) -> ApiResult<Json<ChecklistTaskList>> {
    let access = fill_access(&ctx)?;
    let ws = workspace(&ctx)?;
    if !known_event(&body.event_type) {
        return Err(issue("/event_type", "invalid_value"));
    }
    check_subject(body.subject.as_deref())?;
    let subject = body.subject.as_deref().map(str::trim);
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    lock_checklists(&mut tx, ws).await?;
    fire_event(&mut tx, ws, user, &body.event_type, subject).await?;
    let sql = sqlx::AssertSqlSafe(format!(
        "{TASK_SELECT} AND {OWN_TASKS} AND t.status = 'open' \
           AND t.subject IS NOT DISTINCT FROM $3 AND EXISTS ( \
               SELECT 1 FROM checklist_triggers g WHERE g.workspace_id = t.workspace_id \
                   AND g.id = t.trigger_id AND g.event_type = $4) \
         ORDER BY t.due_at, t.id"
    ));
    let items = sqlx::query_as(sql)
        .bind(access.all)
        .bind(user)
        .bind(subject)
        .bind(&body.event_type)
        .fetch_all(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(ChecklistTaskList { items }))
}

/// Lists the tasks. Without the manage right: the own ones and the open ones for anybody.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-tasks",
    tag = "trade",
    operation_id = "checklisttask_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "`open`, `done` or `cancelled`"),
        ("today" = Option<bool>, Query, description = "Only open tasks that are due before the end of today in the workspace time zone, late ones included"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`due_at` (default) or `-due_at`")
    ),
    responses((status = 200, description = "A page of tasks", body = Page<ChecklistTask>,
        example = json!({"items": [task_example()], "next_cursor": null})))
)]
pub async fn checklisttask_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<TaskFilter>,
) -> ApiResult<Json<Page<ChecklistTask>>> {
    let access = access(&ctx)?;
    let paging = paging(&params, &["due_at"], "due_at")?;
    let (cmp, dir) = paging.dir();
    let after: Option<DateTime<Utc>> = match (paging.id, paging.key.as_deref()) {
        (None, _) => None,
        (Some(_), key) => Some(key.and_then(|k| k.parse().ok()).ok_or_else(|| {
            ApiError::new(ErrorCode::MalformedRequest)
                .with_errors(vec![FieldIssue::new("cursor", "invalid_cursor")])
        })?),
    };
    let sql = sqlx::AssertSqlSafe(format!(
        "{TASK_SELECT} AND {OWN_TASKS} AND ($3::text IS NULL OR t.status = $3) \
           AND (NOT $4 OR (t.status = 'open' AND t.due_at < ( \
               SELECT ((now() AT TIME ZONE w.time_zone)::date + 1)::timestamp \
                          AT TIME ZONE w.time_zone \
               FROM workspaces w WHERE w.id = t.workspace_id))) \
           AND ($5::timestamptz IS NULL OR (t.due_at, t.id) {cmp} ($5, $6)) \
         ORDER BY t.due_at {dir}, t.id {dir} LIMIT $7"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<ChecklistTask> = sqlx::query_as(sql)
        .bind(access.all)
        .bind(ctx.identity.user_id)
        .bind(filter.status.as_deref())
        .bind(filter.today.unwrap_or(false))
        .bind(after)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| Cursor {
            key: json!(r.due_at.to_rfc3339_opts(SecondsFormat::Micros, true)),
            id: r.id,
        },
    )))
}

/// Reads a task.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-tasks/{id}",
    tag = "trade",
    operation_id = "checklisttask_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "The task")
    ),
    responses(
        (status = 200, description = "The task", body = ChecklistTask,
        example = json!(task_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn checklisttask_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    let access = access(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = task(&mut tx, id, access, ctx.identity.user_id, false).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

/// Skips a task that nobody started.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-tasks/{id}/status",
    tag = "trade",
    operation_id = "checklisttask_status",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Task")
    ),
    request_body = ChecklistTaskAction,
    responses((status = 200, description = "The task after the step", body = ChecklistTask,
        example = json!(task_example())))
)]
pub async fn checklisttask_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ChecklistTaskAction>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let access = access(&ctx)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    if body.action != "cancel" {
        return Err(issue("/action", "invalid_value"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    lock_checklists(&mut tx, ws).await?;
    let trigger_id = task(&mut tx, id, access, user, false).await?.trigger_id;
    trigger(&mut tx, trigger_id, true).await?;
    let before = task(&mut tx, id, access, user, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if before.status != "open" || before.run_id.is_some() {
        return Err(conflict("/action", "not_allowed_in_status"));
    }
    sqlx::query("UPDATE checklist_tasks SET status = 'cancelled', updated_by = $2 WHERE id = $1")
        .bind(id)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    open_next(&mut tx, ws, user, trigger_id, Some(before.due_at)).await?;
    let row = task(&mut tx, id, access, user, false).await?;
    audit(&mut tx, &ctx, ws, "checklist_task", id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

// --- filled checklists --------------------------------------------------------------------

/// Lists the filled checklists. Without the manage right: the own ones.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-runs",
    tag = "trade",
    operation_id = "checklistrun_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "`in_progress`, `completed` or `abandoned`"),
        ("template_id" = Option<Uuid>, Query, description = "Only this template"),
        ("deviation" = Option<bool>, Query, description = "Only with (or without) a number outside its limits"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of checklists; `steps` is empty here", body = Page<ChecklistRun>,
        example = json!({"items": [run_example()], "next_cursor": null})))
)]
pub async fn checklistrun_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<RunFilter>,
) -> ApiResult<Json<Page<ChecklistRun>>> {
    let access = access(&ctx)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {RUN_COLUMNS}, {DEVIATION} AS deviation_suggested FROM checklist_runs r \
         WHERE r.deleted_at IS NULL AND ($1 OR r.created_by = $2) \
           AND ($3::text IS NULL OR r.status = $3) \
           AND ($4::uuid IS NULL OR r.template_id = $4) \
           AND ($5::boolean IS NULL OR {DEVIATION} = $5) \
           AND ($6::uuid IS NULL OR r.id {cmp} $6) ORDER BY r.id {dir} LIMIT $7"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<ChecklistRun> = sqlx::query_as(sql)
        .bind(access.all)
        .bind(ctx.identity.user_id)
        .bind(filter.status.as_deref())
        .bind(filter.template_id)
        .bind(filter.deviation)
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

/// Starts a checklist. It keeps the instruction version that is approved now.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-runs",
    tag = "trade",
    operation_id = "checklistrun_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewChecklistRun,
    responses((status = 201, description = "The checklist with a copy of the steps", body = ChecklistRun,
        example = json!(run_example())))
)]
pub async fn checklistrun_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewChecklistRun>,
) -> ApiResult<Response> {
    let access = fill_access(&ctx)?;
    let ws = workspace(&ctx)?;
    check_subject(body.subject.as_deref())?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    lock_checklists(&mut tx, ws).await?;
    let (template_id, subject) = match (body.task_id, body.template_id) {
        (Some(task_id), None) if body.subject.is_none() => {
            let t = task(&mut tx, task_id, access, user, true)
                .await
                .map_err(|e| {
                    if e.code() == ErrorCode::NotFound {
                        issue("/task_id", "reference_not_found")
                    } else {
                        e
                    }
                })?;
            if t.status != "open" {
                return Err(conflict("/task_id", "not_allowed_in_status"));
            }
            if t.run_id.is_some() {
                return Err(conflict("/task_id", "already_started"));
            }
            (t.template_id, t.subject)
        }
        (None, Some(template_id)) => (
            template_id,
            body.subject.as_deref().map(|s| s.trim().to_owned()),
        ),
        (None, None) => return Err(issue("/template_id", "required")),
        _ => return Err(issue("/task_id", "invalid_value")),
    };
    let found: Option<(String, bool, Option<Uuid>, Option<Uuid>)> = sqlx::query_as(
        "SELECT p.name, p.active, p.instruction_id, v.id FROM checklist_templates p \
         LEFT JOIN work_instruction_versions v ON v.workspace_id = p.workspace_id \
             AND v.instruction_id = p.instruction_id AND v.status = 'approved' \
             AND v.deleted_at IS NULL \
         WHERE p.id = $1 AND p.deleted_at IS NULL FOR SHARE OF p",
    )
    .bind(template_id)
    .fetch_optional(&mut *tx)
    .await?;
    let Some((name, active, instruction_id, version_id)) = found else {
        return Err(issue("/template_id", "reference_not_found"));
    };
    if !active {
        return Err(conflict("/template_id", "inactive"));
    }
    if instruction_id.is_some() && version_id.is_none() {
        return Err(conflict("/template_id", "instruction_not_approved"));
    }
    // The table fills the number and the title of the instruction.
    sqlx::query(
        "INSERT INTO checklist_runs (id, workspace_id, template_id, template_name, subject, \
             instruction_version_id, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7)",
    )
    .bind(id)
    .bind(ws)
    .bind(template_id)
    .bind(&name)
    .bind(&subject)
    .bind(version_id)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    sqlx::query(
        "INSERT INTO checklist_run_steps (id, workspace_id, run_id, template_step_id, position, \
             kind, prompt, required, min_value, max_value, options, created_by, updated_by) \
         SELECT gen_random_uuid(), workspace_id, $1, id, position, kind, prompt, required, \
             min_value, max_value, options, $3, $3 \
         FROM checklist_template_steps WHERE template_id = $2 AND deleted_at IS NULL",
    )
    .bind(id)
    .bind(template_id)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    if let Some(task_id) = body.task_id {
        sqlx::query("UPDATE checklist_tasks SET run_id = $2, updated_by = $3 WHERE id = $1")
            .bind(task_id)
            .bind(id)
            .bind(user)
            .execute(&mut *tx)
            .await
            .map_err(constraint_error)?;
    }
    let row = run(&mut tx, id, access, user, false).await?;
    audit(&mut tx, &ctx, ws, RUN_FILES, id, None, &row).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/checklist-runs/{id}"),
        row.version,
        &row,
    ))
}

/// Reads a filled checklist.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-runs/{id}",
    tag = "trade",
    operation_id = "checklistrun_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "The checklist")
    ),
    responses(
        (status = 200, description = "The checklist", body = ChecklistRun,
        example = json!(run_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn checklistrun_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    let access = access(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = run(&mut tx, id, access, ctx.identity.user_id, false).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

/// Checks one answer against its step.
async fn check_answer(
    tx: &mut PgConnection,
    run_id: Uuid,
    at: usize,
    step: &ChecklistRunStep,
    a: &ChecklistAnswer,
) -> ApiResult<()> {
    let kind = step.kind.as_str();
    for (field, set, fits) in [
        ("checked", a.checked.is_some(), kind == "checkbox"),
        ("number", a.number.is_some(), kind == "number"),
        (
            "text",
            a.text.is_some(),
            matches!(kind, "choice" | "signature"),
        ),
        ("attachment_id", a.attachment_id.is_some(), kind == "photo"),
    ] {
        if set && !fits {
            return Err(issue(&format!("/answers/{at}/{field}"), "invalid_value"));
        }
    }
    if a.number.is_some_and(|n| !(-1e12..=1e12).contains(&n)) {
        return Err(issue(&format!("/answers/{at}/number"), "out_of_range"));
    }
    if let Some(t) = &a.text {
        let mut issues = Vec::new();
        text(&mut issues, &format!("/answers/{at}/text"), t, SHORT_TEXT);
        done(issues)?;
        if kind == "choice" && !step.options.iter().any(|o| o == t.trim()) {
            return Err(issue(&format!("/answers/{at}/text"), "invalid_value"));
        }
    }
    if let Some(photo) = a.attachment_id {
        let known: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM attachments WHERE id = $1 AND kind = 'photo' \
                 AND record_kind = 'checklist_run' AND record_id = $2 \
                 AND uploaded_at IS NOT NULL AND deleted_at IS NULL)",
        )
        .bind(photo)
        .bind(run_id)
        .fetch_one(tx)
        .await?;
        if !known {
            return Err(issue(
                &format!("/answers/{at}/attachment_id"),
                "reference_not_found",
            ));
        }
    }
    Ok(())
}

/// The checklist, locked, when the caller may still fill it.
async fn open_run(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
) -> ApiResult<ChecklistRun> {
    let access = fill_access(ctx)?;
    run(tx, id, access, ctx.identity.user_id, true).await
}

/// Saves answers. Steps that are not in the body keep their answer.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-runs/{id}/answers",
    tag = "trade",
    operation_id = "checklistrun_answer",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Checklist")
    ),
    request_body = ChecklistAnswers,
    responses((status = 200, description = "The checklist with the answers", body = ChecklistRun,
        example = json!(run_example())))
)]
pub async fn checklistrun_answer(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ChecklistAnswers>,
) -> ApiResult<Response> {
    let access = fill_access(&ctx)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    if body.answers.is_empty() || body.answers.len() > MAX_STEPS {
        return Err(issue("/answers", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let before = open_run(&mut tx, &ctx, id).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    if before.status != "in_progress" {
        return Err(conflict("/status", "not_editable"));
    }
    for (i, a) in body.answers.iter().enumerate() {
        let Some(step) = before.steps.iter().find(|s| s.id == a.step_id) else {
            return Err(issue(&format!("/answers/{i}/step_id"), "not_found"));
        };
        check_answer(&mut tx, id, i, step, a).await?;
        let answered = a.checked.is_some()
            || a.number.is_some()
            || a.text.is_some()
            || a.attachment_id.is_some();
        sqlx::query(
            "UPDATE checklist_run_steps SET answer_boolean = $2, answer_number = $3::float8, \
                 answer_text = $4, attachment_id = $5, \
                 answered_at = CASE WHEN $6 THEN now() END, \
                 answered_by = CASE WHEN $6 THEN $7::uuid END, updated_by = $7 WHERE id = $1",
        )
        .bind(step.id)
        .bind(a.checked)
        .bind(a.number)
        .bind(a.text.as_deref().map(str::trim))
        .bind(a.attachment_id)
        .bind(answered)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    // A new version for the `ETag`.
    sqlx::query("UPDATE checklist_runs SET updated_by = $2 WHERE id = $1")
        .bind(id)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    let row = run(&mut tx, id, access, user, false).await?;
    audit(&mut tx, &ctx, ws, RUN_FILES, id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// Whether the step has an answer. An empty checkbox is no answer.
fn is_answered(s: &ChecklistRunStep) -> bool {
    match s.kind.as_str() {
        "checkbox" => s.checked == Some(true),
        "number" => s.number.is_some(),
        "photo" => s.attachment_id.is_some(),
        _ => s.text.is_some(),
    }
}

/// Completes or abandons a checklist. `422` names each required step without an answer.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/checklist-runs/{id}/status",
    tag = "trade",
    operation_id = "checklistrun_status",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Checklist")
    ),
    request_body = ChecklistRunAction,
    responses((status = 200, description = "The checklist after the step", body = ChecklistRun,
        example = json!(run_example())))
)]
pub async fn checklistrun_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ChecklistRunAction>,
) -> ApiResult<Response> {
    let access = fill_access(&ctx)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let complete = match body.action.as_str() {
        "complete" => true,
        "abandon" => false,
        _ => return Err(issue("/action", "invalid_value")),
    };
    let mut tx = ctx.begin(&state.db).await?;
    lock_checklists(&mut tx, ws).await?;
    let before = open_run(&mut tx, &ctx, id).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if before.status != "in_progress" {
        return Err(conflict("/status", "not_editable"));
    }
    if complete {
        done(
            before
                .steps
                .iter()
                .enumerate()
                .filter(|(_, s)| s.required && !is_answered(s))
                .map(|(i, _)| FieldIssue::new(format!("/steps/{i}"), "required"))
                .collect(),
        )?;
    }
    sqlx::query(
        "UPDATE checklist_runs SET status = CASE WHEN $2 THEN 'completed' ELSE 'abandoned' END, \
             completed_at = CASE WHEN $2 THEN now() END, \
             completed_by = CASE WHEN $2 THEN $3::uuid END, updated_by = $3 WHERE id = $1",
    )
    .bind(id)
    .bind(complete)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let linked: Option<Uuid> =
        sqlx::query_scalar("SELECT trigger_id FROM checklist_tasks WHERE run_id = $1")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
    if let Some(trigger_id) = linked {
        close_task(&mut tx, ws, user, id, trigger_id, complete).await?;
    }
    let row = run(&mut tx, id, access, user, false).await?;
    audit(&mut tx, &ctx, ws, RUN_FILES, id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// Finishes the task of a completed checklist and opens the next one, or frees the task of an
/// abandoned checklist.
async fn close_task(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    run_id: Uuid,
    trigger_id: Uuid,
    complete: bool,
) -> ApiResult<()> {
    let rule = trigger(tx, trigger_id, true).await?;
    if complete {
        let due: DateTime<Utc> = sqlx::query_scalar(
            "UPDATE checklist_tasks SET status = 'done', completed_at = now(), \
                 completed_by = $2, updated_by = $2 WHERE run_id = $1 RETURNING due_at",
        )
        .bind(run_id)
        .bind(user)
        .fetch_one(&mut *tx)
        .await
        .map_err(constraint_error)?;
        return open_next(tx, ws, user, trigger_id, Some(due)).await;
    }
    // A trigger or a template that was switched off meanwhile keeps no open task. When a later
    // event opened a task for the same subject, that one is enough.
    sqlx::query(
        "UPDATE checklist_tasks t SET run_id = NULL, updated_by = $2, \
             status = CASE WHEN $3 AND (SELECT p.active FROM checklist_templates p \
                 WHERE p.workspace_id = t.workspace_id AND p.id = t.template_id) \
                 AND NOT EXISTS (SELECT 1 FROM checklist_tasks o \
                     WHERE o.workspace_id = t.workspace_id AND o.trigger_id = t.trigger_id \
                         AND coalesce(o.subject, '') = coalesce(t.subject, '') \
                         AND o.status = 'open' AND o.run_id IS NULL AND o.deleted_at IS NULL) \
                 THEN 'open' ELSE 'cancelled' END \
         WHERE t.run_id = $1",
    )
    .bind(run_id)
    .bind(user)
    .bind(rule.active)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(
                &format!("{WS}/work-instructions"),
                post(workinstruction_create),
            )
            .route(
                &format!("{WS}/work-instructions/{{id}}/versions"),
                post(workinstructionversion_create),
            )
            .route(
                &format!("{WS}/checklist-templates"),
                post(checklisttemplate_create),
            )
            .route(
                &format!("{WS}/checklist-triggers"),
                post(checklisttrigger_create),
            )
            .route(
                &format!("{WS}/checklist-events"),
                post(checklistevent_create),
            )
            .route(&format!("{WS}/checklist-runs"), post(checklistrun_create)),
    );
    let others = Router::new()
        .route(
            &format!("{WS}/work-instructions"),
            get(workinstruction_list),
        )
        .route(
            &format!("{WS}/work-instructions/{{id}}"),
            get(workinstruction_get).patch(workinstruction_update),
        )
        .route(
            &format!("{WS}/work-instructions/{{id}}/versions"),
            get(workinstructionversion_list),
        )
        .route(
            &format!("{WS}/work-instructions/{{id}}/versions/{{version_id}}"),
            get(workinstructionversion_get).patch(workinstructionversion_update),
        )
        .route(
            &format!("{WS}/checklist-templates"),
            get(checklisttemplate_list),
        )
        .route(
            &format!("{WS}/checklist-templates/{{id}}"),
            get(checklisttemplate_get).patch(checklisttemplate_update),
        )
        .route(
            &format!("{WS}/checklist-triggers"),
            get(checklisttrigger_list),
        )
        .route(
            &format!("{WS}/checklist-triggers/{{id}}"),
            get(checklisttrigger_get).patch(checklisttrigger_update),
        )
        .route(&format!("{WS}/checklist-tasks"), get(checklisttask_list))
        .route(
            &format!("{WS}/checklist-tasks/{{id}}"),
            get(checklisttask_get),
        )
        .route(&format!("{WS}/checklist-runs"), get(checklistrun_list))
        .route(
            &format!("{WS}/checklist-runs/{{id}}"),
            get(checklistrun_get),
        )
        .route(
            &format!("{WS}/work-instructions/{{id}}/versions/{{version_id}}/status"),
            post(workinstructionversion_status),
        )
        .route(
            &format!("{WS}/checklist-tasks/{{id}}/status"),
            post(checklisttask_status),
        )
        .route(
            &format!("{WS}/checklist-runs/{{id}}/answers"),
            post(checklistrun_answer),
        )
        .route(
            &format!("{WS}/checklist-runs/{{id}}/status"),
            post(checklistrun_status),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use super::{MANAGE_PERMISSION, READ_PERMISSION};
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ, UPDATE};

    /// The update errors and the missing `If-Match`.
    const STEP: &[ErrorCode] = &[
        ErrorCode::MalformedRequest,
        ErrorCode::Unauthenticated,
        ErrorCode::Forbidden,
        ErrorCode::NotFound,
        ErrorCode::Conflict,
        ErrorCode::VersionMismatch,
        ErrorCode::PreconditionRequired,
        ErrorCode::PayloadTooLarge,
        ErrorCode::UnsupportedMediaType,
        ErrorCode::ValidationFailed,
        ErrorCode::RateLimited,
        ErrorCode::UpgradeRequired,
        ErrorCode::Internal,
        ErrorCode::Unavailable,
    ];

    const VIEW: Option<&str> = Some(READ_PERMISSION);
    const MANAGE: Option<&str> = Some(MANAGE_PERMISSION);
    const LWW: Option<Concurrency> = Some(Concurrency::FieldLww);
    const MATCH: Option<Concurrency> = Some(Concurrency::Optimistic);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("workinstruction_list", VIEW, None, READ),
        file_op("workinstruction_create", MANAGE, None, CREATE),
        file_op("workinstruction_get", VIEW, None, READ),
        file_op("workinstruction_update", MANAGE, LWW, UPDATE),
        file_op("workinstructionversion_list", VIEW, None, READ),
        file_op("workinstructionversion_create", MANAGE, None, CREATE),
        file_op("workinstructionversion_get", VIEW, None, READ),
        file_op("workinstructionversion_update", MANAGE, LWW, UPDATE),
        file_op("workinstructionversion_status", MANAGE, MATCH, STEP),
        file_op("checklisttemplate_list", VIEW, None, READ),
        file_op("checklisttemplate_create", MANAGE, None, CREATE),
        file_op("checklisttemplate_get", VIEW, None, READ),
        file_op("checklisttemplate_update", MANAGE, LWW, UPDATE),
        file_op("checklisttrigger_list", VIEW, None, READ),
        file_op("checklisttrigger_create", MANAGE, None, CREATE),
        file_op("checklisttrigger_get", VIEW, None, READ),
        file_op("checklisttrigger_update", MANAGE, LWW, UPDATE),
        file_op("checklistevent_create", VIEW, None, CREATE),
        file_op("checklisttask_list", VIEW, None, READ),
        file_op("checklisttask_get", VIEW, None, READ),
        file_op("checklisttask_status", MANAGE, MATCH, STEP),
        file_op("checklistrun_list", VIEW, None, READ),
        file_op("checklistrun_create", VIEW, None, CREATE),
        file_op("checklistrun_get", VIEW, None, READ),
        file_op("checklistrun_answer", VIEW, LWW, UPDATE),
        file_op("checklistrun_status", VIEW, MATCH, STEP),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        workinstruction_list,
        workinstruction_create,
        workinstruction_get,
        workinstruction_update,
        workinstructionversion_list,
        workinstructionversion_create,
        workinstructionversion_get,
        workinstructionversion_update,
        workinstructionversion_status,
        checklisttemplate_list,
        checklisttemplate_create,
        checklisttemplate_get,
        checklisttemplate_update,
        checklisttrigger_list,
        checklisttrigger_create,
        checklisttrigger_get,
        checklisttrigger_update,
        checklistevent_create,
        checklisttask_list,
        checklisttask_get,
        checklisttask_status,
        checklistrun_list,
        checklistrun_create,
        checklistrun_get,
        checklistrun_answer,
        checklistrun_status
    ),
    components(schemas(
        WorkInstruction,
        NewWorkInstruction,
        InstructionVersion,
        InstructionText,
        InstructionVersionList,
        InstructionVersionAction,
        ChecklistStep,
        ChecklistTemplate,
        NewChecklistTemplate,
        ChecklistTrigger,
        NewChecklistTrigger,
        ChecklistTask,
        ChecklistTaskAction,
        ChecklistTaskList,
        ChecklistEvent,
        ChecklistRun,
        ChecklistRunStep,
        NewChecklistRun,
        ChecklistAnswer,
        ChecklistAnswers,
        ChecklistRunAction
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "checklists",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
