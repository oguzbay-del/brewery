//! Purchase requests (PS4, #2265, screen E74): request, approval, the conversion into one draft
//! order for each supplier, and the reorder suggestions (migrations 0297 and 0317). A request
//! carries no prices. The prices appear in the orders, which follow their own approval.

use std::collections::BTreeMap;

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
};
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    error::{ApiJson, ApiQuery, ApiResult, FieldIssue, MergePatch},
    library::{created_response, id_cursor, issue, not_found, paging, workspace},
    pagination::{ListParams, Page},
    purchase_orders::{
        NewOrderLine, NewPurchaseOrder, OrderDecision, PurchaseOrder, check_supplier, create_draft,
        known_unit, next_number, order_example, other_approver, reason_of, settings,
    },
    recipe_org::conflict,
    trade_master::{amount, audit, constraint_error, done, optional, patched, require_any, text},
};

const REQUEST_PERMISSION: &str = "purchasing.request";
const READ_PERMISSION: &str = "purchasing.view";
const MANAGE_PERMISSION: &str = "purchasing.manage";
const APPROVE_PERMISSION: &str = "purchasing.approve";
const COST_PERMISSION: &str = "cost.view";
/// These see the requests of everybody; `purchasing.request` alone shows the own requests.
const SEE_ALL: &[&str] = &[READ_PERMISSION, MANAGE_PERMISSION, APPROVE_PERMISSION];
const MAX_LINES: usize = 200;
/// Attachment record kind of the photos of a request.
pub(crate) const FILES: &str = "purchase_request";

/// A line of a purchase request.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct RequestLine {
    /// Identifier.
    pub id: Uuid,
    /// Position, from 1.
    pub line_no: i32,
    /// Purchase item; `null` for a free text line.
    pub item_id: Option<Uuid>,
    /// Name of the item.
    pub item_name: Option<String>,
    /// Text of the line.
    pub description: String,
    /// Wanted quantity in `unit`.
    pub quantity: f64,
    /// Base unit of the item or one of its conversion units.
    pub unit: String,
}

/// A line in the body of a request.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewRequestLine {
    /// Purchase item.
    pub item_id: Option<Uuid>,
    /// Required without `item_id`; up to 500 characters.
    #[serde(default)]
    pub description: String,
    /// More than zero.
    pub quantity: f64,
    /// Unit of the quantity.
    pub unit: String,
}

/// An order that a request became.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct RequestOrder {
    /// Identifier of the order.
    pub id: Uuid,
    /// Number of the order.
    pub order_number: String,
    /// Status of the order.
    pub status: String,
}

/// A purchase request.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct PurchaseRequest {
    /// Identifier.
    pub id: Uuid,
    /// `ST-YYYY-NNNNN`.
    pub request_number: String,
    /// Title.
    pub title: String,
    /// Wanted supplier, when the requester knows one.
    pub supplier_id: Option<Uuid>,
    /// Name of the supplier.
    pub supplier_name: Option<String>,
    /// Receiving warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Day on which the goods are needed.
    pub needed_by: Option<NaiveDate>,
    /// `draft`, `submitted`, `approved`, `rejected`, `converted` or `cancelled`.
    pub status: String,
    /// Who made the request.
    pub requested_by: Option<Uuid>,
    /// When it was sent for approval.
    pub submitted_at: Option<DateTime<Utc>>,
    /// Who approved.
    pub approved_by: Option<Uuid>,
    /// When.
    pub approved_at: Option<DateTime<Utc>>,
    /// Why the request was rejected.
    pub rejection_reason: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// Version (`ETag`).
    pub version: i64,
    /// Lines.
    #[sqlx(skip)]
    pub lines: Vec<RequestLine>,
    /// Orders made from the request.
    #[sqlx(skip)]
    pub orders: Vec<RequestOrder>,
}

/// Body of a new purchase request.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewPurchaseRequest {
    /// 1 to 200 characters.
    pub title: String,
    /// Wanted supplier.
    pub supplier_id: Option<Uuid>,
    /// Receiving warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Day on which the goods are needed.
    pub needed_by: Option<NaiveDate>,
    /// Up to 2000 characters.
    pub notes: Option<String>,
    /// 1 to 200 lines.
    pub lines: Vec<NewRequestLine>,
}

/// A step of the request that the requester or the buyer takes.
#[derive(Debug, Deserialize, ToSchema)]
pub struct RequestStatusAction {
    /// `submit` or `cancel`.
    pub action: String,
}

/// The supplier and the price of one line of the new orders.
#[derive(Debug, Deserialize, ToSchema)]
pub struct LineSourcing {
    /// Line of the request.
    pub line_id: Uuid,
    /// Default: the supplier of the request, then the usual supplier of the item.
    pub supplier_id: Option<Uuid>,
    /// Price of one unit of the line in the currency of the supplier. Default: the valid list
    /// price of the supplier. Required when there is none.
    pub unit_price: Option<f64>,
}

/// Body of a conversion into orders.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct ConvertRequest {
    /// Only the lines that differ from the defaults.
    #[serde(default)]
    pub lines: Vec<LineSourcing>,
    /// One unit of each foreign currency in the base currency of the approval settings.
    #[serde(default)]
    pub exchange_rates: BTreeMap<String, f64>,
}

