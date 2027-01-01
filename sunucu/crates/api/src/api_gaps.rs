//! API operations that close screen gaps (`SCREEN_ENDPOINT_GAPS.md`).
//!
//! This module holds implementations and contract declarations for screen gaps.

use axum::{
    Json, Router,
    extract::{Path, Request, State},
    http::StatusCode,
    middleware::{Next, from_fn},
    response::Response,
    routing::{get, post},
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::PgConnection;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState, authenticated,
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue, ProblemDetails},
    idempotent,
    library::{issue, not_found, sqlstate},
    pagination::{Cursor, SortSpec},
    recipe_org::conflict,
};

/// Routes with an implementation for the published contract.
pub fn routes(state: &AppState) -> Router<AppState> {
    let reads = Router::new()
        .route(
            "/v1/workspaces/{workspace_id}/recipes/{recipe_id}/style-fit",
            get(style_fit_get),
        )
        .route(
            "/v1/workspaces/{workspace_id}/audit-entries",
            get(audit_list),
        );
    let transfers = idempotent(
        state,
        Router::new()
            .route(
                "/v1/workspaces/{workspace_id}/vessels/{id}/transfers",
                post(vessels_transfer),
            )
            .route(
                "/v1/workspaces/{workspace_id}/vessels/{id}/placements",
                post(vessels_place),
            ),
    )
    .route_layer(from_fn(require_batch_record));
    authenticated(state, reads.merge(transfers))
}

// Check permission before the idempotency layer can replay a response.
async fn require_batch_record(
    ctx: RequestContext,
    request: Request,
    next: Next,
) -> ApiResult<Response> {
    ctx.require(crate::batches::RECORD_PERMISSION)?;
    Ok(next.run(request).await)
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
    /// Volume lost in the transfer, in litres (0 to `volume_l`; 0 when absent). The source vessel
    /// goes down by `volume_l + loss_l`; the target vessel goes up by `volume_l`.
    #[serde(default)]
    pub loss_l: f64,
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
    /// Volume lost in the transfer, in litres.
    pub loss_l: f64,
    /// Source vessel after the transfer.
    pub source: VesselTransferSource,
    /// Target vessel after the transfer.
    pub target: VesselTransferTarget,
}

