//! Calibration suggestion of an equipment profile, read by equipment (#1971) or by one of its
//! batches (#1965) (plan, calibration assistant).
//!
//! The server takes the last completed batches of the equipment and sends them to
//! the engine (`RecipeService.CalibrateEfficiency`). The API does not calculate. The read
//! changes nothing; the client accepts with `equipment_update` and `If-Match`.
//!
//! A batch counts when it is completed, is not part of a tank merge, has an all-grain or partial
//! mash recipe, has a gravity and a volume, and has no fermentable outside its recipe. A batch
//! with a target volume other than that of the recipe version also needs an actual amount for
//! each fermentable line, because the planned amounts are for the version volume. The measured OG
//! and volume are those of the batch summary. A recorded actual fermentable amount replaces the
//! planned one.

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::get,
};
use serde::Serialize;
use serde_json::{Value, json};
use sqlx::PgConnection;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    batches::READ_PERMISSION,
    context::RequestContext,
    engine::{CalcScope, proto},
    error::{ApiError, ApiResult, ErrorCode},
    library::workspace,
    recipes::{build_request, version_json, with_workspace_options},
};

/// Batches of one suggestion (owner decision K41).
const BATCHES: i64 = 3;

/// The calibration suggestion of an equipment profile.
#[derive(Debug, Serialize, ToSchema)]
pub struct CalibrationSuggestion {
    /// Equipment; `null` when the batch of the request has none.
    pub equipment_id: Option<Uuid>,
    /// Version of the equipment, for `If-Match` of `equipment_update`.
    pub equipment_version: Option<i64>,
    /// Efficiency of the equipment now, percent.
    pub current_efficiency_pct: Option<f64>,
    /// New efficiency, percent; `null` when no suggestion is possible.
    pub suggested_efficiency_pct: Option<f64>,
    /// Completed batches with measurements that were used (0 to 3).
    pub batches_used: i64,
    /// True when `suggested_efficiency_pct` is set.
    pub can_suggest: bool,
    /// Why no suggestion is possible: `no_equipment`, `split_efficiency` (the profile uses
    /// conversion and lauter efficiency), `not_enough_batches`, `inconsistent_batches` or
    /// `no_consistent_difference`; `null` with a suggestion.
    pub reason: Option<String>,
    /// Engine version; `null` without an engine call.
    pub engine_version: Option<String>,
}

impl CalibrationSuggestion {
    fn none(reason: &str) -> Self {
        Self {
            equipment_id: None,
            equipment_version: None,
            current_efficiency_pct: None,
            suggested_efficiency_pct: None,
            batches_used: 0,
            can_suggest: false,
            reason: Some(reason.to_owned()),
            engine_version: None,
        }
    }
}

#[derive(sqlx::FromRow)]
struct EquipmentRow {
    id: Uuid,
    version: i64,
    efficiency_pct: f64,
    split: bool,
}

#[derive(sqlx::FromRow)]
struct BatchRow {
    id: Uuid,
    recipe_version_id: Uuid,
    og_sg: f64,
    volume_l: f64,
}

const BATCH_SQL: &str = "SELECT b.id, b.recipe_version_id, og.value AS og_sg, \
        COALESCE(b.actual_volume_l, vol.value) AS volume_l \
    FROM batches b \
    JOIN recipe_versions rv ON rv.id = b.recipe_version_id \
        AND rv.kind IN ('all_grain', 'partial_mash') \
    JOIN LATERAL (SELECT value FROM measurements WHERE batch_id = b.id AND kind = 'sg' \
        ORDER BY measured_at, id LIMIT 1) og ON true \
    LEFT JOIN LATERAL (SELECT value FROM measurements WHERE batch_id = b.id AND kind = 'volume_l' \
        ORDER BY measured_at DESC, id DESC LIMIT 1) vol ON true \
    WHERE b.equipment_id = $1 AND b.stage = 'completed' AND b.deleted_at IS NULL \
        AND b.merged_into_batch_id IS NULL \
        AND NOT EXISTS (SELECT 1 FROM batches m WHERE m.merged_into_batch_id = b.id) \
        AND og.value > 0 AND COALESCE(b.actual_volume_l, vol.value) > 0 \
        AND NOT (b.target_volume_l IS NOT NULL \
            AND abs(b.target_volume_l - rv.batch_volume_l) > 0.001 \
            AND EXISTS (SELECT 1 FROM recipe_fermentables f \
                WHERE f.recipe_version_id = rv.id AND f.deleted_at IS NULL \
                    AND NOT EXISTS (SELECT 1 FROM batch_ingredient_actuals a \
                        WHERE a.batch_id = b.id AND a.line_id = f.id AND a.deleted_at IS NULL))) \
        AND NOT EXISTS (SELECT 1 FROM batch_ingredient_actuals a \
            LEFT JOIN ingredients i ON i.id = a.substitute_ingredient_id \
            WHERE a.batch_id = b.id AND a.deleted_at IS NULL AND CASE \
                WHEN a.line_id IS NULL THEN i.id IS NULL OR i.kind = 'fermentable' \
                ELSE a.line_kind = 'fermentable' AND a.substitute_ingredient_id IS NOT NULL END) \
    ORDER BY b.completed_at DESC NULLS LAST, b.id DESC LIMIT $2";

