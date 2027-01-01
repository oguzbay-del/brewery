//! The export to the accounting (PS10, #2272, migrations 0304 and 0320): deliveries, returns,
//! deposit movements and accepted purchase lines as an Excel or a CSV file.
//!
//! An export is a list of rows that never changes. A row is also the mark that the record went to
//! the accounting: a record gets one `record` row, and the next export leaves it out. So a retry
//! marks nothing twice, and the file of an export can be read again at any time.
//!
//! When a record changes after its export, the next export of that kind takes the old row back with
//! a `reversal` (the same row with negative amounts) and writes the new values as a `replacement`.
//! This does not depend on the period, because the correction belongs to a closed period. A new
//! name or code of a card is not a correction.
//!
//! There is no invoice, payment or balance here. The files show prices, deposits and tax numbers:
//! only `accounting.export` opens them, with `sales.view` or `purchasing.view` and `cost.view`.

use std::collections::{BTreeMap, BTreeSet};
use std::fmt::Write;

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
};
use chrono::{DateTime, NaiveDate, Utc};
use interchange::csv;
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::{FromRow, PgConnection};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    customers::{own_only, require_view},
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue},
    keg_statement::{XlsxFile, attachment, workbook, xml},
    library::{created_response, id_cursor, issue, not_found, paging, workspace},
    pagination::{ListParams, Page},
    recipe_org::conflict,
    trade_master::{audit, constraint_error, done, text},
};

pub(crate) const EXPORT_PERMISSION: &str = "accounting.export";
const KINDS: [&str; 4] = ["delivery", "return", "deposit", "purchase"];
/// Rows in one export.
const MAX_ROWS: u64 = 20_000;
const MAX_COLUMNS: usize = 60;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FieldType {
    Text,
    Date,
    Number,
    /// A number that changes its sign in a reversal.
    Signed,
}

use FieldType::{Date, Number, Signed, Text};

/// The fields that a column can show.
const FIELDS: &[(&str, FieldType)] = &[
    ("row_type", Text),
    ("record_type", Text),
    ("record_id", Text),
    ("date", Date),
    ("exported_on", Date),
    ("document_number", Text),
    ("order_number", Text),
    ("party_code", Text),
    ("party_name", Text),
    ("party_tax_number", Text),
    ("party_tax_office", Text),
    ("product_code", Text),
    ("product_name", Text),
    ("lot_code", Text),
    ("keg_serial", Text),
    ("quantity", Signed),
    ("unit", Text),
    ("volume_l", Signed),
    ("unit_price", Number),
    ("discount_pct", Number),
    ("tax_rate", Number),
    ("net_amount", Signed),
    ("tax_amount", Signed),
    ("total_amount", Signed),
    ("currency", Text),
];

fn field_type(field: &str) -> Option<FieldType> {
    FIELDS.iter().find(|(f, _)| *f == field).map(|(_, t)| *t)
}

/// The columns of a kind without a saved mapping.
fn default_fields(kind: &str) -> &'static [&'static str] {
    match kind {
        "delivery" => &[
            "row_type",
            "record_type",
            "date",
            "document_number",
            "order_number",
            "party_code",
            "party_name",
            "party_tax_number",
            "product_code",
            "product_name",
            "lot_code",
            "quantity",
            "unit_price",
            "discount_pct",
            "tax_rate",
            "net_amount",
            "tax_amount",
            "total_amount",
            "currency",
        ],
        "return" => &[
            "row_type",
            "record_type",
            "date",
            "document_number",
            "party_code",
            "party_name",
            "party_tax_number",
            "product_code",
            "product_name",
            "lot_code",
            "quantity",
            "total_amount",
            "currency",
        ],
        "deposit" => &[
            "row_type",
            "record_type",
            "date",
            "party_code",
            "party_name",
            "party_tax_number",
            "keg_serial",
            "total_amount",
            "currency",
        ],
        _ => &[
            "row_type",
            "date",
            "order_number",
            "party_code",
            "party_name",
            "party_tax_number",
            "product_code",
            "product_name",
            "quantity",
            "unit",
            "unit_price",
            "discount_pct",
            "tax_rate",
            "net_amount",
            "tax_amount",
            "total_amount",
            "currency",
        ],
    }
}

// --- representations ---------------------------------------------------------------------

/// A column of the file: give `field` or `constant`.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ExportColumn {
    /// Head of the column, 1 to 64 characters.
    pub header: String,
    /// The field that the column shows, one of `fields`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub field: Option<String>,
    /// A text that is the same in every row, such as an account code; up to 200 characters.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub constant: Option<String>,
}

/// Body of a mapping.
#[derive(Debug, Clone, Serialize, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewExportMapping {
    /// 1 to 60 columns, in the order of the file.
    pub columns: Vec<ExportColumn>,
    /// `iso` (2027-01-31, default), `dmy` (31.01.2027) or `mdy` (01/31/2027).
    #[serde(default = "iso")]
    pub date_format: String,
    /// `dot` (default) or `comma`. An Excel file has real numbers and does not use it.
    #[serde(default = "dot")]
    pub decimal_separator: String,
}

