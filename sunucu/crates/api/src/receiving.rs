//! Goods receipt against purchase orders (PS3, #2266, migration 0298): the open orders, a receipt
//! that is safe to send again, and reversals. A line of a stock item (purchase item with an
//! ingredient card) writes a stock lot and a `receive` movement; a reversal writes a negative
//! `adjust` movement. No response carries a price, so the warehouse does not need `cost.view`;
//! the server copies the order price to the lot.

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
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
    context::RequestContext,
    error::{ApiJson, ApiResult, FieldIssue},
    library::{issue, not_found, sqlstate, workspace},
    recipe_org::conflict,
    trade_master::{audit, constraint_error, done, optional},
};

const READ_PERMISSION: &str = "purchasing.view";
const MOVE_PERMISSION: &str = "stock.move";
/// Units that a stock lot can have.
const STOCK_UNITS: [&str; 3] = ["kg", "l", "count"];

/// A line of an order that waits for goods. No prices.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ExpectedLine {
    /// Order line.
    pub order_line_id: Uuid,
    /// Purchase item.
    pub item_id: Option<Uuid>,
    /// Name of the item, or the text of the line.
    pub description: String,
    /// Ordered quantity in `unit`.
    pub quantity: f64,
    /// Received quantity, reversals subtracted.
    pub received_quantity: f64,
    /// Unit of both quantities.
    pub unit: String,
}

/// An order that waits for goods.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ExpectedOrder {
    /// Purchase order.
    pub order_id: Uuid,
    /// `SA-YYYY-NNNNN`.
    pub order_number: String,
    /// Name of the supplier.
    pub supplier_name: String,
    /// `approved`, `sent`, `confirmed` or `partially_received`.
    pub status: String,
    /// Wanted delivery date.
    pub expected_date: Option<NaiveDate>,
    /// Confirmed delivery date.
    pub confirmed_date: Option<NaiveDate>,
    /// Lines.
    #[sqlx(skip)]
    pub lines: Vec<ExpectedLine>,
}

/// A line of a receipt.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewReceiptLine {
    /// Order line.
    pub order_line_id: Uuid,
    /// More than zero, in the unit of the order line.
    pub quantity: f64,
    /// Lot code of the supplier. Default: order number and line number.
    pub lot_code: Option<String>,
    /// Best-before date of the lot.
    pub expires_on: Option<NaiveDate>,
}

/// Body of a goods receipt.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewReceipt {
    /// Made by the client, 1 to 100 characters. The same id books the goods one time only.
    pub client_receipt_id: String,
    /// Purchase order.
    pub order_id: Uuid,
    /// Warehouse; default: the warehouse of the order.
    pub warehouse_id: Option<Uuid>,
    /// Up to 2000 characters.
    pub notes: Option<String>,
    /// 1 to 200 lines, each order line one time.
    pub lines: Vec<NewReceiptLine>,
}

/// A booked line.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
#[schema(as = GoodsReceiptLine)]
pub struct ReceiptLine {
    /// Identifier.
    pub id: Uuid,
    /// Order line.
    pub order_line_id: Uuid,
    /// Received quantity.
    pub quantity: f64,
    /// Sum of the reversals.
    pub reversed_quantity: f64,
    /// Unit.
    pub unit: Option<String>,
    /// Stock lot; `null` for a line that is not a stock item.
    pub lot_id: Option<Uuid>,
    /// The receipts of this order line are more than 105 percent of the order.
    pub over_tolerance: bool,
}

/// A goods receipt. `Receipt` is the name of a stock schema.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
#[schema(as = GoodsReceipt)]
pub struct Receipt {
    /// Identifier.
    pub id: Uuid,
    /// Purchase order.
    pub order_id: Uuid,
    /// The id of the client.
    pub client_receipt_id: Option<String>,
    /// Warehouse.
    pub warehouse_id: Option<Uuid>,
    /// Time of the receipt.
    pub received_at: DateTime<Utc>,
    /// Notes.
    pub notes: Option<String>,
    /// Lines.
    #[sqlx(skip)]
    pub lines: Vec<ReceiptLine>,
}

/// Body of a reversal.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewReversal {
    /// Line of the receipt.
    pub receipt_line_id: Uuid,
    /// More than zero, at most the received quantity that is not reversed yet.
    pub quantity: f64,
    /// 1 to 500 characters.
    pub reason: String,
}

