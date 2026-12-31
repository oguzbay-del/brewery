//! Complaints and customer returns (PS12, #2276, migrations 0306 and 0314).
//!
//! A complaint names a customer and a product, a lot or a container. A container gives the lot of
//! its last filling, so a scan is enough. The status goes one step at a time: `new`, `reviewing`,
//! `decision`, `applying`, `closed`. The photos are attachments (`files.rs`) with the rules of
//! [`check_file_read`] and [`check_file_change`].
//!
//! Returned goods wait in the lines of the return, apart from the finished stock. A decision
//! takes packages out of the line: `resellable` puts them back into their lot and needs
//! `release.approve`; `destroy` and `reprocess` put them nowhere. A lot that is not sellable stays
//! so: its packages wait for its own release.
//!
//! Who sees what (scope v2, section 7): field sales works with the records of its own customers
//! and with those it opened. A driver only opens a complaint. Only the sales roles see the credit
//! amount. Names and free text go into the audit chain only as "changed" (ADR-0007 rule 5.5).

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
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{Concurrency, check_if_match, record_response},
    context::RequestContext,
    customers::{self, audit_masked, one_of, own_only},
    error::{ApiJson, ApiQuery, ApiResult, FieldIssue, MergePatch},
    finished_stock,
    library::{created_response, id_cursor, issue, not_found, paging, workspace},
    pagination::{ListParams, Page},
    recipe_org::conflict,
    trade_master::{audit, constraint_error, done, optional, patched},
};

const VIEW_PERMISSION: &str = "complaints.view";
const CREATE_PERMISSION: &str = "complaints.create";
const MANAGE_PERMISSION: &str = "complaints.manage";
const RETURN_PERMISSION: &str = "complaints.return";
const RELEASE_PERMISSION: &str = "release.approve";

/// Attachment record kind of the photos of a complaint.
pub(crate) const FILES: &str = "complaint";

const KINDS: &[&str] = &[
    "taste",
    "carbonation",
    "cloudiness",
    "leak",
    "damage",
    "delivery",
    "other",
];
const SEVERITIES: &[&str] = &["low", "medium", "high", "critical"];
const STATUSES: &[&str] = &["new", "reviewing", "decision", "applying", "closed"];
const RETURN_STATUSES: &[&str] = &["expected", "received", "decided", "cancelled"];
const DECISIONS: &[&str] = &["resellable", "destroy", "reprocess"];
const COMPENSATIONS: &[&str] = &["none", "replacement", "credit"];
const MAX_LINES: usize = 100;
const MAX_QUANTITY: i32 = 1_000_000;

/// Personal data and free text of a complaint.
const COMPLAINT_PERSONAL: &[&str] = &[
    "customer_name",
    "description",
    "resolution",
    "compensation_note",
];
const RETURN_PERSONAL: &[&str] = &[
    "customer_name",
    "notes",
    "cancel_reason",
    "compensation_note",
];

// --- representations ---------------------------------------------------------------------

/// A complaint.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Complaint {
    /// Identifier.
    pub id: Uuid,
    /// `SK-YYYY-NNNNN`.
    pub number: String,
    /// The customer.
    pub customer_id: Uuid,
    /// Name of the customer; `null` for a role that does not see customers.
    pub customer_name: Option<String>,
    /// Delivery point of the customer.
    pub delivery_point_id: Option<Uuid>,
    /// Finished product.
    pub product_id: Option<Uuid>,
    /// Name of the product.
    pub product_name: Option<String>,
    /// Finished-goods lot.
    pub lot_id: Option<Uuid>,
    /// Code of the lot.
    pub lot_code: Option<String>,
    /// Container.
    pub container_id: Option<Uuid>,
    /// Serial number of the container.
    pub container_serial: Option<String>,
    /// `taste`, `carbonation`, `cloudiness`, `leak`, `damage`, `delivery` or `other`.
    pub kind: String,
    /// `low`, `medium`, `high` or `critical`.
    pub severity: String,
    /// `new`, `reviewing`, `decision`, `applying` or `closed`.
    pub status: String,
    /// What the customer says.
    pub description: Option<String>,
    /// When the problem occurred.
    pub occurred_at: Option<DateTime<Utc>>,
    /// When the complaint was opened.
    pub reported_at: DateTime<Utc>,
    /// When the complaint was closed.
    pub resolved_at: Option<DateTime<Utc>>,
    /// The note of the last step.
    pub resolution: Option<String>,
    /// Deviation record that was opened from the complaint.
    pub deviation_id: Option<Uuid>,
    /// Other complaints about the same lot. More than zero is a warning.
    pub same_lot_count: i64,
    /// `none`, `replacement` or `credit`.
    pub compensation_kind: String,
    /// Credit; `null` for a role that does not see sales prices.
    pub compensation_amount: Option<f64>,
    /// ISO currency of the credit.
    pub compensation_currency: Option<String>,
    /// Note for the accounting; hidden like the credit.
    pub compensation_note: Option<String>,
    /// Who opened the complaint.
    pub created_by: Option<Uuid>,
    /// Version (`ETag`).
    pub version: i64,
}

/// A step of a complaint.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ComplaintEvent {
    /// The status that the step set.
    pub status: String,
    /// Note.
    pub note: Option<String>,
    /// Time.
    pub created_at: DateTime<Utc>,
    /// Who took the step.
    pub created_by: Option<Uuid>,
}

/// A complaint with its history.
#[derive(Debug, Serialize, ToSchema)]
pub struct ComplaintDetail {
    /// The complaint.
    #[serde(flatten)]
    pub complaint: Complaint,
    /// Steps, oldest first.
    pub events: Vec<ComplaintEvent>,
}

/// Body of a new complaint.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewComplaint {
    /// The customer. Field sales can give only its own customer.
    pub customer_id: Uuid,
    /// Delivery point of the customer.
    pub delivery_point_id: Option<Uuid>,
    /// Finished product. Default: the product of the lot.
    pub product_id: Option<Uuid>,
    /// Finished-goods lot. Default: the lot of the last filling of the container.
    pub lot_id: Option<Uuid>,
    /// Container, for example from a scan. A product, a lot or a container is necessary, but not
    /// for `delivery`.
    pub container_id: Option<Uuid>,
    /// `taste`, `carbonation`, `cloudiness`, `leak`, `damage`, `delivery` or `other`.
    pub kind: String,
    /// `low`, `medium` (default), `high` or `critical`.
    #[serde(default = "medium")]
    pub severity: String,
    /// Up to 4000 characters. Necessary for `other`.
    pub description: Option<String>,
    /// Not in the future.
    pub occurred_at: Option<DateTime<Utc>>,
}

fn medium() -> String {
    "medium".to_owned()
}

/// The fields that a merge patch can change.
const COMPLAINT_FIELDS: &[&str] = &[
    "delivery_point_id",
    "product_id",
    "lot_id",
    "container_id",
    "kind",
    "severity",
    "description",
    "occurred_at",
];

/// Body of a status step.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ComplaintStep {
    /// The next status: `reviewing`, `decision`, `applying` or `closed`.
    pub status: String,
    /// Up to 2000 characters. Necessary for `applying` (the decision) and `closed` (the result).
    pub note: Option<String>,
}

/// The compensation of a customer. It is information for the accounting, not a booking.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewCompensation {
    /// `replacement` (a new order), `credit` or `none`.
    pub kind: String,
    /// More than zero. Only for `credit`.
    pub amount: Option<f64>,
    /// Three capital letters. Only for `credit`.
    pub currency: Option<String>,
    /// Up to 500 characters.
    pub note: Option<String>,
}

/// A movement of the goods of a return line.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ReturnMovement {
    /// `receive`, `resellable`, `destroy` or `reprocess`.
    pub kind: String,
    /// Packages.
    pub quantity: i32,
    /// Reason of the decision.
    pub reason: Option<String>,
    /// Time.
    pub occurred_at: DateTime<Utc>,
    /// Who did it.
    pub created_by: Option<Uuid>,
}

/// A line of a customer return.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ReturnLine {
    /// Identifier.
    pub id: Uuid,
    /// Position, from 1.
    pub line_no: i32,
    /// Finished product.
    pub product_id: Option<Uuid>,
    /// Name of the product.
    pub product_name: Option<String>,
    /// Finished-goods lot; `null` while it is not known.
    pub lot_id: Option<Uuid>,
    /// Code of the lot.
    pub lot_code: Option<String>,
    /// Expected packages.
    pub quantity_expected: i32,
    /// Packages that arrived.
    pub quantity_received: i32,
    /// Packages that wait for a decision. They are not in the finished stock.
    pub quantity_held: i32,
    /// Movements, oldest first.
    #[sqlx(skip)]
    pub movements: Vec<ReturnMovement>,
}

