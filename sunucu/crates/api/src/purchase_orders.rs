//! Purchase orders (PS2, #2265): draft, approval limit, approval, sending, supplier confirmation,
//! cancellation and revision (migration 0297). Amounts are computed in the database from the lines.
//! Every endpoint shows purchase prices, so every endpoint needs `cost.view` too. The warehouse
//! reads expected deliveries through the goods receipt endpoints, which carry no prices.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
};
use chrono::{DateTime, Datelike, NaiveDate, Utc};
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
    recipe_org::conflict,
    trade_master::{amount, audit, constraint_error, done, optional, patched, text},
};

const READ_PERMISSION: &str = "purchasing.view";
const MANAGE_PERMISSION: &str = "purchasing.manage";
const APPROVE_PERMISSION: &str = "purchasing.approve";
const COST_PERMISSION: &str = "cost.view";
/// Sets the approval limit. Not the approve right: an approver who buys could switch approval off.
const SETTINGS_PERMISSION: &str = "workspace.manage";
const MAX_LINES: usize = 200;

fn require(ctx: &RequestContext, permission: &str) -> ApiResult<()> {
    ctx.require(permission)?;
    ctx.require(COST_PERMISSION)
}

/// A line of a purchase order.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct OrderLine {
    /// Identifier.
    pub id: Uuid,
    /// Position, from 1.
    pub line_no: i32,
    /// Purchase item; `null` for a free text line.
    pub item_id: Option<Uuid>,
    /// Text of the line.
    pub description: String,
    /// Ordered quantity in `unit`.
    pub quantity: f64,
    /// Base unit of the item or one of its conversion units.
    pub unit: String,
    /// Price of one `unit`.
    pub unit_price: f64,
    /// Discount in percent.
    pub discount_pct: f64,
    /// Tax rate in percent.
    pub tax_rate: f64,
    /// Quantity times price, after the discount.
    pub line_subtotal: f64,
    /// Tax of the line.
    pub line_tax: f64,
    /// Subtotal and tax.
    pub line_total: f64,
    /// Received quantity in `unit`.
    pub received_quantity: f64,
}

/// A line in the body of an order.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewOrderLine {
    /// Purchase item.
    pub item_id: Option<Uuid>,
    /// Required without `item_id`; up to 500 characters.
    #[serde(default)]
    pub description: String,
    /// More than zero.
    pub quantity: f64,
    /// Unit of the quantity.
    pub unit: String,
    /// Zero or more.
    pub unit_price: f64,
    /// 0 to 100.
    #[serde(default)]
    pub discount_pct: f64,
    /// 0 to 100.
    #[serde(default)]
    pub tax_rate: f64,
}

/// A purchase order.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct PurchaseOrder {
    /// Identifier.
    pub id: Uuid,
    /// `SA-YYYY-NNNNN`.
    pub order_number: String,
    /// Purchase request that the order comes from.
    pub request_id: Option<Uuid>,
    /// Supplier.
    pub supplier_id: Uuid,
    /// Name of the supplier.
    pub supplier_name: String,
    /// Receiving warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Date of the order.
    pub order_date: NaiveDate,
    /// Wanted delivery date.
    pub expected_date: Option<NaiveDate>,
    /// Delivery date that the supplier confirmed.
    pub confirmed_date: Option<NaiveDate>,
    /// ISO currency of the prices.
    pub currency: String,
    /// Currency of the approval limit.
    pub base_currency: String,
    /// One `currency` in `base_currency`.
    pub exchange_rate: f64,
    /// Sum of the lines before tax.
    pub subtotal: f64,
    /// Sum of the tax.
    pub tax_total: f64,
    /// Subtotal and tax.
    pub total_amount: f64,
    /// Total in `base_currency`.
    pub base_amount: f64,
    /// `draft`, `pending_approval`, `approved`, `rejected`, `sent`, `confirmed`,
    /// `partially_received`, `received`, `cancelled` or `closed`.
    pub status: String,
    /// `none` (under the limit) or `manager`.
    pub approval_level: String,
    /// Who approved.
    pub approved_by: Option<Uuid>,
    /// When.
    pub approved_at: Option<DateTime<Utc>>,
    /// Why the order was rejected.
    pub rejection_reason: Option<String>,
    /// Payment terms.
    pub payment_terms: Option<String>,
    /// Delivery terms.
    pub delivery_terms: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// Who made the draft.
    pub created_by: Option<Uuid>,
    /// Version (`ETag`).
    pub version: i64,
    /// Lines.
    #[sqlx(skip)]
    pub lines: Vec<OrderLine>,
}

