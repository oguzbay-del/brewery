//! Packaging and finished lot (scope 2.15, migration 0305): the product catalog, packaging work
//! orders, the fill of a finished lot from the existing packaging record, the reverse entry of a
//! wrong fill, and the volume reconciliation with the tank.
//!
//! There is no second filling screen. A run line comes from `packagingrun_line_create`
//! (`containers.rs`), kegs are filled with `container_fill`, and `packaging_fill` turns a run
//! line into one finished lot. Nothing is deleted: a wrong fill gets a reverse movement and a
//! reverse row for each keg link.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, patch, post},
};
use chrono::{DateTime, NaiveDate, Utc};
use db::{AuditEvent, NewAuditEntry};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState, authenticated, concurrency,
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult},
    idempotent,
    library::{created_response, id_cursor, issue, not_found, paging, sqlstate, workspace},
    pagination::{ListParams, Page},
    recipe_org::conflict,
};

const VIEW: &str = "packaging.view";
const MANAGE: &str = "packaging.manage";

// --- shared helpers of the trade modules ---------------------------------------------------

/// One audit row of a trade record, in the transaction of the change.
pub(crate) async fn audit(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    record_kind: &str,
    record_id: Uuid,
    action: &str,
    new_value: Value,
) -> ApiResult<()> {
    let mut value = new_value;
    if let Some(map) = value.as_object_mut() {
        map.insert("action".to_owned(), json!(action));
    }
    db::append_audit(
        tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event: AuditEvent::TradeWrite,
            record_kind: record_kind.to_owned(),
            record_id: Some(record_id),
            previous_value: None,
            new_value: Some(value),
            reason: None,
        },
    )
    .await?;
    Ok(())
}

/// Maps the database constraints of the trade tables to API errors.
pub(crate) fn db_error(e: sqlx::Error) -> ApiError {
    match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/", "already_exists"),
        Some("23503") => issue("/", "reference_not_found"),
        Some("23514" | "22003" | "22P02") => issue("/", "constraint_violated"),
        Some("23000") => conflict("/", "state_not_allowed"),
        _ => e.into(),
    }
}

/// `422` when the text is empty or longer than `max`.
pub(crate) fn text(field: &str, value: &str, max: usize) -> ApiResult<String> {
    let value = value.trim();
    if value.is_empty() || value.chars().count() > max {
        return Err(issue(field, "invalid_length"));
    }
    Ok(value.to_owned())
}

/// `422` when the row of `table` does not exist in the workspace of the request.
/// `table` is a constant of the code, never request input.
pub(crate) async fn exists(
    tx: &mut PgConnection,
    table: &'static str,
    id: Uuid,
    field: &str,
) -> ApiResult<()> {
    let found: bool = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "SELECT EXISTS (SELECT 1 FROM {table} WHERE id = $1 AND deleted_at IS NULL)"
    )))
    .bind(id)
    .fetch_one(tx)
    .await?;
    if found { Ok(()) } else { Err(issue(field, "not_found")) }
}

// --- representations -----------------------------------------------------------------------

/// A product of the catalog: a beer in one package.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct PackagingProduct {
    /// Identifier.
    pub id: Uuid,
    /// Code, unique in the workspace.
    pub code: String,
    /// Name.
    pub name: String,
    /// The recipe of the beer.
    pub recipe_id: Option<Uuid>,
    /// The package type.
    pub package_type_id: Uuid,
    /// Volume of one pack in litres.
    pub volume_l: Option<f64>,
    /// Tax group label.
    pub tax_group: Option<String>,
    /// Shelf life in days.
    pub shelf_life_days: Option<i32>,
    /// Barcode.
    pub barcode: Option<String>,
    /// Deposit of one pack.
    pub deposit_amount: Option<f64>,
    /// Currency of the deposit.
    pub deposit_currency: Option<String>,
    /// Usable for new documents.
    pub active: bool,
    /// Record version (`ETag`).
    pub version: i64,
}

const PRODUCT_SQL: &str = "SELECT f.id, f.code, f.name, f.recipe_id, f.package_type_id, \
    COALESCE(f.volume_l, p.volume_l) AS volume_l, f.tax_group, f.shelf_life_days, f.barcode, \
    f.deposit_amount::float8 AS deposit_amount, f.deposit_currency::text AS deposit_currency, \
    f.active, f.version FROM finished_products f \
    JOIN package_types p ON p.id = f.package_type_id WHERE f.deleted_at IS NULL";

/// A material that a work order needs.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct WorkOrderMaterial {
    /// Identifier.
    pub id: Uuid,
    /// The purchase item.
    pub purchase_item_id: Uuid,
    /// Required quantity.
    pub quantity: f64,
    /// Unit of the required quantity.
    pub unit: String,
    /// Quantity taken from stock, in the unit of the stock lot.
    pub consumed_quantity: Option<f64>,
}

/// A packaging work order.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct WorkOrder {
    /// Identifier.
    pub id: Uuid,
    /// Code, unique in the workspace.
    pub code: String,
    /// Source batch.
    pub batch_id: Option<Uuid>,
    /// Source tank.
    pub source_vessel_id: Option<Uuid>,
    /// The product.
    pub finished_product_id: Uuid,
    /// Planned number of packs.
    pub planned_quantity: i32,
    /// Planned volume in litres.
    pub planned_volume_l: Option<f64>,
    /// Planned day.
    pub planned_on: Option<NaiveDate>,
    /// `open`, `in_progress`, `done`, `cancelled`.
    pub status: String,
    /// Packs filled (set when the order is done).
    pub actual_quantity: Option<i32>,
    /// Litres filled (set when the order is done).
    pub actual_volume_l: Option<f64>,
    /// Loss in litres.
    pub loss_l: Option<f64>,
    /// Notes.
    pub notes: Option<String>,
    /// Record version (`ETag`).
    pub version: i64,
    /// Required materials; empty in lists.
    #[sqlx(skip)]
    pub materials: Vec<WorkOrderMaterial>,
}

