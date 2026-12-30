//! Customers, delivery points, licences, price lists and price resolution (#2267, migrations
//! 0299 and 0311).
//!
//! Permissions: `sales.view` reads, `sales.manage` writes customers, delivery points and
//! licences. `sales.approve` writes price lists and blocks or unblocks sales to a customer.
//! Prices are removed from the answers of a caller without `cost.view`. Nothing is deleted:
//! a customer goes `passive`, a delivery point goes inactive and price tiers are soft deleted.
//! Every write runs in one transaction and writes one audit row. Audit values hold no personal
//! data.
//!
//! The helpers at the top are shared with `finished_goods` and `sales_orders`.

use std::collections::BTreeSet;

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
    AppState,
    authz::Permission,
    concurrency::{self, Concurrency},
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, MergePatch},
    library::{created_response, id_cursor, issue, not_found, paging, sqlstate, workspace},
    pagination::{ListParams, Page},
    recipe_org::conflict,
};

/// A line discount above this percentage needs an approval by a user with `sales.approve`.
pub const DISCOUNT_LIMIT_PCT: f64 = 10.0;

// --- shared helpers ------------------------------------------------------------------------

/// Requires one permission.
pub(crate) fn need(ctx: &RequestContext, permission: Permission) -> ApiResult<()> {
    ctx.require_permission(permission)
}

/// Maps database errors of the trade tables to API errors.
pub(crate) fn db_error(e: sqlx::Error) -> ApiError {
    match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/", "already_exists"),
        Some("23000") => conflict("/", "insufficient_stock"),
        Some("23514" | "22003" | "22P02" | "22007" | "22008") => issue("/", "constraint_violated"),
        Some("23503") => issue("/", "reference_not_found"),
        _ => e.into(),
    }
}

/// Writes one audit row in the caller's transaction.
pub(crate) async fn audit(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    event: AuditEvent,
    kind: &str,
    id: Uuid,
    new_value: Value,
) -> ApiResult<()> {
    db::append_audit(
        tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event,
            record_kind: kind.to_owned(),
            record_id: Some(id),
            previous_value: None,
            new_value: Some(new_value),
            reason: None,
        },
    )
    .await
    .map_err(|e| {
        tracing::error!(error = %e, "audit append failed");
        ApiError::new(ErrorCode::Internal)
    })?;
    Ok(())
}

/// Keys that hold money and that [`crate::authz::is_cost_field`] does not match by name.
const MONEY_KEYS: &[&str] = &[
    "subtotal",
    "discount_total",
    "tax_total",
    "grand_total",
    "line_total",
    "discount_pct",
    "discount_limit_pct",
    "tax_rate",
];

fn strip_money(value: &mut Value) {
    match value {
        Value::Object(map) => {
            map.retain(|k, _| !MONEY_KEYS.contains(&k.as_str()));
            map.values_mut().for_each(strip_money);
        }
        Value::Array(items) => items.iter_mut().for_each(strip_money),
        _ => {}
    }
}

/// The JSON of `body`, without prices and totals for a caller without `cost.view`.
pub(crate) fn priced<T: Serialize>(ctx: &RequestContext, body: &T) -> ApiResult<Value> {
    let mut value = ctx.redacted_json(body)?;
    if !ctx.can(Permission::CostView) {
        strip_money(&mut value);
    }
    Ok(value)
}

/// Checks `If-Match` of an optimistic write.
pub(crate) fn precondition<T: Serialize>(
    ctx: &RequestContext,
    headers: &HeaderMap,
    version: i64,
    current: &T,
) -> ApiResult<()> {
    let value = priced(ctx, current)?;
    concurrency::check_if_match(Concurrency::Optimistic, headers, version, || value)
}

/// A trimmed text of 1 to `max` characters.
pub(crate) fn text(field: &str, value: &str, max: usize) -> ApiResult<String> {
    let value = value.trim();
    if value.is_empty() || value.chars().count() > max {
        return Err(issue(field, "invalid_length"));
    }
    Ok(value.to_owned())
}

/// An optional text of at most `max` characters. An empty text stays empty (it clears).
pub(crate) fn opt_text(field: &str, value: Option<&str>, max: usize) -> ApiResult<Option<String>> {
    match value.map(str::trim) {
        Some(v) if v.chars().count() > max => Err(issue(field, "invalid_length")),
        other => Ok(other.map(str::to_owned)),
    }
}

/// A finite number in `0..1e12`, as the text that the database parses.
pub(crate) fn decimal(field: &str, value: f64) -> ApiResult<String> {
    if value.is_finite() && (0.0..1e12).contains(&value) {
        Ok(format!("{value}"))
    } else {
        Err(issue(field, "out_of_range"))
    }
}

/// An ISO currency code, in upper case.
pub(crate) fn currency(field: &str, value: &str) -> ApiResult<String> {
    let value = value.trim();
    if value.len() == 3 && value.chars().all(|c| c.is_ascii_alphabetic()) {
        Ok(value.to_ascii_uppercase())
    } else {
        Err(issue(field, "invalid_value"))
    }
}

/// Checks that a live row of this workspace exists. `table` is a constant of the code.
pub(crate) async fn ensure_live(
    tx: &mut PgConnection,
    table: &'static str,
    id: Uuid,
    field: &str,
) -> ApiResult<()> {
    let found: Option<i32> = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "SELECT 1 FROM {table} WHERE id = $1 AND deleted_at IS NULL"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?;
    found
        .map(|_| ())
        .ok_or_else(|| issue(field, "reference_not_found"))
}

// --- price resolution ----------------------------------------------------------------------

/// The price of one product for one customer on one day.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct PriceQuote {
    /// The list the price comes from.
    pub price_list_id: Uuid,
    /// The product.
    pub product_id: Uuid,
    /// The tier that applies: this quantity and above.
    pub min_quantity: f64,
    /// Price of one pack.
    pub unit_price: f64,
    /// Currency of the price.
    pub currency: String,
    /// Line discounts above this percentage need an approval.
    #[sqlx(default)]
    pub discount_limit_pct: f64,
}