/// Body of a new purchase order.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewPurchaseOrder {
    /// Supplier. Not suspended and not passive.
    pub supplier_id: Uuid,
    /// Receiving warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Default: today.
    pub order_date: Option<NaiveDate>,
    /// Not before the order date.
    pub expected_date: Option<NaiveDate>,
    /// Three capital letters.
    pub currency: String,
    /// One `currency` in the base currency. 1 when both are the same.
    #[serde(default = "one")]
    pub exchange_rate: f64,
    /// Up to 500 characters.
    pub payment_terms: Option<String>,
    /// Up to 500 characters.
    pub delivery_terms: Option<String>,
    /// Up to 2000 characters.
    pub notes: Option<String>,
    /// 1 to 200 lines.
    pub lines: Vec<NewOrderLine>,
}

fn one() -> f64 {
    1.0
}

/// A step of the order that the buyer takes.
#[derive(Debug, Deserialize, ToSchema)]
pub struct OrderStatusAction {
    /// `submit`, `send`, `confirm`, `cancel`, `close` or `revise`.
    pub action: String,
    /// Required for `cancel` and `revise`.
    pub reason: Option<String>,
    /// Required for `confirm`.
    pub confirmed_date: Option<NaiveDate>,
}

/// The decision of an approver.
#[derive(Debug, Deserialize, ToSchema)]
pub struct OrderDecision {
    /// `approve` or `reject`.
    pub decision: String,
    /// Required for `reject`, and to approve an own order when nobody else can approve.
    pub reason: Option<String>,
}

/// Approval settings of the workspace.
#[derive(Debug, Serialize, Deserialize, FromRow, ToSchema)]
pub struct ApprovalSettings {
    /// Currency of the limit.
    pub base_currency: String,
    /// Orders up to this total need no approval. Zero: every order needs approval.
    pub auto_approve_limit: f64,
}

/// Filter of the order list.
#[derive(Debug, Default, Deserialize)]
pub struct OrderFilter {
    /// Only this status.
    pub status: Option<String>,
    /// Only this supplier.
    pub supplier_id: Option<Uuid>,
}

const ORDER_SELECT: &str = "SELECT o.id, o.order_number, o.request_id, o.supplier_id, \
     s.legal_name AS supplier_name, o.warehouse_id, o.order_date, o.expected_date, \
     o.confirmed_date, o.currency::text AS currency, o.base_currency::text AS base_currency, \
     o.exchange_rate::float8 AS exchange_rate, o.subtotal::float8 AS subtotal, \
     o.tax_total::float8 AS tax_total, o.total_amount::float8 AS total_amount, \
     o.base_amount::float8 AS base_amount, o.status, o.approval_level, o.approved_by, \
     o.approved_at, o.rejection_reason, o.payment_terms, o.delivery_terms, o.notes, \
     o.created_by, o.version \
     FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id \
     WHERE o.deleted_at IS NULL";

async fn lines_of(tx: &mut PgConnection, orders: &mut [PurchaseOrder]) -> ApiResult<()> {
    let ids: Vec<Uuid> = orders.iter().map(|o| o.id).collect();
    #[allow(clippy::items_after_statements)]
    #[derive(FromRow)]
    struct Row {
        order_id: Uuid,
        #[sqlx(flatten)]
        line: OrderLine,
    }
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT order_id, id, line_no, item_id, description, quantity::float8 AS quantity, unit, \
             unit_price::float8 AS unit_price, discount_pct::float8 AS discount_pct, \
             tax_rate::float8 AS tax_rate, line_subtotal::float8 AS line_subtotal, \
             line_tax::float8 AS line_tax, line_total::float8 AS line_total, \
             received_quantity::float8 AS received_quantity \
         FROM purchase_order_lines WHERE order_id = ANY($1) AND deleted_at IS NULL \
         ORDER BY line_no",
    )
    .bind(&ids)
    .fetch_all(tx)
    .await?;
    for row in rows {
        if let Some(o) = orders.iter_mut().find(|o| o.id == row.order_id) {
            o.lines.push(row.line);
        }
    }
    Ok(())
}

