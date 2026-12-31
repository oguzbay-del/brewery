//! Tank plan (E09): the occupancy of the vessels over a range of days, and planned placements.
//!
//! A planned placement is a `vessel_occupancies` row with `status = 'planned'`. It never blocks an
//! actual placement or transfer. The server reports an overlap as a conflict (plan > "Tank planı").
//! All dates are days in the workspace time zone. An end date is the day on which the vessel is
//! free again, so the next batch can start on that day.

use axum::{
    Json, Router,
    extract::{Path, Request, State},
    http::StatusCode,
    middleware::{Next, from_fn},
    response::Response,
    routing::{delete, get, post},
};
use chrono::{Duration, NaiveDate};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState, authenticated,
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ProblemDetails},
    idempotent,
    library::{issue, not_found},
    recipe_org::conflict,
};

const READ_PERMISSION: &str = crate::batches::READ_PERMISSION;
const PLAN_PERMISSION: &str = "batch.plan";
const DEFAULT_DAYS: u32 = 28;
const MIN_DAYS: u32 = 7;
const MAX_DAYS: u32 = 56;
/// A vessel that is free within this number of days counts as "free soon".
const SOON_DAYS: i64 = 7;
/// The longest planned placement, and the latest start of one, in days.
const MAX_PLAN_SPAN_DAYS: i64 = 366;
const MAX_PLAN_AHEAD_DAYS: i64 = 730;

/// The routes of the tank plan.
pub fn routes(state: &AppState) -> Router<AppState> {
    let reads = Router::new()
        .route(
            "/v1/workspaces/{workspace_id}/tank-plan",
            get(tank_plan_get),
        )
        .route(
            "/v1/workspaces/{workspace_id}/vessels/{id}/planned-placements/{occupancy_id}",
            delete(vessels_plan_remove),
        );
    let creates = idempotent(
        state,
        Router::new().route(
            "/v1/workspaces/{workspace_id}/vessels/{id}/planned-placements",
            post(vessels_plan_place),
        ),
    )
    .route_layer(from_fn(require_batch_plan));
    authenticated(state, reads.merge(creates))
}

// Check permission before the idempotency layer can replay a response.
async fn require_batch_plan(
    ctx: RequestContext,
    request: Request,
    next: Next,
) -> ApiResult<Response> {
    ctx.require(PLAN_PERMISSION)?;
    Ok(next.run(request).await)
}

/// Query of `tank_plan_get`.
#[derive(Debug, Deserialize)]
pub struct TankPlanQuery {
    /// First day of the range. Default: seven days before today.
    pub from: Option<NaiveDate>,
    /// Number of days, 7 to 56. Default: 28.
    pub days: Option<u32>,
}

/// One vessel of the tank plan.
#[derive(Debug, Serialize, ToSchema, FromRow)]
pub struct TankPlanVessel {
    /// The vessel.
    pub vessel_id: Uuid,
    /// Short name of the vessel.
    pub name: String,
    /// `fermenter`, `brite`, `yeast_brink`, `other`, or another kind that holds a batch.
    pub kind: String,
    /// Capacity in litres.
    pub capacity_l: f64,
}

/// One batch in one vessel, actual or planned.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct TankPlanEntry {
    /// Occupancy record.
    pub occupancy_id: Uuid,
    /// The vessel.
    pub vessel_id: Uuid,
    /// The batch.
    pub batch_id: Uuid,
    /// Name of the batch.
    pub batch_name: String,
    /// Stage of the batch.
    pub stage: String,
    /// True for a planned placement, false for an actual one.
    pub planned: bool,
    /// Volume in litres. A planned placement can have none.
    pub volume_l: Option<f64>,
    /// First day in the vessel.
    pub start_date: NaiveDate,
    /// The day on which the vessel is free again. For an open occupancy with no known end it is
    /// the day after today.
    pub end_date: NaiveDate,
    /// The batch is in the vessel now.
    pub open: bool,
    /// False when the batch is in the vessel and no plan says when it leaves.
    pub end_known: bool,
}

