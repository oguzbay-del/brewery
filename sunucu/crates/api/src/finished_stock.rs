//! Finished-goods lots (PS6 and PS11, #2268 and #2275, migration 0300). A lot is made from one
//! line of the existing packaging record, one time only. Its quantity changes only by a movement:
//! `produce` at the start, `adjust` for a correction, `destroy` at the end. A wrong filling is not
//! deleted. A new lot waits in `quarantine`; only a person with `release.approve` makes it
//! sellable, after the batch has a `released` decision. A later `held` or `rejected` decision
//! blocks the sellable lots (trigger in the migration).

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use chrono::{DateTime, Days, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    AppState,
    batches::{QualityOutcome, current_results},
    concurrency::{Concurrency, check_if_match, etag_value},
    context::RequestContext,
    error::{ApiJson, ApiQuery, ApiResult, FieldIssue, MergePatch},
    library::{issue, not_found, sqlstate, workspace},
    recipe_org::conflict,
    trade_master::{audit, constraint_error, done, optional, patched},
};

const VIEW_PERMISSION: &str = "packaging.view";
const MANAGE_PERMISSION: &str = "packaging.manage";
const RELEASE_PERMISSION: &str = "release.approve";
const STATUSES: [&str; 4] = ["quarantine", "sellable", "blocked", "destroyed"];

/// A finished-goods lot.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct FinishedLot {
    /// Identifier.
    pub id: Uuid,
    /// Line of the packaging record.
    pub packaging_run_line_id: Uuid,
    /// Packaging work order.
    pub work_order_id: Option<Uuid>,
    /// Finished product.
    pub finished_product_id: Option<Uuid>,
    /// Name of the product.
    pub product_name: Option<String>,
    /// Lot code of the packaging line.
    pub lot_code: String,
    /// Time of the filling.
    pub packaged_at: DateTime<Utc>,
    /// Best-before date.
    pub expires_on: Option<NaiveDate>,
    /// Warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Packages in stock.
    pub quantity: i32,
    /// `quarantine`, `sellable`, `blocked` or `destroyed`.
    pub status: String,
    /// Notes.
    pub notes: Option<String>,
    /// Version for `If-Match`.
    pub version: i64,
}

/// A movement of a lot.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct FinishedMovement {
    /// Identifier.
    pub id: Uuid,
    /// `produce`, `ship`, `return`, `adjust`, `count` or `destroy`.
    pub kind: String,
    /// Signed number of packages.
    pub quantity: i32,
    /// Time.
    pub occurred_at: DateTime<Utc>,
    /// Reason.
    pub reason: Option<String>,
}

/// A container that was filled from the packaging line of the lot.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct LotContainer {
    /// Container.
    pub id: Uuid,
    /// Serial number.
    pub serial_number: String,
    /// Status of the container now.
    pub status: String,
}

/// A lot with its movements and containers.
#[derive(Debug, Serialize, ToSchema)]
pub struct FinishedLotDetail {
    /// The lot.
    #[serde(flatten)]
    pub lot: FinishedLot,
    /// Movements, oldest first.
    pub movements: Vec<FinishedMovement>,
    /// Containers filled from the line.
    pub containers: Vec<LotContainer>,
}

/// Body of a new lot.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewFinishedLot {
    /// Line of the packaging record.
    pub packaging_run_line_id: Uuid,
    /// Product with the package type of the line.
    pub finished_product_id: Uuid,
    /// Warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Packaging work order of the same product.
    pub work_order_id: Option<Uuid>,
    /// Best-before date. Default: the filling date plus the shelf life of the product.
    pub expires_on: Option<NaiveDate>,
    /// Up to 2000 characters.
    pub notes: Option<String>,
}

/// The fields that a correction can change.
#[derive(Debug, Serialize, Deserialize)]
struct LotCorrection {
    warehouse_id: Option<Uuid>,
    expires_on: Option<NaiveDate>,
    notes: Option<String>,
}

/// Body of a status step.
#[derive(Debug, Deserialize, ToSchema)]
pub struct FinishedLotStatus {
    /// `sellable`, `blocked` or `destroyed`.
    pub status: String,
    /// Necessary for `blocked` and `destroyed`; up to 500 characters.
    pub reason: Option<String>,
}

