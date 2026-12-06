//! Contract-only API operations that close screen gaps (`SCREEN_ENDPOINT_GAPS.md`).
//!
//! This module holds implementations and contract declarations for screen gaps.

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::get,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState, authenticated,
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, ProblemDetails},
};

/// The stub answer until the server logic exists.
fn not_served<T>() -> ApiResult<Json<T>> {
    Err(ApiError::new(ErrorCode::Unavailable))
}

/// Routes with an implementation for the published contract.
pub fn routes(state: &AppState) -> Router<AppState> {
    authenticated(
        state,
        Router::new().route(
            "/v1/workspaces/{workspace_id}/recipes/{recipe_id}/style-fit",
            get(style_fit_get),
        ),
    )
}

// --- E39: vessel transfer, split and merge -------------------------------------------------

/// What a vessel transfer does.
#[derive(Debug, Clone, Copy, Deserialize, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum VesselTransferKind {
    /// Moves liquid from the source vessel to the target vessel.
    Transfer,
    /// Splits the batch of the source vessel across the source and the target vessel.
    Split,
    /// Merges the liquid of the source vessel into the target vessel.
    Merge,
}

/// Request to move liquid between two vessels.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewVesselTransfer {
    /// Vessel that receives the liquid.
    pub target_vessel_id: Uuid,
    /// Volume that moves, in litres.
    pub volume_l: f64,
    /// Kind of the transfer.
    pub kind: VesselTransferKind,
    /// Batch that the volume belongs to.
    pub batch_id: Option<Uuid>,
    /// When the transfer happened.
    pub occurred_at: DateTime<Utc>,
    /// Free-text note.
    pub note: Option<String>,
}

/// Source vessel after a transfer.
#[derive(Debug, Serialize, ToSchema)]
pub struct VesselTransferSource {
    /// Source vessel.
    pub vessel_id: Uuid,
    /// Volume left in the source vessel, in litres.
    pub remaining_volume_l: f64,
}

/// Target vessel after a transfer.
#[derive(Debug, Serialize, ToSchema)]
pub struct VesselTransferTarget {
    /// Target vessel.
    pub vessel_id: Uuid,
    /// Volume in the target vessel, in litres.
    pub volume_l: f64,
    /// Batches that the target vessel holds.
    pub batch_ids: Vec<Uuid>,
}

/// Result of a vessel transfer.
#[derive(Debug, Serialize, ToSchema)]
pub struct VesselTransfer {
    /// Transfer record.
    pub transfer_id: Uuid,
    /// Source vessel after the transfer.
    pub source: VesselTransferSource,
    /// Target vessel after the transfer.
    pub target: VesselTransferTarget,
}

/// Records a transfer, split or merge of liquid between two vessels.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/vessels/{id}/transfers",
    tag = "settings",
    operation_id = "vessels_transfer",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Source vessel"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewVesselTransfer,
    responses((status = 201, description = "The transfer and both vessels after it", body = VesselTransfer,
        example = json!({"transfer_id": "0192f1c07a3b7000800000000000000e",
            "source": {"vessel_id": "0192f1c07a3b7000800000000000000a", "remaining_volume_l": 5.0},
            "target": {"vessel_id": "0192f1c07a3b7000800000000000000b", "volume_l": 20.0,
                "batch_ids": ["0192f1c07a3b7000800000000000000c"]}}))
    )
)]
pub fn vessels_transfer(
    ApiJson(_body): ApiJson<NewVesselTransfer>,
) -> ApiResult<Json<VesselTransfer>> {
    not_served()
}

// --- E10: onboarding -----------------------------------------------------------------------

/// Progress of the signed-in user through onboarding.
#[derive(Debug, Serialize, ToSchema)]
pub struct Onboarding {
    /// Chosen mode, `home` or `business`.
    pub mode: Option<String>,
    /// Current step.
    pub step: String,
    /// Steps that are done.
    pub completed_steps: Vec<String>,
    /// Workspace that onboarding created.
    pub workspace_id: Option<Uuid>,
    /// Equipment profile that onboarding created.
    pub equipment_id: Option<Uuid>,
}

