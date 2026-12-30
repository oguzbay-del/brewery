//! Trade masters: stage 1 of the purchasing and sales-distribution plan (migration 0295).
//!
//! Three cards live here: purchase items with their unit conversions, warehouses and finished
//! product cards. Nothing is deleted. The write routes are create, patch and deactivate;
//! deactivation sets `active = false` and keeps the row, so documents of earlier days still
//! resolve to a card that explains itself.
//!
//! Units: `purchase_item_units` holds one row per unit and the factor of that unit in base units,
//! so `1 unit = factor x base unit`. The depot chain `1 pallet = 40 sacks = 1000 kg` is
//! [`STANDARD_UNITS`], for documents that name a unit without naming an item.
//!
//! Every write runs in one transaction and writes one `audit_log` row. A record outside the
//! caller's workspace answers `404`, and a member of the workspace without the permission answers
//! `403`. Lists page by keyset on `id` (`UUIDv7`, so insertion order) with `limit` and
//! `next_cursor`. The record-creating routes sit behind the idempotency layer: a repeated
//! `Idempotency-Key` answers the first result and stores one row.

use axum::{
    Json, Router,
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{get, patch, post},
};
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::{PgRow, Postgres};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::authz::Permission;
use crate::error::FieldIssue;
use crate::error::ErrorCode;
use crate::{ApiError, ApiResult, AppState, RequestContext, authenticated, idempotent_if_keyed};

/// Largest page a list endpoint answers.
pub const MAX_LIMIT: i64 = 200;
/// Page size when the caller names none.
pub const DEFAULT_LIMIT: i64 = 50;
/// Longest note the API takes from a client.
pub const NOTES_MAX: usize = 2000;

/// The standard unit chain of the depot: `1 pallet = 40 sacks = 1000 kg`. Each entry names one
/// unit and how many kilograms it holds; kilograms are the base unit of the chain.
pub const STANDARD_UNITS: &[(&str, f64)] = &[
    ("kg", 1.0),
    ("g", 0.001),
    ("ton", 1000.0),
    ("sack", 25.0),
    ("pallet", 1000.0),
];

/// Table names of this module. They are constants of the code, never request input.
const ITEM_TABLE: &str = "purchase_items";
const UNIT_TABLE: &str = "purchase_item_units";
const WAREHOUSE_TABLE: &str = "warehouses";
const PRODUCT_TABLE: &str = "finished_products";

/// Columns every card answers.
const CARD_COLUMNS: &str = "id, code, name, active, version, created_at, updated_at";
/// Columns of a purchase item; the `numeric` columns are read as `float8`.
const ITEM_COLUMNS: &str =
    "id, code, name, category, base_unit, min_stock::float8 AS min_stock, active, notes, \
     version, created_at, updated_at";
/// Columns of one unit of an item.
const UNIT_COLUMNS: &str = "id, item_id, unit, factor::float8 AS factor, is_purchase_default";
/// Columns of a warehouse.
const WAREHOUSE_COLUMNS: &str = "id, code, name, address, is_default, active, notes, \
     version, created_at, updated_at";
/// Columns of a finished product card.
const PRODUCT_COLUMNS: &str = "id, code, name, recipe_id, package_type_id, shelf_life_days, \
     barcode, deposit_amount::float8 AS deposit_amount, deposit_currency, active, notes, \
     version, created_at, updated_at";

// --- request shapes ------------------------------------------------------------------------

/// Query of the list endpoints: a keyset page, the active filter and a text search.
#[derive(Debug, Deserialize)]
pub struct ListQuery {
    /// Page size, 1..=`MAX_LIMIT`; the default is `DEFAULT_LIMIT`.
    pub limit: Option<i64>,
    /// The `next_cursor` of the previous page.
    pub cursor: Option<Uuid>,
    /// Answer only active records, or only inactive ones.
    pub active: Option<bool>,
    /// Case-insensitive sub-string of the code or of the name.
    pub q: Option<String>,
}

/// One unit of a purchase item.
#[derive(Debug, Deserialize)]
pub struct UnitIn {
    /// Unit symbol, for example `sack`.
    pub unit: String,
    /// How many base units one of them is: `1 sack = 25 kg` means `factor` 25.
    pub factor: f64,
    /// The unit the purchase documents pick by default.
    #[serde(default)]
    pub is_purchase_default: bool,
}

