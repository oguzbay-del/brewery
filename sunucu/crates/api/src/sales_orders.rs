//! Sales orders (PS7, #2269, migration 0301): draft, submit, approval, stock reservation,
//! revision, cancellation, closing and repeat. Picking, shipping and delivery are in
//! `shipments.rs`.
//!
//! Prices: the server takes the price from the price lists of the customer on the day of the
//! draft. A person may type another price or a discount, but the order then needs an approval when
//! the net price goes under the list price less the discount limit of the list. The submit step
//! reads the lists again, so an old draft does not keep an old limit. An order that brings the
//! customer over its keg limit needs an approval too.
//!
//! Stock: an approved order holds packages of sellable lots, first the lot that expires first.
//! Row locks always go in this order: order, customer, lots by id, reservations.
//!
//! Who sees what (scope v2, section 7): field sales uses only the orders of its own customers. A
//! role without `sales.manage` sees no price, total, reason or note. A driver sees orders only
//! through a stop.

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
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    customers::{
        MANAGE_PERMISSION, OFFICE_PERMISSION, audit_masked, one_of, own_only, require_customer,
        require_manage, require_view,
    },
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue, MergePatch},
    library::{created_response, id_cursor, issue, not_found, paging, workspace},
    pagination::{ListParams, Page},
    price_lists::{LinePrice, line_prices},
    purchase_orders::{next_number, reason_of},
    recipe_org::conflict,
    trade_master::{amount, constraint_error, done, optional, patched, text},
};

const MAX_LINES: usize = 200;
const STATUSES: &[&str] = &[
    "draft",
    "pending_approval",
    "approved",
    "picking",
    "loaded",
    "in_transit",
    "partially_delivered",
    "delivered",
    "closed",
    "rejected",
    "cancelled",
];
const SHORTAGES: &[&str] = &["refuse", "partial", "backorder"];
const KINDS: &[&str] = &["sale", "free", "sample"];

/// Names and free text of an order; the audit chain says only that they changed.
const PERSONAL: &[&str] = &[
    "customer_name",
    "delivery_point_name",
    "notes",
    "rejection_reason",
    "cancel_reason",
    "close_reason",
];

// --- representations ---------------------------------------------------------------------

/// A line of a sales order.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct SalesOrderLine {
    /// Identifier.
    pub id: Uuid,
    /// Position, from 1.
    pub line_no: i32,
    /// Finished product.
    pub product_id: Uuid,
    /// Name of the product.
    pub product_name: String,
    /// Ordered packages.
    pub quantity: i32,
    /// `sale`, `free` or `sample`.
    pub kind: String,
    /// Why the line is free of charge.
    pub free_reason: Option<String>,
    /// The price list of `list_price`.
    pub price_list_id: Option<Uuid>,
    /// Price of the customer in the price lists; `null` without a valid price.
    pub list_price: Option<f64>,
    /// Price of one package.
    pub unit_price: Option<f64>,
    /// Discount in percent.
    pub discount_pct: Option<f64>,
    /// Tax rate in percent.
    pub tax_rate: Option<f64>,
    /// Quantity times price, after the discount.
    pub line_subtotal: Option<f64>,
    /// Tax of the line.
    pub line_tax: Option<f64>,
    /// Subtotal and tax.
    pub line_total: Option<f64>,
    /// Deposit of one package in the currency of the order.
    pub deposit_amount: Option<f64>,
    /// Packages that the order holds in stock.
    pub reserved_quantity: i64,
    /// Delivered packages.
    pub delivered_quantity: i32,
    /// Packages that are not delivered.
    pub remaining_quantity: i32,
    /// Free packages of the product that do not expire before the delivery. Only in the answer
    /// for one order that is not complete; `null` in a list.
    pub available_quantity: Option<i64>,
}

/// A line in the body of an order.
#[derive(Debug, Clone, Deserialize, Serialize, ToSchema)]
pub struct NewSalesOrderLine {
    /// Active finished product.
    pub product_id: Uuid,
    /// 1 to 1,000,000 packages.
    pub quantity: i32,
    /// `sale` (default), `free` or `sample`. The last two cost nothing.
    #[serde(default = "sale")]
    pub kind: String,
    /// Necessary for `free` and `sample`, 1 to 500 characters.
    pub free_reason: Option<String>,
    /// Default: the price of the customer in the price lists. Necessary without a valid price; the
    /// order then needs an approval.
    pub unit_price: Option<f64>,
    /// 0 to 100. A net price under the limit of the price list needs an approval.
    #[serde(default)]
    pub discount_pct: f64,
    /// 0 to 100.
    #[serde(default)]
    pub tax_rate: f64,
}

fn sale() -> String {
    "sale".to_owned()
}

/// A sales order. A role without `sales.manage` gets `null` or an empty list in the price, total,
/// reason and note fields.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct SalesOrder {
    /// Identifier.
    pub id: Uuid,
    /// `SS-YYYY-NNNNN`.
    pub order_number: String,
    /// Customer.
    pub customer_id: Uuid,
    /// Name of the customer.
    pub customer_name: String,
    /// Delivery point of the customer.
    pub delivery_point_id: Option<Uuid>,
    /// Name of the delivery point.
    pub delivery_point_name: Option<String>,
    /// Day of the first draft.
    pub order_date: NaiveDate,
    /// Wanted delivery date.
    pub requested_date: Option<NaiveDate>,
    /// ISO currency of the prices.
    pub currency: String,
    /// `draft`, `pending_approval`, `approved`, `picking`, `loaded`, `in_transit`,
    /// `partially_delivered`, `delivered`, `closed`, `rejected` or `cancelled`.
    pub status: String,
    /// What happens when the stock is not sufficient: `refuse`, `partial` or `backorder`.
    pub on_shortage: String,
    /// Why the order needs an approval: `customer_blocked`, `discount_over_limit` or
    /// `no_list_price`. Empty before the submit step and when no approval is necessary.
    pub approval_reasons: Vec<String>,
    /// What a person must check: `licence_missing`.
    pub warnings: Vec<String>,
    /// Who approved.
    pub approved_by: Option<Uuid>,
    /// When.
    pub approved_at: Option<DateTime<Utc>>,
    /// Why the order was rejected.
    pub rejection_reason: Option<String>,
    /// Why the order was cancelled.
    pub cancel_reason: Option<String>,
    /// Why the order was closed before all packages were delivered.
    pub close_reason: Option<String>,
    /// Number of the revision, from 1.
    pub revision: i32,
    /// Sum of the lines before tax.
    pub subtotal: Option<f64>,
    /// Sum of the discounts.
    pub discount_total: Option<f64>,
    /// Sum of the tax.
    pub tax_total: Option<f64>,
    /// Subtotal and tax.
    pub total_amount: Option<f64>,
    /// Sum of the deposits. Not a part of the total.
    pub deposit_total: Option<f64>,
    /// Notes.
    pub notes: Option<String>,
    /// Who made the draft.
    pub created_by: Option<Uuid>,
    /// Version (`ETag`).
    pub version: i64,
    /// Lines.
    #[sqlx(skip)]
    pub lines: Vec<SalesOrderLine>,
}

