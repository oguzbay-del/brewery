//! Batches (T2.22, ADR-0007 section 3 "Parti ve demleme günü").
//!
//! A batch starts from an `approved` or `released` recipe version (also in Home mode). The
//! database trigger `batches_check_version` also refuses a version that is not published. The server writes the steps of the brew day from the
//! recipe. The client records the actual amounts, the step times and the measurements. A
//! measurement carries a client UUID: the same measurement sent two times gives one record.
//! A measurement may name a brew day package (`brew_day.rs`); the server then checks the package.
//!
//! TODO: the actual ABV comes from an `abv_pct` measurement. Calculate it from OG and FG with the
//! engine when the engine has an ABV call for measured values.

#![allow(
    clippy::too_many_lines,
    clippy::cast_possible_truncation,
    clippy::cast_precision_loss
)]

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post, put},
};
use chrono::{DateTime, Duration, NaiveDate, Utc};
use notifier::alert::Condition;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    brew_day::{
        PackageProblem, check_package, conditioning_days, day_start, fermentation_days, plan_steps,
        schedule,
    },
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    dashboard_views::require_business,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue, MergePatch},
    library::{created_response, id_cursor, issue, merge, not_found, paging, workspace},
    notifications,
    pagination::{DEFAULT_LIMIT, ListParams, Page},
    recipe_org::conflict,
    recipes::version_json,
    trade_master::audit,
};

/// Permission that plans batches.
pub const PLAN_PERMISSION: &str = "batch.plan";
/// Permission that records brewing data.
pub const RECORD_PERMISSION: &str = "batch.record";
/// Permission to correct a completed batch.
const CORRECT_CLOSED_PERMISSION: &str = "batch.correct_closed";
/// Longest reason of a correction, in characters.
const CORRECTION_REASON_MAX: usize = 500;

/// Longest tasting note, in characters.
const TASTING_NOTE_MAX: usize = 4000;
/// Permission that reads batches.
pub const READ_PERMISSION: &str = "recipe.view";
/// Write permission of yeast harvests (`batch.edit` is not in the permission set).
const YEAST_HARVEST_WRITE_PERMISSION: &str = "recipe.edit";

const STAGES: &[&str] = &[
    "planned",
    "brewing",
    "fermenting",
    "conditioning",
    "packaging",
    "completed",
    "cancelled",
];
const LINE_KINDS: &[&str] = &["fermentable", "hop", "yeast", "misc", "water_addition"];
/// A deviation of an actual amount from this share of the plan (percent) opens a deviation record.
const DEVIATION_LIMIT_PCT: f64 = 5.0;

// --- representations ----------------------------------------------------------------------

/// A batch.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Batch {
    /// Identifier.
    pub id: Uuid,
    /// Number for people, unique in the workspace (`B-0001`).
    pub code: String,
    /// Name.
    pub name: String,
    /// The recipe version of the batch (published, immutable).
    pub recipe_version_id: Uuid,
    /// The recipe.
    pub recipe_id: Uuid,
    /// Number of the recipe version.
    pub recipe_version_number: i32,
    /// Equipment.
    pub equipment_id: Option<Uuid>,
    /// `planned`, `brewing`, `fermenting`, `conditioning`, `packaging`, `completed`, `cancelled`.
    pub stage: String,
    /// Planned brew day.
    pub planned_date: Option<NaiveDate>,
    /// Brewing started at.
    pub started_at: Option<DateTime<Utc>>,
    /// Completed or cancelled at.
    pub completed_at: Option<DateTime<Utc>>,
    /// The batch that took the last volume of this batch in a tank merge. Set only on a
    /// `completed` batch that closed as merged.
    pub merged_into_batch_id: Option<Uuid>,
    /// Target volume, L.
    pub target_volume_l: Option<f64>,
    /// Actual volume, L.
    pub actual_volume_l: Option<f64>,
    /// Engine version of the recipe calculation.
    pub engine_version: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// Tasting note of the batch (free text, at most 4000 characters).
    pub tasting_note: Option<String>,
    /// The batch is on hold: an open deviation waits for a decision. The stage stays the stage
    /// before the hold and does not change until the decision.
    #[schema(required = false)]
    pub on_hold: bool,
    /// Created at.
    pub created_at: DateTime<Utc>,
    /// Updated at.
    pub updated_at: DateTime<Utc>,
    /// Deleted at (soft delete).
    pub deleted_at: Option<DateTime<Utc>>,
    /// Record version (`ETag`).
    pub version: i64,
}

const BATCH_COLUMNS: &str = "b.id, b.code, b.name, b.recipe_version_id, rv.recipe_id, \
    rv.number AS recipe_version_number, b.equipment_id, b.stage, b.planned_date, b.started_at, \
    b.completed_at, b.merged_into_batch_id, b.target_volume_l, b.actual_volume_l, \
    b.engine_version, b.notes, \
    b.tasting_note, EXISTS (SELECT 1 FROM deviations d WHERE d.workspace_id = b.workspace_id \
        AND d.batch_id = b.id AND d.holds_batch AND d.status = 'open' \
        AND d.deleted_at IS NULL) AS on_hold, \
    b.created_at, b.updated_at, b.deleted_at, b.version";

const BATCH_FROM: &str = "batches b JOIN recipe_versions rv \
    ON rv.workspace_id = b.workspace_id AND rv.id = b.recipe_version_id";

/// A step of the brew day.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct BatchStep {
    /// Identifier.
    pub id: Uuid,
    /// The batch.
    pub batch_id: Uuid,
    /// Position in the batch.
    pub position: i32,
    /// Position in the plan of the recipe; null for a step that was added to the batch.
    pub plan_position: Option<i32>,
    /// `prepare`, `mash_step`, `boil`, `cool`, `pitch`, `ferment`, `package`, or `custom` for a
    /// step that was added to the batch.
    pub kind: String,
    /// Name.
    pub name: String,
    /// Planned start.
    pub planned_start_at: Option<DateTime<Utc>>,
    /// Planned end.
    pub planned_end_at: Option<DateTime<Utc>>,
    /// Planned duration of an added step, minutes.
    pub planned_duration_min: Option<f64>,
    /// Actual start.
    pub actual_start_at: Option<DateTime<Utc>>,
    /// Actual end.
    pub actual_end_at: Option<DateTime<Utc>>,
    /// `pending`, `running`, `done`, `skipped`.
    pub status: String,
    /// `timer`, `manual`, `paper`.
    pub input_source: Option<String>,
    /// Record version (`ETag`).
    pub version: i64,
}

pub(crate) const STEP_COLUMNS: &str = "id, batch_id, position, plan_position, kind, name, \
    planned_start_at, planned_end_at, planned_duration_min, actual_start_at, actual_end_at, status, input_source, version";

#[derive(Debug, Deserialize)]
pub struct TodayQuery {
    /// Production date in the workspace calendar.
    pub date: NaiveDate,
}

/// One open production step for the selected day.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct TodayItem {
    /// Step identifier.
    pub id: Uuid,
    /// Batch identifier.
    pub batch_id: Uuid,
    /// Human-readable batch code.
    pub batch_code: String,
    /// Batch name.
    pub batch_name: String,
    /// Batch stage.
    pub batch_stage: String,
    /// Position in the batch.
    pub position: i32,
    /// Step kind.
    pub kind: String,
    /// Step name.
    pub name: String,
    /// Planned start.
    pub planned_start_at: Option<DateTime<Utc>>,
    /// Planned end.
    pub planned_end_at: Option<DateTime<Utc>>,
    /// `pending` or `running`.
    pub status: String,
}

/// Open production steps for a selected day.
#[derive(Debug, Serialize, ToSchema)]
pub struct Today {
    /// Selected production date.
    pub date: NaiveDate,
    /// Open production steps.
    pub items: Vec<TodayItem>,
}

/// An actual amount of an ingredient line, with the plan and the deviation.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Actual {
    /// Identifier.
    pub id: Uuid,
    /// `fermentable`, `hop`, `yeast`, `misc`, `water_addition` (empty for an unplanned ingredient).
    pub line_kind: Option<String>,
    /// The recipe line.
    pub line_id: Option<Uuid>,
    /// Name of the recipe line.
    pub line_name: Option<String>,
    /// Ingredient that replaces the line, or an unplanned ingredient.
    pub substitute_ingredient_id: Option<Uuid>,
    /// Planned amount of the line (kg; L for a liquid misc).
    pub planned_amount_kg: Option<f64>,
    /// Actual amount.
    pub actual_amount_kg: f64,
    /// Actual minus plan.
    pub deviation_kg: Option<f64>,
    /// Deviation in percent of the plan.
    pub deviation_pct: Option<f64>,
    /// Notes.
    pub notes: Option<String>,
    /// Updated at.
    pub updated_at: DateTime<Utc>,
    /// Record version (`ETag`).
    pub version: i64,
}

#[derive(FromRow)]
struct ActualRow {
    id: Uuid,
    line_kind: Option<String>,
    line_id: Option<Uuid>,
    line_name: Option<String>,
    substitute_ingredient_id: Option<Uuid>,
    planned_amount_kg: Option<f64>,
    actual_amount_kg: f64,
    notes: Option<String>,
    updated_at: DateTime<Utc>,
    version: i64,
}

impl From<ActualRow> for Actual {
    fn from(r: ActualRow) -> Self {
        let deviation_kg = r.planned_amount_kg.map(|p| r.actual_amount_kg - p);
        let deviation_pct = match (deviation_kg, r.planned_amount_kg) {
            (Some(d), Some(p)) if p > 0.0 => Some(d / p * 100.0),
            _ => None,
        };
        Self {
            id: r.id,
            line_kind: r.line_kind,
            line_id: r.line_id,
            line_name: r.line_name,
            substitute_ingredient_id: r.substitute_ingredient_id,
            planned_amount_kg: r.planned_amount_kg,
            actual_amount_kg: r.actual_amount_kg,
            deviation_kg,
            deviation_pct,
            notes: r.notes,
            updated_at: r.updated_at,
            version: r.version,
        }
    }
}

const ACTUAL_SQL: &str = "SELECT a.id, a.line_kind, a.line_id, p.name AS line_name, \
    a.substitute_ingredient_id, p.planned AS planned_amount_kg, a.actual_amount_kg, a.notes, \
    a.updated_at, a.version \
    FROM batch_ingredient_actuals a \
    LEFT JOIN LATERAL ( \
        SELECT name, amount_kg AS planned FROM recipe_fermentables WHERE a.line_kind = 'fermentable' AND id = a.line_id \
        UNION ALL SELECT name, amount_kg FROM recipe_hops WHERE a.line_kind = 'hop' AND id = a.line_id \
        UNION ALL SELECT name, amount_kg FROM recipe_yeasts WHERE a.line_kind = 'yeast' AND id = a.line_id \
        UNION ALL SELECT name, amount FROM recipe_miscs WHERE a.line_kind = 'misc' AND id = a.line_id \
        UNION ALL SELECT agent, amount_kg FROM recipe_water_additions WHERE a.line_kind = 'water_addition' AND id = a.line_id \
    ) p ON true \
    WHERE a.batch_id = $1 AND a.deleted_at IS NULL";

/// A measurement.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Measurement {
    /// Client UUID.
    pub id: Uuid,
    /// The batch.
    pub batch_id: Uuid,
    /// `sg`, `temp_c`, `ph`, `pressure_bar`, `volume_l`, `abv_pct`, `battery_v`, `signal_dbm`.
    pub kind: String,
    /// Value in SI units (SG as specific gravity, temperature in degrees C).
    pub value: f64,
    /// Measured at.
    pub measured_at: DateTime<Utc>,
    /// `manual`, `paper` or `device`.
    pub source: String,
    /// The brew day package of the client.
    pub package_id: Option<Uuid>,
}

/// One measurement of a request.
#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewMeasurement {
    /// Client UUID. The same ID with the same data is stored once.
    pub id: Uuid,
    /// `sg`, `temp_c`, `ph`, `pressure_bar`, `volume_l`, `abv_pct`.
    pub kind: String,
    /// Value in SI units.
    pub value: f64,
    /// Measured at (RFC 3339).
    pub measured_at: DateTime<Utc>,
    /// `manual` (default) or `paper`.
    pub source: Option<String>,
    /// Brew day package that the client works from.
    pub package_id: Option<Uuid>,
}

/// Body of a measurement request.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewMeasurements {
    /// One to 100 measurements.
    pub items: Vec<NewMeasurement>,
}

/// Body of a batch create.
#[derive(Debug, Default, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewBatch {
    /// An `approved` or `released` version.
    pub recipe_version_id: Uuid,
    /// Name.
    pub name: Option<String>,
    /// Brew day.
    pub planned_date: Option<NaiveDate>,
    /// The day the beer is ready. The server plans backward and sets `planned_date`.
    pub ready_date: Option<NaiveDate>,
    /// Target volume, L (default: the batch volume of the recipe).
    pub target_volume_l: Option<f64>,
    /// Equipment.
    pub equipment_id: Option<Uuid>,
    /// Notes.
    pub notes: Option<String>,
}

/// Merge patch of a batch.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct BatchPatch {
    /// Name.
    pub name: Option<String>,
    /// Brew day.
    pub planned_date: Option<NaiveDate>,
    /// Target volume, L.
    pub target_volume_l: Option<f64>,
    /// Actual volume, L.
    pub actual_volume_l: Option<f64>,
    /// Equipment.
    pub equipment_id: Option<Uuid>,
    /// Notes.
    pub notes: Option<String>,
    /// Tasting note (at most 4000 characters; `null` clears it). `batch.plan` or `batch.record`
    /// may write it alone.
    pub tasting_note: Option<String>,
}

/// Body of a stage transition.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct Transition {
    /// The next stage, or `cancelled`.
    pub to_stage: String,
    /// When the vessels of the batch were emptied; only with `completed` or `cancelled`. Not in
    /// the future and not before the start of the open occupancy. Default: now.
    pub emptied_at: Option<DateTime<Utc>>,
}

/// Merge patch of a step.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct StepPatch {
    /// `pending`, `running`, `done`, `skipped`.
    pub status: Option<String>,
    /// Actual start (default: now when the status becomes `running`).
    pub actual_start_at: Option<DateTime<Utc>>,
    /// Actual end (default: now when the status becomes `done`).
    pub actual_end_at: Option<DateTime<Utc>>,
    /// `timer`, `manual`, `paper`.
    pub input_source: Option<String>,
    /// Why a completed batch is corrected. Required when the batch is completed.
    pub reason: Option<String>,
}

/// Body of an actual amount.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ActualBody {
    /// Actual amount, kg (L for a liquid).
    pub actual_amount_kg: f64,
    /// Notes.
    pub notes: Option<String>,
}

/// Body of an unplanned ingredient.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct UnplannedActual {
    /// The ingredient from the library.
    pub substitute_ingredient_id: Uuid,
    /// Actual amount, kg.
    pub actual_amount_kg: f64,
    /// Notes.
    pub notes: Option<String>,
}

/// Filter of the batch list.
#[derive(Debug, Default, Deserialize)]
pub struct BatchFilter {
    /// Stage.
    pub stage: Option<String>,
    /// Text in the code or name (case blind).
    pub q: Option<String>,
    /// The recipe.
    pub recipe_id: Option<Uuid>,
}

/// Filter of the measurement list.
#[derive(Debug, Default, Deserialize)]
pub struct MeasurementFilter {
    /// Kind.
    pub kind: Option<String>,
    /// From this time.
    pub from: Option<DateTime<Utc>>,
    /// Until this time.
    pub to: Option<DateTime<Utc>>,
}

/// Query of the calendar.
#[derive(Debug, Deserialize)]
pub struct CalendarQuery {
    /// First day.
    pub from: NaiveDate,
    /// Last day.
    pub to: NaiveDate,
}

/// Body of a backward plan.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct BackwardPlan {
    /// The recipe version that gives the durations.
    pub recipe_version_id: Uuid,
    /// The day the beer is ready.
    pub ready_date: NaiveDate,
}

// --- helpers ------------------------------------------------------------------------------

pub(crate) fn constraint_error(e: sqlx::Error) -> ApiError {
    match crate::library::sqlstate(&e).as_deref() {
        Some("23514" | "22003" | "22P02") => issue("/", "constraint_violated"),
        Some("23503") => issue("/", "reference_not_found"),
        Some("23505") => conflict("/", "already_exists"),
        Some("23000") => conflict("/recipe_version_id", "version_not_approved"),
        _ => e.into(),
    }
}

pub(crate) fn batch_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000b", "code": "B-0001", "name": "House IPA",
        "recipe_version_id": "0192f1c07a3b7000800000000000000c",
        "recipe_id": "0192f1c07a3b7000800000000000000d", "recipe_version_number": 1,
        "equipment_id": null, "stage": "planned", "planned_date": "2026-11-28",
        "started_at": null, "completed_at": null, "merged_into_batch_id": null, "target_volume_l": 20.0, "actual_volume_l": null,
        "engine_version": "0.1.0", "notes": null, "tasting_note": null,
        "on_hold": false, "created_at": "2026-11-20T10:00:00Z",
        "updated_at": "2026-11-20T10:00:00Z", "deleted_at": null, "version": 1
    })
}