const ORDER_SQL: &str = "SELECT id, code, batch_id, source_vessel_id, finished_product_id, \
    planned_quantity, planned_volume_l, planned_on, status, actual_quantity, actual_volume_l, \
    loss_l, notes, version FROM packaging_work_orders WHERE deleted_at IS NULL";

/// A keg linked to a finished lot.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct LotContainer {
    /// Identifier of the link.
    pub id: Uuid,
    /// The keg.
    pub container_id: Option<Uuid>,
    /// Code of the keg at the scan.
    pub scan_code: String,
}

/// A finished goods lot.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct PackagedLot {
    /// Identifier.
    pub id: Uuid,
    /// Lot code.
    pub lot_code: String,
    /// The work order.
    pub work_order_id: Option<Uuid>,
    /// The product.
    pub finished_product_id: Option<Uuid>,
    /// The packaging run line of the fill.
    pub packaging_run_line_id: Uuid,
    /// The batch.
    pub batch_id: Uuid,
    /// Fill time.
    pub packaged_at: DateTime<Utc>,
    /// Best before.
    pub expires_on: Option<NaiveDate>,
    /// Warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Packs on hand.
    pub quantity: i32,
    /// `quarantine`, `sellable`, `blocked`, `destroyed`.
    pub status: String,
    /// The fill has a reverse entry.
    pub reversed: bool,
    /// Record version.
    pub version: i64,
    /// Linked kegs; empty in lists.
    #[sqlx(skip)]
    pub containers: Vec<LotContainer>,
}

const LOT_SQL: &str = "SELECT g.id, g.lot_code, g.work_order_id, g.finished_product_id, \
    g.packaging_run_line_id, l.batch_id, g.packaged_at, g.expires_on, g.warehouse_id, \
    g.quantity, g.status, EXISTS (SELECT 1 FROM finished_goods_movements m \
        WHERE m.lot_id = g.id AND m.reference_kind = 'packaging_reversal') AS reversed, \
    g.version FROM finished_goods_lots g \
    JOIN packaging_run_lines l ON l.id = g.packaging_run_line_id WHERE g.deleted_at IS NULL";

/// Volume of a work order against the tank.
#[derive(Debug, Serialize, ToSchema)]
pub struct Reconciliation {
    /// The work order.
    pub work_order_id: Uuid,
    /// Volume of the tank or of the batch; `null` when neither is recorded.
    pub tank_volume_l: Option<f64>,
    /// Litres in the lots that are not reversed.
    pub filled_volume_l: f64,
    /// Packs in the lots that are not reversed.
    pub filled_quantity: i64,
    /// Recorded loss.
    pub loss_l: Option<f64>,
    /// Tank volume minus filled volume minus loss; `null` when the tank volume is unknown.
    pub difference_l: Option<f64>,
}

// --- request bodies ------------------------------------------------------------------------

/// New product of the catalog.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewProduct {
    /// Code.
    pub code: String,
    /// Name.
    pub name: String,
    /// The recipe of the beer.
    pub recipe_id: Option<Uuid>,
    /// The package type.
    pub package_type_id: Uuid,
    /// Volume of one pack in litres; default: the volume of the package type.
    pub volume_l: Option<f64>,
    /// Tax group label.
    pub tax_group: Option<String>,
    /// Shelf life in days.
    pub shelf_life_days: Option<i32>,
    /// Barcode.
    pub barcode: Option<String>,
    /// Deposit of one pack.
    pub deposit_amount: Option<f64>,
    /// Currency of the deposit.
    pub deposit_currency: Option<String>,
}

/// Change of a product. An absent field stays.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ProductPatch {
    /// Name.
    pub name: Option<String>,
    /// Volume of one pack in litres.
    pub volume_l: Option<f64>,
    /// Tax group label.
    pub tax_group: Option<String>,
    /// Shelf life in days.
    pub shelf_life_days: Option<i32>,
    /// Barcode.
    pub barcode: Option<String>,
    /// Usable for new documents.
    pub active: Option<bool>,
}

/// A material of a new work order.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewMaterial {
    /// The purchase item.
    pub purchase_item_id: Uuid,
    /// Required quantity.
    pub quantity: f64,
    /// Unit.
    pub unit: String,
}

/// New work order.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewWorkOrder {
    /// Code.
    pub code: String,
    /// The product.
    pub finished_product_id: Uuid,
    /// Planned number of packs.
    pub planned_quantity: i32,
    /// Source batch.
    pub batch_id: Option<Uuid>,
    /// Source tank.
    pub source_vessel_id: Option<Uuid>,
    /// Planned day.
    pub planned_on: Option<NaiveDate>,
    /// Notes.
    pub notes: Option<String>,
    /// Required materials.
    #[serde(default)]
    pub materials: Vec<NewMaterial>,
}

/// Close of a work order.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct CompleteBody {
    /// Loss in litres.
    pub loss_l: Option<f64>,
}

/// Material taken from stock.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ConsumeBody {
    /// The stock lot.
    pub stock_lot_id: Uuid,
    /// Quantity in the unit of the stock lot.
    pub quantity: f64,
}

/// A fill: the existing packaging record that becomes a finished lot.
#[derive(Debug, Deserialize, ToSchema)]
pub struct FillLotBody {
    /// The packaging run line.
    pub packaging_run_line_id: Uuid,
    /// Warehouse of the lot.
    pub warehouse_id: Option<Uuid>,
    /// Lot code; default: the lot code of the run line.
    pub lot_code: Option<String>,
}

/// Kegs that belong to a lot.
#[derive(Debug, Deserialize, ToSchema)]
pub struct LinkContainers {
    /// Scanned kegs. They must be filled from the run line of the lot.
    pub container_ids: Vec<Uuid>,
}

/// Reverse entry of a wrong fill.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ReverseBody {
    /// Why the fill is wrong.
    pub reason: String,
}

/// Filter of the product list.
#[derive(Debug, Deserialize)]
pub struct ProductFilter {
    /// Text in the code or name.
    pub q: Option<String>,
    /// Active or inactive only.
    pub active: Option<bool>,
}