const RECEIPT_SELECT: &str = "SELECT id, purchase_order_id AS order_id, client_receipt_id, \
     warehouse_id, received_at, notes FROM purchase_receipts WHERE deleted_at IS NULL";

async fn receipt(tx: &mut PgConnection, id: Uuid) -> ApiResult<Receipt> {
    let sql = sqlx::AssertSqlSafe(format!("{RECEIPT_SELECT} AND id = $1"));
    let mut row: Receipt = sqlx::query_as(sql)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    row.lines = sqlx::query_as(
        "SELECT l.id, l.order_line_id, l.quantity::float8 AS quantity, \
             coalesce((SELECT sum(r.quantity) FROM purchase_receipt_reversals r \
                       WHERE r.receipt_line_id = l.id), 0)::float8 AS reversed_quantity, \
             l.unit, l.lot_id, l.over_tolerance \
         FROM purchase_receipt_lines l WHERE l.receipt_id = $1 AND l.deleted_at IS NULL \
         ORDER BY l.id",
    )
    .bind(id)
    .fetch_all(tx)
    .await?;
    Ok(row)
}

/// Writes the net received quantity of each line and the status of the order.
async fn update_order(tx: &mut PgConnection, user: Uuid, order_id: Uuid) -> ApiResult<()> {
    sqlx::query(
        "UPDATE purchase_order_lines SET received_quantity = \
             purchase_order_line_net_received(workspace_id, id), updated_by = $2 \
         WHERE order_id = $1 AND deleted_at IS NULL",
    )
    .bind(order_id)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    // The trigger computes `over_tolerance` again: a reversal can end it.
    sqlx::query(
        "UPDATE purchase_receipt_lines SET updated_by = $2 WHERE deleted_at IS NULL \
           AND order_line_id IN (SELECT id FROM purchase_order_lines WHERE order_id = $1)",
    )
    .bind(order_id)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "UPDATE purchase_orders o SET status = CASE \
             WHEN o.status = 'closed' THEN 'closed' \
             WHEN NOT EXISTS (SELECT 1 FROM purchase_order_lines l WHERE l.order_id = o.id \
                     AND l.deleted_at IS NULL AND l.received_quantity < l.quantity) \
                 THEN 'received' \
             WHEN EXISTS (SELECT 1 FROM purchase_order_lines l WHERE l.order_id = o.id \
                     AND l.deleted_at IS NULL AND l.received_quantity > 0) \
                 THEN 'partially_received' \
             WHEN o.confirmed_date IS NOT NULL THEN 'confirmed' \
             ELSE 'sent' END, updated_by = $2 \
         WHERE o.id = $1",
    )
    .bind(order_id)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

/// What the receipt of one order line needs to write stock.
#[derive(FromRow)]
struct LineSource {
    line_no: i32,
    unit: String,
    ingredient_id: Option<Uuid>,
    base_unit: Option<String>,
    factor: f64,
}