/// The converted request and its draft orders.
#[derive(Debug, Serialize, ToSchema)]
pub struct ConvertedRequest {
    /// The request.
    pub request: PurchaseRequest,
    /// One draft order for each supplier and currency.
    pub orders: Vec<PurchaseOrder>,
}

/// An item that the workspace has to buy. Every quantity is in the base unit of the item.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ReorderSuggestion {
    /// Purchase item.
    pub item_id: Uuid,
    /// Code of the item.
    pub item_code: String,
    /// Name of the item.
    pub item_name: String,
    /// Base unit of the item.
    pub unit: String,
    /// Need of the planned batches.
    pub batch_need: f64,
    /// Need of the open shopping list. The recipes of planned batches do not count twice.
    pub shopping_need: f64,
    /// Minimum level.
    pub min_stock: f64,
    /// Stock on hand.
    pub on_hand: f64,
    /// Still to come from orders that wait for approval, are approved or are sent.
    pub on_order: f64,
    /// In draft orders and in open requests. Not subtracted.
    pub in_preparation: f64,
    /// Need plus minimum level minus stock on hand minus open orders.
    pub suggested_quantity: f64,
    /// Whether a need or a stock lot has a unit that the item cannot convert. It is not counted.
    pub unit_mismatch: bool,
    /// The usual supplier: a valid price and the latest order.
    pub supplier_id: Option<Uuid>,
    /// Name of the supplier.
    pub supplier_name: Option<String>,
}

/// Filter of the request list.
#[derive(Debug, Default, Deserialize)]
pub struct RequestFilter {
    /// Only this status.
    pub status: Option<String>,
    /// Only the own requests.
    pub mine: Option<bool>,
}

const REQUEST_SELECT: &str = "SELECT r.id, r.request_number, r.title, r.supplier_id, \
     s.legal_name AS supplier_name, r.warehouse_id, r.needed_by, r.status, r.requested_by, \
     r.submitted_at, r.approved_by, r.approved_at, r.rejection_reason, r.notes, r.version \
     FROM purchase_requests r LEFT JOIN suppliers s ON s.id = r.supplier_id \
     WHERE r.deleted_at IS NULL";

/// The usual supplier of the item `i.id`: not blocked, with a price that is valid today; the one
/// with the latest order first, then the newest price.
const USUAL_SUPPLIER: &str = "SELECT s.id, s.legal_name FROM supplier_item_prices p \
     JOIN suppliers s ON s.id = p.supplier_id \
     WHERE p.item_id = i.id AND p.deleted_at IS NULL AND s.deleted_at IS NULL \
       AND s.status NOT IN ('suspended', 'passive') AND p.valid_from <= CURRENT_DATE \
       AND (p.valid_to IS NULL OR p.valid_to >= CURRENT_DATE) \
     ORDER BY (SELECT max(o.order_date) FROM purchase_order_lines l \
                   JOIN purchase_orders o ON o.id = l.order_id \
                   WHERE l.item_id = i.id AND l.deleted_at IS NULL AND o.supplier_id = s.id \
                     AND o.deleted_at IS NULL AND o.status NOT IN ('rejected', 'cancelled')) \
              DESC NULLS LAST, p.valid_from DESC, p.id DESC LIMIT 1";

/// Who may see which requests: `None` for all of them, the caller for the own ones.
fn visible_to(ctx: &RequestContext) -> ApiResult<Option<Uuid>> {
    if SEE_ALL.iter().any(|p| ctx.has_permission(p)) {
        return Ok(None);
    }
    ctx.require(REQUEST_PERMISSION)?;
    Ok(Some(ctx.identity.user_id))
}

/// Which files of requests the caller reads: those of all requests, those of the own requests.
pub(crate) fn file_access(ctx: &RequestContext) -> (bool, bool) {
    visible_to(ctx).map_or((false, false), |only| (only.is_none(), true))
}

/// Requires that the caller sees the request of a file.
pub(crate) async fn check_file_read(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
) -> ApiResult<()> {
    request(tx, ctx, id, false).await.map(|_| ())
}

/// Requires that the caller may edit the request of a file.
pub(crate) async fn check_file_change(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
) -> ApiResult<()> {
    let row = request(tx, ctx, id, true).await?;
    check_editable(ctx, &row)
}

/// The requester changes the own request, the buyer changes every request.
fn check_writer(ctx: &RequestContext, row: &PurchaseRequest) -> ApiResult<()> {
    if row.requested_by == Some(ctx.identity.user_id) {
        require_any(ctx, &[REQUEST_PERMISSION, MANAGE_PERMISSION])
    } else {
        ctx.require(MANAGE_PERMISSION)
    }
}

fn check_editable(ctx: &RequestContext, row: &PurchaseRequest) -> ApiResult<()> {
    check_writer(ctx, row)?;
    if matches!(row.status.as_str(), "draft" | "rejected") {
        Ok(())
    } else {
        Err(conflict("/status", "not_editable"))
    }
}