/// The price of `quantity` packs. A list of the customer wins over a general list; then the
/// newest start day; then the highest tier that the quantity reaches.
pub(crate) async fn resolve_price(
    tx: &mut PgConnection,
    customer_id: Uuid,
    product_id: Uuid,
    quantity: f64,
    on: NaiveDate,
    currency: Option<&str>,
) -> ApiResult<Option<PriceQuote>> {
    let row: Option<PriceQuote> = sqlx::query_as(
        "SELECT l.id AS price_list_id, i.product_id, i.min_quantity::float8 AS min_quantity, \
             i.unit_price::float8 AS unit_price, l.currency::text AS currency \
         FROM price_lists l JOIN price_list_items i ON i.price_list_id = l.id \
         WHERE l.deleted_at IS NULL AND i.deleted_at IS NULL AND l.active \
           AND i.product_id = $2 AND i.min_quantity <= $3::text::numeric \
           AND (l.customer_id IS NULL OR l.customer_id = $1) \
           AND l.valid_from <= $4 AND (l.valid_until IS NULL OR l.valid_until >= $4) \
           AND ($5::text IS NULL OR l.currency = $5) \
         ORDER BY (l.customer_id IS NOT NULL) DESC, l.valid_from DESC, i.min_quantity DESC, \
             l.id DESC LIMIT 1",
    )
    .bind(customer_id)
    .bind(product_id)
    .bind(decimal("quantity", quantity)?)
    .bind(on)
    .bind(currency)
    .fetch_optional(tx)
    .await?;
    Ok(row.map(|mut q| {
        q.discount_limit_pct = DISCOUNT_LIMIT_PCT;
        q
    }))
}

// --- representations -----------------------------------------------------------------------

/// A customer.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Customer {
    /// Identifier.
    pub id: Uuid,
    /// Short code, unique in the workspace.
    pub code: String,
    /// Legal name.
    pub name: String,
    /// Tax number, unique in the workspace.
    pub tax_number: Option<String>,
    /// Tax office.
    pub tax_office: Option<String>,
    /// Contact person.
    pub contact_name: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// E-mail.
    pub email: Option<String>,
    /// Address.
    pub address: Option<String>,
    /// Payment term in days (information only).
    pub payment_term_days: i32,
    /// `candidate`, `active`, `sales_blocked` or `passive`.
    pub status: String,
    /// Why sales are blocked.
    pub blocked_reason: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// `none` (no licence recorded), `valid` or `expired`.
    pub licence_status: String,
    /// The latest expiry day of the alcohol sales licences.
    pub licence_expires_on: Option<NaiveDate>,
    /// Record version (`ETag`).
    pub version: i64,
    /// Created at.
    pub created_at: DateTime<Utc>,
    /// Updated at.
    pub updated_at: DateTime<Utc>,
}

const CUSTOMER_SQL: &str = "SELECT c.id, c.code, c.name, c.tax_number, c.tax_office, \
    c.contact_name, c.phone, c.email, c.address, c.payment_term_days, c.status, \
    c.blocked_reason, c.notes, \
    CASE WHEN l.expires_on IS NULL THEN 'none' WHEN l.expires_on >= current_date THEN 'valid' \
         ELSE 'expired' END AS licence_status, \
    l.expires_on AS licence_expires_on, c.version, c.created_at, c.updated_at \
    FROM customers c LEFT JOIN LATERAL (SELECT max(x.expires_on) AS expires_on \
        FROM customer_licences x WHERE x.customer_id = c.id AND x.deleted_at IS NULL \
          AND x.licence_type = 'alcohol_sales') l ON true \
    WHERE c.deleted_at IS NULL";

/// The delivery time window of one weekday.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct DeliveryWindow {
    /// 1 Monday to 7 Sunday.
    pub day_of_week: i32,
    /// Local time `HH:MM`.
    pub open_time: String,
    /// Local time `HH:MM`, after `open_time`.
    pub close_time: String,
}

/// A delivery point of a customer.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct DeliveryPoint {
    /// Identifier.
    pub id: Uuid,
    /// Short code, unique for the customer.
    pub code: String,
    /// Name.
    pub name: String,
    /// Address.
    pub address: Option<String>,
    /// City.
    pub city: Option<String>,
    /// District.
    pub district: Option<String>,
    /// Contact person.
    pub contact_name: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// Note for the driver.
    pub entry_note: Option<String>,
    /// The default point of the customer.
    pub is_default: bool,
    /// Inactive points take no new orders.
    pub active: bool,
    /// Record version (`ETag`).
    pub version: i64,
    /// Delivery windows.
    #[sqlx(skip)]
    pub windows: Vec<DeliveryWindow>,
}

const POINT_SQL: &str = "SELECT id, code, name, address, city, district, contact_name, phone, \
    entry_note, is_default, active, version FROM customer_delivery_points \
    WHERE deleted_at IS NULL";

/// An alcohol licence.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Licence {
    /// Identifier.
    pub id: Uuid,
    /// The delivery point the licence covers; empty for the whole customer.
    pub delivery_point_id: Option<Uuid>,
    /// `alcohol_sales`, `alcohol_service` or `other`.
    pub licence_type: String,
    /// Document number.
    pub licence_number: String,
    /// Issuer.
    pub issuing_authority: Option<String>,
    /// Last valid day.
    pub expires_on: NaiveDate,
    /// The last valid day is in the past.
    pub expired: bool,
}

const LICENCE_SQL: &str = "SELECT id, delivery_point_id, licence_type, licence_number, \
    issuing_authority, expires_on, expires_on < current_date AS expired \
    FROM customer_licences WHERE deleted_at IS NULL";

/// A customer with delivery points and licences.
#[derive(Debug, Serialize, ToSchema)]
pub struct CustomerDetail {
    /// The customer.
    pub customer: Customer,
    /// Delivery points.
    pub delivery_points: Vec<DeliveryPoint>,
    /// Licences, newest expiry first.
    pub licences: Vec<Licence>,
}

/// A page of customers.
#[derive(Debug, Serialize, ToSchema)]
pub struct CustomerList {
    /// Rows.
    pub items: Vec<Customer>,
    /// Cursor of the next page.
    pub next_cursor: Option<String>,
}

/// One tier of a price list.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct PriceTier {
    /// Identifier.
    pub id: Uuid,
    /// Product.
    pub product_id: Uuid,
    /// This quantity and above.
    pub min_quantity: f64,
    /// Price of one pack; absent without `cost.view`.
    pub unit_price: f64,
}