/// A customer return.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct CustomerReturn {
    /// Identifier.
    pub id: Uuid,
    /// `IA-YYYY-NNNNN`.
    pub number: String,
    /// The customer.
    pub customer_id: Uuid,
    /// Name of the customer; `null` for a role that does not see customers.
    pub customer_name: Option<String>,
    /// Complaint of the same customer.
    pub complaint_id: Option<Uuid>,
    /// Warehouse where the goods wait.
    pub warehouse_id: Option<Uuid>,
    /// `expected`, `received`, `decided` or `cancelled`.
    pub status: String,
    /// Expected day.
    pub expected_on: Option<NaiveDate>,
    /// When the goods arrived.
    pub received_at: Option<DateTime<Utc>>,
    /// When the last package got its decision.
    pub decided_at: Option<DateTime<Utc>>,
    /// Why the return was cancelled.
    pub cancel_reason: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// `none`, `replacement` or `credit`.
    pub compensation_kind: String,
    /// Credit; `null` for a role that does not see sales prices.
    pub compensation_amount: Option<f64>,
    /// ISO currency of the credit.
    pub compensation_currency: Option<String>,
    /// Note for the accounting; hidden like the credit.
    pub compensation_note: Option<String>,
    /// Who made the return.
    pub created_by: Option<Uuid>,
    /// Version (`ETag`).
    pub version: i64,
    /// Lines.
    #[sqlx(skip)]
    pub lines: Vec<ReturnLine>,
}

/// A line in the body of a return.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewReturnLine {
    /// Finished product. Default: the product of the lot.
    pub product_id: Option<Uuid>,
    /// Finished-goods lot, if it is known. A product or a lot is necessary.
    pub lot_id: Option<Uuid>,
    /// 1 to 1,000,000 packages.
    pub quantity_expected: i32,
}

/// Body of an expected return.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewCustomerReturn {
    /// The customer.
    pub customer_id: Uuid,
    /// An open complaint of the customer.
    pub complaint_id: Option<Uuid>,
    /// Warehouse that waits for the goods.
    pub warehouse_id: Option<Uuid>,
    /// Expected day.
    pub expected_on: Option<NaiveDate>,
    /// Up to 2000 characters.
    pub notes: Option<String>,
    /// 1 to 100 lines.
    pub lines: Vec<NewReturnLine>,
}

const RETURN_FIELDS: &[&str] = &["warehouse_id", "expected_on", "notes", "lines"];

/// What arrived for one line.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ReceivedLine {
    /// Line of the return.
    pub line_id: Uuid,
    /// 0 to 1,000,000 packages. It can differ from the expected quantity.
    pub quantity: i32,
    /// The lot on the package. It replaces the expected lot.
    pub lot_id: Option<Uuid>,
}

/// Body of the arrival of a return.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ReturnReceipt {
    /// Warehouse. Default: the warehouse of the return.
    pub warehouse_id: Option<Uuid>,
    /// What arrived. A line that is not here did not arrive.
    pub lines: Vec<ReceivedLine>,
}

/// Body of the cancellation of an expected return.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ReturnCancellation {
    /// 1 to 500 characters.
    pub reason: String,
}

/// A decision about packages that wait.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ReturnDecision {
    /// Line of the return.
    pub line_id: Uuid,
    /// `resellable`, `destroy` or `reprocess`. `resellable` needs `release.approve`.
    pub decision: String,
    /// Packages, not more than the line holds.
    pub quantity: i32,
    /// The lot of a line that has none. `resellable` needs a lot.
    pub lot_id: Option<Uuid>,
    /// Up to 500 characters. Necessary for `destroy` and `reprocess`.
    pub reason: Option<String>,
}

/// Filter of the complaint list.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct ComplaintFilter {
    /// Only this status.
    pub status: Option<String>,
    /// Only this kind.
    pub kind: Option<String>,
    /// Only this severity.
    pub severity: Option<String>,
    /// Only this customer.
    pub customer_id: Option<Uuid>,
    /// Only this product.
    pub product_id: Option<Uuid>,
    /// Only this lot.
    pub lot_id: Option<Uuid>,
}

/// Filter of the return list.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct ReturnFilter {
    /// Only this status. `received` lists the returns that wait for a decision.
    pub status: Option<String>,
    /// Only this customer.
    pub customer_id: Option<Uuid>,
    /// Only this complaint.
    pub complaint_id: Option<Uuid>,
}

/// Question of the complaint report.
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct ReportFilter {
    /// `kind`, `product`, `lot` or `customer`.
    pub group_by: String,
    /// Opened on or after this day (UTC).
    pub from: Option<NaiveDate>,
    /// Opened on or before this day (UTC).
    pub until: Option<NaiveDate>,
}

/// A row of the complaint report.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ComplaintReportRow {
    /// Kind, or the identifier of the product, lot or customer; `null` when it is not known.
    pub key: Option<String>,
    /// Name or code; `null` for a customer when the role does not see customers.
    pub label: Option<String>,
    /// Complaints.
    pub total: i64,
    /// Complaints that are not closed.
    pub open: i64,
    /// Mean time from the opening to the closing, hours; `null` when none is closed.
    pub mean_resolution_hours: Option<f64>,
}

// --- permissions -------------------------------------------------------------------------

/// Removes what the role of the caller must not see.
trait Hide {
    fn hide(self, ctx: &RequestContext) -> Self;
}

fn sees_customers(ctx: &RequestContext) -> bool {
    customers::require_view(ctx).is_ok()
}

/// The sales roles see prices (scope v2, section 7, row "Fiyat").
fn sees_prices(ctx: &RequestContext) -> bool {
    ctx.has_permission(customers::MANAGE_PERMISSION)
        || ctx.has_permission(customers::OFFICE_PERMISSION)
}

impl Hide for Complaint {
    fn hide(mut self, ctx: &RequestContext) -> Self {
        if !sees_customers(ctx) {
            self.customer_name = None;
        }
        if !sees_prices(ctx) {
            self.compensation_amount = None;
            self.compensation_note = None;
        }
        self
    }
}

impl Hide for CustomerReturn {
    fn hide(mut self, ctx: &RequestContext) -> Self {
        if !sees_customers(ctx) {
            self.customer_name = None;
        }
        if !sees_prices(ctx) {
            self.compensation_amount = None;
            self.compensation_note = None;
        }
        self
    }
}

/// Which complaint files the caller lists: any at all, and only the own records of this user.
pub(crate) fn file_access(ctx: &RequestContext) -> (bool, Option<Uuid>) {
    (ctx.has_permission(VIEW_PERMISSION), own_only(ctx))
}

/// Who may read a photo of a complaint: who may read the complaint.
pub(crate) async fn check_file_read(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    complaint_id: Uuid,
) -> ApiResult<()> {
    ctx.require(VIEW_PERMISSION)?;
    complaint(tx, complaint_id, own_only(ctx), false).await?;
    Ok(())
}

/// Who may add, confirm or delete a photo of a complaint: who manages the complaint until it is
/// closed, and who opened it while it is new.
pub(crate) async fn check_file_change(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    complaint_id: Uuid,
) -> ApiResult<()> {
    let manages = ctx.has_permission(MANAGE_PERMISSION);
    if !manages {
        ctx.require(CREATE_PERMISSION)?;
    }
    let status: Option<String> = sqlx::query_scalar(
        "SELECT c.status FROM complaints c JOIN customers k ON k.id = c.customer_id \
         WHERE c.id = $1 AND c.deleted_at IS NULL \
           AND (c.created_by = $2 OR ($3 AND ($4::uuid IS NULL OR k.sales_rep_id = $4))) \
         FOR SHARE OF c",
    )
    .bind(complaint_id)
    .bind(ctx.identity.user_id)
    .bind(manages)
    .bind(own_only(ctx))
    .fetch_optional(tx)
    .await?;
    match status.as_deref() {
        None => Err(issue("/record_id", "not_found")),
        Some("closed") => Err(conflict("/record_id", "record_closed")),
        Some("new") => Ok(()),
        Some(_) if manages => Ok(()),
        Some(_) => Err(conflict("/record_id", "record_closed")),
    }
}

// --- shared rows -------------------------------------------------------------------------