/// Records a transfer, split or merge, with an optional loss.
///
/// `volume_l + loss_l` must not be more than the source vessel holds. `loss_l` must not be more
/// than `volume_l`. A gain cannot be recorded.
/// `transfer` and `split` need an empty and clean target vessel. `merge` needs a target vessel
/// that holds a batch of the same recipe version. The target batch stays. The source batch closes
/// as `completed` with `merged_into_batch_id` when no vessel holds a volume of it.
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
        example = json!({"transfer_id": "0192f1c07a3b7000800000000000000e", "loss_l": 0.5,
            "source": {"vessel_id": "0192f1c07a3b7000800000000000000a", "remaining_volume_l": 4.5},
            "target": {"vessel_id": "0192f1c07a3b7000800000000000000b", "volume_l": 20.0,
                "batch_ids": ["0192f1c07a3b7000800000000000000c"]}}))
    )
)]
pub async fn vessels_transfer(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((workspace_id, source_id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewVesselTransfer>,
) -> ApiResult<(StatusCode, Json<VesselTransfer>)> {
    ctx.require(crate::batches::RECORD_PERMISSION)?;
    let kind = match body.kind {
        VesselTransferKind::Transfer => "transfer",
        VesselTransferKind::Split => "split",
        VesselTransferKind::Merge => "merge",
    };
    if source_id == body.target_vessel_id {
        return Err(issue("/target_vessel_id", "same_vessel"));
    }
    check_volume_and_time(body.volume_l, body.occurred_at)?;
    // The table also has `loss_l <= volume_l` (0014).
    if !(0.0..=body.volume_l).contains(&body.loss_l) {
        return Err(issue("/loss_l", "out_of_range"));
    }

    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let target =
        lock_transfer_vessels(&mut tx, workspace_id, source_id, body.target_vessel_id).await?;
    if !target.capacity_l.is_finite() || body.volume_l > target.capacity_l {
        return Err(issue("/volume_l", "target_capacity_exceeded"));
    }
    if kind == "merge" {
        lock_merge_batches(&mut tx, workspace_id, source_id, target.id).await?;
    }
    let source = transfer_source(&mut tx, workspace_id, source_id, body.occurred_at).await?;
    if body
        .batch_id
        .is_some_and(|batch_id| batch_id != source.batch_id)
    {
        return Err(issue("/batch_id", "source_batch_mismatch"));
    }
    let remaining = remaining_in_source(source.volume_l, &body, kind)?;

    let (target_batch, target_volume) = if kind == "merge" {
        let into = merge_target(&mut tx, workspace_id, &target, &source, &body).await?;
        // The beer of a batch on hold does not go into another batch before the decision.
        crate::deviations::check_not_held(&mut tx, source.batch_id, "/batch_id").await?;
        crate::deviations::check_not_held(&mut tx, into.batch_id, "/target_vessel_id").await?;
        close_occupancy(&mut tx, into.id, body.occurred_at, user).await?;
        (into.batch_id, into.volume_l + body.volume_l)
    } else {
        check_empty_clean_vessel(
            &mut tx,
            workspace_id,
            &target,
            body.occurred_at,
            "/target_vessel_id",
        )
        .await?;
        (source.batch_id, body.volume_l)
    };

    close_occupancy(&mut tx, source.id, body.occurred_at, user).await?;
    let occupancies = [
        (source_id, source.batch_id, remaining),
        (target.id, target_batch, target_volume),
    ];
    for (vessel_id, batch_id, volume) in occupancies.into_iter().filter(|o| o.2 > 0.0) {
        insert_occupancy(
            &mut tx,
            (workspace_id, batch_id, vessel_id),
            body.occurred_at,
            volume,
            None,
            user,
        )
        .await?;
    }

    let transfer_id = record_transfer(
        &mut tx,
        (workspace_id, source_id, source.batch_id),
        user,
        kind,
        &body,
    )
    .await?;
    if target_batch != source.batch_id {
        close_merged_batch(&mut tx, workspace_id, &source, target_batch, user).await?;
    }
    tx.commit().await?;
    Ok((
        StatusCode::CREATED,
        Json(VesselTransfer {
            transfer_id,
            loss_l: body.loss_l,
            source: VesselTransferSource {
                vessel_id: source_id,
                remaining_volume_l: remaining,
            },
            target: VesselTransferTarget {
                vessel_id: target.id,
                volume_l: target_volume,
                batch_ids: vec![target_batch],
            },
        }),
    ))
}

/// Volume that stays in the source vessel after `volume_l` and `loss_l` left it.
fn remaining_in_source(held_l: f64, body: &NewVesselTransfer, kind: &str) -> ApiResult<f64> {
    if body.volume_l > held_l {
        return Err(issue("/volume_l", "source_volume_exceeded"));
    }
    if held_l - body.volume_l >= held_l {
        return Err(issue("/volume_l", "below_volume_precision"));
    }
    let mut remaining = held_l - body.volume_l - body.loss_l;
    // A rounding error of `volume_l + loss_l` must not refuse the full source volume.
    if body.loss_l > 0.0 && remaining < -VOLUME_RESIDUE_L {
        return Err(issue("/loss_l", "source_volume_exceeded"));
    }
    if (kind == "merge" || body.loss_l > 0.0) && remaining < VOLUME_RESIDUE_L {
        remaining = 0.0;
    }
    if kind == "split" && remaining <= 0.0 {
        return Err(issue("/volume_l", "split_needs_remaining_volume"));
    }
    Ok(remaining)
}

/// Request to put a batch into its first vessel.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewVesselPlacement {
    /// Open batch that no vessel holds.
    pub batch_id: Uuid,
    /// Volume of the batch in the vessel, in litres.
    pub volume_l: f64,
    /// When the batch went into the vessel. It can be in the past.
    pub occurred_at: DateTime<Utc>,
    /// Free-text note.
    pub note: Option<String>,
}

/// A batch in its first vessel.
#[derive(Debug, Serialize, ToSchema)]
pub struct VesselPlacement {
    /// Occupancy record.
    pub occupancy_id: Uuid,
    /// The vessel.
    pub vessel_id: Uuid,
    /// The batch.
    pub batch_id: Uuid,
    /// Volume in the vessel, in litres.
    pub volume_l: f64,
    /// Start of the occupancy.
    pub occurred_at: DateTime<Utc>,
}

/// Records the first placement of a batch: from `occurred_at`, the empty and clean vessel holds
/// the volume of the batch.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/vessels/{id}/placements",
    tag = "settings",
    operation_id = "vessels_place",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Vessel that receives the batch"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewVesselPlacement,
    responses((status = 201, description = "The batch is in the vessel", body = VesselPlacement,
        example = json!({"occupancy_id": "0192f1c07a3b7000800000000000000e",
            "vessel_id": "0192f1c07a3b7000800000000000000a",
            "batch_id": "0192f1c07a3b7000800000000000000c", "volume_l": 25.0,
            "occurred_at": "2026-12-23T09:30:00Z"}))
    )
)]
pub async fn vessels_place(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((workspace_id, vessel_id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewVesselPlacement>,
) -> ApiResult<(StatusCode, Json<VesselPlacement>)> {
    ctx.require(crate::batches::RECORD_PERMISSION)?;
    check_volume_and_time(body.volume_l, body.occurred_at)?;

    let mut tx = ctx.begin(&state.db).await?;
    // Same lock order as a transfer: the vessel, then the batch.
    let vessel: TransferVessel = sqlx::query_as(
        "SELECT id, capacity_l, cleaning_status, cleaned_at FROM vessels
         WHERE workspace_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(workspace_id)
    .bind(vessel_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    let batch_stage: String = sqlx::query_scalar(
        "SELECT stage FROM batches
         WHERE workspace_id = $1 AND id = $2 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(workspace_id)
    .bind(body.batch_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    if matches!(batch_stage.as_str(), "completed" | "cancelled") {
        return Err(conflict("/batch_id", "batch_closed"));
    }
    let placed: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM vessel_occupancies
         WHERE workspace_id = $1 AND batch_id = $2 AND status = 'actual' AND deleted_at IS NULL
           AND period && tstzrange($3, NULL, '[)'))",
    )
    .bind(workspace_id)
    .bind(body.batch_id)
    .bind(body.occurred_at)
    .fetch_one(&mut *tx)
    .await?;
    if placed {
        return Err(conflict("/batch_id", "batch_already_placed"));
    }
    if !vessel.capacity_l.is_finite() || body.volume_l > vessel.capacity_l {
        return Err(issue("/volume_l", "target_capacity_exceeded"));
    }
    check_empty_clean_vessel(&mut tx, workspace_id, &vessel, body.occurred_at, "/id").await?;
    let occupancy_id = insert_occupancy(
        &mut tx,
        (workspace_id, body.batch_id, vessel_id),
        body.occurred_at,
        body.volume_l,
        body.note.as_deref(),
        ctx.identity.user_id,
    )
    .await?;
    tx.commit().await?;
    Ok((
        StatusCode::CREATED,
        Json(VesselPlacement {
            occupancy_id,
            vessel_id,
            batch_id: body.batch_id,
            volume_l: body.volume_l,
            occurred_at: body.occurred_at,
        }),
    ))
}

fn check_volume_and_time(volume_l: f64, occurred_at: DateTime<Utc>) -> ApiResult<()> {
    if !volume_l.is_finite() || volume_l <= 0.0 {
        return Err(issue("/volume_l", "out_of_range"));
    }
    if occurred_at > Utc::now() {
        return Err(issue("/occurred_at", "in_future"));
    }
    Ok(())
}

#[derive(sqlx::FromRow)]
struct TransferVessel {
    id: Uuid,
    capacity_l: f64,
    cleaning_status: String,
    cleaned_at: Option<DateTime<Utc>>,
}

async fn lock_transfer_vessels(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    source: Uuid,
    target: Uuid,
) -> ApiResult<TransferVessel> {
    // Lock the two vessel rows in the same order for every transfer.
    let vessels: Vec<TransferVessel> = sqlx::query_as(
        "SELECT id, capacity_l, cleaning_status, cleaned_at FROM vessels
         WHERE workspace_id = $1 AND id IN ($2, $3) AND deleted_at IS NULL
         ORDER BY id FOR UPDATE",
    )
    .bind(workspace_id)
    .bind(source)
    .bind(target)
    .fetch_all(tx)
    .await?;
    if vessels.len() != 2 {
        return Err(not_found());
    }
    vessels
        .into_iter()
        .find(|v| v.id == target)
        .ok_or_else(not_found)
}

async fn check_empty_clean_vessel(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    target: &TransferVessel,
    occurred_at: DateTime<Utc>,
    field: &str,
) -> ApiResult<()> {
    let (occupied, last_emptied): (bool, Option<DateTime<Utc>>) = sqlx::query_as(
        "SELECT COALESCE(bool_or(period && tstzrange($3, NULL, '[)')), false),
                max(upper(period))
         FROM vessel_occupancies
         WHERE workspace_id = $1 AND vessel_id = $2 AND status = 'actual' AND deleted_at IS NULL",
    )
    .bind(workspace_id)
    .bind(target.id)
    .bind(occurred_at)
    .fetch_one(tx)
    .await?;
    if occupied {
        return Err(conflict(field, "vessel_occupied"));
    }
    if !matches!(target.cleaning_status.as_str(), "clean" | "sanitized")
        || target.cleaned_at.is_some_and(|at| at > occurred_at)
        || target.cleaned_at < last_emptied
    {
        return Err(conflict(field, "vessel_not_clean"));
    }
    Ok(())
}

#[derive(sqlx::FromRow)]
struct TransferSource {
    id: Uuid,
    batch_id: Uuid,
    volume_l: f64,
    stage: String,
}

async fn transfer_source(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    vessel_id: Uuid,
    occurred_at: DateTime<Utc>,
) -> ApiResult<TransferSource> {
    let row: TransferSource = sqlx::query_as(
        "SELECT o.id, o.batch_id, o.volume_l, b.stage FROM vessel_occupancies o
         JOIN batches b ON b.workspace_id = o.workspace_id AND b.id = o.batch_id
         WHERE o.workspace_id = $1 AND o.vessel_id = $2 AND o.status = 'actual'
           AND o.deleted_at IS NULL AND b.deleted_at IS NULL
           AND upper_inf(o.period) AND lower(o.period) < $3
         FOR UPDATE OF o, b",
    )
    .bind(workspace_id)
    .bind(vessel_id)
    .bind(occurred_at)
    .fetch_optional(tx)
    .await?
    .ok_or_else(|| conflict("/occurred_at", "source_occupancy_unavailable"))?;
    if matches!(row.stage.as_str(), "completed" | "cancelled") {
        return Err(conflict("/batch_id", "batch_closed"));
    }
    if !row.volume_l.is_finite() {
        return Err(ApiError::new(ErrorCode::Internal));
    }
    Ok(row)
}

async fn insert_occupancy(
    tx: &mut PgConnection,
    (workspace_id, batch_id, vessel_id): (Uuid, Uuid, Uuid),
    occurred_at: DateTime<Utc>,
    volume_l: f64,
    note: Option<&str>,
    user: Uuid,
) -> ApiResult<Uuid> {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO vessel_occupancies (id, workspace_id, batch_id, vessel_id, status, period,
                                         volume_l, notes, created_by, updated_by)
         VALUES ($1, $2, $3, $4, 'actual', tstzrange($5, NULL, '[)'), $6, $7, $8, $8)",
    )
    .bind(id)
    .bind(workspace_id)
    .bind(batch_id)
    .bind(vessel_id)
    .bind(occurred_at)
    .bind(volume_l)
    .bind(note)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(|error| {
        if sqlstate(&error).as_deref() == Some("23P01") {
            conflict("/occurred_at", "vessel_occupied")
        } else {
            error.into()
        }
    })?;
    // The worker gives the held device readings of this vessel to the batch (#1924).
    devices::held::enqueue_occupancy(tx, workspace_id, vessel_id).await?;
    Ok(id)
}

/// Ends an open occupancy at `at`. The history and the volume of the row stay.
async fn close_occupancy(
    tx: &mut PgConnection,
    id: Uuid,
    at: DateTime<Utc>,
    user: Uuid,
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE vessel_occupancies SET period = tstzrange(lower(period), $2, '[)'),
                updated_by = $3 WHERE id = $1",
    )
    .bind(id)
    .bind(at)
    .bind(user)
    .execute(tx)
    .await?;
    Ok(())
}

/// A merge, or a transfer with a loss, that leaves less than this in the source empties it. Without
/// the limit, the rounding error of an earlier split could keep the source batch open.
const VOLUME_RESIDUE_L: f64 = 1e-6;

/// Locks the batches of both vessels in id order, so two merges in opposite directions cannot
/// block each other. The vessel locks already keep the occupancies stable.
async fn lock_merge_batches(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    source: Uuid,
    target: Uuid,
) -> ApiResult<()> {
    sqlx::query(
        "SELECT id FROM batches WHERE workspace_id = $1 AND id IN (
             SELECT batch_id FROM vessel_occupancies
             WHERE workspace_id = $1 AND vessel_id IN ($2, $3) AND status = 'actual'
               AND deleted_at IS NULL AND upper_inf(period))
         ORDER BY id FOR UPDATE",
    )
    .bind(workspace_id)
    .bind(source)
    .bind(target)
    .execute(tx)
    .await?;
    Ok(())
}

#[derive(sqlx::FromRow)]
struct MergeTarget {
    id: Uuid,
    batch_id: Uuid,
    volume_l: f64,
    stage: String,
    same_recipe_version: bool,
}

/// The open occupancy that takes the volume of a merge (K47: same recipe version only).
async fn merge_target(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    target: &TransferVessel,
    source: &TransferSource,
    body: &NewVesselTransfer,
) -> ApiResult<MergeTarget> {
    let row: MergeTarget = sqlx::query_as(
        "SELECT o.id, o.batch_id, o.volume_l, b.stage,
                b.recipe_version_id = s.recipe_version_id AS same_recipe_version
         FROM vessel_occupancies o
         JOIN batches b ON b.workspace_id = o.workspace_id AND b.id = o.batch_id
         JOIN batches s ON s.workspace_id = o.workspace_id AND s.id = $4
         WHERE o.workspace_id = $1 AND o.vessel_id = $2 AND o.status = 'actual'
           AND o.deleted_at IS NULL AND b.deleted_at IS NULL
           AND upper_inf(o.period) AND lower(o.period) < $3",
    )
    .bind(workspace_id)
    .bind(target.id)
    .bind(body.occurred_at)
    .bind(source.batch_id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(|| conflict("/target_vessel_id", "target_occupancy_unavailable"))?;
    if matches!(row.stage.as_str(), "completed" | "cancelled") {
        return Err(conflict("/target_vessel_id", "batch_closed"));
    }
    if !row.same_recipe_version {
        return Err(conflict("/target_vessel_id", "recipe_version_mismatch"));
    }
    let merged = row.volume_l + body.volume_l;
    if !merged.is_finite() || merged > target.capacity_l {
        return Err(issue("/volume_l", "target_capacity_exceeded"));
    }
    if merged <= row.volume_l {
        return Err(issue("/volume_l", "below_volume_precision"));
    }
    Ok(row)
}

/// Closes the source batch of a merge as merged into `into`, when no vessel holds it any more.
async fn close_merged_batch(
    tx: &mut PgConnection,
    workspace_id: Uuid,
    source: &TransferSource,
    into: Uuid,
    user: Uuid,
) -> ApiResult<()> {
    let (in_vessel, emptied_at): (bool, Option<DateTime<Utc>>) = sqlx::query_as(
        "SELECT COALESCE(bool_or(upper_inf(period)), false), max(upper(period))
         FROM vessel_occupancies
         WHERE workspace_id = $1 AND batch_id = $2 AND status = 'actual' AND deleted_at IS NULL",
    )
    .bind(workspace_id)
    .bind(source.batch_id)
    .fetch_one(&mut *tx)
    .await?;
    if in_vessel {
        return Ok(());
    }
    let version: i64 = sqlx::query_scalar(
        "UPDATE batches SET stage = 'completed', completed_at = $3, merged_into_batch_id = $4,
                updated_by = $5
         WHERE workspace_id = $1 AND id = $2 RETURNING version",
    )
    .bind(workspace_id)
    .bind(source.batch_id)
    .bind(emptied_at)
    .bind(into)
    .bind(user)
    .fetch_one(&mut *tx)
    .await?;
    sqlx::query(
        "INSERT INTO stage_events (id, workspace_id, batch_id, from_stage, to_stage, occurred_at,
                                   created_by)
         VALUES ($1, $2, $3, $4, 'completed', $5, $6)",
    )
    .bind(Uuid::now_v7())
    .bind(workspace_id)
    .bind(source.batch_id)
    .bind(&source.stage)
    .bind(emptied_at)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    crate::batches::batch_event(
        tx,
        workspace_id,
        "batch.stage_changed",
        source.batch_id,
        version,
        Some(serde_json::json!({
            "from": source.stage, "to": "completed", "merged_into_batch_id": into
        })),
    )
    .await
}

async fn record_transfer(
    tx: &mut PgConnection,
    (workspace_id, source_id, batch_id): (Uuid, Uuid, Uuid),
    user: Uuid,
    kind: &str,
    body: &NewVesselTransfer,
) -> ApiResult<Uuid> {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO transfers (id, workspace_id, kind, source_vessel_id, target_vessel_id,
                               occurred_at, volume_l, performed_by, notes, created_by, updated_by,
                               loss_l)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $8, $8, $10)",
    )
    .bind(id)
    .bind(workspace_id)
    .bind(kind)
    .bind(source_id)
    .bind(body.target_vessel_id)
    .bind(body.occurred_at)
    .bind(body.volume_l)
    .bind(user)
    .bind(&body.note)
    .bind(body.loss_l)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "INSERT INTO transfer_batches (id, workspace_id, transfer_id, batch_id,
                                       volume_l, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $6)",
    )
    .bind(Uuid::now_v7())
    .bind(workspace_id)
    .bind(id)
    .bind(batch_id)
    .bind(body.volume_l)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    Ok(id)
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
/// `style_id` must be the style declared on that recipe version; another style returns `404`.
/// A missing stored calculation returns `404`.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recipes/{recipe_id}/style-fit",
    tag = "api gaps",
    operation_id = "style_fit_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("recipe_id" = Uuid, Path, description = "Recipe"),
        ("style_id" = Uuid, Query, description = "Style to compare with: the style declared on the recipe version")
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
           AND v.deleted_at IS NULL AND jsonb_typeof(v.calc_summary) = 'object'
           AND v.style_id = $3",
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
    let overall_within_count = metrics
        .iter()
        .map(|m| u32::from(m.status == "within"))
        .sum();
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
    /// Channel of the action: `app`, `mcp` (MCP server) or `api` (open API).
    pub via: String,
    /// Name of the connected app of the entry; `null` when no app is part of it. The app chose
    /// the name; it is not verified.
    pub client_name: Option<String>,
}

