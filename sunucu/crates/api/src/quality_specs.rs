//! Quality specification of a recipe (E21, #2305): the target range of each measured parameter.
//! `batchquality_get` compares the laboratory results of a batch with these ranges, and a result
//! outside its range blocks the release of the batch.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, patch, post},
};
use chrono::{DateTime, Utc};
use db::{AuditEvent, NewAuditEntry};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    batches::{QUALITY_PARAMETERS, QualityOutcome, quality_outcome, quality_parameter},
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, FieldIssue, MergePatch},
    library::{created_response, issue, not_found, sqlstate, workspace},
    pagination::Page,
    recipe_org::conflict,
    trade_master::{done, optional, patched},
};

/// Permission of the list.
const READ_PERMISSION: &str = "recipe.view";
/// Permission of the writes. A range decides whether a batch can be released, so it needs the
/// permission of the release decision (plan, role `quality`).
const WRITE_PERMISSION: &str = "release.approve";

/// The target range of one parameter of a recipe.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct QualitySpec {
    /// Identifier.
    pub id: Uuid,
    /// The recipe.
    pub recipe_id: Uuid,
    /// `og`, `fg`, `abv`, `ibu`, `color` or `ph`.
    pub parameter: String,
    /// Lowest value in range. `null`: no lower limit.
    pub min: Option<f64>,
    /// Highest value in range. `null`: no upper limit.
    pub max: Option<f64>,
    /// Unit of the limits (`sg`, `%`, `IBU`, `SRM`, `pH`). The server sets it.
    pub unit: String,
    /// Notes.
    pub notes: Option<String>,
    /// Time of the last change.
    pub updated_at: DateTime<Utc>,
    /// Version (`ETag`).
    pub version: i64,
}

/// Body of a new target range. At least one of `min` and `max` is necessary.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewQualitySpec {
    /// `og`, `fg`, `abv`, `ibu`, `color` or `ph`. A recipe has one range for each parameter.
    pub parameter: String,
    /// Lowest value in range, in the unit of the parameter.
    pub min: Option<f64>,
    /// Highest value in range, in the unit of the parameter.
    pub max: Option<f64>,
    /// Up to 2000 characters.
    pub notes: Option<String>,
}

/// Merge patch of a target range. A `null` removes the value.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct QualitySpecPatch {
    /// Lowest value in range.
    pub min: Option<f64>,
    /// Highest value in range.
    pub max: Option<f64>,
    /// Up to 2000 characters.
    pub notes: Option<String>,
    /// Why the range changes (up to 2000 characters), for the audit log. Necessary when an open
    /// batch of the recipe has a current result outside the range.
    pub reason: Option<String>,
}

/// Query of the delete of a target range.
#[derive(Debug, Deserialize)]
pub struct QualitySpecDeleteQuery {
    reason: Option<String>,
}

#[derive(Debug, FromRow)]
struct SpecRow {
    id: Uuid,
    recipe_id: Uuid,
    parameter: String,
    min_value: Option<f64>,
    max_value: Option<f64>,
    notes: Option<String>,
    updated_at: DateTime<Utc>,
    version: i64,
}

impl SpecRow {
    /// `None` for a stored parameter that is not in the contract (for example `co2_vols`).
    fn spec(self) -> Option<QualitySpec> {
        let (parameter, unit) = quality_parameter(&self.parameter)?;
        Some(QualitySpec {
            id: self.id,
            recipe_id: self.recipe_id,
            parameter,
            min: self.min_value,
            max: self.max_value,
            unit,
            notes: self.notes,
            updated_at: self.updated_at,
            version: self.version,
        })
    }
}

const COLUMNS: &str = "id, recipe_id, parameter, min_value, max_value, notes, updated_at, version";

// --- validation --------------------------------------------------------------------------

/// Physical bounds of a limit. They refuse a value in a wrong unit, for example 12 (°P) as `og`.
fn bounds(parameter: &str) -> (f64, f64) {
    match parameter {
        "og" | "fg" => (0.9, 1.3),
        "abv" => (0.0, 100.0),
        "ph" => (0.0, 14.0),
        _ => (0.0, 1000.0),
    }
}