pub(crate) async fn order(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<PurchaseOrder> {
    let sql = sqlx::AssertSqlSafe(format!(
        "{ORDER_SELECT} AND o.id = $1{}",
        if lock { " FOR UPDATE OF o" } else { "" }
    ));
    let mut row: PurchaseOrder = sqlx::query_as(sql)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    lines_of(tx, std::slice::from_mut(&mut row)).await?;
    Ok(row)
}

fn check_order(body: &NewPurchaseOrder) -> ApiResult<()> {
    let mut issues = Vec::new();
    if body.currency.len() != 3 || !body.currency.bytes().all(|b| b.is_ascii_uppercase()) {
        issues.push(FieldIssue::new("/currency", "invalid_value"));
    }
    if !(body.exchange_rate > 0.0 && body.exchange_rate <= 1e9) {
        issues.push(FieldIssue::new("/exchange_rate", "out_of_range"));
    }
    optional(
        &mut issues,
        "/payment_terms",
        body.payment_terms.as_deref(),
        500,
    );
    optional(
        &mut issues,
        "/delivery_terms",
        body.delivery_terms.as_deref(),
        500,
    );
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    if body.lines.is_empty() || body.lines.len() > MAX_LINES {
        issues.push(FieldIssue::new("/lines", "out_of_range"));
    }
    for (i, l) in body.lines.iter().take(MAX_LINES).enumerate() {
        text(&mut issues, &format!("/lines/{i}/unit"), &l.unit, 20);
        optional(&mut issues, "/lines", Some(&l.description), 500);
        if l.item_id.is_none() && l.description.trim().is_empty() {
            issues.push(FieldIssue::new(
                format!("/lines/{i}/description"),
                "required",
            ));
        }
        if !(l.quantity > 0.0 && l.quantity <= 1e9) {
            issues.push(FieldIssue::new(
                format!("/lines/{i}/quantity"),
                "out_of_range",
            ));
        }
        amount(&mut issues, &format!("/lines/{i}/unit_price"), l.unit_price);
        for (field, value) in [("discount_pct", l.discount_pct), ("tax_rate", l.tax_rate)] {
            if !(0.0..=100.0).contains(&value) {
                issues.push(FieldIssue::new(
                    format!("/lines/{i}/{field}"),
                    "out_of_range",
                ));
            }
        }
    }
    done(issues)
}

/// The supplier may get orders.
pub(crate) async fn check_supplier(tx: &mut PgConnection, id: Uuid) -> ApiResult<()> {
    let status: Option<String> =
        sqlx::query_scalar("SELECT status FROM suppliers WHERE id = $1 AND deleted_at IS NULL")
            .bind(id)
            .fetch_optional(tx)
            .await?;
    match status.as_deref() {
        None => Err(issue("/supplier_id", "reference_not_found")),
        Some("suspended" | "passive") => Err(conflict("/supplier_id", "supplier_blocked")),
        Some(_) => Ok(()),
    }
}

pub(crate) async fn settings(tx: &mut PgConnection) -> ApiResult<Option<ApprovalSettings>> {
    Ok(sqlx::query_as(
        "SELECT base_currency::text AS base_currency, \
             auto_approve_limit::float8 AS auto_approve_limit \
         FROM purchase_approval_settings WHERE deleted_at IS NULL",
    )
    .fetch_optional(tx)
    .await?)
}

/// Whether an active item has this unit.
pub(crate) async fn known_unit(tx: &mut PgConnection, item: Uuid, unit: &str) -> ApiResult<bool> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM purchase_items i WHERE i.id = $1 AND i.active \
             AND i.deleted_at IS NULL AND (lower(i.base_unit) = lower($2) OR EXISTS ( \
                 SELECT 1 FROM purchase_item_units u WHERE u.item_id = i.id \
                     AND u.deleted_at IS NULL AND lower(u.unit) = lower($2))))",
    )
    .bind(item)
    .bind(unit.trim())
    .fetch_one(tx)
    .await?)
}

/// Whether somebody else in the workspace may approve purchasing documents.
pub(crate) async fn other_approver(tx: &mut PgConnection, user: Uuid) -> ApiResult<bool> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM workspace_members m \
             JOIN role_assignments a ON a.workspace_id = m.workspace_id AND a.member_id = m.id \
             JOIN roles r ON r.id = a.role_id \
             JOIN role_permissions p ON p.role_id = r.id \
             WHERE m.user_id <> $1 AND m.status = 'active' AND m.deleted_at IS NULL \
                 AND a.deleted_at IS NULL AND a.scope_kind IS NULL \
                 AND r.deleted_at IS NULL AND p.permission = 'purchasing.approve')",
    )
    .bind(user)
    .fetch_one(tx)
    .await?)
}