/// Body of a new sales order.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewSalesOrder {
    /// Customer. Field sales: only an own customer.
    pub customer_id: Uuid,
    /// Active delivery point of the customer.
    pub delivery_point_id: Option<Uuid>,
    /// Not before today.
    pub requested_date: Option<NaiveDate>,
    /// The currency of the price lists. Necessary only when no product has a list price.
    pub currency: Option<String>,
    /// `refuse` (default): no approval without the full stock. `partial`: ship what is there, at
    /// least one package. `backorder`: hold what is there, the rest waits.
    #[serde(default = "refuse")]
    pub on_shortage: String,
    /// Up to 2000 characters.
    pub notes: Option<String>,
    /// 1 to 200 lines.
    pub lines: Vec<NewSalesOrderLine>,
}

fn refuse() -> String {
    "refuse".to_owned()
}

const FIELDS: &[&str] = &[
    "customer_id",
    "delivery_point_id",
    "requested_date",
    "currency",
    "on_shortage",
    "notes",
    "lines",
];

/// Body of a repeated order or of an order from a template.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct SalesOrderCopy {
    /// Not before today.
    pub requested_date: Option<NaiveDate>,
    /// Active delivery point of the customer.
    pub delivery_point_id: Option<Uuid>,
}

/// A step of the order that the seller takes.
#[derive(Debug, Deserialize, ToSchema)]
pub struct SalesOrderStep {
    /// `submit`, `reserve` (hold stock for the open packages of an approved or partially delivered
    /// order), `revise` (back to a draft; the old version is kept and the stock is free again),
    /// `cancel` or `close` (a delivered order, or a partially delivered one that gets no more).
    pub action: String,
    /// Necessary for `cancel`, for `revise` and to close an order with open packages, 1 to 500
    /// characters.
    pub reason: Option<String>,
}

/// The decision of an approver.
#[derive(Debug, Deserialize, ToSchema)]
pub struct SalesOrderDecision {
    /// `approve` or `reject`.
    pub decision: String,
    /// Necessary for `reject`, and to approve an own order when nobody else can approve.
    pub reason: Option<String>,
}

/// Filter of the order list.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct SalesOrderFilter {
    /// Text in the number or the name of the customer (case blind).
    pub q: Option<String>,
    /// Only this status.
    pub status: Option<String>,
    /// Only this customer.
    pub customer_id: Option<Uuid>,
    /// Wanted on or after this day.
    pub requested_from: Option<NaiveDate>,
    /// Wanted on or before this day.
    pub requested_until: Option<NaiveDate>,
}

// --- reads -------------------------------------------------------------------------------

/// `$1` is [`own_only`].
const SELECT: &str = "SELECT o.id, o.order_number, o.customer_id, c.legal_name AS customer_name, \
     o.delivery_point_id, d.name AS delivery_point_name, o.order_date, o.requested_date, \
     o.currency::text AS currency, o.status, o.on_shortage, o.approval_reasons, \
     CASE WHEN c.alcohol_licence_no IS NULL THEN ARRAY['licence_missing'] \
         ELSE ARRAY[]::text[] END AS warnings, \
     o.approved_by, o.approved_at, o.rejection_reason, o.cancel_reason, o.close_reason, o.revision, \
     o.subtotal::float8 AS subtotal, o.discount_total::float8 AS discount_total, \
     o.tax_total::float8 AS tax_total, o.total_amount::float8 AS total_amount, \
     o.deposit_total::float8 AS deposit_total, o.notes, o.created_by, o.version \
     FROM sales_orders o JOIN customers c ON c.id = o.customer_id \
     LEFT JOIN customer_delivery_points d ON d.id = o.delivery_point_id \
     WHERE o.deleted_at IS NULL AND ($1::uuid IS NULL OR c.sales_rep_id = $1)";

/// Packages of the lot `g` that no order holds.
const FREE: &str = "(g.quantity - coalesce((SELECT sum(r.quantity) \
     FROM sales_order_reservations r WHERE r.lot_id = g.id AND r.status = 'active'), 0))::bigint";
/// A lot `g` that an order for the day `$2` can use.
const USABLE: &str = "g.deleted_at IS NULL AND g.status = 'sellable' AND g.quantity > 0 \
     AND (g.expires_on IS NULL OR g.expires_on >= $2)";