/// Body of a correction.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewFinishedAdjustment {
    /// Signed number of packages, not zero.
    pub quantity: i32,
    /// 1 to 500 characters.
    pub reason: String,
}

/// Filter of the lot list.
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct LotFilter {
    /// Only this status.
    pub status: Option<String>,
    /// Only this product.
    pub product_id: Option<Uuid>,
}

/// The stock of one product in one warehouse.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct FinishedStock {
    /// Product.
    pub finished_product_id: Option<Uuid>,
    /// Name of the product.
    pub product_name: Option<String>,
    /// Warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Packages that can be sold.
    pub sellable: i64,
    /// Packages of these that sales orders hold.
    pub reserved: i64,
    /// Packages for a new order: sellable and not past the best-before date, less the reserved.
    pub available: i64,
    /// Packages that wait for a release.
    pub quarantine: i64,
    /// Blocked packages.
    pub blocked: i64,
}

const LOT_SELECT: &str = "SELECT l.id, l.packaging_run_line_id, l.finished_product_id, \
     p.name AS product_name, l.work_order_id, l.lot_code, l.packaged_at, l.expires_on, l.warehouse_id, \
     l.quantity, l.status, l.notes, l.version \
     FROM finished_goods_lots l LEFT JOIN finished_products p ON p.id = l.finished_product_id \
     WHERE l.deleted_at IS NULL";