/// A day on which a vessel was cleaned.
#[derive(Debug, Serialize, ToSchema, FromRow)]
pub struct TankPlanCleaning {
    /// The vessel.
    pub vessel_id: Uuid,
    /// The day.
    pub date: NaiveDate,
}

/// Two entries that need the same vessel on the same days.
#[derive(Debug, Serialize, ToSchema, PartialEq, Eq)]
pub struct TankPlanConflict {
    /// The vessel.
    pub vessel_id: Uuid,
    /// First day of the overlap.
    pub start_date: NaiveDate,
    /// The day after the last day of the overlap.
    pub end_date: NaiveDate,
    /// The two entries.
    pub occupancy_ids: Vec<Uuid>,
}

/// Figures of the vessels as they are now.
#[derive(Debug, Serialize, ToSchema)]
pub struct TankPlanSummary {
    /// Number of vessels in the plan.
    pub vessel_count: u32,
    /// Vessels that hold a batch now.
    pub occupied_count: u32,
    /// Volume in the vessels now, in litres.
    pub occupied_volume_l: f64,
    /// Capacity of all vessels in the plan, in litres.
    pub capacity_l: f64,
    /// Volume in the vessels as a percentage of the capacity.
    pub fill_percent: u32,
    /// Names of the occupied vessels that are planned to be free within seven days.
    pub free_soon: Vec<String>,
}

/// The tank plan for a range of days.
#[derive(Debug, Serialize, ToSchema)]
pub struct TankPlan {
    /// First day of the range.
    pub from: NaiveDate,
    /// Number of days.
    pub days: u32,
    /// Today in the workspace time zone.
    pub today: NaiveDate,
    /// The vessels, by name.
    pub vessels: Vec<TankPlanVessel>,
    /// Entries that touch the range.
    pub entries: Vec<TankPlanEntry>,
    /// Cleanings in the range.
    pub cleanings: Vec<TankPlanCleaning>,
    /// Conflicts that are not yet past. They can be outside the range.
    pub conflicts: Vec<TankPlanConflict>,
    /// Figures of today.
    pub summary: TankPlanSummary,
}

#[derive(Debug, FromRow)]
struct OccupancyRow {
    occupancy_id: Uuid,
    vessel_id: Uuid,
    batch_id: Uuid,
    batch_name: String,
    stage: String,
    planned: bool,
    volume_l: Option<f64>,
    start_date: NaiveDate,
    end_date: Option<NaiveDate>,
    expected_end: Option<NaiveDate>,
}

fn entry(row: OccupancyRow, today: NaiveDate) -> TankPlanEntry {
    let open = !row.planned && row.end_date.is_none();
    let tomorrow = today + Duration::days(1);
    let (end_date, end_known) = match row.end_date {
        // A fill and an emptying on one day still take that day in the chart.
        Some(end) if !row.planned => (end, true),
        Some(end) => (end.max(row.start_date + Duration::days(1)), true),
        // An open occupancy: the batch plan gives the end. A date in the past is not an end.
        None => match row.expected_end {
            Some(end) if end >= today => (end.max(tomorrow), true),
            _ => (tomorrow, false),
        },
    };
    TankPlanEntry {
        occupancy_id: row.occupancy_id,
        vessel_id: row.vessel_id,
        batch_id: row.batch_id,
        batch_name: row.batch_name,
        stage: row.stage,
        planned: row.planned,
        volume_l: row.volume_l,
        start_date: row.start_date,
        end_date,
        open,
        end_known,
    }
}

/// Overlaps of a planned entry with another entry of the same vessel, from today on. Two actual
/// occupancies cannot overlap (database constraint).
fn conflicts(entries: &[TankPlanEntry], today: NaiveDate) -> Vec<TankPlanConflict> {
    let mut found = Vec::new();
    for (index, a) in entries.iter().enumerate() {
        for b in &entries[index + 1..] {
            if a.vessel_id != b.vessel_id || !(a.planned || b.planned) {
                continue;
            }
            let start_date = a.start_date.max(b.start_date);
            let end_date = a.end_date.min(b.end_date);
            if start_date < end_date && end_date > today {
                found.push(TankPlanConflict {
                    vessel_id: a.vessel_id,
                    start_date,
                    end_date,
                    occupancy_ids: vec![a.occupancy_id, b.occupancy_id],
                });
            }
        }
    }
    found.sort_by_key(|c| (c.start_date, c.vessel_id));
    found
}