/// A price list.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct PriceList {
    /// Identifier.
    pub id: Uuid,
    /// Short code.
    pub code: String,
    /// Name.
    pub name: String,
    /// The customer of a special list; empty for a general list.
    pub customer_id: Option<Uuid>,
    /// Currency.
    pub currency: String,
    /// First valid day.
    pub valid_from: NaiveDate,
    /// Last valid day.
    pub valid_until: Option<NaiveDate>,
    /// Inactive lists give no price.
    pub active: bool,
    /// Record version (`ETag`).
    pub version: i64,
    /// Tiers; empty in the list view.
    #[sqlx(skip)]
    pub items: Vec<PriceTier>,
}

const PRICE_LIST_SQL: &str = "SELECT id, code, name, customer_id, currency::text AS currency, \
    valid_from, valid_until, active, version FROM price_lists WHERE deleted_at IS NULL";

/// A page of price lists.
#[derive(Debug, Serialize, ToSchema)]
pub struct PriceListPage {
    /// Rows.
    pub items: Vec<PriceList>,
    /// Cursor of the next page.
    pub next_cursor: Option<String>,
}

// --- requests ------------------------------------------------------------------------------

/// Filter of the customer list.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct CustomerFilter {
    /// Only this status.
    pub status: Option<String>,
    /// Text in the code or name.
    pub q: Option<String>,
}

/// Body of a customer create.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateCustomer {
    /// Short code.
    pub code: String,
    /// Name.
    pub name: String,
    /// Tax number.
    pub tax_number: Option<String>,
    /// Tax office.
    pub tax_office: Option<String>,
    /// Contact person.
    pub contact_name: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// E-mail.
    pub email: Option<String>,
    /// Address.
    pub address: Option<String>,
    /// Payment term in days.
    pub payment_term_days: Option<i32>,
    /// `candidate` or `active` (default).
    pub status: Option<String>,
    /// Notes.
    pub notes: Option<String>,
}

/// Body of a customer change. An absent field stays; an empty text clears.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CustomerPatch {
    /// Name.
    pub name: Option<String>,
    /// Tax number.
    pub tax_number: Option<String>,
    /// Tax office.
    pub tax_office: Option<String>,
    /// Contact person.
    pub contact_name: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// E-mail.
    pub email: Option<String>,
    /// Address.
    pub address: Option<String>,
    /// Payment term in days.
    pub payment_term_days: Option<i32>,
    /// `candidate`, `active`, `sales_blocked` or `passive`.
    pub status: Option<String>,
    /// Required with `sales_blocked`.
    pub blocked_reason: Option<String>,
    /// Notes.
    pub notes: Option<String>,
}

/// Body of a delivery point create.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateDeliveryPoint {
    /// Short code.
    pub code: String,
    /// Name.
    pub name: String,
    /// Address.
    pub address: Option<String>,
    /// City.
    pub city: Option<String>,
    /// District.
    pub district: Option<String>,
    /// Contact person.
    pub contact_name: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// Note for the driver.
    pub entry_note: Option<String>,
    /// Make this the default point.
    pub is_default: Option<bool>,
    /// Delivery windows, at most one for each weekday.
    pub windows: Option<Vec<DeliveryWindow>>,
}

/// Body of a delivery point change. `windows` replaces all windows.
#[derive(Debug, Deserialize, ToSchema)]
pub struct DeliveryPointPatch {
    /// Name.
    pub name: Option<String>,
    /// Address.
    pub address: Option<String>,
    /// City.
    pub city: Option<String>,
    /// District.
    pub district: Option<String>,
    /// Contact person.
    pub contact_name: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// Note for the driver.
    pub entry_note: Option<String>,
    /// Default flag.
    pub is_default: Option<bool>,
    /// Active flag.
    pub active: Option<bool>,
    /// All delivery windows.
    pub windows: Option<Vec<DeliveryWindow>>,
}

/// Body of a licence create.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreateLicence {
    /// The delivery point the licence covers.
    pub delivery_point_id: Option<Uuid>,
    /// `alcohol_sales` (default), `alcohol_service` or `other`.
    pub licence_type: Option<String>,
    /// Document number.
    pub licence_number: String,
    /// Issuer.
    pub issuing_authority: Option<String>,
    /// Last valid day.
    pub expires_on: NaiveDate,
}

/// One tier in a price list body.
#[derive(Debug, Deserialize, ToSchema)]
pub struct PriceTierIn {
    /// Product.
    pub product_id: Uuid,
    /// This quantity and above (default 1).
    pub min_quantity: Option<f64>,
    /// Price of one pack.
    pub unit_price: f64,
}

/// Body of a price list create.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CreatePriceList {
    /// Short code.
    pub code: String,
    /// Name.
    pub name: String,
    /// The customer of a special list.
    pub customer_id: Option<Uuid>,
    /// Currency.
    pub currency: String,
    /// First valid day.
    pub valid_from: NaiveDate,
    /// Last valid day.
    pub valid_until: Option<NaiveDate>,
    /// Tiers.
    pub items: Vec<PriceTierIn>,
}

/// Body of a price list change. `items` replaces all tiers.
#[derive(Debug, Deserialize, ToSchema)]
pub struct PriceListPatch {
    /// Name.
    pub name: Option<String>,
    /// Last valid day.
    pub valid_until: Option<NaiveDate>,
    /// Active flag.
    pub active: Option<bool>,
    /// All tiers.
    pub items: Option<Vec<PriceTierIn>>,
}

/// Query of the price resolution.
#[derive(Debug, Deserialize, ToSchema)]
pub struct PriceQuery {
    /// Customer.
    pub customer_id: Uuid,
    /// Product.
    pub product_id: Uuid,
    /// Quantity (default 1).
    pub quantity: Option<f64>,
    /// Day (default today).
    pub on: Option<NaiveDate>,
}

// --- loading -------------------------------------------------------------------------------

/// Reads one customer, with a row lock when `lock` is set.
pub(crate) async fn fetch_customer(
    tx: &mut PgConnection,
    id: Uuid,
    lock: bool,
) -> ApiResult<Customer> {
    let lock = if lock { " FOR UPDATE OF c" } else { "" };
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{CUSTOMER_SQL} AND c.id = $1{lock}"
    )))
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