fn iso() -> String {
    "iso".to_owned()
}

fn dot() -> String {
    "dot".to_owned()
}

/// The columns of the files of one kind.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ExportMapping {
    /// `delivery`, `return`, `deposit` or `purchase`.
    pub kind: String,
    /// The columns in the order of the file.
    pub columns: Vec<ExportColumn>,
    /// `iso`, `dmy` or `mdy`.
    pub date_format: String,
    /// `dot` or `comma`.
    pub decimal_separator: String,
    /// `false` while the kind has the default columns.
    pub saved: bool,
    /// The fields that a column can show.
    pub fields: Vec<String>,
}

/// Body of an export.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewAccountingExport {
    /// `delivery`, `return`, `deposit` or `purchase`.
    pub kind: String,
    /// First day, in the time zone of the workspace.
    pub from: NaiveDate,
    /// Last day; at most 366 days after the first.
    pub to: NaiveDate,
    /// Only this customer. Not for `purchase`.
    pub customer_id: Option<Uuid>,
    /// Only this supplier. Only for `purchase`.
    pub supplier_id: Option<Uuid>,
}

/// One export.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct AccountingExport {
    /// Identifier.
    pub id: Uuid,
    /// `delivery`, `return`, `deposit` or `purchase`.
    pub kind: String,
    /// First day.
    #[sqlx(rename = "period_start")]
    pub from: NaiveDate,
    /// Last day.
    #[sqlx(rename = "period_end")]
    pub to: NaiveDate,
    /// The customer of the filter.
    pub customer_id: Option<Uuid>,
    /// The supplier of the filter.
    pub supplier_id: Option<Uuid>,
    /// Name of the customer or the supplier of the filter.
    pub party_name: Option<String>,
    /// Records that went out for the first time.
    pub records: i64,
    /// Correction rows: reversals and replacements.
    pub corrections: i64,
    /// When.
    pub created_at: DateTime<Utc>,
    /// Who.
    pub created_by: Option<Uuid>,
}

/// Filter of the exports.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct ExportFilter {
    /// `delivery`, `return`, `deposit` or `purchase`.
    pub kind: Option<String>,
}

/// Format of the file.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct ExportFileQuery {
    /// `xlsx` (default) or `csv`.
    pub format: Option<String>,
}

// --- permissions -------------------------------------------------------------------------

/// Whether the caller can export the kind. A caller that sees only own customers or own stops
/// cannot, because an export has the records of everybody.
fn may(ctx: &RequestContext, kind: &str) -> bool {
    ctx.has_permission(EXPORT_PERMISSION)
        && if kind == "purchase" {
            ctx.has_permission("purchasing.view") && ctx.has_permission("cost.view")
        } else {
            require_view(ctx).is_ok() && own_only(ctx).is_none()
        }
}

fn check_kind(ctx: &RequestContext, field: &str, kind: &str) -> ApiResult<()> {
    ctx.require(EXPORT_PERMISSION)?;
    if !KINDS.contains(&kind) {
        return Err(issue(field, "invalid_value"));
    }
    if may(ctx, kind) {
        Ok(())
    } else {
        Err(ApiError::new(ErrorCode::Forbidden))
    }
}

// --- mapping -----------------------------------------------------------------------------

/// The mapping and its version; version 0 for the default columns.
async fn mapping(tx: &mut PgConnection, kind: &str) -> ApiResult<(ExportMapping, i64)> {
    let row: Option<(sqlx::types::Json<Vec<ExportColumn>>, String, String, i64)> = sqlx::query_as(
        "SELECT columns, date_format, decimal_separator, version \
         FROM accounting_export_mappings WHERE export_kind = $1",
    )
    .bind(kind)
    .fetch_optional(tx)
    .await?;
    let saved = row.is_some();
    let (columns, date_format, decimal_separator, version) = row.map_or_else(
        || {
            let columns = default_fields(kind)
                .iter()
                .map(|f| ExportColumn {
                    header: (*f).to_owned(),
                    field: Some((*f).to_owned()),
                    constant: None,
                })
                .collect();
            (columns, iso(), dot(), 0)
        },
        |(columns, date, decimal, version)| (columns.0, date, decimal, version),
    );
    let mapping = ExportMapping {
        kind: kind.to_owned(),
        columns,
        date_format,
        decimal_separator,
        saved,
        fields: FIELDS.iter().map(|(f, _)| (*f).to_owned()).collect(),
    };
    Ok((mapping, version))
}