async fn details_of(tx: &mut PgConnection, requests: &mut [PurchaseRequest]) -> ApiResult<()> {
    #[derive(FromRow)]
    struct Line {
        request_id: Uuid,
        #[sqlx(flatten)]
        line: RequestLine,
    }
    #[derive(FromRow)]
    struct Order {
        request_id: Uuid,
        #[sqlx(flatten)]
        order: RequestOrder,
    }
    let ids: Vec<Uuid> = requests.iter().map(|r| r.id).collect();
    let lines: Vec<Line> = sqlx::query_as(
        "SELECT l.request_id, l.id, l.line_no, l.item_id, i.name AS item_name, l.description, \
             l.quantity::float8 AS quantity, l.unit \
         FROM purchase_request_lines l LEFT JOIN purchase_items i ON i.id = l.item_id \
         WHERE l.request_id = ANY($1) AND l.deleted_at IS NULL ORDER BY l.line_no",
    )
    .bind(&ids)
    .fetch_all(&mut *tx)
    .await?;
    let orders: Vec<Order> = sqlx::query_as(
        "SELECT request_id, id, order_number, status FROM purchase_orders \
         WHERE request_id = ANY($1) AND deleted_at IS NULL ORDER BY id",
    )
    .bind(&ids)
    .fetch_all(tx)
    .await?;
    for row in lines {
        if let Some(r) = requests.iter_mut().find(|r| r.id == row.request_id) {
            r.lines.push(row.line);
        }
    }
    for row in orders {
        if let Some(r) = requests.iter_mut().find(|r| r.id == row.request_id) {
            r.orders.push(row.order);
        }
    }
    Ok(())
}

/// Reads a request that the caller may see.
async fn request(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
    lock: bool,
) -> ApiResult<PurchaseRequest> {
    let only = visible_to(ctx)?;
    let sql = sqlx::AssertSqlSafe(format!(
        "{REQUEST_SELECT} AND r.id = $1 AND ($2::uuid IS NULL OR r.requested_by = $2){}",
        if lock { " FOR UPDATE OF r" } else { "" }
    ));
    let mut row: PurchaseRequest = sqlx::query_as(sql)
        .bind(id)
        .bind(only)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    details_of(tx, std::slice::from_mut(&mut row)).await?;
    Ok(row)
}

fn check_request(body: &NewPurchaseRequest) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/title", &body.title, 200);
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    if body.lines.is_empty() || body.lines.len() > MAX_LINES {
        issues.push(FieldIssue::new("/lines", "out_of_range"));
    }
    for (i, l) in body.lines.iter().take(MAX_LINES).enumerate() {
        let at = |field: &str| format!("/lines/{i}/{field}");
        text(&mut issues, &at("unit"), &l.unit, 20);
        optional(&mut issues, &at("description"), Some(&l.description), 500);
        if l.item_id.is_none() && l.description.trim().is_empty() {
            issues.push(FieldIssue::new(at("description"), "required"));
        }
        // The column keeps four decimals.
        if !(l.quantity >= 0.0001 && l.quantity <= 1e9) {
            issues.push(FieldIssue::new(at("quantity"), "out_of_range"));
        }
    }
    done(issues)
}

/// Replaces the lines of a request.
async fn set_lines(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    request_id: Uuid,
    lines: &[NewRequestLine],
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE purchase_request_lines SET deleted_at = now(), updated_by = $2 \
         WHERE request_id = $1 AND deleted_at IS NULL",
    )
    .bind(request_id)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    for (i, l) in lines.iter().enumerate() {
        if let Some(item) = l.item_id
            && !known_unit(tx, item, &l.unit).await?
        {
            return Err(issue(&format!("/lines/{i}/unit"), "unknown_item_or_unit"));
        }
        sqlx::query(
            "INSERT INTO purchase_request_lines (id, workspace_id, request_id, line_no, item_id, \
                 description, quantity, unit, created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $5, $6, $7::float8, $8, $9, $9)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(request_id)
        .bind(i32::try_from(i + 1).unwrap_or(i32::MAX))
        .bind(l.item_id)
        .bind(l.description.trim())
        .bind(l.quantity)
        .bind(l.unit.trim())
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    Ok(())
}

pub(crate) fn request_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000a", "request_number": "ST-2027-00001",
        "title": "Malt for January", "supplier_id": null, "supplier_name": null,
        "warehouse_id": null, "needed_by": "2027-01-20", "status": "draft",
        "requested_by": "0192f1c07a3b7000800000000000000c", "submitted_at": null,
        "approved_by": null, "approved_at": null, "rejection_reason": null, "notes": null,
        "version": 1,
        "lines": [{"id": "0192f1c07a3b7000800000000000000d", "line_no": 1,
            "item_id": "0192f1c07a3b7000800000000000000e", "item_name": "Pale malt",
            "description": "", "quantity": 10.0, "unit": "bag"}],
        "orders": []
    })
}

fn converted_example() -> Value {
    json!({"request": request_example(), "orders": [order_example()]})
}

