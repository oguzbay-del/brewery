//! Purchase requests, purchase orders and the reorder suggestions (purchasing stage 3,
//! migrations 0297 and 0311).
//!
//! Order states: `draft`, `pending_approval`, `approved`, `rejected`, `sent`, `confirmed`,
//! `partially_received`, `received`, `cancelled`, `closed`. An order within the approval limit of
//! the workspace (default 25000 in the base currency) is approved on submit. Above the limit a
//! second person approves: nobody approves an order that he created or edited, except the only
//! member with `purchasing.approve`, who records a reason. A change of an
//! approved order stores the old order as a revision. All amounts are computed by the database
//! in `numeric`.

use axum::{
    Json, Router,
    extract::{Path, Request, State},
    http::{HeaderMap, StatusCode},
    middleware::{Next, from_fn},
    response::Response,
    routing::{get, patch, post},
};
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{AssertSqlSafe, FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState, authenticated,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, MergePatch, ProblemDetails},
    idempotent, idempotent_if_keyed,
    library::{created_response, id_cursor, issue, not_found, paging},
    pagination::{ListParams, Page},
    recipe_org::conflict,
    suppliers::{
        amount, audit, currency, db_error, guard, opt_text, patched, quantity, text, today,
        workspace,
    },
};

const VIEW: &str = "purchasing.view";
const MANAGE: &str = "purchasing.manage";
const APPROVE: &str = "purchasing.approve";
const REQUEST: &str = "purchasing.request";
const COST: &str = "cost.view";
/// Approval limit of a workspace without a settings row (column default of migration 0297).
pub(crate) const DEFAULT_LIMIT: f64 = 25_000.0;
const MAX_LINES: usize = 500;

/// The next number of a document series: `<prefix>-YYYY-NNNNN`, per workspace and year.
pub(crate) async fn next_number(
    tx: &mut PgConnection,
    ws: Uuid,
    doc_type: &str,
    prefix: &str,
) -> ApiResult<String> {
    let (year, number): (i32, i32) = sqlx::query_as(
        "INSERT INTO document_number_counters (id, workspace_id, doc_type, period_year, last_number)
         SELECT $1, $2, $3, extract(year FROM now() AT TIME ZONE time_zone)::int, 1
         FROM workspaces WHERE id = $2
         ON CONFLICT (workspace_id, doc_type, period_year)
         DO UPDATE SET last_number = document_number_counters.last_number + 1
         RETURNING period_year, last_number",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(doc_type)
    .fetch_one(tx)
    .await?;
    Ok(format!("{prefix}-{year}-{number:05}"))
}

/// How many base units one `unit` of a purchase item is.
pub(crate) async fn unit_factor(
    tx: &mut PgConnection,
    ws: Uuid,
    item_id: Uuid,
    unit: &str,
) -> ApiResult<f64> {
    let row: Option<(bool, Option<f64>)> = sqlx::query_as(
        "SELECT lower(i.base_unit) = lower($3),
                (SELECT u.factor::float8 FROM purchase_item_units u
                 WHERE u.workspace_id = i.workspace_id AND u.item_id = i.id
                   AND lower(u.unit) = lower($3) AND u.deleted_at IS NULL)
         FROM purchase_items i
         WHERE i.workspace_id = $1 AND i.id = $2 AND i.deleted_at IS NULL",
    )
    .bind(ws)
    .bind(item_id)
    .bind(unit)
    .fetch_optional(tx)
    .await?;
    match row {
        None => Err(issue("/item_id", "not_found")),
        Some((true, _)) => Ok(1.0),
        Some((false, Some(factor))) => Ok(factor),
        Some(_) => Err(issue("/unit", "unknown_unit")),
    }
}

/// Base currency and approval limit of the workspace.
async fn approval_rule(tx: &mut PgConnection, ws: Uuid) -> ApiResult<(String, f64)> {
    let row: Option<(String, f64)> = sqlx::query_as(
        "SELECT base_currency::text, approval_limit::float8 FROM purchase_approval_settings
         WHERE workspace_id = $1 AND deleted_at IS NULL",
    )
    .bind(ws)
    .fetch_optional(tx)
    .await?;
    Ok(row.unwrap_or_else(|| ("TRY".to_owned(), DEFAULT_LIMIT)))
}

// --- shapes --------------------------------------------------------------------------------

/// One line of an order or of a request.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct LineInput {
    /// Existing line (order change only).
    pub id: Option<Uuid>,
    /// Purchase item. A line without one needs a description.
    pub item_id: Option<Uuid>,
    /// Free text.
    #[serde(default)]
    pub description: String,
    /// Quantity in `unit`.
    pub quantity: f64,
    /// Unit: the base unit of the item or one of its units.
    pub unit: String,
    /// Price of one `unit`.
    pub unit_price: Option<f64>,
    /// Discount in percent.
    pub discount_pct: Option<f64>,
    /// Tax rate in percent.
    pub tax_rate: Option<f64>,
    /// Notes.
    pub notes: Option<String>,
}

/// A line. Price fields are absent without `cost.view`.
#[derive(Debug, Default, Serialize, ToSchema, FromRow)]
pub struct Line {
    /// Id.
    pub id: Uuid,
    /// Position.
    pub line_no: i32,
    /// Purchase item.
    pub item_id: Option<Uuid>,
    /// Free text.
    pub description: String,
    /// Ordered quantity.
    pub quantity: f64,
    /// Unit.
    pub unit: String,
    /// Received quantity (orders).
    pub received_quantity: f64,
    /// Quantity still open.
    pub remaining_quantity: f64,
    /// Price of one unit.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unit_price: Option<f64>,
    /// Discount in percent.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub discount_pct: Option<f64>,
    /// Tax rate in percent.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tax_rate: Option<f64>,
    /// Line total with tax.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line_total: Option<f64>,
    /// Notes.
    pub notes: Option<String>,
}

/// A purchase order. Amounts are absent without `cost.view`.
#[derive(Debug, Default, Serialize, ToSchema, FromRow)]
pub struct PurchaseOrder {
    /// Id.
    pub id: Uuid,
    /// `SA-YYYY-NNNNN`.
    pub order_number: String,
    /// Source request.
    pub request_id: Option<Uuid>,
    /// Supplier.
    pub supplier_id: Uuid,
    /// Supplier name.
    pub supplier_name: String,
    /// Delivery warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Order day.
    pub order_date: NaiveDate,
    /// Requested delivery day.
    pub expected_date: Option<NaiveDate>,
    /// Delivery day that the supplier confirmed.
    pub confirmed_date: Option<NaiveDate>,
    /// Currency.
    pub currency: String,
    /// State.
    pub status: String,
    /// `none` (automatic) or `manager`.
    pub approval_level: String,
    /// Approver.
    pub approved_by: Option<Uuid>,
    /// Approval time.
    pub approved_at: Option<DateTime<Utc>>,
    /// Why the creator approved the own order.
    pub self_approval_reason: Option<String>,
    /// Reason of a rejection.
    pub rejection_reason: Option<String>,
    /// Payment terms.
    pub payment_terms: Option<String>,
    /// Delivery terms.
    pub delivery_terms: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// Rate to the base currency.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exchange_rate: Option<f64>,
    /// Sum without tax.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subtotal: Option<f64>,
    /// Tax.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tax_total: Option<f64>,
    /// Total with tax.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_amount: Option<f64>,
    /// Total in the base currency.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub base_amount: Option<f64>,
    /// Creator.
    pub created_by: Option<Uuid>,
    /// Last editor of the content.
    pub updated_by: Option<Uuid>,
    /// Version for `If-Match`.
    pub version: i64,
    /// Created.
    pub created_at: DateTime<Utc>,
    /// Lines. Empty in the list.
    #[sqlx(skip)]
    pub lines: Vec<Line>,
}

const ORDER_SQL: &str = "SELECT o.id, o.order_number, o.request_id, o.supplier_id, \
     s.legal_name AS supplier_name, o.warehouse_id, o.order_date, o.expected_date, \
     o.confirmed_date, o.self_approval_reason, \
     o.currency::text AS currency, o.status, o.approval_level, o.approved_by, o.approved_at, \
     o.rejection_reason, o.payment_terms, o.delivery_terms, o.notes, \
     o.exchange_rate::float8 AS exchange_rate, o.subtotal::float8 AS subtotal, \
     o.tax_total::float8 AS tax_total, o.total_amount::float8 AS total_amount, \
     o.base_amount::float8 AS base_amount, o.created_by, o.updated_by, o.version, o.created_at \
     FROM purchase_orders o \
     JOIN suppliers s ON s.workspace_id = o.workspace_id AND s.id = o.supplier_id \
     WHERE o.workspace_id = $1 AND o.deleted_at IS NULL";