async fn next_number(
    tx: &mut PgConnection,
    ws: Uuid,
    doc_type: &str,
    prefix: &str,
) -> ApiResult<String> {
    let year = Utc::now().year();
    let n: i32 = sqlx::query_scalar(
        "INSERT INTO document_number_counters (id, workspace_id, doc_type, period_year, last_number) \
         VALUES ($1, $2, $3, $4, 1) \
         ON CONFLICT (workspace_id, doc_type, period_year) \
         DO UPDATE SET last_number = document_number_counters.last_number + 1 \
         RETURNING last_number",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(doc_type)
    .bind(year)
    .fetch_one(tx)
    .await
    .map_err(constraint_error)?;
    Ok(format!("{prefix}-{year}-{n:05}"))
}

/// The customer exists and the caller may use it.
async fn check_customer(tx: &mut PgConnection, ctx: &RequestContext, id: Uuid) -> ApiResult<()> {
    let known: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM customers WHERE id = $1 AND deleted_at IS NULL \
           AND ($2::uuid IS NULL OR sales_rep_id = $2))",
    )
    .bind(id)
    .bind(own_only(ctx))
    .fetch_one(tx)
    .await?;
    if known {
        Ok(())
    } else {
        Err(issue("/customer_id", "reference_not_found"))
    }
}

/// Checks a product and a lot against each other. Returns the product, which the lot can give.
async fn check_goods(
    tx: &mut PgConnection,
    at: &str,
    product: Option<Uuid>,
    lot: Option<Uuid>,
) -> ApiResult<Option<Uuid>> {
    if let Some(product) = product {
        let known: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM finished_products WHERE id = $1 AND deleted_at IS NULL)",
        )
        .bind(product)
        .fetch_one(&mut *tx)
        .await?;
        if !known {
            return Err(issue(&format!("{at}/product_id"), "reference_not_found"));
        }
    }
    let Some(lot) = lot else { return Ok(product) };
    let of_lot: Option<Option<Uuid>> = sqlx::query_scalar(
        "SELECT finished_product_id FROM finished_goods_lots \
         WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(lot)
    .fetch_optional(tx)
    .await?;
    let field = format!("{at}/lot_id");
    let of_lot = of_lot.ok_or_else(|| issue(&field, "reference_not_found"))?;
    if of_lot.is_some() && product.is_some() && of_lot != product {
        return Err(issue(&field, "product_mismatch"));
    }
    Ok(product.or(of_lot))
}

async fn check_warehouse(tx: &mut PgConnection, id: Option<Uuid>) -> ApiResult<()> {
    let Some(id) = id else { return Ok(()) };
    let known: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM warehouses \
         WHERE id = $1 AND active AND deleted_at IS NULL)",
    )
    .bind(id)
    .fetch_one(tx)
    .await?;
    if known {
        Ok(())
    } else {
        Err(issue("/warehouse_id", "reference_not_found"))
    }
}

fn check_compensation(body: &NewCompensation) -> ApiResult<()> {
    let mut issues = Vec::new();
    if !COMPENSATIONS.contains(&body.kind.as_str()) {
        issues.push(FieldIssue::new("/kind", "invalid_value"));
    }
    let credit = body.kind == "credit";
    match body.amount {
        Some(a) if credit && a > 0.0 && a <= 1e12 => {}
        None if !credit => {}
        None => issues.push(FieldIssue::new("/amount", "required")),
        Some(_) => issues.push(FieldIssue::new("/amount", "out_of_range")),
    }
    match &body.currency {
        Some(c) if credit && c.len() == 3 && c.bytes().all(|b| b.is_ascii_uppercase()) => {}
        None if !credit => {}
        _ => issues.push(FieldIssue::new("/currency", "invalid_value")),
    }
    optional(&mut issues, "/note", body.note.as_deref(), 500);
    done(issues)
}

/// Saves the compensation of a complaint or a return. `table` is fixed text of this module.
async fn set_compensation(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    table: &'static str,
    id: Uuid,
    body: &NewCompensation,
) -> ApiResult<()> {
    let sql = sqlx::AssertSqlSafe(format!(
        "UPDATE {table} SET compensation_kind = $2, \
             compensation_amount = round($3::float8::numeric, 4), compensation_currency = $4, \
             compensation_note = $5, updated_by = $6 WHERE id = $1"
    ));
    sqlx::query(sql)
        .bind(id)
        .bind(&body.kind)
        .bind(body.amount)
        .bind(&body.currency)
        .bind(&body.note)
        .bind(ctx.identity.user_id)
        .execute(tx)
        .await
        .map_err(constraint_error)?;
    Ok(())
}

/// A necessary text of a step, without the outer spaces.
fn reason_of(field: &str, reason: Option<&str>, max: usize) -> ApiResult<String> {
    let reason = reason.map(str::trim).unwrap_or_default();
    if reason.is_empty() || reason.chars().count() > max {
        return Err(issue(field, "required"));
    }
    Ok(reason.to_owned())
}

// --- complaint rows ----------------------------------------------------------------------

/// Complaints; `$1` narrows them to the own records of a user.
const COMPLAINT_SELECT: &str = "SELECT c.id, c.number, c.customer_id, \
     k.legal_name AS customer_name, c.delivery_point_id, c.product_id, p.name AS product_name, \
     c.lot_id, l.lot_code, c.container_id, x.serial_number AS container_serial, c.kind, \
     c.severity, c.status, c.description, c.occurred_at, c.reported_at, c.resolved_at, \
     c.resolution, c.deviation_id, \
     (SELECT count(*) FROM complaints o WHERE o.lot_id = c.lot_id AND o.id <> c.id \
          AND o.deleted_at IS NULL) AS same_lot_count, \
     c.compensation_kind, c.compensation_amount::float8 AS compensation_amount, \
     c.compensation_currency::text AS compensation_currency, c.compensation_note, c.created_by, \
     c.version \
     FROM complaints c JOIN customers k ON k.id = c.customer_id \
     LEFT JOIN finished_products p ON p.id = c.product_id \
     LEFT JOIN finished_goods_lots l ON l.id = c.lot_id \
     LEFT JOIN container x ON x.id = c.container_id \
     WHERE c.deleted_at IS NULL \
       AND ($1::uuid IS NULL OR c.created_by = $1 OR k.sales_rep_id = $1)";