fn check_mapping(body: &NewExportMapping) -> ApiResult<()> {
    let mut issues = Vec::new();
    if !(1..=MAX_COLUMNS).contains(&body.columns.len()) {
        return Err(issue("/columns", "out_of_range"));
    }
    if !["iso", "dmy", "mdy"].contains(&body.date_format.as_str()) {
        issues.push(FieldIssue::new("/date_format", "invalid_value"));
    }
    if !["dot", "comma"].contains(&body.decimal_separator.as_str()) {
        issues.push(FieldIssue::new("/decimal_separator", "invalid_value"));
    }
    let mut heads = BTreeSet::new();
    for (n, column) in body.columns.iter().enumerate() {
        let at = |name: &str| format!("/columns/{n}/{name}");
        text(&mut issues, &at("header"), &column.header, 64);
        if !heads.insert(column.header.trim().to_lowercase()) {
            issues.push(FieldIssue::new(at("header"), "duplicate"));
        }
        match (&column.field, &column.constant) {
            (Some(field), None) if field_type(field).is_some() => {}
            (None, Some(constant)) if constant.chars().count() <= 200 => {}
            (None, Some(_)) => issues.push(FieldIssue::new(at("constant"), "too_long")),
            _ => issues.push(FieldIssue::new(at("field"), "invalid_value")),
        }
    }
    done(issues)
}

// --- records -----------------------------------------------------------------------------

/// The amounts come from the price of the order line, for the packages that arrived.
const DELIVERIES: &str = "SELECT 'delivery_line' AS record_kind, x.id AS record_id, o.customer_id AS party_id, \
                 d.delivered_at AS at, jsonb_build_object( \
                     'at', extract(epoch FROM d.delivered_at), 'party', o.customer_id, \
                     'product', l.product_id, 'lot', x.lot_id, 'quantity', x.delivered_quantity, \
                     'net', a.net, 'tax', round(a.net * l.tax_rate / 100, 4), \
                     'rate', l.tax_rate, 'currency', o.currency) AS booked, \
                 jsonb_build_object('record_type', l.kind, 'document_number', s.number, \
                     'order_number', o.order_number, 'party_code', c.code, \
                     'party_name', c.legal_name, 'party_tax_number', c.tax_number, \
                     'party_tax_office', c.tax_office, 'product_code', p.code, \
                     'product_name', p.name, 'lot_code', g.lot_code, \
                     'quantity', x.delivered_quantity::text, \
                     'volume_l', trim_scale(x.delivered_quantity * y.volume_l::numeric)::text, \
                     'unit_price', trim_scale(l.unit_price)::text, \
                     'discount_pct', trim_scale(l.discount_pct)::text, \
                     'tax_rate', trim_scale(l.tax_rate)::text, \
                     'net_amount', trim_scale(a.net)::text, \
                     'tax_amount', trim_scale(round(a.net * l.tax_rate / 100, 4))::text, \
                     'total_amount', \
                         trim_scale(a.net + round(a.net * l.tax_rate / 100, 4))::text, \
                     'currency', o.currency) AS details \
             FROM shipment_load_lines x \
             JOIN deliveries d ON d.stop_id = x.stop_id AND d.deleted_at IS NULL \
             JOIN shipments s ON s.id = x.shipment_id \
             JOIN sales_order_lines l ON l.id = x.order_line_id \
             JOIN sales_orders o ON o.id = l.order_id \
             JOIN customers c ON c.id = o.customer_id \
             JOIN finished_products p ON p.id = l.product_id \
             JOIN package_types y ON y.id = p.package_type_id \
             JOIN finished_goods_lots g ON g.id = x.lot_id \
             CROSS JOIN LATERAL (SELECT round(x.delivered_quantity * l.unit_price \
                 * (100 - l.discount_pct) / 100, 4) AS net) a \
             WHERE x.deleted_at IS NULL AND x.delivered_quantity > 0";

/// The goods that came back, and the credits of decided returns and closed complaints.
const RETURNS: &str = "SELECT 'return_line' AS record_kind, l.id AS record_id, r.customer_id AS party_id, \
                 r.received_at AS at, jsonb_build_object( \
                     'at', extract(epoch FROM r.received_at), 'party', r.customer_id, \
                     'product', p.id, 'lot', l.lot_id, 'quantity', l.quantity_received) AS booked, \
                 jsonb_build_object('record_type', 'return', 'document_number', r.number, \
                     'party_code', c.code, 'party_name', c.legal_name, \
                     'party_tax_number', c.tax_number, 'party_tax_office', c.tax_office, \
                     'product_code', p.code, 'product_name', p.name, 'lot_code', g.lot_code, \
                     'quantity', l.quantity_received::text, 'volume_l', \
                     trim_scale(l.quantity_received * y.volume_l::numeric)::text) AS details \
             FROM customer_return_lines l JOIN customer_returns r ON r.id = l.return_id \
             JOIN customers c ON c.id = r.customer_id \
             LEFT JOIN finished_goods_lots g ON g.id = l.lot_id \
             LEFT JOIN finished_products p ON p.id = coalesce(l.product_id, g.finished_product_id) \
             LEFT JOIN package_types y ON y.id = p.package_type_id \
             WHERE l.deleted_at IS NULL AND r.deleted_at IS NULL AND l.quantity_received > 0 \
               AND r.received_at IS NOT NULL \
             UNION ALL SELECT k.record_kind, k.id, k.customer_id, k.at, jsonb_build_object( \
                     'at', extract(epoch FROM k.at), 'party', k.customer_id, \
                     'amount', k.amount, 'currency', k.currency), \
                 jsonb_build_object('record_type', 'credit', 'document_number', k.number, \
                     'party_code', c.code, 'party_name', c.legal_name, \
                     'party_tax_number', c.tax_number, 'party_tax_office', c.tax_office, \
                     'total_amount', trim_scale(k.amount)::text, 'currency', k.currency) \
             FROM (SELECT 'return_credit' AS record_kind, id, customer_id, decided_at AS at, \
                       number, compensation_amount AS amount, compensation_currency AS currency \
                   FROM customer_returns WHERE deleted_at IS NULL AND status = 'decided' \
                     AND compensation_kind = 'credit' \
                   UNION ALL SELECT 'complaint_credit', id, customer_id, resolved_at, number, \
                       compensation_amount, compensation_currency \
                   FROM complaints WHERE deleted_at IS NULL AND status = 'closed' \
                     AND compensation_kind = 'credit') k \
             JOIN customers c ON c.id = k.customer_id";