pub(crate) async fn fetch_batch(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<Batch> {
    let lock = if lock { " FOR UPDATE OF b" } else { "" };
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {BATCH_COLUMNS} FROM {BATCH_FROM} WHERE b.id = $1 AND b.deleted_at IS NULL{lock}"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

pub(crate) fn closed(batch: &Batch) -> bool {
    matches!(batch.stage.as_str(), "completed" | "cancelled")
}

pub(crate) async fn batch_event(
    tx: &mut PgConnection,
    ws: Uuid,
    topic: &str,
    batch_id: Uuid,
    version: i64,
    data: Option<Value>,
) -> ApiResult<()> {
    db::outbox::enqueue(
        tx,
        &db::outbox::NewOutboxEvent {
            topic: topic.to_owned(),
            workspace_id: Some(ws),
            entity: Some(db::outbox::Entity {
                kind: "batch".to_owned(),
                id: batch_id,
                version,
            }),
            data,
        },
    )
    .await?;
    Ok(())
}

/// Dates of the stages when the beer is ready on `ready`: brew day, end of the fermentation, and
/// the ready day (end of the conditioning). The brew day and the pitch are on the same day.
fn backward_dates(version: &Value, ready: NaiveDate) -> Value {
    let ferment = fermentation_days(version).round() as i64;
    let condition = conditioning_days(version).round() as i64;
    let brew = ready - Duration::days(ferment + condition);
    json!({
        "brew_date": brew,
        "stages": [
            {"stage": "brewing", "start": brew, "end": brew},
            {"stage": "fermenting", "start": brew, "end": brew + Duration::days(ferment)},
            {"stage": "conditioning", "start": brew + Duration::days(ferment), "end": ready},
            {"stage": "packaging", "start": ready, "end": ready},
        ],
        "ready_date": ready,
        "fermentation_days": ferment,
        "conditioning_days": condition,
    })
}

// --- batch endpoints ----------------------------------------------------------------------

/// Lists the batches of the workspace.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/batches",
    tag = "batches",
    operation_id = "batch_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("stage" = Option<String>, Query, description = "Stage"),
        ("q" = Option<String>, Query, description = "Text in the code or name (case blind)"),
        ("recipe_id" = Option<Uuid>, Query, description = "The recipe"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`id` (creation order, default) or `-id`")
    ),
    responses((status = 200, description = "A page of batches", body = Page<Batch>,
        example = json!({"items": [batch_example()], "next_cursor": null})))
)]
pub async fn batch_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<BatchFilter>,
) -> ApiResult<Json<Page<Batch>>> {
    ctx.require(READ_PERMISSION)?;
    let paging = paging(&params, &["id"], "-id")?;
    if filter
        .stage
        .as_deref()
        .is_some_and(|s| !STAGES.contains(&s))
    {
        return Err(issue("stage", "invalid_value"));
    }
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {BATCH_COLUMNS} FROM {BATCH_FROM} WHERE b.deleted_at IS NULL \
           AND ($1::text IS NULL OR b.stage = $1) \
           AND ($2::text IS NULL OR strpos(lower(b.code || ' ' || b.name), lower($2)) > 0) \
           AND ($3::uuid IS NULL OR rv.recipe_id = $3) \
           AND ($4::uuid IS NULL OR b.id {cmp} $4) \
         ORDER BY b.id {dir} LIMIT $5"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Batch> = sqlx::query_as(sql)
        .bind(&filter.stage)
        .bind(&filter.q)
        .bind(filter.recipe_id)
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

/// Starts a batch from an approved or released recipe version and writes its steps.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/batches",
    tag = "batches",
    operation_id = "batch_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewBatch,
    responses((status = 201, description = "The batch in stage `planned`", body = Batch,
        example = json!({"id": "0192f1c07a3b7000800000000000000b", "code": "B-0001",
            "name": "House IPA", "recipe_version_id": "0192f1c07a3b7000800000000000000c",
            "recipe_id": "0192f1c07a3b7000800000000000000d", "recipe_version_number": 1,
            "equipment_id": null, "stage": "planned", "planned_date": "2026-11-28",
            "started_at": null, "completed_at": null, "merged_into_batch_id": null, "target_volume_l": 20.0,
            "actual_volume_l": null, "engine_version": "0.1.0", "notes": null,
            "tasting_note": null,
            "created_at": "2026-11-20T10:00:00Z", "updated_at": "2026-11-20T10:00:00Z",
            "deleted_at": null, "version": 1})))
)]
pub async fn batch_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(new): ApiJson<NewBatch>,
) -> ApiResult<Response> {
    let mut tx = ctx.begin(&state.db).await?;
    let row = insert_batch(&mut tx, &ctx, &new).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{}/batches/{}", workspace(&ctx)?, row.id),
        row.version,
        &row,
    ))
}

/// Saves a batch in stage `planned` with its steps. It needs `batch.plan`.
pub(crate) async fn insert_batch(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    new: &NewBatch,
) -> ApiResult<Batch> {
    ctx.require(PLAN_PERMISSION)?;
    let ws = workspace(ctx)?;
    let user = ctx.identity.user_id;
    if new.planned_date.is_some() && new.ready_date.is_some() {
        return Err(issue("/ready_date", "exclusive_with_planned_date"));
    }
    if new.target_volume_l.is_some_and(|v| v.is_nan() || v <= 0.0) {
        return Err(issue("/target_volume_l", "out_of_range"));
    }
    let status: Option<(String, Option<String>, Option<Uuid>)> = sqlx::query_as(
        "SELECT status, engine_version, equipment_id FROM recipe_versions \
         WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(new.recipe_version_id)
    .fetch_optional(&mut *tx)
    .await?;
    let (status, engine_version, version_equipment) =
        status.ok_or_else(|| issue("/recipe_version_id", "not_found"))?;
    if !matches!(status.as_str(), "approved" | "released") {
        return Err(conflict("/recipe_version_id", "version_not_approved"));
    }
    let v = version_json(&mut *tx, new.recipe_version_id).await?;
    let planned_date = match (new.planned_date, new.ready_date) {
        (Some(d), None) => Some(d),
        (None, Some(ready)) => Some(
            ready - Duration::days((fermentation_days(&v) + conditioning_days(&v)).round() as i64),
        ),
        _ => None,
    };
    let name = new
        .name
        .clone()
        .or_else(|| v.get("name").and_then(Value::as_str).map(str::to_owned))
        .unwrap_or_default();
    let name = if name.is_empty() {
        sqlx::query_scalar::<_, String>("SELECT name FROM recipes WHERE id = $1")
            .bind(
                v["recipe_id"]
                    .as_str()
                    .and_then(|s| Uuid::parse_str(s).ok()),
            )
            .fetch_optional(&mut *tx)
            .await?
            .unwrap_or_default()
    } else {
        name
    };
    // The code counts up inside the workspace; the lock keeps two requests apart.
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 22))")
        .bind(ws)
        .execute(&mut *tx)
        .await?;
    let next: i64 = sqlx::query_scalar(
        "SELECT COALESCE(max(substring(code FROM '^B-([0-9]+)$')::bigint), 0) + 1 FROM batches",
    )
    .fetch_one(&mut *tx)
    .await?;
    let code = format!("B-{next:04}");
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO batches (id, workspace_id, code, name, recipe_version_id, equipment_id, \
             planned_date, target_volume_l, engine_version, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)",
    )
    .bind(id)
    .bind(ws)
    .bind(&code)
    .bind(&name)
    .bind(new.recipe_version_id)
    .bind(new.equipment_id.or(version_equipment))
    .bind(planned_date)
    .bind(
        new.target_volume_l
            .or_else(|| v.get("batch_volume_l").and_then(Value::as_f64)),
    )
    .bind(&engine_version)
    .bind(&new.notes)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let steps = plan_steps(&v);
    let times = planned_date.map(|d| schedule(&steps, day_start(d)));
    for (i, s) in steps.iter().enumerate() {
        let (start, end) = times
            .as_ref()
            .and_then(|t| t.get(i))
            .map_or((None, None), |t| (Some(t.0), Some(t.1)));
        sqlx::query(
            "INSERT INTO batch_steps (id, workspace_id, batch_id, position, plan_position, kind, name, \
                 planned_start_at, planned_end_at, created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $4, $5, $6, $7, $8, $9, $9)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(id)
        .bind(i32::try_from(i).unwrap_or(i32::MAX))
        .bind(s.kind)
        .bind(&s.name)
        .bind(start)
        .bind(end)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    sqlx::query(
        "INSERT INTO stage_events (id, workspace_id, batch_id, from_stage, to_stage, created_by) \
         VALUES ($1, $2, $3, NULL, 'planned', $4)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(id)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    let row = fetch_batch(&mut *tx, id, false).await?;
    batch_event(&mut *tx, ws, "batch.created", id, row.version, None).await?;
    Ok(row)
}

/// Reads a batch.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/batches/{id}",
    tag = "batches",
    operation_id = "batch_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch")
    ),
    responses(
        (status = 200, description = "The batch", body = Batch, example = json!(batch_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn batch_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = fetch_batch(&mut tx, id, false).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

/// Changes the name, plan, volume or tasting note of a batch. A closed batch answers `409`.
///
/// `batch.plan` writes every field; `batch.record` writes `tasting_note` alone.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/batches/{id}",
    tag = "batches",
    operation_id = "batch_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("If-Match" = String, Header, description = "Version `ETag` of the batch")
    ),
    request_body(content = BatchPatch, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated batch", body = Batch,
        example = json!(batch_example())))
)]
pub async fn batch_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    if !patch.is_object() {
        ctx.require(PLAN_PERMISSION)?;
        return Err(issue("/", "invalid"));
    }
    // A patch with only `tasting_note` needs `batch.plan` or `batch.record`; any other field
    // needs `batch.plan`.
    let note_only = patch
        .as_object()
        .is_some_and(|o| !o.is_empty() && o.keys().all(|k| k == "tasting_note"));
    if note_only && ctx.has_permission(RECORD_PERMISSION) {
        // Allowed.
    } else {
        ctx.require(PLAN_PERMISSION)?;
    }
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch_batch(&mut tx, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    // The tasting happens after the batch is complete: a note alone stays writable.
    let tasting_after_completion = note_only && before.stage == "completed";
    if closed(&before) && !tasting_after_completion {
        return Err(conflict("/stage", "batch_closed"));
    }
    let mut merged = json!({
        "name": before.name, "planned_date": before.planned_date,
        "target_volume_l": before.target_volume_l, "actual_volume_l": before.actual_volume_l,
        "equipment_id": before.equipment_id, "notes": before.notes,
        "tasting_note": before.tasting_note
    });
    merge(&mut merged, &patch);
    let input: BatchPatch = serde_json::from_value(merged).map_err(|e| {
        ApiError::validation(vec![
            FieldIssue::new("/", "invalid").with_params(json!({"reason": e.to_string()})),
        ])
    })?;
    if input
        .tasting_note
        .as_ref()
        .is_some_and(|n| n.chars().count() > TASTING_NOTE_MAX)
    {
        return Err(ApiError::validation(vec![
            FieldIssue::new("/tasting_note", "too_long")
                .with_params(json!({"max": TASTING_NOTE_MAX})),
        ]));
    }
    sqlx::query(
        "UPDATE batches SET name = $2, planned_date = $3, target_volume_l = $4, \
             actual_volume_l = $5, equipment_id = $6, notes = $7, tasting_note = $9, \
             updated_by = $8 WHERE id = $1",
    )
    .bind(id)
    .bind(input.name.unwrap_or_default())
    .bind(input.planned_date)
    .bind(input.target_volume_l)
    .bind(input.actual_volume_l)
    .bind(input.equipment_id)
    .bind(&input.notes)
    .bind(ctx.identity.user_id)
    .bind(&input.tasting_note)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = fetch_batch(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// Deletes a batch (soft delete). Its open vessel occupancies end now.
#[utoipa::path(
    delete,
    path = "/v1/workspaces/{workspace_id}/batches/{id}",
    tag = "batches",
    operation_id = "batch_delete",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("If-Match" = String, Header, description = "Version `ETag` of the batch")
    ),
    responses((status = 204, description = "Deleted"))
)]
pub async fn batch_delete(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(PLAN_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = lock_batch_with_vessels(&mut tx, id).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    // A batch with packaged goods stays: a quality hold and a recall start from it.
    let packaged: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM finished_goods_lots f \
             JOIN packaging_run_lines l ON l.id = f.packaging_run_line_id \
             WHERE l.batch_id = $1 AND f.deleted_at IS NULL)",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    if packaged {
        return Err(conflict("/id", "has_finished_lots"));
    }
    // Only a decision ends a hold. In Home mode there is no decision, so the delete stays open.
    if before.on_hold {
        let business: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM workspaces WHERE id = $1 AND mode = 'business')",
        )
        .bind(workspace(&ctx)?)
        .fetch_one(&mut *tx)
        .await?;
        if business {
            return Err(conflict("/id", "batch_on_hold"));
        }
    }
    end_batch_occupancies(&mut tx, id, ctx.identity.user_id, None).await?;
    sqlx::query("UPDATE batches SET deleted_at = now(), updated_by = $2 WHERE id = $1")
        .bind(id)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

fn next_stage(from: &str) -> Option<&'static str> {
    Some(match from {
        "planned" => "brewing",
        "brewing" => "fermenting",
        "fermenting" => "conditioning",
        "conditioning" => "packaging",
        "packaging" => "completed",
        _ => return None,
    })
}

/// The vessels of the open occupancies of a batch.
const OPEN_VESSELS: &str = "SELECT vessel_id FROM vessel_occupancies
     WHERE batch_id = $1 AND status = 'actual' AND deleted_at IS NULL AND upper_inf(period)";

/// Locks the vessels that hold the batch in id order, then the batch: the lock order of a
/// placement and a transfer.
///
/// A transfer can commit while this waits for a vessel lock, and then the batch is in a vessel
/// that is not locked. The set is read again under the batch lock (no transfer of this batch can
/// commit after that). A new vessel gives `409`: a lock on it now would reverse the lock order
/// and could deadlock, so the client reads the batch again and repeats the request.
pub(crate) async fn lock_batch_with_vessels(
    tx: &mut PgConnection,
    batch_id: Uuid,
) -> ApiResult<Batch> {
    let locked: Vec<Uuid> = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "SELECT id FROM vessels WHERE id IN ({OPEN_VESSELS}) ORDER BY id FOR UPDATE"
    )))
    .bind(batch_id)
    .fetch_all(&mut *tx)
    .await?;
    let batch = fetch_batch(tx, batch_id, true).await?;
    let open: Vec<Uuid> = sqlx::query_scalar(OPEN_VESSELS)
        .bind(batch_id)
        .fetch_all(tx)
        .await?;
    if open.iter().any(|vessel| !locked.contains(vessel)) {
        return Err(conflict("/id", "vessels_changed"));
    }
    Ok(batch)
}

/// Refuses an `emptied_at` before the start of an open occupancy of the batch.
pub(crate) async fn check_emptied_at(
    tx: &mut PgConnection,
    batch_id: Uuid,
    emptied_at: DateTime<Utc>,
) -> ApiResult<()> {
    let start: Option<DateTime<Utc>> = sqlx::query_scalar(
        "SELECT max(lower(period)) FROM vessel_occupancies
         WHERE batch_id = $1 AND status = 'actual' AND deleted_at IS NULL AND upper_inf(period)",
    )
    .bind(batch_id)
    .fetch_one(tx)
    .await?;
    if start.is_some_and(|start| emptied_at < start) {
        return Err(issue("/emptied_at", "before_occupancy_start"));
    }
    Ok(())
}

/// Ends the open occupancies of a closed or deleted batch at `emptied_at` (default: now). As for
/// the emptied source vessel of a transfer, the vessel record does not change: the vessel needs a
/// cleaning that is later than this end before the next batch.
async fn end_batch_occupancies(
    tx: &mut PgConnection,
    batch_id: Uuid,
    user: Uuid,
    emptied_at: Option<DateTime<Utc>>,
) -> ApiResult<()> {
    // `GREATEST`: the range must not be empty when the end is the start.
    sqlx::query(
        "UPDATE vessel_occupancies
         SET period = tstzrange(lower(period),
                                GREATEST(COALESCE($3, now()),
                                         lower(period) + interval '1 microsecond'), '[)'),
             updated_by = $2
         WHERE batch_id = $1 AND status = 'actual' AND deleted_at IS NULL AND upper_inf(period)",
    )
    .bind(batch_id)
    .bind(user)
    .bind(emptied_at)
    .execute(tx)
    .await?;
    Ok(())
}