fn suggestion_example() -> Value {
    json!([{"item_id": "0192f1c07a3b7000800000000000000e", "item_code": "MALT-1",
        "item_name": "Pale malt", "unit": "kg", "batch_need": 200.0, "shopping_need": 0.0,
        "min_stock": 100.0, "on_hand": 120.0, "on_order": 50.0, "in_preparation": 0.0,
        "suggested_quantity": 130.0, "unit_mismatch": false,
        "supplier_id": "0192f1c07a3b7000800000000000000b", "supplier_name": "Example Malt Ltd"}])
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-requests",
    tag = "trade",
    operation_id = "purchaserequest_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "Only this status"),
        ("mine" = Option<bool>, Query, description = "Only the own requests"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200,
        description = "A page of requests. With `purchasing.request` alone: the own requests",
        body = Page<PurchaseRequest>,
        example = json!({"items": [request_example()], "next_cursor": null})))
)]
pub async fn purchaserequest_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<RequestFilter>,
) -> ApiResult<Json<Page<PurchaseRequest>>> {
    let only =
        visible_to(&ctx)?.or_else(|| filter.mine.unwrap_or(false).then_some(ctx.identity.user_id));
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{REQUEST_SELECT} AND ($1::text IS NULL OR r.status = $1) \
           AND ($2::uuid IS NULL OR r.requested_by = $2) \
           AND ($3::uuid IS NULL OR r.id {cmp} $3) ORDER BY r.id {dir} LIMIT $4"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<PurchaseRequest> = sqlx::query_as(sql)
        .bind(filter.status.as_deref())
        .bind(only)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    details_of(&mut tx, &mut rows).await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-requests",
    tag = "trade",
    operation_id = "purchaserequest_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewPurchaseRequest,
    responses((status = 201, description = "The draft request", body = PurchaseRequest,
        example = json!(request_example())))
)]
pub async fn purchaserequest_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewPurchaseRequest>,
) -> ApiResult<Response> {
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = insert_request(&mut tx, &ctx, &body).await?;
    crate::oauth::verify::audit_write(&mut tx, &ctx.identity, ws, "purchase_request", row.id)
        .await?;
    tx.commit().await?;
    Ok(request_created(ws, &row))
}

pub(crate) fn request_created(ws: Uuid, row: &PurchaseRequest) -> Response {
    created_response(
        &format!("/v1/workspaces/{ws}/trade/purchase-requests/{}", row.id),
        row.version,
        row,
    )
}

/// Saves a draft request of the caller.
async fn insert_request(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    body: &NewPurchaseRequest,
) -> ApiResult<PurchaseRequest> {
    ctx.require(REQUEST_PERMISSION)?;
    let ws = workspace(ctx)?;
    check_request(body)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    if let Some(supplier) = body.supplier_id {
        check_supplier(&mut *tx, supplier).await?;
    }
    let today = Utc::now().date_naive();
    let number = next_number(&mut *tx, ws, ("purchase_request", "ST"), today).await?;
    sqlx::query(
        "INSERT INTO purchase_requests (id, workspace_id, request_number, title, supplier_id, \
             warehouse_id, needed_by, notes, requested_by, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(&number)
    .bind(body.title.trim())
    .bind(body.supplier_id)
    .bind(body.warehouse_id)
    .bind(body.needed_by)
    .bind(&body.notes)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    set_lines(&mut *tx, ws, user, id, &body.lines).await?;
    let row = request(&mut *tx, ctx, id, false).await?;
    audit(&mut *tx, ctx, ws, "purchase_request", id, None, &row).await?;
    Ok(row)
}

/// The draft request for what the planned batches need and nobody buys yet. The caller holds the
/// planning lock, so two calls do not ask for the same goods.
pub(crate) async fn request_for_batches(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    title: String,
    needed_by: Option<NaiveDate>,
) -> ApiResult<PurchaseRequest> {
    let rows: Vec<ReorderSuggestion> = sqlx::query_as(sqlx::AssertSqlSafe(suggestion_sql()))
        .fetch_all(&mut *tx)
        .await?;
    let lines: Vec<NewRequestLine> = rows
        .into_iter()
        .filter(|r| r.batch_need > 0.0)
        .filter_map(|r| {
            let quantity = r.suggested_quantity - r.in_preparation;
            (quantity >= 0.0001).then_some(NewRequestLine {
                item_id: Some(r.item_id),
                description: String::new(),
                quantity,
                unit: r.unit,
            })
        })
        .take(MAX_LINES)
        .collect();
    if lines.is_empty() {
        return Err(conflict("/lines", "nothing_missing"));
    }
    let body = NewPurchaseRequest {
        title,
        supplier_id: None,
        warehouse_id: None,
        needed_by,
        notes: None,
        lines,
    };
    insert_request(tx, ctx, &body).await
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-requests/{id}",
    tag = "trade",
    operation_id = "purchaserequest_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase request")
    ),
    responses((status = 200, description = "The request", body = PurchaseRequest,
        example = json!(request_example())))
)]
pub async fn purchaserequest_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    let mut tx = ctx.begin(&state.db).await?;
    let row = request(&mut tx, &ctx, id, false).await?;
    // No `If-None-Match`: the status of the orders changes without a new version of the request.
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-requests/{id}",
    tag = "trade",
    operation_id = "purchaserequest_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase request")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The changed request", body = PurchaseRequest,
        example = json!(request_example())))
)]
pub async fn purchaserequest_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = request(&mut tx, &ctx, id, true).await?;
    check_editable(&ctx, &before)?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let body: NewPurchaseRequest = patched(
        &before,
        &[
            "title",
            "supplier_id",
            "warehouse_id",
            "needed_by",
            "notes",
            "lines",
        ],
        &patch,
    )?;
    check_request(&body)?;
    if let Some(supplier) = body.supplier_id {
        check_supplier(&mut tx, supplier).await?;
    }
    sqlx::query(
        "UPDATE purchase_requests SET title = $2, supplier_id = $3, warehouse_id = $4, \
             needed_by = $5, notes = $6, updated_by = $7 WHERE id = $1",
    )
    .bind(id)
    .bind(body.title.trim())
    .bind(body.supplier_id)
    .bind(body.warehouse_id)
    .bind(body.needed_by)
    .bind(&body.notes)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    if patch.get("lines").is_some() {
        set_lines(&mut tx, ws, user, id, &body.lines).await?;
    }
    finish(tx, &ctx, ws, &before).await
}