/// A page of audit entries.
#[derive(Debug, Serialize, ToSchema)]
pub struct AuditEntryList {
    /// Entries, newest first.
    pub items: Vec<AuditEntry>,
    /// Cursor of the next page; `null` on the last page.
    pub next_cursor: Option<String>,
}

/// Actions shown in the E42 projection: stable production-event values, and the writes, grants
/// and MCP switch of connected apps (ADR-0015 rule 5.6). Account deletion, support, login,
/// session and billing events stay out.
const VISIBLE_ACTIONS: &[&str] = &[
    "recipe.approve",
    "recipe.archive",
    "batch.closed_correction",
    "record.delete",
    "record.restore",
    "trash.restore",
    "container.status_change",
    "container.retire",
    "container.fill",
    "label.issue",
    "package_type.create",
    "oauth.write",
    "oauth.grant",
    "oauth.grant_revoke",
    "oauth.refresh_reuse",
    "mcp.switch",
];

/// One eligible audit row. Only projected columns are read; no secret-bearing column.
#[derive(sqlx::FromRow)]
struct AuditRow {
    id: Uuid,
    created_at: DateTime<Utc>,
    actor_id: Uuid,
    action: String,
    record_kind: String,
    record_id: Uuid,
    via: String,
    client_name: Option<String>,
}