/// Writes the new stage of a locked batch with its stage event. An end of the batch also ends its
/// open vessel occupancies. The caller checks that the move is allowed.
pub(crate) async fn change_stage(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    before: &Batch,
    to_stage: &str,
    emptied_at: Option<DateTime<Utc>>,
) -> ApiResult<Batch> {
    let ws = workspace(ctx)?;
    let id = before.id;
    sqlx::query(
        "UPDATE batches SET stage = $2, \
             started_at = CASE WHEN $2 = 'brewing' THEN now() ELSE started_at END, \
             completed_at = CASE WHEN $2 IN ('completed', 'cancelled') THEN now() ELSE completed_at END, \
             updated_by = $3 WHERE id = $1",
    )
    .bind(id)
    .bind(to_stage)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    if matches!(to_stage, "completed" | "cancelled") {
        end_batch_occupancies(tx, id, ctx.identity.user_id, emptied_at).await?;
    }
    sqlx::query(
        "INSERT INTO stage_events (id, workspace_id, batch_id, from_stage, to_stage, created_by) \
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(id)
    .bind(&before.stage)
    .bind(to_stage)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?;
    let row = fetch_batch(tx, id, false).await?;
    batch_event(
        tx,
        ws,
        "batch.stage_changed",
        id,
        row.version,
        Some(json!({"from": before.stage, "to": to_stage})),
    )
    .await?;
    Ok(row)
}

/// Moves a batch to its next stage, or cancels it. Other moves answer `409`. A batch on hold
/// (`on_hold`) does not move: decide its deviation first (`batchdeviation_decide`).
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/transitions",
    tag = "batches",
    operation_id = "batch_transition",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("If-Match" = String, Header, description = "Version `ETag` of the batch")
    ),
    request_body = Transition,
    responses((status = 200, description = "The batch in its new stage", body = Batch,
        example = json!(batch_example())))
)]
pub async fn batch_transition(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<Transition>,
) -> ApiResult<Response> {
    ctx.require(RECORD_PERMISSION)?;
    if !STAGES.contains(&body.to_stage.as_str()) {
        return Err(issue("/to_stage", "invalid_value"));
    }
    let ends_batch = matches!(body.to_stage.as_str(), "completed" | "cancelled");
    if let Some(at) = body.emptied_at {
        if !ends_batch {
            return Err(issue("/emptied_at", "not_allowed"));
        }
        if at > Utc::now() {
            return Err(issue("/emptied_at", "in_future"));
        }
    }
    let mut tx = ctx.begin(&state.db).await?;
    let before = if ends_batch {
        lock_batch_with_vessels(&mut tx, id).await?
    } else {
        fetch_batch(&mut tx, id, true).await?
    };
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    let allowed = body.to_stage == "cancelled" && !closed(&before)
        || next_stage(&before.stage) == Some(body.to_stage.as_str());
    if !allowed {
        return Err(ApiError::new(ErrorCode::Conflict).with_errors(vec![
            FieldIssue::new("/to_stage", "invalid_transition")
                .with_params(json!({"from": before.stage, "to": body.to_stage})),
        ]));
    }
    if before.on_hold {
        return Err(conflict("/stage", "batch_on_hold"));
    }
    if let Some(at) = body.emptied_at {
        check_emptied_at(&mut tx, id, at).await?;
    }
    let row = change_stage(&mut tx, &ctx, &before, &body.to_stage, body.emptied_at).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

// --- steps --------------------------------------------------------------------------------

/// Lists the steps of a batch in order.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/steps",
    tag = "batches",
    operation_id = "batchstep_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch")
    ),
    responses((status = 200, description = "The steps", body = Object,
        example = json!({"items": [{"id": "0192f1c07a3b7000800000000000000b",
            "batch_id": "0192f1c07a3b7000800000000000000c", "position": 0, "plan_position": 0, "kind": "prepare",
            "name": "Prepare equipment", "planned_start_at": null, "planned_end_at": null, "planned_duration_min": null,
            "actual_start_at": null, "actual_end_at": null, "status": "pending",
            "input_source": null, "version": 1}], "next_cursor": null})))
)]
pub async fn batchstep_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Page<BatchStep>>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    fetch_batch(&mut tx, id, false).await?;
    let items: Vec<BatchStep> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {STEP_COLUMNS} FROM batch_steps WHERE batch_id = $1 AND deleted_at IS NULL \
         ORDER BY position"
    )))
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(Page {
        items,
        next_cursor: None,
    }))
}

/// Records a step: start, end, status and input source. The newest write wins for each field.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/steps/{step_id}",
    tag = "batches",
    operation_id = "batchstep_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("step_id" = Uuid, Path, description = "Step"),
        ("If-Match" = Option<String>, Header, description = "Version `ETag` of the step")
    ),
    request_body(content = StepPatch, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated step", body = BatchStep,
        example = json!({"id": "0192f1c07a3b7000800000000000000b",
            "batch_id": "0192f1c07a3b7000800000000000000c", "position": 0, "plan_position": 0, "kind": "prepare",
            "name": "Prepare equipment", "planned_start_at": null, "planned_end_at": null, "planned_duration_min": null,
            "actual_start_at": "2026-11-28T08:00:00Z", "actual_end_at": null,
            "status": "running", "input_source": "manual", "version": 2})))
)]
pub async fn batchstep_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id, step_id)): Path<(Uuid, Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<StepPatch>,
) -> ApiResult<Response> {
    ctx.require(RECORD_PERMISSION)?;
    if patch
        .status
        .as_deref()
        .is_some_and(|s| !matches!(s, "pending" | "running" | "done" | "skipped"))
    {
        return Err(issue("/status", "invalid_value"));
    }
    if patch
        .input_source
        .as_deref()
        .is_some_and(|s| !matches!(s, "timer" | "manual" | "paper"))
    {
        return Err(issue("/input_source", "invalid_value"));
    }
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    // Locked, so the batch cannot complete between this check and the write.
    let batch = fetch_batch(&mut tx, id, true).await?;
    if batch.stage == "cancelled" {
        return Err(conflict("/stage", "batch_closed"));
    }
    // A completed batch is closed (ADR-0007 section 5): a correction needs its own permission
    // and a reason, and it goes to the audit log.
    let correction = if batch.stage == "completed" {
        ctx.require(CORRECT_CLOSED_PERMISSION)?;
        let reason = patch.reason.as_deref().map(str::trim).unwrap_or_default();
        if reason.is_empty() {
            return Err(issue("/reason", "required"));
        }
        if reason.chars().count() > CORRECTION_REASON_MAX {
            return Err(issue("/reason", "length_out_of_range"));
        }
        Some(reason.to_owned())
    } else {
        None
    };
    let before: BatchStep = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {STEP_COLUMNS} FROM batch_steps WHERE id = $1 AND batch_id = $2 \
         AND deleted_at IS NULL FOR UPDATE"
    )))
    .bind(step_id)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let now = Utc::now();
    let status = patch
        .status
        .clone()
        .unwrap_or_else(|| before.status.clone());
    let start = patch
        .actual_start_at
        .or(before.actual_start_at)
        .or_else(|| matches!(status.as_str(), "running" | "done").then_some(now));
    let end = patch
        .actual_end_at
        .or(before.actual_end_at)
        .or_else(|| (status == "done" && patch.status.is_some()).then_some(now));
    sqlx::query(
        "UPDATE batch_steps SET status = $2, actual_start_at = $3, actual_end_at = $4, \
             input_source = COALESCE($5, input_source), \
             closed_by = CASE WHEN $2 IN ('done', 'skipped') THEN $6 ELSE closed_by END, \
             updated_by = $6 WHERE id = $1",
    )
    .bind(step_id)
    .bind(&status)
    .bind(start)
    .bind(end)
    .bind(&patch.input_source)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row: BatchStep = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {STEP_COLUMNS} FROM batch_steps WHERE id = $1"
    )))
    .bind(step_id)
    .fetch_one(&mut *tx)
    .await?;
    if let Some(reason) = correction {
        db::append_audit(
            &mut tx,
            ws,
            &db::NewAuditEntry {
                actor_kind: ctx.identity.actor_kind,
                actor_id: Some(user),
                event: db::AuditEvent::BatchClosedCorrection,
                record_kind: "batch_step".to_owned(),
                record_id: Some(step_id),
                previous_value: Some(step_audit_value(&before)),
                new_value: Some(step_audit_value(&row)),
                reason: Some(reason),
            },
        )
        .await?;
    }
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// The fields of a step that a correction can change, for the audit log.
fn step_audit_value(step: &BatchStep) -> Value {
    json!({
        "status": step.status,
        "actual_start_at": step.actual_start_at,
        "actual_end_at": step.actual_end_at,
        "input_source": step.input_source,
    })
}

// --- actual amounts -----------------------------------------------------------------------

async fn fetch_actuals(tx: &mut PgConnection, batch_id: Uuid) -> ApiResult<Vec<Actual>> {
    let rows: Vec<ActualRow> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{ACTUAL_SQL} ORDER BY a.created_at, a.id"
    )))
    .bind(batch_id)
    .fetch_all(tx)
    .await?;
    Ok(rows.into_iter().map(Actual::from).collect())
}

/// Lists the actual amounts of a batch with plan and deviation.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/actuals",
    tag = "batches",
    operation_id = "batchactual_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch")
    ),
    responses((status = 200, description = "The actual amounts", body = Object,
        example = json!({"items": [{"id": "0192f1c07a3b7000800000000000000b",
            "line_kind": "fermentable", "line_id": "0192f1c07a3b7000800000000000000c",
            "line_name": "Pale malt", "substitute_ingredient_id": null,
            "planned_amount_kg": 4.5, "actual_amount_kg": 4.6, "deviation_kg": 0.1,
            "deviation_pct": 2.2, "notes": null, "updated_at": "2026-11-28T09:00:00Z",
            "version": 1}], "next_cursor": null})))
)]
pub async fn batchactual_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Page<Actual>>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    fetch_batch(&mut tx, id, false).await?;
    let items = fetch_actuals(&mut tx, id).await?;
    Ok(Json(Page {
        items,
        next_cursor: None,
    }))
}

/// Records the actual amount of a recipe line (create or replace). A deviation of 5 percent or
/// more opens a deviation record (`ingredient_amount`).
#[utoipa::path(
    put,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/actuals/{line_kind}/{line_id}",
    tag = "batches",
    operation_id = "batchactual_put",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("line_kind" = String, Path, description = "`fermentable`, `hop`, `yeast`, `misc`, `water_addition`"),
        ("line_id" = Uuid, Path, description = "Line of the recipe version of the batch")
    ),
    request_body = ActualBody,
    responses((status = 200, description = "The actual amount", body = Actual,
        example = json!({"id": "0192f1c07a3b7000800000000000000b", "line_kind": "fermentable",
            "line_id": "0192f1c07a3b7000800000000000000c", "line_name": "Pale malt",
            "substitute_ingredient_id": null, "planned_amount_kg": 4.5,
            "actual_amount_kg": 4.6, "deviation_kg": 0.1, "deviation_pct": 2.2, "notes": null,
            "updated_at": "2026-11-28T09:00:00Z", "version": 1})))
)]
pub async fn batchactual_put(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, line_kind, line_id)): Path<(Uuid, Uuid, String, Uuid)>,
    ApiJson(body): ApiJson<ActualBody>,
) -> ApiResult<Json<Actual>> {
    ctx.require(RECORD_PERMISSION)?;
    let ws = workspace(&ctx)?;
    if !LINE_KINDS.contains(&line_kind.as_str()) {
        return Err(issue("/line_kind", "invalid_value"));
    }
    if !body.actual_amount_kg.is_finite() || body.actual_amount_kg < 0.0 {
        return Err(issue("/actual_amount_kg", "out_of_range"));
    }
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let batch = fetch_batch(&mut tx, id, false).await?;
    if closed(&batch) {
        return Err(conflict("/stage", "batch_closed"));
    }
    let previous_kg: Option<f64> = sqlx::query_scalar(
        "SELECT actual_amount_kg FROM batch_ingredient_actuals \
         WHERE workspace_id = $1 AND batch_id = $2 AND line_kind = $3 AND line_id = $4 \
           AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(ws)
    .bind(id)
    .bind(&line_kind)
    .bind(line_id)
    .fetch_optional(&mut *tx)
    .await?;
    let actual_id: Uuid = sqlx::query_scalar(
        "INSERT INTO batch_ingredient_actuals (id, workspace_id, batch_id, line_kind, line_id, \
             actual_amount_kg, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8) \
         ON CONFLICT (workspace_id, batch_id, line_kind, line_id) \
             WHERE line_id IS NOT NULL AND deleted_at IS NULL \
         DO UPDATE SET actual_amount_kg = EXCLUDED.actual_amount_kg, notes = EXCLUDED.notes, \
             updated_by = EXCLUDED.updated_by \
         RETURNING id",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(id)
    .bind(&line_kind)
    .bind(line_id)
    .bind(body.actual_amount_kg)
    .bind(&body.notes)
    .bind(user)
    .fetch_one(&mut *tx)
    .await
    .map_err(|e| match crate::library::sqlstate(&e).as_deref() {
        Some("23503") => issue("/line_id", "not_a_line_of_the_recipe_version"),
        _ => constraint_error(e),
    })?;
    let row: ActualRow = sqlx::query_as(sqlx::AssertSqlSafe(format!("{ACTUAL_SQL} AND a.id = $2")))
        .bind(id)
        .bind(actual_id)
        .fetch_one(&mut *tx)
        .await?;
    let actual = Actual::from(row);
    sync_amount_deviation(&mut tx, ws, id, &actual, previous_kg, user).await?;
    tx.commit().await?;
    Ok(Json(actual))
}

/// Brings the `ingredient_amount` deviation of `actual` in line with its new amount.
///
/// - No deviation any more: the open record goes away.
/// - An open record stays the same record, so its note and its opening time stay.
/// - A resolution is final (owner decision, #1001): the same amount (`previous_kg`) does not open
///   the deviation again. Another amount opens a new record.
async fn sync_amount_deviation(
    tx: &mut PgConnection,
    ws: Uuid,
    batch: Uuid,
    actual: &Actual,
    previous_kg: Option<f64>,
    user: Uuid,
) -> ApiResult<()> {
    let Some(pct) = actual
        .deviation_pct
        .filter(|p| p.abs() >= DEVIATION_LIMIT_PCT)
    else {
        sqlx::query(
            "DELETE FROM deviations \
             WHERE actual_id = $1 AND kind = 'ingredient_amount' AND status = 'open'",
        )
        .bind(actual.id)
        .execute(tx)
        .await?;
        return Ok(());
    };
    let severity = if pct.abs() >= 2.0 * DEVIATION_LIMIT_PCT {
        "minor"
    } else {
        "info"
    };
    let description = format!(
        "{} deviates {:+.1} percent from the plan",
        actual.line_name.as_deref().unwrap_or_default(),
        pct
    );
    let updated = sqlx::query(
        "UPDATE deviations SET description = $2, severity = $3, updated_by = $4 \
         WHERE actual_id = $1 AND kind = 'ingredient_amount' AND status = 'open' \
           AND deleted_at IS NULL",
    )
    .bind(actual.id)
    .bind(&description)
    .bind(severity)
    .bind(user)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if updated > 0 {
        return Ok(());
    }
    // The client sends the stored amount back without a change, so the two values are equal bits.
    let same_amount = previous_kg.is_some_and(|kg| kg.total_cmp(&actual.actual_amount_kg).is_eq());
    if same_amount {
        let resolved: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM deviations WHERE actual_id = $1 \
                 AND kind = 'ingredient_amount' AND status = 'closed' AND deleted_at IS NULL)",
        )
        .bind(actual.id)
        .fetch_one(&mut *tx)
        .await?;
        if resolved {
            return Ok(());
        }
    }
    sqlx::query(
        "INSERT INTO deviations (id, workspace_id, batch_id, actual_id, kind, description, \
             severity, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, 'ingredient_amount', $5, $6, $7, $7)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(batch)
    .bind(actual.id)
    .bind(description)
    .bind(severity)
    .bind(user)
    .execute(tx)
    .await?;
    Ok(())
}

/// Records an ingredient that is not in the recipe.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/actuals",
    tag = "batches",
    operation_id = "batchactual_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = UnplannedActual,
    responses((status = 201, description = "The actual amount", body = Actual,
        example = json!({"id": "0192f1c07a3b7000800000000000000b", "line_kind": null,
            "line_id": null, "line_name": null,
            "substitute_ingredient_id": "0192f1c07a3b7000800000000000000c",
            "planned_amount_kg": null, "actual_amount_kg": 0.1, "deviation_kg": null,
            "deviation_pct": null, "notes": null, "updated_at": "2026-11-28T09:00:00Z",
            "version": 1})))
)]
pub async fn batchactual_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<UnplannedActual>,
) -> ApiResult<Response> {
    ctx.require(RECORD_PERMISSION)?;
    let ws = workspace(&ctx)?;
    if !body.actual_amount_kg.is_finite() || body.actual_amount_kg < 0.0 {
        return Err(issue("/actual_amount_kg", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let batch = fetch_batch(&mut tx, id, false).await?;
    if closed(&batch) {
        return Err(conflict("/stage", "batch_closed"));
    }
    let actual_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO batch_ingredient_actuals (id, workspace_id, batch_id, substitute_ingredient_id, \
             actual_amount_kg, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7)",
    )
    .bind(actual_id)
    .bind(ws)
    .bind(id)
    .bind(body.substitute_ingredient_id)
    .bind(body.actual_amount_kg)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row: ActualRow = sqlx::query_as(sqlx::AssertSqlSafe(format!("{ACTUAL_SQL} AND a.id = $2")))
        .bind(id)
        .bind(actual_id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    let actual = Actual::from(row);
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/batches/{id}/actuals"),
        actual.version,
        &actual,
    ))
}

// --- measurements -------------------------------------------------------------------------

fn measurement_issues(i: usize, m: &NewMeasurement, now: DateTime<Utc>) -> Vec<FieldIssue> {
    let mut out = Vec::new();
    // A device reading has the same limits. `volume_l` and `abv_pct` have none there.
    let limits = devices::formats::range(&m.kind);
    if !m.value.is_finite() || limits.is_some_and(|(min, max)| !(min..=max).contains(&m.value)) {
        let mut issue = FieldIssue::new(format!("/items/{i}/value"), "out_of_range");
        if let Some((min, max)) = limits {
            issue = issue.with_params(json!({"min": min, "max": max}));
        }
        out.push(issue);
    }
    if !matches!(
        m.kind.as_str(),
        "sg" | "temp_c" | "ph" | "pressure_bar" | "volume_l" | "abv_pct"
    ) {
        out.push(FieldIssue::new(format!("/items/{i}/kind"), "invalid_value"));
    }
    if !matches!(m.source.as_deref(), None | Some("manual" | "paper")) {
        out.push(FieldIssue::new(
            format!("/items/{i}/source"),
            "invalid_value",
        ));
    }
    if let Err(e) = db::validate_measured_at(m.measured_at, now) {
        out.push(FieldIssue::new(
            format!("/items/{i}/measured_at"),
            measured_at_code(e),
        ));
    }
    out
}

/// The field error code of a time outside the accepted range.
fn measured_at_code(e: db::MeasuredAtError) -> &'static str {
    match e {
        db::MeasuredAtError::TooOld => "too_old",
        db::MeasuredAtError::InFuture => "in_future",
    }
}