async fn line_source(tx: &mut PgConnection, order_id: Uuid, line: Uuid) -> ApiResult<LineSource> {
    sqlx::query_as(
        "SELECT l.line_no, l.unit, i.ingredient_id, lower(i.base_unit) AS base_unit, \
             CASE WHEN lower(l.unit) = lower(i.base_unit) THEN 1::float8 ELSE coalesce( \
                 (SELECT u.factor::float8 FROM purchase_item_units u WHERE u.item_id = i.id \
                      AND u.deleted_at IS NULL AND lower(u.unit) = lower(l.unit)), 0) END \
                 AS factor \
         FROM purchase_order_lines l LEFT JOIN purchase_items i ON i.id = l.item_id \
         WHERE l.id = $1 AND l.order_id = $2 AND l.deleted_at IS NULL",
    )
    .bind(line)
    .bind(order_id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(|| issue("/lines", "reference_not_found"))
}

/// Puts the goods of a stock item into a lot and returns the lot and the movement. The lot keeps
/// the price of one stock unit: the net price of the order line divided by the unit factor.
#[allow(clippy::too_many_arguments)]
async fn stock_in(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    ingredient: Uuid,
    unit: &str,
    quantity: f64,
    factor: f64,
    line: &NewReceiptLine,
    lot_code: &str,
    supplier: &str,
) -> ApiResult<(Uuid, Uuid)> {
    let (lot_id, lot_unit): (Uuid, String) = sqlx::query_as(
        "INSERT INTO stock_lots (id, workspace_id, ingredient_id, lot_code, supplier, received_on, \
             expires_on, unit, unit_cost, cost_currency, created_by, updated_by) \
         SELECT $1, $2, $3, $4, left($5, 200), CURRENT_DATE, $6, $7, \
             round(l.line_subtotal / l.quantity / $9::float8::numeric, 4), o.currency, $10, $10 \
         FROM purchase_order_lines l JOIN purchase_orders o ON o.id = l.order_id WHERE l.id = $8 \
         ON CONFLICT (workspace_id, ingredient_id, lot_code) WHERE deleted_at IS NULL \
         DO UPDATE SET expires_on = COALESCE(EXCLUDED.expires_on, stock_lots.expires_on), \
             unit_cost = EXCLUDED.unit_cost, cost_currency = EXCLUDED.cost_currency, \
             updated_by = EXCLUDED.updated_by \
         RETURNING id, unit",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(ingredient)
    .bind(lot_code)
    .bind(supplier)
    .bind(line.expires_on)
    .bind(unit)
    .bind(line.order_line_id)
    .bind(factor)
    .bind(user)
    .fetch_one(&mut *tx)
    .await
    .map_err(constraint_error)?;
    if lot_unit != unit {
        return Err(conflict("/lines", "unit_mismatch"));
    }
    let movement = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO stock_movements (id, workspace_id, lot_id, kind, quantity, created_by) \
         VALUES ($1, $2, $3, 'receive', $4, $5)",
    )
    .bind(movement)
    .bind(ws)
    .bind(lot_id)
    .bind(quantity)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok((lot_id, movement))
}

fn check_receipt(body: &NewReceipt) -> ApiResult<()> {
    let mut issues = Vec::new();
    let id = body.client_receipt_id.trim();
    if id.is_empty() || id.chars().count() > 100 {
        issues.push(FieldIssue::new("/client_receipt_id", "invalid_value"));
    }
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    if body.lines.is_empty() || body.lines.len() > 200 {
        issues.push(FieldIssue::new("/lines", "out_of_range"));
    }
    let mut seen = Vec::new();
    for (i, l) in body.lines.iter().take(200).enumerate() {
        if !(rounded(l.quantity) > 0.0 && l.quantity <= 1e9) {
            issues.push(FieldIssue::new(
                format!("/lines/{i}/quantity"),
                "out_of_range",
            ));
        }
        if l.lot_code
            .as_ref()
            .is_some_and(|c| c.trim().is_empty() || c.chars().count() > 100)
        {
            issues.push(FieldIssue::new(
                format!("/lines/{i}/lot_code"),
                "invalid_value",
            ));
        }
        if seen.contains(&l.order_line_id) {
            issues.push(FieldIssue::new(
                format!("/lines/{i}/order_line_id"),
                "duplicate",
            ));
        }
        seen.push(l.order_line_id);
    }
    done(issues)
}

/// The receipt that the lines belong to.
struct Target<'a> {
    ws: Uuid,
    user: Uuid,
    order_id: Uuid,
    receipt_id: Uuid,
    order_number: &'a str,
    supplier_name: &'a str,
}

/// Quantities are stored with 4 decimals; stock moves by the stored number.
fn rounded(quantity: f64) -> f64 {
    (quantity * 10_000.0).round() / 10_000.0
}

/// One goods receipt or reversal at a time in a workspace: two receipts with the same stock
/// lots in another order would otherwise deadlock.
async fn lock_receiving(tx: &mut PgConnection, ws: Uuid) -> ApiResult<()> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1::text || ':receiving', 0))")
        .bind(ws)
        .execute(tx)
        .await?;
    Ok(())
}

/// The same `client_receipt_id` must mean the same goods.
fn same_goods(stored: &Receipt, body: &NewReceipt) -> bool {
    stored.lines.len() == body.lines.len()
        && body.lines.iter().all(|new| {
            stored.lines.iter().any(|old| {
                old.order_line_id == new.order_line_id
                    && (old.quantity - rounded(new.quantity)).abs() < 1e-6
            })
        })
}