/// Writes the audit entry of a change, commits and answers with the request.
async fn finish(
    mut tx: sqlx::Transaction<'static, sqlx::Postgres>,
    ctx: &RequestContext,
    ws: Uuid,
    before: &PurchaseRequest,
) -> ApiResult<Response> {
    let row = request(&mut tx, ctx, before.id, false).await?;
    audit(
        &mut tx,
        ctx,
        ws,
        "purchase_request",
        row.id,
        Some(before),
        &row,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-requests/{id}/status",
    tag = "trade",
    operation_id = "purchaserequest_status",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase request")
    ),
    request_body = RequestStatusAction,
    responses((status = 200, description = "The request after the step", body = PurchaseRequest,
        example = json!(request_example())))
)]
pub async fn purchaserequest_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<RequestStatusAction>,
) -> ApiResult<Response> {
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = request(&mut tx, &ctx, id, true).await?;
    check_writer(&ctx, &before)?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    let from = before.status.as_str();
    let (allowed, sql) = match body.action.as_str() {
        "submit" => (
            matches!(from, "draft" | "rejected"),
            "UPDATE purchase_requests SET status = 'submitted', submitted_at = now(), \
                 rejected_by = NULL, rejected_at = NULL, rejection_reason = NULL, \
                 updated_by = $2 WHERE id = $1",
        ),
        "cancel" => (
            matches!(from, "draft" | "submitted" | "approved" | "rejected"),
            "UPDATE purchase_requests SET status = 'cancelled', updated_by = $2 WHERE id = $1",
        ),
        _ => return Err(issue("/action", "invalid_value")),
    };
    if !allowed {
        return Err(conflict("/action", "not_allowed_in_status"));
    }
    sqlx::query(sql)
        .bind(id)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    finish(tx, &ctx, ws, &before).await
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-requests/{id}/decision",
    tag = "trade",
    operation_id = "purchaserequest_decide",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase request")
    ),
    request_body = OrderDecision,
    responses((status = 200, description = "The approved or rejected request",
        body = PurchaseRequest, example = json!(request_example())))
)]
pub async fn purchaserequest_decide(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<OrderDecision>,
) -> ApiResult<Response> {
    ctx.require(APPROVE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let approve = match body.decision.as_str() {
        "approve" => true,
        "reject" => false,
        _ => return Err(issue("/decision", "invalid_value")),
    };
    let mut tx = ctx.begin(&state.db).await?;
    let before = request(&mut tx, &ctx, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if before.status != "submitted" {
        return Err(conflict("/decision", "not_allowed_in_status"));
    }
    let own = before.requested_by == Some(user);
    let update = if approve {
        // Whoever wrote the current lines approves an own request too.
        let wrote_lines: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM purchase_request_lines \
             WHERE request_id = $1 AND deleted_at IS NULL AND created_by = $2)",
        )
        .bind(id)
        .bind(user)
        .fetch_one(&mut *tx)
        .await?;
        let self_reason = if own || wrote_lines {
            if other_approver(&mut tx, user).await? {
                return Err(conflict("/decision", "own_request"));
            }
            Some(reason_of(body.reason.as_ref())?.to_owned())
        } else {
            None
        };
        sqlx::query(
            "UPDATE purchase_requests SET status = 'approved', approved_by = $2, \
                 approved_at = now(), self_approval_reason = $3, updated_by = $2 WHERE id = $1",
        )
        .bind(id)
        .bind(user)
        .bind(self_reason)
    } else {
        if own {
            return Err(conflict("/decision", "own_request"));
        }
        let reason = reason_of(body.reason.as_ref())?;
        sqlx::query(
            "UPDATE purchase_requests SET status = 'rejected', rejected_by = $2, \
                 rejected_at = now(), rejection_reason = $3, updated_by = $2 WHERE id = $1",
        )
        .bind(id)
        .bind(user)
        .bind(reason)
    };
    update.execute(&mut *tx).await.map_err(constraint_error)?;
    finish(tx, &ctx, ws, &before).await
}