/// Filter of the work order list.
#[derive(Debug, Deserialize)]
pub struct OrderFilter {
    /// Status.
    pub status: Option<String>,
}

/// Filter of the lot list.
#[derive(Debug, Deserialize)]
pub struct LotFilter {
    /// Product.
    pub product_id: Option<Uuid>,
    /// Work order.
    pub work_order_id: Option<Uuid>,
    /// Text in the lot code.
    pub q: Option<String>,
}

// --- queries -------------------------------------------------------------------------------

async fn fetch_product(tx: &mut PgConnection, id: Uuid) -> ApiResult<PackagingProduct> {
    sqlx::query_as(sqlx::AssertSqlSafe(format!("{PRODUCT_SQL} AND f.id = $1")))
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

async fn fetch_order(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<WorkOrder> {
    let lock = if lock { " FOR UPDATE" } else { "" };
    let mut order: WorkOrder =
        sqlx::query_as(sqlx::AssertSqlSafe(format!("{ORDER_SQL} AND id = $1{lock}")))
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(not_found)?;
    order.materials = sqlx::query_as(
        "SELECT id, purchase_item_id, quantity::float8 AS quantity, unit, \
             consumed_quantity::float8 AS consumed_quantity \
         FROM packaging_work_order_materials \
         WHERE work_order_id = $1 AND deleted_at IS NULL ORDER BY id",
    )
    .bind(id)
    .fetch_all(tx)
    .await?;
    Ok(order)
}

async fn fetch_lot(tx: &mut PgConnection, id: Uuid) -> ApiResult<PackagedLot> {
    let mut lot: PackagedLot =
        sqlx::query_as(sqlx::AssertSqlSafe(format!("{LOT_SQL} AND g.id = $1")))
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or_else(not_found)?;
    lot.containers = sqlx::query_as(
        "SELECT f.id, f.container_id, f.scan_code FROM container_lot_links f \
         WHERE f.finished_goods_lot_id = $1 AND f.kind = 'fill' AND NOT EXISTS ( \
             SELECT 1 FROM container_lot_links r WHERE r.reverses_id = f.id) ORDER BY f.id",
    )
    .bind(id)
    .fetch_all(tx)
    .await?;
    Ok(lot)
}

/// Filled packs and litres of the lots of a work order, without reversed lots.
async fn filled(tx: &mut PgConnection, order: Uuid) -> ApiResult<(i64, f64)> {
    Ok(sqlx::query_as(
        "SELECT COALESCE(sum(l.quantity), 0)::bigint, COALESCE(sum(l.volume_l), 0)::float8 \
         FROM finished_goods_lots g \
         JOIN packaging_run_lines l ON l.id = g.packaging_run_line_id \
         WHERE g.work_order_id = $1 AND g.deleted_at IS NULL AND NOT EXISTS ( \
             SELECT 1 FROM finished_goods_movements m \
             WHERE m.lot_id = g.id AND m.reference_kind = 'packaging_reversal')",
    )
    .bind(order)
    .fetch_one(tx)
    .await?)
}

// --- examples ------------------------------------------------------------------------------

fn product_example() -> Value {
    json!({"id": "0192f1c07a3b7000800000000000000a", "code": "IPA-K30", "name": "House IPA keg",
        "recipe_id": null, "package_type_id": "0192f1c07a3b7000800000000000000b",
        "volume_l": 30.0, "tax_group": "beer", "shelf_life_days": 90, "barcode": null,
        "deposit_amount": null, "deposit_currency": null, "active": true, "version": 1})
}

fn order_example() -> Value {
    json!({"id": "0192f1c07a3b7000800000000000000c", "code": "PW-1", "batch_id": null,
        "source_vessel_id": null, "finished_product_id": "0192f1c07a3b7000800000000000000a",
        "planned_quantity": 10, "planned_volume_l": 300.0, "planned_on": "2027-01-12",
        "status": "open", "actual_quantity": null, "actual_volume_l": null, "loss_l": null,
        "notes": null, "version": 1, "materials": []})
}

fn lot_example() -> Value {
    json!({"id": "0192f1c07a3b7000800000000000000d", "lot_code": "B-0001",
        "work_order_id": "0192f1c07a3b7000800000000000000c",
        "finished_product_id": "0192f1c07a3b7000800000000000000a",
        "packaging_run_line_id": "0192f1c07a3b7000800000000000000e",
        "batch_id": "0192f1c07a3b7000800000000000000f", "packaged_at": "2027-01-12T09:00:00Z",
        "expires_on": "2027-04-12", "warehouse_id": null, "quantity": 10,
        "status": "quarantine", "reversed": false, "version": 2, "containers": []})
}

// --- product catalog -----------------------------------------------------------------------

/// Lists the product catalog.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/packaging/products",
    tag = "packaging",
    operation_id = "packaging_product_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("q" = Option<String>, Query, description = "Text in the code or name"),
        ("active" = Option<bool>, Query, description = "Active or inactive only"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")
    ),
    responses((status = 200, description = "A page of products", body = Page<PackagingProduct>,
        example = json!({"items": [product_example()], "next_cursor": null})))
)]
pub async fn packaging_product_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<ProductFilter>,
) -> ApiResult<Json<Page<PackagingProduct>>> {
    ctx.require(VIEW)?;
    let paging = paging(&params, &["id"], "id")?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<PackagingProduct> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{PRODUCT_SQL} AND ($1::text IS NULL OR strpos(lower(f.code || ' ' || f.name), \
             lower($1)) > 0) AND ($2::boolean IS NULL OR f.active = $2) \
           AND ($3::uuid IS NULL OR f.id {cmp} $3) ORDER BY f.id {dir} LIMIT $4"
    )))
    .bind(&filter.q)
    .bind(filter.active)
    .bind(paging.id)
    .bind(i64::from(paging.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(Page::from_rows(rows, paging.limit, &paging.sort, |r| id_cursor(r.id))))
}