/// Editable fields of an order. The line list replaces the old lines.
#[derive(Debug, Deserialize, ToSchema)]
pub struct OrderInput {
    /// Supplier.
    pub supplier_id: Uuid,
    /// Delivery warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Order day; default today.
    pub order_date: Option<NaiveDate>,
    /// Requested delivery day.
    pub expected_date: Option<NaiveDate>,
    /// Currency; default the supplier currency.
    pub currency: Option<String>,
    /// Rate to the base currency; needed for another currency.
    pub exchange_rate: Option<f64>,
    /// Payment terms.
    pub payment_terms: Option<String>,
    /// Delivery terms.
    pub delivery_terms: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// Lines, 1 to 500.
    pub lines: Vec<LineInput>,
}

/// Body of the state changes.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct ActionInput {
    /// Why (reject, cancel, close).
    pub reason: Option<String>,
    /// Confirmed delivery day (confirm).
    pub confirmed_date: Option<NaiveDate>,
    /// Why the only approver approves the own order (approve).
    pub self_approval_reason: Option<String>,
}

/// Filter of the order list.
#[derive(Debug, Deserialize)]
pub struct OrderFilter {
    /// Only this state.
    pub status: Option<String>,
    /// Only this supplier.
    pub supplier_id: Option<Uuid>,
}

/// An earlier state of an order.
#[derive(Debug, Default, Serialize, ToSchema, FromRow)]
pub struct Revision {
    /// Id.
    pub id: Uuid,
    /// 1 for the first.
    pub revision_no: i32,
    /// Version of the order that the snapshot shows.
    pub order_version: i64,
    /// Why.
    pub reason: Option<String>,
    /// The order as it was.
    pub snapshot: Value,
    /// When.
    pub created_at: DateTime<Utc>,
    /// Who.
    pub created_by: Option<Uuid>,
}

// --- reading -------------------------------------------------------------------------------

fn hide_order(ctx: &RequestContext, order: &mut PurchaseOrder) {
    if ctx.has_permission(COST) {
        return;
    }
    order.exchange_rate = None;
    order.subtotal = None;
    order.tax_total = None;
    order.total_amount = None;
    order.base_amount = None;
    hide_lines(&mut order.lines);
}

fn hide_lines(lines: &mut [Line]) {
    for line in lines {
        line.unit_price = None;
        line.discount_pct = None;
        line.tax_rate = None;
        line.line_total = None;
    }
}

const LINE_COLUMNS: &str = "id, line_no, item_id, description, quantity::float8 AS quantity, \
     unit, unit_price::float8 AS unit_price, discount_pct::float8 AS discount_pct, \
     tax_rate::float8 AS tax_rate, line_total::float8 AS line_total, notes";

async fn order_lines(tx: &mut PgConnection, ws: Uuid, id: Uuid) -> ApiResult<Vec<Line>> {
    Ok(sqlx::query_as(AssertSqlSafe(format!(
        "SELECT {LINE_COLUMNS}, received_quantity::float8 AS received_quantity, \
             greatest(quantity - received_quantity, 0)::float8 AS remaining_quantity \
         FROM purchase_order_lines \
         WHERE workspace_id = $1 AND order_id = $2 AND deleted_at IS NULL ORDER BY line_no"
    )))
    .bind(ws)
    .bind(id)
    .fetch_all(tx)
    .await?)
}

/// The order with its lines; all amounts present.
pub(crate) async fn fetch_order(
    tx: &mut PgConnection,
    ws: Uuid,
    id: Uuid,
    lock: bool,
) -> ApiResult<PurchaseOrder> {
    let lock = if lock { " FOR UPDATE OF o" } else { "" };
    let mut order: PurchaseOrder = sqlx::query_as(AssertSqlSafe(format!(
        "{ORDER_SQL} AND o.id = $2{lock}"
    )))
    .bind(ws)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    order.lines = order_lines(tx, ws, id).await?;
    Ok(order)
}

fn order_response(ctx: &RequestContext, mut order: PurchaseOrder) -> Response {
    hide_order(ctx, &mut order);
    concurrency::record_response(StatusCode::OK, order.version, &order)
}

// --- writing -------------------------------------------------------------------------------

fn check_lines(lines: &[LineInput]) -> ApiResult<()> {
    if !(1..=MAX_LINES).contains(&lines.len()) {
        return Err(issue("/lines", "out_of_range"));
    }
    for line in lines {
        quantity("/lines/quantity", line.quantity)?;
        text("/lines/unit", &line.unit, 20)?;
        opt_text("/lines/description", Some(&line.description), 500)?;
        opt_text("/lines/notes", line.notes.as_deref(), 2000)?;
        amount("/lines/unit_price", line.unit_price.unwrap_or(0.0))?;
        for (field, value) in [
            ("/lines/discount_pct", line.discount_pct),
            ("/lines/tax_rate", line.tax_rate),
        ] {
            if value.is_some_and(|v| !(0.0..=100.0).contains(&v)) {
                return Err(issue(field, "out_of_range"));
            }
        }
        if line.item_id.is_none() && line.description.trim().is_empty() {
            return Err(issue("/lines/description", "required"));
        }
    }
    Ok(())
}

/// Inserts (`id` new) or rewrites one line of `purchase_order_lines` or
/// `purchase_request_lines`. The database computes the line amounts.
#[allow(clippy::too_many_arguments)]
async fn write_line(
    tx: &mut PgConnection,
    table: &'static str,
    parent: &'static str,
    ws: Uuid,
    parent_id: Uuid,
    existing: Option<Uuid>,
    line: &LineInput,
    user: Uuid,
) -> ApiResult<()> {
    if let Some(item) = line.item_id {
        unit_factor(tx, ws, item, &line.unit).await?;
    }
    let values = "FROM (SELECT $4::float8::numeric(19,4) AS q, $5::float8::numeric(19,4) AS p, \
             $6::float8::numeric(5,2) AS d, $7::float8::numeric(5,2) AS t) v, \
         LATERAL (SELECT round(v.q * v.p * (1 - v.d / 100), 4) AS s) x";
    let sql = if existing.is_some() {
        format!(
            "UPDATE {table} SET item_id = $8, description = $9, quantity = v.q, unit = $10, \
                 unit_price = v.p, discount_pct = v.d, tax_rate = v.t, line_subtotal = x.s, \
                 line_tax = round(x.s * v.t / 100, 4), \
                 line_total = x.s + round(x.s * v.t / 100, 4), notes = $11, updated_by = $12 \
             {values} WHERE workspace_id = $2 AND {parent} = $3 AND id = $1"
        )
    } else {
        format!(
            "INSERT INTO {table} (id, workspace_id, {parent}, line_no, item_id, description, \
                 quantity, unit, unit_price, discount_pct, tax_rate, line_subtotal, line_tax, \
                 line_total, notes, created_by, updated_by) \
             SELECT $1, $2, $3, (SELECT coalesce(max(line_no), 0) + 1 FROM {table} \
                     WHERE workspace_id = $2 AND {parent} = $3), \
                 $8, $9, v.q, $10, v.p, v.d, v.t, x.s, round(x.s * v.t / 100, 4), \
                 x.s + round(x.s * v.t / 100, 4), $11, $12, $12 {values}"
        )
    };
    sqlx::query(AssertSqlSafe(sql))
        .bind(existing.unwrap_or_else(Uuid::now_v7))
        .bind(ws)
        .bind(parent_id)
        .bind(line.quantity)
        .bind(line.unit_price.unwrap_or(0.0))
        .bind(line.discount_pct.unwrap_or(0.0))
        .bind(line.tax_rate.unwrap_or(0.0))
        .bind(line.item_id)
        .bind(line.description.trim())
        .bind(line.unit.trim())
        .bind(&line.notes)
        .bind(user)
        .execute(tx)
        .await
        .map_err(db_error)?;
    Ok(())
}

