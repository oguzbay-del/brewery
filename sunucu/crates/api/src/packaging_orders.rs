//! Packaging work orders (PS11, #2275, migration 0305): what to fill, how many, from which batch
//! and tank, with which packaging material. The filling itself stays in the packaging record; a
//! finished lot can name the order. `complete` takes the material from stock: the oldest lot that
//! has not expired goes first. An item without a stock card only records the used quantity.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{Concurrency, check_if_match, etag_value},
    context::RequestContext,
    error::{ApiJson, ApiQuery, ApiResult, FieldIssue},
    library::{issue, not_found, workspace},
    recipe_org::conflict,
    trade_master::{audit, constraint_error, done, optional, text},
};

const VIEW_PERMISSION: &str = "packaging.view";
const MANAGE_PERMISSION: &str = "packaging.manage";
const STATUSES: [&str; 4] = ["open", "in_progress", "done", "cancelled"];

/// A packaging work order.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct PackagingOrder {
    /// Identifier.
    pub id: Uuid,
    /// Number that people use.
    pub code: String,
    /// Finished product.
    pub finished_product_id: Uuid,
    /// Name of the product.
    pub product_name: String,
    /// Source batch.
    pub batch_id: Option<Uuid>,
    /// Source tank.
    pub source_vessel_id: Option<Uuid>,
    /// Planned packages.
    pub planned_quantity: i32,
    /// Planned volume in litres.
    pub planned_volume_l: Option<f64>,
    /// Planned day.
    pub planned_on: Option<NaiveDate>,
    /// `open`, `in_progress`, `done` or `cancelled`.
    pub status: String,
    /// Filled packages.
    pub actual_quantity: Option<i32>,
    /// Filled volume in litres.
    pub actual_volume_l: Option<f64>,
    /// Loss in litres.
    pub loss_l: Option<f64>,
    /// Start of the work.
    pub started_at: Option<DateTime<Utc>>,
    /// End of the work.
    pub completed_at: Option<DateTime<Utc>>,
    /// Notes.
    pub notes: Option<String>,
    /// Version for `If-Match`.
    pub version: i64,
    /// Packaging material; empty in the list.
    #[sqlx(skip)]
    pub materials: Vec<OrderMaterial>,
}

/// Packaging material of an order.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct OrderMaterial {
    /// Purchase item.
    pub purchase_item_id: Uuid,
    /// Name of the item.
    pub item_name: String,
    /// Needed quantity.
    pub quantity: f64,
    /// Unit of the item.
    pub unit: String,
    /// Used quantity, after `complete`.
    pub consumed_quantity: Option<f64>,
}

/// Material of a new order.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewOrderMaterial {
    /// Purchase item.
    pub purchase_item_id: Uuid,
    /// More than zero.
    pub quantity: f64,
    /// The base unit of the item or one of its units.
    pub unit: String,
}

/// Body of a new order.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewPackagingOrder {
    /// 1 to 100 characters, unique in the workspace.
    pub code: String,
    /// Finished product.
    pub finished_product_id: Uuid,
    /// 1 or more.
    pub planned_quantity: i32,
    /// More than zero.
    pub planned_volume_l: Option<f64>,
    /// Planned day.
    pub planned_on: Option<NaiveDate>,
    /// Source batch.
    pub batch_id: Option<Uuid>,
    /// Source tank.
    pub source_vessel_id: Option<Uuid>,
    /// Up to 2000 characters.
    pub notes: Option<String>,
    /// Up to 50 items, each one time.
    #[serde(default)]
    pub materials: Vec<NewOrderMaterial>,
}

/// Used quantity of one material.
#[derive(Debug, Deserialize, ToSchema)]
pub struct UsedMaterial {
    /// Purchase item of the order.
    pub purchase_item_id: Uuid,
    /// Zero or more, in the unit of the order.
    pub quantity: f64,
}

/// Body of a step.
#[derive(Debug, Deserialize, ToSchema)]
pub struct PackagingOrderStep {
    /// `start`, `complete` or `cancel`.
    pub action: String,
    /// Necessary for `complete`.
    pub actual_quantity: Option<i32>,
    /// Filled volume in litres.
    pub actual_volume_l: Option<f64>,
    /// Loss in litres.
    pub loss_l: Option<f64>,
    /// Used material for `complete`. A material that is not named uses its planned quantity.
    #[serde(default)]
    pub used: Vec<UsedMaterial>,
}