/// Sends measurements. An item with a known `id` is not stored again, so the client can repeat the
/// request after a lost answer. An item that names a package is checked against the package.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/measurements",
    tag = "batches",
    operation_id = "measurement_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch")
    ),
    request_body = NewMeasurements,
    responses((status = 200, description = "Each item is `created` or `duplicate`", body = Object,
        example = json!({"created": 1, "duplicates": 0, "items": [
            {"id": "0192f1c07a3b7000800000000000000b", "status": "created"}]})))
)]
pub async fn measurement_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewMeasurements>,
) -> ApiResult<Json<Value>> {
    ctx.require(RECORD_PERMISSION)?;
    let ws = workspace(&ctx)?;
    crate::ensure_bulk_len("items", body.items.len())?;
    let now = Utc::now();
    let mut issues: Vec<FieldIssue> = body
        .items
        .iter()
        .enumerate()
        .flat_map(|(i, m)| measurement_issues(i, m, now))
        .collect();
    let mut tx = ctx.begin(&state.db).await?;
    let batch = fetch_batch(&mut tx, id, false).await?;
    if batch.stage == "cancelled" {
        return Err(conflict("/stage", "batch_closed"));
    }
    // Each package is checked once.
    let mut checked: std::collections::HashMap<Uuid, Result<(), PackageProblem>> =
        std::collections::HashMap::new();
    for (i, m) in body.items.iter().enumerate() {
        let Some(pid) = m.package_id else { continue };
        if let std::collections::hash_map::Entry::Vacant(slot) = checked.entry(pid) {
            slot.insert(check_package(&mut tx, ws, id, pid).await?);
        }
        if let Some(Err(problem)) = checked.get(&pid) {
            issues.push(FieldIssue::new(
                format!("/items/{i}/package_id"),
                problem.code(),
            ));
        }
    }
    if !issues.is_empty() {
        return Err(ApiError::validation(issues));
    }
    let mut created = 0_u32;
    let mut results = Vec::with_capacity(body.items.len());
    for m in &body.items {
        let known: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM measurements WHERE id = $1 AND workspace_id = $2)",
        )
        .bind(m.id)
        .bind(ws)
        .fetch_one(&mut *tx)
        .await?;
        let inserted = if known {
            0
        } else {
            sqlx::query(
                "INSERT INTO measurements (id, workspace_id, batch_id, kind, value, measured_at, \
                     source, package_id, created_by) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING",
            )
            .bind(m.id)
            .bind(ws)
            .bind(id)
            .bind(&m.kind)
            .bind(m.value)
            .bind(m.measured_at)
            .bind(m.source.as_deref().unwrap_or("manual"))
            .bind(m.package_id)
            .bind(ctx.identity.user_id)
            .execute(&mut *tx)
            .await
            .map_err(constraint_error)?
            .rows_affected()
        };
        if inserted > 0 {
            created += 1;
        }
        results.push(
            json!({"id": m.id, "status": if inserted > 0 { "created" } else { "duplicate" }}),
        );
    }
    if created > 0 {
        batch_event(
            &mut tx,
            ws,
            "batch.measurement_added",
            id,
            batch.version,
            Some(json!({"count": created})),
        )
        .await?;
        crate::oauth::verify::audit_write(&mut tx, &ctx.identity, ws, "batch", id).await?;
    }
    tx.commit().await?;
    let duplicates = u32::try_from(body.items.len()).unwrap_or(u32::MAX) - created;
    Ok(Json(
        json!({"created": created, "duplicates": duplicates, "items": results}),
    ))
}

/// Lists the measurements of a batch in time order.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/measurements",
    tag = "batches",
    operation_id = "measurement_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("kind" = Option<String>, Query, description = "Kind"),
        ("from" = Option<String>, Query, description = "From this time (RFC 3339)"),
        ("to" = Option<String>, Query, description = "Until this time (RFC 3339)"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`measured_at` (default) or `-measured_at`")
    ),
    responses((status = 200, description = "A page of measurements", body = Page<Measurement>,
        example = json!({"items": [{"id": "0192f1c07a3b7000800000000000000b",
            "batch_id": "0192f1c07a3b7000800000000000000c", "kind": "sg", "value": 1.052,
            "measured_at": "2026-11-28T12:00:00Z", "source": "manual", "package_id": null}],
            "next_cursor": null})))
)]
pub async fn measurement_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<MeasurementFilter>,
) -> ApiResult<Json<Page<Measurement>>> {
    ctx.require(READ_PERMISSION)?;
    let paging = paging(&params, &["measured_at"], "measured_at")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT id, batch_id, kind, value, measured_at, source, package_id FROM measurements \
         WHERE batch_id = $1 AND ($2::text IS NULL OR kind = $2) \
           AND ($3::timestamptz IS NULL OR measured_at >= $3) \
           AND ($4::timestamptz IS NULL OR measured_at <= $4) \
           AND ($5::text IS NULL OR (measured_at, id) {cmp} ($5::timestamptz, $6::uuid)) \
         ORDER BY measured_at {dir}, id {dir} LIMIT $7"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    fetch_batch(&mut tx, id, false).await?;
    let rows: Vec<Measurement> = sqlx::query_as(sql)
        .bind(id)
        .bind(&filter.kind)
        .bind(filter.from)
        .bind(filter.to)
        .bind(&paging.key)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| crate::pagination::Cursor {
            key: json!(
                r.measured_at
                    .to_rfc3339_opts(chrono::SecondsFormat::Micros, true)
            ),
            id: r.id,
        },
    )))
}

// --- summary, calendar --------------------------------------------------------------------

fn diff(actual: Option<f64>, plan: Option<f64>) -> Option<f64> {
    Some(actual? - plan?)
}

/// Plan against actual for a batch: gravities, volume, alcohol, ingredient deviations, step times
/// and the stage history.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/summary",
    tag = "batches",
    operation_id = "batch_summary",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch")
    ),
    responses((status = 200, description = "The summary", body = Object,
        example = json!({"batch": {"id": "0192f1c07a3b7000800000000000000b", "code": "B-0001"},
            "plan": {"og_sg": 1.055, "fg_sg": 1.012, "abv_pct": 5.6, "volume_l": 20.0},
            "actual": {"og_sg": 1.057, "fg_sg": 1.011, "abv_pct": null, "volume_l": 19.5},
            "difference": {"og_sg": 0.002, "fg_sg": -0.001, "abv_pct": null, "volume_l": -0.5},
            "ingredients": [], "steps": {"total": 7, "done": 1, "items": []},
            "stage_events": []})))
)]
pub async fn batch_summary(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Value>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let batch = fetch_batch(&mut tx, id, false).await?;
    let v = version_json(&mut tx, batch.recipe_version_id).await?;
    let plan_summary = v.get("calc_summary").cloned().unwrap_or(Value::Null);
    let plan = |k: &str| plan_summary.get(k).and_then(Value::as_f64);
    let plan_volume = batch
        .target_volume_l
        .or_else(|| v.get("batch_volume_l").and_then(Value::as_f64));
    // The first gravity reading is the actual OG, the last one the actual FG.
    let first_sg: Option<f64> = sqlx::query_scalar(
        "SELECT value FROM measurements WHERE batch_id = $1 AND kind = 'sg' \
         ORDER BY measured_at, id LIMIT 1",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?;
    let last_of = |kind: &'static str| {
        sqlx::query_scalar::<_, f64>(
            "SELECT value FROM measurements WHERE batch_id = $1 AND kind = $2 \
             ORDER BY measured_at DESC, id DESC LIMIT 1",
        )
        .bind(id)
        .bind(kind)
    };
    let last_sg = last_of("sg").fetch_optional(&mut *tx).await?;
    let abv = last_of("abv_pct").fetch_optional(&mut *tx).await?;
    let measured_volume = last_of("volume_l").fetch_optional(&mut *tx).await?;
    let actual_volume = batch.actual_volume_l.or(measured_volume);
    let actual_fg = if last_sg == first_sg { None } else { last_sg };
    let ingredients = fetch_actuals(&mut tx, id).await?;
    let steps: Vec<BatchStep> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {STEP_COLUMNS} FROM batch_steps WHERE batch_id = $1 AND deleted_at IS NULL ORDER BY position"
    )))
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let events: Value = sqlx::query_scalar(
        "SELECT COALESCE(jsonb_agg(jsonb_build_object('from_stage', from_stage, 'to_stage', to_stage, \
             'occurred_at', occurred_at) ORDER BY occurred_at, id), '[]'::jsonb) \
         FROM stage_events WHERE batch_id = $1",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    let seconds =
        |a: Option<DateTime<Utc>>, b: Option<DateTime<Utc>>| Some((b? - a?).num_seconds());
    let step_items: Vec<Value> = steps
        .iter()
        .map(|s| {
            let planned = seconds(s.planned_start_at, s.planned_end_at);
            let actual = seconds(s.actual_start_at, s.actual_end_at);
            json!({
                "id": s.id, "kind": s.kind, "name": s.name, "status": s.status,
                "planned_seconds": planned, "actual_seconds": actual,
                "difference_seconds": diff(actual.map(|x| x as f64), planned.map(|x| x as f64)),
            })
        })
        .collect();
    tx.commit().await?;
    Ok(Json(json!({
        "batch": batch,
        "plan": {"og_sg": plan("og_sg"), "fg_sg": plan("fg_sg"), "abv_pct": plan("abv_pct"),
                 "ibu": plan("ibu"), "color_srm": plan("color_srm"), "volume_l": plan_volume},
        "actual": {"og_sg": first_sg, "fg_sg": actual_fg, "abv_pct": abv, "volume_l": actual_volume},
        "difference": {
            "og_sg": diff(first_sg, plan("og_sg")), "fg_sg": diff(actual_fg, plan("fg_sg")),
            "abv_pct": diff(abv, plan("abv_pct")), "volume_l": diff(actual_volume, plan_volume),
        },
        "ingredients": ingredients,
        "steps": {
            "total": steps.len(),
            "done": steps.iter().filter(|s| s.status == "done").count(),
            "items": step_items,
        },
        "stage_events": events,
    })))
}

/// The calendar: batches with a planned brew day in a date range, and their steps.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/calendar",
    tag = "batches",
    operation_id = "calendar_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("from" = String, Query, description = "First day (YYYY-MM-DD)"),
        ("to" = String, Query, description = "Last day (YYYY-MM-DD, at most 366 days after `from`)")
    ),
    responses((status = 200, description = "Batches of the range with their steps", body = Object,
        example = json!({"items": [{"batch_id": "0192f1c07a3b7000800000000000000b",
            "code": "B-0001", "name": "House IPA", "stage": "planned",
            "planned_date": "2026-11-28", "steps": []}]})))
)]
pub async fn calendar_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(q): ApiQuery<CalendarQuery>,
) -> ApiResult<Json<Value>> {
    ctx.require(READ_PERMISSION)?;
    if q.to < q.from || (q.to - q.from).num_days() > 366 {
        return Err(issue("to", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let items: Value = sqlx::query_scalar(
        "SELECT COALESCE(jsonb_agg(jsonb_build_object('batch_id', b.id, 'code', b.code, \
             'name', b.name, 'stage', b.stage, 'planned_date', b.planned_date, \
             'steps', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, \
                 'name', s.name, 'planned_start_at', s.planned_start_at, \
                 'planned_end_at', s.planned_end_at, 'status', s.status) ORDER BY s.position), \
                 '[]'::jsonb) FROM batch_steps s WHERE s.batch_id = b.id AND s.deleted_at IS NULL)) \
             ORDER BY b.planned_date, b.id), '[]'::jsonb) \
         FROM batches b WHERE b.deleted_at IS NULL AND b.stage <> 'cancelled' \
           AND b.planned_date BETWEEN $1 AND $2",
    )
    .bind(q.from)
    .bind(q.to)
    .fetch_one(&mut *tx)
    .await?;
    Ok(Json(json!({"items": items})))
}

/// Plans backward from the day the beer is ready: brew day, end of the fermentation and of the
/// conditioning. The durations come from the fermentation profile of the recipe version.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/calendar/backward-plan",
    tag = "batches",
    operation_id = "calendar_plan",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = BackwardPlan,
    responses((status = 200, description = "The dates of the stages", body = Object,
        example = json!({"brew_date": "2026-10-30", "ready_date": "2026-11-27",
            "fermentation_days": 14, "conditioning_days": 14, "stages": []})))
)]
pub async fn calendar_plan(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<BackwardPlan>,
) -> ApiResult<Json<Value>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let v = version_json(&mut tx, body.recipe_version_id)
        .await
        .map_err(|_| issue("/recipe_version_id", "not_found"))?;
    Ok(Json(backward_dates(&v, body.ready_date)))
}

// --- routes -------------------------------------------------------------------------------

/// Lists open steps for batches planned on the selected production date.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/production/today",
    tag = "batches",
    operation_id = "production_today",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("date" = NaiveDate, Query, description = "Production date (YYYY-MM-DD)")
    ),
    responses((status = 200, description = "Open steps of batches planned on the date", body = Today,
        example = json!({"date": "2027-01-10", "items": []})))
)]
pub async fn production_today(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(query): ApiQuery<TodayQuery>,
) -> ApiResult<Json<Today>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let items: Vec<TodayItem> = sqlx::query_as(
        "SELECT s.id, s.batch_id, b.code AS batch_code, b.name AS batch_name,
                b.stage AS batch_stage, s.position, s.kind, s.name,
                s.planned_start_at, s.planned_end_at, s.status
         FROM batch_steps s
         JOIN batches b
           ON b.workspace_id = s.workspace_id AND b.id = s.batch_id
         WHERE b.planned_date = $1
           AND b.deleted_at IS NULL
           AND b.stage NOT IN ('completed', 'cancelled')
           AND s.deleted_at IS NULL
           AND s.status IN ('pending', 'running')
         ORDER BY s.planned_start_at NULLS LAST, b.code, s.position",
    )
    .bind(query.date)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(Today {
        date: query.date,
        items,
    }))
}

// --- daily tank tour (API-GAP E45) -------------------------------------------------------------

/// Query of `tank_tour_get`.
#[derive(Debug, Deserialize)]
pub struct TankTourQuery {
    /// The tour date.
    pub date: NaiveDate,
    /// Only the vessels of this site. An unknown value returns an empty `items` list.
    pub site_id: Option<Uuid>,
}

/// The latest measurement of the batch in a vessel.
#[derive(Debug, Serialize, ToSchema)]
pub struct TankTourMeasurement {
    /// Stored measurement kind: `sg` (unit `SG`), `temp_c` (unit `°C`) or `ph` (unit `pH`).
    pub kind: String,
    /// Value in SI units.
    pub value: f64,
    /// Unit of the value: `SG`, `°C` or `pH`.
    pub unit: String,
    /// When it was measured.
    pub at: DateTime<Utc>,
}

/// The next planned task of the batch in a vessel.
#[derive(Debug, Serialize, ToSchema)]
pub struct TankTourTask {
    /// The batch step.
    pub step_id: Uuid,
    /// Name of the step.
    pub name: String,
    /// Step kind, as in `BatchStep.kind`.
    pub kind: String,
    /// Planned end of the step.
    pub planned_end_at: DateTime<Utc>,
}

/// An alert of a vessel in the tour.
#[derive(Debug, Serialize, ToSchema)]
pub struct TankTourAlert {
    /// Alert code.
    pub code: String,
    /// Severity: `info`, `warning` or `critical`.
    pub severity: String,
}

/// One vessel in the tour.
#[derive(Debug, Serialize, ToSchema)]
pub struct TankTourItem {
    /// The vessel.
    pub vessel_id: Uuid,
    /// Vessel name.
    pub vessel_name: String,
    /// The batch in the vessel; none when the vessel is empty.
    pub batch_id: Option<Uuid>,
    /// Name of the batch.
    pub batch_name: Option<String>,
    /// The stage of the batch in the vessel, or `empty`.
    pub status: String,
    /// Days since the batch entered the vessel; none when the vessel is empty.
    pub days_in_vessel: Option<i32>,
    /// The latest measurement of the batch; none when it has none.
    pub last_measurement: Option<TankTourMeasurement>,
    /// The next planned task of the batch; none when the vessel is empty or no task is planned.
    pub next_task: Option<TankTourTask>,
    /// Alerts of the vessel. The server decides them; the client does no calculation.
    pub alerts: Vec<TankTourAlert>,
}

/// The daily tank tour: one row per vessel.
#[derive(Debug, Serialize, ToSchema)]
pub struct TankTour {
    /// The tour date.
    pub date: NaiveDate,
    /// One row per vessel.
    pub items: Vec<TankTourItem>,
}