async fn complaint(
    tx: &mut PgConnection,
    id: Uuid,
    own: Option<Uuid>,
    lock: bool,
) -> ApiResult<Complaint> {
    let lock = if lock { " FOR UPDATE OF c" } else { "" };
    let sql = sqlx::AssertSqlSafe(format!("{COMPLAINT_SELECT} AND c.id = $2{lock}"));
    sqlx::query_as(sql)
        .bind(own)
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

async fn complaint_detail(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    complaint: Complaint,
) -> ApiResult<ComplaintDetail> {
    let events = sqlx::query_as(
        "SELECT status, note, created_at, created_by FROM complaint_events \
         WHERE complaint_id = $1 ORDER BY created_at, id",
    )
    .bind(complaint.id)
    .fetch_all(tx)
    .await?;
    Ok(ComplaintDetail {
        complaint: complaint.hide(ctx),
        events,
    })
}

/// Reads a complaint for a change: the lock, the version and the open status.
async fn complaint_to_change(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
    mode: Concurrency,
    headers: &HeaderMap,
) -> ApiResult<Complaint> {
    let before = complaint(tx, id, own_only(ctx), true).await?;
    check_if_match(mode, headers, before.version, || {
        json!(before.clone().hide(ctx))
    })?;
    if before.status == "closed" {
        return Err(conflict("/status", "complaint_closed"));
    }
    Ok(before)
}

/// Writes the audit row of a change and gives the new complaint.
async fn complaint_changed(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    before: &Complaint,
) -> ApiResult<ComplaintDetail> {
    let row = complaint(tx, before.id, None, false).await?;
    audit_masked(
        tx,
        ctx,
        (workspace(ctx)?, row.id),
        ("complaint", COMPLAINT_PERSONAL),
        Some(before),
        &row,
    )
    .await?;
    complaint_detail(tx, ctx, row).await
}

async fn add_event(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    complaint_id: Uuid,
    status: &str,
    note: Option<&str>,
) -> ApiResult<()> {
    sqlx::query(
        "INSERT INTO complaint_events (id, workspace_id, complaint_id, status, note, created_by) \
         VALUES ($1, $2, $3, $4, $5, $6)",
    )
    .bind(Uuid::now_v7())
    .bind(workspace(ctx)?)
    .bind(complaint_id)
    .bind(status)
    .bind(note)
    .bind(ctx.identity.user_id)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

/// Checks the fields and the references. `scanned`: the container is new, so it gives the lot.
async fn check_complaint(
    tx: &mut PgConnection,
    body: &mut NewComplaint,
    scanned: bool,
) -> ApiResult<()> {
    let mut issues = Vec::new();
    if !KINDS.contains(&body.kind.as_str()) {
        issues.push(FieldIssue::new("/kind", "invalid_value"));
    }
    if !SEVERITIES.contains(&body.severity.as_str()) {
        issues.push(FieldIssue::new("/severity", "invalid_value"));
    }
    optional(
        &mut issues,
        "/description",
        body.description.as_deref(),
        4000,
    );
    let empty = body
        .description
        .as_deref()
        .is_none_or(|d| d.trim().is_empty());
    if body.kind == "other" && empty {
        issues.push(FieldIssue::new("/description", "required"));
    }
    if body.occurred_at.is_some_and(|t| t > Utc::now()) {
        issues.push(FieldIssue::new("/occurred_at", "out_of_range"));
    }
    if body.kind != "delivery"
        && body.product_id.is_none()
        && body.lot_id.is_none()
        && body.container_id.is_none()
    {
        issues.push(FieldIssue::new("/product_id", "required"));
    }
    done(issues)?;
    if let Some(point) = body.delivery_point_id {
        let known: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM customer_delivery_points \
             WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL)",
        )
        .bind(point)
        .bind(body.customer_id)
        .fetch_one(&mut *tx)
        .await?;
        if !known {
            return Err(issue("/delivery_point_id", "reference_not_found"));
        }
    }
    if let Some(container) = body.container_id {
        let filled: Option<(Option<Uuid>, Option<Uuid>)> = sqlx::query_as(
            "SELECT l.id, l.finished_product_id FROM container x \
             LEFT JOIN finished_goods_lots l ON l.packaging_run_line_id = x.last_fill_line_id \
                 AND l.deleted_at IS NULL \
             WHERE x.id = $1 AND x.deleted_at IS NULL",
        )
        .bind(container)
        .fetch_optional(&mut *tx)
        .await?;
        let (lot, product) = filled.ok_or_else(|| issue("/container_id", "reference_not_found"))?;
        // A given product of another beer: the container was filled again since.
        let fits = body.product_id.is_none() || product.is_none() || product == body.product_id;
        if scanned && body.lot_id.is_none() && fits {
            body.lot_id = lot;
        }
    }
    body.product_id = check_goods(tx, "", body.product_id, body.lot_id).await?;
    Ok(())
}

// --- return rows -------------------------------------------------------------------------

/// Returns; `$1` narrows them to the own records of a user.
const RETURN_SELECT: &str = "SELECT r.id, r.number, r.customer_id, k.legal_name AS customer_name, \
     r.complaint_id, r.warehouse_id, r.status, r.expected_on, r.received_at, r.decided_at, \
     r.cancel_reason, r.notes, r.compensation_kind, \
     r.compensation_amount::float8 AS compensation_amount, \
     r.compensation_currency::text AS compensation_currency, r.compensation_note, r.created_by, \
     r.version \
     FROM customer_returns r JOIN customers k ON k.id = r.customer_id \
     WHERE r.deleted_at IS NULL \
       AND ($1::uuid IS NULL OR r.created_by = $1 OR k.sales_rep_id = $1)";

#[derive(FromRow)]
struct LineRow {
    return_id: Uuid,
    #[sqlx(flatten)]
    line: ReturnLine,
}

#[derive(FromRow)]
struct MovementRow {
    return_line_id: Uuid,
    #[sqlx(flatten)]
    movement: ReturnMovement,
}

async fn lines_of(tx: &mut PgConnection, returns: &mut [CustomerReturn]) -> ApiResult<()> {
    let ids: Vec<Uuid> = returns.iter().map(|r| r.id).collect();
    let mut lines: Vec<LineRow> = sqlx::query_as(
        "SELECT i.return_id, i.id, i.line_no, i.product_id, p.name AS product_name, i.lot_id, \
             l.lot_code, i.quantity_expected, i.quantity_received, i.quantity_held \
         FROM customer_return_lines i LEFT JOIN finished_products p ON p.id = i.product_id \
         LEFT JOIN finished_goods_lots l ON l.id = i.lot_id \
         WHERE i.return_id = ANY($1) AND i.deleted_at IS NULL ORDER BY i.line_no",
    )
    .bind(&ids)
    .fetch_all(&mut *tx)
    .await?;
    let ids: Vec<Uuid> = lines.iter().map(|l| l.line.id).collect();
    let movements: Vec<MovementRow> = sqlx::query_as(
        "SELECT return_line_id, kind, quantity, reason, occurred_at, created_by \
         FROM customer_return_movements WHERE return_line_id = ANY($1) \
         ORDER BY occurred_at, id",
    )
    .bind(&ids)
    .fetch_all(tx)
    .await?;
    for m in movements {
        if let Some(l) = lines.iter_mut().find(|l| l.line.id == m.return_line_id) {
            l.line.movements.push(m.movement);
        }
    }
    for l in lines {
        if let Some(r) = returns.iter_mut().find(|r| r.id == l.return_id) {
            r.lines.push(l.line);
        }
    }
    Ok(())
}

async fn customer_return(
    tx: &mut PgConnection,
    id: Uuid,
    own: Option<Uuid>,
    lock: bool,
) -> ApiResult<CustomerReturn> {
    let lock = if lock { " FOR UPDATE OF r" } else { "" };
    let sql = sqlx::AssertSqlSafe(format!("{RETURN_SELECT} AND r.id = $2{lock}"));
    let mut row: CustomerReturn = sqlx::query_as(sql)
        .bind(own)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    lines_of(tx, std::slice::from_mut(&mut row)).await?;
    Ok(row)
}

/// Reads a return for a change: the lock, the version and the status that the change needs.
async fn return_to_change(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
    status: &str,
    (mode, headers): (Concurrency, &HeaderMap),
) -> ApiResult<CustomerReturn> {
    let before = customer_return(tx, id, own_only(ctx), true).await?;
    check_if_match(mode, headers, before.version, || {
        json!(before.clone().hide(ctx))
    })?;
    if before.status != status {
        return Err(conflict("/status", "not_allowed_in_status"));
    }
    Ok(before)
}

/// The audit value of a return. The reasons of the movements are free text, so they stay out.
fn return_value(row: &CustomerReturn) -> Value {
    let mut value = json!(row);
    if let Some(lines) = value.get_mut("lines").and_then(Value::as_array_mut) {
        for line in lines.iter_mut().filter_map(Value::as_object_mut) {
            line.remove("movements");
        }
    }
    value
}

/// Writes the audit row of a new or changed return and gives the return.
async fn return_changed(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
    before: Option<&CustomerReturn>,
    movement: Option<Value>,
) -> ApiResult<CustomerReturn> {
    let row = customer_return(tx, id, None, false).await?;
    let mut after = return_value(&row);
    if let Some(movement) = movement {
        after["movement"] = movement;
    }
    audit_masked(
        tx,
        ctx,
        (workspace(ctx)?, id),
        ("customer_return", RETURN_PERSONAL),
        before.map(return_value).as_ref(),
        &after,
    )
    .await?;
    Ok(row.hide(ctx))
}

/// Checks the text and the lines of a return and fills in the products of the lots.
async fn check_return(tx: &mut PgConnection, body: &mut NewCustomerReturn) -> ApiResult<()> {
    let mut issues = Vec::new();
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    if body.lines.is_empty() || body.lines.len() > MAX_LINES {
        issues.push(FieldIssue::new("/lines", "out_of_range"));
    }
    for (i, l) in body.lines.iter().take(MAX_LINES).enumerate() {
        if !(1..=MAX_QUANTITY).contains(&l.quantity_expected) {
            issues.push(FieldIssue::new(
                format!("/lines/{i}/quantity_expected"),
                "out_of_range",
            ));
        }
        if l.product_id.is_none() && l.lot_id.is_none() {
            issues.push(FieldIssue::new(
                format!("/lines/{i}/product_id"),
                "required",
            ));
        }
    }
    done(issues)?;
    check_warehouse(tx, body.warehouse_id).await?;
    for (i, l) in body.lines.iter_mut().enumerate() {
        l.product_id = check_goods(tx, &format!("/lines/{i}"), l.product_id, l.lot_id).await?;
    }
    Ok(())
}

