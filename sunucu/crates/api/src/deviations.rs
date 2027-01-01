//! Manual deviation records and the hold of a batch (E43, #2306). `batches.rs` lists the records
//! and changes the note.
//!
//! A manual deviation puts the batch on hold: `on_hold` of the batch is true while the record is
//! open. A batch on hold keeps its stage, and the stage does not change. It takes no packaging run
//! and no fill, and it does not merge with another batch. The decision ends the hold: `return`
//! lets the batch continue where it was, `dispose` cancels it.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    routing::post,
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
    batches::{
        BatchDeviation, RECORD_PERMISSION, batch_event, change_stage, check_emptied_at, closed,
        deviation_sql, fetch_batch, lock_batch_with_vessels,
    },
    context::RequestContext,
    dashboard_views::require_business,
    error::{ApiError, ApiJson, ApiResult, FieldIssue},
    library::{issue, not_found, workspace},
    recipe_org::conflict,
};

/// Permission of the decision: the quality role ends a hold.
const DECIDE_PERMISSION: &str = "release.approve";
/// Longest description or note, in characters.
const TEXT_MAX: usize = 4000;
const SEVERITIES: &[&str] = &["info", "minor", "major", "critical"];

/// Body of a manual deviation.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewBatchDeviation {
    /// What is wrong (1 to 4000 characters).
    pub description: String,
    /// `info`, `minor` (default), `major` or `critical`.
    pub severity: Option<String>,
}

/// Body of the decision on a deviation that holds the batch.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct DeviationDecision {
    /// `return`: the batch continues at its stage. `dispose`: the batch is cancelled.
    pub decision: String,
    /// Reason of the decision (1 to 4000 characters).
    pub note: String,
    /// When the vessel became empty; only with `dispose`. Default: now.
    pub emptied_at: Option<DateTime<Utc>>,
}

fn text<'a>(field: &str, value: &'a str) -> ApiResult<&'a str> {
    let value = value.trim();
    if value.is_empty() {
        return Err(issue(field, "required"));
    }
    if value.chars().count() > TEXT_MAX {
        return Err(ApiError::validation(vec![
            FieldIssue::new(field, "too_long").with_params(json!({"max": TEXT_MAX})),
        ]));
    }
    Ok(value)
}

/// `409` (`batch_on_hold`) when the batch is on hold. The lock keeps a new hold away until the
/// end of the transaction.
pub(crate) async fn check_not_held(
    tx: &mut PgConnection,
    batch_id: Uuid,
    field: &str,
) -> ApiResult<()> {
    sqlx::query("SELECT 1 FROM batches WHERE id = $1 FOR SHARE")
        .bind(batch_id)
        .execute(&mut *tx)
        .await?;
    let held: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM deviations WHERE batch_id = $1 AND holds_batch \
             AND status = 'open' AND deleted_at IS NULL)",
    )
    .bind(batch_id)
    .fetch_one(tx)
    .await?;
    if held {
        return Err(conflict(field, "batch_on_hold"));
    }
    Ok(())
}

async fn read(tx: &mut PgConnection, ws: Uuid, batch: Uuid, id: Uuid) -> ApiResult<BatchDeviation> {
    sqlx::query_as(deviation_sql("AND d.id = $3"))
        .bind(batch)
        .bind(ws)
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

/// Writes the audit row (without the free text) and the event of the batch. The new version of
/// the batch makes the stored copies of a client old, because `on_hold` changed.
async fn record(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    batch: Uuid,
    row: &BatchDeviation,
) -> ApiResult<()> {
    let new = json!({"batch_id": batch, "severity": row.severity, "decision": row.decision});
    db::append_audit(
        tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event: if row.decision.is_some() {
                AuditEvent::RecordUpdate
            } else {
                AuditEvent::RecordCreate
            },
            record_kind: "deviation".to_owned(),
            record_id: Some(row.id),
            previous_value: None,
            new_value: Some(new),
            reason: None,
        },
    )
    .await?;
    let version: i64 =
        sqlx::query_scalar("UPDATE batches SET updated_by = $2 WHERE id = $1 RETURNING version")
            .bind(batch)
            .bind(ctx.identity.user_id)
            .fetch_one(&mut *tx)
            .await?;
    let data = json!({"deviation_id": row.id, "decision": row.decision});
    batch_event(tx, ws, "batch.hold_changed", batch, version, Some(data)).await
}

fn example(decision: Option<&str>) -> Value {
    let done = decision.is_some();
    json!({
        "id": "0192f1c07a3b7000800000000000000b", "kind": "manual", "line_ref": null,
        "planned": null, "actual": null, "percent": null,
        "status": if done { "resolved" } else { "open" },
        "note": done.then_some("Second sample is in range"),
        "description": "Dissolved oxygen 62 ppb, limit 50 ppb", "severity": "major",
        "holds_batch": true, "decision": decision, "opened_at": "2026-11-28T12:00:00Z",
        "resolved_at": done.then_some("2026-11-29T09:00:00Z"),
        "resolved_by": done.then_some("0192f1c07a3b70008000000000000010")
    })
}