pub(crate) async fn lot(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<FinishedLot> {
    let lock = if lock { " FOR UPDATE OF l" } else { "" };
    let sql = sqlx::AssertSqlSafe(format!("{LOT_SELECT} AND l.id = $1{lock}"));
    sqlx::query_as(sql)
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

async fn detail(tx: &mut PgConnection, id: Uuid) -> ApiResult<FinishedLotDetail> {
    let lot = lot(tx, id, false).await?;
    let movements = sqlx::query_as(
        "SELECT id, kind, quantity, occurred_at, reason FROM finished_goods_movements \
         WHERE lot_id = $1 ORDER BY occurred_at, id",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let containers = sqlx::query_as(
        "SELECT c.id, c.serial_number, c.status FROM container c \
         WHERE c.deleted_at IS NULL AND EXISTS (SELECT 1 FROM container_event e \
             WHERE e.container_id = c.id AND e.event_type = 'fill' \
               AND e.last_fill_line_id = $1) \
         ORDER BY c.serial_number",
    )
    .bind(lot.packaging_run_line_id)
    .fetch_all(tx)
    .await?;
    Ok(FinishedLotDetail {
        lot,
        movements,
        containers,
    })
}

struct Movement<'a> {
    ws: Uuid,
    user: Uuid,
    lot_id: Uuid,
    kind: &'a str,
    quantity: i32,
    reason: Option<&'a str>,
}

async fn movement(tx: &mut PgConnection, m: Movement<'_>) -> ApiResult<()> {
    sqlx::query(
        "INSERT INTO finished_goods_movements (id, workspace_id, lot_id, kind, quantity, reason, \
             created_by) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(Uuid::now_v7())
    .bind(m.ws)
    .bind(m.lot_id)
    .bind(m.kind)
    .bind(m.quantity)
    .bind(m.reason)
    .bind(m.user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

fn with_etag<T: Serialize>(version: i64, body: &T) -> Response {
    (
        [(axum::http::header::ETAG, etag_value(version))],
        Json(body),
    )
        .into_response()
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/finished-lots",
    tag = "trade",
    operation_id = "finishedlot_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"), LotFilter),
    responses((status = 200, description = "Up to 500 lots, newest first",
        body = [FinishedLot], example = json!([lot_example()])))
)]
pub async fn finishedlot_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(filter): ApiQuery<LotFilter>,
) -> ApiResult<Json<Vec<FinishedLot>>> {
    ctx.require(VIEW_PERMISSION)?;
    if filter
        .status
        .as_deref()
        .is_some_and(|s| !STATUSES.contains(&s))
    {
        return Err(issue("/status", "invalid_value"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let sql = sqlx::AssertSqlSafe(format!(
        "{LOT_SELECT} AND ($1::text IS NULL OR l.status = $1) \
           AND ($2::uuid IS NULL OR l.finished_product_id = $2) \
         ORDER BY l.packaged_at DESC, l.id DESC LIMIT 500"
    ));
    let rows = sqlx::query_as(sql)
        .bind(filter.status)
        .bind(filter.product_id)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(rows))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/finished-lots",
    tag = "trade",
    operation_id = "finishedlot_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewFinishedLot,
    responses((status = 201, description = "The lot", body = FinishedLotDetail,
        example = json!(detail_example())))
)]
pub async fn finishedlot_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewFinishedLot>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut issues = Vec::new();
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    done(issues)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let line: Option<(Uuid, i32, String, DateTime<Utc>, Uuid)> = sqlx::query_as(
        "SELECT l.package_type_id, l.quantity, l.lot_code, l.created_at, v.recipe_id \
         FROM packaging_run_lines l JOIN packaging_runs r ON r.id = l.run_id \
         JOIN batches b ON b.id = l.batch_id \
         JOIN recipe_versions v ON v.id = b.recipe_version_id \
         WHERE l.id = $1 AND l.deleted_at IS NULL AND r.deleted_at IS NULL \
           AND b.deleted_at IS NULL",
    )
    .bind(body.packaging_run_line_id)
    .fetch_optional(&mut *tx)
    .await?;
    let (package_type, quantity, lot_code, packaged_at, recipe) =
        line.ok_or_else(|| issue("/packaging_run_line_id", "reference_not_found"))?;
    let product: Option<(Uuid, Option<i32>, Option<Uuid>)> = sqlx::query_as(
        "SELECT package_type_id, shelf_life_days, recipe_id FROM finished_products \
         WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(body.finished_product_id)
    .fetch_optional(&mut *tx)
    .await?;
    let (product_package, shelf_life, product_recipe) =
        product.ok_or_else(|| issue("/finished_product_id", "reference_not_found"))?;
    if product_package != package_type {
        return Err(issue("/finished_product_id", "package_type_mismatch"));
    }
    // A product of one beer does not take the packages of another beer.
    if product_recipe.is_some_and(|r| r != recipe) {
        return Err(issue("/finished_product_id", "recipe_mismatch"));
    }
    let expires_on = body.expires_on.or_else(|| {
        let days = u64::try_from(shelf_life?).ok()?;
        packaged_at.date_naive().checked_add_days(Days::new(days))
    });
    check_expiry(expires_on, packaged_at)?;
    if let Some(order) = body.work_order_id {
        // Same product, and the batch of the order if it names one.
        let product: Option<Uuid> = sqlx::query_scalar(
            "SELECT o.finished_product_id FROM packaging_work_orders o \
             WHERE o.id = $1 AND o.deleted_at IS NULL AND o.status <> 'cancelled' \
               AND (o.batch_id IS NULL OR o.batch_id = (SELECT batch_id \
                    FROM packaging_run_lines WHERE id = $2))",
        )
        .bind(order)
        .bind(body.packaging_run_line_id)
        .fetch_optional(&mut *tx)
        .await?;
        if product != Some(body.finished_product_id) {
            return Err(issue("/work_order_id", "reference_not_found"));
        }
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO finished_goods_lots (id, workspace_id, packaging_run_line_id, \
             finished_product_id, lot_code, packaged_at, expires_on, warehouse_id, notes, \
             created_by, updated_by, work_order_id) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, $11)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.packaging_run_line_id)
    .bind(body.finished_product_id)
    .bind(lot_code)
    .bind(packaged_at)
    .bind(expires_on)
    .bind(body.warehouse_id)
    .bind(&body.notes)
    .bind(user)
    .bind(body.work_order_id)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/packaging_run_line_id", "duplicate"),
        _ => constraint_error(e),
    })?;
    movement(
        &mut tx,
        Movement {
            ws,
            user,
            lot_id: id,
            kind: "produce",
            quantity,
            reason: None,
        },
    )
    .await?;
    let row = detail(&mut tx, id).await?;
    audit(&mut tx, &ctx, ws, "finished_lot", id, None, &row.lot).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, with_etag(row.lot.version, &row)).into_response())
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/finished-lots/{id}",
    tag = "trade",
    operation_id = "finishedlot_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Lot")
    ),
    responses((status = 200, description = "The lot", body = FinishedLotDetail,
        example = json!(detail_example())))
)]
pub async fn finishedlot_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = detail(&mut tx, id).await?;
    Ok(with_etag(row.lot.version, &row))
}