/// Replaces the lines of an expected return.
async fn set_lines(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    return_id: Uuid,
    lines: &[NewReturnLine],
) -> ApiResult<()> {
    let (ws, user) = (workspace(ctx)?, ctx.identity.user_id);
    sqlx::query(
        "UPDATE customer_return_lines SET deleted_at = now(), updated_by = $2 \
         WHERE return_id = $1 AND deleted_at IS NULL",
    )
    .bind(return_id)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    for (i, l) in lines.iter().enumerate() {
        sqlx::query(
            "INSERT INTO customer_return_lines (id, workspace_id, return_id, line_no, product_id, \
                 lot_id, quantity_expected, created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(return_id)
        .bind(i32::try_from(i + 1).unwrap_or(i32::MAX))
        .bind(l.product_id)
        .bind(l.lot_id)
        .bind(l.quantity_expected)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    Ok(())
}

/// Sets the lot of a line after the check against its product.
async fn set_line_lot(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    at: &str,
    line: &ReturnLine,
    lot: Uuid,
) -> ApiResult<()> {
    let product = check_goods(tx, at, line.product_id, Some(lot)).await?;
    sqlx::query(
        "UPDATE customer_return_lines SET lot_id = $2, product_id = $3, updated_by = $4 \
         WHERE id = $1",
    )
    .bind(line.id)
    .bind(lot)
    .bind(product)
    .bind(ctx.identity.user_id)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

/// Adds a movement of a line and returns its identifier.
async fn move_goods(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    line_id: Uuid,
    (kind, quantity): (&str, i32),
    reason: Option<&str>,
) -> ApiResult<Uuid> {
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO customer_return_movements (id, workspace_id, return_line_id, kind, \
             quantity, reason, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(id)
    .bind(workspace(ctx)?)
    .bind(line_id)
    .bind(kind)
    .bind(quantity)
    .bind(reason)
    .bind(ctx.identity.user_id)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(id)
}

/// Puts packages back into their lot. The status of the lot does not change, so the goods of a
/// blocked lot or of a lot in quarantine stay off sale.
async fn put_back(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    lot_id: Uuid,
    quantity: i32,
    movement_id: Uuid,
) -> ApiResult<()> {
    let ws = workspace(ctx)?;
    let before = finished_stock::lot(tx, lot_id, true).await?;
    if before.status == "destroyed" {
        return Err(conflict("/lot_id", "lot_destroyed"));
    }
    sqlx::query(
        "INSERT INTO finished_goods_movements (id, workspace_id, lot_id, kind, quantity, \
             reference_kind, reference_id, created_by) \
         VALUES ($1, $2, $3, 'return', $4, 'customer_return_movement', $5, $6)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(lot_id)
    .bind(quantity)
    .bind(movement_id)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let after = finished_stock::lot(tx, lot_id, false).await?;
    audit(tx, ctx, ws, "finished_lot", lot_id, Some(&before), &after).await
}

// --- examples ----------------------------------------------------------------------------

fn complaint_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000a", "number": "SK-2027-00001",
        "customer_id": "0192f1c07a3b7000800000000000000b", "customer_name": "Example Bar Ltd",
        "delivery_point_id": null, "product_id": "0192f1c07a3b7000800000000000000c",
        "product_name": "Pale Ale 30 l keg", "lot_id": "0192f1c07a3b7000800000000000000d",
        "lot_code": "B-2026-014", "container_id": "0192f1c07a3b7000800000000000000e",
        "container_serial": "K-001", "kind": "carbonation", "severity": "medium",
        "status": "new", "description": "The beer is flat", "occurred_at": null,
        "reported_at": "2027-02-01T10:00:00Z", "resolved_at": null, "resolution": null,
        "deviation_id": null, "same_lot_count": 1, "compensation_kind": "none",
        "compensation_amount": null, "compensation_currency": null, "compensation_note": null,
        "created_by": "0192f1c07a3b7000800000000000000f", "version": 1
    })
}

fn complaint_detail_example() -> Value {
    let mut row = complaint_example();
    row["events"] = json!([{"status": "new", "note": null, "created_at": "2027-02-01T10:00:00Z",
        "created_by": "0192f1c07a3b7000800000000000000f"}]);
    row
}

fn return_example() -> Value {
    json!({
        "id": "0192f1c07a3b70008000000000000010", "number": "IA-2027-00001",
        "customer_id": "0192f1c07a3b7000800000000000000b", "customer_name": "Example Bar Ltd",
        "complaint_id": "0192f1c07a3b7000800000000000000a",
        "warehouse_id": "0192f1c07a3b70008000000000000011", "status": "received",
        "expected_on": "2027-02-03", "received_at": "2027-02-03T09:00:00Z", "decided_at": null,
        "cancel_reason": null, "notes": null, "compensation_kind": "none",
        "compensation_amount": null, "compensation_currency": null, "compensation_note": null,
        "created_by": "0192f1c07a3b7000800000000000000f", "version": 2,
        "lines": [{"id": "0192f1c07a3b70008000000000000012", "line_no": 1,
            "product_id": "0192f1c07a3b7000800000000000000c",
            "product_name": "Pale Ale 30 l keg", "lot_id": "0192f1c07a3b7000800000000000000d",
            "lot_code": "B-2026-014", "quantity_expected": 2, "quantity_received": 2,
            "quantity_held": 2,
            "movements": [{"kind": "receive", "quantity": 2, "reason": null,
                "occurred_at": "2027-02-03T09:00:00Z",
                "created_by": "0192f1c07a3b7000800000000000000f"}]}]
    })
}

fn report_example() -> Value {
    json!({"key": "carbonation", "label": "carbonation", "total": 3, "open": 1,
        "mean_resolution_hours": 52.5})
}

// --- complaints --------------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/complaints",
    tag = "trade",
    operation_id = "complaint_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ComplaintFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of complaints", body = Page<Complaint>,
        example = json!({"items": [complaint_example()], "next_cursor": null})))
)]
pub async fn complaint_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<ComplaintFilter>,
) -> ApiResult<Json<Page<Complaint>>> {
    ctx.require(VIEW_PERMISSION)?;
    one_of("status", filter.status.as_deref(), STATUSES)?;
    one_of("kind", filter.kind.as_deref(), KINDS)?;
    one_of("severity", filter.severity.as_deref(), SEVERITIES)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{COMPLAINT_SELECT} AND ($2::text IS NULL OR c.status = $2) \
           AND ($3::text IS NULL OR c.kind = $3) \
           AND ($4::text IS NULL OR c.severity = $4) \
           AND ($5::uuid IS NULL OR c.customer_id = $5) \
           AND ($6::uuid IS NULL OR c.product_id = $6) \
           AND ($7::uuid IS NULL OR c.lot_id = $7) \
           AND ($8::uuid IS NULL OR c.id {cmp} $8) ORDER BY c.id {dir} LIMIT $9"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Complaint> = sqlx::query_as(sql)
        .bind(own_only(&ctx))
        .bind(filter.status.as_deref())
        .bind(filter.kind.as_deref())
        .bind(filter.severity.as_deref())
        .bind(filter.customer_id)
        .bind(filter.product_id)
        .bind(filter.lot_id)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    let rows = rows.into_iter().map(|r| r.hide(&ctx)).collect();
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/complaints",
    tag = "trade",
    operation_id = "complaint_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewComplaint,
    responses((status = 201, description = "The complaint", body = ComplaintDetail,
        example = json!(complaint_detail_example())))
)]
pub async fn complaint_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(mut body): ApiJson<NewComplaint>,
) -> ApiResult<Response> {
    ctx.require(CREATE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    check_customer(&mut tx, &ctx, body.customer_id).await?;
    check_complaint(&mut tx, &mut body, true).await?;
    let number = next_number(&mut tx, ws, "complaint", "SK").await?;
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO complaints (id, workspace_id, number, customer_id, delivery_point_id, \
             product_id, lot_id, container_id, kind, severity, description, occurred_at, \
             created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13)",
    )
    .bind(id)
    .bind(ws)
    .bind(number)
    .bind(body.customer_id)
    .bind(body.delivery_point_id)
    .bind(body.product_id)
    .bind(body.lot_id)
    .bind(body.container_id)
    .bind(&body.kind)
    .bind(&body.severity)
    .bind(&body.description)
    .bind(body.occurred_at)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    add_event(&mut tx, &ctx, id, "new", None).await?;
    let row = complaint(&mut tx, id, None, false).await?;
    audit_masked(
        &mut tx,
        &ctx,
        (ws, id),
        ("complaint", COMPLAINT_PERSONAL),
        None,
        &row,
    )
    .await?;
    let row = complaint_detail(&mut tx, &ctx, row).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/complaints/{id}"),
        row.complaint.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/complaints/report",
    tag = "trade",
    operation_id = "complaint_report",
    params(("workspace_id" = Uuid, Path, description = "Workspace"), ReportFilter),
    responses((status = 200, description = "Up to 500 groups, the largest first",
        body = [ComplaintReportRow], example = json!([report_example()])))
)]
pub async fn complaint_report(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(filter): ApiQuery<ReportFilter>,
) -> ApiResult<Json<Vec<ComplaintReportRow>>> {
    ctx.require(VIEW_PERMISSION)?;
    let (key, label) = match filter.group_by.as_str() {
        "kind" => ("kind", "kind"),
        "product" => ("product_id::text", "product_name"),
        "lot" => ("lot_id::text", "lot_code"),
        "customer" => ("customer_id::text", "customer_name"),
        _ => return Err(issue("group_by", "invalid_value")),
    };
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {key} AS key, max({label}) AS label, count(*) AS total, \
             count(*) FILTER (WHERE status <> 'closed') AS open, \
             (avg(extract(epoch FROM resolved_at - reported_at)) / 3600)::float8 \
                 AS mean_resolution_hours \
         FROM ({COMPLAINT_SELECT} \
             AND ($2::date IS NULL OR c.reported_at >= $2::date::timestamp AT TIME ZONE 'UTC') \
             AND ($3::date IS NULL \
                  OR c.reported_at < ($3::date + 1)::timestamp AT TIME ZONE 'UTC')) q \
         GROUP BY 1 ORDER BY total DESC, 1 LIMIT 500"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<ComplaintReportRow> = sqlx::query_as(sql)
        .bind(own_only(&ctx))
        .bind(filter.from)
        .bind(filter.until)
        .fetch_all(&mut *tx)
        .await?;
    if filter.group_by == "customer" && !sees_customers(&ctx) {
        for row in &mut rows {
            row.label = None;
        }
    }
    Ok(Json(rows))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/complaints/{id}",
    tag = "trade",
    operation_id = "complaint_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Complaint")
    ),
    responses((status = 200, description = "The complaint", body = ComplaintDetail,
        example = json!(complaint_detail_example())))
)]
pub async fn complaint_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = complaint(&mut tx, id, own_only(&ctx), false).await?;
    let row = complaint_detail(&mut tx, &ctx, row).await?;
    // No `304`: the count of the same lot changes without the version.
    Ok(record_response(StatusCode::OK, row.complaint.version, &row))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/complaints/{id}",
    tag = "trade",
    operation_id = "complaint_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Complaint")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated complaint", body = ComplaintDetail,
        example = json!(complaint_detail_example())))
)]
pub async fn complaint_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = complaint_to_change(&mut tx, &ctx, id, Concurrency::FieldLww, &headers).await?;
    let mut body: NewComplaint = patched(&before, COMPLAINT_FIELDS, &patch)?;
    let scanned = body.container_id != before.container_id;
    // The lot of the old container says nothing about the new one. The new container gives its
    // own lot and product; without them the lot is not known and the product stays.
    if scanned && before.container_id.is_some() && body.container_id.is_some() {
        if patch.get("lot_id").is_none() {
            body.lot_id = None;
        }
        if patch.get("product_id").is_none() {
            body.product_id = None;
        }
    }
    check_complaint(&mut tx, &mut body, scanned).await?;
    if patch.get("product_id").is_none() {
        body.product_id = body.product_id.or(before.product_id);
    }
    // The deviation record belongs to the batch of the lot.
    if before.deviation_id.is_some() && body.lot_id != before.lot_id {
        return Err(conflict("/lot_id", "deviation_open"));
    }
    sqlx::query(
        "UPDATE complaints SET delivery_point_id = $2, product_id = $3, lot_id = $4, \
             container_id = $5, kind = $6, severity = $7, description = $8, occurred_at = $9, \
             updated_by = $10 WHERE id = $1",
    )
    .bind(id)
    .bind(body.delivery_point_id)
    .bind(body.product_id)
    .bind(body.lot_id)
    .bind(body.container_id)
    .bind(&body.kind)
    .bind(&body.severity)
    .bind(&body.description)
    .bind(body.occurred_at)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = complaint_changed(&mut tx, &ctx, &before).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.complaint.version, &row))
}