async fn write_totals(
    tx: &mut PgConnection,
    table: &'static str,
    lines: &'static str,
    parent: &'static str,
    ws: Uuid,
    id: Uuid,
) -> ApiResult<()> {
    sqlx::query(AssertSqlSafe(format!(
        "UPDATE {table} h SET subtotal = x.s, tax_total = x.t, total_amount = x.s + x.t, \
             base_amount = round((x.s + x.t) * h.exchange_rate, 4) \
         FROM (SELECT coalesce(sum(line_subtotal), 0) AS s, coalesce(sum(line_tax), 0) AS t \
               FROM {lines} WHERE workspace_id = $1 AND {parent} = $2 AND deleted_at IS NULL) x \
         WHERE h.workspace_id = $1 AND h.id = $2"
    )))
    .bind(ws)
    .bind(id)
    .execute(tx)
    .await
    .map_err(db_error)?;
    Ok(())
}

/// Checks the header and returns (currency, base currency, exchange rate).
async fn check_header(
    tx: &mut PgConnection,
    ws: Uuid,
    body: &OrderInput,
) -> ApiResult<(String, String, f64)> {
    check_lines(&body.lines)?;
    opt_text("/notes", body.notes.as_deref(), 2000)?;
    opt_text("/payment_terms", body.payment_terms.as_deref(), 200)?;
    opt_text("/delivery_terms", body.delivery_terms.as_deref(), 200)?;
    let supplier: Option<(String, String)> = sqlx::query_as(
        "SELECT status, currency::text FROM suppliers
         WHERE workspace_id = $1 AND id = $2 AND deleted_at IS NULL FOR SHARE",
    )
    .bind(ws)
    .bind(body.supplier_id)
    .fetch_optional(&mut *tx)
    .await?;
    let (status, supplier_currency) = supplier.ok_or_else(|| issue("/supplier_id", "not_found"))?;
    if matches!(status.as_str(), "suspended" | "passive") {
        return Err(conflict("/supplier_id", "supplier_not_orderable"));
    }
    let code = body.currency.clone().unwrap_or(supplier_currency);
    currency("/currency", &code)?;
    let (base, _) = approval_rule(tx, ws).await?;
    let rate = if code == base {
        1.0
    } else {
        body.exchange_rate
            .filter(|r| r.is_finite() && *r >= 0.000_001 && *r <= 1e9)
            .ok_or_else(|| issue("/exchange_rate", "required"))?
    };
    Ok((code, base, rate))
}

/// Creates a draft order.
pub(crate) async fn insert_order(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    body: &OrderInput,
    request_id: Option<Uuid>,
) -> ApiResult<Uuid> {
    let ws = workspace(ctx)?;
    let (code, base, rate) = check_header(tx, ws, body).await?;
    let id = Uuid::now_v7();
    let number = next_number(tx, ws, "purchase_order", "SA").await?;
    let day = match body.order_date {
        Some(day) => day,
        None => today(tx, ws).await?,
    };
    if body.expected_date.is_some_and(|d| d < day) {
        return Err(issue("/expected_date", "before_start"));
    }
    sqlx::query(
        "INSERT INTO purchase_orders (id, workspace_id, order_number, request_id, supplier_id, \
             warehouse_id, order_date, expected_date, currency, base_currency, exchange_rate, \
             payment_terms, delivery_terms, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::float8::numeric, $12, $13, $14, \
             $15, $15)",
    )
    .bind(id)
    .bind(ws)
    .bind(&number)
    .bind(request_id)
    .bind(body.supplier_id)
    .bind(body.warehouse_id)
    .bind(day)
    .bind(body.expected_date)
    .bind(&code)
    .bind(&base)
    .bind(rate)
    .bind(&body.payment_terms)
    .bind(&body.delivery_terms)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    for line in &body.lines {
        write_line(
            tx,
            "purchase_order_lines",
            "order_id",
            ws,
            id,
            None,
            line,
            ctx.identity.user_id,
        )
        .await?;
    }
    write_totals(
        tx,
        "purchase_orders",
        "purchase_order_lines",
        "order_id",
        ws,
        id,
    )
    .await?;
    audit(
        tx,
        ctx,
        "purchase_orders",
        id,
        "purchase_order.create",
        json!({"order_number": number, "request_id": request_id}),
    )
    .await?;
    Ok(id)
}

async fn write_revision(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    before: &PurchaseOrder,
    reason: Option<&str>,
) -> ApiResult<()> {
    sqlx::query(
        "INSERT INTO purchase_order_revisions (id, workspace_id, order_id, revision_no, \
             order_version, reason, snapshot, created_by) \
         SELECT $1, $2, $3, coalesce(max(revision_no), 0) + 1, $4, $5, $6, $7 \
         FROM purchase_order_revisions WHERE workspace_id = $2 AND order_id = $3",
    )
    .bind(Uuid::now_v7())
    .bind(workspace(ctx)?)
    .bind(before.id)
    .bind(before.version)
    .bind(reason)
    .bind(json!(before))
    .bind(ctx.identity.user_id)
    .execute(tx)
    .await
    .map_err(db_error)?;
    Ok(())
}

/// The fields that need a new approval when they change.
fn content(order: &PurchaseOrder) -> Value {
    json!([
        order.supplier_id,
        order.currency,
        order.exchange_rate,
        order
            .lines
            .iter()
            .map(|l| json!([l.item_id, l.quantity, l.unit, l.unit_price, l.discount_pct, l.tax_rate]))
            .collect::<Vec<_>>()
    ])
}

/// Changes the order in place. Returns nothing; the caller reads the result.
async fn apply_change(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    before: &PurchaseOrder,
    body: &OrderInput,
) -> ApiResult<()> {
    let (ws, id, user) = (workspace(ctx)?, before.id, ctx.identity.user_id);
    let (code, base, rate) = check_header(tx, ws, body).await?;
    let received: f64 = before.lines.iter().map(|l| l.received_quantity).sum();
    if received > 0.0 && (body.supplier_id != before.supplier_id || code != before.currency) {
        return Err(conflict("/supplier_id", "has_receipts"));
    }
    let mut kept = Vec::new();
    for line in &body.lines {
        if let Some(line_id) = line.id {
            let old = before
                .lines
                .iter()
                .find(|l| l.id == line_id)
                .ok_or_else(|| issue("/lines/id", "not_found"))?;
            if old.received_quantity > 0.0 {
                if line.quantity < old.received_quantity {
                    return Err(issue("/lines/quantity", "below_received"));
                }
                if line.item_id != old.item_id || line.unit != old.unit {
                    return Err(conflict("/lines/item_id", "has_receipts"));
                }
            }
            kept.push(line_id);
        }
    }
    for old in &before.lines {
        if !kept.contains(&old.id) {
            if old.received_quantity > 0.0 {
                return Err(conflict("/lines", "has_receipts"));
            }
            sqlx::query(
                "UPDATE purchase_order_lines SET deleted_at = now(), updated_by = $3 \
                 WHERE workspace_id = $1 AND id = $2",
            )
            .bind(ws)
            .bind(old.id)
            .bind(user)
            .execute(&mut *tx)
            .await?;
        }
    }
    for line in &body.lines {
        write_line(
            tx,
            "purchase_order_lines",
            "order_id",
            ws,
            id,
            line.id,
            line,
            user,
        )
        .await?;
    }
    sqlx::query(
        "UPDATE purchase_orders SET supplier_id = $3, warehouse_id = $4, \
             order_date = coalesce($5, order_date), expected_date = $6, currency = $7, \
             base_currency = $8, exchange_rate = $9::float8::numeric, payment_terms = $10, \
             delivery_terms = $11, notes = $12, updated_by = $13 \
         WHERE workspace_id = $1 AND id = $2",
    )
    .bind(ws)
    .bind(id)
    .bind(body.supplier_id)
    .bind(body.warehouse_id)
    .bind(body.order_date)
    .bind(body.expected_date)
    .bind(&code)
    .bind(&base)
    .bind(rate)
    .bind(&body.payment_terms)
    .bind(&body.delivery_terms)
    .bind(&body.notes)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    write_totals(
        tx,
        "purchase_orders",
        "purchase_order_lines",
        "order_id",
        ws,
        id,
    )
    .await
}