/// Opens a manual deviation and puts the batch on hold. A closed batch answers `409`. Business
/// mode only.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/deviations",
    tag = "batches",
    operation_id = "batchdeviation_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewBatchDeviation,
    responses((status = 201, description = "The open deviation", body = BatchDeviation,
        example = json!(example(None))))
)]
pub async fn batchdeviation_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewBatchDeviation>,
) -> ApiResult<(StatusCode, Json<BatchDeviation>)> {
    ctx.require(RECORD_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let description = text("/description", &body.description)?;
    let severity = body.severity.as_deref().unwrap_or("minor");
    if !SEVERITIES.contains(&severity) {
        return Err(issue("/severity", "invalid_value"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    require_business(&mut tx, ws).await?;
    let batch = fetch_batch(&mut tx, id, true).await?;
    if closed(&batch) {
        return Err(conflict("/stage", "batch_closed"));
    }
    let row_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO deviations (id, workspace_id, batch_id, kind, description, severity, \
             holds_batch, created_by, updated_by) \
         VALUES ($1, $2, $3, 'manual', $4, $5, true, $6, $6)",
    )
    .bind(row_id)
    .bind(ws)
    .bind(id)
    .bind(description)
    .bind(severity)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?;
    let row = read(&mut tx, ws, id, row_id).await?;
    record(&mut tx, &ctx, ws, id, &row).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(row)))
}

/// Decides a deviation that holds the batch. `return` ends the hold: the batch continues at its
/// stage, when no other open deviation holds it. `dispose` cancels the batch and empties its
/// vessels; a batch with finished goods lots answers `409`. A decision is final. Business mode
/// only.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/deviations/{deviation_id}/decision",
    tag = "batches",
    operation_id = "batchdeviation_decide",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("deviation_id" = Uuid, Path, description = "Deviation record")
    ),
    request_body = DeviationDecision,
    responses((status = 200, description = "The closed deviation", body = BatchDeviation,
        example = json!(example(Some("return")))))
)]
pub async fn batchdeviation_decide(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, deviation)): Path<(Uuid, Uuid, Uuid)>,
    ApiJson(body): ApiJson<DeviationDecision>,
) -> ApiResult<Json<BatchDeviation>> {
    ctx.require(DECIDE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let dispose = match body.decision.as_str() {
        "return" => false,
        "dispose" => true,
        _ => return Err(issue("/decision", "invalid_value")),
    };
    let note = text("/note", &body.note)?;
    if let Some(at) = body.emptied_at {
        if !dispose {
            return Err(issue("/emptied_at", "not_allowed"));
        }
        if at > Utc::now() {
            return Err(issue("/emptied_at", "in_future"));
        }
    }
    let mut tx = ctx.begin(&state.db).await?;
    require_business(&mut tx, ws).await?;
    let batch = if dispose {
        lock_batch_with_vessels(&mut tx, id).await?
    } else {
        fetch_batch(&mut tx, id, true).await?
    };
    let before = read(&mut tx, ws, id, deviation).await?;
    if !before.holds_batch {
        return Err(conflict("/deviation_id", "does_not_hold"));
    }
    if before.decision.is_some() {
        return Err(conflict("/decision", "already_decided"));
    }
    sqlx::query(
        "UPDATE deviations SET status = 'closed', decision = $2, closure_note = $3, \
             closed_at = now(), closed_by = $4, updated_by = $4 WHERE id = $1",
    )
    .bind(deviation)
    .bind(&body.decision)
    .bind(note)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?;
    if dispose && !closed(&batch) {
        // Packaged goods stay traceable: a rejection in quality blocks them, not a disposal.
        let packaged: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM finished_goods_lots f \
                 JOIN packaging_run_lines l ON l.id = f.packaging_run_line_id \
                 WHERE l.batch_id = $1 AND f.deleted_at IS NULL)",
        )
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
        if packaged {
            return Err(conflict("/decision", "has_finished_lots"));
        }
        if let Some(at) = body.emptied_at {
            check_emptied_at(&mut tx, id, at).await?;
        }
        change_stage(&mut tx, &ctx, &batch, "cancelled", body.emptied_at).await?;
    }
    let row = read(&mut tx, ws, id, deviation).await?;
    record(&mut tx, &ctx, ws, id, &row).await?;
    tx.commit().await?;
    Ok(Json(row))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const LIST: &str = "/v1/workspaces/{ws}/batches/{id}/deviations";
    let creates = crate::idempotent(
        state,
        Router::new().route(LIST, post(batchdeviation_create)),
    );
    let others = Router::new().route(
        &format!("{LIST}/{{deviation_id}}/decision"),
        post(batchdeviation_decide),
    );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use super::{DECIDE_PERMISSION, RECORD_PERMISSION};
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
    const DECIDE: &[ErrorCode] = &[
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
            "batchdeviation_create",
            Some(RECORD_PERMISSION),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op(
            "batchdeviation_decide",
            Some(DECIDE_PERMISSION),
            Some(Concurrency::Append),
            DECIDE,
        ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(batchdeviation_create, batchdeviation_decide),
    components(schemas(NewBatchDeviation, DeviationDecision))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "deviations",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