async fn lines_of(tx: &mut PgConnection, orders: &mut [SalesOrder]) -> ApiResult<()> {
    #[derive(FromRow)]
    struct Row {
        order_id: Uuid,
        #[sqlx(flatten)]
        line: SalesOrderLine,
    }
    let ids: Vec<Uuid> = orders.iter().map(|o| o.id).collect();
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT l.order_id, l.id, l.line_no, l.product_id, p.name AS product_name, l.quantity, \
             l.kind, l.free_reason, l.price_list_id, l.list_price::float8 AS list_price, \
             l.unit_price::float8 AS unit_price, l.discount_pct::float8 AS discount_pct, \
             l.tax_rate::float8 AS tax_rate, l.line_subtotal::float8 AS line_subtotal, \
             l.line_tax::float8 AS line_tax, l.line_total::float8 AS line_total, \
             l.deposit_amount::float8 AS deposit_amount, \
             coalesce((SELECT sum(r.quantity) FROM sales_order_reservations r \
                 WHERE r.order_line_id = l.id AND r.status = 'active'), 0)::bigint \
                 AS reserved_quantity, \
             l.delivered_quantity, l.quantity - l.delivered_quantity AS remaining_quantity, \
             NULL::bigint AS available_quantity \
         FROM sales_order_lines l JOIN finished_products p ON p.id = l.product_id \
         WHERE l.order_id = ANY($1) AND l.deleted_at IS NULL ORDER BY l.line_no",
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

pub(crate) async fn order(
    tx: &mut PgConnection,
    own: Option<Uuid>,
    id: Uuid,
    lock: bool,
) -> ApiResult<SalesOrder> {
    let sql = sqlx::AssertSqlSafe(format!(
        "{SELECT} AND o.id = $2{}",
        if lock { " FOR UPDATE OF o" } else { "" }
    ));
    let mut row: SalesOrder = sqlx::query_as(sql)
        .bind(own)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    lines_of(tx, std::slice::from_mut(&mut row)).await?;
    Ok(row)
}

/// The order for an answer: with the free stock of its products while it can still use it.
async fn answer(tx: &mut PgConnection, id: Uuid) -> ApiResult<SalesOrder> {
    let mut row = order(tx, None, id, false).await?;
    if matches!(
        row.status.as_str(),
        "draft" | "pending_approval" | "approved" | "rejected" | "partially_delivered"
    ) {
        let products: Vec<Uuid> = row.lines.iter().map(|l| l.product_id).collect();
        let sql = sqlx::AssertSqlSafe(format!(
            "SELECT g.finished_product_id, sum({FREE})::bigint FROM finished_goods_lots g \
             WHERE g.finished_product_id = ANY($1) AND {USABLE} GROUP BY g.finished_product_id"
        ));
        let free: Vec<(Uuid, i64)> = sqlx::query_as(sql)
            .bind(products)
            .bind(row.delivery_day())
            .fetch_all(tx)
            .await?;
        for line in &mut row.lines {
            let found = free.iter().find(|(p, _)| *p == line.product_id);
            line.available_quantity = Some(found.map_or(0, |(_, n)| *n));
        }
    }
    Ok(row)
}

impl SalesOrder {
    /// The first day on which the order can be delivered.
    fn delivery_day(&self) -> NaiveDate {
        let today = Utc::now().date_naive();
        self.requested_date.map_or(today, |d| d.max(today))
    }

    /// Removes what a role without `sales.manage` must not see.
    fn hide_prices(&mut self) {
        self.approval_reasons.clear();
        self.warnings.clear();
        self.rejection_reason = None;
        self.cancel_reason = None;
        self.close_reason = None;
        self.subtotal = None;
        self.discount_total = None;
        self.tax_total = None;
        self.total_amount = None;
        self.deposit_total = None;
        self.notes = None;
        for l in &mut self.lines {
            l.free_reason = None;
            l.price_list_id = None;
            l.list_price = None;
            l.unit_price = None;
            l.discount_pct = None;
            l.tax_rate = None;
            l.line_subtotal = None;
            l.line_tax = None;
            l.line_total = None;
            l.deposit_amount = None;
        }
    }

    /// The order for the audit chain: the free text of a line only as "changed".
    fn audit_value(&self) -> Value {
        let mut value = json!(self);
        if let Some(lines) = value["lines"].as_array_mut() {
            for line in lines {
                if !line["free_reason"].is_null() {
                    line["free_reason"] = db::changed_field();
                }
            }
        }
        value
    }
}

async fn audit_order(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    before: Option<&SalesOrder>,
    after: &SalesOrder,
) -> ApiResult<()> {
    let old = before.map(SalesOrder::audit_value);
    let new = after.audit_value();
    let kind = ("sales_order", PERSONAL);
    audit_masked(tx, ctx, (ws, after.id), kind, old.as_ref(), &new).await
}

// --- draft -------------------------------------------------------------------------------

fn check_order(body: &NewSalesOrder) -> ApiResult<()> {
    let mut issues = Vec::new();
    if body
        .currency
        .as_ref()
        .is_some_and(|c| c.len() != 3 || !c.bytes().all(|b| b.is_ascii_uppercase()))
    {
        issues.push(FieldIssue::new("/currency", "invalid_value"));
    }
    if !SHORTAGES.contains(&body.on_shortage.as_str()) {
        issues.push(FieldIssue::new("/on_shortage", "invalid_value"));
    }
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    if body.lines.is_empty() || body.lines.len() > MAX_LINES {
        issues.push(FieldIssue::new("/lines", "out_of_range"));
    }
    for (i, l) in body.lines.iter().take(MAX_LINES).enumerate() {
        let at = |field: &str| format!("/lines/{i}/{field}");
        if !(1..=1_000_000).contains(&l.quantity) {
            issues.push(FieldIssue::new(at("quantity"), "out_of_range"));
        }
        if !KINDS.contains(&l.kind.as_str()) {
            issues.push(FieldIssue::new(at("kind"), "invalid_value"));
        } else if l.kind != "sale" {
            let reason = l.free_reason.as_deref().unwrap_or_default();
            text(&mut issues, &at("free_reason"), reason, 500);
        }
        if let Some(price) = l.unit_price {
            amount(&mut issues, &at("unit_price"), price);
        }
        for (field, value) in [("discount_pct", l.discount_pct), ("tax_rate", l.tax_rate)] {
            if !(0.0..=100.0).contains(&value) {
                issues.push(FieldIssue::new(at(field), "out_of_range"));
            }
        }
    }
    done(issues)
}

/// `today` is the day of the workspace, in its time zone.
fn check_requested(day: Option<NaiveDate>, today: NaiveDate) -> ApiResult<()> {
    if day.is_some_and(|d| d < today) {
        return Err(issue("/requested_date", "out_of_range"));
    }
    Ok(())
}

/// 422 for a customer that does not exist or that the caller must not see.
async fn check_reference(tx: &mut PgConnection, ctx: &RequestContext, id: Uuid) -> ApiResult<()> {
    require_customer(tx, ctx, id).await.map_err(|e| {
        if e.code() == ErrorCode::NotFound {
            issue("/customer_id", "reference_not_found")
        } else {
            e
        }
    })
}

async fn check_point(tx: &mut PgConnection, customer: Uuid, point: Option<Uuid>) -> ApiResult<()> {
    let Some(point) = point else { return Ok(()) };
    let found: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM customer_delivery_points \
         WHERE id = $1 AND customer_id = $2 AND active AND deleted_at IS NULL)",
    )
    .bind(point)
    .bind(customer)
    .fetch_one(tx)
    .await?;
    if found {
        Ok(())
    } else {
        Err(issue("/delivery_point_id", "reference_not_found"))
    }
}

/// What the server adds to the typed lines.
struct Terms {
    /// List price of each line.
    prices: Vec<Option<LinePrice>>,
    /// Deposit of one package of each line.
    deposits: Vec<Option<f64>>,
    /// The one currency of the order.
    currency: String,
}