/// Request to record one onboarding step. A retry of the same step is idempotent.
#[derive(Debug, Deserialize, ToSchema)]
pub struct OnboardingUpdate {
    /// Mode, `home` or `business`.
    pub mode: Option<String>,
    /// Step that this call completes.
    pub step: String,
    /// Name of the workspace to create.
    pub workspace_name: Option<String>,
    /// Answers of the equipment wizard.
    #[schema(value_type = Option<Object>)]
    pub equipment_answers: Option<serde_json::Value>,
}

/// Result of the end of onboarding.
#[derive(Debug, Serialize, ToSchema)]
pub struct OnboardingDone {
    /// Workspace of the user.
    pub workspace_id: Uuid,
}

/// Returns the onboarding progress of the signed-in user.
#[utoipa::path(
    get,
    path = "/v1/me/onboarding",
    tag = "api gaps",
    operation_id = "onboarding_get",
    responses((status = 200, description = "Onboarding progress", body = Onboarding,
        example = json!({"mode": "home", "step": "equipment", "completed_steps": ["mode", "workspace"],
            "workspace_id": "0192f1c07a3b7000800000000000000a", "equipment_id": null}))
    )
)]
pub fn onboarding_get() -> ApiResult<Json<Onboarding>> {
    not_served()
}

/// Records one onboarding step and runs the workspace and equipment logic for it.
#[utoipa::path(
    put,
    path = "/v1/me/onboarding",
    tag = "api gaps",
    operation_id = "onboarding_update",
    request_body = OnboardingUpdate,
    responses((status = 200, description = "Onboarding progress after the step", body = Onboarding,
        example = json!({"mode": "home", "step": "equipment", "completed_steps": ["mode", "workspace"],
            "workspace_id": "0192f1c07a3b7000800000000000000a", "equipment_id": null}))
    )
)]
pub fn onboarding_update(ApiJson(_body): ApiJson<OnboardingUpdate>) -> ApiResult<Json<Onboarding>> {
    not_served()
}

/// Ends onboarding and returns the workspace.
#[utoipa::path(
    post,
    path = "/v1/me/onboarding/complete",
    tag = "api gaps",
    operation_id = "onboarding_complete",
    responses((status = 200, description = "The workspace of the user", body = OnboardingDone,
        example = json!({"workspace_id": "0192f1c07a3b7000800000000000000a"}))
    )
)]
pub fn onboarding_complete() -> ApiResult<Json<OnboardingDone>> {
    not_served()
}

// --- E38: style fit ------------------------------------------------------------------------

/// Query of the style fit.
#[derive(Debug, Deserialize, ToSchema)]
pub struct StyleFitQuery {
    /// Style to compare with.
    pub style_id: Uuid,
}

/// One metric of the recipe against the range of the style.
#[derive(Debug, Serialize, ToSchema)]
pub struct StyleFitMetric {
    /// `og`, `fg`, `abv`, `ibu` or `srm`.
    pub key: String,
    /// Value from the stored engine results.
    pub value: f64,
    /// Lower bound of the style.
    pub min: f64,
    /// Upper bound of the style.
    pub max: f64,
    /// `below`, `within` or `above`.
    pub status: String,
}

/// How a recipe version fits a style.
#[derive(Debug, Serialize, ToSchema)]
pub struct StyleFit {
    /// Style that was compared.
    pub style_id: Uuid,
    /// Recipe version that was compared.
    pub recipe_version_id: Uuid,
    /// One row per metric with a stored value and both style bounds.
    pub metrics: Vec<StyleFitMetric>,
    /// Number of metrics with status `within`.
    pub overall_within_count: u32,
}