/// The state of an approved order from what has arrived; `idle` when nothing has.
pub(crate) fn open_state(lines: &[Line], idle: &'static str) -> &'static str {
    if lines.iter().all(|l| l.received_quantity >= l.quantity) {
        "received"
    } else if lines.iter().any(|l| l.received_quantity > 0.0) {
        "partially_received"
    } else {
        idle
    }
}

/// The state of an order in delivery without any received quantity.
pub(crate) fn idle_state(order: &PurchaseOrder) -> &'static str {
    if order.status == "approved" {
        "approved"
    } else if order.confirmed_date.is_some() {
        "confirmed"
    } else {
        "sent"
    }
}

/// Whether another active member of the workspace holds `purchasing.approve`.
async fn other_approver(tx: &mut PgConnection, ws: Uuid, user: Uuid) -> ApiResult<bool> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS (
             SELECT 1 FROM workspace_members m
             JOIN role_assignments a ON a.workspace_id = m.workspace_id AND a.member_id = m.id
                  AND a.deleted_at IS NULL AND a.scope_kind IS NULL
             JOIN roles r ON r.workspace_id = a.workspace_id AND r.id = a.role_id
                  AND r.deleted_at IS NULL
             JOIN role_permissions p ON p.workspace_id = r.workspace_id AND p.role_id = r.id
             WHERE m.workspace_id = $1 AND m.user_id <> $2 AND m.status = 'active'
               AND m.deleted_at IS NULL AND p.permission = 'purchasing.approve')",
    )
    .bind(ws)
    .bind(user)
    .fetch_one(tx)
    .await?)
}

/// Lists the purchase orders without their lines.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/purchase-orders",
    tag = "purchase orders", operation_id = "purchase_order_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "Only this state"),
        ("supplier_id" = Option<Uuid>, Query, description = "Only this supplier"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")),
    responses((status = 200, description = "A page of orders", body = Page<PurchaseOrder>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn purchase_order_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<OrderFilter>,
) -> ApiResult<Json<Page<PurchaseOrder>>> {
    ctx.require(VIEW)?;
    let ws = workspace(&ctx)?;
    let page = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = page.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<PurchaseOrder> = sqlx::query_as(AssertSqlSafe(format!(
        "{ORDER_SQL} AND ($2::text IS NULL OR o.status = $2) \
           AND ($3::uuid IS NULL OR o.supplier_id = $3) \
           AND ($4::uuid IS NULL OR o.id {cmp} $4) ORDER BY o.id {dir} LIMIT $5"
    )))
    .bind(ws)
    .bind(&filter.status)
    .bind(filter.supplier_id)
    .bind(page.id)
    .bind(i64::from(page.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    for row in &mut rows {
        hide_order(&ctx, row);
    }
    Ok(Json(Page::from_rows(rows, page.limit, &page.sort, |r| {
        id_cursor(r.id)
    })))
}

/// Reads one order with its lines.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/purchase-orders/{id}",
    tag = "purchase orders", operation_id = "purchase_order_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Order")),
    responses((status = 200, description = "The order", body = PurchaseOrder,
        example = json!(PurchaseOrder::default()))))]
pub async fn purchase_order_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    ctx.require(VIEW)?;
    let mut tx = ctx.begin(&state.db).await?;
    let order = fetch_order(&mut tx, ws, id, false).await?;
    Ok(order_response(&ctx, order))
}

/// Creates a draft order.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-orders",
    tag = "purchase orders", operation_id = "purchase_order_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = OrderInput,
    responses((status = 201, description = "The order", body = PurchaseOrder,
        example = json!(PurchaseOrder::default()))))]
pub async fn purchase_order_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<OrderInput>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    ctx.require(COST)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let id = insert_order(&mut tx, &ctx, &body, None).await?;
    let order = fetch_order(&mut tx, ws, id, false).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/purchase-orders/{id}"),
        order.version,
        &order,
    ))
}

/// Changes an order. A change of an approved order stores a revision and, above the limit, needs
/// a new approval.
#[utoipa::path(patch, path = "/v1/workspaces/{workspace_id}/purchase-orders/{id}",
    tag = "purchase orders", operation_id = "purchase_order_update",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Order"),
        ("If-Match" = String, Header, description = "Version `ETag`")),
    request_body(content = OrderInput, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The order", body = PurchaseOrder,
        example = json!(PurchaseOrder::default()))))]
pub async fn purchase_order_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(change): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    ctx.require(COST)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch_order(&mut tx, ws, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if matches!(before.status.as_str(), "received" | "cancelled" | "closed") {
        return Err(conflict("/status", "not_editable"));
    }
    let body: OrderInput = patched(&before, &change)?;
    let approved = matches!(
        before.status.as_str(),
        "approved" | "sent" | "confirmed" | "partially_received"
    );
    if approved {
        write_revision(&mut tx, &ctx, &before, None).await?;
    }
    apply_change(&mut tx, &ctx, &before, &body).await?;
    let after = fetch_order(&mut tx, ws, id, false).await?;
    let status = if before.status == "rejected" {
        "draft"
    } else if approved {
        let (_, limit) = approval_rule(&mut tx, ws).await?;
        if after.base_amount.unwrap_or(0.0) > limit && content(&before) != content(&after) {
            "pending_approval"
        } else {
            open_state(&after.lines, idle_state(&before))
        }
    } else {
        before.status.as_str()
    };
    let (_, limit) = approval_rule(&mut tx, ws).await?;
    let above = after.base_amount.unwrap_or(0.0) > limit;
    sqlx::query(
        "UPDATE purchase_orders SET status = $3, \
             approval_level = CASE WHEN $3 = 'pending_approval' THEN 'manager' \
                 WHEN $3 = 'draft' OR NOT $4 THEN 'none' ELSE approval_level END, \
             approved_by = CASE WHEN $3 IN ('draft', 'pending_approval') THEN NULL ELSE approved_by END, \
             approved_at = CASE WHEN $3 IN ('draft', 'pending_approval') THEN NULL ELSE approved_at END, \
             self_approval_reason = CASE WHEN $3 IN ('draft', 'pending_approval') THEN NULL \
                 ELSE self_approval_reason END, \
             rejected_by = NULL, rejected_at = NULL, rejection_reason = NULL \
         WHERE workspace_id = $1 AND id = $2",
    )
    .bind(ws)
    .bind(id)
    .bind(status)
    .bind(above)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let order = fetch_order(&mut tx, ws, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        "purchase_orders",
        id,
        "purchase_order.update",
        json!({"status": order.status, "previous_status": before.status,
            "base_amount": order.base_amount}),
    )
    .await?;
    tx.commit().await?;
    Ok(order_response(&ctx, order))
}

/// One state change of an order.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Step {
    Submit,
    Approve,
    Reject,
    Send,
    Confirm,
    Cancel,
    Close,
}

