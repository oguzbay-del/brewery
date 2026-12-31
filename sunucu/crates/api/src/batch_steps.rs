//! Added steps and the step order of a brew day (E04, #2306). `batches.rs` lists the steps and
//! records their times.
//!
//! The recipe is the plan and the batch is what happened, so a change stays in the batch.
//! `plan_position` keeps the place of each step in the plan. It is null for an added step. A step
//! that started keeps its place: only the steps that wait can move. The planned times of the
//! steps that move follow the new order.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    routing::{post, put},
};
use chrono::{DateTime, Utc};
use db::{AuditEvent, NewAuditEntry};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::PgConnection;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    batches::{BatchStep, RECORD_PERMISSION, STEP_COLUMNS, closed, constraint_error, fetch_batch},
    brew_day::schedule_minutes,
    context::RequestContext,
    error::{ApiError, ApiJson, ApiResult, FieldIssue},
    library::{issue, workspace},
    pagination::Page,
    recipe_org::conflict,
};

/// Kind of a step that is not in the plan.
const ADDED_KIND: &str = "custom";
/// Longest name, in characters.
const NAME_MAX: usize = 200;
/// Longest planned duration of an added step: 30 days, in minutes.
const DURATION_MAX_MIN: f64 = 43_200.0;
/// Most steps in a batch.
const STEPS_MAX: usize = 100;

/// Body of an added step.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewBatchStep {
    /// What to do (1 to 200 characters).
    pub name: String,
    /// Planned duration, minutes (more than 0, at most 43200).
    pub duration_min: Option<f64>,
    /// The new step comes after this step. Null or absent: it becomes the first step.
    pub after_step_id: Option<Uuid>,
}

/// Body of a new step order.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct BatchStepOrder {
    /// All steps of the batch, each one time, in the new order.
    pub step_ids: Vec<Uuid>,
}

async fn read_steps(tx: &mut PgConnection, batch: Uuid) -> ApiResult<Vec<BatchStep>> {
    Ok(sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {STEP_COLUMNS} FROM batch_steps WHERE batch_id = $1 AND deleted_at IS NULL \
         ORDER BY position"
    )))
    .bind(batch)
    .fetch_all(tx)
    .await?)
}

/// Planned length of a step in minutes; an added step without a duration takes no time.
fn minutes(step: &BatchStep) -> f64 {
    match (step.planned_start_at, step.planned_end_at) {
        #[allow(clippy::cast_precision_loss)]
        (Some(start), Some(end)) => (end - start).num_seconds() as f64 / 60.0,
        _ => step.planned_duration_min.unwrap_or(0.0),
    }
}

/// Planned times of `steps` in their new order. The first step that changed its place starts
/// where the plan of that place starts. Empty when the batch has no planned times.
fn plan_times(old: &[BatchStep], steps: &[BatchStep]) -> Vec<(DateTime<Utc>, DateTime<Utc>)> {
    let from = changed_from(old, steps);
    let start = old
        .get(from)
        .and_then(|s| s.planned_start_at)
        .or_else(|| old.last().and_then(|s| s.planned_end_at));
    start.map_or_else(Vec::new, |start| {
        schedule_minutes(steps[from..].iter().map(minutes), start)
    })
}

/// The first place that holds another step than before.
fn changed_from(old: &[BatchStep], steps: &[BatchStep]) -> usize {
    old.iter()
        .zip(steps)
        .position(|(a, b)| a.id != b.id)
        .unwrap_or(old.len().min(steps.len()))
}

/// Stores the place and the planned times of the steps that are not where they were.
async fn store_order(
    tx: &mut PgConnection,
    old: &[BatchStep],
    steps: &[BatchStep],
    user: Uuid,
) -> ApiResult<()> {
    let from = changed_from(old, steps);
    let times = plan_times(old, steps);
    for (i, step) in steps.iter().enumerate().skip(from) {
        let position = i32::try_from(i).unwrap_or(i32::MAX);
        let time = times.get(i - from).copied();
        let (start, end) = (time.map(|t| t.0), time.map(|t| t.1));
        if step.position == position && step.planned_start_at == start && step.planned_end_at == end
        {
            continue;
        }
        sqlx::query(
            "UPDATE batch_steps SET position = $2, planned_start_at = $3, planned_end_at = $4, \
                 updated_by = $5 WHERE id = $1",
        )
        .bind(step.id)
        .bind(position)
        .bind(start)
        .bind(end)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    Ok(())
}

async fn audit(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    event: AuditEvent,
    record: (&str, Uuid),
    values: (Option<Value>, Value),
) -> ApiResult<()> {
    db::append_audit(
        tx,
        workspace(ctx)?,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event,
            record_kind: record.0.to_owned(),
            record_id: Some(record.1),
            previous_value: values.0,
            new_value: Some(values.1),
            reason: None,
        },
    )
    .await?;
    Ok(())
}

fn example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000b", "batch_id": "0192f1c07a3b7000800000000000000c",
        "position": 3, "plan_position": null, "kind": "custom", "name": "Decoction",
        "planned_start_at": "2026-11-28T09:30:00Z", "planned_end_at": "2026-11-28T09:45:00Z",
        "planned_duration_min": 15.0, "actual_start_at": null, "actual_end_at": null,
        "status": "pending", "input_source": null, "version": 1
    })
}