/// Reads the daily tank tour: for each vessel, the batch in it, its latest measurement, days in
/// vessel and alerts.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/tank-tour",
    tag = "batches",
    operation_id = "tank_tour_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("date" = NaiveDate, Query, description = "Tour date (YYYY-MM-DD)"),
        ("site_id" = Option<Uuid>, Query,
            description = "Only the vessels of this site; an unknown value returns an empty list")
    ),
    responses((status = 200, description = "The tank tour", body = TankTour,
        example = json!({"date": "2027-01-10", "items": [{
            "vessel_id": "0192f1c07a3b7000800000000000000e", "vessel_name": "FV-1",
            "batch_id": "0192f1c07a3b70008000000000000010", "batch_name": "Pale ale",
            "status": "fermenting", "days_in_vessel": 4,
            "last_measurement": {"kind": "sg", "value": 1.02, "unit": "SG",
                "at": "2027-01-10T07:30:00Z"},
            "next_task": {"step_id": "0192f1c07a3b70008000000000000020", "name": "Dry hop",
                "kind": "ferment", "planned_end_at": "2027-01-12T08:00:00Z"},
            "alerts": [{"code": "stale_measurement", "severity": "warning"}]}]})))
)]
pub async fn tank_tour_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiQuery(query): ApiQuery<TankTourQuery>,
) -> ApiResult<Json<TankTour>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    // The end of the tour date in the workspace time zone (owner decision on #993, 11.12.2026).
    // Measurements and alerts use the earlier of that time and now.
    let (end_of_day, as_of): (DateTime<Utc>, DateTime<Utc>) = sqlx::query_as(
        "SELECT eod, LEAST(eod, now())
         FROM (SELECT ($2::date + 1)::timestamp AT TIME ZONE time_zone AS eod
               FROM workspaces WHERE id = $1) calendar",
    )
    .bind(ws)
    .bind(query.date)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    let rows: Vec<TankTourRow> = sqlx::query_as(
        "SELECT v.id AS vessel_id, v.code AS vessel_name,
                b.id AS batch_id, COALESCE(NULLIF(b.name, ''), b.code) AS batch_name, b.stage,
                floor(extract(epoch FROM $3 - lower(o.period)) / 86400)::int AS days_in_vessel,
                m.kind AS m_kind, m.value AS m_value, m.measured_at AS m_at,
                fresh.at AS fresh_at, t.value AS temp_c,
                task.id AS task_id, task.name AS task_name, task.kind AS task_kind,
                task.planned_end_at AS task_end,
                COALESCE(overdue.yes, false) AS overdue
         FROM vessels v
         LEFT JOIN vessel_occupancies o
           ON o.workspace_id = v.workspace_id AND o.vessel_id = v.id AND o.status = 'actual'
          AND o.deleted_at IS NULL AND o.period @> $3
          AND EXISTS (SELECT 1 FROM batches x WHERE x.workspace_id = o.workspace_id
                      AND x.id = o.batch_id AND x.deleted_at IS NULL)
         LEFT JOIN batches b ON b.workspace_id = o.workspace_id AND b.id = o.batch_id
         LEFT JOIN LATERAL (
             SELECT kind, value, measured_at FROM measurements
             WHERE workspace_id = b.workspace_id AND batch_id = b.id
               AND kind IN ('sg', 'temp_c', 'ph') AND measured_at <= $4
             ORDER BY measured_at DESC, id DESC LIMIT 1
         ) m ON b.id IS NOT NULL
         LEFT JOIN LATERAL (
             SELECT max(measured_at) AS at FROM measurements
             WHERE workspace_id = b.workspace_id AND batch_id = b.id AND measured_at <= $4
         ) fresh ON b.id IS NOT NULL
         LEFT JOIN LATERAL (
             SELECT value FROM measurements
             WHERE workspace_id = b.workspace_id AND batch_id = b.id
               AND kind = 'temp_c' AND measured_at <= $4
             ORDER BY measured_at DESC, id DESC LIMIT 1
         ) t ON b.id IS NOT NULL
         LEFT JOIN LATERAL (
             SELECT s.id, COALESCE(NULLIF(s.name, ''), s.kind) AS name, s.kind,
                    s.planned_end_at
             FROM batch_steps s
             WHERE s.workspace_id = b.workspace_id AND s.batch_id = b.id
               AND s.deleted_at IS NULL AND s.status IN ('pending', 'running')
               AND s.planned_end_at IS NOT NULL
             ORDER BY s.position LIMIT 1
         ) task ON b.id IS NOT NULL
         LEFT JOIN LATERAL (
             SELECT true AS yes FROM batch_steps s
             WHERE s.workspace_id = b.workspace_id AND s.batch_id = b.id
               AND s.deleted_at IS NULL AND s.status IN ('pending', 'running')
               AND s.planned_end_at < $4
             LIMIT 1
         ) overdue ON b.id IS NOT NULL
         WHERE v.workspace_id = $1 AND v.deleted_at IS NULL
           AND ($2::uuid IS NULL OR v.area_id = $2)
         ORDER BY v.code, v.id",
    )
    .bind(ws)
    .bind(query.site_id)
    .bind(end_of_day)
    .bind(as_of)
    .fetch_all(&mut *tx)
    .await?;
    // Temperature rules: enabled, not muted, for the workspace, the batch or the vessel.
    let rules: Vec<(Value, i16, Option<String>, Option<Uuid>)> = sqlx::query_as(
        "SELECT condition, priority, scope_kind, scope_id FROM alert_rules
         WHERE workspace_id = $1 AND enabled AND deleted_at IS NULL
           AND (muted_until IS NULL OR muted_until <= $2)
           AND condition ->> 'measurement' = 'temp_c'
           AND (scope_kind IS NULL OR scope_kind IN ('batch', 'vessel'))",
    )
    .bind(ws)
    .bind(as_of)
    .fetch_all(&mut *tx)
    .await?;
    let rules: Vec<(Condition, i16, Option<String>, Option<Uuid>)> = rules
        .into_iter()
        .filter_map(|(raw, priority, kind, id)| {
            Condition::parse(&raw)
                .ok()
                .map(|condition| (condition, priority, kind, id))
        })
        .collect();
    let stale_after = Duration::hours(TOUR_STALE_HOURS);
    let items = rows
        .into_iter()
        .map(|row| {
            let mut alerts = Vec::new();
            if let Some(batch_id) = row.batch_id {
                // Freshness uses the newest measurement of any kind (owner decision on #993,
                // 2026-12-06). The shown measurement is the newest displayable kind
                // (`sg`, `temp_c`, `ph`), because the contract allows only those kinds.
                if row.fresh_at.is_none_or(|at| as_of - at > stale_after) {
                    alerts.push(tour_alert("stale_measurement", TOUR_DEFAULT_PRIORITY));
                }
                let fired = row.temp_c.and_then(|temp| {
                    rules
                        .iter()
                        .filter(|(condition, _, kind, id)| {
                            let in_scope = match kind.as_deref() {
                                Some("batch") => *id == Some(batch_id),
                                Some("vessel") => *id == Some(row.vessel_id),
                                _ => true,
                            };
                            in_scope && condition.fires(temp)
                        })
                        .map(|(_, priority, _, _)| *priority)
                        .min()
                });
                if let Some(priority) = fired {
                    alerts.push(tour_alert("temperature_out_of_range", priority));
                }
                if row.overdue {
                    alerts.push(tour_alert("overdue_task", TOUR_DEFAULT_PRIORITY));
                }
            }
            let last_measurement =
                row.m_kind
                    .zip(row.m_value)
                    .zip(row.m_at)
                    .map(|((kind, value), at)| TankTourMeasurement {
                        unit: measurement_unit(&kind).to_owned(),
                        kind,
                        value,
                        at,
                    });
            let next_task = match (row.task_id, row.task_name, row.task_kind, row.task_end) {
                (Some(step_id), Some(name), Some(kind), Some(planned_end_at)) => {
                    Some(TankTourTask {
                        step_id,
                        name,
                        kind,
                        planned_end_at,
                    })
                }
                _ => None,
            };
            TankTourItem {
                vessel_id: row.vessel_id,
                vessel_name: row.vessel_name,
                batch_id: row.batch_id,
                batch_name: row.batch_name,
                status: row.stage.unwrap_or_else(|| "empty".to_owned()),
                days_in_vessel: row.days_in_vessel,
                last_measurement,
                next_task,
                alerts,
            }
        })
        .collect();
    Ok(Json(TankTour {
        date: query.date,
        items,
    }))
}

/// One row of the tank tour query.
#[derive(Debug, FromRow)]
struct TankTourRow {
    vessel_id: Uuid,
    vessel_name: String,
    batch_id: Option<Uuid>,
    batch_name: Option<String>,
    stage: Option<String>,
    days_in_vessel: Option<i32>,
    m_kind: Option<String>,
    m_value: Option<f64>,
    m_at: Option<DateTime<Utc>>,
    fresh_at: Option<DateTime<Utc>>,
    temp_c: Option<f64>,
    task_id: Option<Uuid>,
    task_name: Option<String>,
    task_kind: Option<String>,
    task_end: Option<DateTime<Utc>>,
    overdue: bool,
}

/// Hours after the last measurement that give a `stale_measurement` alert (owner decision on
/// #993, 11.12.2026: 24 hours by default). A setting for each workspace needs a later contract.
const TOUR_STALE_HOURS: i64 = notifier::alert::STALE_READING_HOURS;
/// Priority of a tour alert that no alert rule gives: the `alert_rules.priority` default (2).
const TOUR_DEFAULT_PRIORITY: i16 = 2;

/// Severity of an `alert_rules.priority` (owner decision on #993: 1 critical, 2 warning, 3 info).
fn tour_alert(code: &str, priority: i16) -> TankTourAlert {
    let severity = match priority {
        1 => "critical",
        3 => "info",
        _ => "warning",
    };
    TankTourAlert {
        code: code.to_owned(),
        severity: severity.to_owned(),
    }
}

/// Unit of a stored tour measurement kind (owner decision on #993, 11.12.2026).
fn measurement_unit(kind: &str) -> &'static str {
    match kind {
        "temp_c" => "°C",
        "ph" => "pH",
        _ => "SG",
    }
}

// --- yeast harvests, production board and deviations (API-GAP batch C) ---------------------

/// A yeast harvest from a batch.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct YeastHarvest {
    /// Identifier.
    pub id: Uuid,
    /// The batch that the yeast came from.
    pub batch_id: Uuid,
    /// Generation of this harvest: the source generation plus one.
    pub generation: i32,
    /// The harvest that the pitched yeast came from (lineage); empty for a first generation.
    pub parent_harvest_id: Option<Uuid>,
    /// Yeast strain.
    pub strain_id: Option<Uuid>,
    /// Harvested amount, ml.
    pub amount_ml: f64,
    /// Viability, percent.
    pub viability_pct: Option<f64>,
    /// Harvested at.
    pub harvested_at: DateTime<Utc>,
    /// Notes.
    pub notes: Option<String>,
}

/// Body that records a yeast harvest.
#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewYeastHarvest {
    /// Harvested at.
    pub harvested_at: DateTime<Utc>,
    /// Harvested amount, ml.
    pub amount_ml: f64,
    /// Generation of the yeast that was pitched into the batch.
    pub source_generation: i32,
    /// Viability, percent.
    pub viability_pct: Option<f64>,
    /// Notes.
    pub notes: Option<String>,
    /// The yeast. Necessary when the recipe does not have exactly one linked yeast.
    pub strain_id: Option<Uuid>,
    /// The harvest that the pitched yeast came from. Default: the most recent one.
    pub parent_harvest_id: Option<Uuid>,
}

/// Filter of the yeast harvest list.
#[derive(Debug, Deserialize)]
pub struct YeastHarvestFilter {
    /// Only this strain.
    pub strain_id: Option<Uuid>,
}

/// A vessel on the production board.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct BoardVessel {
    /// Identifier.
    pub id: Uuid,
    /// Name.
    pub name: String,
}

/// One batch on the production board.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct BoardBatch {
    /// The batch.
    pub batch_id: Uuid,
    /// Name of the recipe.
    pub recipe_name: String,
    /// The vessel that holds the batch.
    pub vessel: Option<BoardVessel>,
    /// The batch is on hold: an open deviation waits for a decision.
    #[schema(required = false)]
    pub on_hold: bool,
    /// Day count of the batch in its stage.
    pub day: i32,
    /// Name of the next step.
    pub next_step: Option<String>,
    /// When the next step is due.
    pub due_at: Option<DateTime<Utc>>,
    /// Time of the last measurement of the batch (device, manual or paper). `null` when the
    /// batch has no measurement.
    pub last_reading_at: Option<DateTime<Utc>>,
    /// True when the batch has a measurement and the last one is older than 24 hours (the
    /// `stale_measurement` rule of the tank tour). The card then shows "data is old" with the
    /// time of `last_reading_at`, without an alarm colour.
    pub reading_stale: bool,
    /// Last specific gravity of the batch (unit `SG`), as stored. `null` when the batch has no
    /// gravity measurement.
    pub last_gravity_sg: Option<f64>,
    /// Last temperature of the batch in °C, as stored. `null` when the batch has no temperature
    /// measurement.
    pub last_temperature_c: Option<f64>,
}

/// A stage column of the production board.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct BoardColumn {
    /// Stage name.
    pub stage: String,
    /// The batches in this stage.
    pub batches: Vec<BoardBatch>,
}

/// All active batches grouped by stage.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ProductionBoard {
    /// One column for each stage.
    pub columns: Vec<BoardColumn>,
    /// Vessels that hold no batch.
    pub unassigned_vessels: Vec<BoardVessel>,
}

/// Default number of batches on the production board.
const BOARD_DEFAULT_LIMIT: u32 = 100;
/// Largest number of batches on the production board.
const BOARD_MAX_LIMIT: u32 = 500;

/// One row of the production board query.
#[derive(Debug, FromRow)]
struct BoardRow {
    batch_id: Uuid,
    stage: String,
    recipe_name: String,
    vessel_id: Option<Uuid>,
    vessel_name: Option<String>,
    on_hold: bool,
    day: i32,
    next_step: Option<String>,
    due_at: Option<DateTime<Utc>>,
    last_reading_at: Option<DateTime<Utc>>,
    last_gravity_sg: Option<f64>,
    last_temperature_c: Option<f64>,
}

/// Filter of the production board.
#[derive(Debug, Deserialize)]
pub struct BoardQuery {
    /// Batch status filter (default `active`).
    pub status: Option<String>,
    /// Only this vessel.
    pub vessel_id: Option<Uuid>,
    /// Largest number of batches.
    pub limit: Option<u32>,
}

/// A deviation record of a batch.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct BatchDeviation {
    /// Identifier.
    pub id: Uuid,
    /// Kind: `ingredient_amount` (the server opens it) or `manual`.
    pub kind: String,
    /// The plan line that the record refers to.
    pub line_ref: Option<String>,
    /// Planned value.
    pub planned: Option<f64>,
    /// Actual value.
    pub actual: Option<f64>,
    /// Deviation, percent.
    pub percent: Option<f64>,
    /// `open` or `resolved`.
    pub status: DeviationStatus,
    /// Note.
    pub note: Option<String>,
    /// The problem in the words of the member who opened the record (`manual`).
    pub description: Option<String>,
    /// `info`, `minor`, `major` or `critical`.
    #[schema(required = false)]
    pub severity: String,
    /// The open record keeps the batch on hold. `batchdeviation_decide` closes it.
    #[schema(required = false)]
    pub holds_batch: bool,
    /// The decision that ended the hold: `return` or `dispose`.
    pub decision: Option<String>,
    /// Opened at.
    pub opened_at: DateTime<Utc>,
    /// Resolved at.
    pub resolved_at: Option<DateTime<Utc>>,
    /// The member who resolved the record.
    pub resolved_by: Option<Uuid>,
}

/// The deviation records of a batch.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct BatchDeviationList {
    /// The records.
    pub items: Vec<BatchDeviation>,
}

/// Filter of the deviation list.
#[derive(Debug, Deserialize)]
pub struct DeviationFilter {
    /// `open` or `resolved`.
    status: Option<DeviationStatus>,
}

/// State of a deviation record.
#[derive(Debug, Clone, Copy, Deserialize, Serialize, ToSchema, sqlx::Type)]
#[serde(rename_all = "snake_case")]
#[sqlx(type_name = "text", rename_all = "snake_case")]
pub enum DeviationStatus {
    /// Not resolved.
    Open,
    /// Resolved. It cannot be reopened.
    Resolved,
}

/// Patch of a deviation record.
#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct BatchDeviationPatch {
    /// `open` or `resolved`. A resolved record cannot be reopened.
    pub status: Option<String>,
    /// Note. `null` clears the note of an open record.
    #[serde(default, deserialize_with = "present")]
    #[schema(value_type = Option<String>)]
    pub note: Option<Option<String>>,
}

/// Keeps a sent `null` (`Some(None)`) apart from a missing member (`None`).
#[allow(clippy::option_option)] // RFC 7396: `null` clears, a missing member does not change.
fn present<'de, D: serde::Deserializer<'de>>(de: D) -> Result<Option<Option<String>>, D::Error> {
    Option::<String>::deserialize(de).map(Some)
}