async fn step(
    state: AppState,
    ctx: RequestContext,
    (ws, id): (Uuid, Uuid),
    headers: HeaderMap,
    body: ActionInput,
    step: Step,
) -> ApiResult<Response> {
    let user = ctx.identity.user_id;
    opt_text("/reason", body.reason.as_deref(), 500)?;
    let reason = body.reason.as_deref().map(str::trim).filter(|r| !r.is_empty());
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch_order(&mut tx, ws, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        let mut current = json!({"status": before.status, "version": before.version});
        current["id"] = json!(before.id);
        current
    })?;
    let from = before.status.as_str();
    let received = before.lines.iter().any(|l| l.received_quantity > 0.0);
    let allowed = match step {
        Step::Submit => matches!(from, "draft" | "rejected"),
        Step::Approve | Step::Reject => from == "pending_approval",
        Step::Send => from == "approved",
        Step::Confirm => from == "sent",
        Step::Cancel => {
            !received
                && matches!(
                    from,
                    "draft" | "pending_approval" | "approved" | "rejected" | "sent" | "confirmed"
                )
        }
        Step::Close => {
            matches!(
                from,
                "approved" | "sent" | "confirmed" | "partially_received" | "received"
            )
                || (from == "pending_approval" && received)
        }
    };
    if !allowed {
        return Err(conflict("/status", "invalid_transition"));
    }
    let own = before.created_by == Some(user) || before.updated_by == Some(user);
    if step == Step::Reject && own {
        return Err(conflict("/status", "own_order"));
    }
    let mut self_reason = None;
    if step == Step::Approve && own {
        if other_approver(&mut tx, ws, user).await? {
            return Err(conflict("/status", "own_order"));
        }
        opt_text(
            "/self_approval_reason",
            body.self_approval_reason.as_deref(),
            500,
        )?;
        self_reason = Some(
            body.self_approval_reason
                .as_deref()
                .map(str::trim)
                .filter(|r| !r.is_empty())
                .ok_or_else(|| issue("/self_approval_reason", "required"))?,
        );
    }
    if step == Step::Reject && received {
        return Err(conflict("/status", "has_receipts"));
    }
    if matches!(step, Step::Reject | Step::Cancel | Step::Close) && reason.is_none() {
        return Err(issue("/reason", "required"));
    }
    let (name, to) = match step {
        Step::Submit => {
            let (_, limit) = approval_rule(&mut tx, ws).await?;
            if before.base_amount.unwrap_or(0.0) > limit {
                ("submit", "pending_approval")
            } else {
                ("submit", "approved")
            }
        }
        Step::Approve => ("approve", open_state(&before.lines, "approved")),
        Step::Reject => ("reject", "rejected"),
        Step::Send => ("send", "sent"),
        Step::Confirm => ("confirm", "confirmed"),
        Step::Cancel => ("cancel", "cancelled"),
        Step::Close => ("close", "closed"),
    };
    let confirmed = if step == Step::Confirm {
        let day = body
            .confirmed_date
            .ok_or_else(|| issue("/confirmed_date", "required"))?;
        if day < before.order_date {
            return Err(issue("/confirmed_date", "before_start"));
        }
        Some(day)
    } else {
        None
    };
    if matches!(step, Step::Cancel | Step::Close) {
        // The reason and the order as it was stay in the revision history.
        write_revision(&mut tx, &ctx, &before, reason).await?;
    }
    sqlx::query(
        "UPDATE purchase_orders SET status = $3, confirmed_date = coalesce($4, confirmed_date), \
             self_approval_reason = CASE WHEN $5 = 'approve' THEN $8 \
                 WHEN $5 = 'submit' THEN NULL ELSE self_approval_reason END, \
             approval_level = CASE WHEN $3 = 'pending_approval' THEN 'manager' \
                 WHEN $5 = 'submit' THEN 'none' \
                 WHEN $5 = 'close' AND approved_by IS NULL THEN 'none' ELSE approval_level END, \
             approved_by = CASE WHEN $5 = 'approve' THEN $6 \
                 WHEN $5 = 'submit' THEN NULL ELSE approved_by END, \
             approved_at = CASE WHEN $5 = 'approve' THEN now() \
                 WHEN $5 = 'submit' THEN NULL ELSE approved_at END, \
             rejected_by = CASE WHEN $5 = 'reject' THEN $6 \
                 WHEN $5 = 'submit' THEN NULL ELSE rejected_by END, \
             rejected_at = CASE WHEN $5 = 'reject' THEN now() \
                 WHEN $5 = 'submit' THEN NULL ELSE rejected_at END, \
             rejection_reason = CASE WHEN $5 = 'reject' THEN $7 \
                 WHEN $5 = 'submit' THEN NULL ELSE rejection_reason END \
         WHERE workspace_id = $1 AND id = $2",
    )
    .bind(ws)
    .bind(id)
    .bind(to)
    .bind(confirmed)
    .bind(name)
    .bind(user)
    .bind(reason)
    .bind(self_reason)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    audit(
        &mut tx,
        &ctx,
        "purchase_orders",
        id,
        &format!("purchase_order.{name}"),
        json!({"status": to, "previous_status": from, "base_amount": before.base_amount}),
    )
    .await?;
    let order = fetch_order(&mut tx, ws, id, false).await?;
    tx.commit().await?;
    Ok(order_response(&ctx, order))
}

/// Submits a draft: within the limit it is approved at once.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-orders/{id}/submit",
    tag = "purchase orders", operation_id = "purchase_order_submit",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Order"),
        ("If-Match" = String, Header, description = "Version `ETag`"),
        ("Idempotency-Key" = Option<String>, Header, description = "Client generated key")),
    request_body = ActionInput,
    responses((status = 200, description = "The order", body = PurchaseOrder,
        example = json!(PurchaseOrder::default()))))]
pub async fn purchase_order_submit(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(path): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ActionInput>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    step(state, ctx, path, headers, body, Step::Submit).await
}

/// Approves an order. The own order only as the only approver, with a reason.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-orders/{id}/approve",
    tag = "purchase orders", operation_id = "purchase_order_approve",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Order"),
        ("If-Match" = String, Header, description = "Version `ETag`"),
        ("Idempotency-Key" = Option<String>, Header, description = "Client generated key")),
    request_body = ActionInput,
    responses((status = 200, description = "The order", body = PurchaseOrder,
        example = json!(PurchaseOrder::default()))))]
pub async fn purchase_order_approve(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(path): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ActionInput>,
) -> ApiResult<Response> {
    ctx.require(APPROVE)?;
    step(state, ctx, path, headers, body, Step::Approve).await
}

/// Rejects an order of another person, with a reason.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-orders/{id}/reject",
    tag = "purchase orders", operation_id = "purchase_order_reject",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Order"),
        ("If-Match" = String, Header, description = "Version `ETag`"),
        ("Idempotency-Key" = Option<String>, Header, description = "Client generated key")),
    request_body = ActionInput,
    responses((status = 200, description = "The order", body = PurchaseOrder,
        example = json!(PurchaseOrder::default()))))]
pub async fn purchase_order_reject(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(path): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ActionInput>,
) -> ApiResult<Response> {
    ctx.require(APPROVE)?;
    step(state, ctx, path, headers, body, Step::Reject).await
}

/// Marks an approved order as sent to the supplier.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-orders/{id}/send",
    tag = "purchase orders", operation_id = "purchase_order_send",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Order"),
        ("If-Match" = String, Header, description = "Version `ETag`"),
        ("Idempotency-Key" = Option<String>, Header, description = "Client generated key")),
    request_body = ActionInput,
    responses((status = 200, description = "The order", body = PurchaseOrder,
        example = json!(PurchaseOrder::default()))))]
pub async fn purchase_order_send(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(path): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ActionInput>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    step(state, ctx, path, headers, body, Step::Send).await
}

/// Records the delivery day that the supplier confirmed.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-orders/{id}/confirm",
    tag = "purchase orders", operation_id = "purchase_order_confirm",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Order"),
        ("If-Match" = String, Header, description = "Version `ETag`"),
        ("Idempotency-Key" = Option<String>, Header, description = "Client generated key")),
    request_body = ActionInput,
    responses((status = 200, description = "The order", body = PurchaseOrder,
        example = json!(PurchaseOrder::default()))))]
pub async fn purchase_order_confirm(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(path): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ActionInput>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    step(state, ctx, path, headers, body, Step::Confirm).await
}

/// Cancels an order without receipts, with a reason.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-orders/{id}/cancel",
    tag = "purchase orders", operation_id = "purchase_order_cancel",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Order"),
        ("If-Match" = String, Header, description = "Version `ETag`"),
        ("Idempotency-Key" = Option<String>, Header, description = "Client generated key")),
    request_body = ActionInput,
    responses((status = 200, description = "The order", body = PurchaseOrder,
        example = json!(PurchaseOrder::default()))))]
pub async fn purchase_order_cancel(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(path): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ActionInput>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    step(state, ctx, path, headers, body, Step::Cancel).await
}

/// Closes an order; the open quantity is given up, with a reason.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-orders/{id}/close",
    tag = "purchase orders", operation_id = "purchase_order_close",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Order"),
        ("If-Match" = String, Header, description = "Version `ETag`"),
        ("Idempotency-Key" = Option<String>, Header, description = "Client generated key")),
    request_body = ActionInput,
    responses((status = 200, description = "The order", body = PurchaseOrder,
        example = json!(PurchaseOrder::default()))))]
pub async fn purchase_order_close(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(path): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ActionInput>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    step(state, ctx, path, headers, body, Step::Close).await
}