async fn fetch_windows(tx: &mut PgConnection, point: Uuid) -> ApiResult<Vec<DeliveryWindow>> {
    Ok(sqlx::query_as(
        "SELECT day_of_week, to_char(open_time, 'HH24:MI') AS open_time, \
             to_char(close_time, 'HH24:MI') AS close_time \
         FROM customer_delivery_point_windows \
         WHERE delivery_point_id = $1 AND deleted_at IS NULL ORDER BY day_of_week",
    )
    .bind(point)
    .fetch_all(tx)
    .await?)
}

async fn fetch_point(tx: &mut PgConnection, customer: Uuid, id: Uuid) -> ApiResult<DeliveryPoint> {
    let mut point: DeliveryPoint = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{POINT_SQL} AND customer_id = $1 AND id = $2 FOR UPDATE"
    )))
    .bind(customer)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    point.windows = fetch_windows(tx, id).await?;
    Ok(point)
}

async fn fetch_price_list(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<PriceList> {
    let lock = if lock { " FOR UPDATE" } else { "" };
    let mut list: PriceList = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{PRICE_LIST_SQL} AND id = $1{lock}"
    )))
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    list.items = sqlx::query_as(
        "SELECT id, product_id, min_quantity::float8 AS min_quantity, \
             unit_price::float8 AS unit_price FROM price_list_items \
         WHERE price_list_id = $1 AND deleted_at IS NULL ORDER BY product_id, min_quantity",
    )
    .bind(id)
    .fetch_all(tx)
    .await?;
    Ok(list)
}

// --- writes --------------------------------------------------------------------------------

/// Refuses a tax number that another live customer uses. The advisory lock orders two
/// concurrent writers of the same number; the schema has no unique index for it.
async fn ensure_tax_number_free(
    tx: &mut PgConnection,
    ws: Uuid,
    tax_number: &str,
    own: Option<Uuid>,
) -> ApiResult<()> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(format!("customer-tax:{ws}:{tax_number}"))
        .execute(&mut *tx)
        .await?;
    let used: Option<i32> = sqlx::query_scalar(
        "SELECT 1 FROM customers WHERE tax_number = $1 AND deleted_at IS NULL \
           AND ($2::uuid IS NULL OR id <> $2) LIMIT 1",
    )
    .bind(tax_number)
    .bind(own)
    .fetch_optional(tx)
    .await?;
    if used.is_some() {
        return Err(conflict("/tax_number", "already_exists"));
    }
    Ok(())
}

fn payment_term(value: Option<i32>) -> ApiResult<Option<i32>> {
    match value {
        Some(days) if !(0..=3650).contains(&days) => {
            Err(issue("/payment_term_days", "out_of_range"))
        }
        other => Ok(other),
    }
}

async fn replace_windows(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    point: Uuid,
    windows: &[DeliveryWindow],
) -> ApiResult<()> {
    let mut days = BTreeSet::new();
    let valid_time = |t: &str| chrono::NaiveTime::parse_from_str(t, "%H:%M").ok();
    for w in windows {
        let (open, close) = (valid_time(&w.open_time), valid_time(&w.close_time));
        if !(1..=7).contains(&w.day_of_week)
            || !days.insert(w.day_of_week)
            || open.is_none()
            || close.is_none()
            || open >= close
        {
            return Err(issue("/windows", "invalid_value"));
        }
    }
    sqlx::query(
        "UPDATE customer_delivery_point_windows SET deleted_at = now(), updated_by = $2 \
         WHERE delivery_point_id = $1 AND deleted_at IS NULL",
    )
    .bind(point)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    for w in windows {
        sqlx::query(
            "INSERT INTO customer_delivery_point_windows (id, workspace_id, delivery_point_id, \
                 day_of_week, open_time, close_time, created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $5::time, $6::time, $7, $7)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(point)
        .bind(w.day_of_week)
        .bind(&w.open_time)
        .bind(&w.close_time)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    }
    Ok(())
}

async fn replace_tiers(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    list: Uuid,
    tiers: &[PriceTierIn],
) -> ApiResult<()> {
    crate::ensure_bulk_len("/items", tiers.len())?;
    sqlx::query(
        "UPDATE price_list_items SET deleted_at = now(), updated_by = $2 \
         WHERE price_list_id = $1 AND deleted_at IS NULL",
    )
    .bind(list)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    for t in tiers {
        let min = t.min_quantity.unwrap_or(1.0);
        if min <= 0.0 {
            return Err(issue("/items/min_quantity", "out_of_range"));
        }
        ensure_live(tx, "finished_products", t.product_id, "/items/product_id").await?;
        sqlx::query(
            "INSERT INTO price_list_items (id, workspace_id, price_list_id, product_id, \
                 min_quantity, unit_price, created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $5::text::numeric, $6::text::numeric, $7, $7)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(list)
        .bind(t.product_id)
        .bind(decimal("/items/min_quantity", min)?)
        .bind(decimal("/items/unit_price", t.unit_price)?)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
    }
    Ok(())
}

// --- examples ------------------------------------------------------------------------------

fn customer_example() -> Value {
    json!({"id": "0192f1c07a3b70008000000000000101", "code": "BAR-1", "name": "Harbor Bar",
        "tax_number": "1234567890", "tax_office": null, "contact_name": null, "phone": null,
        "email": null, "address": null, "payment_term_days": 30, "status": "active",
        "blocked_reason": null, "notes": null, "licence_status": "valid",
        "licence_expires_on": "2027-12-31", "version": 1,
        "created_at": "2026-12-30T10:00:00Z", "updated_at": "2026-12-30T10:00:00Z"})
}

fn point_example() -> Value {
    json!({"id": "0192f1c07a3b70008000000000000102", "code": "MAIN", "name": "Main door",
        "address": null, "city": null, "district": null, "contact_name": null, "phone": null,
        "entry_note": "Ring at the back door", "is_default": true, "active": true,
        "version": 1,
        "windows": [{"day_of_week": 1, "open_time": "09:00", "close_time": "12:00"}]})
}

fn licence_example() -> Value {
    json!({"id": "0192f1c07a3b70008000000000000103", "delivery_point_id": null,
        "licence_type": "alcohol_sales", "licence_number": "L-42", "issuing_authority": null,
        "expires_on": "2027-12-31", "expired": false})
}

fn price_list_example() -> Value {
    json!({"id": "0192f1c07a3b70008000000000000104", "code": "STD", "name": "Standard",
        "customer_id": null, "currency": "USD", "valid_from": "2026-01-01",
        "valid_until": null, "active": true, "version": 1,
        "items": [{"id": "0192f1c07a3b70008000000000000105",
            "product_id": "0192f1c07a3b70008000000000000106", "min_quantity": 1.0,
            "unit_price": 90.0}]})
}

// --- handlers ------------------------------------------------------------------------------

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/customers", tag = "customers",
    operation_id = "customer_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "Only this status"),
        ("q" = Option<String>, Query, description = "Text in the code or name"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")),
    responses((status = 200, description = "A page of customers", body = CustomerList,
        example = json!({"items": [customer_example()], "next_cursor": null}))))]
pub async fn customer_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CustomerFilter>,
) -> ApiResult<Json<Value>> {
    need(&ctx, Permission::SalesView)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Customer> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{CUSTOMER_SQL} AND ($1::text IS NULL OR c.status = $1) \
           AND ($2::text IS NULL OR strpos(lower(c.code), lower($2)) > 0 \
                OR strpos(lower(c.name), lower($2)) > 0) \
           AND ($3::uuid IS NULL OR c.id {cmp} $3) ORDER BY c.id {dir} LIMIT $4"
    )))
    .bind(filter.status)
    .bind(filter.q)
    .bind(paging.id)
    .bind(i64::from(paging.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    let page = Page::from_rows(rows, paging.limit, &paging.sort, |r| id_cursor(r.id));
    Ok(Json(priced(
        &ctx,
        &CustomerList {
            items: page.items,
            next_cursor: page.next_cursor,
        },
    )?))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/customers", tag = "customers",
    operation_id = "customer_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = CreateCustomer,
    responses((status = 201, description = "The customer", body = Customer,
        example = json!(customer_example()))))]