/// Records a yeast harvest of a batch. The generation is the source generation plus one.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/batches/{batch_id}/yeast-harvests",
    tag = "batches",
    operation_id = "yeast_harvest_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("batch_id" = Uuid, Path, description = "Batch")
    ),
    request_body = NewYeastHarvest,
    responses((status = 201, description = "The recorded harvest", body = YeastHarvest,
        example = json!({"id": "0192f1c07a3b7000800000000000000b",
            "batch_id": "0192f1c07a3b7000800000000000000c", "generation": 2,
            "parent_harvest_id": null, "strain_id": null, "amount_ml": 250.0,
            "viability_pct": 92.0, "harvested_at": "2026-11-28T12:00:00Z", "notes": null})))
)]
pub async fn yeast_harvest_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, batch_id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewYeastHarvest>,
) -> ApiResult<Response> {
    ctx.require(YEAST_HARVEST_WRITE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    if !body.amount_ml.is_finite() || body.amount_ml <= 0.0 {
        return Err(issue("/amount_ml", "out_of_range"));
    }
    if body
        .viability_pct
        .is_some_and(|v| !(0.0..=100.0).contains(&v))
    {
        return Err(issue("/viability_pct", "out_of_range"));
    }
    let generation = body
        .source_generation
        .checked_add(1)
        .filter(|_| body.source_generation >= 0)
        .ok_or_else(|| issue("/source_generation", "out_of_range"))?;
    if let Err(e) = db::validate_measured_at(body.harvested_at, Utc::now()) {
        return Err(issue("/harvested_at", measured_at_code(e)));
    }
    let mut tx = ctx.begin(&state.db).await?;
    // Yeast harvests are for Business workspaces only (owner decision, 06.12.2026).
    require_business(&mut tx, ws).await?;
    // The lock keeps a stage transition away until the harvest is stored.
    let batch = fetch_batch(&mut tx, batch_id, true).await?;
    if matches!(batch.stage.as_str(), "planned" | "cancelled") {
        return Err(issue("/batch_id", "invalid_state"));
    }
    let strain = harvest_strain(&mut tx, batch.recipe_version_id, body.strain_id).await?;
    let parent = harvest_parent(&mut tx, ws, strain, &body).await?;
    let id = Uuid::now_v7();
    let harvest: YeastHarvest = sqlx::query_as(
        "INSERT INTO yeast_generations (id, workspace_id, yeast_ingredient_id, generation, \
             parent_id, source_batch_id, harvested_at, slurry_ml, viability_pct, notes, \
             created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11) \
         RETURNING id, source_batch_id AS batch_id, generation, parent_id AS parent_harvest_id, \
             yeast_ingredient_id AS strain_id, slurry_ml AS amount_ml, viability_pct, \
             harvested_at, notes",
    )
    .bind(id)
    .bind(ws)
    .bind(strain)
    .bind(generation)
    .bind(parent)
    .bind(batch_id)
    .bind(body.harvested_at)
    .bind(body.amount_ml)
    .bind(body.viability_pct)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(constraint_error)?;
    receive_harvest_lot(&mut tx, ws, ctx.identity.user_id, &batch, &harvest).await?;
    batch_event(
        &mut tx,
        ws,
        "batch.yeast_harvested",
        batch_id,
        batch.version,
        Some(json!({"harvest_id": harvest.id})),
    )
    .await?;
    crate::oauth::verify::audit_write(&mut tx, &ctx.identity, ws, "yeast_generation", harvest.id)
        .await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(harvest)).into_response())
}

/// The yeast strain of a harvest. The only linked yeast line of the recipe version gives it. In
/// each other case the request must name the yeast (owner decision, 12.12.2026).
async fn harvest_strain(
    tx: &mut PgConnection,
    version: Uuid,
    named: Option<Uuid>,
) -> ApiResult<Uuid> {
    let lines: Vec<Option<Uuid>> = sqlx::query_scalar(
        "SELECT ingredient_id FROM recipe_yeasts \
         WHERE recipe_version_id = $1 AND deleted_at IS NULL",
    )
    .bind(version)
    .fetch_all(&mut *tx)
    .await?;
    if let [Some(strain)] = lines[..] {
        return match named {
            Some(other) if other != strain => Err(issue("/strain_id", "not_in_recipe")),
            _ => Ok(strain),
        };
    }
    let named = named.ok_or_else(|| issue("/batch_id", "yeast_ambiguous"))?;
    // With linked lines only, the named yeast must be one of them.
    if !lines.is_empty() && lines.iter().all(Option::is_some) && !lines.contains(&Some(named)) {
        return Err(issue("/strain_id", "not_in_recipe"));
    }
    let is_yeast: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM ingredients \
         WHERE id = $1 AND kind = 'yeast' AND deleted_at IS NULL)",
    )
    .bind(named)
    .fetch_one(tx)
    .await?;
    if is_yeast {
        Ok(named)
    } else {
        Err(issue("/strain_id", "not_found"))
    }
}

/// The parent of a new harvest: the named harvest, or else the most recent earlier one. The
/// database accepts a parent only of the same yeast and from exactly one generation earlier.
async fn harvest_parent(
    tx: &mut PgConnection,
    ws: Uuid,
    strain: Uuid,
    body: &NewYeastHarvest,
) -> ApiResult<Option<Uuid>> {
    let parent: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM yeast_generations \
         WHERE workspace_id = $1 AND yeast_ingredient_id = $2 AND generation = $3 \
           AND (($5::uuid IS NULL AND harvested_at < $4) OR id = $5) \
           AND slurry_ml IS NOT NULL AND deleted_at IS NULL \
           AND (source_batch_id IS NOT NULL OR source_batch_snapshot ->> 'id' IS NOT NULL) \
         ORDER BY harvested_at DESC, id DESC LIMIT 1",
    )
    .bind(ws)
    .bind(strain)
    .bind(body.source_generation)
    .bind(body.harvested_at)
    .bind(body.parent_harvest_id)
    .fetch_optional(tx)
    .await?;
    if body.parent_harvest_id.is_some() && parent.is_none() {
        return Err(issue("/parent_harvest_id", "not_found"));
    }
    Ok(parent)
}

/// Each harvest is a new stock lot in litres (owner decision, 06.12.2026). The lot has the
/// identifier of the harvest, so no other column is necessary to connect them.
async fn receive_harvest_lot(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    batch: &Batch,
    harvest: &YeastHarvest,
) -> ApiResult<()> {
    let id = harvest.id.simple().to_string();
    // The end of a UUID v7 is random: it keeps two lot codes of one batch apart.
    let code = format!("{}-G{}-{}", batch.code, harvest.generation, &id[20..]);
    sqlx::query(
        "INSERT INTO stock_lots (id, workspace_id, ingredient_id, lot_code, received_on, unit, \
             created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, 'l', $6, $6)",
    )
    .bind(harvest.id)
    .bind(ws)
    .bind(harvest.strain_id)
    .bind(code)
    .bind(harvest.harvested_at.date_naive())
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    sqlx::query(
        "INSERT INTO stock_movements (id, workspace_id, lot_id, kind, quantity, batch_id, \
             occurred_at, created_by) \
         VALUES ($1, $2, $3, 'receive', $4, $5, $6, $7)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(harvest.id)
    .bind(harvest.amount_ml / 1000.0)
    .bind(batch.id)
    .bind(harvest.harvested_at)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

/// Lists yeast harvests with their lineage.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/yeast-harvests",
    tag = "batches",
    operation_id = "yeast_harvest_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("strain_id" = Option<Uuid>, Query, description = "Only this yeast strain"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")
    ),
    responses((status = 200, description = "A page of yeast harvests", body = Page<YeastHarvest>,
        example = json!({"items": [{"id": "0192f1c07a3b7000800000000000000b",
            "batch_id": "0192f1c07a3b7000800000000000000c", "generation": 2,
            "parent_harvest_id": "0192f1c07a3b7000800000000000000d", "strain_id": null,
            "amount_ml": 250.0, "viability_pct": 92.0,
            "harvested_at": "2026-11-28T12:00:00Z", "notes": null}], "next_cursor": null})))
)]
pub async fn yeast_harvest_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<YeastHarvestFilter>,
) -> ApiResult<Json<Page<YeastHarvest>>> {
    ctx.require(READ_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    // A deleted source batch keeps its original ID in the harvest snapshot.
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT id, COALESCE(source_batch_id, (source_batch_snapshot ->> 'id')::uuid) AS batch_id, \
                generation, parent_id AS parent_harvest_id, \
                yeast_ingredient_id AS strain_id, slurry_ml AS amount_ml, viability_pct, \
                harvested_at, notes \
         FROM yeast_generations \
         WHERE workspace_id = $1 AND deleted_at IS NULL \
           AND (source_batch_id IS NOT NULL OR source_batch_snapshot ->> 'id' IS NOT NULL) \
           AND slurry_ml IS NOT NULL \
           AND ($2::uuid IS NULL OR yeast_ingredient_id = $2) \
           AND ($3::uuid IS NULL OR id {cmp} $3) \
         ORDER BY id {dir} LIMIT $4"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let harvests = sqlx::query_as(sql)
        .bind(ws)
        .bind(filter.strain_id)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(
        harvests,
        paging.limit,
        &paging.sort,
        |harvest: &YeastHarvest| id_cursor(harvest.id),
    )))
}

/// Returns all active batches grouped by stage, with vessel, day count and next step.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/production/board",
    tag = "batches",
    operation_id = "production_board_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "Batch status filter (default `active`)"),
        ("vessel_id" = Option<Uuid>, Query, description = "Only this vessel"),
        ("limit" = Option<u32>, Query, description = "Largest number of batches")
    ),
    responses((status = 200, description = "The production board", body = ProductionBoard,
        example = json!({"columns": [{"stage": "fermenting", "batches": [{
            "batch_id": "0192f1c07a3b7000800000000000000c", "recipe_name": "Pale Ale",
            "vessel": {"id": "0192f1c07a3b7000800000000000000e", "name": "FV-1"}, "on_hold": false, "day": 3,
            "next_step": "Dry hop", "due_at": "2026-11-30T09:00:00Z",
            "last_reading_at": "2026-11-29T08:20:00Z", "reading_stale": true,
            "last_gravity_sg": 1.02, "last_temperature_c": 19.5}]}],
            "unassigned_vessels": []})))
)]
pub async fn production_board_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiQuery(query): ApiQuery<BoardQuery>,
) -> ApiResult<Json<ProductionBoard>> {
    ctx.require(READ_PERMISSION)?;
    let limit = query.limit.unwrap_or(BOARD_DEFAULT_LIMIT);
    if !(1..=BOARD_MAX_LIMIT).contains(&limit) {
        return Err(ApiError::validation(vec![
            FieldIssue::new("limit", "out_of_range")
                .with_params(json!({"min": 1, "max": BOARD_MAX_LIMIT})),
        ]));
    }
    // `active` (default): every stage but `completed` and `cancelled`; `all`: every stage; or
    // one stage name.
    let status = query.status.as_deref().unwrap_or("active");
    let stage_filter = match status {
        "active" | "all" => None,
        s if STAGES.contains(&s) => Some(s),
        _ => return Err(issue("status", "invalid_value")),
    };
    let mut tx = ctx.begin(&state.db).await?;
    // The board is for Business workspaces only (owner decision K21, 13.12.2026).
    require_business(&mut tx, ws).await?;
    // One row for each open vessel occupancy of a batch; a batch without a vessel gives one row.
    // `next_step` and `due_at` come from the batch plan only (owner decision K22, 13.12.2026).
    let rows: Vec<BoardRow> = sqlx::query_as(
        "WITH picked AS (
             SELECT b.id, b.code, b.stage, b.created_at, r.name AS recipe_name
             FROM batches b
             JOIN recipe_versions rv ON rv.workspace_id = b.workspace_id
                                    AND rv.id = b.recipe_version_id
             JOIN recipes r ON r.workspace_id = rv.workspace_id AND r.id = rv.recipe_id
             WHERE b.workspace_id = $1 AND b.deleted_at IS NULL
               AND ($2 = 'all' OR $3::text IS NOT NULL
                    OR b.stage NOT IN ('completed', 'cancelled'))
               AND ($3::text IS NULL OR b.stage = $3)
               AND ($4::uuid IS NULL OR EXISTS (
                   SELECT 1 FROM vessel_occupancies o
                   WHERE o.workspace_id = b.workspace_id AND o.batch_id = b.id
                     AND o.vessel_id = $4 AND o.status = 'actual'
                     AND o.deleted_at IS NULL AND o.period @> now()))
             ORDER BY array_position($5::text[], b.stage), b.code, b.id
             LIMIT $6
         )
         SELECT p.id AS batch_id, p.stage, p.recipe_name,
                v.id AS vessel_id, v.code AS vessel_name,
                EXISTS (SELECT 1 FROM deviations d
                        WHERE d.workspace_id = $1 AND d.batch_id = p.id AND d.holds_batch
                          AND d.status = 'open' AND d.deleted_at IS NULL) AS on_hold,
                floor(extract(epoch FROM now() - COALESCE(
                    (SELECT max(e.occurred_at) FROM stage_events e
                     WHERE e.workspace_id = $1 AND e.batch_id = p.id),
                    p.created_at)) / 86400)::int AS day,
                step.next_step, step.due_at,
                (SELECT max(m.measured_at) FROM measurements m
                 WHERE m.workspace_id = $1 AND m.batch_id = p.id
                   AND m.measured_at <= now()) AS last_reading_at,
                (SELECT m.value FROM measurements m
                 WHERE m.workspace_id = $1 AND m.batch_id = p.id AND m.kind = 'sg'
                   AND m.measured_at <= now()
                 ORDER BY m.measured_at DESC, m.id DESC LIMIT 1) AS last_gravity_sg,
                (SELECT m.value FROM measurements m
                 WHERE m.workspace_id = $1 AND m.batch_id = p.id AND m.kind = 'temp_c'
                   AND m.measured_at <= now()
                 ORDER BY m.measured_at DESC, m.id DESC LIMIT 1) AS last_temperature_c
         FROM picked p
         LEFT JOIN vessel_occupancies o
           ON o.workspace_id = $1 AND o.batch_id = p.id AND o.status = 'actual'
          AND o.deleted_at IS NULL AND o.period @> now()
          AND ($4::uuid IS NULL OR o.vessel_id = $4)
         LEFT JOIN vessels v ON v.workspace_id = o.workspace_id AND v.id = o.vessel_id
         LEFT JOIN LATERAL (
             SELECT COALESCE(NULLIF(s.name, ''), s.kind) AS next_step,
                    s.planned_start_at AS due_at
             FROM batch_steps s
             WHERE s.workspace_id = $1 AND s.batch_id = p.id AND s.deleted_at IS NULL
               AND s.status IN ('pending', 'running')
             ORDER BY s.position LIMIT 1
         ) step ON true
         ORDER BY array_position($5::text[], p.stage), p.code, p.id, v.code",
    )
    .bind(ws)
    .bind(status)
    .bind(stage_filter)
    .bind(query.vessel_id)
    .bind(STAGES)
    .bind(i64::from(limit))
    .fetch_all(&mut *tx)
    .await?;
    let unassigned_vessels = sqlx::query_as::<_, (Uuid, String)>(
        "SELECT v.id, v.code FROM vessels v
         WHERE v.workspace_id = $1 AND v.deleted_at IS NULL AND v.kind <> 'keg_store'
           AND ($2::uuid IS NULL OR v.id = $2)
           AND NOT EXISTS (
               SELECT 1 FROM vessel_occupancies o
               WHERE o.workspace_id = v.workspace_id AND o.vessel_id = v.id
                 AND o.status = 'actual' AND o.deleted_at IS NULL AND o.period @> now())
         ORDER BY v.code, v.id",
    )
    .bind(ws)
    .bind(query.vessel_id)
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .map(|(id, name)| BoardVessel { id, name })
    .collect();
    let now = Utc::now();
    let stale_after = Duration::hours(TOUR_STALE_HOURS);
    let mut columns: Vec<BoardColumn> = Vec::new();
    for row in rows {
        let batch = BoardBatch {
            batch_id: row.batch_id,
            recipe_name: row.recipe_name,
            vessel: row
                .vessel_id
                .zip(row.vessel_name)
                .map(|(id, name)| BoardVessel { id, name }),
            on_hold: row.on_hold,
            day: row.day,
            next_step: row.next_step,
            due_at: row.due_at,
            last_reading_at: row.last_reading_at,
            reading_stale: row.last_reading_at.is_some_and(|at| now - at > stale_after),
            last_gravity_sg: row.last_gravity_sg,
            last_temperature_c: row.last_temperature_c,
        };
        match columns.last_mut() {
            Some(column) if column.stage == row.stage => column.batches.push(batch),
            _ => columns.push(BoardColumn {
                stage: row.stage,
                batches: vec![batch],
            }),
        }
    }
    Ok(Json(ProductionBoard {
        columns,
        unassigned_vessels,
    }))
}

/// Lists the deviation records of a batch. Business mode only.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/deviations",
    tag = "batches",
    operation_id = "batchdeviation_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("status" = Option<String>, Query, description = "`open` or `resolved`")
    ),
    responses((status = 200, description = "The deviation records", body = BatchDeviationList,
        example = json!({"items": [{"id": "0192f1c07a3b7000800000000000000b",
            "kind": "ingredient_amount", "line_ref": "fermentable:0192f1c07a3b7000800000000000000f",
            "planned": 5.0, "actual": 5.4, "percent": 8.0, "status": "open", "note": null,
            "description": null, "severity": "info", "holds_batch": false, "decision": null,
            "opened_at": "2026-11-28T12:00:00Z", "resolved_at": null, "resolved_by": null}]})))
)]
pub async fn batchdeviation_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(filter): ApiQuery<DeviationFilter>,
) -> ApiResult<Json<BatchDeviationList>> {
    ctx.require(READ_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let status = filter.status.map(|status| match status {
        DeviationStatus::Open => "open",
        DeviationStatus::Resolved => "closed",
    });
    let mut tx = ctx.begin(&state.db).await?;
    require_business(&mut tx, ws).await?;
    fetch_batch(&mut tx, id, false).await?;
    // An open ingredient deviation and its actual amount change in the same transaction.
    // A closed record has no snapshot of the quantity at the time of the deviation.
    let sql = deviation_sql(
        "AND ($3::text IS NULL OR d.status = $3) ORDER BY d.created_at DESC, d.id DESC",
    );
    let items = sqlx::query_as(sql)
        .bind(id)
        .bind(ws)
        .bind(status)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(BatchDeviationList { items }))
}

/// The deviation records of batch `$1` in workspace `$2`, narrowed by `tail`.
/// `tail` is fixed text of this module, never input.
pub(crate) fn deviation_sql(tail: &str) -> sqlx::AssertSqlSafe<String> {
    sqlx::AssertSqlSafe(format!(
        "SELECT d.id, d.kind, a.line_kind || ':' || a.line_id AS line_ref, \
                a.planned_amount_kg AS planned, \
                CASE WHEN d.kind = 'ingredient_amount' AND d.status = 'open' \
                     THEN a.actual_amount_kg END AS actual, \
                CASE WHEN d.kind = 'ingredient_amount' AND d.status = 'open' \
                          AND a.planned_amount_kg > 0 \
                     THEN (a.actual_amount_kg - a.planned_amount_kg) / a.planned_amount_kg * 100.0 \
                END AS percent, \
                CASE WHEN d.status = 'closed' THEN 'resolved' ELSE d.status END AS status, \
                d.closure_note AS note, \
                CASE WHEN d.kind = 'manual' THEN d.description END AS description, \
                d.severity, d.holds_batch, d.decision, d.created_at AS opened_at, \
                d.closed_at AS resolved_at, d.closed_by AS resolved_by \
         FROM deviations d \
         LEFT JOIN ({ACTUAL_SQL}) a ON a.id = d.actual_id \
         WHERE d.workspace_id = $2 AND d.batch_id = $1 AND d.deleted_at IS NULL {tail}"
    ))
}