/// Compares the stored results of a recipe with the ranges of a style.
/// Uses the published version, or the draft if there is no published version.
/// A missing stored calculation returns `404`.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recipes/{recipe_id}/style-fit",
    tag = "api gaps",
    operation_id = "style_fit_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("recipe_id" = Uuid, Path, description = "Recipe"),
        ("style_id" = Uuid, Query, description = "Style to compare with")
    ),
    responses((status = 200, description = "Fit per metric", body = StyleFit,
        example = json!({"style_id": "0192f1c07a3b7000800000000000000a",
            "recipe_version_id": "0192f1c07a3b7000800000000000000b",
            "metrics": [{"key": "og", "value": 1.062, "min": 1.056, "max": 1.075, "status": "within"}],
            "overall_within_count": 1}))
    )
)]
pub async fn style_fit_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((workspace_id, recipe_id)): Path<(Uuid, Uuid)>,
    ApiQuery(query): ApiQuery<StyleFitQuery>,
) -> ApiResult<Json<StyleFit>> {
    ctx.require("recipe.view")?;
    let mut tx = ctx.begin(&state.db).await?;
    let data: StyleFitData = sqlx::query_as(
        "SELECT v.id AS recipe_version_id, v.calc_summary,
                s.og_min_sg, s.og_max_sg, s.fg_min_sg, s.fg_max_sg,
                s.abv_min_pct, s.abv_max_pct, s.ibu_min, s.ibu_max, s.srm_min, s.srm_max
         FROM recipes r
         JOIN recipe_versions v ON v.id = COALESCE(r.approved_version_id, r.draft_version_id)
              AND v.workspace_id = r.workspace_id AND v.recipe_id = r.id
         JOIN styles s ON s.id = $3 AND s.deleted_at IS NULL
              AND (s.workspace_id IS NULL OR s.workspace_id = r.workspace_id)
         WHERE r.id = $1 AND r.workspace_id = $2 AND r.deleted_at IS NULL
           AND v.deleted_at IS NULL AND jsonb_typeof(v.calc_summary) = 'object'",
    )
    .bind(recipe_id)
    .bind(workspace_id)
    .bind(query.style_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::new(ErrorCode::NotFound))?;
    let metrics = [
        ("og", "og_sg", data.og_min_sg, data.og_max_sg),
        ("fg", "fg_sg", data.fg_min_sg, data.fg_max_sg),
        ("abv", "abv_pct", data.abv_min_pct, data.abv_max_pct),
        ("ibu", "ibu", data.ibu_min, data.ibu_max),
        ("srm", "color_srm", data.srm_min, data.srm_max),
    ]
    .into_iter()
    .filter_map(|(key, field, min, max)| {
        Some(style_fit_metric(
            key,
            data.calc_summary.get(field)?.as_f64()?,
            min?,
            max?,
        ))
    })
    .collect::<Vec<_>>();
    let overall_within_count = metrics.iter().map(|m| u32::from(m.status == "within")).sum();
    Ok(Json(StyleFit {
        style_id: query.style_id,
        recipe_version_id: data.recipe_version_id,
        metrics,
        overall_within_count,
    }))
}

#[derive(sqlx::FromRow)]
struct StyleFitData {
    recipe_version_id: Uuid,
    calc_summary: serde_json::Value,
    og_min_sg: Option<f64>,
    og_max_sg: Option<f64>,
    fg_min_sg: Option<f64>,
    fg_max_sg: Option<f64>,
    abv_min_pct: Option<f64>,
    abv_max_pct: Option<f64>,
    ibu_min: Option<f64>,
    ibu_max: Option<f64>,
    srm_min: Option<f64>,
    srm_max: Option<f64>,
}

fn style_fit_metric(key: &str, value: f64, min: f64, max: f64) -> StyleFitMetric {
    let status = if value < min {
        "below"
    } else if value > max {
        "above"
    } else {
        "within"
    };
    StyleFitMetric {
        key: key.to_owned(),
        value,
        min,
        max,
        status: status.to_owned(),
    }
}

// --- E42: audit log ------------------------------------------------------------------------

/// Query of the audit list.
#[derive(Debug, Deserialize, ToSchema)]
pub struct AuditListQuery {
    /// Only entries of this actor.
    pub actor_id: Option<Uuid>,
    /// Only entries of this action.
    pub action: Option<String>,
    /// Only entries about this resource type.
    pub resource_type: Option<String>,
    /// Only entries about this resource.
    pub resource_id: Option<Uuid>,
    /// Only entries at or after this time.
    pub from: Option<DateTime<Utc>>,
    /// Only entries before this time.
    pub to: Option<DateTime<Utc>>,
    /// Cursor of the previous page.
    pub cursor: Option<String>,
    /// Page size.
    pub limit: Option<u32>,
}