fn check_volume(volume: Option<f64>) -> ApiResult<()> {
    if volume.is_some_and(|v| !v.is_finite() || v <= 0.0) {
        return Err(issue("/volume_l", "out_of_range"));
    }
    Ok(())
}

/// Adds a product to the catalog.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/packaging/products",
    tag = "packaging",
    operation_id = "packaging_product_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewProduct,
    responses((status = 201, description = "The product", body = PackagingProduct,
        example = json!(product_example())))
)]
pub async fn packaging_product_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewProduct>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    let ws = workspace(&ctx)?;
    let code = text("/code", &body.code, 100)?;
    let name = text("/name", &body.name, 200)?;
    check_volume(body.volume_l)?;
    if body.shelf_life_days.is_some_and(|d| d < 0) {
        return Err(issue("/shelf_life_days", "out_of_range"));
    }
    if body.deposit_amount.is_some() != body.deposit_currency.is_some() {
        return Err(issue("/deposit_currency", "required_with_amount"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let package: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM package_types WHERE id = $1 AND deleted_at IS NULL \
             AND (workspace_id IS NULL OR workspace_id = $2))",
    )
    .bind(body.package_type_id)
    .bind(ws)
    .fetch_one(&mut *tx)
    .await?;
    if !package {
        return Err(issue("/package_type_id", "not_found"));
    }
    if let Some(recipe) = body.recipe_id {
        exists(&mut tx, "recipes", recipe, "/recipe_id").await?;
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO finished_products (id, workspace_id, code, name, recipe_id, \
             package_type_id, volume_l, tax_group, shelf_life_days, barcode, deposit_amount, \
             deposit_currency, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::float8::numeric, $12, $13, $13)",
    )
    .bind(id)
    .bind(ws)
    .bind(&code)
    .bind(&name)
    .bind(body.recipe_id)
    .bind(body.package_type_id)
    .bind(body.volume_l)
    .bind(&body.tax_group)
    .bind(body.shelf_life_days)
    .bind(&body.barcode)
    .bind(body.deposit_amount)
    .bind(&body.deposit_currency)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    audit(&mut tx, &ctx, ws, "finished_product", id, "create", json!({"code": code})).await?;
    let product = fetch_product(&mut tx, id).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/packaging/products/{id}"),
        product.version,
        &product,
    ))
}

/// Changes a product.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/packaging/products/{id}",
    tag = "packaging",
    operation_id = "packaging_product_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Product"),
        ("If-Match" = String, Header, description = "Version of the product")
    ),
    request_body = ProductPatch,
    responses((status = 200, description = "The product", body = PackagingProduct,
        example = json!(product_example())))
)]
pub async fn packaging_product_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ProductPatch>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    let ws = workspace(&ctx)?;
    check_volume(body.volume_l)?;
    let name = body.name.as_deref().map(|n| text("/name", n, 200)).transpose()?;
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query("SELECT 1 FROM finished_products WHERE id = $1 FOR UPDATE")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    let current = fetch_product(&mut tx, id).await?;
    concurrency::check_if_match(
        concurrency::Concurrency::Optimistic,
        &headers,
        current.version,
        || json!(current),
    )?;
    sqlx::query(
        "UPDATE finished_products SET name = COALESCE($2, name), \
             volume_l = COALESCE($3, volume_l), tax_group = COALESCE($4, tax_group), \
             shelf_life_days = COALESCE($5, shelf_life_days), barcode = COALESCE($6, barcode), \
             active = COALESCE($7, active), updated_by = $8 WHERE id = $1",
    )
    .bind(id)
    .bind(&name)
    .bind(body.volume_l)
    .bind(&body.tax_group)
    .bind(body.shelf_life_days)
    .bind(&body.barcode)
    .bind(body.active)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    audit(&mut tx, &ctx, ws, "finished_product", id, "update", json!({})).await?;
    let product = fetch_product(&mut tx, id).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(StatusCode::OK, product.version, &product))
}

// --- work orders ---------------------------------------------------------------------------

/// Lists the packaging work orders.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/packaging/work-orders",
    tag = "packaging",
    operation_id = "packaging_order_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "Status"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")
    ),
    responses((status = 200, description = "A page of work orders", body = Page<WorkOrder>,
        example = json!({"items": [order_example()], "next_cursor": null})))
)]
pub async fn packaging_order_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<OrderFilter>,
) -> ApiResult<Json<Page<WorkOrder>>> {
    ctx.require(VIEW)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<WorkOrder> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{ORDER_SQL} AND ($1::text IS NULL OR status = $1) \
           AND ($2::uuid IS NULL OR id {cmp} $2) ORDER BY id {dir} LIMIT $3"
    )))
    .bind(&filter.status)
    .bind(paging.id)
    .bind(i64::from(paging.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(Page::from_rows(rows, paging.limit, &paging.sort, |r| id_cursor(r.id))))
}

/// Reads a work order with its materials.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/packaging/work-orders/{id}",
    tag = "packaging",
    operation_id = "packaging_order_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Work order")
    ),
    responses((status = 200, description = "The work order", body = WorkOrder,
        example = json!(order_example())))
)]
pub async fn packaging_order_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    ctx.require(VIEW)?;
    let mut tx = ctx.begin(&state.db).await?;
    let order = fetch_order(&mut tx, id, false).await?;
    Ok(concurrency::record_response(StatusCode::OK, order.version, &order))
}