/// Earlier states of an order, newest first. Needs `cost.view`: a snapshot holds the prices.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/purchase-orders/{id}/revisions",
    tag = "purchase orders", operation_id = "purchase_order_revision_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Order"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")),
    responses((status = 200, description = "A page of revisions", body = Page<Revision>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn purchase_order_revision_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(params): ApiQuery<ListParams>,
) -> ApiResult<Json<Page<Revision>>> {
    ctx.require(VIEW)?;
    ctx.require(COST)?;
    let page = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = page.dir();
    let mut tx = ctx.begin(&state.db).await?;
    fetch_order(&mut tx, ws, id, false).await?;
    let rows: Vec<Revision> = sqlx::query_as(AssertSqlSafe(format!(
        "SELECT id, revision_no, order_version, reason, snapshot, created_at, created_by \
         FROM purchase_order_revisions WHERE workspace_id = $1 AND order_id = $2 \
           AND ($3::uuid IS NULL OR id {cmp} $3) ORDER BY id {dir} LIMIT $4"
    )))
    .bind(ws)
    .bind(id)
    .bind(page.id)
    .bind(i64::from(page.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(Page::from_rows(rows, page.limit, &page.sort, |r| {
        id_cursor(r.id)
    })))
}

// --- requests ------------------------------------------------------------------------------

/// A purchase request.
#[derive(Debug, Default, Serialize, ToSchema, FromRow)]
pub struct PurchaseRequest {
    /// Id.
    pub id: Uuid,
    /// `ST-YYYY-NNNNN`.
    pub request_number: String,
    /// Title.
    pub title: String,
    /// Description.
    pub description: Option<String>,
    /// Wished supplier.
    pub supplier_id: Option<Uuid>,
    /// Wished warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Needed by.
    pub needed_by: Option<NaiveDate>,
    /// Currency.
    pub currency: String,
    /// `submitted`, `rejected`, `converted` or `cancelled`.
    pub status: String,
    /// Reason of a rejection.
    pub rejection_reason: Option<String>,
    /// Estimate with tax; absent without `cost.view`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_amount: Option<f64>,
    /// Creator.
    pub created_by: Option<Uuid>,
    /// Version for `If-Match`.
    pub version: i64,
    /// Created.
    pub created_at: DateTime<Utc>,
    /// Lines. Empty in the list.
    #[sqlx(skip)]
    pub lines: Vec<Line>,
}

const REQUEST_SQL: &str = "SELECT id, request_number, title, description, supplier_id, \
     warehouse_id, needed_by, currency::text AS currency, status, rejection_reason, \
     total_amount::float8 AS total_amount, created_by, version, created_at \
     FROM purchase_requests WHERE workspace_id = $1 AND deleted_at IS NULL";

/// A new request.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewRequest {
    /// Title.
    pub title: String,
    /// Description.
    pub description: Option<String>,
    /// Wished supplier.
    pub supplier_id: Option<Uuid>,
    /// Wished warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Needed by.
    pub needed_by: Option<NaiveDate>,
    /// Lines, 1 to 500. Prices need `cost.view`.
    pub lines: Vec<LineInput>,
}

/// Body of the conversion of a request into an order.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ConvertInput {
    /// Supplier; default the wished supplier.
    pub supplier_id: Option<Uuid>,
    /// Requested delivery day; default the needed-by day.
    pub expected_date: Option<NaiveDate>,
    /// Currency; default the supplier currency.
    pub currency: Option<String>,
    /// Rate to the base currency.
    pub exchange_rate: Option<f64>,
}

/// Who may see which requests: all with `purchasing.view`, else only own.
fn request_scope(ctx: &RequestContext) -> ApiResult<Option<Uuid>> {
    if ctx.has_permission(VIEW) {
        Ok(None)
    } else if ctx.has_permission(REQUEST) {
        Ok(Some(ctx.identity.user_id))
    } else {
        Err(ApiError::new(ErrorCode::Forbidden))
    }
}

async fn fetch_request(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    id: Uuid,
    lock: bool,
) -> ApiResult<PurchaseRequest> {
    let lock = if lock { " FOR UPDATE" } else { "" };
    let mut row: PurchaseRequest = sqlx::query_as(AssertSqlSafe(format!(
        "{REQUEST_SQL} AND id = $2{lock}"
    )))
    .bind(ws)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    if request_scope(ctx)?.is_some_and(|own| row.created_by != Some(own)) {
        return Err(not_found());
    }
    row.lines = sqlx::query_as(AssertSqlSafe(format!(
        "SELECT {LINE_COLUMNS}, 0::float8 AS received_quantity, \
             quantity::float8 AS remaining_quantity \
         FROM purchase_request_lines \
         WHERE workspace_id = $1 AND request_id = $2 AND deleted_at IS NULL ORDER BY line_no"
    )))
    .bind(ws)
    .bind(id)
    .fetch_all(tx)
    .await?;
    Ok(row)
}

fn hide_request(ctx: &RequestContext, row: &mut PurchaseRequest) {
    if !ctx.has_permission(COST) {
        row.total_amount = None;
        hide_lines(&mut row.lines);
    }
}

/// Lists the purchase requests without their lines.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/purchase-requests",
    tag = "purchase orders", operation_id = "purchase_request_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "Only this state"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")),
    responses((status = 200, description = "A page of requests", body = Page<PurchaseRequest>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn purchase_request_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<OrderFilter>,
) -> ApiResult<Json<Page<PurchaseRequest>>> {
    let own = request_scope(&ctx)?;
    let ws = workspace(&ctx)?;
    let page = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = page.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<PurchaseRequest> = sqlx::query_as(AssertSqlSafe(format!(
        "{REQUEST_SQL} AND ($2::text IS NULL OR status = $2) \
           AND ($3::uuid IS NULL OR created_by = $3) \
           AND ($4::uuid IS NULL OR id {cmp} $4) ORDER BY id {dir} LIMIT $5"
    )))
    .bind(ws)
    .bind(&filter.status)
    .bind(own)
    .bind(page.id)
    .bind(i64::from(page.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    for row in &mut rows {
        hide_request(&ctx, row);
    }
    Ok(Json(Page::from_rows(rows, page.limit, &page.sort, |r| {
        id_cursor(r.id)
    })))
}

/// Reads one request with its lines.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/purchase-requests/{id}",
    tag = "purchase orders", operation_id = "purchase_request_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Request")),
    responses((status = 200, description = "The request", body = PurchaseRequest,
        example = json!(PurchaseRequest::default()))))]
pub async fn purchase_request_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    let mut tx = ctx.begin(&state.db).await?;
    let mut row = fetch_request(&mut tx, &ctx, ws, id, false).await?;
    hide_request(&ctx, &mut row);
    Ok(concurrency::record_response(StatusCode::OK, row.version, &row))
}

/// Files a purchase request.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-requests",
    tag = "purchase orders", operation_id = "purchase_request_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = NewRequest,
    responses((status = 201, description = "The request", body = PurchaseRequest,
        example = json!(PurchaseRequest::default()))))]
pub async fn purchase_request_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewRequest>,
) -> ApiResult<Response> {
    if !ctx.has_permission(REQUEST) {
        ctx.require(MANAGE)?;
    }
    let ws = workspace(&ctx)?;
    text("/title", &body.title, 200)?;
    opt_text("/description", body.description.as_deref(), 2000)?;
    check_lines(&body.lines)?;
    let priced = body.lines.iter().any(|l| {
        l.unit_price.unwrap_or(0.0) != 0.0 || l.discount_pct.is_some() || l.tax_rate.is_some()
    });
    if priced {
        ctx.require(COST)?;
    }
    let id = Uuid::now_v7();
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let number = next_number(&mut tx, ws, "purchase_request", "ST").await?;
    let (base, _) = approval_rule(&mut tx, ws).await?;
    sqlx::query(
        "INSERT INTO purchase_requests (id, workspace_id, request_number, title, description, \
             supplier_id, warehouse_id, requested_by, needed_by, currency, base_currency, status, \
             submitted_at, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10, 'submitted', now(), $8, $8)",
    )
    .bind(id)
    .bind(ws)
    .bind(&number)
    .bind(body.title.trim())
    .bind(&body.description)
    .bind(body.supplier_id)
    .bind(body.warehouse_id)
    .bind(user)
    .bind(body.needed_by)
    .bind(&base)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    for line in &body.lines {
        write_line(
            &mut tx,
            "purchase_request_lines",
            "request_id",
            ws,
            id,
            None,
            line,
            user,
        )
        .await?;
    }
    write_totals(
        &mut tx,
        "purchase_requests",
        "purchase_request_lines",
        "request_id",
        ws,
        id,
    )
    .await?;
    audit(
        &mut tx,
        &ctx,
        "purchase_requests",
        id,
        "purchase_request.create",
        json!({"request_number": number}),
    )
    .await?;
    // The creator sees the own record, also without `purchasing.view`.
    let mut row: PurchaseRequest =
        sqlx::query_as(AssertSqlSafe(format!("{REQUEST_SQL} AND id = $2")))
            .bind(ws)
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
    tx.commit().await?;
    hide_request(&ctx, &mut row);
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/purchase-requests/{id}"),
        row.version,
        &row,
    ))
}