/// The supplier, currency and price of a line of a new order.
struct Sourced {
    supplier: Uuid,
    currency: String,
    price: f64,
}

/// Finds the supplier and the price of a request line.
async fn source_line(
    tx: &mut PgConnection,
    wanted: Option<Uuid>,
    line: &RequestLine,
    chosen: Option<&LineSourcing>,
) -> ApiResult<Sourced> {
    let at = |field: &str| format!("/lines/{}/{field}", line.line_no - 1);
    let supplier = if let Some(id) = chosen.and_then(|c| c.supplier_id).or(wanted) {
        id
    } else {
        sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "SELECT u.id FROM purchase_items i CROSS JOIN LATERAL ({USUAL_SUPPLIER}) u \
             WHERE i.id = $1"
        )))
        .bind(line.item_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| issue(&at("supplier_id"), "required"))?
    };
    check_supplier(tx, supplier).await?;
    if let Some(price) = chosen.and_then(|c| c.unit_price) {
        let currency: String =
            sqlx::query_scalar("SELECT currency::text FROM suppliers WHERE id = $1")
                .bind(supplier)
                .fetch_one(tx)
                .await?;
        return Ok(Sourced {
            supplier,
            currency,
            price,
        });
    }
    // The list price is for one base unit of the item.
    let listed: Option<(String, Option<f64>)> = sqlx::query_as(
        "SELECT p.currency::text, round(p.price * \
             CASE WHEN lower(i.base_unit) = lower($3) THEN 1 ELSE \
                 (SELECT u.factor FROM purchase_item_units u WHERE u.item_id = i.id \
                      AND u.deleted_at IS NULL AND lower(u.unit) = lower($3)) END, 4)::float8 \
         FROM supplier_item_prices p JOIN purchase_items i ON i.id = p.item_id \
         JOIN suppliers s ON s.id = p.supplier_id \
         WHERE p.supplier_id = $1 AND p.item_id = $2 AND p.deleted_at IS NULL \
           AND p.valid_from <= CURRENT_DATE \
           AND (p.valid_to IS NULL OR p.valid_to >= CURRENT_DATE) \
         ORDER BY (p.currency = s.currency) DESC, p.valid_from DESC LIMIT 1",
    )
    .bind(supplier)
    .bind(line.item_id)
    .bind(&line.unit)
    .fetch_optional(tx)
    .await?;
    match listed {
        Some((currency, Some(price))) => Ok(Sourced {
            supplier,
            currency,
            price,
        }),
        // An order without a price would pass every approval limit, so the buyer has to give one.
        _ => Err(issue(&at("unit_price"), "required")),
    }
}