/// Reads the products and the price lists. The products must be active, with their prices and
/// deposits in one currency.
async fn price_lines(
    tx: &mut PgConnection,
    body: &NewSalesOrder,
    fallback: Option<&str>,
) -> ApiResult<Terms> {
    let wanted: Vec<(Uuid, i32)> = body
        .lines
        .iter()
        .map(|l| (l.product_id, l.quantity))
        .collect();
    let ids: Vec<Uuid> = body.lines.iter().map(|l| l.product_id).collect();
    let cards: Vec<(Uuid, Option<f64>, Option<String>)> = sqlx::query_as(
        "SELECT id, deposit_amount::float8, deposit_currency::text FROM finished_products \
         WHERE id = ANY($1) AND active AND deleted_at IS NULL",
    )
    .bind(&ids)
    .fetch_all(&mut *tx)
    .await?;
    let mut deposits = Vec::with_capacity(ids.len());
    for (i, id) in ids.iter().enumerate() {
        let card = cards.iter().find(|(card, ..)| card == id);
        let (_, deposit, unit) =
            card.ok_or_else(|| issue(&format!("/lines/{i}/product_id"), "reference_not_found"))?;
        deposits.push((*deposit, unit.as_deref()));
    }
    let prices = line_prices(tx, body.customer_id, &wanted).await?;
    let listed = prices.iter().flatten().next().map(|p| p.currency.clone());
    let other = prices.iter().position(|p| {
        p.as_ref()
            .is_some_and(|p| Some(&p.currency) != listed.as_ref())
    });
    if let Some(i) = other {
        return Err(issue(
            &format!("/lines/{i}/product_id"),
            "currency_mismatch",
        ));
    }
    let currency = match (listed, &body.currency) {
        (Some(listed), Some(typed)) if listed != *typed => {
            return Err(issue("/currency", "currency_mismatch"));
        }
        (Some(currency), _) => currency,
        (None, typed) => typed
            .clone()
            .or_else(|| fallback.map(str::to_owned))
            .ok_or_else(|| issue("/currency", "required"))?,
    };
    let other = deposits
        .iter()
        .position(|(_, unit)| unit.is_some_and(|u| u != currency));
    if let Some(i) = other {
        return Err(issue(
            &format!("/lines/{i}/product_id"),
            "deposit_currency_mismatch",
        ));
    }
    Ok(Terms {
        prices,
        deposits: deposits.into_iter().map(|(deposit, _)| deposit).collect(),
        currency,
    })
}

/// Replaces the lines of an order and computes its totals.
async fn set_lines(
    tx: &mut PgConnection,
    (ws, user, id): (Uuid, Uuid, Uuid),
    lines: &[NewSalesOrderLine],
    terms: &Terms,
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE sales_order_lines SET deleted_at = now(), updated_by = $2 \
         WHERE order_id = $1 AND deleted_at IS NULL",
    )
    .bind(id)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    for (i, ((l, list), deposit)) in lines
        .iter()
        .zip(&terms.prices)
        .zip(&terms.deposits)
        .enumerate()
    {
        let sold = l.kind == "sale";
        let (price, discount) = if sold {
            let price = l
                .unit_price
                .or_else(|| list.as_ref().map(|p| p.unit_price))
                .ok_or_else(|| issue(&format!("/lines/{i}/unit_price"), "required"))?;
            (price, l.discount_pct)
        } else {
            (0.0, 0.0)
        };
        let net: bool = sqlx::query_scalar(
            "INSERT INTO sales_order_lines (id, workspace_id, order_id, line_no, product_id, \
                 quantity, kind, free_reason, price_list_id, list_price, max_discount_pct, \
                 deposit_amount, unit_price, discount_pct, tax_rate, line_subtotal, line_tax, \
                 line_total, created_by, updated_by) \
             SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::float8, $11::float8, $12::float8, \
                 p, d, t, net, round(net * t / 100, 4), net + round(net * t / 100, 4), $16, $16 \
             FROM (SELECT p, d, t, round($6 * p * (100 - d) / 100, 4) AS net \
                   FROM (SELECT round($13::float8::numeric, 4) AS p, \
                                round($14::float8::numeric, 2) AS d, \
                                round($15::float8::numeric, 2) AS t) v) n \
             RETURNING line_subtotal > 0",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(id)
        .bind(i32::try_from(i + 1).unwrap_or(i32::MAX))
        .bind(l.product_id)
        .bind(l.quantity)
        .bind(&l.kind)
        .bind(if sold {
            None
        } else {
            l.free_reason.as_deref().map(str::trim)
        })
        .bind(list.as_ref().map(|p| p.price_list_id))
        .bind(list.as_ref().map(|p| p.unit_price))
        .bind(list.as_ref().map(|p| p.max_discount_pct))
        .bind(deposit)
        .bind(price)
        .bind(discount)
        .bind(l.tax_rate)
        .bind(user)
        .fetch_one(&mut *tx)
        .await
        .map_err(constraint_error)?;
        // A line that costs nothing says why.
        if sold && !net {
            return Err(issue(&format!("/lines/{i}/kind"), "free_line"));
        }
    }
    sqlx::query(
        "UPDATE sales_orders SET subtotal = s.net, discount_total = s.gross - s.net, \
             tax_total = s.tax, total_amount = s.net + s.tax, deposit_total = s.deposit, \
             updated_by = $2 \
         FROM (SELECT coalesce(sum(line_subtotal), 0) AS net, coalesce(sum(line_tax), 0) AS tax, \
                   coalesce(sum(round(quantity * unit_price, 4)), 0) AS gross, \
                   coalesce(sum(quantity * deposit_amount), 0) AS deposit \
               FROM sales_order_lines WHERE order_id = $1 AND deleted_at IS NULL) s \
         WHERE id = $1",
    )
    .bind(id)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

/// Checks and saves a new draft.
pub(crate) async fn insert_order(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    body: &NewSalesOrder,
) -> ApiResult<SalesOrder> {
    check_order(body)?;
    let today = crate::tank_plan::today(tx, ws).await?;
    check_requested(body.requested_date, today)?;
    check_reference(tx, ctx, body.customer_id).await?;
    check_point(tx, body.customer_id, body.delivery_point_id).await?;
    let terms = price_lines(tx, body, None).await?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let number = next_number(tx, ws, ("sales_order", "SS"), today).await?;
    sqlx::query(
        "INSERT INTO sales_orders (id, workspace_id, order_number, customer_id, \
             delivery_point_id, order_date, requested_date, currency, on_shortage, notes, \
             created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)",
    )
    .bind(id)
    .bind(ws)
    .bind(number)
    .bind(body.customer_id)
    .bind(body.delivery_point_id)
    .bind(today)
    .bind(body.requested_date)
    .bind(&terms.currency)
    .bind(&body.on_shortage)
    .bind(&body.notes)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    set_lines(tx, (ws, user, id), &body.lines, &terms).await?;
    let row = answer(tx, id).await?;
    audit_order(tx, ctx, ws, None, &row).await?;
    Ok(row)
}

pub(crate) fn order_created(ws: Uuid, row: &SalesOrder) -> Response {
    created_response(
        &format!("/v1/workspaces/{ws}/trade/sales-orders/{}", row.id),
        row.version,
        row,
    )
}

// --- approval ----------------------------------------------------------------------------

/// Checks the customer and keeps it as it is until the end of the transaction. `true` for a
/// blocked customer, whose order needs an approval.
async fn check_customer(tx: &mut PgConnection, order: &SalesOrder) -> ApiResult<bool> {
    let (status, licence_ends): (String, Option<NaiveDate>) = sqlx::query_as(
        "SELECT status, alcohol_licence_expires_on FROM customers WHERE id = $1 FOR SHARE",
    )
    .bind(order.customer_id)
    .fetch_one(tx)
    .await?;
    if matches!(status.as_str(), "candidate" | "passive") {
        return Err(conflict("/customer_id", "customer_not_active"));
    }
    if licence_ends.is_some_and(|d| d < order.delivery_day()) {
        return Err(conflict("/customer_id", "licence_expired"));
    }
    Ok(status == "blocked")
}

/// Checks that goods can still go to the customer: an order that was approved before the customer
/// was blocked gets no more stock.
pub(crate) async fn require_deliverable(
    tx: &mut PgConnection,
    order: &SalesOrder,
) -> ApiResult<()> {
    let approved = order
        .approval_reasons
        .iter()
        .any(|r| r == "customer_blocked");
    if check_customer(tx, order).await? && !approved {
        return Err(conflict("/customer_id", "customer_blocked"));
    }
    Ok(())
}

/// Moves a locked order to the status that its shipment gives it.
pub(crate) async fn set_shipment_status(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    before: &SalesOrder,
    status: &str,
) -> ApiResult<()> {
    let ws = workspace(ctx)?;
    sqlx::query("UPDATE sales_orders SET status = $2, updated_by = $3 WHERE id = $1")
        .bind(before.id)
        .bind(status)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    let after = order(tx, None, before.id, false).await?;
    audit_order(tx, ctx, ws, Some(before), &after).await
}

/// Whether the order is on a shipment that is not closed. The caller has locked the order.
pub(crate) async fn on_shipment(tx: &mut PgConnection, order: Uuid) -> ApiResult<bool> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM shipment_stops WHERE order_id = $1 AND open)",
    )
    .bind(order)
    .fetch_one(tx)
    .await?)
}