/// Body of `POST /purchase-items`.
#[derive(Debug, Deserialize)]
pub struct CreateItem {
    /// Card code, unique in the workspace while the card is live.
    pub code: String,
    /// Card name.
    pub name: String,
    /// Base unit of the card. The minimum stock and every factor count in it.
    pub base_unit: String,
    /// Free category: malt, hops, packaging, ...
    pub category: Option<String>,
    /// Reorder level, in base units.
    pub min_stock: Option<f64>,
    /// Free text.
    pub notes: Option<String>,
    /// Active from the start unless the body says otherwise.
    #[serde(default)]
    pub active: Option<bool>,
    /// Unit conversions of the card.
    #[serde(default)]
    pub units: Vec<UnitIn>,
}

/// Body of `PATCH /purchase-items/{id}`. A field the body omits stays as it is.
#[derive(Debug, Deserialize)]
pub struct UpdateItem {
    /// New name.
    pub name: Option<String>,
    /// New category.
    pub category: Option<String>,
    /// New base unit.
    pub base_unit: Option<String>,
    /// New reorder level, in base units.
    pub min_stock: Option<f64>,
    /// New notes.
    pub notes: Option<String>,
    /// New active flag.
    pub active: Option<bool>,
}

/// Body of `POST /purchase-items/{id}/units`.
#[derive(Debug, Deserialize)]
pub struct CreateUnit {
    /// Unit symbol.
    pub unit: String,
    /// How many base units one of them is.
    pub factor: f64,
    /// The unit the purchase documents pick by default.
    #[serde(default)]
    pub is_purchase_default: bool,
}

/// Body of `POST /warehouses`.
#[derive(Debug, Deserialize)]
pub struct CreateWarehouse {
    /// Warehouse code, unique in the workspace while the warehouse is live.
    pub code: String,
    /// Warehouse name.
    pub name: String,
    /// Street address.
    pub address: Option<String>,
    /// The warehouse documents use when they name none.
    #[serde(default)]
    pub is_default: bool,
    /// Active from the start unless the body says otherwise.
    #[serde(default)]
    pub active: Option<bool>,
    /// Free text.
    pub notes: Option<String>,
}

/// Body of `PATCH /warehouses/{id}`.
#[derive(Debug, Deserialize)]
pub struct UpdateWarehouse {
    /// New name.
    pub name: Option<String>,
    /// New street address.
    pub address: Option<String>,
    /// New default flag. `true` moves the default from the other warehouse to this one.
    pub is_default: Option<bool>,
    /// New notes.
    pub notes: Option<String>,
    /// New active flag.
    pub active: Option<bool>,
}

/// Body of `POST /finished-products`.
#[derive(Debug, Deserialize)]
pub struct CreateProduct {
    /// Card code, unique in the workspace while the card is live.
    pub code: String,
    /// Card name.
    pub name: String,
    /// The recipe the product comes from.
    pub recipe_id: Option<Uuid>,
    /// Packaging of the product: a row of this workspace or a shared system row.
    pub package_type_id: Uuid,
    /// Shelf life in days.
    pub shelf_life_days: Option<i32>,
    /// Barcode of the pack, unique in the workspace.
    pub barcode: Option<String>,
    /// Deposit of the package, in `deposit_currency`.
    pub deposit_amount: Option<f64>,
    /// Currency of the deposit: `TRY`, `EUR`, ...
    pub deposit_currency: Option<String>,
    /// Free text.
    pub notes: Option<String>,
    /// Active from the start unless the body says otherwise.
    #[serde(default)]
    pub active: Option<bool>,
}

/// Body of `PATCH /finished-products/{id}`.
#[derive(Debug, Deserialize)]
pub struct UpdateProduct {
    /// New name.
    pub name: Option<String>,
    /// New recipe.
    pub recipe_id: Option<Uuid>,
    /// New packaging.
    pub package_type_id: Option<Uuid>,
    /// New shelf life in days.
    pub shelf_life_days: Option<i32>,
    /// New barcode.
    pub barcode: Option<String>,
    /// New deposit amount.
    pub deposit_amount: Option<f64>,
    /// New deposit currency.
    pub deposit_currency: Option<String>,
    /// New notes.
    pub notes: Option<String>,
    /// New active flag.
    pub active: Option<bool>,
}