/// Rejects the request of another person, or cancels it.
async fn close_request(
    state: AppState,
    ctx: RequestContext,
    (ws, id): (Uuid, Uuid),
    headers: HeaderMap,
    body: ActionInput,
    reject: bool,
) -> ApiResult<Response> {
    let user = ctx.identity.user_id;
    opt_text("/reason", body.reason.as_deref(), 500)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch_request(&mut tx, &ctx, ws, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!({"id": before.id, "status": before.status, "version": before.version})
    })?;
    if before.status != "submitted" {
        return Err(conflict("/status", "invalid_transition"));
    }
    let own = before.created_by == Some(user);
    if reject {
        if own {
            return Err(conflict("/status", "own_request"));
        }
        if body.reason.as_deref().is_none_or(|r| r.trim().is_empty()) {
            return Err(issue("/reason", "required"));
        }
    } else if !own {
        ctx.require(MANAGE)?;
    }
    let status = if reject { "rejected" } else { "cancelled" };
    sqlx::query(
        "UPDATE purchase_requests SET status = $3, \
             rejected_by = CASE WHEN $3 = 'rejected' THEN $4 END, \
             rejected_at = CASE WHEN $3 = 'rejected' THEN now() END, \
             rejection_reason = CASE WHEN $3 = 'rejected' THEN $5 END, updated_by = $4 \
         WHERE workspace_id = $1 AND id = $2",
    )
    .bind(ws)
    .bind(id)
    .bind(status)
    .bind(user)
    .bind(&body.reason)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    audit(
        &mut tx,
        &ctx,
        "purchase_requests",
        id,
        &format!("purchase_request.{status}"),
        json!({"status": status}),
    )
    .await?;
    let mut row = fetch_request(&mut tx, &ctx, ws, id, false).await?;
    tx.commit().await?;
    hide_request(&ctx, &mut row);
    Ok(concurrency::record_response(StatusCode::OK, row.version, &row))
}

/// Rejects a request of another person, with a reason.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-requests/{id}/reject",
    tag = "purchase orders", operation_id = "purchase_request_reject",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Request"),
        ("If-Match" = String, Header, description = "Version `ETag`"),
        ("Idempotency-Key" = Option<String>, Header, description = "Client generated key")),
    request_body = ActionInput,
    responses((status = 200, description = "The request", body = PurchaseRequest,
        example = json!(PurchaseRequest::default()))))]
pub async fn purchase_request_reject(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(path): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ActionInput>,
) -> ApiResult<Response> {
    ctx.require(APPROVE)?;
    close_request(state, ctx, path, headers, body, true).await
}

/// Cancels a request: the creator, or a person with `purchasing.manage`.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-requests/{id}/cancel",
    tag = "purchase orders", operation_id = "purchase_request_cancel",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Request"),
        ("If-Match" = String, Header, description = "Version `ETag`"),
        ("Idempotency-Key" = Option<String>, Header, description = "Client generated key")),
    request_body = ActionInput,
    responses((status = 200, description = "The request", body = PurchaseRequest,
        example = json!(PurchaseRequest::default()))))]
pub async fn purchase_request_cancel(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(path): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ActionInput>,
) -> ApiResult<Response> {
    close_request(state, ctx, path, headers, body, false).await
}

/// Turns a request into a draft order. A line without a price takes the current supplier price.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-requests/{id}/convert",
    tag = "purchase orders", operation_id = "purchase_request_convert",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Request"),
        ("If-Match" = String, Header, description = "Version `ETag` of the request"),
        ("Idempotency-Key" = Option<String>, Header, description = "Client generated key")),
    request_body = ConvertInput,
    responses((status = 201, description = "The new order", body = PurchaseOrder,
        example = json!(PurchaseOrder::default()))))]
pub async fn purchase_request_convert(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ConvertInput>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    ctx.require(COST)?;
    let mut tx = ctx.begin(&state.db).await?;
    let request = fetch_request(&mut tx, &ctx, ws, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, request.version, || {
        json!({"id": request.id, "status": request.status, "version": request.version})
    })?;
    if request.status != "submitted" {
        return Err(conflict("/status", "invalid_transition"));
    }
    let supplier_id = body
        .supplier_id
        .or(request.supplier_id)
        .ok_or_else(|| issue("/supplier_id", "required"))?;
    let day = today(&mut tx, ws).await?;
    let code: Option<String> = sqlx::query_scalar(
        "SELECT currency::text FROM suppliers WHERE workspace_id = $1 AND id = $2",
    )
    .bind(ws)
    .bind(supplier_id)
    .fetch_optional(&mut *tx)
    .await?;
    let code = body.currency.clone().or(code);
    let mut lines = Vec::new();
    for line in &request.lines {
        let mut price = line.unit_price.unwrap_or(0.0);
        if price == 0.0
            && let Some(item) = line.item_id
        {
            // Supplier prices are per base unit of the item.
            let base: Option<f64> = sqlx::query_scalar(
                "SELECT price::float8 FROM supplier_item_prices
                 WHERE workspace_id = $1 AND supplier_id = $2 AND item_id = $3
                   AND currency = $4 AND deleted_at IS NULL AND valid_from <= $5
                   AND (valid_to IS NULL OR valid_to >= $5)
                 ORDER BY valid_from DESC LIMIT 1",
            )
            .bind(ws)
            .bind(supplier_id)
            .bind(item)
            .bind(&code)
            .bind(day)
            .fetch_optional(&mut *tx)
            .await?;
            if let Some(base) = base {
                price = base * unit_factor(&mut tx, ws, item, &line.unit).await?;
            }
        }
        lines.push(LineInput {
            id: None,
            item_id: line.item_id,
            description: line.description.clone(),
            quantity: line.quantity,
            unit: line.unit.clone(),
            unit_price: Some(price),
            discount_pct: line.discount_pct,
            tax_rate: line.tax_rate,
            notes: line.notes.clone(),
        });
    }
    let input = OrderInput {
        supplier_id,
        warehouse_id: request.warehouse_id,
        order_date: Some(day),
        expected_date: body.expected_date.or(request.needed_by.filter(|d| *d >= day)),
        currency: code,
        exchange_rate: body.exchange_rate,
        payment_terms: None,
        delivery_terms: None,
        notes: None,
        lines,
    };
    let order_id = insert_order(&mut tx, &ctx, &input, Some(id)).await?;
    sqlx::query(
        "UPDATE purchase_requests SET status = 'converted', updated_by = $3 \
         WHERE workspace_id = $1 AND id = $2",
    )
    .bind(ws)
    .bind(id)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?;
    let order = fetch_order(&mut tx, ws, order_id, false).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/purchase-orders/{order_id}"),
        order.version,
        &order,
    ))
}

// --- suggestions ---------------------------------------------------------------------------

/// A purchase item below its minimum stock.
#[derive(Debug, Default, Serialize, ToSchema, FromRow)]
pub struct Suggestion {
    /// Purchase item.
    pub item_id: Uuid,
    /// Item code.
    pub code: String,
    /// Item name.
    pub name: String,
    /// Base unit of all quantities.
    pub unit: String,
    /// Minimum stock.
    pub min_stock: f64,
    /// Stock of the ingredient card of the item. Absent: no card, so no suggestion.
    pub on_hand: Option<f64>,
    /// Open quantity of orders that wait for approval or delivery.
    pub on_order: f64,
    /// `min_stock - on_hand - on_order`; absent when the stock is unknown.
    pub suggested_quantity: Option<f64>,
    /// Approved supplier with the newest valid price.
    pub supplier_id: Option<Uuid>,
}