/// The best-before date is not before the filling.
fn check_expiry(expires_on: Option<NaiveDate>, packaged_at: DateTime<Utc>) -> ApiResult<()> {
    if expires_on.is_some_and(|d| d < packaged_at.date_naive()) {
        return Err(issue("/expires_on", "out_of_range"));
    }
    Ok(())
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/finished-lots/{id}",
    tag = "trade",
    operation_id = "finishedlot_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Lot")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The corrected lot", body = FinishedLotDetail,
        example = json!(detail_example())))
)]
pub async fn finishedlot_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = lot(&mut tx, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    // A lot on sale is blocked first; a destroyed lot is history.
    if !matches!(before.status.as_str(), "quarantine" | "blocked") {
        return Err(conflict("/id", "lot_not_editable"));
    }
    let body: LotCorrection = patched(&before, &["warehouse_id", "expires_on", "notes"], &patch)?;
    let mut issues = Vec::new();
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    done(issues)?;
    check_expiry(body.expires_on, before.packaged_at)?;
    sqlx::query(
        "UPDATE finished_goods_lots SET warehouse_id = $2, expires_on = $3, notes = $4, \
             updated_by = $5 WHERE id = $1",
    )
    .bind(id)
    .bind(body.warehouse_id)
    .bind(body.expires_on)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = detail(&mut tx, id).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        "finished_lot",
        id,
        Some(&before),
        &row.lot,
    )
    .await?;
    tx.commit().await?;
    Ok(with_etag(row.lot.version, &row))
}