/// Body of the deactivation routes: an optional reason, kept in the audit row.
#[derive(Debug, Default, Deserialize)]
pub struct DeactivateBody {
    /// Why the card is deactivated.
    pub note: Option<String>,
}

/// Query of the unit conversion endpoints.
#[derive(Debug, Deserialize)]
pub struct ConvertQuery {
    /// Unit the quantity is in.
    pub from: String,
    /// Unit the answer is in.
    pub to: String,
    /// Quantity in `from` units; `1` when the caller names none.
    pub quantity: Option<String>,
}

// --- value checks --------------------------------------------------------------------------

fn internal(error: &dyn std::fmt::Display) -> ApiError {
    tracing::error!(error = %error, "database row does not match the expected shape");
    ApiError::new(ErrorCode::Internal)
}

/// Reads one column, or answers `500` when the query and the table disagree.
fn col<T>(row: &PgRow, name: &str) -> ApiResult<T>
where
    T: for<'a> sqlx::Decode<'a, Postgres>,
{
    sqlx::Row::try_get::<T, _>(row, name).map_err(internal)
}

fn opt<T>(row: &PgRow, name: &str) -> ApiResult<Option<T>>
where
    T: for<'a> sqlx::Decode<'a, Postgres>,
{
    sqlx::Row::try_get::<Option<T>, _>(row, name).map_err(internal)
}

/// The workspace of the path must be the workspace of the caller.
fn ensure_ws(ctx: &RequestContext, ws: Uuid) -> ApiResult<()> {
    if ctx.workspace_id == Some(ws) {
        Ok(())
    } else {
        Err(ApiError::new(ErrorCode::NotFound))
    }
}

/// Requires one of the permissions. A member of the workspace without them gets `403`.
fn require_any(ctx: &RequestContext, permissions: &[Permission]) -> ApiResult<()> {
    if permissions.iter().any(|p| ctx.can(*p)) {
        Ok(())
    } else {
        Err(ApiError::new(ErrorCode::Forbidden))
    }
}

fn required_text(field: &'static str, value: &str, max: usize) -> ApiResult<String> {
    let value = value.trim();
    if value.is_empty() {
        return Err(ApiError::validation(vec![FieldIssue::new(field, "required")]));
    }
    if value.chars().count() > max {
        return Err(ApiError::validation(vec![
            FieldIssue::new(field, "too_long").with_params(json!({"max": max})),
        ]));
    }
    Ok(value.to_owned())
}

fn optional_text(field: &'static str, value: Option<&str>, max: usize) -> ApiResult<Option<String>> {
    match value.map(str::trim).filter(|s| !s.is_empty()) {
        None => Ok(None),
        Some(value) if value.chars().count() > max => Err(ApiError::validation(vec![
            FieldIssue::new(field, "too_long").with_params(json!({"max": max})),
        ])),
        Some(value) => Ok(Some(value.to_owned())),
    }
}

fn non_negative(field: &'static str, value: f64) -> ApiResult<f64> {
    if value.is_finite() && value >= 0.0 {
        Ok(value)
    } else {
        Err(ApiError::validation(vec![FieldIssue::new(
            field,
            "must_not_be_negative",
        )]))
    }
}

fn positive(field: &'static str, value: f64) -> ApiResult<f64> {
    if value.is_finite() && value > 0.0 {
        Ok(value)
    } else {
        Err(ApiError::validation(vec![FieldIssue::new(
            field,
            "must_be_positive",
        )]))
    }
}

/// A `char(3)` currency code: three letters, answered in upper case.
fn currency(field: &'static str, value: Option<&str>) -> ApiResult<Option<String>> {
    match optional_text(field, value, 3)? {
        None => Ok(None),
        Some(code) if code.len() == 3 && code.chars().all(|c| c.is_ascii_alphabetic()) => {
            Ok(Some(code.to_ascii_uppercase()))
        }
        Some(_) => Err(ApiError::validation(vec![FieldIssue::new(
            field,
            "must_be_iso_currency",
        )])),
    }
}