/// Creates a work order with its required materials.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/packaging/work-orders",
    tag = "packaging",
    operation_id = "packaging_order_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewWorkOrder,
    responses((status = 201, description = "The work order", body = WorkOrder,
        example = json!(order_example())))
)]
pub async fn packaging_order_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewWorkOrder>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    let ws = workspace(&ctx)?;
    let code = text("/code", &body.code, 100)?;
    if !(1..=1_000_000).contains(&body.planned_quantity) {
        return Err(issue("/planned_quantity", "out_of_range"));
    }
    if body.materials.len() > crate::config::BULK_MAX_ITEMS {
        return Err(issue("/materials", "too_many_items"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let product = fetch_product(&mut tx, body.finished_product_id)
        .await
        .map_err(|_| issue("/finished_product_id", "not_found"))?;
    if !product.active {
        return Err(conflict("/finished_product_id", "inactive"));
    }
    if let Some(batch) = body.batch_id {
        exists(&mut tx, "batches", batch, "/batch_id").await?;
    }
    if let Some(vessel) = body.source_vessel_id {
        exists(&mut tx, "vessels", vessel, "/source_vessel_id").await?;
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO packaging_work_orders (id, workspace_id, code, batch_id, \
             source_vessel_id, finished_product_id, planned_quantity, planned_volume_l, \
             planned_on, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)",
    )
    .bind(id)
    .bind(ws)
    .bind(&code)
    .bind(body.batch_id)
    .bind(body.source_vessel_id)
    .bind(body.finished_product_id)
    .bind(body.planned_quantity)
    .bind(product.volume_l.map(|v| v * f64::from(body.planned_quantity)))
    .bind(body.planned_on)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    for material in &body.materials {
        if !material.quantity.is_finite() || material.quantity <= 0.0 {
            return Err(issue("/materials", "out_of_range"));
        }
        let unit = text("/materials", &material.unit, 20)?;
        exists(&mut tx, "purchase_items", material.purchase_item_id, "/materials").await?;
        sqlx::query(
            "INSERT INTO packaging_work_order_materials (id, workspace_id, work_order_id, \
                 purchase_item_id, quantity, unit, created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $5::float8::numeric, $6, $7, $7)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(id)
        .bind(material.purchase_item_id)
        .bind(material.quantity)
        .bind(&unit)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    }
    audit(&mut tx, &ctx, ws, "packaging_work_order", id, "create", json!({"code": code})).await?;
    let order = fetch_order(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/packaging/work-orders/{id}"),
        order.version,
        &order,
    ))
}

/// Cancels a work order that has no filled lot.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/packaging/work-orders/{id}/cancel",
    tag = "packaging",
    operation_id = "packaging_order_cancel",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Work order"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    responses((status = 200, description = "The work order", body = WorkOrder,
        example = json!(order_example())))
)]
pub async fn packaging_order_cancel(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<WorkOrder>> {
    ctx.require(MANAGE)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let order = fetch_order(&mut tx, id, true).await?;
    if matches!(order.status.as_str(), "done" | "cancelled") {
        return Err(conflict("/id", "work_order_closed"));
    }
    if filled(&mut tx, id).await?.0 > 0 {
        return Err(conflict("/id", "work_order_has_fills"));
    }
    sqlx::query(
        "UPDATE packaging_work_orders SET status = 'cancelled', updated_by = $2 WHERE id = $1",
    )
    .bind(id)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    audit(&mut tx, &ctx, ws, "packaging_work_order", id, "cancel", json!({})).await?;
    let order = fetch_order(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(Json(order))
}

/// Closes a work order with the actual quantity, volume and loss.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/packaging/work-orders/{id}/complete",
    tag = "packaging",
    operation_id = "packaging_order_complete",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Work order"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = CompleteBody,
    responses((status = 200, description = "The work order", body = WorkOrder,
        example = json!(order_example())))
)]
pub async fn packaging_order_complete(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<CompleteBody>,
) -> ApiResult<Json<WorkOrder>> {
    ctx.require(MANAGE)?;
    let ws = workspace(&ctx)?;
    if body.loss_l.is_some_and(|v| !v.is_finite() || v < 0.0) {
        return Err(issue("/loss_l", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let order = fetch_order(&mut tx, id, true).await?;
    if order.status != "in_progress" {
        return Err(conflict("/id", "work_order_not_in_progress"));
    }
    let (quantity, volume) = filled(&mut tx, id).await?;
    sqlx::query(
        "UPDATE packaging_work_orders SET status = 'done', actual_quantity = $2, \
             actual_volume_l = $3, loss_l = $4, completed_at = now(), updated_by = $5 \
         WHERE id = $1",
    )
    .bind(id)
    .bind(i32::try_from(quantity).unwrap_or(i32::MAX))
    .bind(volume)
    .bind(body.loss_l)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    audit(&mut tx, &ctx, ws, "packaging_work_order", id, "complete",
        json!({"actual_quantity": quantity, "loss_l": body.loss_l})).await?;
    let order = fetch_order(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(Json(order))
}

/// Takes a packaging material from a stock lot.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/packaging/work-orders/{id}/materials/{material_id}/consume",
    tag = "packaging",
    operation_id = "packaging_material_consume",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Work order"),
        ("material_id" = Uuid, Path, description = "Material of the work order"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = ConsumeBody,
    responses((status = 200, description = "The work order", body = WorkOrder,
        example = json!(order_example())))
)]
pub async fn packaging_material_consume(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, material_id)): Path<(Uuid, Uuid, Uuid)>,
    ApiJson(body): ApiJson<ConsumeBody>,
) -> ApiResult<Json<WorkOrder>> {
    ctx.require(MANAGE)?;
    let ws = workspace(&ctx)?;
    if !body.quantity.is_finite() || body.quantity <= 0.0 {
        return Err(issue("/quantity", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let order = fetch_order(&mut tx, id, true).await?;
    if order.status == "cancelled" {
        return Err(conflict("/id", "work_order_closed"));
    }
    if !order.materials.iter().any(|m| m.id == material_id) {
        return Err(not_found());
    }
    let on_hand: f64 = sqlx::query_scalar(
        "SELECT quantity FROM stock_lots WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(body.stock_lot_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| issue("/stock_lot_id", "not_found"))?;
    if on_hand < body.quantity {
        return Err(conflict("/quantity", "insufficient_stock"));
    }
    sqlx::query(
        "INSERT INTO stock_movements (id, workspace_id, lot_id, kind, quantity, batch_id, \
             reason, created_by) VALUES ($1, $2, $3, 'consume', $4, $5, $6, $7)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(body.stock_lot_id)
    .bind(-body.quantity)
    .bind(order.batch_id)
    .bind(format!("packaging work order {}", order.code))
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    sqlx::query(
        "UPDATE packaging_work_order_materials \
         SET consumed_quantity = COALESCE(consumed_quantity, 0) + $2::float8::numeric, \
             updated_by = $3 WHERE id = $1",
    )
    .bind(material_id)
    .bind(body.quantity)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    audit(&mut tx, &ctx, ws, "packaging_work_order", id, "consume",
        json!({"stock_lot_id": body.stock_lot_id, "quantity": body.quantity})).await?;
    let order = fetch_order(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(Json(order))
}

#[derive(FromRow)]
struct FillLine {
    run_id: Uuid,
    batch_id: Uuid,
    package_type_id: Uuid,
    quantity: i32,
    lot_code: String,
    packaged_at: DateTime<Utc>,
}

/// Links kegs to a lot. Each keg must be filled from the run line of the lot.
async fn link_containers(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    lot: Uuid,
    line: Uuid,
    ids: Option<&[Uuid]>,
) -> ApiResult<()> {
    let found: Vec<(Uuid, String, Option<Uuid>)> = sqlx::query_as(
        "SELECT id, serial_number, last_fill_line_id FROM container \
         WHERE deleted_at IS NULL AND CASE WHEN $1::uuid[] IS NULL \
             THEN last_fill_line_id = $2 \
             ELSE id = ANY($1) END ORDER BY id FOR UPDATE",
    )
    .bind(ids)
    .bind(line)
    .fetch_all(&mut *tx)
    .await?;
    if let Some(ids) = ids {
        if ids.iter().any(|id| !found.iter().any(|(c, _, _)| c == id)) {
            return Err(issue("/container_ids", "not_found"));
        }
        if found.iter().any(|(_, _, filled_from)| *filled_from != Some(line)) {
            return Err(conflict("/container_ids", "not_filled_from_this_lot"));
        }
    }
    for (container, serial, _) in found {
        sqlx::query(
            "INSERT INTO container_lot_links (id, workspace_id, finished_goods_lot_id, \
                 container_id, scan_code, created_by) VALUES ($1, $2, $3, $4, $5, $6) \
             ON CONFLICT DO NOTHING",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(lot)
        .bind(container)
        .bind(&serial)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    }
    Ok(())
}

/// Makes one finished lot from a run line of the existing packaging record.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/packaging/work-orders/{id}/fills",
    tag = "packaging",
    operation_id = "packaging_fill",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Work order"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = FillLotBody,
    responses((status = 201, description = "The finished lot", body = PackagedLot,
        example = json!(lot_example())))
)]
pub async fn packaging_fill(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<FillLotBody>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let lot_code = body
        .lot_code
        .as_deref()
        .map(|c| text("/lot_code", c, 100))
        .transpose()?;
    let mut tx = ctx.begin(&state.db).await?;
    let order = fetch_order(&mut tx, id, true).await?;
    if matches!(order.status.as_str(), "done" | "cancelled") {
        return Err(conflict("/id", "work_order_closed"));
    }
    let product = fetch_product(&mut tx, order.finished_product_id).await?;
    let line: FillLine = sqlx::query_as(
        "SELECT l.run_id, l.batch_id, l.package_type_id, l.quantity, l.lot_code, \
             r.packaged_at FROM packaging_run_lines l \
         JOIN packaging_runs r ON r.id = l.run_id \
         WHERE l.id = $1 AND l.deleted_at IS NULL FOR UPDATE OF l",
    )
    .bind(body.packaging_run_line_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| issue("/packaging_run_line_id", "not_found"))?;
    if line.package_type_id != product.package_type_id {
        return Err(issue("/packaging_run_line_id", "package_type_mismatch"));
    }
    if order.batch_id.is_some_and(|b| b != line.batch_id) {
        return Err(issue("/packaging_run_line_id", "batch_mismatch"));
    }
    let used: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM finished_goods_lots WHERE packaging_run_line_id = $1)",
    )
    .bind(body.packaging_run_line_id)
    .fetch_one(&mut *tx)
    .await?;
    if used {
        return Err(conflict("/packaging_run_line_id", "already_has_lot"));
    }
    if let Some(warehouse) = body.warehouse_id {
        exists(&mut tx, "warehouses", warehouse, "/warehouse_id").await?;
    }
    let lot = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO finished_goods_lots (id, workspace_id, packaging_run_line_id, \
             finished_product_id, work_order_id, lot_code, packaged_at, expires_on, \
             warehouse_id, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, \
             ($7 AT TIME ZONE (SELECT time_zone FROM workspaces WHERE id = $2))::date + $8::int, \
             $9, $10, $10)",
    )
    .bind(lot)
    .bind(ws)
    .bind(body.packaging_run_line_id)
    .bind(product.id)
    .bind(id)
    .bind(lot_code.unwrap_or(line.lot_code))
    .bind(line.packaged_at)
    .bind(product.shelf_life_days)
    .bind(body.warehouse_id)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    sqlx::query(
        "INSERT INTO finished_goods_movements (id, workspace_id, lot_id, kind, quantity, \
             created_by) VALUES ($1, $2, $3, 'produce', $4, $5)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(lot)
    .bind(line.quantity)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    sqlx::query(
        "UPDATE packaging_run_lines SET finished_product_id = $2, work_order_id = $3, \
             updated_by = $4 WHERE id = $1",
    )
    .bind(body.packaging_run_line_id)
    .bind(product.id)
    .bind(id)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    sqlx::query("UPDATE packaging_runs SET work_order_id = $2, updated_by = $3 WHERE id = $1")
        .bind(line.run_id)
        .bind(id)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    if order.status == "open" {
        sqlx::query(
            "UPDATE packaging_work_orders SET status = 'in_progress', started_at = now(), \
                 updated_by = $2 WHERE id = $1",
        )
        .bind(id)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    }
    link_containers(&mut tx, ws, user, lot, body.packaging_run_line_id, None).await?;
    audit(&mut tx, &ctx, ws, "finished_goods_lot", lot, "fill",
        json!({"work_order_id": id, "quantity": line.quantity})).await?;
    let row = fetch_lot(&mut tx, lot).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/packaging/lots/{lot}"),
        row.version,
        &row,
    ))
}

/// Compares the filled volume of a work order with the tank.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/packaging/work-orders/{id}/reconciliation",
    tag = "packaging",
    operation_id = "packaging_reconciliation_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Work order")
    ),
    responses((status = 200, description = "The reconciliation", body = Reconciliation,
        example = json!({"work_order_id": "0192f1c07a3b7000800000000000000c",
            "tank_volume_l": 320.0, "filled_volume_l": 300.0, "filled_quantity": 10,
            "loss_l": 15.0, "difference_l": 5.0})))
)]
pub async fn packaging_reconciliation_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Reconciliation>> {
    ctx.require(VIEW)?;
    let mut tx = ctx.begin(&state.db).await?;
    let order = fetch_order(&mut tx, id, false).await?;
    let tank_volume_l: Option<f64> = sqlx::query_scalar(
        "SELECT COALESCE( \
             (SELECT volume_l FROM vessel_occupancies WHERE vessel_id = $1 AND batch_id = $2 \
                AND status = 'actual' AND deleted_at IS NULL ORDER BY lower(period) DESC LIMIT 1), \
             (SELECT actual_volume_l FROM batches WHERE id = $2 AND deleted_at IS NULL))",
    )
    .bind(order.source_vessel_id)
    .bind(order.batch_id)
    .fetch_one(&mut *tx)
    .await?;
    let (filled_quantity, filled_volume_l) = filled(&mut tx, id).await?;
    Ok(Json(Reconciliation {
        work_order_id: id,
        tank_volume_l,
        filled_volume_l,
        filled_quantity,
        loss_l: order.loss_l,
        difference_l: tank_volume_l.map(|t| t - filled_volume_l - order.loss_l.unwrap_or(0.0)),
    }))
}