fn summary(
    vessels: &[TankPlanVessel],
    entries: &[TankPlanEntry],
    today: NaiveDate,
) -> TankPlanSummary {
    let soon = today + Duration::days(SOON_DAYS);
    let open: Vec<&TankPlanEntry> = entries.iter().filter(|e| e.open).collect();
    let capacity_l: f64 = vessels.iter().map(|v| v.capacity_l).sum();
    let occupied_volume_l: f64 = open.iter().filter_map(|e| e.volume_l).sum();
    let count = |n: usize| u32::try_from(n).unwrap_or(u32::MAX);
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    let fill_percent = if capacity_l > 0.0 {
        (occupied_volume_l / capacity_l * 100.0).round() as u32
    } else {
        0
    };
    TankPlanSummary {
        vessel_count: count(vessels.len()),
        occupied_count: count(
            vessels
                .iter()
                .filter(|v| open.iter().any(|e| e.vessel_id == v.vessel_id))
                .count(),
        ),
        occupied_volume_l,
        capacity_l,
        fill_percent,
        free_soon: vessels
            .iter()
            .filter(|v| {
                open.iter()
                    .any(|e| e.vessel_id == v.vessel_id && e.end_known && e.end_date <= soon)
            })
            .map(|v| v.name.clone())
            .collect(),
    }
}