pub async fn customer_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<CreateCustomer>,
) -> ApiResult<Response> {
    need(&ctx, Permission::SalesManage)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let code = text("/code", &body.code, 100)?;
    let name = text("/name", &body.name, 200)?;
    let status = body.status.as_deref().unwrap_or("active");
    if !matches!(status, "candidate" | "active") {
        return Err(issue("/status", "invalid_value"));
    }
    let tax = opt_text("/tax_number", body.tax_number.as_deref(), 50)?.filter(|t| !t.is_empty());
    let term = payment_term(body.payment_term_days)?.unwrap_or(0);
    let mut tx = ctx.begin(&state.db).await?;
    if let Some(tax) = &tax {
        ensure_tax_number_free(&mut tx, ws, tax, None).await?;
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO customers (id, workspace_id, code, name, tax_number, tax_office, \
             contact_name, phone, email, address, payment_term_days, status, notes, \
             created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $14)",
    )
    .bind(id)
    .bind(ws)
    .bind(code)
    .bind(name)
    .bind(tax)
    .bind(opt_text("/tax_office", body.tax_office.as_deref(), 200)?)
    .bind(opt_text(
        "/contact_name",
        body.contact_name.as_deref(),
        200,
    )?)
    .bind(opt_text("/phone", body.phone.as_deref(), 50)?)
    .bind(opt_text("/email", body.email.as_deref(), 320)?)
    .bind(opt_text("/address", body.address.as_deref(), 2000)?)
    .bind(term)
    .bind(status)
    .bind(opt_text("/notes", body.notes.as_deref(), 2000)?)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/code", "already_exists"),
        _ => db_error(e),
    })?;
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordCreate,
        "customer",
        id,
        json!({"status": status}),
    )
    .await?;
    let customer = fetch_customer(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/customers/{id}"),
        customer.version,
        &priced(&ctx, &customer)?,
    ))
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/customers/{id}", tag = "customers",
    operation_id = "customer_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer")),
    responses((status = 200, description = "The customer with points and licences",
            body = CustomerDetail,
            example = json!({"customer": customer_example(),
                "delivery_points": [point_example()], "licences": [licence_example()]})),
        (status = 304, description = "Not modified")))]
pub async fn customer_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    need(&ctx, Permission::SalesView)?;
    let mut tx = ctx.begin(&state.db).await?;
    let customer = fetch_customer(&mut tx, id, false).await?;
    let mut delivery_points: Vec<DeliveryPoint> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{POINT_SQL} AND customer_id = $1 ORDER BY id"
    )))
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    for point in &mut delivery_points {
        point.windows = fetch_windows(&mut tx, point.id).await?;
    }
    let licences: Vec<Licence> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{LICENCE_SQL} AND customer_id = $1 ORDER BY expires_on DESC, id"
    )))
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let version = customer.version;
    let body = priced(
        &ctx,
        &CustomerDetail {
            customer,
            delivery_points,
            licences,
        },
    )?;
    Ok(concurrency::conditional_get(&headers, version, &body))
}

#[utoipa::path(patch, path = "/v1/workspaces/{workspace_id}/customers/{id}", tag = "customers",
    operation_id = "customer_update",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer"),
        ("If-Match" = String, Header, description = "Version of the customer")),
    request_body(content = CustomerPatch, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The customer", body = Customer,
        example = json!(customer_example()))))]