// --- finished lots -------------------------------------------------------------------------

/// Lists the finished lots.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/packaging/lots",
    tag = "packaging",
    operation_id = "packaging_lot_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("product_id" = Option<Uuid>, Query, description = "Product"),
        ("work_order_id" = Option<Uuid>, Query, description = "Work order"),
        ("q" = Option<String>, Query, description = "Text in the lot code"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")
    ),
    responses((status = 200, description = "A page of lots", body = Page<PackagedLot>,
        example = json!({"items": [lot_example()], "next_cursor": null})))
)]
pub async fn packaging_lot_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<LotFilter>,
) -> ApiResult<Json<Page<PackagedLot>>> {
    ctx.require(VIEW)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<PackagedLot> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{LOT_SQL} AND ($1::uuid IS NULL OR g.finished_product_id = $1) \
           AND ($2::uuid IS NULL OR g.work_order_id = $2) \
           AND ($3::text IS NULL OR strpos(lower(g.lot_code), lower($3)) > 0) \
           AND ($4::uuid IS NULL OR g.id {cmp} $4) ORDER BY g.id {dir} LIMIT $5"
    )))
    .bind(filter.product_id)
    .bind(filter.work_order_id)
    .bind(&filter.q)
    .bind(paging.id)
    .bind(i64::from(paging.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(Page::from_rows(rows, paging.limit, &paging.sort, |r| id_cursor(r.id))))
}