/// Changes the status or the note of a deviation record. A resolved record cannot be reopened. A
/// record that holds the batch closes only with a decision (`batchdeviation_decide`). Business
/// mode only.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/deviations/{deviation_id}",
    tag = "batches",
    operation_id = "batchdeviation_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("deviation_id" = Uuid, Path, description = "Deviation record")
    ),
    request_body(content = BatchDeviationPatch, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated record", body = BatchDeviation,
        example = json!({"id": "0192f1c07a3b7000800000000000000b", "kind": "gravity_miss",
            "line_ref": null, "planned": 1.052, "actual": 1.046, "percent": null,
            "status": "resolved", "note": "Mash time corrected", "description": null,
            "severity": "info", "holds_batch": false, "decision": null,
            "opened_at": "2026-11-28T12:00:00Z", "resolved_at": "2026-11-29T09:00:00Z",
            "resolved_by": "0192f1c07a3b70008000000000000010"})))
)]
pub async fn batchdeviation_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, deviation)): Path<(Uuid, Uuid, Uuid)>,
    MergePatch(patch): MergePatch<BatchDeviationPatch>,
) -> ApiResult<Json<BatchDeviation>> {
    ctx.require(RECORD_PERMISSION)?;
    let ws = workspace(&ctx)?;
    if patch
        .status
        .as_deref()
        .is_some_and(|s| !matches!(s, "open" | "resolved"))
    {
        return Err(issue("/status", "invalid_value"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    require_business(&mut tx, ws).await?;
    fetch_batch(&mut tx, id, false).await?;
    let (status, stored_note, holds): (String, Option<String>, bool) = sqlx::query_as(
        "SELECT status, closure_note, holds_batch FROM deviations WHERE workspace_id = $1 AND batch_id = $2 \
         AND id = $3 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(ws)
    .bind(id)
    .bind(deviation)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    if status == "closed" && patch.status.as_deref() == Some("open") {
        return Err(issue("/status", "cannot_reopen"));
    }
    if holds && status == "open" && patch.status.as_deref() == Some("resolved") {
        return Err(conflict("/status", "decision_required"));
    }
    let set_note = patch.note.is_some();
    let note = patch.note.flatten().map(|n| n.trim().to_owned());
    if patch.status.as_deref() == Some("resolved") && note.as_deref().is_none_or(str::is_empty) {
        return Err(issue("/note", "required"));
    }
    // A resolution is final: a wrong one is corrected by a new record (owner decision, #1001).
    if status == "closed" && set_note && stored_note != note {
        return Err(issue("/note", "resolved_read_only"));
    }
    let resolve = patch.status.as_deref() == Some("resolved") && status != "closed";
    sqlx::query(
        "UPDATE deviations SET \
             closure_note = CASE WHEN $7 THEN $4 ELSE closure_note END, updated_by = $6, \
             status = CASE WHEN $5 THEN 'closed' ELSE status END, \
             closed_at = CASE WHEN $5 THEN now() ELSE closed_at END, \
             closed_by = CASE WHEN $5 THEN $6 ELSE closed_by END \
         WHERE workspace_id = $1 AND batch_id = $2 AND id = $3 AND deleted_at IS NULL",
    )
    .bind(ws)
    .bind(id)
    .bind(deviation)
    .bind(note)
    .bind(resolve)
    .bind(ctx.identity.user_id)
    .bind(set_note)
    .execute(&mut *tx)
    .await?;
    let sql = deviation_sql("AND d.id = $3");
    let result = sqlx::query_as(sql)
        .bind(id)
        .bind(ws)
        .bind(deviation)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(Json(result))
}

/// The batch routes, wrapped with the sign-in and idempotency layers.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/batches"), post(batch_create))
            .route(
                &format!("{WS}/batches/{{id}}/actuals"),
                post(batchactual_create),
            )
            .route(
                &format!("{WS}/batches/{{id}}/quality/release"),
                post(batchquality_release),
            )
            .route(
                &format!("{WS}/batches/{{id}}/yeast-harvests"),
                post(yeast_harvest_create),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/batches"), get(batch_list))
        .route(
            &format!("{WS}/batches/{{id}}"),
            get(batch_get).patch(batch_update).delete(batch_delete),
        )
        .route(
            &format!("{WS}/batches/{{id}}/transitions"),
            post(batch_transition),
        )
        .route(&format!("{WS}/batches/{{id}}/steps"), get(batchstep_list))
        .route(
            &format!("{WS}/batches/{{id}}/steps/{{step_id}}"),
            axum::routing::patch(batchstep_update),
        )
        .route(
            &format!("{WS}/batches/{{id}}/actuals"),
            get(batchactual_list),
        )
        .route(
            &format!("{WS}/batches/{{id}}/actuals/{{line_kind}}/{{line_id}}"),
            put(batchactual_put),
        )
        .route(
            &format!("{WS}/batches/{{id}}/measurements"),
            get(measurement_list).post(measurement_create),
        )
        .route(&format!("{WS}/batches/{{id}}/summary"), get(batch_summary))
        .route(
            &format!("{WS}/batches/{{id}}/quality"),
            get(batchquality_get),
        )
        .route(
            &format!("{WS}/batches/{{id}}/quality/results/{{parameter}}"),
            put(batchquality_result_put),
        )
        .route(
            &format!("{WS}/batches/{{id}}/deviations"),
            get(batchdeviation_list),
        )
        .route(
            &format!("{WS}/batches/{{id}}/deviations/{{deviation_id}}"),
            axum::routing::patch(batchdeviation_update),
        )
        .route(&format!("{WS}/tank-tour"), get(tank_tour_get))
        .route(&format!("{WS}/yeast-harvests"), get(yeast_harvest_list))
        .route(&format!("{WS}/production/today"), get(production_today))
        .route(&format!("{WS}/production/board"), get(production_board_get))
        .route(&format!("{WS}/today"), get(today_get))
        .route(&format!("{WS}/calendar"), get(calendar_list))
        .route(&format!("{WS}/calendar/backward-plan"), post(calendar_plan));
    crate::authenticated(state, creates.merge(others))
}

// --- quality and release (API-GAP E21, #995) ----------------------------------------------
// Owner decisions: K24 (a new result supersedes the old one; the old row stays for audit),
// K28 (`outcome` in place of `pass`), K29 (a `fail` result blocks the release). A result is
// checked against the recipe limits only; a parameter without a limit gives `unknown`.

/// A spec limit of one quality parameter.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct QualityLimit {
    /// `og`, `fg`, `abv`, `ibu`, `color`, `ph`.
    pub parameter: String,
    pub min: Option<f64>,
    pub max: Option<f64>,
    pub unit: String,
}

/// The state of a laboratory result against the recipe limit.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum QualityOutcome {
    /// The value is inside the recipe limit.
    Pass,
    /// The value is outside the recipe limit.
    Fail,
    /// The recipe has no limit for the parameter.
    Unknown,
}

/// A laboratory result of a batch.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct QualityResult {
    pub parameter: String,
    pub value: f64,
    pub unit: String,
    pub method: Option<String>,
    pub measured_at: DateTime<Utc>,
    pub note: Option<String>,
    /// The value against the recipe limit: `pass`, `fail`, or `unknown` when the recipe has no
    /// limit for the parameter.
    pub outcome: QualityOutcome,
    /// Deviation record opened by an out-of-spec value. Always empty in this version.
    pub deviation_id: Option<Uuid>,
}

/// The release record of a batch.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct QualityRelease {
    /// `released`, `held`, `rejected`.
    pub decision: String,
    pub reason: Option<String>,
    pub decided_by: Uuid,
    pub decided_at: DateTime<Utc>,
}

/// Quality of a batch: spec limits, laboratory results and release state.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct BatchQuality {
    pub batch_id: Uuid,
    pub limits: Vec<QualityLimit>,
    pub results: Vec<QualityResult>,
    /// `pending`, `released`, `held`, `rejected`.
    pub release_state: String,
    pub release: Option<QualityRelease>,
}

/// Body of `batchquality_result_put`.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct QualityResultBody {
    pub value: f64,
    pub unit: String,
    pub method: Option<String>,
    pub measured_at: DateTime<Utc>,
    pub note: Option<String>,
}

/// Body of `batchquality_release`.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct QualityReleaseBody {
    /// `released`, `held`, `rejected`.
    pub decision: String,
    pub reason: Option<String>,
}

/// Quality parameters of the API: the API name, the `lab_results.parameter` name and the unit.
/// The server does not convert units: a result in another unit is refused.
pub(crate) const QUALITY_PARAMETERS: &[(&str, &str, &str)] = &[
    ("og", "og", "sg"),
    ("fg", "fg", "sg"),
    ("abv", "abv_pct", "%"),
    ("ibu", "ibu", "IBU"),
    ("color", "srm", "SRM"),
    ("ph", "ph", "pH"),
];
/// `lab_results.source` values that `method` can name. No `method` gives `in_house`.
const QUALITY_METHODS: &[&str] = &["lab", "in_house", "tasting"];
/// Longest note of a laboratory result, in characters.
const QUALITY_NOTE_MAX: usize = 4000;

/// The API name and unit of a stored parameter. Other stored parameters (for example
/// `co2_vols`) are not in the contract and are not shown.
pub(crate) fn quality_parameter(stored: &str) -> Option<(String, String)> {
    QUALITY_PARAMETERS
        .iter()
        .find(|(_, db, _)| *db == stored)
        .map(|(api, _, unit)| ((*api).to_owned(), (*unit).to_owned()))
}

pub(crate) fn quality_outcome(value: f64, min: Option<f64>, max: Option<f64>) -> QualityOutcome {
    if min.is_none() && max.is_none() {
        QualityOutcome::Unknown
    } else if min.is_some_and(|m| value < m) || max.is_some_and(|m| value > m) {
        QualityOutcome::Fail
    } else {
        QualityOutcome::Pass
    }
}

/// A current laboratory result with the recipe limit of its parameter.
#[derive(Debug, FromRow)]
struct LabRow {
    parameter: String,
    value: f64,
    source: String,
    measured_at: DateTime<Utc>,
    notes: Option<String>,
    min_value: Option<f64>,
    max_value: Option<f64>,
}

impl LabRow {
    fn result(self) -> Option<QualityResult> {
        let (parameter, unit) = quality_parameter(&self.parameter)?;
        Some(QualityResult {
            parameter,
            value: self.value,
            unit,
            method: Some(self.source),
            measured_at: self.measured_at,
            note: self.notes,
            outcome: quality_outcome(self.value, self.min_value, self.max_value),
            deviation_id: None,
        })
    }
}

/// The current results: rows that no other row corrects. `$1` is the batch.
const CURRENT_LAB_SQL: &str = "SELECT l.parameter, l.value, l.source, l.measured_at, l.notes, \
            q.min_value, q.max_value \
     FROM lab_results l \
     JOIN batches b ON b.workspace_id = l.workspace_id AND b.id = l.batch_id \
     JOIN recipe_versions rv ON rv.workspace_id = b.workspace_id AND rv.id = b.recipe_version_id \
     LEFT JOIN quality_specs q ON q.workspace_id = l.workspace_id AND q.recipe_id = rv.recipe_id \
                              AND q.parameter = l.parameter AND q.deleted_at IS NULL \
     WHERE l.batch_id = $1 \
       AND NOT EXISTS (SELECT 1 FROM lab_results c \
                       WHERE c.workspace_id = l.workspace_id AND c.corrects_id = l.id)";

pub(crate) async fn current_results(
    tx: &mut PgConnection,
    batch_id: Uuid,
) -> ApiResult<Vec<QualityResult>> {
    let rows: Vec<LabRow> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{CURRENT_LAB_SQL} ORDER BY l.parameter"
    )))
    .bind(batch_id)
    .fetch_all(&mut *tx)
    .await?;
    let mut results: Vec<QualityResult> = rows.into_iter().filter_map(LabRow::result).collect();
    results.sort_by(|a, b| a.parameter.cmp(&b.parameter));
    Ok(results)
}

/// Keeps the target ranges of the recipe until the end of the transaction. A change of a range
/// takes the opposite lock, so a decision and a change of the range come one after the other.
async fn lock_quality_specs(tx: &mut PgConnection, recipe_id: Uuid) -> ApiResult<()> {
    sqlx::query("SELECT 1 FROM recipes WHERE id = $1 FOR SHARE")
        .bind(recipe_id)
        .execute(tx)
        .await?;
    Ok(())
}

/// The latest release decision of a batch.
async fn latest_release(
    tx: &mut PgConnection,
    batch_id: Uuid,
) -> ApiResult<Option<QualityRelease>> {
    let row: Option<(String, Option<String>, Uuid, DateTime<Utc>)> = sqlx::query_as(
        "SELECT decision, reason, decided_by, decided_at FROM releases
         WHERE batch_id = $1
         ORDER BY decided_at DESC, created_at DESC, id DESC LIMIT 1",
    )
    .bind(batch_id)
    .fetch_optional(&mut *tx)
    .await?;
    Ok(row.map(
        |(decision, reason, decided_by, decided_at)| QualityRelease {
            decision,
            reason,
            decided_by,
            decided_at,
        },
    ))
}

/// Reads the quality specification, laboratory results and release state of a batch.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/quality",
    tag = "batches",
    operation_id = "batchquality_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch")
    ),
    responses((status = 200, description = "The quality of the batch", body = BatchQuality,
        example = json!({"batch_id": "0192f1c07a3b7000800000000000000a",
            "limits": [{"parameter": "og", "min": 1.048, "max": 1.054, "unit": "sg"}],
            "results": [{"parameter": "og", "value": 1.056, "unit": "sg", "method": "lab",
                "measured_at": "2026-12-01T09:00:00Z", "note": null, "outcome": "fail",
                "deviation_id": null}],
            "release_state": "pending", "release": null})))
)]
pub async fn batchquality_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<BatchQuality>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let batch = fetch_batch(&mut tx, id, false).await?;
    let limits: Vec<(String, Option<f64>, Option<f64>)> = sqlx::query_as(
        "SELECT parameter, min_value, max_value FROM quality_specs
         WHERE recipe_id = $1 AND deleted_at IS NULL ORDER BY parameter",
    )
    .bind(batch.recipe_id)
    .fetch_all(&mut *tx)
    .await?;
    let mut limits: Vec<QualityLimit> = limits
        .into_iter()
        .filter_map(|(stored, min, max)| {
            let (parameter, unit) = quality_parameter(&stored)?;
            Some(QualityLimit {
                parameter,
                min,
                max,
                unit,
            })
        })
        .collect();
    limits.sort_by(|a, b| a.parameter.cmp(&b.parameter));
    let results = current_results(&mut tx, id).await?;
    let release = latest_release(&mut tx, id).await?;
    Ok(Json(BatchQuality {
        batch_id: id,
        limits,
        results,
        release_state: release
            .as_ref()
            .map_or_else(|| "pending".to_owned(), |r| r.decision.clone()),
        release,
    }))
}