/// Books one line: the stock of a stock item, then the receipt line.
async fn book_line(tx: &mut PgConnection, t: &Target<'_>, l: &NewReceiptLine) -> ApiResult<()> {
    let source = line_source(&mut *tx, t.order_id, l.order_line_id).await?;
    let mut stock = None;
    if let Some(ingredient) = source.ingredient_id {
        // Stock lots are in kg, l or count.
        let (unit, factor) = match source.base_unit.as_deref().unwrap_or_default() {
            "g" => ("kg", source.factor / 1000.0),
            "ml" => ("l", source.factor / 1000.0),
            unit => (unit, source.factor),
        };
        if !STOCK_UNITS.contains(&unit) || factor <= 0.0 {
            return Err(conflict("/lines", "unit_mismatch"));
        }
        let code = l.lot_code.as_ref().map_or_else(
            || format!("{}-{}", t.order_number, source.line_no),
            |c| c.trim().to_owned(),
        );
        stock = Some(
            stock_in(
                &mut *tx,
                t.ws,
                t.user,
                ingredient,
                unit,
                rounded(l.quantity) * factor,
                factor,
                l,
                &code,
                t.supplier_name,
            )
            .await?,
        );
    }
    sqlx::query(
        "INSERT INTO purchase_receipt_lines (id, workspace_id, receipt_id, order_line_id, \
             quantity, unit, lot_id, stock_movement_id, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5::float8, $6, $7, $8, $9, $9)",
    )
    .bind(Uuid::now_v7())
    .bind(t.ws)
    .bind(t.receipt_id)
    .bind(l.order_line_id)
    .bind(rounded(l.quantity))
    .bind(&source.unit)
    .bind(stock.map(|s| s.0))
    .bind(stock.map(|s| s.1))
    .bind(t.user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

fn expected_example() -> Value {
    json!([{
        "order_id": "0192f1c07a3b7000800000000000000a", "order_number": "SA-2027-00001",
        "supplier_name": "Example Malt Ltd", "status": "sent", "expected_date": "2027-01-12",
        "confirmed_date": null,
        "lines": [{"order_line_id": "0192f1c07a3b7000800000000000000b", "item_id": null,
            "description": "Pale malt", "quantity": 10.0, "received_quantity": 0.0,
            "unit": "bag"}]
    }])
}

fn receipt_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000c",
        "order_id": "0192f1c07a3b7000800000000000000a", "client_receipt_id": "ipad-1-0001",
        "warehouse_id": null, "received_at": "2027-01-12T09:00:00Z", "notes": null,
        "lines": [{"id": "0192f1c07a3b7000800000000000000d",
            "order_line_id": "0192f1c07a3b7000800000000000000b", "quantity": 6.0,
            "reversed_quantity": 0.0, "unit": "bag", "lot_id": null, "over_tolerance": false}]
    })
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/receiving/open-orders",
    tag = "trade",
    operation_id = "openorder_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "Orders that wait for goods, soonest first",
        body = Vec<ExpectedOrder>, example = json!(expected_example())))
)]
pub async fn openorder_list(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Json<Vec<ExpectedOrder>>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let mut orders: Vec<ExpectedOrder> = sqlx::query_as(
        "SELECT o.id AS order_id, o.order_number, s.legal_name AS supplier_name, o.status, \
             o.expected_date, o.confirmed_date \
         FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id \
         WHERE o.deleted_at IS NULL \
           AND o.status IN ('approved', 'sent', 'confirmed', 'partially_received') \
         ORDER BY coalesce(o.confirmed_date, o.expected_date) NULLS LAST, o.id LIMIT 500",
    )
    .fetch_all(&mut *tx)
    .await?;
    #[allow(clippy::items_after_statements)]
    #[derive(FromRow)]
    struct Row {
        order_id: Uuid,
        #[sqlx(flatten)]
        line: ExpectedLine,
    }
    let ids: Vec<Uuid> = orders.iter().map(|o| o.order_id).collect();
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT l.order_id, l.id AS order_line_id, l.item_id, \
             coalesce(i.name, l.description) AS description, l.quantity::float8 AS quantity, \
             l.received_quantity::float8 AS received_quantity, l.unit \
         FROM purchase_order_lines l LEFT JOIN purchase_items i ON i.id = l.item_id \
         WHERE l.order_id = ANY($1) AND l.deleted_at IS NULL ORDER BY l.line_no",
    )
    .bind(&ids)
    .fetch_all(&mut *tx)
    .await?;
    for row in rows {
        if let Some(o) = orders.iter_mut().find(|o| o.order_id == row.order_id) {
            o.lines.push(row.line);
        }
    }
    Ok(Json(orders))
}