/// The steps that a lot can take.
fn step_allowed(from: &str, to: &str) -> bool {
    match to {
        "sellable" => matches!(from, "quarantine" | "blocked"),
        "blocked" => matches!(from, "quarantine" | "sellable"),
        "destroyed" => matches!(from, "quarantine" | "blocked"),
        _ => false,
    }
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/finished-lots/{id}/status",
    tag = "trade",
    operation_id = "finishedlot_status",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Lot"),
        ("If-Match" = String, Header, description = "Version of the lot")
    ),
    request_body = FinishedLotStatus,
    responses((status = 200, description = "The lot after the step", body = FinishedLotDetail,
        example = json!(detail_example())))
)]
pub async fn finishedlot_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<FinishedLotStatus>,
) -> ApiResult<Response> {
    ctx.require(VIEW_PERMISSION)?;
    match body.status.as_str() {
        // Quality releases and blocks without the right to manage packaging.
        "sellable" => ctx.require(RELEASE_PERMISSION)?,
        "blocked" if ctx.has_permission(RELEASE_PERMISSION) => {}
        _ => ctx.require(MANAGE_PERMISSION)?,
    }
    let ws = workspace(&ctx)?;
    let reason = body.reason.as_deref().map(str::trim).unwrap_or_default();
    let mut issues = Vec::new();
    if !matches!(body.status.as_str(), "sellable" | "blocked" | "destroyed") {
        issues.push(FieldIssue::new("/status", "invalid_value"));
    }
    if reason.chars().count() > 500 || (reason.is_empty() && body.status != "sellable") {
        issues.push(FieldIssue::new("/reason", "required"));
    }
    done(issues)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let mut failed_result = false;
    let mut batch_id = None;
    if body.status == "sellable" {
        // The batch first, as a quality decision does. A decision that runs now waits or is seen.
        let batch: Option<Uuid> = sqlx::query_scalar(
            "SELECT b.id FROM batches b WHERE b.id = (SELECT l.batch_id \
                 FROM packaging_run_lines l JOIN finished_goods_lots f \
                     ON f.packaging_run_line_id = l.id WHERE f.id = $1) FOR UPDATE",
        )
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?;
        batch_id = batch;
        if let Some(batch) = batch {
            failed_result = current_results(&mut tx, batch)
                .await?
                .iter()
                .any(|r| r.outcome == QualityOutcome::Fail);
        }
    }
    let before = lot(&mut tx, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if !step_allowed(&before.status, &body.status) {
        return Err(conflict("/status", "invalid_transition"));
    }
    if failed_result {
        return Err(conflict("/status", "quality_result_failed"));
    }
    // A hold after the release of the batch also stops its lots.
    if let Some(batch) = batch_id {
        crate::deviations::check_not_held(&mut tx, batch, "/status").await?;
    }
    if body.status == "sellable" {
        // The last quality decision for the batch, or for the packaging run of the lot.
        let decision: Option<String> = sqlx::query_scalar(
            "SELECT r.decision FROM releases r \
             JOIN packaging_run_lines l ON l.batch_id = r.batch_id \
                 AND (r.packaging_run_id IS NULL OR r.packaging_run_id = l.run_id) \
             WHERE l.id = $1 ORDER BY r.decided_at DESC, r.id DESC LIMIT 1",
        )
        .bind(before.packaging_run_line_id)
        .fetch_optional(&mut *tx)
        .await?;
        if decision.as_deref() != Some("released") {
            return Err(conflict("/status", "batch_not_released"));
        }
    }
    if body.status == "destroyed" && before.quantity > 0 {
        movement(
            &mut tx,
            Movement {
                ws,
                user,
                lot_id: id,
                kind: "destroy",
                quantity: -before.quantity,
                reason: Some(reason),
            },
        )
        .await?;
    }
    sqlx::query("UPDATE finished_goods_lots SET status = $2, updated_by = $3 WHERE id = $1")
        .bind(id)
        .bind(&body.status)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    let row = detail(&mut tx, id).await?;
    let mut after = json!(row.lot);
    after["reason"] = json!(reason);
    audit(
        &mut tx,
        &ctx,
        ws,
        "finished_lot",
        id,
        Some(&json!(before)),
        &after,
    )
    .await?;
    tx.commit().await?;
    Ok(with_etag(row.lot.version, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/finished-lots/{id}/adjustments",
    tag = "trade",
    operation_id = "finishedlot_adjust",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Lot")
    ),
    request_body = NewFinishedAdjustment,
    responses((status = 200, description = "The lot after the correction",
        body = FinishedLotDetail, example = json!(detail_example())))
)]
pub async fn finishedlot_adjust(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewFinishedAdjustment>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let reason = body.reason.trim();
    let mut issues = Vec::new();
    if body.quantity == 0 || !(-1_000_000..=1_000_000).contains(&body.quantity) {
        issues.push(FieldIssue::new("/quantity", "out_of_range"));
    }
    if reason.is_empty() || reason.chars().count() > 500 {
        issues.push(FieldIssue::new("/reason", "required"));
    }
    done(issues)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = lot(&mut tx, id, true).await?;
    if before.status == "destroyed" {
        return Err(conflict("/id", "lot_destroyed"));
    }
    // More packages in a sellable lot put new goods on sale without a release.
    if body.quantity > 0 && before.status == "sellable" {
        ctx.require(RELEASE_PERMISSION)?;
    }
    if before.quantity + body.quantity < 0 {
        return Err(conflict("/quantity", "insufficient_stock"));
    }
    movement(
        &mut tx,
        Movement {
            ws,
            user: ctx.identity.user_id,
            lot_id: id,
            kind: "adjust",
            quantity: body.quantity,
            reason: Some(reason),
        },
    )
    .await?;
    let row = detail(&mut tx, id).await?;
    let mut after = json!(row.lot);
    after["reason"] = json!(reason);
    audit(
        &mut tx,
        &ctx,
        ws,
        "finished_lot",
        id,
        Some(&json!(before)),
        &after,
    )
    .await?;
    tx.commit().await?;
    Ok(with_etag(row.lot.version, &row))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/finished-stock",
    tag = "trade",
    operation_id = "finishedstock_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "Stock by product and warehouse",
        body = [FinishedStock], example = json!([stock_example()])))
)]
pub async fn finishedstock_list(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Json<Vec<FinishedStock>>> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let rows = sqlx::query_as(
        "SELECT l.finished_product_id, p.name AS product_name, l.warehouse_id, \
             coalesce(sum(l.quantity) FILTER (WHERE l.status = 'sellable'), 0) AS sellable, \
             coalesce(sum(r.quantity), 0)::bigint AS reserved, \
             coalesce(sum(l.quantity - coalesce(r.quantity, 0)) FILTER (WHERE \
                 l.status = 'sellable' AND (l.expires_on IS NULL \
                 OR l.expires_on >= current_date)), 0)::bigint AS available, \
             coalesce(sum(l.quantity) FILTER (WHERE l.status = 'quarantine'), 0) AS quarantine, \
             coalesce(sum(l.quantity) FILTER (WHERE l.status = 'blocked'), 0) AS blocked \
         FROM finished_goods_lots l \
         LEFT JOIN finished_products p ON p.id = l.finished_product_id \
         LEFT JOIN LATERAL (SELECT sum(quantity) AS quantity FROM sales_order_reservations \
             WHERE lot_id = l.id AND status = 'active') r ON true \
         WHERE l.deleted_at IS NULL AND l.quantity > 0 \
         GROUP BY l.finished_product_id, p.name, l.warehouse_id \
         ORDER BY p.name, l.finished_product_id, l.warehouse_id",
    )
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(rows))
}