/// A debit is more than zero and a credit is less.
const DEPOSITS: &str = "SELECT 'deposit' AS record_kind, e.id AS record_id, e.customer_id AS party_id, \
                 e.occurred_at AS at, jsonb_build_object( \
                     'at', extract(epoch FROM e.occurred_at), 'party', e.customer_id, \
                     'amount', a.amount, 'currency', e.currency) AS booked, \
                 jsonb_build_object('record_type', e.source, 'party_code', c.code, \
                     'party_name', c.legal_name, 'party_tax_number', c.tax_number, \
                     'party_tax_office', c.tax_office, 'keg_serial', k.serial_number, \
                     'lot_code', g.lot_code, 'total_amount', trim_scale(a.amount)::text, \
                     'currency', e.currency) AS details \
             FROM customer_deposit_ledger e JOIN customers c ON c.id = e.customer_id \
             JOIN customer_container_positions p ON p.id = e.position_id \
             JOIN container k ON k.id = p.container_id \
             LEFT JOIN finished_goods_lots g ON g.id = p.lot_id \
             CROSS JOIN LATERAL (SELECT CASE e.direction WHEN 'debit' THEN e.amount \
                 ELSE -e.amount END AS amount) a";

/// The accepted quantity without what was taken back, at the price of the order line.
const PURCHASES: &str = "SELECT 'purchase_line' AS record_kind, x.id AS record_id, o.supplier_id AS party_id, \
                 r.received_at AS at, jsonb_build_object( \
                     'at', extract(epoch FROM r.received_at), 'party', o.supplier_id, \
                     'line', l.id, 'quantity', q.quantity, 'net', a.net, \
                     'tax', round(a.net * l.tax_rate / 100, 4), 'rate', l.tax_rate, \
                     'currency', o.currency) AS booked, \
                 jsonb_build_object('record_type', 'purchase', 'order_number', o.order_number, \
                     'party_code', c.code, 'party_name', c.legal_name, \
                     'party_tax_number', c.tax_number, 'party_tax_office', c.tax_office, \
                     'product_code', i.code, 'product_name', coalesce(i.name, l.description), \
                     'quantity', trim_scale(q.quantity)::text, 'unit', coalesce(x.unit, l.unit), \
                     'unit_price', trim_scale(l.unit_price)::text, \
                     'discount_pct', trim_scale(l.discount_pct)::text, \
                     'tax_rate', trim_scale(l.tax_rate)::text, \
                     'net_amount', trim_scale(a.net)::text, \
                     'tax_amount', trim_scale(round(a.net * l.tax_rate / 100, 4))::text, \
                     'total_amount', \
                         trim_scale(a.net + round(a.net * l.tax_rate / 100, 4))::text, \
                     'currency', o.currency) AS details \
             FROM purchase_receipt_lines x JOIN purchase_receipts r ON r.id = x.receipt_id \
             JOIN purchase_order_lines l ON l.id = x.order_line_id \
             JOIN purchase_orders o ON o.id = l.order_id \
             JOIN suppliers c ON c.id = o.supplier_id \
             LEFT JOIN purchase_items i ON i.id = l.item_id \
             CROSS JOIN LATERAL (SELECT x.quantity - coalesce(sum(b.quantity), 0) AS quantity \
                 FROM purchase_receipt_reversals b WHERE b.receipt_line_id = x.id) q \
             CROSS JOIN LATERAL (SELECT round(q.quantity * l.unit_price \
                 * (100 - l.discount_pct) / 100, 4) AS net) a \
             WHERE x.deleted_at IS NULL AND r.deleted_at IS NULL AND q.quantity > 0";

/// The records of a kind: `record_kind`, `record_id`, `party_id`, `at`, `booked`, `details`.
/// `booked` has what a correction compares; a name is only in `details`.
fn source(kind: &str) -> &'static str {
    match kind {
        "delivery" => DELIVERIES,
        "return" => RETURNS,
        "deposit" => DEPOSITS,
        _ => PURCHASES,
    }
}