fn next_status(from: &str) -> Option<&'static str> {
    let at = STATUSES.iter().position(|s| *s == from)?;
    STATUSES.get(at + 1).copied()
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/complaints/{id}/status",
    tag = "trade",
    operation_id = "complaint_status",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Complaint"),
        ("If-Match" = String, Header, description = "Version of the complaint")
    ),
    request_body = ComplaintStep,
    responses((status = 200, description = "The complaint after the step", body = ComplaintDetail,
        example = json!(complaint_detail_example())))
)]
pub async fn complaint_status(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ComplaintStep>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    if !STATUSES.contains(&body.status.as_str()) {
        return Err(issue("/status", "invalid_value"));
    }
    let closes = body.status == "closed";
    let note = if closes || body.status == "applying" {
        Some(reason_of("/note", body.note.as_deref(), 2000)?)
    } else {
        let mut issues = Vec::new();
        optional(&mut issues, "/note", body.note.as_deref(), 2000);
        done(issues)?;
        body.note.clone()
    };
    let mut tx = ctx.begin(&state.db).await?;
    let before = complaint_to_change(&mut tx, &ctx, id, Concurrency::Optimistic, &headers).await?;
    if next_status(&before.status) != Some(body.status.as_str()) {
        return Err(conflict("/status", "invalid_transition"));
    }
    if closes {
        // A new return takes a lock on the complaint first, so none appears now.
        let open: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM customer_returns WHERE complaint_id = $1 \
                 AND status IN ('expected', 'received') AND deleted_at IS NULL)",
        )
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
        if open {
            return Err(conflict("/status", "return_open"));
        }
    }
    sqlx::query(
        "UPDATE complaints SET status = $2, resolved_at = CASE WHEN $3 THEN now() END, \
             resolution = CASE WHEN $3 THEN $4 END, updated_by = $5 WHERE id = $1",
    )
    .bind(id)
    .bind(&body.status)
    .bind(closes)
    .bind(&note)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    add_event(&mut tx, &ctx, id, &body.status, note.as_deref()).await?;
    let row = complaint_changed(&mut tx, &ctx, &before).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.complaint.version, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/complaints/{id}/deviation",
    tag = "trade",
    operation_id = "complaint_deviation",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Complaint"),
        ("If-Match" = String, Header, description = "Version of the complaint")
    ),
    responses((status = 200, description = "The complaint with a new deviation record on the \
        batch of its lot", body = ComplaintDetail, example = json!(complaint_detail_example())))
)]
pub async fn complaint_deviation(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = complaint_to_change(&mut tx, &ctx, id, Concurrency::Optimistic, &headers).await?;
    if before.deviation_id.is_some() {
        return Err(conflict("/deviation_id", "deviation_open"));
    }
    let batch: Option<Uuid> = sqlx::query_scalar(
        "SELECT r.batch_id FROM finished_goods_lots l \
         JOIN packaging_run_lines r ON r.id = l.packaging_run_line_id WHERE l.id = $1",
    )
    .bind(before.lot_id)
    .fetch_optional(&mut *tx)
    .await?;
    let batch = batch.ok_or_else(|| conflict("/lot_id", "lot_unknown"))?;
    let severity = match before.severity.as_str() {
        "critical" => "critical",
        "high" => "major",
        _ => "minor",
    };
    let deviation = Uuid::now_v7();
    // Only the number: the text of the customer stays in the complaint.
    sqlx::query(
        "INSERT INTO deviations (id, workspace_id, batch_id, kind, description, severity, \
             created_by, updated_by) VALUES ($1, $2, $3, 'customer_complaint', $4, $5, $6, $6)",
    )
    .bind(deviation)
    .bind(ws)
    .bind(batch)
    .bind(&before.number)
    .bind(severity)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    sqlx::query("UPDATE complaints SET deviation_id = $2, updated_by = $3 WHERE id = $1")
        .bind(id)
        .bind(deviation)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    let row = complaint_changed(&mut tx, &ctx, &before).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.complaint.version, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/complaints/{id}/compensation",
    tag = "trade",
    operation_id = "complaint_compensation",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Complaint"),
        ("If-Match" = String, Header, description = "Version of the complaint")
    ),
    request_body = NewCompensation,
    responses((status = 200, description = "The complaint with its compensation",
        body = ComplaintDetail, example = json!(complaint_detail_example())))
)]
pub async fn complaint_compensation(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<NewCompensation>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    ctx.require(customers::OFFICE_PERMISSION)?;
    check_compensation(&body)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = complaint_to_change(&mut tx, &ctx, id, Concurrency::Optimistic, &headers).await?;
    if !matches!(before.status.as_str(), "decision" | "applying") {
        return Err(conflict("/status", "not_allowed_in_status"));
    }
    if body.kind != "none" {
        let given: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM customer_returns WHERE complaint_id = $1 \
                 AND compensation_kind <> 'none' AND deleted_at IS NULL)",
        )
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
        if given {
            return Err(conflict("/kind", "already_compensated"));
        }
    }
    set_compensation(&mut tx, &ctx, "complaints", id, &body).await?;
    let row = complaint_changed(&mut tx, &ctx, &before).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.complaint.version, &row))
}