/// Adds a step to the brew day of a batch. The recipe does not change. The later steps move one
/// place and their planned times shift; a later step that already started answers `409`, and so
/// does a closed batch.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/steps",
    tag = "batches",
    operation_id = "batchstep_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewBatchStep,
    responses((status = 201, description = "The added step", body = BatchStep,
        example = json!(example())))
)]
pub async fn batchstep_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewBatchStep>,
) -> ApiResult<(StatusCode, Json<BatchStep>)> {
    ctx.require(RECORD_PERMISSION)?;
    let name = body.name.trim();
    let mut issues = Vec::new();
    if name.is_empty() {
        issues.push(FieldIssue::new("/name", "required"));
    } else if name.chars().count() > NAME_MAX {
        issues.push(FieldIssue::new("/name", "too_long").with_params(json!({"max": NAME_MAX})));
    }
    if body
        .duration_min
        .is_some_and(|m| !(m > 0.0 && m <= DURATION_MAX_MIN))
    {
        issues.push(
            FieldIssue::new("/duration_min", "out_of_range")
                .with_params(json!({"max": DURATION_MAX_MIN})),
        );
    }
    if !issues.is_empty() {
        return Err(ApiError::validation(issues));
    }
    let mut tx = ctx.begin(&state.db).await?;
    // The lock of the batch also keeps the steps: every write of a step takes it.
    if closed(&fetch_batch(&mut tx, id, true).await?) {
        return Err(conflict("/stage", "batch_closed"));
    }
    let old = read_steps(&mut tx, id).await?;
    if old.len() >= STEPS_MAX {
        return Err(conflict("/", "too_many_steps"));
    }
    let place = match body.after_step_id {
        None => 0,
        Some(after) => {
            old.iter()
                .position(|s| s.id == after)
                .ok_or_else(|| issue("/after_step_id", "not_found"))?
                + 1
        }
    };
    if old[place..].iter().any(|s| s.status != "pending") {
        return Err(conflict("/after_step_id", "step_started"));
    }
    let step: BatchStep = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "INSERT INTO batch_steps (id, workspace_id, batch_id, position, kind, name, \
             planned_duration_min, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) RETURNING {STEP_COLUMNS}"
    )))
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(id)
    // A free place at the end; `store_order` gives the step its place.
    .bind(old.last().map_or(0, |s| s.position + 1))
    .bind(ADDED_KIND)
    .bind(name)
    .bind(body.duration_min)
    .bind(ctx.identity.user_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let step_id = step.id;
    let mut steps = old.clone();
    steps.insert(place, step);
    store_order(&mut tx, &old, &steps, ctx.identity.user_id).await?;
    let row = read_steps(&mut tx, id)
        .await?
        .into_iter()
        .find(|s| s.id == step_id)
        .ok_or_else(crate::library::not_found)?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordCreate,
        ("batch_step", step_id),
        (
            None,
            json!({"batch_id": id, "position": row.position,
                   "planned_duration_min": row.planned_duration_min}),
        ),
    )
    .await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(row)))
}

/// Changes the order of the steps of a batch. The body names all steps. A list that does not
/// match the steps of the batch answers `409` (`steps_changed`): read the steps again. A step
/// that started keeps its place (`step_started`). The planned times follow the new order.
#[utoipa::path(
    put,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/steps/order",
    tag = "batches",
    operation_id = "batchstep_reorder",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch")
    ),
    request_body = BatchStepOrder,
    responses((status = 200, description = "The steps in their new order", body = Object,
        example = json!({"items": [example()], "next_cursor": null})))
)]
pub async fn batchstep_reorder(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<BatchStepOrder>,
) -> ApiResult<Json<Page<BatchStep>>> {
    ctx.require(RECORD_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    if closed(&fetch_batch(&mut tx, id, true).await?) {
        return Err(conflict("/stage", "batch_closed"));
    }
    let old = read_steps(&mut tx, id).await?;
    let mut rest = old.clone();
    let mut steps = Vec::with_capacity(old.len());
    for step_id in &body.step_ids {
        let at = rest
            .iter()
            .position(|s| s.id == *step_id)
            .ok_or_else(|| conflict("/step_ids", "steps_changed"))?;
        steps.push(rest.remove(at));
    }
    if !rest.is_empty() {
        return Err(conflict("/step_ids", "steps_changed"));
    }
    if old
        .iter()
        .zip(&steps)
        .any(|(a, b)| a.id != b.id && (a.status != "pending" || b.status != "pending"))
    {
        return Err(conflict("/step_ids", "step_started"));
    }
    if changed_from(&old, &steps) < old.len() {
        store_order(&mut tx, &old, &steps, ctx.identity.user_id).await?;
        let ids = |list: &[BatchStep]| list.iter().map(|s| s.id).collect::<Vec<_>>();
        audit(
            &mut tx,
            &ctx,
            AuditEvent::RecordUpdate,
            ("batch", id),
            (
                Some(json!({"step_ids": ids(&old)})),
                json!({"step_ids": ids(&steps)}),
            ),
        )
        .await?;
    }
    let items = read_steps(&mut tx, id).await?;
    tx.commit().await?;
    Ok(Json(Page {
        items,
        next_cursor: None,
    }))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const LIST: &str = "/v1/workspaces/{ws}/batches/{id}/steps";
    let creates = crate::idempotent(state, Router::new().route(LIST, post(batchstep_create)));
    let others = Router::new().route(&format!("{LIST}/order"), put(batchstep_reorder));
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use super::RECORD_PERMISSION;
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch, Internal,
        MalformedRequest, NotFound, PayloadTooLarge, PreconditionRequired, RateLimited,
        Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
    };
    use crate::openapi::{OperationSpec, file_op};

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
        PreconditionRequired,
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

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op(
            "batchstep_create",
            Some(RECORD_PERMISSION),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op(
            "batchstep_reorder",
            Some(RECORD_PERMISSION),
            Some(Concurrency::FieldLww),
            WRITE,
        ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(batchstep_create, batchstep_reorder),
    components(schemas(NewBatchStep, BatchStepOrder))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "batch_steps",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