/// Filter of the list.
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct OrderFilter {
    /// Only this status.
    pub status: Option<String>,
}

const ORDER_SELECT: &str = "SELECT o.id, o.code, o.finished_product_id, p.name AS product_name, \
     o.batch_id, o.source_vessel_id, o.planned_quantity, o.planned_volume_l, o.planned_on, \
     o.status, o.actual_quantity, o.actual_volume_l, o.loss_l, o.started_at, o.completed_at, \
     o.notes, o.version \
     FROM packaging_work_orders o JOIN finished_products p ON p.id = o.finished_product_id \
     WHERE o.deleted_at IS NULL";

async fn order(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<PackagingOrder> {
    let lock = if lock { " FOR UPDATE OF o" } else { "" };
    let sql = sqlx::AssertSqlSafe(format!("{ORDER_SELECT} AND o.id = $1{lock}"));
    let mut row: PackagingOrder = sqlx::query_as(sql)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    row.materials = sqlx::query_as(
        "SELECT m.purchase_item_id, i.name AS item_name, m.quantity::float8 AS quantity, \
             m.unit, m.consumed_quantity::float8 AS consumed_quantity \
         FROM packaging_work_order_materials m JOIN purchase_items i ON i.id = m.purchase_item_id \
         WHERE m.work_order_id = $1 AND m.deleted_at IS NULL ORDER BY i.name, m.id",
    )
    .bind(id)
    .fetch_all(tx)
    .await?;
    Ok(row)
}

fn with_etag(row: &PackagingOrder) -> Response {
    (
        [(axum::http::header::ETAG, etag_value(row.version))],
        Json(row),
    )
        .into_response()
}

fn check_order(body: &NewPackagingOrder) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/code", &body.code, 100);
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    if !(1..=1_000_000).contains(&body.planned_quantity) {
        issues.push(FieldIssue::new("/planned_quantity", "out_of_range"));
    }
    if body
        .planned_volume_l
        .is_some_and(|v| !(v > 0.0 && v <= 1e9))
    {
        issues.push(FieldIssue::new("/planned_volume_l", "out_of_range"));
    }
    if body.materials.len() > 50 {
        issues.push(FieldIssue::new("/materials", "out_of_range"));
    }
    let mut seen = Vec::new();
    for (i, m) in body.materials.iter().take(50).enumerate() {
        if !(m.quantity > 0.0001 && m.quantity <= 1e9) {
            issues.push(FieldIssue::new(
                format!("/materials/{i}/quantity"),
                "out_of_range",
            ));
        }
        if seen.contains(&m.purchase_item_id) {
            issues.push(FieldIssue::new(
                format!("/materials/{i}/purchase_item_id"),
                "duplicate",
            ));
        }
        seen.push(m.purchase_item_id);
    }
    done(issues)
}

/// The stock unit and the divisor of an item base unit. Stock lots are in kg, l or count.
fn stock_unit(base_unit: &str) -> Option<(&'static str, f64)> {
    match base_unit {
        "g" => Some(("kg", 1000.0)),
        "ml" => Some(("l", 1000.0)),
        "kg" => Some(("kg", 1.0)),
        "l" => Some(("l", 1.0)),
        "count" => Some(("count", 1.0)),
        _ => None,
    }
}