/// Whether the kegs at the customer, the open kegs of its other orders and this order are more than
/// the keg limit of the customer.
async fn over_keg_limit(tx: &mut PgConnection, order: &SalesOrder) -> ApiResult<bool> {
    Ok(sqlx::query_scalar(
        "SELECT coalesce(k.wanted > 0 AND k.wanted + k.open + (SELECT count(*) \
             FROM customer_container_positions p WHERE p.customer_id = c.id \
               AND p.status = 'with_customer') > c.keg_limit, false) \
         FROM customers c CROSS JOIN LATERAL (SELECT \
             coalesce(sum(l.quantity - l.delivered_quantity) FILTER (WHERE o.id = $2), 0) AS wanted, \
             coalesce(sum(l.quantity - l.delivered_quantity) FILTER (WHERE o.id <> $2 \
                 AND o.status IN ('approved', 'picking', 'loaded', 'in_transit', \
                     'partially_delivered')), 0) AS open \
             FROM sales_orders o JOIN sales_order_lines l ON l.order_id = o.id \
             JOIN finished_products f ON f.id = l.product_id \
             JOIN package_types t ON t.id = f.package_type_id \
             WHERE o.customer_id = c.id AND o.deleted_at IS NULL AND l.deleted_at IS NULL \
               AND t.kind IN ('keg', 'cask')) k WHERE c.id = $1",
    )
    .bind(order.customer_id)
    .bind(order.id)
    .fetch_one(tx)
    .await?)
}

/// Reads the price lists again and says why the order needs an approval.
async fn approval_reasons(
    tx: &mut PgConnection,
    order: &SalesOrder,
    blocked: bool,
) -> ApiResult<Vec<&'static str>> {
    let wanted: Vec<(Uuid, i32)> = order
        .lines
        .iter()
        .map(|l| (l.product_id, l.quantity))
        .collect();
    let prices = line_prices(tx, order.customer_id, &wanted).await?;
    for (line, list) in order.lines.iter().zip(prices) {
        let list = list.filter(|p| p.currency == order.currency);
        sqlx::query(
            "UPDATE sales_order_lines SET price_list_id = $2, list_price = $3::float8, \
                 max_discount_pct = $4::float8 WHERE id = $1",
        )
        .bind(line.id)
        .bind(list.as_ref().map(|p| p.price_list_id))
        .bind(list.as_ref().map(|p| p.unit_price))
        .bind(list.as_ref().map(|p| p.max_discount_pct))
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    let (unlisted, too_low): (bool, bool) = sqlx::query_as(
        "SELECT coalesce(bool_or(list_price IS NULL), false), \
             coalesce(bool_or(unit_price * (100 - discount_pct) \
                 < list_price * (100 - max_discount_pct)), false) \
         FROM sales_order_lines WHERE order_id = $1 AND deleted_at IS NULL",
    )
    .bind(order.id)
    .fetch_one(&mut *tx)
    .await?;
    let over_kegs = over_keg_limit(tx, order).await?;
    Ok([
        (blocked, "customer_blocked"),
        (too_low, "discount_over_limit"),
        (unlisted, "no_list_price"),
        (over_kegs, "keg_limit"),
    ]
    .into_iter()
    .filter_map(|(applies, reason)| applies.then_some(reason))
    .collect())
}

/// Holds stock for the open packages of the order. The caller has locked the order.
async fn reserve(
    tx: &mut PgConnection,
    (ws, user): (Uuid, Uuid),
    order: &SalesOrder,
) -> ApiResult<()> {
    let products: Vec<Uuid> = order.lines.iter().map(|l| l.product_id).collect();
    let day = order.delivery_day();
    // The lock comes first and the free quantity after it: another order that just took the last
    // packages is then visible.
    let lock = sqlx::AssertSqlSafe(format!(
        "SELECT g.id FROM finished_goods_lots g \
         WHERE g.finished_product_id = ANY($1) AND {USABLE} ORDER BY g.id FOR UPDATE"
    ));
    let locked: Vec<Uuid> = sqlx::query_scalar(lock)
        .bind(&products)
        .bind(day)
        .fetch_all(&mut *tx)
        .await?;
    let read = sqlx::AssertSqlSafe(format!(
        "SELECT g.id, g.finished_product_id, {FREE} FROM finished_goods_lots g \
         WHERE g.id = ANY($1) AND {USABLE} \
         ORDER BY g.expires_on NULLS LAST, g.packaged_at, g.id"
    ));
    let mut lots: Vec<(Uuid, Uuid, i64)> = sqlx::query_as(read)
        .bind(&locked)
        .bind(day)
        .fetch_all(&mut *tx)
        .await?;
    let mut held = 0_i64;
    let mut short = Vec::new();
    for (i, line) in order.lines.iter().enumerate() {
        held += line.reserved_quantity;
        let mut missing = i64::from(line.remaining_quantity) - line.reserved_quantity;
        for (lot, product, free) in &mut lots {
            let take = missing.min(*free);
            if *product != line.product_id || take <= 0 {
                continue;
            }
            sqlx::query(
                "INSERT INTO sales_order_reservations (id, workspace_id, order_line_id, lot_id, \
                     quantity, created_by, updated_by) \
                 VALUES ($1, $2, $3, $4, $5::bigint, $6, $6)",
            )
            .bind(Uuid::now_v7())
            .bind(ws)
            .bind(line.id)
            .bind(*lot)
            .bind(take)
            .bind(user)
            .execute(&mut *tx)
            .await
            .map_err(constraint_error)?;
            *free -= take;
            missing -= take;
            held += take;
        }
        if missing > 0 {
            short.push(
                FieldIssue::new(format!("/lines/{i}/quantity"), "insufficient_stock")
                    .with_params(json!({"missing": missing})),
            );
        }
    }
    let refused = match order.on_shortage.as_str() {
        "backorder" => false,
        "partial" => held == 0,
        _ => true,
    };
    if refused && !short.is_empty() {
        return Err(ApiError::new(ErrorCode::Conflict).with_errors(short));
    }
    Ok(())
}