/// Today in the workspace time zone.
pub(crate) async fn today(tx: &mut PgConnection, ws: Uuid) -> ApiResult<NaiveDate> {
    sqlx::query_scalar("SELECT (now() AT TIME ZONE time_zone)::date FROM workspaces WHERE id = $1")
        .bind(ws)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

/// Reads the tank plan: the vessels, the actual and planned occupancies, the cleanings and the
/// conflicts.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/tank-plan",
    tag = "tank plan",
    operation_id = "tank_plan_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("from" = Option<NaiveDate>, Query,
            description = "First day (YYYY-MM-DD); default: seven days before today"),
        ("days" = Option<u32>, Query, description = "Number of days, 7 to 56 (default 28)")
    ),
    responses((status = 200, description = "The tank plan", body = TankPlan,
        example = json!({"from": "2027-01-04", "days": 28, "today": "2027-01-11",
            "vessels": [{"vessel_id": "0192f1c07a3b7000800000000000000e", "name": "FV-1",
                "kind": "fermenter", "capacity_l": 1000.0}],
            "entries": [{"occupancy_id": "0192f1c07a3b7000800000000000000f",
                "vessel_id": "0192f1c07a3b7000800000000000000e",
                "batch_id": "0192f1c07a3b70008000000000000010", "batch_name": "Pale ale",
                "stage": "fermenting", "planned": false, "volume_l": 800.0,
                "start_date": "2027-01-07", "end_date": "2027-01-18", "open": true,
                "end_known": true}],
            "cleanings": [], "conflicts": [],
            "summary": {"vessel_count": 1, "occupied_count": 1, "occupied_volume_l": 800.0,
                "capacity_l": 1000.0, "fill_percent": 80, "free_soon": ["FV-1"]}})))
)]
pub async fn tank_plan_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(ws): Path<Uuid>,
    ApiQuery(query): ApiQuery<TankPlanQuery>,
) -> ApiResult<Json<TankPlan>> {
    ctx.require(READ_PERMISSION)?;
    let days = query.days.unwrap_or(DEFAULT_DAYS);
    if !(MIN_DAYS..=MAX_DAYS).contains(&days) {
        return Err(issue("/days", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let today = today(&mut tx, ws).await?;
    let from = query.from.unwrap_or(today - Duration::days(7));
    let until = from
        .checked_add_signed(Duration::days(i64::from(days)))
        .ok_or_else(|| issue("/from", "out_of_range"))?;
    // All occupancies that are current or later, also outside the range: the conflicts and the
    // figures of today need them. A planned row is hidden when the batch is closed, or when the
    // batch got into that vessel in the planned time.
    let rows: Vec<OccupancyRow> = sqlx::query_as(
        "SELECT o.id AS occupancy_id, o.vessel_id, o.batch_id,
                COALESCE(NULLIF(b.name, ''), b.code) AS batch_name, b.stage,
                o.status = 'planned' AS planned, o.volume_l,
                (lower(o.period) AT TIME ZONE w.time_zone)::date AS start_date,
                (upper(o.period) AT TIME ZONE w.time_zone)::date AS end_date,
                (SELECT (max(s.planned_end_at) AT TIME ZONE w.time_zone)::date
                 FROM batch_steps s
                 WHERE upper_inf(o.period) AND s.workspace_id = o.workspace_id
                   AND s.batch_id = o.batch_id AND s.deleted_at IS NULL
                   AND s.status IN ('pending', 'running')) AS expected_end
         FROM vessel_occupancies o
         JOIN workspaces w ON w.id = o.workspace_id
         JOIN batches b ON b.workspace_id = o.workspace_id AND b.id = o.batch_id
                       AND b.deleted_at IS NULL
         JOIN vessels v ON v.workspace_id = o.workspace_id AND v.id = o.vessel_id
                       AND v.deleted_at IS NULL
         WHERE o.workspace_id = $1 AND o.deleted_at IS NULL
           AND (upper_inf(o.period)
                OR upper(o.period) > LEAST($2::date::timestamp AT TIME ZONE w.time_zone, now()))
           AND (o.status = 'actual'
                OR (b.stage NOT IN ('completed', 'cancelled')
                    AND NOT EXISTS (
                        SELECT 1 FROM vessel_occupancies a
                        WHERE a.workspace_id = o.workspace_id AND a.batch_id = o.batch_id
                          AND a.vessel_id = o.vessel_id AND a.status = 'actual'
                          AND a.deleted_at IS NULL AND a.period && o.period)))
         ORDER BY lower(o.period), o.id",
    )
    .bind(ws)
    .bind(from)
    .fetch_all(&mut *tx)
    .await?;
    let entries: Vec<TankPlanEntry> = rows.into_iter().map(|row| entry(row, today)).collect();
    let in_range =
        |e: &TankPlanEntry| e.start_date < until && (e.end_date > from || e.start_date >= from);
    let holding: Vec<Uuid> = entries
        .iter()
        .filter(|e| e.open || in_range(e))
        .map(|e| e.vessel_id)
        .collect();
    let vessels: Vec<TankPlanVessel> = sqlx::query_as(
        "SELECT id AS vessel_id, code AS name, kind, capacity_l FROM vessels
         WHERE workspace_id = $1 AND deleted_at IS NULL
           AND (kind NOT IN ('keg_store', 'kettle', 'mash_tun', 'hlt') OR id = ANY($2))
         ORDER BY code, id",
    )
    .bind(ws)
    .bind(&holding)
    .fetch_all(&mut *tx)
    .await?;
    let cleanings: Vec<TankPlanCleaning> = sqlx::query_as(
        "SELECT DISTINCT c.vessel_id, (c.at AT TIME ZONE w.time_zone)::date AS date
         FROM (SELECT vessel_id, performed_at AS at FROM cleaning_records
               WHERE workspace_id = $1 AND deleted_at IS NULL
               UNION ALL
               SELECT unnest(target_ids), ended_at FROM cip_run
               WHERE workspace_id = $1 AND target_kind = 'vessel' AND result = 'pass') c
         JOIN workspaces w ON w.id = $1
         WHERE (c.at AT TIME ZONE w.time_zone)::date >= $2
           AND (c.at AT TIME ZONE w.time_zone)::date < $3
         ORDER BY date, c.vessel_id",
    )
    .bind(ws)
    .bind(from)
    .bind(until)
    .fetch_all(&mut *tx)
    .await?;
    let conflicts = conflicts(&entries, today);
    let summary = summary(&vessels, &entries, today);
    Ok(Json(TankPlan {
        from,
        days,
        today,
        vessels,
        entries: entries.into_iter().filter(in_range).collect(),
        cleanings,
        conflicts,
        summary,
    }))
}

/// Request to plan a batch for a vessel.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewPlannedPlacement {
    /// Open batch.
    pub batch_id: Uuid,
    /// First day in the vessel.
    pub starts_on: NaiveDate,
    /// The day on which the vessel is free again. It is after `starts_on` and after today.
    pub ends_on: NaiveDate,
    /// Planned volume in litres.
    pub volume_l: Option<f64>,
    /// Free-text note.
    pub note: Option<String>,
}

/// A planned placement.
#[derive(Debug, Serialize, ToSchema)]
pub struct PlannedPlacement {
    /// Occupancy record.
    pub occupancy_id: Uuid,
    /// The vessel.
    pub vessel_id: Uuid,
    /// The batch.
    pub batch_id: Uuid,
    /// First day in the vessel.
    pub starts_on: NaiveDate,
    /// The day on which the vessel is free again.
    pub ends_on: NaiveDate,
}

/// Plans a batch for a vessel. An overlap with another entry is allowed; `tank_plan_get` reports
/// it as a conflict.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/vessels/{id}/planned-placements",
    tag = "tank plan",
    operation_id = "vessels_plan_place",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Vessel"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewPlannedPlacement,
    responses((status = 201, description = "The planned placement", body = PlannedPlacement,
        example = json!({"occupancy_id": "0192f1c07a3b7000800000000000000e",
            "vessel_id": "0192f1c07a3b7000800000000000000a",
            "batch_id": "0192f1c07a3b7000800000000000000c",
            "starts_on": "2027-01-18", "ends_on": "2027-02-01"}))
    )
)]
pub async fn vessels_plan_place(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, vessel_id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewPlannedPlacement>,
) -> ApiResult<(StatusCode, Json<PlannedPlacement>)> {
    ctx.require(PLAN_PERMISSION)?;
    if body.ends_on <= body.starts_on {
        return Err(issue("/ends_on", "before_start"));
    }
    if body.volume_l.is_some_and(|v| !v.is_finite() || v <= 0.0) {
        return Err(issue("/volume_l", "out_of_range"));
    }
    if body
        .note
        .as_deref()
        .is_some_and(|n| n.chars().count() > 2000)
    {
        return Err(issue("/note", "too_long"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let today = today(&mut tx, ws).await?;
    if body.ends_on <= today {
        return Err(issue("/ends_on", "in_past"));
    }
    if (body.ends_on - body.starts_on).num_days() > MAX_PLAN_SPAN_DAYS
        || (body.starts_on - today).num_days() > MAX_PLAN_AHEAD_DAYS
    {
        return Err(issue("/ends_on", "out_of_range"));
    }
    // Same lock order as a placement: the vessel, then the batch.
    let capacity_l: f64 = sqlx::query_scalar(
        "SELECT capacity_l FROM vessels
         WHERE workspace_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(ws)
    .bind(vessel_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    let batch_stage: String = sqlx::query_scalar(
        "SELECT stage FROM batches
         WHERE workspace_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(ws)
    .bind(body.batch_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    if matches!(batch_stage.as_str(), "completed" | "cancelled") {
        return Err(conflict("/batch_id", "batch_closed"));
    }
    if body.volume_l.is_some_and(|v| v > capacity_l) {
        return Err(issue("/volume_l", "target_capacity_exceeded"));
    }
    let occupancy_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO vessel_occupancies (id, workspace_id, batch_id, vessel_id, status, period,
                                         volume_l, notes, created_by, updated_by)
         SELECT $1, $2, $3, $4, 'planned',
                tstzrange($5::date::timestamp AT TIME ZONE time_zone,
                          $6::date::timestamp AT TIME ZONE time_zone, '[)'),
                $7, $8, $9, $9
         FROM workspaces WHERE id = $2",
    )
    .bind(occupancy_id)
    .bind(ws)
    .bind(body.batch_id)
    .bind(vessel_id)
    .bind(body.starts_on)
    .bind(body.ends_on)
    .bind(body.volume_l)
    .bind(body.note.as_deref())
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await.map_err(ApiError::from)?;
    Ok((
        StatusCode::CREATED,
        Json(PlannedPlacement {
            occupancy_id,
            vessel_id,
            batch_id: body.batch_id,
            starts_on: body.starts_on,
            ends_on: body.ends_on,
        }),
    ))
}

/// Removes a planned placement. An actual occupancy cannot be removed here.
#[utoipa::path(
    delete,
    path = "/v1/workspaces/{workspace_id}/vessels/{id}/planned-placements/{occupancy_id}",
    tag = "tank plan",
    operation_id = "vessels_plan_remove",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Vessel"),
        ("occupancy_id" = Uuid, Path, description = "Planned placement")
    ),
    responses((status = 204, description = "Removed"))
)]
pub async fn vessels_plan_remove(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, vessel_id, occupancy_id)): Path<(Uuid, Uuid, Uuid)>,
) -> ApiResult<StatusCode> {
    ctx.require(PLAN_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let removed = sqlx::query(
        "UPDATE vessel_occupancies
         SET deleted_at = now(), updated_at = now(), updated_by = $4, version = version + 1
         WHERE workspace_id = $1 AND vessel_id = $2 AND id = $3 AND status = 'planned'
           AND deleted_at IS NULL",
    )
    .bind(ws)
    .bind(vessel_id)
    .bind(occupancy_id)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?;
    if removed.rows_affected() == 0 {
        return Err(not_found());
    }
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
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
        ErrorCode::IdempotencyInProgress,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        ErrorCode::IdempotencyMismatch,
        ErrorCode::PreconditionRequired,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    const REMOVE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("tank_plan_get", Some("recipe.view"), None, READ),
        file_op(
            "vessels_plan_place",
            Some("batch.plan"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op("vessels_plan_remove", Some("batch.plan"), None, REMOVE),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(tank_plan_get, vessels_plan_place, vessels_plan_remove),
    components(schemas(TankPlan, TankPlanVessel, TankPlanEntry, TankPlanCleaning, TankPlanConflict, TankPlanSummary, NewPlannedPlacement, PlannedPlacement, ProblemDetails)),
    tags((name = "tank plan", description = "Vessel occupancy over days and planned placements"))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "tank_plan",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};

#[cfg(test)]
mod tests {
    use chrono::{Duration, NaiveDate};
    use uuid::Uuid;

    use super::{TankPlanEntry, conflicts};

    fn day(n: i64) -> NaiveDate {
        NaiveDate::from_ymd_opt(2027, 1, 1).unwrap_or_default() + Duration::days(n)
    }

    fn entry(vessel: u128, planned: bool, start: i64, end: i64) -> TankPlanEntry {
        TankPlanEntry {
            occupancy_id: Uuid::now_v7(),
            vessel_id: Uuid::from_u128(vessel),
            batch_id: Uuid::now_v7(),
            batch_name: String::new(),
            stage: "fermenting".to_owned(),
            planned,
            volume_l: None,
            start_date: day(start),
            end_date: day(end),
            open: false,
            end_known: true,
        }
    }

    #[test]
    fn a_fill_on_the_day_of_an_emptying_is_no_conflict() {
        let entries = [entry(1, false, 0, 5), entry(1, true, 5, 9)];
        assert!(conflicts(&entries, day(0)).is_empty());
    }

    #[test]
    fn overlaps_count_only_with_a_plan_in_one_vessel_and_not_in_the_past() {
        let entries = [
            entry(1, false, 0, 5),
            entry(1, true, 3, 9),
            entry(2, true, 3, 9),
        ];
        let found = conflicts(&entries, day(0));
        assert_eq!(found.len(), 1);
        assert_eq!((found[0].start_date, found[0].end_date), (day(3), day(5)));
        assert!(conflicts(&entries, day(5)).is_empty());
    }
}