fn check(body: &NewQualitySpec) -> ApiResult<()> {
    let mut issues = Vec::new();
    if !QUALITY_PARAMETERS
        .iter()
        .any(|(api, _, _)| *api == body.parameter)
    {
        issues.push(FieldIssue::new("/parameter", "invalid_value"));
    }
    let (low, high) = bounds(&body.parameter);
    for (field, value) in [("/min", body.min), ("/max", body.max)] {
        if value.is_some_and(|v| !(low..=high).contains(&v)) {
            issues.push(
                FieldIssue::new(field, "out_of_range")
                    .with_params(json!({"min": low, "max": high})),
            );
        }
    }
    match (body.min, body.max) {
        (None, None) => issues.push(FieldIssue::new("/min", "required")),
        (Some(min), Some(max)) if min > max => {
            issues.push(FieldIssue::new("/max", "less_than_min"));
        }
        _ => {}
    }
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    done(issues)
}

fn notes(body: &NewQualitySpec) -> Option<&str> {
    body.notes
        .as_deref()
        .map(str::trim)
        .filter(|n| !n.is_empty())
}

// --- rows --------------------------------------------------------------------------------

/// `404` when the recipe is deleted or is not in the workspace. With `lock`, the recipe stays
/// until the end of the transaction, and a release decision of its batches waits
/// (`batches::lock_quality_specs`).
async fn check_recipe(tx: &mut PgConnection, recipe_id: Uuid, lock: bool) -> ApiResult<()> {
    let sql = if lock {
        "SELECT id FROM recipes WHERE id = $1 AND deleted_at IS NULL FOR NO KEY UPDATE"
    } else {
        "SELECT id FROM recipes WHERE id = $1 AND deleted_at IS NULL"
    };
    sqlx::query_scalar::<_, Uuid>(sql)
        .bind(recipe_id)
        .fetch_optional(tx)
        .await?
        .map(|_| ())
        .ok_or_else(not_found)
}

async fn fetch(
    tx: &mut PgConnection,
    recipe_id: Uuid,
    id: Uuid,
    lock: bool,
) -> ApiResult<QualitySpec> {
    sqlx::query_as::<_, SpecRow>(sqlx::AssertSqlSafe(format!(
        "SELECT {COLUMNS} FROM quality_specs \
         WHERE id = $1 AND recipe_id = $2 AND deleted_at IS NULL{}",
        if lock { " FOR UPDATE" } else { "" }
    )))
    .bind(id)
    .bind(recipe_id)
    .fetch_optional(tx)
    .await?
    .and_then(SpecRow::spec)
    .ok_or_else(not_found)
}

/// The trimmed reason. It is necessary when an open batch of the recipe has a current result
/// outside the range: the change can then take a block away from its release.
async fn check_reason(
    tx: &mut PgConnection,
    before: &QualitySpec,
    reason: Option<&str>,
) -> ApiResult<Option<String>> {
    let reason = reason.map(str::trim).filter(|r| !r.is_empty());
    if reason.is_some_and(|r| r.chars().count() > 2000) {
        return Err(issue("/reason", "too_long"));
    }
    if reason.is_none() {
        let results: Vec<(String, f64)> = sqlx::query_as(
            "SELECT b.code, l.value FROM quality_specs q \
             JOIN recipe_versions rv ON rv.workspace_id = q.workspace_id \
                                    AND rv.recipe_id = q.recipe_id \
             JOIN batches b ON b.workspace_id = rv.workspace_id AND b.recipe_version_id = rv.id \
             JOIN lab_results l ON l.workspace_id = b.workspace_id AND l.batch_id = b.id \
                               AND l.parameter = q.parameter \
             WHERE q.id = $1 AND b.deleted_at IS NULL \
               AND b.stage NOT IN ('completed', 'cancelled') \
               AND NOT EXISTS (SELECT 1 FROM lab_results c \
                               WHERE c.workspace_id = l.workspace_id AND c.corrects_id = l.id) \
             ORDER BY b.code",
        )
        .bind(before.id)
        .fetch_all(tx)
        .await?;
        let failed: Vec<&str> = results
            .iter()
            .filter(|(_, v)| quality_outcome(*v, before.min, before.max) == QualityOutcome::Fail)
            .map(|(code, _)| code.as_str())
            .collect();
        if !failed.is_empty() {
            return Err(ApiError::validation(vec![
                FieldIssue::new("/reason", "required").with_params(json!({"batches": failed})),
            ]));
        }
    }
    Ok(reason.map(str::to_owned))
}