pub async fn customer_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(body): MergePatch<CustomerPatch>,
) -> ApiResult<Response> {
    need(&ctx, Permission::SalesManage)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let name = body
        .name
        .as_deref()
        .map(|n| text("/name", n, 200))
        .transpose()?;
    let tax = opt_text("/tax_number", body.tax_number.as_deref(), 50)?;
    let term = payment_term(body.payment_term_days)?;
    if let Some(status) = body.status.as_deref()
        && !matches!(status, "candidate" | "active" | "sales_blocked" | "passive")
    {
        return Err(issue("/status", "invalid_value"));
    }
    let reason = opt_text("/blocked_reason", body.blocked_reason.as_deref(), 500)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch_customer(&mut tx, id, true).await?;
    precondition(&ctx, &headers, before.version, &before)?;
    let status = body.status.clone().unwrap_or_else(|| before.status.clone());
    let blocked = status == "sales_blocked";
    if (blocked || before.status == "sales_blocked")
        && (status != before.status || reason.is_some())
    {
        need(&ctx, Permission::SalesApprove)?;
    }
    if blocked
        && reason
            .as_deref()
            .or(before.blocked_reason.as_deref())
            .is_none_or(str::is_empty)
    {
        return Err(issue("/blocked_reason", "required"));
    }
    if let Some(tax) = tax.as_deref().filter(|t| !t.is_empty()) {
        ensure_tax_number_free(&mut tx, ws, tax, Some(id)).await?;
    }
    sqlx::query(
        "UPDATE customers SET name = coalesce($2, name), \
             tax_number = CASE WHEN $3::text IS NULL THEN tax_number ELSE nullif($3, '') END, \
             tax_office = CASE WHEN $4::text IS NULL THEN tax_office ELSE nullif($4, '') END, \
             contact_name = CASE WHEN $5::text IS NULL THEN contact_name ELSE nullif($5, '') END, \
             phone = CASE WHEN $6::text IS NULL THEN phone ELSE nullif($6, '') END, \
             email = CASE WHEN $7::text IS NULL THEN email ELSE nullif($7, '') END, \
             address = CASE WHEN $8::text IS NULL THEN address ELSE nullif($8, '') END, \
             payment_term_days = coalesce($9, payment_term_days), status = $10, \
             active = ($10 <> 'passive'), \
             blocked_reason = coalesce($11, blocked_reason), \
             blocked_by = CASE WHEN $10 = 'sales_blocked' THEN coalesce(blocked_by, $13) END, \
             notes = CASE WHEN $12::text IS NULL THEN notes ELSE nullif($12, '') END, \
             updated_by = $13 WHERE id = $1",
    )
    .bind(id)
    .bind(name)
    .bind(tax)
    .bind(opt_text("/tax_office", body.tax_office.as_deref(), 200)?)
    .bind(opt_text(
        "/contact_name",
        body.contact_name.as_deref(),
        200,
    )?)
    .bind(opt_text("/phone", body.phone.as_deref(), 50)?)
    .bind(opt_text("/email", body.email.as_deref(), 320)?)
    .bind(opt_text("/address", body.address.as_deref(), 2000)?)
    .bind(term)
    .bind(&status)
    .bind(reason.filter(|r| !r.is_empty()))
    .bind(opt_text("/notes", body.notes.as_deref(), 2000)?)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let event = if status == before.status {
        AuditEvent::RecordUpdate
    } else {
        AuditEvent::RecordStatusChange
    };
    audit(
        &mut tx,
        &ctx,
        ws,
        event,
        "customer",
        id,
        json!({"status": status}),
    )
    .await?;
    let after = fetch_customer(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        after.version,
        &priced(&ctx, &after)?,
    ))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/customers/{id}/delivery-points",
    tag = "customers", operation_id = "deliverypoint_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = CreateDeliveryPoint,
    responses((status = 201, description = "The delivery point", body = DeliveryPoint,
        example = json!(point_example()))))]
pub async fn deliverypoint_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, customer)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<CreateDeliveryPoint>,
) -> ApiResult<Response> {
    need(&ctx, Permission::SalesManage)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let code = text("/code", &body.code, 50)?;
    let name = text("/name", &body.name, 200)?;
    let mut tx = ctx.begin(&state.db).await?;
    fetch_customer(&mut tx, customer, true).await?;
    let is_default = body.is_default.unwrap_or(false);
    if is_default {
        clear_default_point(&mut tx, customer, user).await?;
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO customer_delivery_points (id, workspace_id, customer_id, code, name, \
             address, city, district, contact_name, phone, entry_note, is_default, \
             created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $13)",
    )
    .bind(id)
    .bind(ws)
    .bind(customer)
    .bind(code)
    .bind(name)
    .bind(opt_text("/address", body.address.as_deref(), 2000)?)
    .bind(opt_text("/city", body.city.as_deref(), 100)?)
    .bind(opt_text("/district", body.district.as_deref(), 100)?)
    .bind(opt_text(
        "/contact_name",
        body.contact_name.as_deref(),
        200,
    )?)
    .bind(opt_text("/phone", body.phone.as_deref(), 50)?)
    .bind(opt_text("/entry_note", body.entry_note.as_deref(), 500)?)
    .bind(is_default)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/code", "already_exists"),
        _ => db_error(e),
    })?;
    replace_windows(
        &mut tx,
        ws,
        user,
        id,
        body.windows.as_deref().unwrap_or_default(),
    )
    .await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordCreate,
        "delivery_point",
        id,
        json!({"customer_id": customer}),
    )
    .await?;
    let point = fetch_point(&mut tx, customer, id).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/customers/{customer}"),
        point.version,
        &point,
    ))
}

async fn clear_default_point(tx: &mut PgConnection, customer: Uuid, user: Uuid) -> ApiResult<()> {
    sqlx::query(
        "UPDATE customer_delivery_points SET is_default = false, updated_by = $2 \
         WHERE customer_id = $1 AND is_default AND deleted_at IS NULL",
    )
    .bind(customer)
    .bind(user)
    .execute(tx)
    .await?;
    Ok(())
}

#[utoipa::path(patch,
    path = "/v1/workspaces/{workspace_id}/customers/{id}/delivery-points/{point_id}",
    tag = "customers", operation_id = "deliverypoint_update",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer"),
        ("point_id" = Uuid, Path, description = "Delivery point"),
        ("If-Match" = String, Header, description = "Version of the delivery point")),
    request_body(content = DeliveryPointPatch, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The delivery point", body = DeliveryPoint,
        example = json!(point_example()))))]