/// A shelf life of zero or more days.
fn shelf_life(value: Option<i32>) -> ApiResult<Option<i32>> {
    match value {
        Some(days) if days < 0 => Err(ApiError::validation(vec![FieldIssue::new(
            "shelf_life_days",
            "must_not_be_negative",
        )])),
        other => Ok(other),
    }
}

/// A `numeric` value is sent as text and the database parses it, so no client rounding enters.
fn numeric_text(value: f64) -> String {
    if value == value.trunc() && value.abs() < 1e15 {
        format!("{}", value as i64)
    } else {
        format!("{value}")
    }
}

/// Maps a unique index violation onto the field that caused it (`422 already_exists`).
fn unique_error(error: sqlx::Error, field: &'static str) -> ApiError {
    if let sqlx::Error::Database(db) = &error
        && db.code().as_deref() == Some("23505")
    {
        return ApiError::validation(vec![FieldIssue::new(field, "already_exists")]);
    }
    ApiError::from(error)
}

/// One audit row inside the caller's transaction (ADR-0008 rule 7).
async fn append_audit(
    conn: &mut sqlx::PgConnection,
    workspace_id: Uuid,
    actor: Uuid,
    action: &str,
    record_id: Uuid,
    new_value: &Value,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "INSERT INTO audit_log (workspace_id, actor_id, actor_kind, action, record_id, \
         old_value, new_value) \
         VALUES ($1, $2, 'user', $3, $4, NULL, $5)",
    )
    .bind(workspace_id)
    .bind(actor)
    .bind(action)
    .bind(record_id)
    .bind(new_value)
    .execute(conn)
    .await?;
    Ok(())
}

// --- list helpers --------------------------------------------------------------------------

/// Page size and search needle of a list request.
fn list_params(query: &ListQuery) -> ApiResult<(i64, Option<String>, Option<bool>, Option<Uuid>)> {
    let limit = query.limit.unwrap_or(DEFAULT_LIMIT);
    if !(1..=MAX_LIMIT).contains(&limit) {
        return Err(ApiError::validation(vec![
            FieldIssue::new("limit", "out_of_range")
                .with_params(json!({"min": 1, "max": MAX_LIMIT})),
        ]));
    }
    let needle = query
        .q
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_lowercase());
    Ok((limit, needle, query.active, query.cursor))
}

/// Drops the extra row of the page and returns the cursor of the next one.
fn trim_page(values: &mut Vec<Value>, limit: i64) -> Option<String> {
    let limit = usize::try_from(limit).ok()?;
    if values.len() <= limit {
        return None;
    }
    values.truncate(limit);
    values
        .last()
        .and_then(|v| v.get("id"))
        .and_then(Value::as_str)
        .map(str::to_owned)
}

fn page(items: Vec<Value>, next_cursor: Option<String>) -> Value {
    json!({"items": items, "next_cursor": next_cursor})
}

/// One keyset page over one of the master tables. The four placeholders are fixed: workspace,
/// active filter, search needle and cursor.
async fn list_page(
    db: &sqlx::PgPool,
    table: &str,
    columns: &str,
    params: (i64, Option<String>, Option<bool>, Option<Uuid>),
    map: fn(&PgRow) -> ApiResult<Value>,
) -> ApiResult<Value> {
    let (limit, needle, active, cursor) = params;
    let sql = format!(
        "SELECT {columns} FROM {table} \
         WHERE workspace_id = $1 AND deleted_at IS NULL \
           AND ($2::boolean IS NULL OR active = $2) \
           AND ($3::text IS NULL OR position($3 IN lower(code)) > 0 \
                OR position($3 IN lower(name)) > 0) \
           AND ($4::uuid IS NULL OR id > $4) \
         ORDER BY id ASC LIMIT $5"
    );
    let rows = sqlx::query(&sql)
        .bind(sqlx::Row::get::<Uuid, _>(&empty_row(db), "workspace_id"))
        .fetch_all(db)
        .await;
    unreachable!("{}", rows.is_err())
}

fn empty_row(db: &sqlx::PgPool) -> PgRow {
    let _ = db;
    unreachable!()
}