async fn audit(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    event: AuditEvent,
    before: Option<&QualitySpec>,
    after: Option<&QualitySpec>,
    reason: Option<String>,
) -> ApiResult<()> {
    db::append_audit(
        tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event,
            record_kind: "quality_spec".to_owned(),
            record_id: before.or(after).map(|s| s.id),
            previous_value: before.map(|s| json!(s)),
            new_value: after.map(|s| json!(s)),
            reason,
        },
    )
    .await?;
    Ok(())
}

fn example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000a",
        "recipe_id": "0192f1c07a3b7000800000000000000b",
        "parameter": "og", "min": 1.048, "max": 1.054, "unit": "sg", "notes": null,
        "updated_at": "2026-12-01T09:00:00Z", "version": 1
    })
}

// --- handlers ----------------------------------------------------------------------------

/// Lists the target ranges of a recipe, by parameter. All ranges are on one page.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recipes/{recipe_id}/quality-specs",
    tag = "batches",
    operation_id = "qualityspec_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("recipe_id" = Uuid, Path, description = "Recipe")
    ),
    responses((status = 200, description = "The target ranges", body = Page<QualitySpec>,
        example = json!({"items": [example()], "next_cursor": null})))
)]
pub async fn qualityspec_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, recipe_id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Page<QualitySpec>>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    check_recipe(&mut tx, recipe_id, false).await?;
    let rows: Vec<SpecRow> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {COLUMNS} FROM quality_specs WHERE recipe_id = $1 AND deleted_at IS NULL"
    )))
    .bind(recipe_id)
    .fetch_all(&mut *tx)
    .await?;
    let mut items: Vec<QualitySpec> = rows.into_iter().filter_map(SpecRow::spec).collect();
    items.sort_by(|a, b| a.parameter.cmp(&b.parameter));
    Ok(Json(Page {
        items,
        next_cursor: None,
    }))
}

/// Adds the target range of a parameter to a recipe. A second range for the same parameter is
/// `409`. The range applies at once to all batches of the recipe.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/recipes/{recipe_id}/quality-specs",
    tag = "batches",
    operation_id = "qualityspec_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("recipe_id" = Uuid, Path, description = "Recipe"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewQualitySpec,
    responses((status = 201, description = "The target range", body = QualitySpec,
        example = json!(example())))
)]
pub async fn qualityspec_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, recipe_id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewQualitySpec>,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check(&body)?;
    let Some(&(_, stored, _)) = QUALITY_PARAMETERS
        .iter()
        .find(|(api, _, _)| *api == body.parameter)
    else {
        return Err(issue("/parameter", "invalid_value"));
    };
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    check_recipe(&mut tx, recipe_id, true).await?;
    sqlx::query(
        "INSERT INTO quality_specs (id, workspace_id, recipe_id, parameter, min_value, max_value, \
             notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)",
    )
    .bind(id)
    .bind(ws)
    .bind(recipe_id)
    .bind(stored)
    .bind(body.min)
    .bind(body.max)
    .bind(notes(&body))
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/parameter", "duplicate"),
        _ => ApiError::from(e),
    })?;
    let row = fetch(&mut tx, recipe_id, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordCreate,
        None,
        Some(&row),
        None,
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/recipes/{recipe_id}/quality-specs/{id}"),
        row.version,
        &row,
    ))
}