pub async fn deliverypoint_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, customer, id)): Path<(Uuid, Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(body): MergePatch<DeliveryPointPatch>,
) -> ApiResult<Response> {
    need(&ctx, Permission::SalesManage)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let name = body
        .name
        .as_deref()
        .map(|n| text("/name", n, 200))
        .transpose()?;
    let mut tx = ctx.begin(&state.db).await?;
    fetch_customer(&mut tx, customer, true).await?;
    let before = fetch_point(&mut tx, customer, id).await?;
    precondition(&ctx, &headers, before.version, &before)?;
    if body.is_default == Some(true) && !before.is_default {
        clear_default_point(&mut tx, customer, user).await?;
    }
    sqlx::query(
        "UPDATE customer_delivery_points SET name = coalesce($2, name), \
             address = CASE WHEN $3::text IS NULL THEN address ELSE nullif($3, '') END, \
             city = CASE WHEN $4::text IS NULL THEN city ELSE nullif($4, '') END, \
             district = CASE WHEN $5::text IS NULL THEN district ELSE nullif($5, '') END, \
             contact_name = CASE WHEN $6::text IS NULL THEN contact_name ELSE nullif($6, '') END, \
             phone = CASE WHEN $7::text IS NULL THEN phone ELSE nullif($7, '') END, \
             entry_note = CASE WHEN $8::text IS NULL THEN entry_note ELSE nullif($8, '') END, \
             is_default = coalesce($9, is_default), active = coalesce($10, active), \
             updated_by = $11 WHERE id = $1",
    )
    .bind(id)
    .bind(name)
    .bind(opt_text("/address", body.address.as_deref(), 2000)?)
    .bind(opt_text("/city", body.city.as_deref(), 100)?)
    .bind(opt_text("/district", body.district.as_deref(), 100)?)
    .bind(opt_text(
        "/contact_name",
        body.contact_name.as_deref(),
        200,
    )?)
    .bind(opt_text("/phone", body.phone.as_deref(), 50)?)
    .bind(opt_text("/entry_note", body.entry_note.as_deref(), 500)?)
    .bind(body.is_default)
    .bind(body.active)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    if let Some(windows) = &body.windows {
        replace_windows(&mut tx, ws, user, id, windows).await?;
    }
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordUpdate,
        "delivery_point",
        id,
        json!({"customer_id": customer}),
    )
    .await?;
    let after = fetch_point(&mut tx, customer, id).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        after.version,
        &after,
    ))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/customers/{id}/licences",
    tag = "customers", operation_id = "licence_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = CreateLicence,
    responses((status = 201, description = "The licence", body = Licence,
        example = json!(licence_example()))))]
pub async fn licence_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, customer)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<CreateLicence>,
) -> ApiResult<Response> {
    need(&ctx, Permission::SalesManage)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let number = text("/licence_number", &body.licence_number, 100)?;
    let kind = body.licence_type.as_deref().unwrap_or("alcohol_sales");
    if !matches!(kind, "alcohol_sales" | "alcohol_service" | "other") {
        return Err(issue("/licence_type", "invalid_value"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    fetch_customer(&mut tx, customer, true).await?;
    if let Some(point) = body.delivery_point_id {
        fetch_point(&mut tx, customer, point)
            .await
            .map_err(|_| issue("/delivery_point_id", "reference_not_found"))?;
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO customer_licences (id, workspace_id, customer_id, delivery_point_id, \
             licence_type, licence_number, issuing_authority, expires_on, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(customer)
    .bind(body.delivery_point_id)
    .bind(kind)
    .bind(number)
    .bind(opt_text(
        "/issuing_authority",
        body.issuing_authority.as_deref(),
        200,
    )?)
    .bind(body.expires_on)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordCreate,
        "customer_licence",
        id,
        json!({"customer_id": customer, "expires_on": body.expires_on}),
    )
    .await?;
    let licence: Licence =
        sqlx::query_as(sqlx::AssertSqlSafe(format!("{LICENCE_SQL} AND id = $1")))
            .bind(id)
            .fetch_one(&mut *tx)
            .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/customers/{customer}"),
        1,
        &licence,
    ))
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/price-lists", tag = "customers",
    operation_id = "pricelist_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("limit" = Option<u32>, Query, description = "Page size"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")),
    responses((status = 200, description = "A page of price lists", body = PriceListPage,
        example = json!({"items": [price_list_example()], "next_cursor": null}))))]
pub async fn pricelist_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
) -> ApiResult<Json<Value>> {
    need(&ctx, Permission::SalesView)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<PriceList> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{PRICE_LIST_SQL} AND ($1::uuid IS NULL OR id {cmp} $1) ORDER BY id {dir} LIMIT $2"
    )))
    .bind(paging.id)
    .bind(i64::from(paging.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    let page = Page::from_rows(rows, paging.limit, &paging.sort, |r| id_cursor(r.id));
    Ok(Json(priced(
        &ctx,
        &PriceListPage {
            items: page.items,
            next_cursor: page.next_cursor,
        },
    )?))
}

#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/price-lists", tag = "customers",
    operation_id = "pricelist_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = CreatePriceList,
    responses((status = 201, description = "The price list", body = PriceList,
        example = json!(price_list_example()))))]
pub async fn pricelist_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<CreatePriceList>,
) -> ApiResult<Response> {
    need(&ctx, Permission::SalesApprove)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let code = text("/code", &body.code, 100)?;
    let name = text("/name", &body.name, 200)?;
    let money = currency("/currency", &body.currency)?;
    if body.valid_until.is_some_and(|u| u < body.valid_from) {
        return Err(issue("/valid_until", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    if let Some(customer) = body.customer_id {
        ensure_live(&mut tx, "customers", customer, "/customer_id").await?;
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO price_lists (id, workspace_id, customer_id, code, name, currency, \
             valid_from, valid_until, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.customer_id)
    .bind(code)
    .bind(name)
    .bind(money)
    .bind(body.valid_from)
    .bind(body.valid_until)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(|e| match sqlstate(&e).as_deref() {
        Some("23505") => conflict("/code", "already_exists"),
        _ => db_error(e),
    })?;
    replace_tiers(&mut tx, ws, user, id, &body.items).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordCreate,
        "price_list",
        id,
        json!({"tiers": body.items.len()}),
    )
    .await?;
    let list = fetch_price_list(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/price-lists/{id}"),
        list.version,
        &priced(&ctx, &list)?,
    ))
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/price-lists/{id}", tag = "customers",
    operation_id = "pricelist_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Price list")),
    responses((status = 200, description = "The price list", body = PriceList,
            example = json!(price_list_example())),
        (status = 304, description = "Not modified")))]
pub async fn pricelist_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    need(&ctx, Permission::SalesView)?;
    let mut tx = ctx.begin(&state.db).await?;
    let list = fetch_price_list(&mut tx, id, false).await?;
    Ok(concurrency::conditional_get(
        &headers,
        list.version,
        &priced(&ctx, &list)?,
    ))
}