/// Makes the stock of the order free again.
async fn release(tx: &mut PgConnection, user: Uuid, order: Uuid, reason: &str) -> ApiResult<()> {
    const HELD: &str = "SELECT r.id FROM sales_order_reservations r \
         JOIN sales_order_lines l ON l.id = r.order_line_id \
         WHERE l.order_id = $1 AND r.status = 'active'";
    let lock = sqlx::AssertSqlSafe(format!(
        "SELECT id FROM finished_goods_lots WHERE id IN (SELECT lot_id \
             FROM sales_order_reservations WHERE id IN ({HELD})) ORDER BY id FOR UPDATE"
    ));
    sqlx::query(lock).bind(order).execute(&mut *tx).await?;
    let update = sqlx::AssertSqlSafe(format!(
        "UPDATE sales_order_reservations SET status = 'released', ended_at = now(), \
             release_reason = $2, updated_by = $3 WHERE status = 'active' AND id IN ({HELD})"
    ));
    sqlx::query(update)
        .bind(order)
        .bind(reason)
        .bind(user)
        .execute(tx)
        .await
        .map_err(constraint_error)?;
    Ok(())
}

/// Keeps the order as it was before a revision, without names.
async fn snapshot(
    tx: &mut PgConnection,
    (ws, user): (Uuid, Uuid),
    before: &SalesOrder,
    reason: &str,
) -> ApiResult<()> {
    let mut copy = json!(before);
    copy["customer_name"] = Value::Null;
    copy["delivery_point_name"] = Value::Null;
    sqlx::query(
        "INSERT INTO sales_order_revisions (id, workspace_id, order_id, revision_no, \
             order_version, reason, snapshot, created_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(before.id)
    .bind(before.revision)
    .bind(before.version)
    .bind(reason)
    .bind(copy)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

/// Whether the seller may take this step from the current status.
fn check_step(action: &str, order: &SalesOrder) -> ApiResult<()> {
    let from = order.status.as_str();
    let allowed = match action {
        "submit" => matches!(from, "draft" | "rejected"),
        "reserve" => matches!(from, "approved" | "partially_delivered"),
        "close" => matches!(from, "partially_delivered" | "delivered"),
        "revise" => matches!(from, "pending_approval" | "approved"),
        "cancel" => matches!(from, "draft" | "pending_approval" | "approved" | "rejected"),
        _ => return Err(issue("/action", "invalid_value")),
    };
    if allowed {
        Ok(())
    } else {
        Err(conflict("/action", "not_allowed_in_status"))
    }
}

/// Whether another member can decide on an order.
async fn other_approver(tx: &mut PgConnection, user: Uuid) -> ApiResult<bool> {
    Ok(sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM workspace_members m \
             WHERE m.user_id <> $1 AND m.status = 'active' AND m.deleted_at IS NULL \
               AND (SELECT count(DISTINCT p.permission) FROM role_assignments a \
                    JOIN roles r ON r.id = a.role_id \
                    JOIN role_permissions p ON p.role_id = r.id \
                    WHERE a.workspace_id = m.workspace_id AND a.member_id = m.id \
                      AND a.deleted_at IS NULL AND a.scope_kind IS NULL \
                      AND r.deleted_at IS NULL AND p.permission = ANY($2)) = 3)",
    )
    .bind(user)
    .bind(vec!["sales.view", MANAGE_PERMISSION, OFFICE_PERMISSION])
    .fetch_one(tx)
    .await?)
}

// --- examples ----------------------------------------------------------------------------

pub(crate) fn order_example() -> Value {
    let mut order = json!({
        "id": "0192f1c07a3b7000800000000000000a", "order_number": "SS-2027-00001",
        "customer_id": "0192f1c07a3b7000800000000000000b", "customer_name": "Example Bar Ltd",
        "delivery_point_id": "0192f1c07a3b7000800000000000000c", "delivery_point_name": "Main bar",
        "order_date": "2027-01-05", "requested_date": "2027-01-12", "currency": "GBP",
        "status": "approved", "on_shortage": "backorder", "approval_reasons": [],
        "warnings": [], "approved_by": null, "approved_at": null, "rejection_reason": null,
        "cancel_reason": null, "close_reason": null, "revision": 1, "subtotal": 902.5, "discount_total": 47.5,
        "tax_total": 180.5, "total_amount": 1083.0, "deposit_total": 300.0, "notes": null,
        "created_by": "0192f1c07a3b7000800000000000000d", "version": 3
    });
    order["lines"] = json!([{"id": "0192f1c07a3b7000800000000000000e", "line_no": 1,
            "product_id": "0192f1c07a3b7000800000000000000f",
            "product_name": "House IPA 30 l keg", "quantity": 10, "kind": "sale",
            "free_reason": null, "price_list_id": "0192f1c07a3b70008000000000000010",
            "list_price": 95.0, "unit_price": 95.0, "discount_pct": 5.0, "tax_rate": 20.0,
            "line_subtotal": 902.5, "line_tax": 180.5, "line_total": 1083.0,
            "deposit_amount": 30.0, "reserved_quantity": 8, "delivered_quantity": 0,
            "remaining_quantity": 10, "available_quantity": 0}]);
    order
}