/// Writes the rows of a new export: `$1` the workspace, `$2` the export, `$3` the kind, `$4` and
/// `$5` the period, `$6` the customer or the supplier, `$7` the user.
fn rows_sql(kind: &str) -> String {
    format!(
        "WITH src AS MATERIALIZED ({}), \
         live AS (SELECT r.* FROM accounting_export_rows r \
             WHERE r.export_kind = $3 AND r.row_type <> 'reversal' AND NOT EXISTS ( \
                 SELECT 1 FROM accounting_export_rows b WHERE b.reverses_id = r.id)), \
         stale AS (SELECT l.id, l.record_kind, l.record_id, l.party_id, l.booked, l.details \
             FROM live l LEFT JOIN src s USING (record_kind, record_id) \
             WHERE (s.record_id IS NULL OR s.booked <> l.booked) \
               AND ($6::uuid IS NULL OR $6 IN (l.party_id, s.party_id))), \
         fresh AS (SELECT s.* FROM src s \
             WHERE (EXISTS (SELECT 1 FROM stale t \
                        WHERE (t.record_kind, t.record_id) = (s.record_kind, s.record_id)) \
                 OR (NOT EXISTS (SELECT 1 FROM live l \
                        WHERE (l.record_kind, l.record_id) = (s.record_kind, s.record_id)) \
                     AND ($6::uuid IS NULL OR s.party_id = $6) \
                     AND s.at >= $4::date::timestamp AT TIME ZONE \
                         (SELECT time_zone FROM workspaces WHERE id = $1) \
                     AND s.at < ($5::date + 1)::timestamp AT TIME ZONE \
                         (SELECT time_zone FROM workspaces WHERE id = $1)))), \
         result AS (SELECT 'reversal' AS row_type, record_kind, record_id, party_id, booked, \
                 details, id AS reverses_id, (booked->>'at')::numeric AS at, 0 AS part FROM stale \
             UNION ALL SELECT CASE WHEN EXISTS (SELECT 1 FROM accounting_export_rows r \
                     WHERE (r.record_kind, r.record_id) = (f.record_kind, f.record_id)) \
                     THEN 'replacement' ELSE 'record' END, \
                 f.record_kind, f.record_id, f.party_id, f.booked, \
                 f.details || jsonb_build_object('date', (f.at AT TIME ZONE \
                     (SELECT time_zone FROM workspaces WHERE id = $1))::date), \
                 NULL, extract(epoch FROM f.at), 1 FROM fresh f) \
         INSERT INTO accounting_export_rows (id, workspace_id, batch_id, export_kind, row_no, \
             row_type, record_kind, record_id, party_id, booked, details, reverses_id, created_by) \
         SELECT gen_random_uuid(), $1, $2, $3, \
             row_number() OVER (ORDER BY at, record_kind, record_id, part), \
             row_type, record_kind, record_id, party_id, booked, \
             jsonb_strip_nulls(details), reverses_id, $7 FROM result",
        source(kind)
    )
}

const COLUMNS: &str = "b.id, b.export_kind AS kind, b.period_start, b.period_end, b.customer_id, \
     b.supplier_id, coalesce(c.legal_name, s.legal_name) AS party_name, n.records, n.corrections, \
     b.created_at, b.created_by FROM accounting_export_batches b \
     LEFT JOIN customers c ON c.id = b.customer_id \
     LEFT JOIN suppliers s ON s.id = b.supplier_id \
     CROSS JOIN LATERAL (SELECT count(*) FILTER (WHERE row_type = 'record') AS records, \
         count(*) FILTER (WHERE row_type <> 'record') AS corrections \
         FROM accounting_export_rows r WHERE r.batch_id = b.id) n";

/// An export whose kind the caller can read.
async fn export(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
) -> ApiResult<AccountingExport> {
    ctx.require(EXPORT_PERMISSION)?;
    let row: AccountingExport = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {COLUMNS} WHERE b.id = $1"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)?;
    if may(ctx, &row.kind) {
        Ok(row)
    } else {
        Err(not_found())
    }
}

// --- files -------------------------------------------------------------------------------

/// A text that no spreadsheet runs as a formula. [`csv::cell`] guards the start of a cell; a
/// program that splits at `;` or a tab can see a new cell in the middle, so this guards there too,
/// also behind a quote that opens such a cell.
fn guarded(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 1);
    let mut start = true;
    for c in text.chars() {
        let c = if c.is_control() { ' ' } else { c };
        if start && matches!(c, '=' | '+' | '-' | '@' | '＝' | '＋' | '－' | '＠') {
            out.push('\'');
        }
        start = matches!(c, ',' | ';') || (start && (c == '"' || c.is_whitespace()));
        out.push(c);
    }
    out
}

/// One row of the file before the format.
#[derive(Debug, FromRow)]
struct FileRow {
    row_type: String,
    record_id: Uuid,
    details: sqlx::types::Json<BTreeMap<String, String>>,
    exported_on: NaiveDate,
}

enum Cell {
    Text(String),
    /// A decimal number with a dot, as the database wrote it.
    Number(String),
}