/// Base units of one `unit` of an item; `None` for a unit that the item does not have.
async fn factor(tx: &mut PgConnection, item: Uuid, unit: &str) -> ApiResult<Option<f64>> {
    Ok(sqlx::query_scalar(
        "SELECT 1::float8 FROM purchase_items \
             WHERE id = $1 AND deleted_at IS NULL AND lower(base_unit) = lower($2) \
         UNION ALL \
         SELECT u.factor::float8 FROM purchase_item_units u \
             JOIN purchase_items i ON i.id = u.item_id \
             WHERE u.item_id = $1 AND i.deleted_at IS NULL AND u.deleted_at IS NULL \
               AND lower(u.unit) = lower($2) \
         LIMIT 1",
    )
    .bind(item)
    .bind(unit.trim())
    .fetch_optional(tx)
    .await?)
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/packaging-orders",
    tag = "trade",
    operation_id = "packagingorder_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"), OrderFilter),
    responses((status = 200, description = "Up to 500 orders, newest first",
        body = [PackagingOrder], example = json!([order_example()])))
)]
pub async fn packagingorder_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(filter): ApiQuery<OrderFilter>,
) -> ApiResult<Json<Vec<PackagingOrder>>> {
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
        "{ORDER_SELECT} AND ($1::text IS NULL OR o.status = $1) \
         ORDER BY o.created_at DESC, o.id DESC LIMIT 500"
    ));
    let rows = sqlx::query_as(sql)
        .bind(filter.status)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(rows))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/packaging-orders",
    tag = "trade",
    operation_id = "packagingorder_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewPackagingOrder,
    responses((status = 201, description = "The order", body = PackagingOrder,
        example = json!(order_example())))
)]
pub async fn packagingorder_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewPackagingOrder>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    check_order(&body)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let found: (bool, bool, bool) = sqlx::query_as(
        "SELECT EXISTS(SELECT 1 FROM finished_products WHERE id = $1 AND deleted_at IS NULL), \
             $2::uuid IS NULL OR EXISTS(SELECT 1 FROM batches \
                 WHERE id = $2 AND deleted_at IS NULL), \
             $3::uuid IS NULL OR EXISTS(SELECT 1 FROM vessels \
                 WHERE id = $3 AND deleted_at IS NULL)",
    )
    .bind(body.finished_product_id)
    .bind(body.batch_id)
    .bind(body.source_vessel_id)
    .fetch_one(&mut *tx)
    .await?;
    for (ok, field) in [
        (found.0, "/finished_product_id"),
        (found.1, "/batch_id"),
        (found.2, "/source_vessel_id"),
    ] {
        if !ok {
            return Err(issue(field, "reference_not_found"));
        }
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO packaging_work_orders (id, workspace_id, code, finished_product_id, \
             planned_quantity, planned_volume_l, planned_on, batch_id, source_vessel_id, notes, \
             created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.code.trim())
    .bind(body.finished_product_id)
    .bind(body.planned_quantity)
    .bind(body.planned_volume_l)
    .bind(body.planned_on)
    .bind(body.batch_id)
    .bind(body.source_vessel_id)
    .bind(&body.notes)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    for (i, m) in body.materials.iter().enumerate() {
        if factor(&mut tx, m.purchase_item_id, &m.unit)
            .await?
            .is_none()
        {
            return Err(issue(&format!("/materials/{i}/unit"), "invalid_value"));
        }
        // A stock item must have a unit that stock can be taken in.
        let base: Option<String> = sqlx::query_scalar(
            "SELECT lower(base_unit) FROM purchase_items \
             WHERE id = $1 AND ingredient_id IS NOT NULL",
        )
        .bind(m.purchase_item_id)
        .fetch_optional(&mut *tx)
        .await?;
        if base.is_some_and(|b| stock_unit(&b).is_none()) {
            return Err(issue(
                &format!("/materials/{i}/purchase_item_id"),
                "unit_mismatch",
            ));
        }
        sqlx::query(
            "INSERT INTO packaging_work_order_materials (id, workspace_id, work_order_id, \
                 purchase_item_id, quantity, unit, created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $5::float8, $6, $7, $7)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(id)
        .bind(m.purchase_item_id)
        .bind(m.quantity)
        .bind(m.unit.trim())
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    let row = order(&mut tx, id, false).await?;
    audit(&mut tx, &ctx, ws, "packaging_order", id, None, &row).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, with_etag(&row)).into_response())
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/packaging-orders/{id}",
    tag = "trade",
    operation_id = "packagingorder_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Order")
    ),
    responses((status = 200, description = "The order", body = PackagingOrder,
        example = json!(order_example())))
)]
pub async fn packagingorder_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    Ok(with_etag(&order(&mut tx, id, false).await?))
}