/// Replaces the lines of an order and computes its totals.
async fn set_lines(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    order_id: Uuid,
    lines: &[NewOrderLine],
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE purchase_order_lines SET deleted_at = now(), updated_by = $2 \
         WHERE order_id = $1 AND deleted_at IS NULL",
    )
    .bind(order_id)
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
            "INSERT INTO purchase_order_lines (id, workspace_id, order_id, line_no, item_id, \
                 description, quantity, unit, unit_price, discount_pct, tax_rate, line_subtotal, \
                 line_tax, line_total, created_by, updated_by) \
             SELECT $1, $2, $3, $4, $5, $6, q, $7, p, d, t, net, round(net * t / 100, 4), \
                 net + round(net * t / 100, 4), $12, $12 \
             FROM (SELECT q, p, d, t, round(q * p * (100 - d) / 100, 4) AS net \
                   FROM (SELECT round($8::float8::numeric, 4) AS q, \
                                round($9::float8::numeric, 4) AS p, \
                                round($10::float8::numeric, 2) AS d, \
                                round($11::float8::numeric, 2) AS t) v) n",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(order_id)
        .bind(i32::try_from(i + 1).unwrap_or(i32::MAX))
        .bind(l.item_id)
        .bind(l.description.trim())
        .bind(l.unit.trim())
        .bind(l.quantity)
        .bind(l.unit_price)
        .bind(l.discount_pct)
        .bind(l.tax_rate)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    sqlx::query(
        "UPDATE purchase_orders o SET subtotal = s.net, tax_total = s.tax, total_amount = s.total, \
             base_amount = round(s.total * o.exchange_rate, 4), updated_by = $2 \
         FROM (SELECT coalesce(sum(line_subtotal), 0) AS net, coalesce(sum(line_tax), 0) AS tax, \
                   coalesce(sum(line_total), 0) AS total \
               FROM purchase_order_lines WHERE order_id = $1 AND deleted_at IS NULL) s \
         WHERE o.id = $1",
    )
    .bind(order_id)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

/// The base currency of an order, and the check of its exchange rate.
async fn base_currency(tx: &mut PgConnection, body: &NewPurchaseOrder) -> ApiResult<String> {
    let base = settings(tx)
        .await?
        .map_or_else(|| body.currency.clone(), |s| s.base_currency);
    if base == body.currency && (body.exchange_rate - 1.0).abs() > f64::EPSILON {
        return Err(issue("/exchange_rate", "invalid_value"));
    }
    Ok(base)
}

/// Whether no line of the order is cheaper than the valid list price of the supplier. A line
/// without a list price has only a typed price, so the answer is no.
async fn priced_from_list(tx: &mut PgConnection, id: Uuid) -> ApiResult<bool> {
    Ok(sqlx::query_scalar(
        "SELECT NOT EXISTS (SELECT 1 FROM purchase_order_lines l \
             JOIN purchase_orders o ON o.id = l.order_id \
             LEFT JOIN purchase_items i ON i.id = l.item_id \
             LEFT JOIN LATERAL (SELECT p.price FROM supplier_item_prices p \
                 WHERE p.supplier_id = o.supplier_id AND p.item_id = l.item_id \
                   AND p.currency = o.currency AND p.deleted_at IS NULL \
                   AND p.valid_from <= CURRENT_DATE \
                   AND (p.valid_to IS NULL OR p.valid_to >= CURRENT_DATE) \
                 ORDER BY p.valid_from DESC LIMIT 1) list ON true \
             WHERE l.order_id = $1 AND l.deleted_at IS NULL \
               AND (l.unit_price * (1 - l.discount_pct / 100) >= round(list.price * \
                   CASE WHEN lower(i.base_unit) = lower(l.unit) THEN 1 ELSE \
                       (SELECT u.factor FROM purchase_item_units u WHERE u.item_id = i.id \
                            AND u.deleted_at IS NULL AND lower(u.unit) = lower(l.unit)) \
                   END, 4)) IS NOT TRUE)",
    )
    .bind(id)
    .fetch_one(tx)
    .await?)
}