/// Reads a finished lot with its kegs.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/packaging/lots/{id}",
    tag = "packaging",
    operation_id = "packaging_lot_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Lot")
    ),
    responses((status = 200, description = "The lot", body = PackagedLot,
        example = json!(lot_example())))
)]
pub async fn packaging_lot_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<PackagedLot>> {
    ctx.require(VIEW)?;
    let mut tx = ctx.begin(&state.db).await?;
    Ok(Json(fetch_lot(&mut tx, id).await?))
}

/// Links scanned kegs to a lot.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/packaging/lots/{id}/containers",
    tag = "packaging",
    operation_id = "packaging_lot_link",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Lot"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = LinkContainers,
    responses((status = 200, description = "The lot", body = PackagedLot,
        example = json!(lot_example())))
)]
pub async fn packaging_lot_link(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<LinkContainers>,
) -> ApiResult<Json<PackagedLot>> {
    ctx.require(MANAGE)?;
    let ws = workspace(&ctx)?;
    crate::ensure_bulk_len("/container_ids", body.container_ids.len())?;
    let mut tx = ctx.begin(&state.db).await?;
    let lot = fetch_lot(&mut tx, id).await?;
    if lot.reversed {
        return Err(conflict("/id", "lot_reversed"));
    }
    link_containers(
        &mut tx,
        ws,
        ctx.identity.user_id,
        id,
        lot.packaging_run_line_id,
        Some(&body.container_ids),
    )
    .await?;
    audit(&mut tx, &ctx, ws, "finished_goods_lot", id, "link_containers",
        json!({"container_ids": body.container_ids})).await?;
    let lot = fetch_lot(&mut tx, id).await?;
    tx.commit().await?;
    Ok(Json(lot))
}