/// Builds the public entry from a row. `display_name` and `request_id` stay empty because the
/// owner rule hides names and the historical table has no request ID.
fn audit_entry(row: &AuditRow) -> AuditEntry {
    AuditEntry {
        id: row.id,
        occurred_at: row.created_at,
        actor: AuditActor {
            id: row.actor_id,
            display_name: String::new(),
        },
        action: row.action.clone(),
        resource_type: row.record_kind.clone(),
        resource_id: row.record_id,
        summary: row.action.clone(),
        request_id: String::new(),
        via: row.via.clone(),
        client_name: row.client_name.clone(),
    }
}

const AUDIT_SORT: SortSpec = SortSpec {
    field: "created_at",
    descending: true,
};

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
            "request_id": "0192f1c07a3b7000800000000000000c", "via": "app", "client_name": null}],
            "next_cursor": null}))
    )
)]
pub async fn audit_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(workspace_id): Path<Uuid>,
    ApiQuery(query): ApiQuery<AuditListQuery>,
) -> ApiResult<Json<AuditEntryList>> {
    ctx.require("workspace.manage")?;

    let limit = match query.limit {
        None => 50_u32,
        Some(n) if (1..=200).contains(&n) => n,
        Some(_) => return Err(issue("/limit", "out_of_range")),
    };
    if let (Some(from), Some(to)) = (query.from, query.to)
        && from > to
    {
        return Err(issue("/from", "invalid_range"));
    }
    let (cursor_at, cursor_id) = match query.cursor.as_deref() {
        None => (None, None),
        Some(raw) => {
            let cursor = Cursor::decode(raw, &AUDIT_SORT)?;
            let at = serde_json::from_value::<DateTime<Utc>>(cursor.key).map_err(|_| {
                ApiError::new(ErrorCode::MalformedRequest)
                    .with_errors(vec![FieldIssue::new("cursor", "invalid_cursor")])
            })?;
            (Some(at), Some(cursor.id))
        }
    };
    let take_n = usize::try_from(limit).unwrap_or(usize::MAX);
    let actions: Vec<String> = VISIBLE_ACTIONS.iter().map(|a| (*a).to_owned()).collect();

    // The authenticated workspace transaction sets the app role and the workspace context;
    // RLS and the explicit `workspace_id` filter both scope the read. No owner pool.
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<AuditRow> = sqlx::query_as(
        "SELECT id, created_at, actor_id, action, record_kind, record_id, via,
                (SELECT c.client_name FROM oauth_clients c
                  WHERE c.id = audit_log.oauth_client_id) AS client_name
         FROM audit_log
         WHERE workspace_id = $1
           AND actor_id IS NOT NULL
           AND record_id IS NOT NULL
           AND action = ANY($2::text[])
           AND ($3::uuid IS NULL OR actor_id = $3)
           AND ($4::text IS NULL OR action = $4)
           AND ($5::text IS NULL OR record_kind = $5)
           AND ($6::uuid IS NULL OR record_id = $6)
           AND ($7::timestamptz IS NULL OR created_at >= $7)
           AND ($8::timestamptz IS NULL OR created_at < $8)
           AND ($9::timestamptz IS NULL OR (created_at, id) < ($9::timestamptz, $10::uuid))
         ORDER BY created_at DESC, id DESC
         LIMIT $11",
    )
    .bind(workspace_id)
    .bind(actions)
    .bind(query.actor_id)
    .bind(query.action.as_deref())
    .bind(query.resource_type.as_deref())
    .bind(query.resource_id)
    .bind(query.from)
    .bind(query.to)
    .bind(cursor_at)
    .bind(cursor_id)
    .bind(i64::from(limit) + 1)
    .fetch_all(&mut *tx)
    .await?;

    let items: Vec<AuditEntry> = rows.iter().take(take_n).map(audit_entry).collect();
    let next_cursor = if rows.len() > take_n {
        rows.get(take_n - 1).map(|last| {
            Cursor {
                key: serde_json::json!(last.created_at),
                id: last.id,
            }
            .encode(&AUDIT_SORT)
        })
    } else {
        None
    };
    Ok(Json(AuditEntryList { items, next_cursor }))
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
        ErrorCode::PreconditionRequired,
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
        file_op(
            "vessels_place",
            Some("batch.record"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op("style_fit_get", Some("recipe.view"), None, READ),
        file_op("audit_list", Some("workspace.manage"), None, READ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(vessels_transfer, vessels_place, style_fit_get, audit_list),
    components(schemas(NewVesselPlacement, VesselPlacement, NewVesselTransfer, VesselTransfer, VesselTransferSource, VesselTransferTarget, VesselTransferKind, StyleFit, StyleFitMetric, AuditEntryList, AuditEntry, AuditActor, ProblemDetails)),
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

#[cfg(test)]
mod tests {
    use super::style_fit_metric;

    #[test]
    fn style_fit_metric_within_at_both_bounds() {
        let lower = style_fit_metric("og", 1.056, 1.056, 1.075);
        assert_eq!(lower.status, "within");
        assert_eq!(lower.key, "og");
        assert_eq!(lower.value.to_bits(), 1.056_f64.to_bits());
        assert_eq!(lower.min.to_bits(), 1.056_f64.to_bits());
        assert_eq!(lower.max.to_bits(), 1.075_f64.to_bits());

        let upper = style_fit_metric("og", 1.075, 1.056, 1.075);
        assert_eq!(upper.status, "within");
        assert_eq!(upper.key, "og");
        assert_eq!(upper.value.to_bits(), 1.075_f64.to_bits());
        assert_eq!(upper.min.to_bits(), 1.056_f64.to_bits());
        assert_eq!(upper.max.to_bits(), 1.075_f64.to_bits());
    }

    #[test]
    fn style_fit_metric_below_and_above() {
        let below = style_fit_metric("abv", 3.9, 4.0, 6.0);
        assert_eq!(below.status, "below");
        assert_eq!(below.key, "abv");
        assert_eq!(below.value.to_bits(), 3.9_f64.to_bits());
        assert_eq!(below.min.to_bits(), 4.0_f64.to_bits());
        assert_eq!(below.max.to_bits(), 6.0_f64.to_bits());

        let above = style_fit_metric("abv", 6.1, 4.0, 6.0);
        assert_eq!(above.status, "above");
        assert_eq!(above.key, "abv");
        assert_eq!(above.value.to_bits(), 6.1_f64.to_bits());
        assert_eq!(above.min.to_bits(), 4.0_f64.to_bits());
        assert_eq!(above.max.to_bits(), 6.0_f64.to_bits());
    }
}