fn check_step(body: &PackagingOrderStep, before: &PackagingOrder) -> ApiResult<()> {
    let allowed = match body.action.as_str() {
        "start" => before.status == "open",
        "complete" | "cancel" => matches!(before.status.as_str(), "open" | "in_progress"),
        _ => return Err(issue("/action", "invalid_value")),
    };
    if !allowed {
        return Err(conflict("/action", "invalid_transition"));
    }
    let mut issues = Vec::new();
    if body.action == "complete" {
        match body.actual_quantity {
            None => issues.push(FieldIssue::new("/actual_quantity", "required")),
            Some(q) if !(0..=1_000_000).contains(&q) => {
                issues.push(FieldIssue::new("/actual_quantity", "out_of_range"));
            }
            Some(_) => {}
        }
    }
    for (field, value) in [
        ("/actual_volume_l", body.actual_volume_l),
        ("/loss_l", body.loss_l),
    ] {
        if value.is_some_and(|v| !(0.0..=1e9).contains(&v)) {
            issues.push(FieldIssue::new(field, "out_of_range"));
        }
    }
    let mut seen = Vec::new();
    for (i, u) in body.used.iter().enumerate() {
        if seen.contains(&u.purchase_item_id) {
            issues.push(FieldIssue::new(
                format!("/used/{i}/purchase_item_id"),
                "duplicate",
            ));
        }
        seen.push(u.purchase_item_id);
        let known = before
            .materials
            .iter()
            .any(|m| m.purchase_item_id == u.purchase_item_id);
        if !known {
            issues.push(FieldIssue::new(
                format!("/used/{i}/purchase_item_id"),
                "reference_not_found",
            ));
        }
        if !(0.0..=1e9).contains(&u.quantity) {
            issues.push(FieldIssue::new(
                format!("/used/{i}/quantity"),
                "out_of_range",
            ));
        }
    }
    done(issues)
}

struct Consumer<'a> {
    ws: Uuid,
    user: Uuid,
    reason: &'a str,
}