// --- endpoints ---------------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/sales-orders",
    tag = "trade",
    operation_id = "salesorder_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        SalesOrderFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of sales orders", body = Page<SalesOrder>,
        example = json!({"items": [order_example()], "next_cursor": null})))
)]
pub async fn salesorder_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<SalesOrderFilter>,
) -> ApiResult<Json<Page<SalesOrder>>> {
    require_view(&ctx)?;
    one_of("status", filter.status.as_deref(), STATUSES)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{SELECT} AND ($2::text IS NULL OR strpos(lower(o.order_number || ' ' || c.legal_name \
                || ' ' || coalesce(c.trade_name, '')), lower($2)) > 0) \
           AND ($3::text IS NULL OR o.status = $3) \
           AND ($4::uuid IS NULL OR o.customer_id = $4) \
           AND ($5::date IS NULL OR o.requested_date >= $5) \
           AND ($6::date IS NULL OR o.requested_date <= $6) \
           AND ($7::uuid IS NULL OR o.id {cmp} $7) ORDER BY o.id {dir} LIMIT $8"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<SalesOrder> = sqlx::query_as(sql)
        .bind(own_only(&ctx))
        .bind(filter.q.as_deref())
        .bind(filter.status.as_deref())
        .bind(filter.customer_id)
        .bind(filter.requested_from)
        .bind(filter.requested_until)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    lines_of(&mut tx, &mut rows).await?;
    if !ctx.has_permission(MANAGE_PERMISSION) {
        rows.iter_mut().for_each(SalesOrder::hide_prices);
    }
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/sales-orders",
    tag = "trade",
    operation_id = "salesorder_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewSalesOrder,
    responses((status = 201, description = "The draft order", body = SalesOrder,
        example = json!(order_example())))
)]
pub async fn salesorder_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewSalesOrder>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = insert_order(&mut tx, &ctx, ws, &body).await?;
    crate::oauth::verify::audit_write(&mut tx, &ctx.identity, ws, "sales_order", row.id).await?;
    tx.commit().await?;
    Ok(order_created(ws, &row))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/sales-orders/{id}",
    tag = "trade",
    operation_id = "salesorder_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Sales order")
    ),
    responses((status = 200, description = "The order. The stock quantities can change while the \
        version stays the same, so the answer is always complete", body = SalesOrder,
        example = json!(order_example())))
)]
pub async fn salesorder_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    require_view(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    order(&mut tx, own_only(&ctx), id, false).await?;
    let mut row = answer(&mut tx, id).await?;
    if !ctx.has_permission(MANAGE_PERMISSION) {
        row.hide_prices();
    }
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/sales-orders/{id}",
    tag = "trade",
    operation_id = "salesorder_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Sales order")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The changed draft. `lines` replaces all lines; \
        another customer without `lines` takes the list prices of that customer",
        body = SalesOrder, example = json!(order_example())))
)]
pub async fn salesorder_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = order(&mut tx, own_only(&ctx), id, true).await?;
    // An update can replace all lines, so a stale copy must not win.
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if !matches!(before.status.as_str(), "draft" | "rejected") {
        return Err(conflict("/status", "not_editable"));
    }
    let mut body: NewSalesOrder = patched(&before, FIELDS, &patch)?;
    if patch.get("currency").is_none() {
        body.currency = None;
    }
    check_order(&body)?;
    if body.requested_date != before.requested_date {
        let today = crate::tank_plan::today(&mut tx, ws).await?;
        check_requested(body.requested_date, today)?;
    }
    let moved = body.customer_id != before.customer_id;
    if moved {
        check_reference(&mut tx, &ctx, body.customer_id).await?;
    }
    if moved || body.delivery_point_id != before.delivery_point_id {
        check_point(&mut tx, body.customer_id, body.delivery_point_id).await?;
    }
    let new_lines = patch.get("lines").is_some();
    if moved && !new_lines {
        for (line, old) in body.lines.iter_mut().zip(&before.lines) {
            if old.list_price.is_some() {
                line.unit_price = None;
            }
        }
    }
    let currency = if moved || new_lines || patch.get("currency").is_some() {
        let terms = price_lines(&mut tx, &body, Some(&before.currency)).await?;
        set_lines(&mut tx, (ws, user, id), &body.lines, &terms).await?;
        terms.currency
    } else {
        before.currency.clone()
    };
    sqlx::query(
        "UPDATE sales_orders SET customer_id = $2, delivery_point_id = $3, requested_date = $4, \
             currency = $5, on_shortage = $6, notes = $7, updated_by = $8 WHERE id = $1",
    )
    .bind(id)
    .bind(body.customer_id)
    .bind(body.delivery_point_id)
    .bind(body.requested_date)
    .bind(currency)
    .bind(&body.on_shortage)
    .bind(&body.notes)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = answer(&mut tx, id).await?;
    audit_order(&mut tx, &ctx, ws, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/sales-orders/{id}/repeat",
    tag = "trade",
    operation_id = "salesorder_repeat",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "The order to repeat")
    ),
    request_body = SalesOrderCopy,
    responses((status = 201, description = "A new draft with the sold products, quantities, \
        discounts and tax rates of the order and the list prices of today. Free lines are not \
        repeated", body = SalesOrder, example = json!(order_example())))
)]
pub async fn salesorder_repeat(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(copy): ApiJson<SalesOrderCopy>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let source = order(&mut tx, own_only(&ctx), id, false).await?;
    let mut point = copy.delivery_point_id;
    if point.is_none() {
        // The old point, if it is still in use.
        point = source.delivery_point_id;
        if check_point(&mut tx, source.customer_id, point)
            .await
            .is_err()
        {
            point = None;
        }
    }
    let lines: Vec<NewSalesOrderLine> = source
        .lines
        .iter()
        .filter(|l| l.kind == "sale")
        .map(|l| NewSalesOrderLine {
            product_id: l.product_id,
            quantity: l.quantity,
            kind: sale(),
            free_reason: None,
            // Without a list price only the old price is known.
            unit_price: l.unit_price.filter(|_| l.list_price.is_none()),
            discount_pct: l.discount_pct.unwrap_or_default(),
            tax_rate: l.tax_rate.unwrap_or_default(),
        })
        .collect();
    let unlisted = source.lines.iter().all(|l| l.list_price.is_none());
    let body = NewSalesOrder {
        customer_id: source.customer_id,
        delivery_point_id: point,
        requested_date: copy.requested_date,
        currency: unlisted.then_some(source.currency),
        on_shortage: source.on_shortage,
        notes: None,
        lines,
    };
    let row = insert_order(&mut tx, &ctx, ws, &body).await?;
    tx.commit().await?;
    Ok(order_created(ws, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/sales-orders/{id}/status",
    tag = "trade",
    operation_id = "salesorder_status",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Sales order")
    ),
    request_body = SalesOrderStep,
    responses((status = 200, description = "The order after the step. `submit` approves an order \
        that needs no approval and holds its stock", body = SalesOrder,
        example = json!(order_example())))
)]
pub async fn salesorder_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<SalesOrderStep>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = order(&mut tx, own_only(&ctx), id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    check_step(&body.action, &before)?;
    if matches!(body.action.as_str(), "revise" | "cancel" | "close")
        && on_shipment(&mut tx, id).await?
    {
        return Err(conflict("/action", "order_on_shipment"));
    }
    let update = match body.action.as_str() {
        "submit" => {
            // The keg limit counts the other orders: one submit of a customer at a time.
            sqlx::query("SELECT id FROM customers WHERE id = $1 FOR NO KEY UPDATE")
                .bind(before.customer_id)
                .execute(&mut *tx)
                .await?;
            let blocked = check_customer(&mut tx, &before).await?;
            let reasons = approval_reasons(&mut tx, &before, blocked).await?;
            if reasons.is_empty() {
                reserve(&mut tx, (ws, user), &before).await?;
            }
            sqlx::query(
                "UPDATE sales_orders SET status = $3, approval_reasons = $4, approved_by = NULL, \
                     approved_at = NULL, self_approval_reason = NULL, rejected_by = NULL, \
                     rejected_at = NULL, rejection_reason = NULL, updated_by = $2 WHERE id = $1",
            )
            .bind(id)
            .bind(user)
            .bind(if reasons.is_empty() {
                "approved"
            } else {
                "pending_approval"
            })
            .bind(reasons)
        }
        "reserve" => {
            // New stock goes only to a customer that can still get it.
            require_deliverable(&mut tx, &before).await?;
            reserve(&mut tx, (ws, user), &before).await?;
            sqlx::query("UPDATE sales_orders SET updated_by = $2 WHERE id = $1")
                .bind(id)
                .bind(user)
        }
        "revise" => {
            let reason = reason_of(body.reason.as_ref())?;
            snapshot(&mut tx, (ws, user), &before, reason).await?;
            release(&mut tx, user, id, "revised").await?;
            sqlx::query(
                "UPDATE sales_orders SET status = 'draft', revision = revision + 1, \
                     approval_reasons = '{}', approved_by = NULL, approved_at = NULL, \
                     self_approval_reason = NULL, updated_by = $2 WHERE id = $1",
            )
            .bind(id)
            .bind(user)
        }
        "close" => {
            let open = before.lines.iter().any(|l| l.remaining_quantity > 0);
            let reason = if open {
                Some(reason_of(body.reason.as_ref())?)
            } else {
                None
            };
            release(&mut tx, user, id, "closed").await?;
            sqlx::query(
                "UPDATE sales_orders SET status = 'closed', close_reason = $3, updated_by = $2 \
                 WHERE id = $1",
            )
            .bind(id)
            .bind(user)
            .bind(reason)
        }
        _ => {
            let reason = reason_of(body.reason.as_ref())?;
            release(&mut tx, user, id, "cancelled").await?;
            sqlx::query(
                "UPDATE sales_orders SET status = 'cancelled', cancel_reason = $3, \
                     rejected_by = NULL, rejected_at = NULL, rejection_reason = NULL, \
                     updated_by = $2 WHERE id = $1",
            )
            .bind(id)
            .bind(user)
            .bind(reason)
        }
    };
    update.execute(&mut *tx).await.map_err(constraint_error)?;
    let row = answer(&mut tx, id).await?;
    audit_order(&mut tx, &ctx, ws, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/sales-orders/{id}/decision",
    tag = "trade",
    operation_id = "salesorder_decide",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Sales order")
    ),
    request_body = SalesOrderDecision,
    responses((status = 200, description = "The approved order with its stock, or the rejected \
        order", body = SalesOrder, example = json!(order_example())))
)]
pub async fn salesorder_decide(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<SalesOrderDecision>,
) -> ApiResult<Response> {
    // The approver decides on a price, so it must be able to see it.
    require_manage(&ctx)?;
    ctx.require(OFFICE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    one_of("/decision", Some(&body.decision), &["approve", "reject"])?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = order(&mut tx, None, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if before.status != "pending_approval" {
        return Err(conflict("/decision", "not_allowed_in_status"));
    }
    let own = before.created_by == Some(user);
    let update = if body.decision == "approve" {
        // Whoever wrote the current lines approves an own order too.
        let wrote_lines: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM sales_order_lines \
             WHERE order_id = $1 AND deleted_at IS NULL AND created_by = $2)",
        )
        .bind(id)
        .bind(user)
        .fetch_one(&mut *tx)
        .await?;
        let self_reason = if own || wrote_lines {
            if other_approver(&mut tx, user).await? {
                return Err(conflict("/decision", "own_order"));
            }
            Some(reason_of(body.reason.as_ref())?)
        } else {
            None
        };
        // The approver saw the order before the customer was blocked.
        require_deliverable(&mut tx, &before).await?;
        reserve(&mut tx, (ws, user), &before).await?;
        sqlx::query(
            "UPDATE sales_orders SET status = 'approved', approved_by = $2, \
                 approved_at = now(), self_approval_reason = $3, updated_by = $2 WHERE id = $1",
        )
        .bind(id)
        .bind(user)
        .bind(self_reason)
    } else {
        if own {
            return Err(conflict("/decision", "own_order"));
        }
        sqlx::query(
            "UPDATE sales_orders SET status = 'rejected', rejected_by = $2, \
                 rejected_at = now(), rejection_reason = $3, updated_by = $2 WHERE id = $1",
        )
        .bind(id)
        .bind(user)
        .bind(Some(reason_of(body.reason.as_ref())?))
    };
    update.execute(&mut *tx).await.map_err(constraint_error)?;
    let row = answer(&mut tx, id).await?;
    audit_order(&mut tx, &ctx, ws, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/sales-orders"), post(salesorder_create))
            .route(
                &format!("{WS}/sales-orders/{{id}}/repeat"),
                post(salesorder_repeat),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/sales-orders"), get(salesorder_list))
        .route(
            &format!("{WS}/sales-orders/{{id}}"),
            get(salesorder_get).patch(salesorder_update),
        )
        .route(
            &format!("{WS}/sales-orders/{{id}}/status"),
            post(salesorder_status),
        )
        .route(
            &format!("{WS}/sales-orders/{{id}}/decision"),
            post(salesorder_decide),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ, STEP};

    const VIEW: Option<&str> = Some(crate::customers::VIEW_PERMISSION);
    const MANAGE: Option<&str> = Some(super::MANAGE_PERMISSION);
    const OFFICE: Option<&str> = Some(super::OFFICE_PERMISSION);
    const STRICT: Option<Concurrency> = Some(Concurrency::Optimistic);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("salesorder_list", VIEW, None, READ),
        file_op("salesorder_create", MANAGE, None, CREATE),
        file_op("salesorder_get", VIEW, None, READ),
        file_op("salesorder_update", MANAGE, STRICT, STEP),
        file_op("salesorder_repeat", MANAGE, None, CREATE),
        file_op("salesorder_status", MANAGE, STRICT, STEP),
        file_op("salesorder_decide", OFFICE, STRICT, STEP),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        salesorder_list,
        salesorder_create,
        salesorder_get,
        salesorder_update,
        salesorder_repeat,
        salesorder_status,
        salesorder_decide
    ),
    components(schemas(
        SalesOrder,
        SalesOrderLine,
        NewSalesOrder,
        NewSalesOrderLine,
        SalesOrderCopy,
        SalesOrderStep,
        SalesOrderDecision
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "sales_orders",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