/// The recipe of a batch for the engine: the version with the actual fermentable amounts.
async fn batch_recipe(
    tx: &mut PgConnection,
    ws: Uuid,
    batch: &BatchRow,
) -> ApiResult<proto::CalculateRecipeRequest> {
    let mut version = version_json(tx, batch.recipe_version_id).await?;
    let actuals: Vec<(Uuid, f64)> = sqlx::query_as(
        "SELECT line_id, actual_amount_kg FROM batch_ingredient_actuals \
         WHERE batch_id = $1 AND line_kind = 'fermentable' AND line_id IS NOT NULL \
           AND deleted_at IS NULL",
    )
    .bind(batch.id)
    .fetch_all(&mut *tx)
    .await?;
    let lines = version
        .get_mut("fermentables")
        .and_then(Value::as_array_mut);
    for line in lines.into_iter().flatten() {
        let id = line
            .get("id")
            .and_then(Value::as_str)
            .and_then(|s| Uuid::parse_str(s).ok());
        if let Some((_, kg)) = actuals.iter().find(|(a, _)| Some(*a) == id) {
            line["amount_kg"] = json!(kg);
        }
    }
    let (version, _) = with_workspace_options(tx, ws, &version).await?;
    Ok(build_request(&version))
}

const fn reason_of(outcome: proto::CalibrationOutcome) -> Option<&'static str> {
    use proto::CalibrationOutcome as O;
    match outcome {
        O::Suggested => None,
        O::InconsistentBatches => Some("inconsistent_batches"),
        O::NoConsistentDifference => Some("no_consistent_difference"),
        O::NotEnoughBatches | O::Unspecified => Some("not_enough_batches"),
    }
}