/// The next number of a document: `PREFIX-YYYY-NNNNN`.
pub(crate) async fn next_number(
    tx: &mut PgConnection,
    ws: Uuid,
    (doc_type, prefix): (&str, &str),
    date: NaiveDate,
) -> ApiResult<String> {
    let year = date.year();
    let n: i32 = sqlx::query_scalar(
        "INSERT INTO document_number_counters (id, workspace_id, doc_type, period_year, last_number) \
         VALUES ($1, $2, $4, $3, 1) \
         ON CONFLICT (workspace_id, doc_type, period_year) \
         DO UPDATE SET last_number = document_number_counters.last_number + 1 \
         RETURNING last_number",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(year)
    .bind(doc_type)
    .fetch_one(tx)
    .await
    .map_err(constraint_error)?;
    Ok(format!("{prefix}-{year}-{n:05}"))
}

/// Makes a draft order with its number, lines and totals.
pub(crate) async fn create_draft(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    body: &NewPurchaseOrder,
    request_id: Option<Uuid>,
) -> ApiResult<PurchaseOrder> {
    check_order(body)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let date = body.order_date.unwrap_or_else(|| Utc::now().date_naive());
    if body.expected_date.is_some_and(|d| d < date) {
        return Err(issue("/expected_date", "invalid_value"));
    }
    check_supplier(tx, body.supplier_id).await?;
    let base = base_currency(tx, body).await?;
    let number = next_number(tx, ws, ("purchase_order", "SA"), date).await?;
    sqlx::query(
        "INSERT INTO purchase_orders (id, workspace_id, order_number, supplier_id, warehouse_id, \
             order_date, expected_date, currency, base_currency, exchange_rate, payment_terms, \
             delivery_terms, notes, request_id, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::float8, $11, $12, $13, $15, $14, $14)",
    )
    .bind(id)
    .bind(ws)
    .bind(&number)
    .bind(body.supplier_id)
    .bind(body.warehouse_id)
    .bind(date)
    .bind(body.expected_date)
    .bind(&body.currency)
    .bind(&base)
    .bind(body.exchange_rate)
    .bind(&body.payment_terms)
    .bind(&body.delivery_terms)
    .bind(&body.notes)
    .bind(user)
    .bind(request_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    set_lines(tx, ws, user, id, &body.lines).await?;
    let row = order(tx, id, false).await?;
    audit(tx, ctx, ws, "purchase_order", id, None, &row).await?;
    Ok(row)
}

pub(crate) fn order_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000a", "order_number": "SA-2027-00001", "request_id": null,
        "supplier_id": "0192f1c07a3b7000800000000000000b", "supplier_name": "Example Malt Ltd",
        "warehouse_id": null, "order_date": "2027-01-05", "expected_date": "2027-01-12",
        "confirmed_date": null, "currency": "GBP", "base_currency": "GBP", "exchange_rate": 1.0,
        "subtotal": 250.0, "tax_total": 50.0, "total_amount": 300.0, "base_amount": 300.0,
        "status": "draft", "approval_level": "none", "approved_by": null, "approved_at": null,
        "rejection_reason": null, "payment_terms": null, "delivery_terms": null, "notes": null,
        "created_by": "0192f1c07a3b7000800000000000000c", "version": 1,
        "lines": [{"id": "0192f1c07a3b7000800000000000000d", "line_no": 1, "item_id": null,
            "description": "Pale malt", "quantity": 10.0, "unit": "bag", "unit_price": 25.0,
            "discount_pct": 0.0, "tax_rate": 20.0, "line_subtotal": 250.0, "line_tax": 50.0,
            "line_total": 300.0, "received_quantity": 0.0}]
    })
}