/// Records a laboratory result. A new result for the same parameter supersedes the current one;
/// the old result stays for audit. `outcome` compares the value with the recipe limit. The unit
/// must be the unit of the parameter (`sg`, `%`, `IBU`, `SRM`, `pH`); the server does not
/// convert it. `method` is `lab`, `in_house` (default) or `tasting`.
#[utoipa::path(
    put,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/quality/results/{parameter}",
    tag = "batches",
    operation_id = "batchquality_result_put",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("parameter" = String, Path, description = "`og`, `fg`, `abv`, `ibu`, `color`, `ph`")
    ),
    request_body = QualityResultBody,
    responses((status = 200, description = "The laboratory result", body = QualityResult,
        example = json!({"parameter": "og", "value": 1.056, "unit": "sg", "method": "lab",
            "measured_at": "2026-12-01T09:00:00Z", "note": null, "outcome": "fail",
            "deviation_id": null})))
)]
pub async fn batchquality_result_put(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id, parameter)): Path<(Uuid, Uuid, String)>,
    ApiJson(body): ApiJson<QualityResultBody>,
) -> ApiResult<Json<QualityResult>> {
    ctx.require(RECORD_PERMISSION)?;
    let Some(&(_, stored, unit)) = QUALITY_PARAMETERS
        .iter()
        .find(|(api, _, _)| *api == parameter)
    else {
        return Err(issue("/parameter", "invalid_value"));
    };
    let mut issues = Vec::new();
    if !body.value.is_finite() {
        issues.push(FieldIssue::new("/value", "invalid_value"));
    }
    if !body.unit.trim().eq_ignore_ascii_case(unit) {
        issues.push(FieldIssue::new("/unit", "unit_mismatch").with_params(json!({"unit": unit})));
    }
    let source = body.method.as_deref().unwrap_or("in_house");
    if !QUALITY_METHODS.contains(&source) {
        issues.push(FieldIssue::new("/method", "invalid_value"));
    }
    if body
        .note
        .as_deref()
        .is_some_and(|n| n.chars().count() > QUALITY_NOTE_MAX)
    {
        issues.push(FieldIssue::new("/note", "length_out_of_range"));
    }
    if !issues.is_empty() {
        return Err(ApiError::validation(issues));
    }
    let mut tx = ctx.begin(&state.db).await?;
    // The batch lock orders writers of one batch, so one row stays current per parameter.
    let batch = fetch_batch(&mut tx, id, true).await?;
    lock_quality_specs(&mut tx, batch.recipe_id).await?;
    let current: Option<Uuid> = sqlx::query_scalar(
        "SELECT l.id FROM lab_results l
         WHERE l.batch_id = $1 AND l.parameter = $2
           AND NOT EXISTS (SELECT 1 FROM lab_results c
                           WHERE c.workspace_id = l.workspace_id AND c.corrects_id = l.id)
         ORDER BY l.created_at DESC, l.id DESC LIMIT 1",
    )
    .bind(id)
    .bind(stored)
    .fetch_optional(&mut *tx)
    .await?;
    let row_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO lab_results (id, workspace_id, batch_id, spec_id, parameter, value, source,
                                  measured_at, corrects_id, notes, created_by)
         SELECT $1, $2, $3,
                (SELECT q.id FROM quality_specs q
                 WHERE q.recipe_id = $4 AND q.parameter = $5 AND q.deleted_at IS NULL),
                $5, $6, $7, $8, $9, $10, $11",
    )
    .bind(row_id)
    .bind(ws)
    .bind(id)
    .bind(batch.recipe_id)
    .bind(stored)
    .bind(body.value)
    .bind(source)
    .bind(body.measured_at)
    .bind(current)
    .bind(&body.note)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row: LabRow = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{CURRENT_LAB_SQL} AND l.id = $2"
    )))
    .bind(id)
    .bind(row_id)
    .fetch_one(&mut *tx)
    .await?;
    let result = row.result().ok_or_else(not_found)?;
    // A failed result takes the sellable lots of the batch off sale (#2325). A later result that
    // passes does not put them back: a releaser does that with the lot status step.
    if result.outcome == QualityOutcome::Fail {
        let blocked: Vec<Uuid> = sqlx::query_scalar(
            "UPDATE finished_goods_lots f SET status = 'blocked', updated_by = $2 \
             FROM packaging_run_lines l \
             WHERE l.id = f.packaging_run_line_id AND l.batch_id = $1 AND f.status = 'sellable' \
             RETURNING f.id",
        )
        .bind(id)
        .bind(ctx.identity.user_id)
        .fetch_all(&mut *tx)
        .await
        .map_err(constraint_error)?;
        audit_blocked_lots(&mut tx, &ctx, ws, blocked, Some("quality_result_failed")).await?;
    }
    batch_event(
        &mut tx,
        ws,
        "batch.quality_result_recorded",
        id,
        batch.version,
        Some(json!({"parameter": parameter})),
    )
    .await?;
    tx.commit().await?;
    Ok(Json(result))
}

/// One audit entry for each sellable lot that a quality step blocked.
async fn audit_blocked_lots(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    lots: Vec<Uuid>,
    reason: Option<&str>,
) -> ApiResult<()> {
    for lot in lots {
        audit(
            tx,
            ctx,
            ws,
            "finished_lot",
            lot,
            Some(&json!({"status": "sellable"})),
            &json!({"status": "blocked", "reason": reason}),
        )
        .await?;
    }
    Ok(())
}

/// Records the release decision of a batch. `held` and `rejected` need a reason. A current
/// result with outcome `fail` blocks `released` (`409`), and so does a batch on hold.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/batches/{id}/quality/release",
    tag = "batches",
    operation_id = "batchquality_release",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Batch"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = QualityReleaseBody,
    responses((status = 201, description = "The release record", body = QualityRelease,
        example = json!({"decision": "released", "reason": null,
            "decided_by": "0192f1c07a3b7000800000000000000e",
            "decided_at": "2026-12-02T10:00:00Z"})))
)]
pub async fn batchquality_release(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<QualityReleaseBody>,
) -> ApiResult<Response> {
    ctx.require(RECORD_PERMISSION)?;
    if !matches!(body.decision.as_str(), "released" | "held" | "rejected") {
        return Err(issue("/decision", "invalid_value"));
    }
    let reason = body
        .reason
        .as_deref()
        .map(str::trim)
        .filter(|r| !r.is_empty());
    if body.decision != "released" && reason.is_none() {
        return Err(issue("/reason", "required"));
    }
    if reason.is_some_and(|r| r.chars().count() > QUALITY_NOTE_MAX) {
        return Err(issue("/reason", "length_out_of_range"));
    }
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let batch = fetch_batch(&mut tx, id, true).await?;
    if body.decision == "released" {
        if batch.on_hold {
            return Err(conflict("/decision", "batch_on_hold"));
        }
        lock_quality_specs(&mut tx, batch.recipe_id).await?;
        let results = current_results(&mut tx, id).await?;
        let failed: Vec<&str> = results
            .iter()
            .filter(|r| r.outcome == QualityOutcome::Fail)
            .map(|r| r.parameter.as_str())
            .collect();
        if !failed.is_empty() {
            return Err(ApiError::new(ErrorCode::Conflict).with_errors(vec![
                FieldIssue::new("/decision", "quality_result_failed")
                    .with_params(json!({"parameters": failed})),
            ]));
        }
    }
    // A hold or a rejection blocks the sellable lots (trigger of 0300); the audit names them.
    let blocked: Vec<Uuid> = if body.decision == "released" {
        Vec::new()
    } else {
        sqlx::query_scalar(
            "SELECT f.id FROM finished_goods_lots f \
             JOIN packaging_run_lines l ON l.id = f.packaging_run_line_id \
             WHERE l.batch_id = $1 AND f.status = 'sellable' ORDER BY f.id FOR UPDATE OF f",
        )
        .bind(id)
        .fetch_all(&mut *tx)
        .await?
    };
    // The time after the batch lock, not the transaction start: the last commit is the last.
    let release: QualityRelease = sqlx::query_as::<_, (String, Option<String>, Uuid, DateTime<Utc>)>(
        "INSERT INTO releases (id, workspace_id, batch_id, decision, decided_by, reason, created_by,
             decided_at)
         VALUES ($1, $2, $3, $4, $5, $6, $5, clock_timestamp())
         RETURNING decision, reason, decided_by, decided_at",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(id)
    .bind(&body.decision)
    .bind(user)
    .bind(reason)
    .fetch_one(&mut *tx)
    .await
    .map_err(constraint_error)
    .map(|(decision, reason, decided_by, decided_at)| QualityRelease {
        decision,
        reason,
        decided_by,
        decided_at,
    })?;
    audit_blocked_lots(&mut tx, &ctx, ws, blocked, release.reason.as_deref()).await?;
    batch_event(
        &mut tx,
        ws,
        "batch.release_decided",
        id,
        batch.version,
        Some(json!({"decision": release.decision})),
    )
    .await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(release)).into_response())
}

// --- operator Today (API-GAP E19, #997) ----------------------------------------------------

/// Query of `today_get`.
#[derive(Debug, Deserialize)]
pub struct OperatorTodayQuery {
    /// Date in the workspace time zone. Defaults to today.
    pub date: Option<NaiveDate>,
}

/// A brew day of the Today view.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct OperatorBrewDay {
    pub batch_id: Uuid,
    pub recipe_name: String,
    pub planned_at: DateTime<Utc>,
    pub next_step: Option<String>,
}

/// An active batch of the Today view.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct OperatorActiveBatch {
    pub batch_id: Uuid,
    pub stage: String,
    pub next_step_due_at: Option<DateTime<Utc>>,
}

/// A due task of the Today view.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct OperatorDueTask {
    pub batch_id: Uuid,
    pub step_id: Uuid,
    pub due_at: DateTime<Utc>,
    pub kind: String,
}

/// An unread notification of the Today view.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct OperatorNotification {
    pub id: Uuid,
    pub kind: String,
    /// Text key of the client catalog.
    pub title: String,
    pub created_at: DateTime<Utc>,
}

/// The operator Today view. Each list has at most 50 items. There is no pagination in v1.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
pub struct OperatorToday {
    pub date: NaiveDate,
    pub brew_days: Vec<OperatorBrewDay>,
    pub active_batches: Vec<OperatorActiveBatch>,
    pub due_tasks: Vec<OperatorDueTask>,
    /// Open checklist tasks that are due before the end of the day, late ones included. Only for
    /// a caller with `checklists.view`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub checklist_tasks: Option<Vec<crate::checklists::ChecklistTask>>,
    pub unread_notification_count: i64,
    /// The newest unread notifications of the caller.
    pub notifications: Vec<OperatorNotification>,
}

/// Reads the operator Today view: brew days, active batches, due tasks and unread notifications.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/today",
    tag = "batches",
    operation_id = "today_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("date" = Option<NaiveDate>, Query, description = "Date (YYYY-MM-DD); default is today in the workspace time zone")
    ),
    responses((status = 200, description = "The Today view", body = OperatorToday,
        example = json!({"date": "2026-12-04", "brew_days": [], "active_batches": [],
            "due_tasks": [], "unread_notification_count": 0, "notifications": []})))
)]
pub async fn today_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiQuery(query): ApiQuery<OperatorTodayQuery>,
) -> ApiResult<Json<OperatorToday>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let (date, start, end): (NaiveDate, DateTime<Utc>, DateTime<Utc>) = sqlx::query_as(
        "SELECT day, day::timestamp AT TIME ZONE time_zone,
                (day + 1)::timestamp AT TIME ZONE time_zone
         FROM (
             SELECT COALESCE($2, (now() AT TIME ZONE time_zone)::date) AS day, time_zone
             FROM workspaces WHERE id = $1
         ) calendar",
    )
    .bind(ws)
    .bind(query.date)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;

    let limit = i64::from(DEFAULT_LIMIT);
    let brew_days = sqlx::query_as(
        "SELECT b.id AS batch_id, r.name AS recipe_name,
                COALESCE(
                    (SELECT min(s.planned_start_at) FROM batch_steps s
                     WHERE s.workspace_id = b.workspace_id AND s.batch_id = b.id
                       AND s.deleted_at IS NULL), $3
                ) AS planned_at,
                (SELECT s.name FROM batch_steps s
                 WHERE s.workspace_id = b.workspace_id AND s.batch_id = b.id
                   AND s.deleted_at IS NULL AND s.status IN ('pending', 'running')
                 ORDER BY s.position LIMIT 1) AS next_step
         FROM batches b
         JOIN recipe_versions rv ON rv.workspace_id = b.workspace_id
                                AND rv.id = b.recipe_version_id
         JOIN recipes r ON r.workspace_id = rv.workspace_id AND r.id = rv.recipe_id
         WHERE b.workspace_id = $1 AND b.planned_date = $2
           AND b.deleted_at IS NULL AND b.stage <> 'cancelled'
         ORDER BY planned_at, b.id LIMIT $4",
    )
    .bind(ws)
    .bind(date)
    .bind(start)
    .bind(limit)
    .fetch_all(&mut *tx)
    .await?;

    let active_batches = sqlx::query_as(
        "SELECT b.id AS batch_id, b.stage,
                (SELECT s.planned_start_at FROM batch_steps s
                 WHERE s.workspace_id = b.workspace_id AND s.batch_id = b.id
                   AND s.deleted_at IS NULL AND s.status IN ('pending', 'running')
                 ORDER BY s.position LIMIT 1) AS next_step_due_at
         FROM batches b
         WHERE b.workspace_id = $1 AND b.deleted_at IS NULL
           AND b.stage IN ('brewing', 'fermenting', 'conditioning', 'packaging')
         ORDER BY next_step_due_at NULLS LAST, b.id LIMIT $2",
    )
    .bind(ws)
    .bind(limit)
    .fetch_all(&mut *tx)
    .await?;

    let due_tasks = sqlx::query_as(
        "SELECT s.batch_id, s.id AS step_id, s.planned_start_at AS due_at, s.kind
         FROM batch_steps s
         JOIN batches b ON b.workspace_id = s.workspace_id AND b.id = s.batch_id
         WHERE b.workspace_id = $1 AND b.deleted_at IS NULL
           AND b.stage NOT IN ('completed', 'cancelled')
           AND s.deleted_at IS NULL AND s.status IN ('pending', 'running')
           AND s.planned_start_at >= $2 AND s.planned_start_at < $3
         ORDER BY due_at, s.id LIMIT $4",
    )
    .bind(ws)
    .bind(start)
    .bind(end)
    .bind(limit)
    .fetch_all(&mut *tx)
    .await?;

    let checklist_tasks = if ctx.has_permission("checklists.view") {
        Some(crate::checklists::tasks_due_before(&mut tx, &ctx, end, limit).await?)
    } else {
        None
    };

    let member = notifications::member_id(&mut tx, &ctx).await?;
    let unread: Vec<(i64, Uuid, String, String, DateTime<Utc>)> = sqlx::query_as(
        "SELECT count(*) OVER (), n.id, n.kind, n.text_key, n.created_at
         FROM notifications n
         WHERE n.workspace_id = $1 AND n.recipient_member_id = $2 AND n.deleted_at IS NULL
           AND n.status = 'open'
           AND NOT EXISTS (
               SELECT 1 FROM notification_events e
               WHERE e.workspace_id = n.workspace_id AND e.notification_id = n.id
                 AND e.kind = 'read'
           )
         ORDER BY n.created_at DESC, n.id DESC LIMIT $3",
    )
    .bind(ws)
    .bind(member)
    .bind(limit)
    .fetch_all(&mut *tx)
    .await?;
    let unread_notification_count = unread.first().map_or(0, |row| row.0);
    let notifications = unread
        .into_iter()
        .map(|(_, id, kind, title, created_at)| OperatorNotification {
            id,
            kind,
            title,
            created_at,
        })
        .collect();

    Ok(Json(OperatorToday {
        date,
        brew_days,
        active_batches,
        due_tasks,
        checklist_tasks,
        unread_notification_count,
        notifications,
    }))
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

    const LIST: &[ErrorCode] = &[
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
    const UPDATE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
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

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("batch_list", Some("recipe.view"), None, LIST),
        file_op(
            "batch_create",
            Some("batch.plan"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op("batch_get", Some("recipe.view"), None, READ),
        file_op(
            "batch_update",
            Some("batch.plan, batch.record"),
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op(
            "batch_delete",
            Some("batch.plan"),
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op(
            "batch_transition",
            Some("batch.record"),
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op("batchstep_list", Some("recipe.view"), None, READ),
        file_op(
            "batchstep_update",
            Some("batch.record"),
            Some(Concurrency::FieldLww),
            UPDATE,
        ),
        file_op("batchactual_list", Some("recipe.view"), None, READ),
        file_op(
            "batchactual_put",
            Some("batch.record"),
            Some(Concurrency::FieldLww),
            WRITE,
        ),
        file_op(
            "batchactual_create",
            Some("batch.record"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op(
            "measurement_create",
            Some("batch.record"),
            Some(Concurrency::Append),
            WRITE,
        ),
        file_op("measurement_list", Some("recipe.view"), None, LIST),
        file_op("batch_summary", Some("recipe.view"), None, READ),
        file_op("production_today", Some("recipe.view"), None, READ),
        file_op("tank_tour_get", Some("recipe.view"), None, READ),
        file_op("production_board_get", Some("recipe.view"), None, READ),
        file_op(
            "yeast_harvest_create",
            Some("recipe.edit"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op("yeast_harvest_list", Some("recipe.view"), None, LIST),
        file_op("batchdeviation_list", Some("recipe.view"), None, READ),
        file_op(
            "batchdeviation_update",
            Some("batch.record"),
            Some(Concurrency::FieldLww),
            UPDATE,
        ),
        file_op("calendar_list", Some("recipe.view"), None, LIST),
        file_op("calendar_plan", Some("recipe.view"), None, WRITE),
        file_op("batchquality_get", Some("recipe.view"), None, READ),
        file_op(
            "batchquality_result_put",
            Some("batch.record"),
            Some(Concurrency::FieldLww),
            WRITE,
        ),
        file_op(
            "batchquality_release",
            Some("batch.record"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op("today_get", Some("recipe.view"), None, READ),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        batch_list,
        batch_create,
        batch_get,
        batch_update,
        batch_delete,
        batch_transition,
        batchstep_list,
        batchstep_update,
        batchactual_list,
        batchactual_put,
        batchactual_create,
        measurement_create,
        measurement_list,
        batch_summary,
        production_today,
        tank_tour_get,
        production_board_get,
        yeast_harvest_create,
        yeast_harvest_list,
        batchdeviation_list,
        batchdeviation_update,
        calendar_list,
        calendar_plan,
        batchquality_get,
        batchquality_result_put,
        batchquality_release,
        today_get
    ),
    components(schemas(
        Today,
        TodayItem,
        TankTour,
        TankTourItem,
        TankTourMeasurement,
        TankTourAlert,
        YeastHarvest,
        NewYeastHarvest,
        ProductionBoard,
        BoardColumn,
        BoardBatch,
        BoardVessel,
        BatchDeviation,
        BatchDeviationList,
        BatchDeviationPatch,
        Batch,
        BatchStep,
        Actual,
        Measurement,
        NewMeasurement,
        NewMeasurements,
        NewBatch,
        BatchPatch,
        Transition,
        StepPatch,
        ActualBody,
        UnplannedActual,
        BackwardPlan,
        QualityLimit,
        QualityOutcome,
        QualityResult,
        QualityRelease,
        BatchQuality,
        QualityResultBody,
        QualityReleaseBody,
        OperatorBrewDay,
        OperatorActiveBatch,
        OperatorDueTask,
        OperatorNotification,
        OperatorToday
    )),
    tags((name = "batches", description = "Batches, steps, actual amounts, measurements, the brew day package and the calendar"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "batches",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