fn show_date(date: NaiveDate, format: &str) -> String {
    let format = match format {
        "dmy" => "%d.%m.%Y",
        "mdy" => "%m/%d/%Y",
        _ => "%Y-%m-%d",
    };
    date.format(format).to_string()
}

fn negated(number: &str) -> String {
    match number.strip_prefix('-') {
        Some(rest) => rest.to_owned(),
        None if number == "0" => number.to_owned(),
        None => format!("-{number}"),
    }
}

impl FileRow {
    fn cell(&self, column: &ExportColumn, date_format: &str) -> Cell {
        let Some(field) = &column.field else {
            return Cell::Text(column.constant.clone().unwrap_or_default());
        };
        let value = match field.as_str() {
            "row_type" => Some(self.row_type.clone()),
            "record_id" => Some(self.record_id.to_string()),
            "exported_on" => Some(self.exported_on.to_string()),
            other => self.details.get(other).cloned(),
        };
        let Some(value) = value else {
            return Cell::Text(String::new());
        };
        match field_type(field) {
            Some(Signed) if self.row_type == "reversal" => Cell::Number(negated(&value)),
            Some(Signed | Number) => Cell::Number(value),
            Some(Date) => Cell::Text(
                value
                    .parse()
                    .map_or(value, |date| show_date(date, date_format)),
            ),
            _ => Cell::Text(value),
        }
    }
}

fn csv_file(mapping: &ExportMapping, rows: &[FileRow]) -> Vec<u8> {
    // The mark tells Excel that the text is UTF-8.
    let mut out = String::from("\u{feff}");
    let guard = |text: &str| csv::cell(&guarded(text));
    let heads: Vec<_> = mapping.columns.iter().map(|c| guard(&c.header)).collect();
    out.push_str(&csv::line(&heads));
    for row in rows {
        let cells: Vec<_> = mapping
            .columns
            .iter()
            .map(|c| match row.cell(c, &mapping.date_format) {
                Cell::Text(text) => guard(&text),
                Cell::Number(n) if mapping.decimal_separator == "comma" && n.contains('.') => {
                    format!("\"{}\"", n.replace('.', ","))
                }
                Cell::Number(n) => n,
            })
            .collect();
        out.push_str(&csv::line(&cells));
    }
    out.into_bytes()
}

/// The texts are inline strings, so a text that starts with `=` stays a text.
fn xlsx_file(mapping: &ExportMapping, rows: &[FileRow]) -> Vec<u8> {
    let mut out = String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n\
         <worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">\
         <sheetData>",
    );
    let mut line = |cells: &mut dyn Iterator<Item = Cell>| {
        out.push_str("<row>");
        for cell in cells {
            let _ = match cell {
                Cell::Text(t) => write!(
                    out,
                    "<c t=\"inlineStr\"><is><t xml:space=\"preserve\">{}</t></is></c>",
                    xml(&t)
                ),
                Cell::Number(n) => write!(out, "<c><v>{}</v></c>", xml(&n)),
            };
        }
        out.push_str("</row>");
    };
    line(&mut mapping.columns.iter().map(|c| Cell::Text(c.header.clone())));
    for row in rows {
        line(
            &mut mapping
                .columns
                .iter()
                .map(|c| row.cell(c, &mapping.date_format)),
        );
    }
    out.push_str("</sheetData></worksheet>");
    workbook(&mapping.kind, &out)
}

// --- endpoints: mapping ------------------------------------------------------------------

fn mapping_example() -> serde_json::Value {
    json!({"kind": "delivery", "columns": [{"header": "Date", "field": "date"},
        {"header": "Account", "constant": "600.01"}, {"header": "Net", "field": "net_amount"}],
        "date_format": "iso", "decimal_separator": "dot", "saved": true,
        "fields": ["date", "net_amount"]})
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/accounting/mappings/{kind}",
    tag = "trade",
    operation_id = "accountingmapping_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("kind" = String, Path, description = "`delivery`, `return`, `deposit` or `purchase`")
    ),
    responses((status = 200, description = "The columns of the files of the kind",
        body = ExportMapping, example = json!(mapping_example())))
)]
pub async fn accountingmapping_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, kind)): Path<(Uuid, String)>,
) -> ApiResult<Response> {
    check_kind(&ctx, "kind", &kind)?;
    let mut tx = ctx.begin(&state.db).await?;
    let (row, version) = mapping(&mut tx, &kind).await?;
    Ok(concurrency::record_response(StatusCode::OK, version, &row))
}