/// Reverses a wrong fill. The lot and its history stay; the stock goes back to zero.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/packaging/lots/{id}/reverse",
    tag = "packaging",
    operation_id = "packaging_lot_reverse",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Lot"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = ReverseBody,
    responses((status = 200, description = "The lot", body = PackagedLot,
        example = json!(lot_example())))
)]
pub async fn packaging_lot_reverse(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<ReverseBody>,
) -> ApiResult<Json<PackagedLot>> {
    ctx.require(MANAGE)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let reason = text("/reason", &body.reason, 500)?;
    let mut tx = ctx.begin(&state.db).await?;
    // The lock serializes this with a reservation of the same lot.
    sqlx::query("SELECT 1 FROM finished_goods_lots WHERE id = $1 FOR UPDATE")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    let lot = fetch_lot(&mut tx, id).await?;
    if lot.reversed {
        return Err(conflict("/id", "lot_reversed"));
    }
    let in_use: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM finished_goods_movements \
             WHERE lot_id = $1 AND kind <> 'produce') \
         OR EXISTS (SELECT 1 FROM sales_order_reservations \
             WHERE finished_goods_lot_id = $1 AND status = 'active' AND deleted_at IS NULL)",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    if in_use || lot.quantity == 0 {
        return Err(conflict("/id", "lot_in_use"));
    }
    sqlx::query(
        "INSERT INTO finished_goods_movements (id, workspace_id, lot_id, kind, quantity, \
             reason, reference_kind, reference_id, created_by) \
         VALUES ($1, $2, $3, 'adjust', $4, $5, 'packaging_reversal', $3, $6)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(id)
    .bind(-lot.quantity)
    .bind(&reason)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    sqlx::query(
        "UPDATE finished_goods_lots SET status = 'blocked', notes = $2, updated_by = $3 \
         WHERE id = $1",
    )
    .bind(id)
    .bind(format!("reversed: {reason}"))
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    for link in &lot.containers {
        sqlx::query(
            "INSERT INTO container_lot_links (id, workspace_id, finished_goods_lot_id, \
                 container_id, scan_code, kind, reverses_id, notes, created_by) \
             VALUES ($1, $2, $3, $4, $5, 'reverse', $6, $7, $8)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(id)
        .bind(link.container_id)
        .bind(&link.scan_code)
        .bind(link.id)
        .bind(&reason)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    }
    // A closed order keeps its status; its actual figures follow the reverse entry.
    if let Some(order) = lot.work_order_id {
        let (quantity, volume) = filled(&mut tx, order).await?;
        sqlx::query(
            "UPDATE packaging_work_orders SET actual_quantity = $2, actual_volume_l = $3, \
                 updated_by = $4 WHERE id = $1 AND status = 'done'",
        )
        .bind(order)
        .bind(i32::try_from(quantity).unwrap_or(i32::MAX))
        .bind(volume)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    }
    audit(&mut tx, &ctx, ws, "finished_goods_lot", id, "reverse",
        json!({"reason": reason, "quantity": lot.quantity})).await?;
    let lot = fetch_lot(&mut tx, id).await?;
    tx.commit().await?;
    Ok(Json(lot))
}

// --- registry entry ------------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const BASE: &str = "/v1/workspaces/{workspace_id}/packaging";
    let path = |tail: &str| format!("{BASE}{tail}");
    let plain = Router::new()
        .route(&path("/products"), get(packaging_product_list))
        .route(&path("/products/{id}"), patch(packaging_product_update))
        .route(&path("/work-orders"), get(packaging_order_list))
        .route(&path("/work-orders/{id}"), get(packaging_order_get))
        .route(
            &path("/work-orders/{id}/reconciliation"),
            get(packaging_reconciliation_get),
        )
        .route(&path("/lots"), get(packaging_lot_list))
        .route(&path("/lots/{id}"), get(packaging_lot_get));
    let creates = idempotent(
        state,
        Router::new()
            .route(&path("/products"), post(packaging_product_create))
            .route(&path("/work-orders"), post(packaging_order_create))
            .route(&path("/work-orders/{id}/cancel"), post(packaging_order_cancel))
            .route(&path("/work-orders/{id}/complete"), post(packaging_order_complete))
            .route(&path("/work-orders/{id}/fills"), post(packaging_fill))
            .route(
                &path("/work-orders/{id}/materials/{material_id}/consume"),
                post(packaging_material_consume),
            )
            .route(&path("/lots/{id}/containers"), post(packaging_lot_link))
            .route(&path("/lots/{id}/reverse"), post(packaging_lot_reverse)),
    );
    authenticated(state, plain.merge(creates))
}

/// Error sets of the trade modules.
pub(crate) mod errors {
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch, Internal,
        MalformedRequest, NotFound, PayloadTooLarge, PreconditionRequired, RateLimited,
        Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
        VersionMismatch,
    };

    pub(crate) const READ: &[ErrorCode] = &[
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
    pub(crate) const UPDATE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        VersionMismatch,
        PreconditionRequired,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    pub(crate) const CREATE: &[ErrorCode] = &[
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
}

mod spec {
    use super::errors::{CREATE, READ, UPDATE};
    use crate::concurrency::Concurrency::{Append, Optimistic};
    use crate::openapi::{OperationSpec, file_op};

    const VIEW: Option<&str> = Some(super::VIEW);
    const MANAGE: Option<&str> = Some(super::MANAGE);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("packaging_product_list", VIEW, None, READ),
        file_op("packaging_product_create", MANAGE, Some(Append), CREATE),
        file_op("packaging_product_update", MANAGE, Some(Optimistic), UPDATE),
        file_op("packaging_order_list", VIEW, None, READ),
        file_op("packaging_order_get", VIEW, None, READ),
        file_op("packaging_order_create", MANAGE, Some(Append), CREATE),
        file_op("packaging_order_cancel", MANAGE, Some(Append), CREATE),
        file_op("packaging_order_complete", MANAGE, Some(Append), CREATE),
        file_op("packaging_material_consume", MANAGE, Some(Append), CREATE),
        file_op("packaging_fill", MANAGE, Some(Append), CREATE),
        file_op("packaging_reconciliation_get", VIEW, None, READ),
        file_op("packaging_lot_list", VIEW, None, READ),
        file_op("packaging_lot_get", VIEW, None, READ),
        file_op("packaging_lot_link", MANAGE, Some(Append), CREATE),
        file_op("packaging_lot_reverse", MANAGE, Some(Append), CREATE),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        packaging_product_list,
        packaging_product_create,
        packaging_product_update,
        packaging_order_list,
        packaging_order_get,
        packaging_order_create,
        packaging_order_cancel,
        packaging_order_complete,
        packaging_material_consume,
        packaging_fill,
        packaging_reconciliation_get,
        packaging_lot_list,
        packaging_lot_get,
        packaging_lot_link,
        packaging_lot_reverse
    ),
    tags((name = "packaging", description = "Packaging work orders and finished lots"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "packaging",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