// --- examples ----------------------------------------------------------------------------

fn lot_example() -> Value {
    json!({"id": "0192f1c07a3b70008000000000000021",
        "packaging_run_line_id": "0192f1c07a3b7000800000000000000f",
        "finished_product_id": "0192f1c07a3b70008000000000000020",
        "product_name": "Pale Ale 30 l keg", "work_order_id": null, "lot_code": "B-2026-014",
        "packaged_at": "2026-12-01T10:00:00Z", "expires_on": "2027-03-01",
        "warehouse_id": null, "quantity": 4, "status": "quarantine", "notes": null,
        "version": 2})
}

fn detail_example() -> Value {
    let mut lot = lot_example();
    lot["movements"] = json!([{"id": "0192f1c07a3b70008000000000000022", "kind": "produce",
        "quantity": 4, "occurred_at": "2026-12-01T10:00:00Z", "reason": null}]);
    lot["containers"] = json!([{"id": "0192f1c07a3b70008000000000000023",
        "serial_number": "K-001", "status": "filled"}]);
    lot
}

fn stock_example() -> Value {
    json!({"finished_product_id": "0192f1c07a3b70008000000000000020",
        "product_name": "Pale Ale 30 l keg", "warehouse_id": null, "sellable": 12,
        "reserved": 5, "available": 7, "quarantine": 4, "blocked": 0})
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(
                &format!("{WS}/finished-lots"),
                get(finishedlot_list).post(finishedlot_create),
            )
            .route(
                &format!("{WS}/finished-lots/{{id}}/adjustments"),
                post(finishedlot_adjust),
            ),
    );
    let others = Router::new()
        .route(
            &format!("{WS}/finished-lots/{{id}}"),
            get(finishedlot_get).patch(finishedlot_update),
        )
        .route(
            &format!("{WS}/finished-lots/{{id}}/status"),
            post(finishedlot_status),
        )
        .route(&format!("{WS}/finished-stock"), get(finishedstock_list));
    crate::authenticated(state, creates.merge(others))
}

mod spec {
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

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("finishedlot_list", Some("packaging.view"), None, READ),
        file_op("finishedlot_create", Some("packaging.manage"), None, CREATE),
        file_op("finishedlot_get", Some("packaging.view"), None, READ),
        file_op(
            "finishedlot_update",
            Some("packaging.manage"),
            Some(Concurrency::FieldLww),
            UPDATE,
        ),
        file_op(
            "finishedlot_status",
            Some("packaging.view"),
            Some(Concurrency::Optimistic),
            STEP,
        ),
        file_op("finishedlot_adjust", Some("packaging.manage"), None, CREATE),
        file_op("finishedstock_list", Some("packaging.view"), None, READ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        finishedlot_list,
        finishedlot_create,
        finishedlot_get,
        finishedlot_update,
        finishedlot_status,
        finishedlot_adjust,
        finishedstock_list
    ),
    components(schemas(
        FinishedLot,
        FinishedMovement,
        LotContainer,
        FinishedLotDetail,
        NewFinishedLot,
        FinishedLotStatus,
        NewFinishedAdjustment,
        FinishedStock
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "finished_stock",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