// --- returns -----------------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/customer-returns",
    tag = "trade",
    operation_id = "customerreturn_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ReturnFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of returns", body = Page<CustomerReturn>,
        example = json!({"items": [return_example()], "next_cursor": null})))
)]
pub async fn customerreturn_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<ReturnFilter>,
) -> ApiResult<Json<Page<CustomerReturn>>> {
    ctx.require(VIEW_PERMISSION)?;
    one_of("status", filter.status.as_deref(), RETURN_STATUSES)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{RETURN_SELECT} AND ($2::text IS NULL OR r.status = $2) \
           AND ($3::uuid IS NULL OR r.customer_id = $3) \
           AND ($4::uuid IS NULL OR r.complaint_id = $4) \
           AND ($5::uuid IS NULL OR r.id {cmp} $5) ORDER BY r.id {dir} LIMIT $6"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<CustomerReturn> = sqlx::query_as(sql)
        .bind(own_only(&ctx))
        .bind(filter.status.as_deref())
        .bind(filter.customer_id)
        .bind(filter.complaint_id)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    lines_of(&mut tx, &mut rows).await?;
    let rows = rows.into_iter().map(|r| r.hide(&ctx)).collect();
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/customer-returns",
    tag = "trade",
    operation_id = "customerreturn_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewCustomerReturn,
    responses((status = 201, description = "The expected return", body = CustomerReturn,
        example = json!(return_example())))
)]
pub async fn customerreturn_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(mut body): ApiJson<NewCustomerReturn>,
) -> ApiResult<Response> {
    ctx.require(RETURN_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    check_customer(&mut tx, &ctx, body.customer_id).await?;
    if let Some(complaint) = body.complaint_id {
        let status: Option<String> = sqlx::query_scalar(
            "SELECT status FROM complaints \
             WHERE id = $1 AND customer_id = $2 AND deleted_at IS NULL FOR SHARE",
        )
        .bind(complaint)
        .bind(body.customer_id)
        .fetch_optional(&mut *tx)
        .await?;
        match status.as_deref() {
            None => return Err(issue("/complaint_id", "reference_not_found")),
            Some("closed") => return Err(conflict("/complaint_id", "complaint_closed")),
            Some(_) => {}
        }
    }
    check_return(&mut tx, &mut body).await?;
    let number = next_number(&mut tx, ws, "customer_return", "IA").await?;
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO customer_returns (id, workspace_id, number, customer_id, complaint_id, \
             warehouse_id, expected_on, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(number)
    .bind(body.customer_id)
    .bind(body.complaint_id)
    .bind(body.warehouse_id)
    .bind(body.expected_on)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    set_lines(&mut tx, &ctx, id, &body.lines).await?;
    let row = return_changed(&mut tx, &ctx, id, None, None).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/customer-returns/{id}"),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/customer-returns/{id}",
    tag = "trade",
    operation_id = "customerreturn_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Return")
    ),
    responses((status = 200, description = "The return", body = CustomerReturn,
        example = json!(return_example())))
)]
pub async fn customerreturn_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Response> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = customer_return(&mut tx, id, own_only(&ctx), false).await?;
    let row = row.hide(&ctx);
    Ok(record_response(StatusCode::OK, row.version, &row))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/customer-returns/{id}",
    tag = "trade",
    operation_id = "customerreturn_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Return")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated expected return", body = CustomerReturn,
        example = json!(return_example())))
)]
pub async fn customerreturn_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(RETURN_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let mode = (Concurrency::FieldLww, &headers);
    let before = return_to_change(&mut tx, &ctx, id, "expected", mode).await?;
    let mut body: NewCustomerReturn = patched(&before, RETURN_FIELDS, &patch)?;
    check_return(&mut tx, &mut body).await?;
    sqlx::query(
        "UPDATE customer_returns SET warehouse_id = $2, expected_on = $3, notes = $4, \
             updated_by = $5 WHERE id = $1",
    )
    .bind(id)
    .bind(body.warehouse_id)
    .bind(body.expected_on)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    if patch.get("lines").is_some() {
        set_lines(&mut tx, &ctx, id, &body.lines).await?;
    }
    let row = return_changed(&mut tx, &ctx, id, Some(&before), None).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.version, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/customer-returns/{id}/receive",
    tag = "trade",
    operation_id = "customerreturn_receive",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Return"),
        ("If-Match" = String, Header, description = "Version of the return")
    ),
    request_body = ReturnReceipt,
    responses((status = 200, description = "The return; its goods wait for a decision",
        body = CustomerReturn, example = json!(return_example())))
)]
pub async fn customerreturn_receive(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ReturnReceipt>,
) -> ApiResult<Response> {
    ctx.require(RETURN_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let mode = (Concurrency::Optimistic, &headers);
    let before = return_to_change(&mut tx, &ctx, id, "expected", mode).await?;
    let mut issues = Vec::new();
    let warehouse = body.warehouse_id.or(before.warehouse_id);
    if warehouse.is_none() {
        issues.push(FieldIssue::new("/warehouse_id", "required"));
    }
    for (i, l) in body.lines.iter().enumerate() {
        if !(0..=MAX_QUANTITY).contains(&l.quantity) {
            issues.push(FieldIssue::new(
                format!("/lines/{i}/quantity"),
                "out_of_range",
            ));
        }
        let field = format!("/lines/{i}/line_id");
        if !before.lines.iter().any(|b| b.id == l.line_id) {
            issues.push(FieldIssue::new(field, "reference_not_found"));
        } else if body.lines.iter().take(i).any(|o| o.line_id == l.line_id) {
            issues.push(FieldIssue::new(field, "duplicate"));
        }
    }
    // Nothing arrived: cancel the return.
    if body.lines.iter().all(|l| l.quantity == 0) {
        issues.push(FieldIssue::new("/lines", "required"));
    }
    done(issues)?;
    check_warehouse(&mut tx, warehouse).await?;
    sqlx::query(
        "UPDATE customer_returns SET status = 'received', received_at = now(), \
             warehouse_id = $2, updated_by = $3 WHERE id = $1",
    )
    .bind(id)
    .bind(warehouse)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    for (i, l) in body.lines.iter().enumerate() {
        let Some(line) = before.lines.iter().find(|b| b.id == l.line_id) else {
            continue;
        };
        if let Some(lot) = l.lot_id.filter(|lot| line.lot_id != Some(*lot)) {
            set_line_lot(&mut tx, &ctx, &format!("/lines/{i}"), line, lot).await?;
        }
        if l.quantity > 0 {
            move_goods(&mut tx, &ctx, line.id, ("receive", l.quantity), None).await?;
        }
    }
    let row = return_changed(&mut tx, &ctx, id, Some(&before), None).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.version, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/customer-returns/{id}/cancel",
    tag = "trade",
    operation_id = "customerreturn_cancel",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Return"),
        ("If-Match" = String, Header, description = "Version of the return")
    ),
    request_body = ReturnCancellation,
    responses((status = 200, description = "The cancelled return. Only an expected return can be \
        cancelled", body = CustomerReturn, example = json!(return_example())))
)]
pub async fn customerreturn_cancel(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ReturnCancellation>,
) -> ApiResult<Response> {
    ctx.require(RETURN_PERMISSION)?;
    let reason = reason_of("/reason", Some(&body.reason), 500)?;
    let mut tx = ctx.begin(&state.db).await?;
    let mode = (Concurrency::Optimistic, &headers);
    let before = return_to_change(&mut tx, &ctx, id, "expected", mode).await?;
    if before.compensation_kind != "none" {
        return Err(conflict("/status", "already_compensated"));
    }
    sqlx::query(
        "UPDATE customer_returns SET status = 'cancelled', cancel_reason = $2, updated_by = $3 \
         WHERE id = $1",
    )
    .bind(id)
    .bind(reason)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = return_changed(&mut tx, &ctx, id, Some(&before), None).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.version, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/customer-returns/{id}/decisions",
    tag = "trade",
    operation_id = "customerreturn_decide",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Return"),
        ("If-Match" = String, Header, description = "Version of the return")
    ),
    request_body = ReturnDecision,
    responses((status = 200, description = "The return after the decision. It is `decided` when \
        no package waits", body = CustomerReturn, example = json!(return_example())))
)]
pub async fn customerreturn_decide(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<ReturnDecision>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    ctx.require(RETURN_PERMISSION)?;
    if !DECISIONS.contains(&body.decision.as_str()) {
        return Err(issue("/decision", "invalid_value"));
    }
    let resellable = body.decision == "resellable";
    let reason = if resellable {
        ctx.require(RELEASE_PERMISSION)?;
        let mut issues = Vec::new();
        optional(&mut issues, "/reason", body.reason.as_deref(), 500);
        done(issues)?;
        body.reason.clone()
    } else {
        Some(reason_of("/reason", body.reason.as_deref(), 500)?)
    };
    let mut tx = ctx.begin(&state.db).await?;
    let mode = (Concurrency::Optimistic, &headers);
    let before = return_to_change(&mut tx, &ctx, id, "received", mode).await?;
    let line = before
        .lines
        .iter()
        .find(|l| l.id == body.line_id)
        .ok_or_else(|| issue("/line_id", "reference_not_found"))?;
    if body.quantity < 1 {
        return Err(issue("/quantity", "out_of_range"));
    }
    if body.quantity > line.quantity_held {
        return Err(conflict("/quantity", "insufficient_stock"));
    }
    if let Some(lot) = body.lot_id.filter(|lot| line.lot_id != Some(*lot)) {
        if line.lot_id.is_some() {
            return Err(conflict("/lot_id", "lot_already_set"));
        }
        set_line_lot(&mut tx, &ctx, "", line, lot).await?;
    }
    let moved = (body.decision.as_str(), body.quantity);
    let movement = move_goods(&mut tx, &ctx, line.id, moved, reason.as_deref()).await?;
    if resellable {
        let lot = line
            .lot_id
            .or(body.lot_id)
            .ok_or_else(|| issue("/lot_id", "required"))?;
        put_back(&mut tx, &ctx, lot, body.quantity, movement).await?;
    }
    let held: i64 = before
        .lines
        .iter()
        .map(|l| i64::from(l.quantity_held))
        .sum();
    // Also the version of the return changes with every decision.
    sqlx::query(
        "UPDATE customer_returns SET status = CASE WHEN $2 THEN 'decided' ELSE status END, \
             decided_at = CASE WHEN $2 THEN now() END, updated_by = $3 WHERE id = $1",
    )
    .bind(id)
    .bind(held == i64::from(body.quantity))
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let movement = json!({"line_id": line.id, "kind": body.decision, "quantity": body.quantity});
    let row = return_changed(&mut tx, &ctx, id, Some(&before), Some(movement)).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.version, &row))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/customer-returns/{id}/compensation",
    tag = "trade",
    operation_id = "customerreturn_compensation",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Return"),
        ("If-Match" = String, Header, description = "Version of the return")
    ),
    request_body = NewCompensation,
    responses((status = 200, description = "The return with its compensation",
        body = CustomerReturn, example = json!(return_example())))
)]
pub async fn customerreturn_compensation(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<NewCompensation>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    ctx.require(customers::OFFICE_PERMISSION)?;
    check_compensation(&body)?;
    let mut tx = ctx.begin(&state.db).await?;
    // The complaint first, as its own compensation does. The complaint of a return is fixed.
    let complaint: Option<(String, String)> = sqlx::query_as(
        "SELECT status, compensation_kind FROM complaints \
         WHERE id = (SELECT complaint_id FROM customer_returns WHERE id = $1) FOR UPDATE",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?;
    let before = customer_return(&mut tx, id, own_only(&ctx), true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before.clone().hide(&ctx))
    })?;
    if before.status == "cancelled" {
        return Err(conflict("/status", "not_allowed_in_status"));
    }
    if let Some((status, kind)) = complaint {
        if status == "closed" {
            return Err(conflict("/complaint_id", "complaint_closed"));
        }
        if kind != "none" && body.kind != "none" {
            return Err(conflict("/kind", "already_compensated"));
        }
    }
    set_compensation(&mut tx, &ctx, "customer_returns", id, &body).await?;
    let row = return_changed(&mut tx, &ctx, id, Some(&before), None).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.version, &row))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/complaints"), post(complaint_create))
            .route(
                &format!("{WS}/customer-returns"),
                post(customerreturn_create),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/complaints"), get(complaint_list))
        .route(&format!("{WS}/complaints/report"), get(complaint_report))
        .route(
            &format!("{WS}/complaints/{{id}}"),
            get(complaint_get).patch(complaint_update),
        )
        .route(
            &format!("{WS}/complaints/{{id}}/status"),
            post(complaint_status),
        )
        .route(
            &format!("{WS}/complaints/{{id}}/deviation"),
            post(complaint_deviation),
        )
        .route(
            &format!("{WS}/complaints/{{id}}/compensation"),
            post(complaint_compensation),
        )
        .route(&format!("{WS}/customer-returns"), get(customerreturn_list))
        .route(
            &format!("{WS}/customer-returns/{{id}}"),
            get(customerreturn_get).patch(customerreturn_update),
        )
        .route(
            &format!("{WS}/customer-returns/{{id}}/receive"),
            post(customerreturn_receive),
        )
        .route(
            &format!("{WS}/customer-returns/{{id}}/cancel"),
            post(customerreturn_cancel),
        )
        .route(
            &format!("{WS}/customer-returns/{{id}}/decisions"),
            post(customerreturn_decide),
        )
        .route(
            &format!("{WS}/customer-returns/{{id}}/compensation"),
            post(customerreturn_compensation),
        );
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

    const VIEW: Option<&str> = Some(super::VIEW_PERMISSION);
    const NEW: Option<&str> = Some(super::CREATE_PERMISSION);
    const MANAGE: Option<&str> = Some(super::MANAGE_PERMISSION);
    const RETURN: Option<&str> = Some(super::RETURN_PERMISSION);
    const LWW: Option<Concurrency> = Some(Concurrency::FieldLww);
    const MATCH: Option<Concurrency> = Some(Concurrency::Optimistic);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("complaint_list", VIEW, None, READ),
        file_op("complaint_create", NEW, None, CREATE),
        file_op("complaint_report", VIEW, None, READ),
        file_op("complaint_get", VIEW, None, READ),
        file_op("complaint_update", MANAGE, LWW, UPDATE),
        file_op("complaint_status", MANAGE, MATCH, STEP),
        file_op("complaint_deviation", MANAGE, MATCH, STEP),
        file_op("complaint_compensation", MANAGE, MATCH, STEP),
        file_op("customerreturn_list", VIEW, None, READ),
        file_op("customerreturn_create", RETURN, None, CREATE),
        file_op("customerreturn_get", VIEW, None, READ),
        file_op("customerreturn_update", RETURN, LWW, UPDATE),
        file_op("customerreturn_receive", RETURN, MATCH, STEP),
        file_op("customerreturn_cancel", RETURN, MATCH, STEP),
        file_op("customerreturn_decide", MANAGE, MATCH, STEP),
        file_op("customerreturn_compensation", MANAGE, MATCH, STEP),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        complaint_list,
        complaint_create,
        complaint_report,
        complaint_get,
        complaint_update,
        complaint_status,
        complaint_deviation,
        complaint_compensation,
        customerreturn_list,
        customerreturn_create,
        customerreturn_get,
        customerreturn_update,
        customerreturn_receive,
        customerreturn_cancel,
        customerreturn_decide,
        customerreturn_compensation
    ),
    components(schemas(
        Complaint,
        ComplaintEvent,
        ComplaintDetail,
        NewComplaint,
        ComplaintStep,
        NewCompensation,
        ReturnMovement,
        ReturnLine,
        CustomerReturn,
        NewReturnLine,
        NewCustomerReturn,
        ReceivedLine,
        ReturnReceipt,
        ReturnCancellation,
        ReturnDecision,
        ComplaintReportRow
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "complaints",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