/// Person who did an audited action.
#[derive(Debug, Serialize, ToSchema)]
pub struct AuditActor {
    /// Actor.
    pub id: Uuid,
    /// Name to show.
    pub display_name: String,
}

/// One audit entry. It never holds secrets, tokens or step-up data.
#[derive(Debug, Serialize, ToSchema)]
pub struct AuditEntry {
    /// Entry.
    pub id: Uuid,
    /// When the action happened.
    pub occurred_at: DateTime<Utc>,
    /// Who did it.
    pub actor: AuditActor,
    /// What was done.
    pub action: String,
    /// Type of the resource.
    pub resource_type: String,
    /// Resource.
    pub resource_id: Uuid,
    /// Short text for the screen.
    pub summary: String,
    /// Request that caused the action.
    pub request_id: String,
}

/// A page of audit entries.
#[derive(Debug, Serialize, ToSchema)]
pub struct AuditEntryList {
    /// Entries, newest first.
    pub items: Vec<AuditEntry>,
    /// Cursor of the next page; `null` on the last page.
    pub next_cursor: Option<String>,
}

/// Lists the audit entries of the workspace. The list is read-only.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/audit-entries",
    tag = "api gaps",
    operation_id = "audit_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("actor_id" = Option<Uuid>, Query, description = "Only entries of this actor"),
        ("action" = Option<String>, Query, description = "Only entries of this action"),
        ("resource_type" = Option<String>, Query, description = "Only entries about this resource type"),
        ("resource_id" = Option<Uuid>, Query, description = "Only entries about this resource"),
        ("from" = Option<DateTime<Utc>>, Query, description = "Only entries at or after this time"),
        ("to" = Option<DateTime<Utc>>, Query, description = "Only entries before this time"),
        ("cursor" = Option<String>, Query, description = "Cursor of the previous page"),
        ("limit" = Option<u32>, Query, description = "Page size", minimum = 1, maximum = 200)
    ),
    responses((status = 200, description = "A page of audit entries", body = AuditEntryList,
        example = json!({"items": [{"id": "0192f1c07a3b7000800000000000000e",
            "occurred_at": "2026-12-01T10:00:00Z",
            "actor": {"id": "0192f1c07a3b7000800000000000000a", "display_name": "Ada"},
            "action": "recipe.approve", "resource_type": "recipe",
            "resource_id": "0192f1c07a3b7000800000000000000b", "summary": "Recipe approved",
            "request_id": "0192f1c07a3b7000800000000000000c"}], "next_cursor": null}))
    )
)]
pub fn audit_list(ApiQuery(_query): ApiQuery<AuditListQuery>) -> ApiResult<Json<AuditEntryList>> {
    not_served()
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, Internal, MalformedRequest, NotFound, PayloadTooLarge, RateLimited,
        Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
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
    #[allow(dead_code)]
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
    #[allow(dead_code)]
    const CREATE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        ErrorCode::IdempotencyInProgress,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        ErrorCode::IdempotencyMismatch,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op(
            "vessels_transfer",
            Some("batch.record"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op("onboarding_get", None, None, READ),
        file_op("onboarding_update", None, None, WRITE),
        file_op("onboarding_complete", None, None, WRITE),
        file_op("style_fit_get", Some("recipe.view"), None, READ),
        file_op("audit_list", Some("workspace.manage"), None, READ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(vessels_transfer, onboarding_get, onboarding_update, onboarding_complete, style_fit_get, audit_list),
    components(schemas(NewVesselTransfer, VesselTransfer, VesselTransferSource, VesselTransferTarget, VesselTransferKind, Onboarding, OnboardingUpdate, OnboardingDone, StyleFit, StyleFitMetric, AuditEntryList, AuditEntry, AuditActor, ProblemDetails)),
    tags((name = "api gaps", description = "Contract-only operations for screen gaps"))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "api_gaps",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