/// Items below their minimum stock.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/purchase-suggestions",
    tag = "purchase orders", operation_id = "purchase_suggestion_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")),
    responses((status = 200, description = "A page of suggestions", body = Page<Suggestion>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn purchase_suggestion_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
) -> ApiResult<Json<Page<Suggestion>>> {
    ctx.require(VIEW)?;
    let ws = workspace(&ctx)?;
    let page = paging(&params, &["id"], "id")?;
    let (cmp, dir) = page.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let day = today(&mut tx, ws).await?;
    let rows: Vec<Suggestion> = sqlx::query_as(AssertSqlSafe(format!(
        "WITH items AS (
             SELECT id, code, name, base_unit, min_stock, ingredient_id FROM purchase_items
             WHERE workspace_id = $1 AND deleted_at IS NULL AND active AND min_stock > 0
         ), stock AS (
             SELECT i.id, coalesce(sum(l.quantity), 0) AS qty
             FROM items i
             LEFT JOIN stock_lots l ON l.workspace_id = $1 AND l.deleted_at IS NULL
                  AND l.ingredient_id = i.ingredient_id AND l.unit = lower(i.base_unit)
             WHERE i.ingredient_id IS NOT NULL AND lower(i.base_unit) IN ('kg', 'l', 'count')
             GROUP BY i.id
         ), open AS (
             SELECT ol.item_id AS id,
                    sum(greatest(ol.quantity - ol.received_quantity, 0)
                        * coalesce(u.factor, 1)) AS qty
             FROM purchase_order_lines ol
             JOIN purchase_orders o ON o.workspace_id = ol.workspace_id AND o.id = ol.order_id
             LEFT JOIN purchase_item_units u ON u.workspace_id = ol.workspace_id
                  AND u.item_id = ol.item_id AND lower(u.unit) = lower(ol.unit)
                  AND u.deleted_at IS NULL
             WHERE ol.workspace_id = $1 AND ol.deleted_at IS NULL AND o.deleted_at IS NULL
               AND o.status IN ('pending_approval', 'approved', 'sent', 'confirmed', 'partially_received')
             GROUP BY ol.item_id
         )
         SELECT i.id AS item_id, i.code, i.name, i.base_unit AS unit,
                i.min_stock::float8 AS min_stock, stock.qty::float8 AS on_hand,
                coalesce(open.qty, 0)::float8 AS on_order,
                CASE WHEN stock.qty IS NOT NULL THEN
                    (i.min_stock - stock.qty::numeric - coalesce(open.qty, 0))::float8
                END AS suggested_quantity,
                (SELECT p.supplier_id FROM supplier_item_prices p
                 JOIN suppliers s ON s.workspace_id = p.workspace_id AND s.id = p.supplier_id
                 WHERE p.workspace_id = $1 AND p.item_id = i.id AND p.deleted_at IS NULL
                   AND s.status = 'approved' AND s.deleted_at IS NULL AND p.valid_from <= $2
                   AND (p.valid_to IS NULL OR p.valid_to >= $2)
                 ORDER BY p.valid_from DESC, p.id LIMIT 1) AS supplier_id
         FROM items i
         LEFT JOIN stock ON stock.id = i.id
         LEFT JOIN open ON open.id = i.id
         WHERE (stock.qty IS NULL
                OR i.min_stock - stock.qty::numeric - coalesce(open.qty, 0) > 0)
           AND ($3::uuid IS NULL OR i.id {cmp} $3)
         ORDER BY i.id {dir} LIMIT $4"
    )))
    .bind(ws)
    .bind(day)
    .bind(page.id)
    .bind(i64::from(page.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(Page::from_rows(rows, page.limit, &page.sort, |r| {
        id_cursor(r.item_id)
    })))
}

/// Requires `purchasing.request` or `purchasing.manage` before the idempotency layer.
async fn require_requester(
    ctx: RequestContext,
    request: Request,
    next: Next,
) -> ApiResult<Response> {
    if !ctx.has_permission(REQUEST) {
        ctx.require(MANAGE)?;
    }
    Ok(next.run(request).await)
}

/// The routes of the purchase orders.
pub fn routes(state: &AppState) -> Router<AppState> {
    let base = "/v1/workspaces/{workspace_id}";
    let at = |path: &str| format!("{base}{path}");
    let reads = Router::new()
        .route(&at("/purchase-orders"), get(purchase_order_list))
        .route(&at("/purchase-orders/{id}"), get(purchase_order_get))
        .route(
            &at("/purchase-orders/{id}/revisions"),
            get(purchase_order_revision_list),
        )
        .route(&at("/purchase-requests"), get(purchase_request_list))
        .route(&at("/purchase-requests/{id}"), get(purchase_request_get))
        .route(&at("/purchase-suggestions"), get(purchase_suggestion_list));
    let updates = Router::new().route(&at("/purchase-orders/{id}"), patch(purchase_order_update));
    let creates = idempotent(
        state,
        Router::new().route(&at("/purchase-orders"), post(purchase_order_create)),
    );
    let requests = idempotent(
        state,
        Router::new().route(&at("/purchase-requests"), post(purchase_request_create)),
    )
    .route_layer(from_fn(require_requester));
    let manage = idempotent_if_keyed(
        state,
        Router::new()
            .route(
                &at("/purchase-orders/{id}/submit"),
                post(purchase_order_submit),
            )
            .route(&at("/purchase-orders/{id}/send"), post(purchase_order_send))
            .route(
                &at("/purchase-orders/{id}/confirm"),
                post(purchase_order_confirm),
            )
            .route(
                &at("/purchase-orders/{id}/cancel"),
                post(purchase_order_cancel),
            )
            .route(
                &at("/purchase-orders/{id}/close"),
                post(purchase_order_close),
            )
            .route(
                &at("/purchase-requests/{id}/convert"),
                post(purchase_request_convert),
            ),
    );
    let approve = idempotent_if_keyed(
        state,
        Router::new()
            .route(
                &at("/purchase-orders/{id}/approve"),
                post(purchase_order_approve),
            )
            .route(
                &at("/purchase-orders/{id}/reject"),
                post(purchase_order_reject),
            )
            .route(
                &at("/purchase-requests/{id}/reject"),
                post(purchase_request_reject),
            ),
    );
    // The creator may cancel without a purchasing permission beyond the request one.
    let cancel = Router::new().route(
        &at("/purchase-requests/{id}/cancel"),
        post(purchase_request_cancel),
    );
    authenticated(
        state,
        reads
            .merge(updates)
            .merge(guard(creates, MANAGE))
            .merge(requests)
            .merge(guard(manage, MANAGE))
            .merge(guard(approve, APPROVE))
            .merge(cancel),
    )
}

mod spec {
    use crate::concurrency::Concurrency::{Append, Optimistic};
    use crate::openapi::{OperationSpec, file_op};
    use crate::suppliers::errors::{READ, WRITE};

    const fn read(id: &'static str) -> OperationSpec {
        file_op(id, Some(super::VIEW), None, READ)
    }
    const fn change(id: &'static str, permission: &'static str) -> OperationSpec {
        file_op(id, Some(permission), Some(Optimistic), WRITE)
    }

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        read("purchase_order_list"),
        read("purchase_order_get"),
        file_op(
            "purchase_order_create",
            Some(super::MANAGE),
            Some(Append),
            WRITE,
        ),
        change("purchase_order_update", super::MANAGE),
        change("purchase_order_submit", super::MANAGE),
        change("purchase_order_approve", super::APPROVE),
        change("purchase_order_reject", super::APPROVE),
        change("purchase_order_send", super::MANAGE),
        change("purchase_order_confirm", super::MANAGE),
        change("purchase_order_cancel", super::MANAGE),
        change("purchase_order_close", super::MANAGE),
        read("purchase_order_revision_list"),
        file_op("purchase_request_list", Some(super::REQUEST), None, READ),
        file_op("purchase_request_get", Some(super::REQUEST), None, READ),
        file_op(
            "purchase_request_create",
            Some(super::REQUEST),
            Some(Append),
            WRITE,
        ),
        change("purchase_request_reject", super::APPROVE),
        change("purchase_request_cancel", super::REQUEST),
        change("purchase_request_convert", super::MANAGE),
        read("purchase_suggestion_list"),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(purchase_order_list, purchase_order_get, purchase_order_create, purchase_order_update,
        purchase_order_submit, purchase_order_approve, purchase_order_reject, purchase_order_send,
        purchase_order_confirm, purchase_order_cancel, purchase_order_close,
        purchase_order_revision_list, purchase_request_list, purchase_request_get,
        purchase_request_create, purchase_request_reject, purchase_request_cancel,
        purchase_request_convert, purchase_suggestion_list),
    components(schemas(PurchaseOrder, Line, LineInput, OrderInput, ActionInput, Revision,
        PurchaseRequest, NewRequest, ConvertInput, Suggestion, ProblemDetails)),
    tags((name = "purchase orders", description = "Requests, orders, approval and suggestions"))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "purchase_orders",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