#[utoipa::path(patch, path = "/v1/workspaces/{workspace_id}/price-lists/{id}",
    tag = "customers", operation_id = "pricelist_update",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Price list"),
        ("If-Match" = String, Header, description = "Version of the price list")),
    request_body(content = PriceListPatch, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The price list", body = PriceList,
        example = json!(price_list_example()))))]
pub async fn pricelist_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(body): MergePatch<PriceListPatch>,
) -> ApiResult<Response> {
    need(&ctx, Permission::SalesApprove)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let name = body
        .name
        .as_deref()
        .map(|n| text("/name", n, 200))
        .transpose()?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch_price_list(&mut tx, id, true).await?;
    precondition(&ctx, &headers, before.version, &before)?;
    if body.valid_until.is_some_and(|u| u < before.valid_from) {
        return Err(issue("/valid_until", "out_of_range"));
    }
    sqlx::query(
        "UPDATE price_lists SET name = coalesce($2, name), \
             valid_until = coalesce($3, valid_until), active = coalesce($4, active), \
             updated_by = $5 WHERE id = $1",
    )
    .bind(id)
    .bind(name)
    .bind(body.valid_until)
    .bind(body.active)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    if let Some(tiers) = &body.items {
        replace_tiers(&mut tx, ws, user, id, tiers).await?;
    }
    audit(
        &mut tx,
        &ctx,
        ws,
        AuditEvent::RecordUpdate,
        "price_list",
        id,
        json!({"tiers_replaced": body.items.is_some()}),
    )
    .await?;
    let after = fetch_price_list(&mut tx, id, false).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        after.version,
        &priced(&ctx, &after)?,
    ))
}

#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/price-quote", tag = "customers",
    operation_id = "price_resolve",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("customer_id" = Uuid, Query, description = "Customer"),
        ("product_id" = Uuid, Query, description = "Product"),
        ("quantity" = Option<f64>, Query, description = "Quantity (default 1)"),
        ("on" = Option<String>, Query, description = "Day (default today)")),
    responses((status = 200, description = "The price that applies", body = PriceQuote,
        example = json!({"price_list_id": "0192f1c07a3b70008000000000000104",
            "product_id": "0192f1c07a3b70008000000000000106", "min_quantity": 10.0,
            "unit_price": 80.0, "currency": "USD", "discount_limit_pct": 10.0}))))]
pub async fn price_resolve(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(query): ApiQuery<PriceQuery>,
) -> ApiResult<Json<Value>> {
    need(&ctx, Permission::SalesView)?;
    // A price is the whole answer, so a caller who may not see prices gets no answer.
    need(&ctx, Permission::CostView)?;
    let mut tx = ctx.begin(&state.db).await?;
    fetch_customer(&mut tx, query.customer_id, false).await?;
    let quote = resolve_price(
        &mut tx,
        query.customer_id,
        query.product_id,
        query.quantity.unwrap_or(1.0),
        query.on.unwrap_or_else(|| Utc::now().date_naive()),
        None,
    )
    .await?
    .ok_or_else(not_found)?;
    Ok(Json(priced(&ctx, &quote)?))
}

// --- registry entry ------------------------------------------------------------------------

fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/customers"), post(customer_create))
            .route(
                &format!("{WS}/customers/{{id}}/delivery-points"),
                post(deliverypoint_create),
            )
            .route(
                &format!("{WS}/customers/{{id}}/licences"),
                post(licence_create),
            )
            .route(&format!("{WS}/price-lists"), post(pricelist_create)),
    );
    let others = Router::new()
        .route(&format!("{WS}/customers"), get(customer_list))
        .route(
            &format!("{WS}/customers/{{id}}"),
            get(customer_get).patch(customer_update),
        )
        .route(
            &format!("{WS}/customers/{{id}}/delivery-points/{{point_id}}"),
            patch(deliverypoint_update),
        )
        .route(&format!("{WS}/price-lists"), get(pricelist_list))
        .route(
            &format!("{WS}/price-lists/{{id}}"),
            get(pricelist_get).patch(pricelist_update),
        )
        .route(&format!("{WS}/price-quote"), get(price_resolve));
    crate::authenticated(state, creates.merge(others))
}

/// Operation specs of this module. `finished_goods` and `sales_orders` use the error lists.
pub(crate) mod spec {
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch, Internal,
        MalformedRequest, NotFound, PayloadTooLarge, PreconditionRequired, RateLimited,
        Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
        VersionMismatch,
    };
    use crate::openapi::{OperationSpec, file_op};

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
        VersionMismatch,
        PreconditionRequired,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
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

    const fn read(id: &'static str) -> OperationSpec {
        file_op(id, Some("sales.view"), None, READ)
    }
    const fn create(id: &'static str, permission: &'static str) -> OperationSpec {
        file_op(id, Some(permission), Some(Concurrency::Append), CREATE)
    }
    const fn update(id: &'static str, permission: &'static str) -> OperationSpec {
        file_op(id, Some(permission), Some(Concurrency::Optimistic), UPDATE)
    }

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        read("customer_list"),
        create("customer_create", "sales.manage"),
        read("customer_get"),
        update("customer_update", "sales.manage"),
        create("deliverypoint_create", "sales.manage"),
        update("deliverypoint_update", "sales.manage"),
        create("licence_create", "sales.manage"),
        read("pricelist_list"),
        create("pricelist_create", "sales.approve"),
        read("pricelist_get"),
        update("pricelist_update", "sales.approve"),
        read("price_resolve"),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        customer_list,
        customer_create,
        customer_get,
        customer_update,
        deliverypoint_create,
        deliverypoint_update,
        licence_create,
        pricelist_list,
        pricelist_create,
        pricelist_get,
        pricelist_update,
        price_resolve
    ),
    components(schemas(
        Customer,
        CustomerList,
        CustomerDetail,
        CustomerFilter,
        CreateCustomer,
        CustomerPatch,
        DeliveryWindow,
        DeliveryPoint,
        CreateDeliveryPoint,
        DeliveryPointPatch,
        Licence,
        CreateLicence,
        PriceTier,
        PriceTierIn,
        PriceList,
        PriceListPage,
        CreatePriceList,
        PriceListPatch,
        PriceQuery,
        PriceQuote
    )),
    tags((name = "customers", description = "Customers, delivery points, licences and prices"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "customers",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