fn settings_example() -> Value {
    json!({"base_currency": "GBP", "auto_approve_limit": 500.0})
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-orders",
    tag = "trade",
    operation_id = "purchaseorder_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "Only this status"),
        ("supplier_id" = Option<Uuid>, Query, description = "Only this supplier"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of purchase orders",
        body = Page<PurchaseOrder>,
        example = json!({"items": [order_example()], "next_cursor": null})))
)]
pub async fn purchaseorder_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<OrderFilter>,
) -> ApiResult<Json<Page<PurchaseOrder>>> {
    require(&ctx, READ_PERMISSION)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{ORDER_SELECT} AND ($1::text IS NULL OR o.status = $1) \
           AND ($2::uuid IS NULL OR o.supplier_id = $2) \
           AND ($3::uuid IS NULL OR o.id {cmp} $3) ORDER BY o.id {dir} LIMIT $4"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<PurchaseOrder> = sqlx::query_as(sql)
        .bind(filter.status.as_deref())
        .bind(filter.supplier_id)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    lines_of(&mut tx, &mut rows).await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-orders",
    tag = "trade",
    operation_id = "purchaseorder_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewPurchaseOrder,
    responses((status = 201, description = "The draft order", body = PurchaseOrder,
        example = json!(order_example())))
)]
pub async fn purchaseorder_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewPurchaseOrder>,
) -> ApiResult<Response> {
    require(&ctx, MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = create_draft(&mut tx, &ctx, ws, &body, None).await?;
    crate::oauth::verify::audit_write(&mut tx, &ctx.identity, ws, "purchase_order", row.id).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/purchase-orders/{}", row.id),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-orders/{id}",
    tag = "trade",
    operation_id = "purchaseorder_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase order")
    ),
    responses(
        (status = 200, description = "The order", body = PurchaseOrder,
            example = json!(order_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn purchaseorder_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    require(&ctx, READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = order(&mut tx, id, false).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-orders/{id}",
    tag = "trade",
    operation_id = "purchaseorder_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase order")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The changed draft", body = PurchaseOrder,
        example = json!(order_example())))
)]
pub async fn purchaseorder_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    require(&ctx, MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = order(&mut tx, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    if !matches!(before.status.as_str(), "draft" | "rejected") {
        return Err(conflict("/status", "not_editable"));
    }
    let body: NewPurchaseOrder = patched(
        &before,
        &[
            "supplier_id",
            "warehouse_id",
            "order_date",
            "expected_date",
            "currency",
            "exchange_rate",
            "payment_terms",
            "delivery_terms",
            "notes",
            "lines",
        ],
        &patch,
    )?;
    check_order(&body)?;
    let date = body.order_date.unwrap_or(before.order_date);
    if body.expected_date.is_some_and(|d| d < date) {
        return Err(issue("/expected_date", "invalid_value"));
    }
    check_supplier(&mut tx, body.supplier_id).await?;
    let base = base_currency(&mut tx, &body).await?;
    sqlx::query(
        "UPDATE purchase_orders SET supplier_id = $2, warehouse_id = $3, order_date = $4, \
             expected_date = $5, currency = $6, base_currency = $7, exchange_rate = $8::float8, \
             payment_terms = $9, delivery_terms = $10, notes = $11, updated_by = $12 WHERE id = $1",
    )
    .bind(id)
    .bind(body.supplier_id)
    .bind(body.warehouse_id)
    .bind(date)
    .bind(body.expected_date)
    .bind(&body.currency)
    .bind(&base)
    .bind(body.exchange_rate)
    .bind(&body.payment_terms)
    .bind(&body.delivery_terms)
    .bind(&body.notes)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    // Also computes the totals again after a change of the exchange rate.
    set_lines(&mut tx, ws, user, id, &body.lines).await?;
    let row = order(&mut tx, id, false).await?;
    audit(&mut tx, &ctx, ws, "purchase_order", id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

pub(crate) fn reason_of(reason: Option<&String>) -> ApiResult<&str> {
    match reason.map(|r| r.trim()) {
        Some(r) if !r.is_empty() && r.chars().count() <= 500 => Ok(r),
        _ => Err(issue("/reason", "required")),
    }
}

/// Whether the buyer may take this step from the current status.
fn check_step(action: &str, order: &PurchaseOrder) -> ApiResult<()> {
    let from = order.status.as_str();
    let nothing_received = order.lines.iter().all(|l| l.received_quantity <= 0.0);
    let allowed = match action {
        "submit" => matches!(from, "draft" | "rejected"),
        "send" => from == "approved",
        "confirm" => from == "sent",
        "cancel" => {
            matches!(
                from,
                "draft" | "pending_approval" | "approved" | "rejected" | "sent" | "confirmed"
            ) && nothing_received
        }
        "close" => matches!(from, "partially_received" | "received"),
        "revise" => {
            matches!(from, "pending_approval" | "approved" | "sent" | "confirmed")
                && nothing_received
        }
        _ => return Err(issue("/action", "invalid_value")),
    };
    if allowed {
        Ok(())
    } else {
        Err(conflict("/action", "not_allowed_in_status"))
    }
}

/// Keeps the order as it was before a revision.
async fn snapshot(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    before: &PurchaseOrder,
    reason: &str,
) -> ApiResult<()> {
    sqlx::query(
        "INSERT INTO purchase_order_revisions (id, workspace_id, order_id, revision_no, \
             order_version, reason, snapshot, created_by) \
         SELECT $1, $2, $3, coalesce(max(revision_no), 0) + 1, $4, $5, $6, $7 \
         FROM purchase_order_revisions WHERE order_id = $3",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(before.id)
    .bind(before.version)
    .bind(reason)
    .bind(json!(before))
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-orders/{id}/status",
    tag = "trade",
    operation_id = "purchaseorder_status",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase order")
    ),
    request_body = OrderStatusAction,
    responses((status = 200, description = "The order after the step", body = PurchaseOrder,
        example = json!(order_example())))
)]
pub async fn purchaseorder_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<OrderStatusAction>,
) -> ApiResult<Response> {
    require(&ctx, MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = order(&mut tx, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    check_step(&body.action, &before)?;
    let update = match body.action.as_str() {
        "submit" => {
            check_supplier(&mut tx, before.supplier_id).await?;
            let limit = settings(&mut tx)
                .await?
                .filter(|s| s.base_currency == before.base_currency)
                .map_or(0.0, |s| s.auto_approve_limit);
            // A foreign order always needs approval: its rate is what the buyer typed.
            // So does an order from a request with a price that the buyer typed below the list.
            let automatic = before.currency == before.base_currency
                && limit > 0.0
                && before.base_amount <= limit
                && (before.request_id.is_none() || priced_from_list(&mut tx, id).await?);
            sqlx::query(
                "UPDATE purchase_orders SET status = $2, approval_level = $3, approved_by = NULL, \
                     approved_at = NULL, rejected_by = NULL, rejected_at = NULL, \
                     rejection_reason = NULL, self_approval_reason = NULL, updated_by = $4 \
                 WHERE id = $1",
            )
            .bind(id)
            .bind(if automatic {
                "approved"
            } else {
                "pending_approval"
            })
            .bind(if automatic { "none" } else { "manager" })
        }
        "send" => {
            check_supplier(&mut tx, before.supplier_id).await?;
            sqlx::query("UPDATE purchase_orders SET status = 'sent', updated_by = $2 WHERE id = $1")
                .bind(id)
        }
        "confirm" => {
            let day = body
                .confirmed_date
                .ok_or_else(|| issue("/confirmed_date", "required"))?;
            sqlx::query(
                "UPDATE purchase_orders SET status = 'confirmed', confirmed_date = $2, \
                     updated_by = $3 WHERE id = $1",
            )
            .bind(id)
            .bind(day)
        }
        "close" => sqlx::query(
            "UPDATE purchase_orders SET status = 'closed', updated_by = $2 WHERE id = $1",
        )
        .bind(id),
        "cancel" => {
            reason_of(body.reason.as_ref())?;
            // The level stays: the table lets a cancelled order have no approver.
            sqlx::query(
                "UPDATE purchase_orders SET status = 'cancelled', updated_by = $2 WHERE id = $1",
            )
            .bind(id)
        }
        _ => {
            let reason = reason_of(body.reason.as_ref())?;
            snapshot(&mut tx, ws, user, &before, reason).await?;
            sqlx::query(
                "UPDATE purchase_orders SET status = 'draft', approval_level = 'none', \
                     approved_by = NULL, approved_at = NULL, self_approval_reason = NULL, \
                     confirmed_date = NULL, updated_by = $2 WHERE id = $1",
            )
            .bind(id)
        }
    };
    update
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    let row = order(&mut tx, id, false).await?;
    audit(&mut tx, &ctx, ws, "purchase_order", id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-orders/{id}/decision",
    tag = "trade",
    operation_id = "purchaseorder_decide",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase order")
    ),
    request_body = OrderDecision,
    responses((status = 200, description = "The approved or rejected order", body = PurchaseOrder,
        example = json!(order_example())))
)]
pub async fn purchaseorder_decide(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<OrderDecision>,
) -> ApiResult<Response> {
    require(&ctx, APPROVE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let approve = match body.decision.as_str() {
        "approve" => true,
        "reject" => false,
        _ => return Err(issue("/decision", "invalid_value")),
    };
    let mut tx = ctx.begin(&state.db).await?;
    let before = order(&mut tx, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if before.status != "pending_approval" {
        return Err(conflict("/decision", "not_allowed_in_status"));
    }
    let own = before.created_by == Some(user);
    // Whoever wrote the current lines approves an own order too.
    let wrote_lines: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM purchase_order_lines \
         WHERE order_id = $1 AND deleted_at IS NULL AND created_by = $2)",
    )
    .bind(id)
    .bind(user)
    .fetch_one(&mut *tx)
    .await?;
    let update = if approve {
        // An own order only when the workspace has no other approver, and then with a reason.
        let self_reason = if own || wrote_lines {
            if other_approver(&mut tx, user).await? {
                return Err(conflict("/decision", "own_order"));
            }
            Some(reason_of(body.reason.as_ref())?.to_owned())
        } else {
            None
        };
        sqlx::query(
            "UPDATE purchase_orders SET status = 'approved', approved_by = $2, \
                 approved_at = now(), self_approval_reason = $3, updated_by = $2 WHERE id = $1",
        )
        .bind(id)
        .bind(user)
        .bind(self_reason)
    } else {
        if own {
            return Err(conflict("/decision", "own_order"));
        }
        let reason = reason_of(body.reason.as_ref())?;
        sqlx::query(
            "UPDATE purchase_orders SET status = 'rejected', rejected_by = $2, \
                 rejected_at = now(), rejection_reason = $3, updated_by = $2 WHERE id = $1",
        )
        .bind(id)
        .bind(user)
        .bind(reason)
    };
    update.execute(&mut *tx).await.map_err(constraint_error)?;
    let row = order(&mut tx, id, false).await?;
    audit(&mut tx, &ctx, ws, "purchase_order", id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-approval-settings",
    tag = "trade",
    operation_id = "purchaseapproval_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200,
        description = "The settings; `null` while every order needs approval",
        body = Option<ApprovalSettings>, example = json!(settings_example())))
)]
pub async fn purchaseapproval_get(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Json<Option<ApprovalSettings>>> {
    require(&ctx, READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    Ok(Json(settings(&mut tx).await?))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-approval-settings",
    tag = "trade",
    operation_id = "purchaseapproval_set",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = ApprovalSettings,
    responses((status = 200, description = "The new settings", body = ApprovalSettings,
        example = json!(settings_example())))
)]
pub async fn purchaseapproval_set(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<ApprovalSettings>,
) -> ApiResult<Json<ApprovalSettings>> {
    require(&ctx, SETTINGS_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut issues = Vec::new();
    amount(&mut issues, "/auto_approve_limit", body.auto_approve_limit);
    if body.base_currency.len() != 3 || !body.base_currency.bytes().all(|b| b.is_ascii_uppercase())
    {
        issues.push(FieldIssue::new("/base_currency", "invalid_value"));
    }
    done(issues)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = settings(&mut tx).await?;
    // Two limits of the table hold one value: under it automatic, above it a manager.
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO purchase_approval_settings (id, workspace_id, base_currency, \
             auto_approve_limit, single_approval_limit, created_by, updated_by) \
         VALUES ($1, $2, $3, $4::float8, $4::float8, $5, $5) \
         ON CONFLICT (workspace_id) WHERE deleted_at IS NULL \
         DO UPDATE SET base_currency = excluded.base_currency, \
             auto_approve_limit = excluded.auto_approve_limit, \
             single_approval_limit = excluded.single_approval_limit, \
             updated_by = excluded.updated_by \
         RETURNING id",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(&body.base_currency)
    .bind(body.auto_approve_limit)
    .bind(user)
    .fetch_one(&mut *tx)
    .await
    .map_err(constraint_error)?;
    audit(
        &mut tx,
        &ctx,
        ws,
        "purchase_approval_settings",
        id,
        before.as_ref(),
        &body,
    )
    .await?;
    tx.commit().await?;
    Ok(Json(body))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new().route(&format!("{WS}/purchase-orders"), post(purchaseorder_create)),
    );
    let others = Router::new()
        .route(&format!("{WS}/purchase-orders"), get(purchaseorder_list))
        .route(
            &format!("{WS}/purchase-orders/{{id}}"),
            get(purchaseorder_get).patch(purchaseorder_update),
        )
        .route(
            &format!("{WS}/purchase-orders/{{id}}/status"),
            post(purchaseorder_status),
        )
        .route(
            &format!("{WS}/purchase-orders/{{id}}/decision"),
            post(purchaseorder_decide),
        )
        .route(
            &format!("{WS}/purchase-approval-settings"),
            get(purchaseapproval_get).post(purchaseapproval_set),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ, STEP, UPDATE};

    const LWW: Option<Concurrency> = Some(Concurrency::FieldLww);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("purchaseorder_list", Some("purchasing.view"), None, READ),
        file_op(
            "purchaseorder_create",
            Some("purchasing.manage"),
            None,
            CREATE,
        ),
        file_op("purchaseorder_get", Some("purchasing.view"), None, READ),
        file_op(
            "purchaseorder_update",
            Some("purchasing.manage"),
            LWW,
            UPDATE,
        ),
        file_op(
            "purchaseorder_status",
            Some("purchasing.manage"),
            Some(Concurrency::Optimistic),
            STEP,
        ),
        file_op(
            "purchaseorder_decide",
            Some("purchasing.approve"),
            Some(Concurrency::Optimistic),
            STEP,
        ),
        file_op("purchaseapproval_get", Some("purchasing.view"), None, READ),
        file_op(
            "purchaseapproval_set",
            Some("workspace.manage"),
            None,
            UPDATE,
        ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        purchaseorder_list,
        purchaseorder_create,
        purchaseorder_get,
        purchaseorder_update,
        purchaseorder_status,
        purchaseorder_decide,
        purchaseapproval_get,
        purchaseapproval_set
    ),
    components(schemas(
        PurchaseOrder,
        NewPurchaseOrder,
        OrderLine,
        NewOrderLine,
        OrderStatusAction,
        OrderDecision,
        ApprovalSettings
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "purchase_orders",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