#[utoipa::path(
    put,
    path = "/v1/workspaces/{workspace_id}/trade/accounting/mappings/{kind}",
    tag = "trade",
    operation_id = "accountingmapping_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("kind" = String, Path, description = "`delivery`, `return`, `deposit` or `purchase`")
    ),
    request_body = NewExportMapping,
    responses((status = 200, description = "The new columns. They also apply to the files of older \
        exports", body = ExportMapping, example = json!(mapping_example())))
)]
pub async fn accountingmapping_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, kind)): Path<(Uuid, String)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<NewExportMapping>,
) -> ApiResult<Response> {
    check_kind(&ctx, "kind", &kind)?;
    check_mapping(&body)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    lock(&mut tx, ws).await?;
    let (before, version) = mapping(&mut tx, &kind).await?;
    check_if_match(Concurrency::Optimistic, &headers, version, || json!(before))?;
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO accounting_export_mappings (id, workspace_id, export_kind, columns, \
             date_format, decimal_separator, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7) ON CONFLICT (workspace_id, export_kind) \
         DO UPDATE SET columns = excluded.columns, date_format = excluded.date_format, \
             decimal_separator = excluded.decimal_separator, updated_by = excluded.updated_by \
         RETURNING id",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(&kind)
    .bind(sqlx::types::Json(&body.columns))
    .bind(&body.date_format)
    .bind(&body.decimal_separator)
    .bind(ctx.identity.user_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let (row, version) = mapping(&mut tx, &kind).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        "accounting_export_mapping",
        id,
        Some(&before),
        &row,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(StatusCode::OK, version, &row))
}

// --- endpoints: exports ------------------------------------------------------------------

/// One writer at a time in a workspace: two exports never see the same record as new.
async fn lock(tx: &mut PgConnection, ws: Uuid) -> ApiResult<()> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1::text || ':accounting', 0))")
        .bind(ws)
        .execute(tx)
        .await?;
    Ok(())
}