fn check_convert(body: &ConvertRequest, row: &PurchaseRequest) -> ApiResult<()> {
    let mut issues = Vec::new();
    let mut seen = Vec::new();
    for (i, c) in body.lines.iter().enumerate() {
        if seen.contains(&c.line_id) {
            issues.push(FieldIssue::new(format!("/lines/{i}/line_id"), "duplicate"));
        } else if !row.lines.iter().any(|l| l.id == c.line_id) {
            issues.push(FieldIssue::new(
                format!("/lines/{i}/line_id"),
                "reference_not_found",
            ));
        }
        seen.push(c.line_id);
        if let Some(price) = c.unit_price {
            amount(&mut issues, &format!("/lines/{i}/unit_price"), price);
        }
    }
    done(issues)
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-requests/{id}/orders",
    tag = "trade",
    operation_id = "purchaserequest_convert",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase request")
    ),
    request_body = ConvertRequest,
    responses((status = 200,
        description = "The converted request and one draft order for each supplier. Each order \
                       still needs its own approval",
        body = ConvertedRequest, example = json!(converted_example())))
)]
pub async fn purchaserequest_convert(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ConvertRequest>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    ctx.require(COST_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = request(&mut tx, &ctx, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if before.status != "approved" {
        return Err(conflict("/status", "not_allowed_in_status"));
    }
    check_convert(&body, &before)?;
    let mut groups: BTreeMap<(Uuid, String), Vec<NewOrderLine>> = BTreeMap::new();
    for line in &before.lines {
        let chosen = body.lines.iter().find(|c| c.line_id == line.id);
        let found = source_line(&mut tx, before.supplier_id, line, chosen).await?;
        groups
            .entry((found.supplier, found.currency))
            .or_default()
            .push(NewOrderLine {
                item_id: line.item_id,
                description: if line.description.is_empty() {
                    line.item_name.clone().unwrap_or_default()
                } else {
                    line.description.clone()
                },
                quantity: line.quantity,
                unit: line.unit.clone(),
                unit_price: found.price,
                discount_pct: 0.0,
                tax_rate: 0.0,
            });
    }
    let base = settings(&mut tx).await?.map(|s| s.base_currency);
    let today = Utc::now().date_naive();
    let mut orders = Vec::new();
    for ((supplier_id, currency), lines) in groups {
        let exchange_rate = if base.as_ref().is_none_or(|b| *b == currency) {
            1.0
        } else {
            *body
                .exchange_rates
                .get(&currency)
                .ok_or_else(|| issue(&format!("/exchange_rates/{currency}"), "required"))?
        };
        let order = NewPurchaseOrder {
            supplier_id,
            warehouse_id: before.warehouse_id,
            order_date: Some(today),
            expected_date: before.needed_by.filter(|d| *d >= today),
            currency,
            exchange_rate,
            payment_terms: None,
            delivery_terms: None,
            notes: None,
            lines,
        };
        orders.push(create_draft(&mut tx, &ctx, ws, &order, Some(id)).await?);
    }
    sqlx::query("UPDATE purchase_requests SET status = 'converted', updated_by = $2 WHERE id = $1")
        .bind(id)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    let row = request(&mut tx, &ctx, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        "purchase_request",
        id,
        Some(&before),
        &row,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &ConvertedRequest {
            request: row,
            orders,
        },
    ))
}

/// The suggestions of all active items that have a stock ingredient. Needs and lots are in the
/// stock units (kg, l, count) and are converted to the base unit of the item.
fn suggestion_sql() -> String {
    format!(
        "WITH planned AS ( \
             SELECT b.recipe_version_id, \
                 COALESCE(b.target_volume_l, v.batch_volume_l) / v.batch_volume_l AS scale \
             FROM batches b JOIN recipe_versions v ON v.id = b.recipe_version_id \
             WHERE b.stage = 'planned' AND b.deleted_at IS NULL \
         ), amounts AS ( \
             SELECT f.ingredient_id, 'kg' AS unit, 'batch' AS source, f.amount_kg * p.scale AS q \
                 FROM planned p JOIN recipe_fermentables f \
                     ON f.recipe_version_id = p.recipe_version_id AND f.deleted_at IS NULL \
             UNION ALL SELECT h.ingredient_id, 'kg', 'batch', h.amount_kg * p.scale \
                 FROM planned p JOIN recipe_hops h \
                     ON h.recipe_version_id = p.recipe_version_id AND h.deleted_at IS NULL \
             UNION ALL SELECT y.ingredient_id, \
                     CASE WHEN y.use_packages THEN 'count' ELSE 'kg' END, 'batch', \
                     CASE WHEN y.use_packages THEN y.packs ELSE y.amount_kg END * p.scale \
                 FROM planned p JOIN recipe_yeasts y \
                     ON y.recipe_version_id = p.recipe_version_id AND y.deleted_at IS NULL \
             UNION ALL SELECT m.ingredient_id, CASE WHEN m.is_liquid THEN 'l' ELSE 'kg' END, \
                     'batch', m.amount * p.scale \
                 FROM planned p JOIN recipe_miscs m \
                     ON m.recipe_version_id = p.recipe_version_id AND m.deleted_at IS NULL \
             UNION ALL SELECT s.ingredient_id, s.unit, 'shopping', s.quantity + s.stock_counted \
                 FROM shopping_list_items s \
                 WHERE NOT s.checked AND s.deleted_at IS NULL AND NOT EXISTS ( \
                     SELECT 1 FROM planned p \
                     WHERE p.recipe_version_id = s.source_recipe_version_id) \
             UNION ALL SELECT ingredient_id, unit, 'stock', GREATEST(quantity, 0) \
                 FROM stock_lots WHERE deleted_at IS NULL \
         ), items AS ( \
             SELECT i.id, i.code, i.name, i.base_unit, i.min_stock::float8 AS min_stock, \
                 COALESCE(sum(a.q * f.factor) FILTER (WHERE a.source = 'batch'), 0) AS batch, \
                 COALESCE(sum(a.q * f.factor) FILTER (WHERE a.source = 'shopping'), 0) AS shopping, \
                 COALESCE(sum(a.q * f.factor) FILTER (WHERE a.source = 'stock'), 0) AS stock, \
                 COALESCE(bool_or(a.q > 0 AND f.factor IS NULL), false) AS mismatch \
             FROM purchase_items i LEFT JOIN amounts a ON a.ingredient_id = i.ingredient_id \
             LEFT JOIN LATERAL (SELECT CASE \
                 WHEN lower(i.base_unit) = a.unit THEN 1 \
                 WHEN lower(i.base_unit) = 'g' AND a.unit = 'kg' THEN 1000 \
                 WHEN lower(i.base_unit) = 'ml' AND a.unit = 'l' THEN 1000 \
                 ELSE (SELECT u.factor::float8 FROM purchase_item_units u WHERE u.item_id = i.id \
                           AND u.deleted_at IS NULL AND lower(u.unit) = a.unit) \
                 END AS factor) f ON true \
             WHERE i.active AND i.deleted_at IS NULL AND i.ingredient_id IS NOT NULL \
             GROUP BY i.id \
         ), bought AS ( \
             SELECT l.item_id, l.unit, o.status = 'draft' AS early, \
                 GREATEST(l.quantity - l.received_quantity, 0)::float8 AS q \
             FROM purchase_order_lines l JOIN purchase_orders o ON o.id = l.order_id \
             WHERE l.deleted_at IS NULL AND o.deleted_at IS NULL AND o.status IN ('draft', \
                 'pending_approval', 'approved', 'sent', 'confirmed', 'partially_received') \
             UNION ALL SELECT l.item_id, l.unit, true, l.quantity::float8 \
             FROM purchase_request_lines l JOIN purchase_requests r ON r.id = l.request_id \
             WHERE l.deleted_at IS NULL AND r.deleted_at IS NULL \
               AND r.status IN ('draft', 'submitted', 'approved') \
         ), orders AS ( \
             SELECT i.id AS item_id, \
                 COALESCE(sum(b.q * f.factor) FILTER (WHERE NOT b.early), 0) AS on_order, \
                 COALESCE(sum(b.q * f.factor) FILTER (WHERE b.early), 0) AS in_preparation \
             FROM bought b JOIN purchase_items i ON i.id = b.item_id \
             CROSS JOIN LATERAL (SELECT CASE WHEN lower(i.base_unit) = lower(b.unit) THEN 1 \
                 ELSE (SELECT u.factor::float8 FROM purchase_item_units u WHERE u.item_id = i.id \
                           AND u.deleted_at IS NULL AND lower(u.unit) = lower(b.unit)) \
                 END AS factor) f \
             GROUP BY i.id \
         ), result AS ( \
             SELECT i.*, COALESCE(o.on_order, 0) AS on_order, \
                 COALESCE(o.in_preparation, 0) AS in_preparation, \
                 round((i.batch + i.shopping + i.min_stock - i.stock \
                     - COALESCE(o.on_order, 0))::numeric, 4)::float8 AS suggested \
             FROM items i LEFT JOIN orders o ON o.item_id = i.id \
         ) \
         SELECT i.id AS item_id, i.code AS item_code, i.name AS item_name, i.base_unit AS unit, \
             i.batch AS batch_need, i.shopping AS shopping_need, i.min_stock, i.stock AS on_hand, \
             i.on_order, i.in_preparation, GREATEST(i.suggested, 0) AS suggested_quantity, \
             i.mismatch AS unit_mismatch, u.id AS supplier_id, u.legal_name AS supplier_name \
         FROM result i LEFT JOIN LATERAL ({USUAL_SUPPLIER}) u ON true \
         WHERE i.suggested > 0 OR i.mismatch ORDER BY i.name, i.id LIMIT 500"
    )
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/reorder-suggestions",
    tag = "trade",
    operation_id = "reordersuggestion_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "Up to 500 items to buy, by name",
        body = Vec<ReorderSuggestion>, example = json!(suggestion_example())))
)]
pub async fn reordersuggestion_list(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Json<Vec<ReorderSuggestion>>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let rows = sqlx::query_as(sqlx::AssertSqlSafe(suggestion_sql()))
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(rows))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new().route(
            &format!("{WS}/purchase-requests"),
            post(purchaserequest_create),
        ),
    );
    let others = Router::new()
        .route(
            &format!("{WS}/purchase-requests"),
            get(purchaserequest_list),
        )
        .route(
            &format!("{WS}/purchase-requests/{{id}}"),
            get(purchaserequest_get).patch(purchaserequest_update),
        )
        .route(
            &format!("{WS}/purchase-requests/{{id}}/status"),
            post(purchaserequest_status),
        )
        .route(
            &format!("{WS}/purchase-requests/{{id}}/decision"),
            post(purchaserequest_decide),
        )
        .route(
            &format!("{WS}/purchase-requests/{{id}}/orders"),
            post(purchaserequest_convert),
        )
        .route(
            &format!("{WS}/reorder-suggestions"),
            get(reordersuggestion_list),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ, STEP, UPDATE};

    const REQUEST: Option<&str> = Some("purchasing.request");
    const VERSIONED: Option<Concurrency> = Some(Concurrency::Optimistic);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("purchaserequest_list", REQUEST, None, READ),
        file_op("purchaserequest_create", REQUEST, None, CREATE),
        file_op("purchaserequest_get", REQUEST, None, READ),
        file_op(
            "purchaserequest_update",
            REQUEST,
            Some(Concurrency::FieldLww),
            UPDATE,
        ),
        file_op("purchaserequest_status", REQUEST, VERSIONED, STEP),
        file_op(
            "purchaserequest_decide",
            Some("purchasing.approve"),
            VERSIONED,
            STEP,
        ),
        file_op(
            "purchaserequest_convert",
            Some("purchasing.manage"),
            VERSIONED,
            STEP,
        ),
        file_op(
            "reordersuggestion_list",
            Some("purchasing.view"),
            None,
            READ,
        ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        purchaserequest_list,
        purchaserequest_create,
        purchaserequest_get,
        purchaserequest_update,
        purchaserequest_status,
        purchaserequest_decide,
        purchaserequest_convert,
        reordersuggestion_list
    ),
    components(schemas(
        PurchaseRequest,
        NewPurchaseRequest,
        RequestLine,
        NewRequestLine,
        RequestOrder,
        RequestStatusAction,
        LineSourcing,
        ConvertRequest,
        ConvertedRequest,
        ReorderSuggestion
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "purchase_requests",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