/// Filter of the receipt list.
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct ReceiptFilter {
    /// Only the receipts of this order.
    pub order_id: Option<Uuid>,
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/receipts",
    tag = "trade",
    operation_id = "goodsreceipt_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"), ReceiptFilter),
    responses((status = 200, description = "Up to 100 receipts, newest first",
        body = [Receipt], example = json!([receipt_example()])))
)]
pub async fn goodsreceipt_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Query(filter): Query<ReceiptFilter>,
) -> ApiResult<Json<Vec<Receipt>>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let ids: Vec<Uuid> = sqlx::query_scalar(
        "SELECT id FROM purchase_receipts WHERE deleted_at IS NULL \
           AND ($1::uuid IS NULL OR purchase_order_id = $1) \
         ORDER BY received_at DESC, id DESC LIMIT 100",
    )
    .bind(filter.order_id)
    .fetch_all(&mut *tx)
    .await?;
    let mut rows = Vec::with_capacity(ids.len());
    for id in ids {
        rows.push(receipt(&mut tx, id).await?);
    }
    Ok(Json(rows))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/receipts",
    tag = "trade",
    operation_id = "goodsreceipt_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewReceipt,
    responses(
        (status = 201, description = "The booked receipt", body = Receipt,
            example = json!(receipt_example())),
        (status = 200, description = "This `client_receipt_id` was booked before",
            body = Receipt, example = json!(receipt_example()))
    )
)]
pub async fn goodsreceipt_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewReceipt>,
) -> ApiResult<Response> {
    ctx.require(MOVE_PERMISSION)?;
    ctx.require(READ_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_receipt(&body)?;
    let user = ctx.identity.user_id;
    let client_id = body.client_receipt_id.trim();
    let mut tx = ctx.begin(&state.db).await?;
    lock_receiving(&mut tx, ws).await?;
    // The order row serialises receipts of one order, so the check of the client id holds.
    let found: Option<(String, Uuid, Option<Uuid>, String, String)> = sqlx::query_as(
        "SELECT o.status, o.supplier_id, o.warehouse_id, o.order_number, s.legal_name \
         FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id \
         WHERE o.id = $1 AND o.deleted_at IS NULL FOR UPDATE OF o",
    )
    .bind(body.order_id)
    .fetch_optional(&mut *tx)
    .await?;
    let (status, supplier_id, order_warehouse, order_number, supplier_name) =
        found.ok_or_else(|| issue("/order_id", "reference_not_found"))?;
    let earlier: Option<(Uuid, Option<Uuid>)> = sqlx::query_as(
        "SELECT id, purchase_order_id FROM purchase_receipts WHERE client_receipt_id = $1",
    )
    .bind(client_id)
    .fetch_optional(&mut *tx)
    .await?;
    if let Some((id, order)) = earlier {
        if order != Some(body.order_id) {
            return Err(conflict("/client_receipt_id", "duplicate"));
        }
        let row = receipt(&mut tx, id).await?;
        if !same_goods(&row, &body) {
            return Err(conflict("/client_receipt_id", "different_content"));
        }
        return Ok((StatusCode::OK, Json(row)).into_response());
    }
    if !matches!(
        status.as_str(),
        "approved" | "sent" | "confirmed" | "partially_received" | "received"
    ) {
        return Err(conflict("/order_id", "not_open_for_receipts"));
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO purchase_receipts (id, workspace_id, supplier_id, purchase_order_id, \
             warehouse_id, client_receipt_id, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)",
    )
    .bind(id)
    .bind(ws)
    .bind(supplier_id)
    .bind(body.order_id)
    .bind(body.warehouse_id.or(order_warehouse))
    .bind(client_id)
    .bind(&body.notes)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/client_receipt_id", "duplicate"),
        _ => constraint_error(e),
    })?;
    let target = Target {
        ws,
        user,
        order_id: body.order_id,
        receipt_id: id,
        order_number: &order_number,
        supplier_name: &supplier_name,
    };
    for l in &body.lines {
        book_line(&mut tx, &target, l).await?;
    }
    update_order(&mut tx, user, body.order_id).await?;
    let row = receipt(&mut tx, id).await?;
    audit(&mut tx, &ctx, ws, "goods_receipt", id, None, &row).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(row)).into_response())
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/receipts/{id}",
    tag = "trade",
    operation_id = "goodsreceipt_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Receipt")
    ),
    responses((status = 200, description = "The receipt", body = Receipt,
        example = json!(receipt_example())))
)]
pub async fn goodsreceipt_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Receipt>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    Ok(Json(receipt(&mut tx, id).await?))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/receipts/{id}/reversals",
    tag = "trade",
    operation_id = "goodsreceipt_reverse",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Receipt")
    ),
    request_body = NewReversal,
    responses((status = 200, description = "The receipt after the reversal", body = Receipt,
        example = json!(receipt_example())))
)]
pub async fn goodsreceipt_reverse(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewReversal>,
) -> ApiResult<Json<Receipt>> {
    ctx.require(MOVE_PERMISSION)?;
    ctx.require(READ_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut issues = Vec::new();
    let quantity_back = rounded(body.quantity);
    if !(quantity_back > 0.0 && quantity_back <= 1e9) {
        issues.push(FieldIssue::new("/quantity", "out_of_range"));
    }
    let reason = body.reason.trim();
    if reason.is_empty() || reason.chars().count() > 500 {
        issues.push(FieldIssue::new("/reason", "required"));
    }
    done(issues)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    lock_receiving(&mut tx, ws).await?;
    let before = receipt(&mut tx, id).await?;
    // Same lock order as a receipt: the order first.
    sqlx::query("SELECT id FROM purchase_orders WHERE id = $1 FOR UPDATE")
        .bind(before.order_id)
        .execute(&mut *tx)
        .await?;
    let line: Option<(Option<Uuid>, f64)> = sqlx::query_as(
        "SELECT l.lot_id, coalesce(m.quantity / l.quantity::float8, 0) \
         FROM purchase_receipt_lines l LEFT JOIN stock_movements m ON m.id = l.stock_movement_id \
         WHERE l.id = $1 AND l.receipt_id = $2 AND l.deleted_at IS NULL",
    )
    .bind(body.receipt_line_id)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?;
    let (lot_id, factor) = line.ok_or_else(|| issue("/receipt_line_id", "reference_not_found"))?;
    let mut movement = None;
    if let Some(lot) = lot_id {
        // `factor`: stock units of one order unit, as booked by the receipt.
        let quantity = quantity_back * factor;
        let on_hand: f64 =
            sqlx::query_scalar("SELECT quantity FROM stock_lots WHERE id = $1 FOR UPDATE")
                .bind(lot)
                .fetch_one(&mut *tx)
                .await?;
        if on_hand + 1e-9 < quantity {
            return Err(conflict("/quantity", "insufficient_stock"));
        }
        let movement_id = Uuid::now_v7();
        sqlx::query(
            "INSERT INTO stock_movements (id, workspace_id, lot_id, kind, quantity, reason, \
                 created_by) VALUES ($1, $2, $3, 'adjust', $4, $5, $6)",
        )
        .bind(movement_id)
        .bind(ws)
        .bind(lot)
        .bind(-quantity)
        .bind(reason)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
        movement = Some(movement_id);
    }
    sqlx::query(
        "INSERT INTO purchase_receipt_reversals (id, workspace_id, receipt_id, receipt_line_id, \
             quantity, stock_movement_id, reason, created_by) \
         VALUES ($1, $2, $3, $4, $5::float8, $6, $7, $8)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(id)
    .bind(body.receipt_line_id)
    .bind(quantity_back)
    .bind(movement)
    .bind(reason)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23000") => conflict("/quantity", "exceeds_received"),
        _ => constraint_error(e),
    })?;
    update_order(&mut tx, user, before.order_id).await?;
    let row = receipt(&mut tx, id).await?;
    audit(&mut tx, &ctx, ws, "goods_receipt", id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(Json(row))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(
                &format!("{WS}/receipts"),
                get(goodsreceipt_list).post(goodsreceipt_create),
            )
            .route(
                &format!("{WS}/receipts/{{id}}/reversals"),
                post(goodsreceipt_reverse),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/receiving/open-orders"), get(openorder_list))
        .route(&format!("{WS}/receipts/{{id}}"), get(goodsreceipt_get));
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ};

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("openorder_list", Some("purchasing.view"), None, READ),
        file_op("goodsreceipt_list", Some("purchasing.view"), None, READ),
        file_op("goodsreceipt_create", Some("stock.move"), None, CREATE),
        file_op("goodsreceipt_get", Some("purchasing.view"), None, READ),
        file_op("goodsreceipt_reverse", Some("stock.move"), None, CREATE),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        openorder_list,
        goodsreceipt_list,
        goodsreceipt_create,
        goodsreceipt_get,
        goodsreceipt_reverse
    ),
    components(schemas(
        ExpectedOrder,
        ExpectedLine,
        NewReceipt,
        NewReceiptLine,
        Receipt,
        ReceiptLine,
        NewReversal
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "receiving",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