fn export_example() -> serde_json::Value {
    json!({"id": "0192f1c07a3b7000800000000000000a", "kind": "delivery", "from": "2027-01-01",
        "to": "2027-01-31", "customer_id": null, "supplier_id": null, "party_name": null,
        "records": 12, "corrections": 2, "created_at": "2027-02-01T08:00:00Z",
        "created_by": "0192f1c07a3b7000800000000000000b"})
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/accounting/exports",
    tag = "trade",
    operation_id = "accountingexport_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ExportFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (default, newest first) or `id`")
    ),
    responses((status = 200, description = "The exports that the caller can read, the newest \
        first", body = Page<AccountingExport>,
        example = json!({"items": [export_example()], "next_cursor": null})))
)]
pub async fn accountingexport_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<ExportFilter>,
) -> ApiResult<Json<Page<AccountingExport>>> {
    ctx.require(EXPORT_PERMISSION)?;
    let kinds: Vec<&str> = if let Some(kind) = &filter.kind {
        check_kind(&ctx, "kind", kind)?;
        vec![kind]
    } else {
        KINDS.into_iter().filter(|k| may(&ctx, k)).collect()
    };
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {COLUMNS} WHERE b.export_kind = ANY ($1) AND ($2::uuid IS NULL OR b.id {cmp} $2) \
         ORDER BY b.id {dir} LIMIT $3"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<AccountingExport> = sqlx::query_as(sql)
        .bind(&kinds)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/accounting/exports",
    tag = "trade",
    operation_id = "accountingexport_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewAccountingExport,
    responses((status = 201, description = "The export. It has the records of the period that no \
        export had before, and corrections of records that changed after their export, from any \
        period. `409 nothing_to_export` when there are none", body = AccountingExport,
        example = json!(export_example())))
)]
pub async fn accountingexport_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewAccountingExport>,
) -> ApiResult<Response> {
    check_kind(&ctx, "/kind", &body.kind)?;
    if !(0..=366).contains(&(body.to - body.from).num_days()) {
        return Err(issue("/to", "out_of_range"));
    }
    let (party, table) = if body.kind == "purchase" {
        if body.customer_id.is_some() {
            return Err(issue("/customer_id", "not_allowed"));
        }
        (body.supplier_id, "suppliers")
    } else {
        if body.supplier_id.is_some() {
            return Err(issue("/supplier_id", "not_allowed"));
        }
        (body.customer_id, "customers")
    };
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    if let Some(party) = party {
        let found: bool = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "SELECT EXISTS (SELECT 1 FROM {table} WHERE id = $1)"
        )))
        .bind(party)
        .fetch_one(&mut *tx)
        .await?;
        if !found {
            let field = format!("/{}_id", table.trim_end_matches('s'));
            return Err(issue(&field, "reference_not_found"));
        }
    }
    lock(&mut tx, ws).await?;
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO accounting_export_batches (id, workspace_id, export_kind, period_start, \
             period_end, customer_id, supplier_id, created_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    )
    .bind(id)
    .bind(ws)
    .bind(&body.kind)
    .bind(body.from)
    .bind(body.to)
    .bind(body.customer_id)
    .bind(body.supplier_id)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let rows = sqlx::query(sqlx::AssertSqlSafe(rows_sql(&body.kind)))
        .bind(ws)
        .bind(id)
        .bind(&body.kind)
        .bind(body.from)
        .bind(body.to)
        .bind(party)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?
        .rows_affected();
    // An error drops the transaction, so nothing is marked.
    if rows == 0 {
        return Err(conflict("/", "nothing_to_export"));
    }
    if rows > MAX_ROWS {
        return Err(issue("/to", "too_many_rows"));
    }
    let row = export(&mut tx, &ctx, id).await?;
    // The audit chain never changes, so it gets no name of a customer.
    let record = AccountingExport {
        party_name: None,
        ..row.clone()
    };
    audit(&mut tx, &ctx, ws, "accounting_export", id, None, &record).await?;
    tx.commit().await?;
    let location = format!("/v1/workspaces/{ws}/trade/accounting/exports/{id}");
    Ok(created_response(&location, 1, &row))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/accounting/exports/{id}",
    tag = "trade",
    operation_id = "accountingexport_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Export")
    ),
    responses((status = 200, description = "The export", body = AccountingExport,
        example = json!(export_example())))
)]
pub async fn accountingexport_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<AccountingExport>> {
    let mut tx = ctx.begin(&state.db).await?;
    Ok(Json(export(&mut tx, &ctx, id).await?))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/accounting/exports/{id}/file",
    tag = "trade",
    operation_id = "accountingexport_file",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Export"),
        ExportFileQuery
    ),
    responses((status = 200, description = "The file of the export, as an Excel workbook or as \
        CSV (UTF-8, comma between the cells). It marks nothing, so it can be read again",
        content(
            (XlsxFile = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                example = json!("PK")),
            (String = "text/csv", example = json!("date,net_amount\r\n2027-01-12,95\r\n"))
        )))
)]
pub async fn accountingexport_file(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(query): ApiQuery<ExportFileQuery>,
) -> ApiResult<Response> {
    let format = query.format.as_deref().unwrap_or("xlsx");
    if !["xlsx", "csv"].contains(&format) {
        return Err(issue("format", "invalid_value"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let export = export(&mut tx, &ctx, id).await?;
    let (mapping, _) = mapping(&mut tx, &export.kind).await?;
    let rows: Vec<FileRow> = sqlx::query_as(
        "SELECT r.row_type, r.record_id, r.details, \
             (r.created_at AT TIME ZONE w.time_zone)::date AS exported_on \
         FROM accounting_export_rows r JOIN workspaces w ON w.id = r.workspace_id \
         WHERE r.batch_id = $1 ORDER BY r.row_no",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let (body, kind) = if format == "csv" {
        (csv_file(&mapping, &rows), "text/csv; charset=utf-8")
    } else {
        (
            xlsx_file(&mapping, &rows),
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )
    };
    let name = format!(
        "accounting-{}-{}-{}.{format}",
        export.kind, export.from, export.to
    );
    Ok(attachment(body, kind, &name))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade/accounting";
    let creates = crate::idempotent(
        state,
        Router::new().route(&format!("{WS}/exports"), post(accountingexport_create)),
    );
    let others = Router::new()
        .route(
            &format!("{WS}/mappings/{{kind}}"),
            get(accountingmapping_get).put(accountingmapping_update),
        )
        .route(&format!("{WS}/exports"), get(accountingexport_list))
        .route(&format!("{WS}/exports/{{id}}"), get(accountingexport_get))
        .route(
            &format!("{WS}/exports/{{id}}/file"),
            get(accountingexport_file),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ, STEP};

    // Also needs `sales.view`, or `purchasing.view` and `cost.view` for purchases.
    const EXPORT: Option<&str> = Some(super::EXPORT_PERMISSION);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("accountingmapping_get", EXPORT, None, READ),
        file_op(
            "accountingmapping_update",
            EXPORT,
            Some(Concurrency::Optimistic),
            STEP,
        ),
        file_op("accountingexport_list", EXPORT, None, READ),
        file_op("accountingexport_create", EXPORT, None, CREATE),
        file_op("accountingexport_get", EXPORT, None, READ),
        file_op("accountingexport_file", EXPORT, None, READ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        accountingmapping_get,
        accountingmapping_update,
        accountingexport_list,
        accountingexport_create,
        accountingexport_get,
        accountingexport_file
    ),
    components(schemas(
        ExportColumn,
        NewExportMapping,
        ExportMapping,
        NewAccountingExport,
        AccountingExport
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "accounting_export",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};

#[cfg(test)]
mod tests {
    use super::{KINDS, default_fields, field_type, guarded, negated};

    #[test]
    fn a_text_never_starts_a_formula() {
        for (text, safe) in [
            ("=1+1", "'=1+1"),
            ("  @SUM(A1)", "  '@SUM(A1)"),
            ("Bar;=1+1", "Bar;'=1+1"),
            ("Bar, -2", "Bar, '-2"),
            ("Bar;\"=1+1\"", "Bar;\"'=1+1\""),
            ("a\r\n=1", "a  =1"),
            ("\t+1", " '+1"),
            ("Bar A-1 = B", "Bar A-1 = B"),
        ] {
            assert_eq!(guarded(text), safe);
        }
    }

    #[test]
    fn a_reversal_changes_the_sign_of_the_text() {
        assert_eq!(negated("95.5"), "-95.5");
        assert_eq!(negated("-30"), "30");
        assert_eq!(negated("0"), "0");
    }

    #[test]
    fn the_default_columns_are_fields() {
        for kind in KINDS {
            assert!(default_fields(kind).iter().all(|f| field_type(f).is_some()));
        }
    }
}