/// Reads the calibration suggestion for the equipment of a batch, from the last 3 completed
/// batches of that equipment. Less data gives `can_suggest` false with a reason, not an error.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/calibration-suggestion",
    tag = "batches",
    operation_id = "batch_calibration_suggestion",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch")
    ),
    responses((status = 200, description = "The suggestion", body = CalibrationSuggestion,
        example = json!({"equipment_id": "0192f1c07a3b7000800000000000000d",
            "equipment_version": 3, "current_efficiency_pct": 72.0,
            "suggested_efficiency_pct": 68.4, "batches_used": 3, "can_suggest": true,
            "reason": null, "engine_version": "0.1.0"})))
)]
pub async fn batch_calibration_suggestion(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<CalibrationSuggestion>> {
    ctx.require(READ_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let equipment_id: Option<Uuid> =
        sqlx::query_scalar("SELECT equipment_id FROM batches WHERE id = $1 AND deleted_at IS NULL")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(|| ApiError::new(ErrorCode::NotFound))?;
    suggest(&state, &ctx, ws, tx, equipment_id).await.map(Json)
}

/// Reads the calibration suggestion of an equipment profile, from its last 3 completed batches.
/// Less data gives `can_suggest` false with a reason, not an error.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/equipment/{id}/calibration-suggestion",
    tag = "batches",
    operation_id = "equipment_calibration_suggestion",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Equipment")
    ),
    responses((status = 200, description = "The suggestion", body = CalibrationSuggestion,
        example = json!({"equipment_id": "0192f1c07a3b7000800000000000000d",
            "equipment_version": 3, "current_efficiency_pct": 72.0,
            "suggested_efficiency_pct": 68.4, "batches_used": 3, "can_suggest": true,
            "reason": null, "engine_version": "0.1.0"})))
)]
pub async fn equipment_calibration_suggestion(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<CalibrationSuggestion>> {
    ctx.require(READ_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let found: Uuid = sqlx::query_scalar(
        "SELECT id FROM equipment WHERE id = $1 AND workspace_id = $2 AND deleted_at IS NULL",
    )
    .bind(id)
    .bind(ws)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| ApiError::new(ErrorCode::NotFound))?;
    suggest(&state, &ctx, ws, tx, Some(found)).await.map(Json)
}

/// The suggestion of an equipment profile; `None` and a deleted profile give `no_equipment`.
async fn suggest(
    state: &AppState,
    ctx: &RequestContext,
    ws: Uuid,
    mut tx: sqlx::Transaction<'static, sqlx::Postgres>,
    equipment_id: Option<Uuid>,
) -> ApiResult<CalibrationSuggestion> {
    let equipment: Option<EquipmentRow> = sqlx::query_as(
        "SELECT id, version, efficiency_pct, \
             conversion_efficiency_pct IS NOT NULL AND lauter_efficiency_pct IS NOT NULL AS split \
         FROM equipment WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(equipment_id)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(equipment) = equipment else {
        return Ok(CalibrationSuggestion::none("no_equipment"));
    };
    let mut answer = CalibrationSuggestion {
        equipment_id: Some(equipment.id),
        equipment_version: Some(equipment.version),
        current_efficiency_pct: Some(equipment.efficiency_pct),
        ..CalibrationSuggestion::none("split_efficiency")
    };
    // The recipe calculation ignores `efficiency_pct` of a split profile.
    if equipment.split {
        return Ok(answer);
    }
    let rows: Vec<BatchRow> = sqlx::query_as(BATCH_SQL)
        .bind(equipment.id)
        .bind(BATCHES)
        .fetch_all(&mut *tx)
        .await?;
    let mut batches = Vec::new();
    for row in &rows {
        batches.push(proto::MeasuredBatch {
            recipe: Some(batch_recipe(&mut tx, ws, row).await?),
            og_sg: row.og_sg,
            volume_l: row.volume_l,
        });
    }
    answer.batches_used = i64::try_from(batches.len()).unwrap_or_default();
    answer.reason = Some("not_enough_batches".to_owned());
    if answer.batches_used == BATCHES {
        let done = state
            .engine
            .calculate(
                &mut tx,
                &CalcScope::new(ws, Some(ctx.identity.user_id)),
                "equipment_calibration",
                proto::CalibrateEfficiencyRequest {
                    batches,
                    current_efficiency_pct: equipment.efficiency_pct,
                },
                |ch, r| async move {
                    proto::recipe_service_client::RecipeServiceClient::new(ch)
                        .calibrate_efficiency(r)
                        .await
                },
            )
            .await?;
        answer.suggested_efficiency_pct = done.output.suggested_efficiency_pct;
        answer.can_suggest = done.output.suggested_efficiency_pct.is_some();
        answer.reason = reason_of(done.output.outcome()).map(str::to_owned);
        answer.engine_version = Some(done.engine_version);
    }
    tx.commit().await?;
    Ok(answer)
}

fn routes(state: &AppState) -> Router<AppState> {
    crate::authenticated(
        state,
        Router::new()
            .route(
                "/v1/workspaces/{ws}/batches/{id}/calibration-suggestion",
                get(batch_calibration_suggestion),
            )
            .route(
                "/v1/workspaces/{ws}/equipment/{id}/calibration-suggestion",
                get(equipment_calibration_suggestion),
            ),
    )
}

// --- registry entry ----------------------------------------------------------------------

/// Operation specs of this module (rows for `crate::openapi`).
mod spec {
    use crate::error::ErrorCode::{
        self, CalculationFailed, Forbidden, Internal, NotFound, RateLimited, Unauthenticated,
        Unavailable, UpgradeRequired, ValidationFailed,
    };
    use crate::openapi::{OperationSpec, file_op};

    const CALC: &[ErrorCode] = &[
        Unauthenticated,
        Forbidden,
        NotFound,
        ValidationFailed,
        CalculationFailed,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op(
            "batch_calibration_suggestion",
            Some(super::READ_PERMISSION),
            None,
            CALC,
        ),
        file_op(
            "equipment_calibration_suggestion",
            Some(super::READ_PERMISSION),
            None,
            CALC,
        ),
    ];
}

#[derive(utoipa::OpenApi)]
#[openapi(paths(batch_calibration_suggestion, equipment_calibration_suggestion))]
struct ModuleDoc;

/// The registry entry of this module (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "calibration",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