/// Takes `quantity` base units of an ingredient from stock, the first expiry first.
async fn consume(
    tx: &mut PgConnection,
    c: &Consumer<'_>,
    ingredient: Uuid,
    base_unit: &str,
    quantity: f64,
) -> ApiResult<()> {
    let (unit, divisor) =
        stock_unit(base_unit).ok_or_else(|| conflict("/used", "unit_mismatch"))?;
    let mut left = quantity / divisor;
    let lots: Vec<(Uuid, f64)> = sqlx::query_as(
        "SELECT id, quantity FROM stock_lots \
         WHERE ingredient_id = $1 AND unit = $2 AND deleted_at IS NULL AND quantity > 0 \
           AND (expires_on IS NULL OR expires_on >= CURRENT_DATE) \
         ORDER BY expires_on NULLS LAST, received_on NULLS LAST, id FOR UPDATE",
    )
    .bind(ingredient)
    .bind(unit)
    .fetch_all(&mut *tx)
    .await?;
    for (lot, on_hand) in lots {
        if left <= 1e-9 {
            break;
        }
        let take = left.min(on_hand);
        sqlx::query(
            "INSERT INTO stock_movements (id, workspace_id, lot_id, kind, quantity, reason, \
                 created_by) VALUES ($1, $2, $3, 'consume', $4, $5, $6)",
        )
        .bind(Uuid::now_v7())
        .bind(c.ws)
        .bind(lot)
        .bind(-take)
        .bind(c.reason)
        .bind(c.user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
        left -= take;
    }
    if left > 1e-9 {
        return Err(conflict("/used", "insufficient_stock"));
    }
    Ok(())
}

async fn use_materials(
    tx: &mut PgConnection,
    c: &Consumer<'_>,
    before: &PackagingOrder,
    used: &[UsedMaterial],
) -> ApiResult<()> {
    for m in &before.materials {
        let quantity = used
            .iter()
            .find(|u| u.purchase_item_id == m.purchase_item_id)
            .map_or(m.quantity, |u| u.quantity);
        let item: (Option<Uuid>, String) = sqlx::query_as(
            "SELECT ingredient_id, lower(base_unit) FROM purchase_items WHERE id = $1",
        )
        .bind(m.purchase_item_id)
        .fetch_one(&mut *tx)
        .await?;
        if let (Some(ingredient), true) = (item.0, quantity > 0.0) {
            let factor = factor(&mut *tx, m.purchase_item_id, &m.unit)
                .await?
                .ok_or_else(|| conflict("/used", "unit_mismatch"))?;
            consume(&mut *tx, c, ingredient, &item.1, quantity * factor).await?;
        }
        sqlx::query(
            "UPDATE packaging_work_order_materials SET consumed_quantity = $3::float8, \
                 updated_by = $4 WHERE work_order_id = $1 AND purchase_item_id = $2 \
                 AND deleted_at IS NULL",
        )
        .bind(before.id)
        .bind(m.purchase_item_id)
        .bind(quantity)
        .bind(c.user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    Ok(())
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/packaging-orders/{id}/status",
    tag = "trade",
    operation_id = "packagingorder_status",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Order"),
        ("If-Match" = String, Header, description = "Version of the order")
    ),
    request_body = PackagingOrderStep,
    responses((status = 200, description = "The order after the step", body = PackagingOrder,
        example = json!(order_example())))
)]
pub async fn packagingorder_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<PackagingOrderStep>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = order(&mut tx, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    check_step(&body, &before)?;
    let status = match body.action.as_str() {
        "start" => "in_progress",
        "complete" => "done",
        _ => "cancelled",
    };
    if status == "done" {
        let reason = format!("Packaging order {}", before.code);
        let consumer = Consumer {
            ws,
            user,
            reason: &reason,
        };
        use_materials(&mut tx, &consumer, &before, &body.used).await?;
    }
    let complete = status == "done";
    sqlx::query(
        "UPDATE packaging_work_orders SET status = $2, \
             started_at = CASE WHEN $2 = 'in_progress' THEN now() ELSE started_at END, \
             completed_at = CASE WHEN $2 = 'done' THEN now() ELSE completed_at END, \
             actual_quantity = $3, actual_volume_l = $4, loss_l = $5, updated_by = $6 \
         WHERE id = $1",
    )
    .bind(id)
    .bind(status)
    .bind(body.actual_quantity.filter(|_| complete))
    .bind(body.actual_volume_l.filter(|_| complete))
    .bind(body.loss_l.filter(|_| complete))
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = order(&mut tx, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        "packaging_order",
        id,
        Some(&before),
        &row,
    )
    .await?;
    tx.commit().await?;
    Ok(with_etag(&row))
}

fn order_example() -> Value {
    json!({"id": "0192f1c07a3b70008000000000000031", "code": "PK-2027-001",
        "finished_product_id": "0192f1c07a3b70008000000000000020",
        "product_name": "Pale Ale 30 l keg", "batch_id": null, "source_vessel_id": null,
        "planned_quantity": 4, "planned_volume_l": 120.0, "planned_on": "2027-01-05",
        "status": "open", "actual_quantity": null, "actual_volume_l": null, "loss_l": null,
        "started_at": null, "completed_at": null, "notes": null, "version": 1,
        "materials": [{"purchase_item_id": "0192f1c07a3b70008000000000000032",
            "item_name": "Keg seal", "quantity": 4.0, "unit": "count",
            "consumed_quantity": null}]})
}

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new().route(
            &format!("{WS}/packaging-orders"),
            get(packagingorder_list).post(packagingorder_create),
        ),
    );
    let others = Router::new()
        .route(
            &format!("{WS}/packaging-orders/{{id}}"),
            get(packagingorder_get),
        )
        .route(
            &format!("{WS}/packaging-orders/{{id}}/status"),
            post(packagingorder_status),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ};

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
        file_op("packagingorder_list", Some("packaging.view"), None, READ),
        file_op(
            "packagingorder_create",
            Some("packaging.manage"),
            None,
            CREATE,
        ),
        file_op("packagingorder_get", Some("packaging.view"), None, READ),
        file_op(
            "packagingorder_status",
            Some("packaging.manage"),
            Some(Concurrency::Optimistic),
            STEP,
        ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        packagingorder_list,
        packagingorder_create,
        packagingorder_get,
        packagingorder_status
    ),
    components(schemas(
        PackagingOrder,
        OrderMaterial,
        NewPackagingOrder,
        NewOrderMaterial,
        PackagingOrderStep,
        UsedMaterial
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "packaging_orders",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