/// Changes the limits or the notes of a target range. The parameter does not change. The new
/// range applies at once to all batches of the recipe; recorded release decisions stay. While an
/// open batch has a current result outside the range, a change of a limit needs a `reason`.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/recipes/{recipe_id}/quality-specs/{id}",
    tag = "batches",
    operation_id = "qualityspec_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("recipe_id" = Uuid, Path, description = "Recipe"),
        ("id" = Uuid, Path, description = "Target range"),
        ("If-Match" = String, Header, description = "Version `ETag` of the target range")
    ),
    request_body(content = QualitySpecPatch, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated target range", body = QualitySpec,
        example = json!(example())))
)]
pub async fn qualityspec_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, recipe_id, id)): Path<(Uuid, Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(mut changes): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    check_recipe(&mut tx, recipe_id, true).await?;
    let before = fetch(&mut tx, recipe_id, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    let reason = match changes.as_object_mut().and_then(|c| c.remove("reason")) {
        None | Some(Value::Null) => None,
        Some(Value::String(reason)) => Some(reason),
        Some(_) => return Err(issue("/reason", "invalid_value")),
    };
    let body: NewQualitySpec = patched(&before, &["min", "max", "notes"], &changes)?;
    check(&body)?;
    // The notes alone do not move the limits.
    let reason = if (body.min, body.max) == (before.min, before.max) {
        reason.filter(|r| !r.trim().is_empty())
    } else {
        check_reason(&mut tx, &before, reason.as_deref()).await?
    };
    sqlx::query(
        "UPDATE quality_specs SET min_value = $2, max_value = $3, notes = $4, updated_by = $5 \
         WHERE id = $1",
    )
    .bind(id)
    .bind(body.min)
    .bind(body.max)
    .bind(notes(&body))
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?;
    let row = fetch(&mut tx, recipe_id, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordUpdate,
        Some(&before),
        Some(&row),
        reason,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// Deletes a target range (soft delete). Results of the parameter then have the outcome
/// `unknown` and do not block a release. While an open batch has a current result outside the
/// range, the delete needs a `reason`.
#[utoipa::path(
    delete,
    path = "/v1/workspaces/{workspace_id}/recipes/{recipe_id}/quality-specs/{id}",
    tag = "batches",
    operation_id = "qualityspec_delete",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("recipe_id" = Uuid, Path, description = "Recipe"),
        ("id" = Uuid, Path, description = "Target range"),
        ("reason" = Option<String>, Query, description = "Why the range goes away, for the audit \
            log (up to 2000 characters)"),
        ("If-Match" = String, Header, description = "Version `ETag` of the target range")
    ),
    responses((status = 204, description = "Deleted"))
)]
pub async fn qualityspec_delete(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, recipe_id, id)): Path<(Uuid, Uuid, Uuid)>,
    ApiQuery(query): ApiQuery<QualitySpecDeleteQuery>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    check_recipe(&mut tx, recipe_id, true).await?;
    let before = fetch(&mut tx, recipe_id, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    let reason = check_reason(&mut tx, &before, query.reason.as_deref()).await?;
    sqlx::query("UPDATE quality_specs SET deleted_at = now(), updated_by = $2 WHERE id = $1")
        .bind(id)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordDelete,
        Some(&before),
        None,
        reason,
    )
    .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const SPECS: &str = "/v1/workspaces/{ws}/recipes/{recipe_id}/quality-specs";
    let creates = crate::idempotent(state, Router::new().route(SPECS, post(qualityspec_create)));
    let others = Router::new().route(SPECS, get(qualityspec_list)).route(
        &format!("{SPECS}/{{id}}"),
        patch(qualityspec_update).delete(qualityspec_delete),
    );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use super::{READ_PERMISSION, WRITE_PERMISSION};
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
        PreconditionRequired,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    const UPDATE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        VersionMismatch,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        PreconditionRequired,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    const DELETE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        VersionMismatch,
        ValidationFailed,
        PreconditionRequired,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    const OPTIMISTIC: Option<Concurrency> = Some(Concurrency::Optimistic);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("qualityspec_list", Some(READ_PERMISSION), None, READ),
        file_op("qualityspec_create", Some(WRITE_PERMISSION), None, CREATE),
        file_op(
            "qualityspec_update",
            Some(WRITE_PERMISSION),
            OPTIMISTIC,
            UPDATE,
        ),
        file_op(
            "qualityspec_delete",
            Some(WRITE_PERMISSION),
            OPTIMISTIC,
            DELETE,
        ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        qualityspec_list,
        qualityspec_create,
        qualityspec_update,
        qualityspec_delete
    ),
    components(schemas(QualitySpec, NewQualitySpec, QualitySpecPatch))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "quality_specs",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
