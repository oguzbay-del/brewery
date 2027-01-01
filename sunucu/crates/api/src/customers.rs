//! Customers (PS5, #2267, migration 0299): customer cards with contact persons, delivery points,
//! visits with a follow-up task, and the CSV import of cards. Nothing is deleted except a contact
//! person: a customer that is no longer used gets the status `passive`. There is no credit limit;
//! a person closes the shipping with the status `blocked` and a reason.
//!
//! Who sees what (scope v2, section 7): a role with `sales.manage` and without `sales.approve`
//! (field sales) works only with the customers and visits of its own person. A driver
//! (`delivery.perform` without a sales or warehouse right) sees customers only through a stop, so
//! these operations refuse a driver. A role that only reads (`sales.view` without `sales.manage` and
//! `sales.approve`) gets no contact, tax, licence or note field and no visit. Names, addresses and free text go into the audit chain only
//! as "changed" (ADR-0007 rule 5.5).

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, patch, post},
};
use chrono::{DateTime, NaiveDate, NaiveTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue, MergePatch},
    library::{created_response, id_cursor, issue, name_cursor, not_found, paging, workspace},
    pagination::{ListParams, Page},
    recipe_org::conflict,
    trade_master::{audit, constraint_error, done, optional, patched, text},
};

pub(crate) const VIEW_PERMISSION: &str = "sales.view";
pub(crate) const MANAGE_PERMISSION: &str = "sales.manage";
pub(crate) const OFFICE_PERMISSION: &str = "sales.approve";

pub(crate) const KINDS: &[&str] = &[
    "dealer",
    "distributor",
    "bar",
    "restaurant",
    "hotel",
    "market",
    "event",
];
const STATUSES: &[&str] = &["candidate", "active", "blocked", "passive"];
const VISIT_STATUSES: &[&str] = &["planned", "done", "cancelled"];
/// Most cards in one import.
const MAX_IMPORT_ROWS: usize = 500;

/// Personal data and free text of a card.
const CUSTOMER_PERSONAL: &[&str] = &[
    "legal_name",
    "trade_name",
    "tax_number",
    "tax_office",
    "email",
    "phone",
    "address",
    "city",
    "alcohol_licence_no",
    "block_reason",
    "notes",
    "contacts",
];
const POINT_PERSONAL: &[&str] = &[
    "name",
    "address",
    "city",
    "district",
    "latitude",
    "longitude",
    "entry_note",
];
const VISIT_PERSONAL: &[&str] = &["customer_name", "note", "follow_up"];

// --- representations ---------------------------------------------------------------------

/// A contact person of a customer.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct CustomerContact {
    /// 1 to 200 characters.
    pub full_name: String,
    /// Job title.
    pub title: Option<String>,
    /// E-mail address.
    pub email: Option<String>,
    /// Phone number.
    pub phone: Option<String>,
    /// The main contact. A customer has at most one.
    #[serde(default)]
    pub is_primary: bool,
}

/// A customer. A role that only reads gets `null` in the tax, licence, e-mail, phone, address,
/// `block_reason` and `notes` fields and no contact.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Customer {
    /// Identifier.
    pub id: Uuid,
    /// Code, unique in the workspace.
    pub code: String,
    /// `dealer`, `distributor`, `bar`, `restaurant`, `hotel`, `market` or `event`.
    pub kind: String,
    /// Registered name.
    pub legal_name: String,
    /// Trade name.
    pub trade_name: Option<String>,
    /// Tax number, unique in the workspace.
    pub tax_number: Option<String>,
    /// Tax office.
    pub tax_office: Option<String>,
    /// E-mail address.
    pub email: Option<String>,
    /// Phone number.
    pub phone: Option<String>,
    /// Street address.
    pub address: Option<String>,
    /// City.
    pub city: Option<String>,
    /// ISO 3166-1 alpha-2.
    pub country: Option<String>,
    /// Days to pay (information only).
    pub payment_term_days: i32,
    /// The user who looks after the customer.
    pub sales_rep_id: Option<Uuid>,
    /// Number of the document that lets the customer sell alcohol.
    pub alcohol_licence_no: Option<String>,
    /// Last day of that document.
    pub alcohol_licence_expires_on: Option<NaiveDate>,
    /// `candidate`, `active`, `blocked` (no shipping) or `passive`.
    pub status: String,
    /// Why the customer is blocked.
    pub block_reason: Option<String>,
    /// Notes.
    pub notes: Option<String>,
    /// Kegs that may be at the customer at one time; `null` for no limit.
    pub keg_limit: Option<i32>,
    /// Version (`ETag`).
    pub version: i64,
    /// Contact persons.
    #[sqlx(skip)]
    pub contacts: Vec<CustomerContact>,
}

/// Body of a new customer.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewCustomer {
    /// 1 to 50 characters.
    pub code: String,
    /// `dealer`, `distributor`, `bar`, `restaurant`, `hotel`, `market` or `event`.
    pub kind: String,
    /// 1 to 300 characters.
    pub legal_name: String,
    /// Up to 300 characters.
    pub trade_name: Option<String>,
    /// 1 to 50 characters.
    pub tax_number: Option<String>,
    /// Up to 200 characters.
    pub tax_office: Option<String>,
    /// Up to 320 characters.
    pub email: Option<String>,
    /// Up to 50 characters.
    pub phone: Option<String>,
    /// Up to 500 characters.
    pub address: Option<String>,
    /// Up to 100 characters.
    pub city: Option<String>,
    /// Two capital letters.
    pub country: Option<String>,
    /// 0 to 3650.
    #[serde(default)]
    pub payment_term_days: i32,
    /// An active member. Field sales can give only its own person, which is its default.
    pub sales_rep_id: Option<Uuid>,
    /// 1 to 100 characters.
    pub alcohol_licence_no: Option<String>,
    /// Last day of the alcohol document.
    pub alcohol_licence_expires_on: Option<NaiveDate>,
    /// Default `candidate`.
    #[serde(default = "candidate")]
    pub status: String,
    /// Necessary for `blocked`, 1 to 500 characters. Another status removes it.
    pub block_reason: Option<String>,
    /// Up to 2000 characters.
    pub notes: Option<String>,
    /// Zero or more kegs at the customer at one time; an order over it needs an approval. `null`:
    /// no limit. Only the sales office sets it.
    pub keg_limit: Option<i32>,
    /// Contact persons, at most 50. A person that is not in the new list is deleted for good.
    #[serde(default)]
    pub contacts: Vec<CustomerContact>,
}

fn candidate() -> String {
    "candidate".to_owned()
}

const CUSTOMER_FIELDS: &[&str] = &[
    "code",
    "kind",
    "legal_name",
    "trade_name",
    "tax_number",
    "tax_office",
    "email",
    "phone",
    "address",
    "city",
    "country",
    "payment_term_days",
    "sales_rep_id",
    "alcohol_licence_no",
    "alcohol_licence_expires_on",
    "status",
    "block_reason",
    "notes",
    "keg_limit",
    "contacts",
];

/// A delivery point of a customer. A role that only reads gets no `entry_note`; the street address
/// and the position need a sales right or `delivery.perform`.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct DeliveryPoint {
    /// Identifier.
    pub id: Uuid,
    /// The customer.
    pub customer_id: Uuid,
    /// Name, unique in the active points of the customer.
    pub name: String,
    /// Street address.
    pub address: Option<String>,
    /// City.
    pub city: Option<String>,
    /// District.
    pub district: Option<String>,
    /// Latitude.
    pub latitude: Option<f64>,
    /// Longitude.
    pub longitude: Option<f64>,
    /// Start of the delivery hours, `HH:MM`, local time of the point.
    pub window_from: Option<String>,
    /// End of the delivery hours, `HH:MM`.
    pub window_to: Option<String>,
    /// How to enter.
    pub entry_note: Option<String>,
    /// A point that is not used gets `false`.
    pub active: bool,
    /// Version (`ETag`).
    pub version: i64,
}

/// Body of a new delivery point.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewDeliveryPoint {
    /// 1 to 200 characters.
    pub name: String,
    /// Up to 500 characters.
    pub address: Option<String>,
    /// Up to 100 characters.
    pub city: Option<String>,
    /// Up to 100 characters.
    pub district: Option<String>,
    /// -90 to 90. Give the longitude too.
    pub latitude: Option<f64>,
    /// -180 to 180.
    pub longitude: Option<f64>,
    /// `HH:MM`. Give the end too.
    pub window_from: Option<String>,
    /// `HH:MM`, after the start.
    pub window_to: Option<String>,
    /// Up to 1000 characters.
    pub entry_note: Option<String>,
    /// Default `true`.
    #[serde(default = "yes")]
    pub active: bool,
}

fn yes() -> bool {
    true
}

const POINT_FIELDS: &[&str] = &[
    "name",
    "address",
    "city",
    "district",
    "latitude",
    "longitude",
    "window_from",
    "window_to",
    "entry_note",
    "active",
];

/// A planned or done visit.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct CustomerVisit {
    /// Identifier.
    pub id: Uuid,
    /// The customer.
    pub customer_id: Uuid,
    /// Name of the customer.
    pub customer_name: String,
    /// The user who makes the visit.
    pub assigned_to: Uuid,
    /// `planned`, `done` or `cancelled`.
    pub status: String,
    /// Planned day.
    pub planned_on: Option<NaiveDate>,
    /// Time of the visit; only for `done`.
    pub visited_at: Option<DateTime<Utc>>,
    /// Visit note.
    pub note: Option<String>,
    /// Follow-up task.
    pub follow_up: Option<String>,
    /// Due day of the follow-up task.
    pub follow_up_on: Option<NaiveDate>,
    /// The follow-up task is complete.
    pub follow_up_done: bool,
    /// Version (`ETag`).
    pub version: i64,
}

/// Body of a new visit.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewCustomerVisit {
    /// An active member. Default: the caller. Field sales can give only its own person.
    pub assigned_to: Option<Uuid>,
    /// Default `planned`.
    #[serde(default = "planned")]
    pub status: String,
    /// Necessary for `planned`.
    pub planned_on: Option<NaiveDate>,
    /// Default for `done`: now. Another status removes it.
    pub visited_at: Option<DateTime<Utc>>,
    /// Up to 4000 characters.
    pub note: Option<String>,
    /// 1 to 500 characters.
    pub follow_up: Option<String>,
    /// Only with `follow_up`.
    pub follow_up_on: Option<NaiveDate>,
    /// Only with `follow_up`.
    #[serde(default)]
    pub follow_up_done: bool,
}

fn planned() -> String {
    "planned".to_owned()
}

const VISIT_FIELDS: &[&str] = &[
    "assigned_to",
    "status",
    "planned_on",
    "visited_at",
    "note",
    "follow_up",
    "follow_up_on",
    "follow_up_done",
];

/// Body of a CSV import.
#[derive(Debug, Deserialize, ToSchema)]
pub struct CustomerImport {
    /// CSV text with a header row and `,` or `;` between the cells. Columns: the fields of a new
    /// customer without `contacts` and `sales_rep_id`, plus `contact_name`, `contact_email` and
    /// `contact_phone` for the main contact. `code`, `kind` and `legal_name` are necessary.
    pub csv: String,
    /// `true` checks the file and saves nothing.
    #[serde(default)]
    pub dry_run: bool,
}

/// Result of a CSV import.
#[derive(Debug, Serialize, ToSchema)]
pub struct CustomerImportResult {
    /// Cards in the file.
    pub rows: usize,
    /// Cards that were saved: all or, for a dry run, none.
    pub created: usize,
}

/// Filter of the customer list.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct CustomerFilter {
    /// Text in the code or a name (case blind).
    pub q: Option<String>,
    /// Only this status.
    pub status: Option<String>,
    /// Only this kind.
    pub kind: Option<String>,
    /// Only the customers of this user.
    pub sales_rep_id: Option<Uuid>,
}

/// Filter of the visit list.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct VisitFilter {
    /// Only this customer.
    pub customer_id: Option<Uuid>,
    /// Only the visits of this user.
    pub assigned_to: Option<Uuid>,
    /// Only this status.
    pub status: Option<String>,
    /// Planned on or after this day.
    pub planned_from: Option<NaiveDate>,
    /// Planned on or before this day.
    pub planned_until: Option<NaiveDate>,
    /// `true`: only visits with a follow-up task that is not complete.
    pub open_follow_up: Option<bool>,
}

const COLUMNS: &str = "id, code, kind, legal_name, trade_name, tax_number, tax_office, email, \
     phone, address, city, country, payment_term_days, sales_rep_id, alcohol_licence_no, \
     alcohol_licence_expires_on, status, block_reason, notes, keg_limit, version";
const POINT_COLUMNS: &str = "id, customer_id, name, address, city, district, latitude, \
     longitude, to_char(window_from, 'HH24:MI') AS window_from, \
     to_char(window_to, 'HH24:MI') AS window_to, entry_note, active, version";
const VISIT_SELECT: &str = "SELECT v.id, v.customer_id, c.legal_name AS customer_name, \
     v.assigned_to, v.status, v.planned_on, v.visited_at, v.note, v.follow_up, v.follow_up_on, \
     v.follow_up_done, v.version \
     FROM customer_visits v JOIN customers c ON c.id = v.customer_id \
     WHERE v.deleted_at IS NULL AND c.deleted_at IS NULL";

// --- permissions -------------------------------------------------------------------------

/// The user whose records are the only ones the caller can use; `None` for all records.
pub(crate) fn own_only(ctx: &RequestContext) -> Option<Uuid> {
    (ctx.has_permission(MANAGE_PERMISSION) && !ctx.has_permission(OFFICE_PERMISSION))
        .then_some(ctx.identity.user_id)
}

pub(crate) fn require_view(ctx: &RequestContext) -> ApiResult<()> {
    ctx.require(VIEW_PERMISSION)?;
    let driver = ctx.has_permission("delivery.perform")
        && !ctx.has_permission(MANAGE_PERMISSION)
        && !ctx.has_permission("warehouse.manage");
    if driver {
        return Err(ApiError::new(ErrorCode::Forbidden));
    }
    Ok(())
}

/// Whether the caller sees personal data and notes: only the sales roles.
fn sees_personal(ctx: &RequestContext) -> bool {
    ctx.has_permission(MANAGE_PERMISSION) || ctx.has_permission(OFFICE_PERMISSION)
}

fn require_visits(ctx: &RequestContext) -> ApiResult<()> {
    require_view(ctx)?;
    if sees_personal(ctx) {
        Ok(())
    } else {
        Err(ApiError::new(ErrorCode::Forbidden))
    }
}

impl Customer {
    /// Removes what a role that only reads must not see.
    fn hide_personal(&mut self) {
        self.tax_number = None;
        self.tax_office = None;
        self.email = None;
        self.phone = None;
        self.address = None;
        self.alcohol_licence_no = None;
        self.alcohol_licence_expires_on = None;
        self.block_reason = None;
        self.notes = None;
        self.contacts.clear();
    }
}

impl DeliveryPoint {
    /// Removes what a role that only reads must not see. The delivery needs the place.
    fn hide_personal(&mut self, delivers: bool) {
        self.entry_note = None;
        if !delivers {
            self.address = None;
            self.latitude = None;
            self.longitude = None;
        }
    }
}

pub(crate) fn require_manage(ctx: &RequestContext) -> ApiResult<()> {
    require_view(ctx)?;
    ctx.require(MANAGE_PERMISSION)
}

/// A new person for a record: an active member, and only the caller for field sales.
pub(crate) async fn check_person(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    field: &str,
    person: Uuid,
) -> ApiResult<()> {
    if person == ctx.identity.user_id {
        return Ok(());
    }
    if own_only(ctx).is_some() {
        return Err(issue(field, "own_records_only"));
    }
    let member: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM workspace_members \
         WHERE user_id = $1 AND status = 'active' AND deleted_at IS NULL)",
    )
    .bind(person)
    .fetch_one(tx)
    .await?;
    if member {
        Ok(())
    } else {
        Err(issue(field, "reference_not_found"))
    }
}

/// 404 for a customer that does not exist or that the caller must not see.
pub(crate) async fn require_customer(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    id: Uuid,
) -> ApiResult<()> {
    let found: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM customers WHERE id = $1 AND deleted_at IS NULL \
           AND ($2::uuid IS NULL OR sales_rep_id = $2)",
    )
    .bind(id)
    .bind(own_only(ctx))
    .fetch_optional(tx)
    .await?;
    found.map(|_| ()).ok_or_else(not_found)
}

// --- audit -------------------------------------------------------------------------------

/// The audit value of a record: a personal field shows only that it changed.
fn masked(row: &Value, other: Option<&Value>, personal: &[&str]) -> Value {
    let fields = row.as_object().cloned().unwrap_or_default();
    let mut out = Map::new();
    for (key, value) in fields {
        if !personal.contains(&key.as_str()) {
            out.insert(key, value);
        } else if match other {
            Some(o) => o.get(&key) != Some(&value),
            None => !value.is_null() && value != json!([]),
        } {
            out.insert(key, db::changed_field());
        }
    }
    Value::Object(out)
}

pub(crate) async fn audit_masked<T: Serialize>(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    (ws, id): (Uuid, Uuid),
    (kind, personal): (&str, &[&str]),
    before: Option<&T>,
    after: &T,
) -> ApiResult<()> {
    let after = json!(after);
    let before = before.map(|b| json!(b));
    let old = before.as_ref().map(|b| masked(b, Some(&after), personal));
    let new = masked(&after, before.as_ref(), personal);
    audit(tx, ctx, ws, kind, id, old.as_ref(), &new).await
}

// --- customer rows -----------------------------------------------------------------------

fn check_customer(body: &mut NewCustomer) -> ApiResult<()> {
    if body.status != "blocked" {
        body.block_reason = None;
    }
    let body = &*body;
    let mut issues = Vec::new();
    text(&mut issues, "/code", &body.code, 50);
    text(&mut issues, "/legal_name", &body.legal_name, 300);
    if !KINDS.contains(&body.kind.as_str()) {
        issues.push(FieldIssue::new("/kind", "invalid_value"));
    }
    if body.keg_limit.is_some_and(|n| n < 0) {
        issues.push(FieldIssue::new("/keg_limit", "out_of_range"));
    }
    if let Some(t) = &body.tax_number {
        text(&mut issues, "/tax_number", t, 50);
    }
    if let Some(t) = &body.alcohol_licence_no {
        text(&mut issues, "/alcohol_licence_no", t, 100);
    }
    for (field, value, max) in [
        ("/trade_name", &body.trade_name, 300),
        ("/tax_office", &body.tax_office, 200),
        ("/email", &body.email, 320),
        ("/phone", &body.phone, 50),
        ("/address", &body.address, 500),
        ("/city", &body.city, 100),
        ("/notes", &body.notes, 2000),
    ] {
        optional(&mut issues, field, value.as_deref(), max);
    }
    if body
        .country
        .as_ref()
        .is_some_and(|c| c.len() != 2 || !c.bytes().all(|b| b.is_ascii_uppercase()))
    {
        issues.push(FieldIssue::new("/country", "invalid_value"));
    }
    if !(0..=3650).contains(&body.payment_term_days) {
        issues.push(FieldIssue::new("/payment_term_days", "out_of_range"));
    }
    if !STATUSES.contains(&body.status.as_str()) {
        issues.push(FieldIssue::new("/status", "invalid_value"));
    }
    if body.status == "blocked" {
        let reason = body.block_reason.as_deref().unwrap_or_default();
        text(&mut issues, "/block_reason", reason, 500);
    }
    if body.contacts.len() > 50 {
        issues.push(FieldIssue::new("/contacts", "too_many"));
    }
    for (i, c) in body.contacts.iter().enumerate() {
        let at = |field: &str| format!("/contacts/{i}/{field}");
        text(&mut issues, &at("full_name"), &c.full_name, 200);
        optional(&mut issues, &at("title"), c.title.as_deref(), 200);
        optional(&mut issues, &at("email"), c.email.as_deref(), 320);
        optional(&mut issues, &at("phone"), c.phone.as_deref(), 50);
    }
    if body.contacts.iter().filter(|c| c.is_primary).count() > 1 {
        issues.push(FieldIssue::new("/contacts", "invalid_value"));
    }
    done(issues)
}

#[derive(FromRow)]
struct ContactRow {
    customer_id: Uuid,
    #[sqlx(flatten)]
    contact: CustomerContact,
}

async fn contacts_of(tx: &mut PgConnection, customers: &mut [Customer]) -> ApiResult<()> {
    let ids: Vec<Uuid> = customers.iter().map(|c| c.id).collect();
    let rows: Vec<ContactRow> = sqlx::query_as(
        "SELECT customer_id, full_name, title, email, phone, is_primary FROM customer_contacts \
         WHERE customer_id = ANY($1) ORDER BY is_primary DESC, lower(full_name), id",
    )
    .bind(&ids)
    .fetch_all(tx)
    .await?;
    for row in rows {
        if let Some(c) = customers.iter_mut().find(|c| c.id == row.customer_id) {
            c.contacts.push(row.contact);
        }
    }
    Ok(())
}

async fn customer(
    tx: &mut PgConnection,
    id: Uuid,
    own: Option<Uuid>,
    lock: bool,
) -> ApiResult<Customer> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {COLUMNS} FROM customers WHERE id = $1 AND deleted_at IS NULL \
           AND ($2::uuid IS NULL OR sales_rep_id = $2){}",
        if lock { " FOR UPDATE" } else { "" }
    ));
    let mut row: Customer = sqlx::query_as(sql)
        .bind(id)
        .bind(own)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    contacts_of(tx, std::slice::from_mut(&mut row)).await?;
    Ok(row)
}

async fn set_contacts(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    customer_id: Uuid,
    contacts: &[CustomerContact],
) -> ApiResult<()> {
    sqlx::query("DELETE FROM customer_contacts WHERE customer_id = $1")
        .bind(customer_id)
        .execute(&mut *tx)
        .await?;
    for c in contacts {
        sqlx::query(
            "INSERT INTO customer_contacts (id, workspace_id, customer_id, full_name, title, \
                 email, phone, is_primary, created_by) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(customer_id)
        .bind(c.full_name.trim())
        .bind(&c.title)
        .bind(&c.email)
        .bind(&c.phone)
        .bind(c.is_primary)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    Ok(())
}

type PgQuery<'q> = sqlx::query::Query<'q, sqlx::Postgres, sqlx::postgres::PgArguments>;

/// The writable columns, bound in the order `$2`..`$20` of the insert and the update.
fn bind_customer<'q>(query: PgQuery<'q>, b: &'q NewCustomer) -> PgQuery<'q> {
    query
        .bind(b.code.trim())
        .bind(&b.kind)
        .bind(b.legal_name.trim())
        .bind(&b.trade_name)
        .bind(b.tax_number.as_deref().map(str::trim))
        .bind(&b.tax_office)
        .bind(&b.email)
        .bind(&b.phone)
        .bind(&b.address)
        .bind(&b.city)
        .bind(&b.country)
        .bind(b.payment_term_days)
        .bind(b.sales_rep_id)
        .bind(b.alcohol_licence_no.as_deref().map(str::trim))
        .bind(b.alcohol_licence_expires_on)
        .bind(&b.status)
        .bind(b.block_reason.as_deref().map(str::trim))
        .bind(&b.notes)
        .bind(b.keg_limit)
}

fn customer_constraint(e: sqlx::Error) -> ApiError {
    let tax = e
        .as_database_error()
        .and_then(sqlx::error::DatabaseError::constraint)
        .is_some_and(|c| c.contains("tax_number"));
    if tax {
        conflict("/tax_number", "duplicate")
    } else {
        constraint_error(e)
    }
}

/// Checks and saves a new card.
async fn insert_customer(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    mut body: NewCustomer,
) -> ApiResult<Customer> {
    check_customer(&mut body)?;
    if body.keg_limit.is_some() {
        ctx.require(OFFICE_PERMISSION)?;
    }
    body.sales_rep_id = body.sales_rep_id.or_else(|| own_only(ctx));
    if let Some(rep) = body.sales_rep_id {
        check_person(&mut *tx, ctx, "/sales_rep_id", rep).await?;
    }
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let insert = sqlx::query(
        "INSERT INTO customers (id, code, kind, legal_name, trade_name, tax_number, tax_office, \
             email, phone, address, city, country, payment_term_days, sales_rep_id, \
             alcohol_licence_no, alcohol_licence_expires_on, status, block_reason, notes, \
             keg_limit, workspace_id, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, \
             $18, $19, $20, $21, $22, $22)",
    )
    .bind(id);
    bind_customer(insert, &body)
        .bind(ws)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(customer_constraint)?;
    set_contacts(&mut *tx, ws, user, id, &body.contacts).await?;
    let row = customer(&mut *tx, id, None, false).await?;
    audit_masked(
        tx,
        ctx,
        (ws, id),
        ("customer", CUSTOMER_PERSONAL),
        None,
        &row,
    )
    .await?;
    Ok(row)
}

pub(crate) fn one_of(field: &str, value: Option<&str>, allowed: &[&str]) -> ApiResult<()> {
    if value.is_some_and(|v| !allowed.contains(&v)) {
        return Err(issue(field, "invalid_value"));
    }
    Ok(())
}

// --- examples ----------------------------------------------------------------------------

fn customer_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000a", "code": "C-1", "kind": "bar",
        "legal_name": "Example Bar Ltd", "trade_name": "The Example", "tax_number": "1234567890",
        "tax_office": null, "email": null, "phone": null, "address": null, "city": "Leeds",
        "country": "GB", "payment_term_days": 30,
        "sales_rep_id": "0192f1c07a3b7000800000000000000b", "alcohol_licence_no": "L-77",
        "alcohol_licence_expires_on": "2028-03-31", "status": "active", "block_reason": null,
        "notes": null, "keg_limit": 20, "version": 1,
        "contacts": [{"full_name": "A. Manager", "title": null, "email": null, "phone": null,
                      "is_primary": true}]
    })
}

fn point_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000c",
        "customer_id": "0192f1c07a3b7000800000000000000a", "name": "Main bar",
        "address": "1 Example Street", "city": "Leeds", "district": null, "latitude": 53.8,
        "longitude": -1.55, "window_from": "09:00", "window_to": "11:30",
        "entry_note": "Use the back door", "active": true, "version": 1
    })
}

fn visit_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000d",
        "customer_id": "0192f1c07a3b7000800000000000000a", "customer_name": "Example Bar Ltd",
        "assigned_to": "0192f1c07a3b7000800000000000000b", "status": "planned",
        "planned_on": "2027-02-01", "visited_at": null, "note": null,
        "follow_up": "Send the new price list", "follow_up_on": "2027-02-08",
        "follow_up_done": false, "version": 1
    })
}

// --- customers ---------------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/customers",
    tag = "trade",
    operation_id = "customer_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        CustomerFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`name` (default) or `-name`")
    ),
    responses((status = 200, description = "A page of customers", body = Page<Customer>,
        example = json!({"items": [customer_example()], "next_cursor": null})))
)]
pub async fn customer_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CustomerFilter>,
) -> ApiResult<Json<Page<Customer>>> {
    require_view(&ctx)?;
    one_of("status", filter.status.as_deref(), STATUSES)?;
    one_of("kind", filter.kind.as_deref(), KINDS)?;
    let paging = paging(&params, &["name"], "name")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {COLUMNS} FROM customers WHERE deleted_at IS NULL \
           AND ($1::text IS NULL OR strpos(lower(code || ' ' || legal_name || ' ' \
                || coalesce(trade_name, '')), lower($1)) > 0) \
           AND ($2::text IS NULL OR status = $2) \
           AND ($3::text IS NULL OR kind = $3) \
           AND ($4::uuid IS NULL OR sales_rep_id = $4) \
           AND ($5::uuid IS NULL OR sales_rep_id = $5) \
           AND ($6::text IS NULL OR (legal_name, id) {cmp} ($6, $7)) \
         ORDER BY legal_name {dir}, id {dir} LIMIT $8"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<Customer> = sqlx::query_as(sql)
        .bind(filter.q.as_deref())
        .bind(filter.status.as_deref())
        .bind(filter.kind.as_deref())
        .bind(filter.sales_rep_id)
        .bind(own_only(&ctx))
        .bind(paging.key.as_deref())
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    if sees_personal(&ctx) {
        contacts_of(&mut tx, &mut rows).await?;
    } else {
        for row in &mut rows {
            row.hide_personal();
        }
    }
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| name_cursor(&r.legal_name, r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/customers",
    tag = "trade",
    operation_id = "customer_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewCustomer,
    responses((status = 201, description = "The customer", body = Customer,
        example = json!(customer_example())))
)]
pub async fn customer_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewCustomer>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = insert_customer(&mut tx, &ctx, ws, body).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/customers/{}", row.id),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/customers/{id}",
    tag = "trade",
    operation_id = "customer_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer")
    ),
    responses(
        (status = 200, description = "The customer", body = Customer,
            example = json!(customer_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn customer_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    require_view(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let mut row = customer(&mut tx, id, own_only(&ctx), false).await?;
    if !sees_personal(&ctx) {
        row.hide_personal();
    }
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/customers/{id}",
    tag = "trade",
    operation_id = "customer_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated customer", body = Customer,
        example = json!(customer_example())))
)]
pub async fn customer_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let own = own_only(&ctx);
    let mut tx = ctx.begin(&state.db).await?;
    let before = customer(&mut tx, id, own, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let mut body: NewCustomer = patched(&before, CUSTOMER_FIELDS, &patch)?;
    check_customer(&mut body)?;
    // The office closes and opens the shipping, and sets the keg limit and the kind, which selects
    // the prices.
    if body.kind != before.kind
        || body.keg_limit != before.keg_limit
        || (before.status == "blocked" && body.status != "blocked")
    {
        ctx.require(OFFICE_PERMISSION)?;
    }
    if body.sales_rep_id != before.sales_rep_id {
        match body.sales_rep_id {
            Some(rep) => check_person(&mut tx, &ctx, "/sales_rep_id", rep).await?,
            None if own.is_some() => return Err(issue("/sales_rep_id", "own_records_only")),
            None => {}
        }
    }
    let update = sqlx::query(
        "UPDATE customers SET code = $2, kind = $3, legal_name = $4, trade_name = $5, \
             tax_number = $6, tax_office = $7, email = $8, phone = $9, address = $10, \
             city = $11, country = $12, payment_term_days = $13, sales_rep_id = $14, \
             alcohol_licence_no = $15, alcohol_licence_expires_on = $16, status = $17, \
             block_reason = $18, notes = $19, keg_limit = $20, updated_by = $21 WHERE id = $1",
    )
    .bind(id);
    bind_customer(update, &body)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(customer_constraint)?;
    if patch.get("contacts").is_some() {
        set_contacts(&mut tx, ws, user, id, &body.contacts).await?;
    }
    let row = customer(&mut tx, id, None, false).await?;
    audit_masked(
        &mut tx,
        &ctx,
        (ws, id),
        ("customer", CUSTOMER_PERSONAL),
        Some(&before),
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

// --- import ------------------------------------------------------------------------------

/// Splits CSV text (RFC 4180) into rows of cells with their line numbers. The separator is the
/// one of `,` and `;` that the header row uses more. Empty lines are left out.
pub(crate) fn parse_csv(input: &str) -> ApiResult<Vec<(usize, Vec<String>)>> {
    let input = input.trim_start_matches('\u{feff}');
    let header = input.lines().next().unwrap_or_default();
    let separator = if header.matches(';').count() > header.matches(',').count() {
        ';'
    } else {
        ','
    };
    let mut rows = Vec::new();
    let (mut row, mut cell) = (Vec::new(), String::new());
    let (mut quoted, mut line, mut start) = (false, 1_usize, 1_usize);
    let mut chars = input.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\n' {
            line = line.saturating_add(1);
        }
        match c {
            '"' if quoted && chars.peek() == Some(&'"') => {
                chars.next();
                cell.push('"');
            }
            '"' if quoted => quoted = false,
            '"' if cell.trim().is_empty() => {
                cell.clear();
                quoted = true;
            }
            _ if quoted => cell.push(c),
            '\n' => {
                row.push(std::mem::take(&mut cell));
                rows.push((start, std::mem::take(&mut row)));
                start = line;
            }
            _ if c == separator => row.push(std::mem::take(&mut cell)),
            '\r' => {}
            _ => cell.push(c),
        }
    }
    if quoted {
        return Err(issue("/csv", "invalid_value"));
    }
    row.push(cell);
    rows.push((start, row));
    rows.retain(|(_, cells)| cells.iter().any(|c| !c.trim().is_empty()));
    Ok(rows)
}

/// One row as the body of a new customer.
fn import_row(columns: &[String], cells: Vec<String>) -> ApiResult<NewCustomer> {
    if cells.len() > columns.len() {
        return Err(issue("", "too_many_cells"));
    }
    let mut fields = Map::new();
    let mut contact = Map::new();
    for (column, cell) in columns.iter().zip(cells) {
        let cell = cell.trim();
        if cell.is_empty() {
            continue;
        }
        let value = json!(cell);
        match column.as_str() {
            "contact_name" => contact.insert("full_name".to_owned(), value),
            "contact_email" => contact.insert("email".to_owned(), value),
            "contact_phone" => contact.insert("phone".to_owned(), value),
            "payment_term_days" => {
                let days: i32 = cell
                    .parse()
                    .map_err(|_| issue("/payment_term_days", "invalid_value"))?;
                fields.insert(column.clone(), json!(days))
            }
            "keg_limit" => {
                let kegs: i32 = cell
                    .parse()
                    .map_err(|_| issue("/keg_limit", "invalid_value"))?;
                fields.insert(column.clone(), json!(kegs))
            }
            "alcohol_licence_expires_on" => {
                let day: NaiveDate = cell
                    .parse()
                    .map_err(|_| issue("/alcohol_licence_expires_on", "invalid_value"))?;
                fields.insert(column.clone(), json!(day))
            }
            _ => fields.insert(column.clone(), value),
        };
    }
    for necessary in ["code", "kind", "legal_name"] {
        if !fields.contains_key(necessary) {
            return Err(issue(&format!("/{necessary}"), "required"));
        }
    }
    if !contact.is_empty() {
        if !contact.contains_key("full_name") {
            return Err(issue("/contact_name", "required"));
        }
        contact.insert("is_primary".to_owned(), json!(true));
        fields.insert("contacts".to_owned(), json!([contact]));
    }
    serde_json::from_value(Value::Object(fields)).map_err(|_| issue("", "invalid_value"))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/customers/import",
    tag = "trade",
    operation_id = "customer_import",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = CustomerImport,
    responses((status = 200, description = "All cards were saved, or checked for a dry run. A \
        problem in one row saves nothing; its field is `/csv/{line}/{column}`",
        body = CustomerImportResult, example = json!({"rows": 12, "created": 12})))
)]
pub async fn customer_import(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<CustomerImport>,
) -> ApiResult<Json<CustomerImportResult>> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    let mut rows = parse_csv(&body.csv)?.into_iter();
    let (_, header) = rows.next().ok_or_else(|| issue("/csv", "required"))?;
    let columns: Vec<String> = header.iter().map(|c| c.trim().to_lowercase()).collect();
    for (i, column) in columns.iter().enumerate() {
        let known = matches!(
            column.as_str(),
            "contact_name" | "contact_email" | "contact_phone"
        ) || (CUSTOMER_FIELDS.contains(&column.as_str())
            && !matches!(column.as_str(), "contacts" | "sales_rep_id"));
        if !known || columns.iter().take(i).any(|c| c == column) {
            return Err(ApiError::validation(vec![
                FieldIssue::new("/csv/1", "unknown_column")
                    .with_params(json!({"column": i.saturating_add(1)})),
            ]));
        }
    }
    if rows.len() == 0 {
        return Err(issue("/csv", "required"));
    }
    if rows.len() > MAX_IMPORT_ROWS {
        return Err(ApiError::validation(vec![
            FieldIssue::new("/csv", "too_many").with_params(json!({"max": MAX_IMPORT_ROWS})),
        ]));
    }
    let count = rows.len();
    let mut tx = ctx.begin(&state.db).await?;
    for (line, cells) in rows {
        let at = format!("/csv/{line}");
        let card = import_row(&columns, cells).map_err(|e| e.at(&at))?;
        insert_customer(&mut tx, &ctx, ws, card)
            .await
            .map_err(|e| e.at(&at))?;
    }
    if body.dry_run {
        tx.rollback().await?;
    } else {
        tx.commit().await?;
    }
    Ok(Json(CustomerImportResult {
        rows: count,
        created: if body.dry_run { 0 } else { count },
    }))
}

// --- delivery points ---------------------------------------------------------------------

fn check_point(body: &NewDeliveryPoint) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/name", &body.name, 200);
    optional(&mut issues, "/address", body.address.as_deref(), 500);
    optional(&mut issues, "/city", body.city.as_deref(), 100);
    optional(&mut issues, "/district", body.district.as_deref(), 100);
    optional(&mut issues, "/entry_note", body.entry_note.as_deref(), 1000);
    if body.latitude.is_some_and(|v| !(-90.0..=90.0).contains(&v)) {
        issues.push(FieldIssue::new("/latitude", "out_of_range"));
    }
    if body
        .longitude
        .is_some_and(|v| !(-180.0..=180.0).contains(&v))
    {
        issues.push(FieldIssue::new("/longitude", "out_of_range"));
    }
    if body.latitude.is_some() != body.longitude.is_some() {
        issues.push(FieldIssue::new("/longitude", "invalid_value"));
    }
    let mut time = |field: &str, value: &Option<String>| {
        let value = value.as_deref()?;
        let parsed = NaiveTime::parse_from_str(value, "%H:%M").ok();
        if parsed.is_none() {
            issues.push(FieldIssue::new(field, "invalid_value"));
        }
        parsed
    };
    let from = time("/window_from", &body.window_from);
    let to = time("/window_to", &body.window_to);
    let both = body.window_from.is_some() == body.window_to.is_some();
    if !both || from.zip(to).is_some_and(|(a, b)| b <= a) {
        issues.push(FieldIssue::new("/window_to", "invalid_value"));
    }
    done(issues)
}

/// The writable columns, bound in the order `$2`..`$11` of the insert and the update.
fn bind_point<'q>(query: PgQuery<'q>, b: &'q NewDeliveryPoint) -> PgQuery<'q> {
    query
        .bind(b.name.trim())
        .bind(&b.address)
        .bind(&b.city)
        .bind(&b.district)
        .bind(b.latitude)
        .bind(b.longitude)
        .bind(&b.window_from)
        .bind(&b.window_to)
        .bind(&b.entry_note)
        .bind(b.active)
}

fn point_constraint(e: sqlx::Error) -> ApiError {
    if crate::library::sqlstate(&e).as_deref() == Some("23505") {
        conflict("/name", "duplicate")
    } else {
        constraint_error(e)
    }
}

async fn point(
    tx: &mut PgConnection,
    customer_id: Uuid,
    id: Uuid,
    lock: bool,
) -> ApiResult<DeliveryPoint> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {POINT_COLUMNS} FROM customer_delivery_points \
         WHERE customer_id = $1 AND id = $2 AND deleted_at IS NULL{}",
        if lock { " FOR UPDATE" } else { "" }
    ));
    sqlx::query_as(sql)
        .bind(customer_id)
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/customers/{id}/delivery-points",
    tag = "trade",
    operation_id = "deliverypoint_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer")
    ),
    responses((status = 200, description = "Up to 500 delivery points, active ones first",
        body = Vec<DeliveryPoint>, example = json!([point_example()])))
)]
pub async fn deliverypoint_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Vec<DeliveryPoint>>> {
    require_view(&ctx)?;
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {POINT_COLUMNS} FROM customer_delivery_points \
         WHERE customer_id = $1 AND deleted_at IS NULL \
         ORDER BY active DESC, lower(name), id LIMIT 500"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    require_customer(&mut tx, &ctx, id).await?;
    let mut rows: Vec<DeliveryPoint> = sqlx::query_as(sql).bind(id).fetch_all(&mut *tx).await?;
    if !sees_personal(&ctx) {
        let delivers = ctx.has_permission("delivery.perform");
        for p in &mut rows {
            p.hide_personal(delivers);
        }
    }
    Ok(Json(rows))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/customers/{id}/delivery-points",
    tag = "trade",
    operation_id = "deliverypoint_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer")
    ),
    request_body = NewDeliveryPoint,
    responses((status = 201, description = "The delivery point", body = DeliveryPoint,
        example = json!(point_example())))
)]
pub async fn deliverypoint_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, customer_id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewDeliveryPoint>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    check_point(&body)?;
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    require_customer(&mut tx, &ctx, customer_id).await?;
    let insert = sqlx::query(
        "INSERT INTO customer_delivery_points (id, name, address, city, district, latitude, \
             longitude, window_from, window_to, entry_note, active, workspace_id, customer_id, \
             created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::text::time, $9::text::time, $10, $11, $12, \
             $13, $14, $14)",
    )
    .bind(id);
    bind_point(insert, &body)
        .bind(ws)
        .bind(customer_id)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(point_constraint)?;
    let row = point(&mut tx, customer_id, id, false).await?;
    audit_masked(
        &mut tx,
        &ctx,
        (ws, id),
        ("customer_delivery_point", POINT_PERSONAL),
        None,
        &row,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::CREATED,
        row.version,
        &row,
    ))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/customers/{id}/delivery-points/{point_id}",
    tag = "trade",
    operation_id = "deliverypoint_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer"),
        ("point_id" = Uuid, Path, description = "Delivery point")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated delivery point", body = DeliveryPoint,
        example = json!(point_example())))
)]
pub async fn deliverypoint_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, customer_id, id)): Path<(Uuid, Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    require_customer(&mut tx, &ctx, customer_id).await?;
    let before = point(&mut tx, customer_id, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let body: NewDeliveryPoint = patched(&before, POINT_FIELDS, &patch)?;
    check_point(&body)?;
    let update = sqlx::query(
        "UPDATE customer_delivery_points SET name = $2, address = $3, city = $4, district = $5, \
             latitude = $6, longitude = $7, window_from = $8::text::time, \
             window_to = $9::text::time, entry_note = $10, active = $11, updated_by = $12 \
         WHERE id = $1",
    )
    .bind(id);
    bind_point(update, &body)
        .bind(ctx.identity.user_id)
        .execute(&mut *tx)
        .await
        .map_err(point_constraint)?;
    let row = point(&mut tx, customer_id, id, false).await?;
    audit_masked(
        &mut tx,
        &ctx,
        (ws, id),
        ("customer_delivery_point", POINT_PERSONAL),
        Some(&before),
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

// --- visits ------------------------------------------------------------------------------

fn check_visit(body: &mut NewCustomerVisit) -> ApiResult<()> {
    body.visited_at = match body.status.as_str() {
        "done" => Some(body.visited_at.unwrap_or_else(Utc::now)),
        _ => None,
    };
    let mut issues = Vec::new();
    one_of("/status", Some(&body.status), VISIT_STATUSES)?;
    if body.status == "planned" && body.planned_on.is_none() {
        issues.push(FieldIssue::new("/planned_on", "required"));
    }
    optional(&mut issues, "/note", body.note.as_deref(), 4000);
    if let Some(task) = &body.follow_up {
        text(&mut issues, "/follow_up", task, 500);
    } else if body.follow_up_on.is_some() || body.follow_up_done {
        issues.push(FieldIssue::new("/follow_up", "required"));
    }
    done(issues)
}

/// Field sales sees the visits of its customers and the visits it makes.
async fn visit(
    tx: &mut PgConnection,
    id: Uuid,
    own: Option<Uuid>,
    lock: bool,
) -> ApiResult<CustomerVisit> {
    let sql = sqlx::AssertSqlSafe(format!(
        "{VISIT_SELECT} AND v.id = $1 \
           AND ($2::uuid IS NULL OR c.sales_rep_id = $2 OR v.assigned_to = $2){}",
        if lock { " FOR UPDATE OF v" } else { "" }
    ));
    sqlx::query_as(sql)
        .bind(id)
        .bind(own)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/customer-visits",
    tag = "trade",
    operation_id = "customervisit_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        VisitFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of visits", body = Page<CustomerVisit>,
        example = json!({"items": [visit_example()], "next_cursor": null})))
)]
pub async fn customervisit_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<VisitFilter>,
) -> ApiResult<Json<Page<CustomerVisit>>> {
    require_visits(&ctx)?;
    one_of("status", filter.status.as_deref(), VISIT_STATUSES)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{VISIT_SELECT} \
           AND ($1::uuid IS NULL OR c.sales_rep_id = $1 OR v.assigned_to = $1) \
           AND ($2::uuid IS NULL OR v.customer_id = $2) \
           AND ($3::uuid IS NULL OR v.assigned_to = $3) \
           AND ($4::text IS NULL OR v.status = $4) \
           AND ($5::date IS NULL OR v.planned_on >= $5) \
           AND ($6::date IS NULL OR v.planned_on <= $6) \
           AND (NOT $7 OR (v.follow_up IS NOT NULL AND NOT v.follow_up_done)) \
           AND ($8::uuid IS NULL OR v.id {cmp} $8) \
         ORDER BY v.id {dir} LIMIT $9"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<CustomerVisit> = sqlx::query_as(sql)
        .bind(own_only(&ctx))
        .bind(filter.customer_id)
        .bind(filter.assigned_to)
        .bind(filter.status.as_deref())
        .bind(filter.planned_from)
        .bind(filter.planned_until)
        .bind(filter.open_follow_up.unwrap_or(false))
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
    path = "/v1/workspaces/{workspace_id}/trade/customers/{id}/visits",
    tag = "trade",
    operation_id = "customervisit_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer")
    ),
    request_body = NewCustomerVisit,
    responses((status = 201, description = "The visit", body = CustomerVisit,
        example = json!(visit_example())))
)]
pub async fn customervisit_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, customer_id)): Path<(Uuid, Uuid)>,
    ApiJson(mut body): ApiJson<NewCustomerVisit>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    check_visit(&mut body)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let assigned = body.assigned_to.unwrap_or(user);
    let mut tx = ctx.begin(&state.db).await?;
    require_customer(&mut tx, &ctx, customer_id).await?;
    check_person(&mut tx, &ctx, "/assigned_to", assigned).await?;
    sqlx::query(
        "INSERT INTO customer_visits (id, workspace_id, customer_id, assigned_to, status, \
             planned_on, visited_at, note, follow_up, follow_up_on, follow_up_done, created_by, \
             updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)",
    )
    .bind(id)
    .bind(ws)
    .bind(customer_id)
    .bind(assigned)
    .bind(&body.status)
    .bind(body.planned_on)
    .bind(body.visited_at)
    .bind(&body.note)
    .bind(&body.follow_up)
    .bind(body.follow_up_on)
    .bind(body.follow_up_done)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = visit(&mut tx, id, None, false).await?;
    audit_masked(
        &mut tx,
        &ctx,
        (ws, id),
        ("customer_visit", VISIT_PERSONAL),
        None,
        &row,
    )
    .await?;
    crate::oauth::verify::audit_write(&mut tx, &ctx.identity, ws, "customer_visit", id).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::CREATED,
        row.version,
        &row,
    ))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/customer-visits/{id}",
    tag = "trade",
    operation_id = "customervisit_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Visit")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated visit", body = CustomerVisit,
        example = json!(visit_example())))
)]
pub async fn customervisit_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = visit(&mut tx, id, own_only(&ctx), true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let mut body: NewCustomerVisit = patched(&before, VISIT_FIELDS, &patch)?;
    check_visit(&mut body)?;
    let assigned = body
        .assigned_to
        .ok_or_else(|| issue("/assigned_to", "required"))?;
    if assigned != before.assigned_to {
        check_person(&mut tx, &ctx, "/assigned_to", assigned).await?;
    }
    sqlx::query(
        "UPDATE customer_visits SET assigned_to = $2, status = $3, planned_on = $4, \
             visited_at = $5, note = $6, follow_up = $7, follow_up_on = $8, \
             follow_up_done = $9, updated_by = $10 WHERE id = $1",
    )
    .bind(id)
    .bind(assigned)
    .bind(&body.status)
    .bind(body.planned_on)
    .bind(body.visited_at)
    .bind(&body.note)
    .bind(&body.follow_up)
    .bind(body.follow_up_on)
    .bind(body.follow_up_done)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = visit(&mut tx, id, None, false).await?;
    audit_masked(
        &mut tx,
        &ctx,
        (ws, id),
        ("customer_visit", VISIT_PERSONAL),
        Some(&before),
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

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/customers"), post(customer_create))
            .route(&format!("{WS}/customers/import"), post(customer_import))
            .route(
                &format!("{WS}/customers/{{id}}/delivery-points"),
                post(deliverypoint_create),
            )
            .route(
                &format!("{WS}/customers/{{id}}/visits"),
                post(customervisit_create),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/customers"), get(customer_list))
        .route(
            &format!("{WS}/customers/{{id}}"),
            get(customer_get).patch(customer_update),
        )
        .route(
            &format!("{WS}/customers/{{id}}/delivery-points"),
            get(deliverypoint_list),
        )
        .route(
            &format!("{WS}/customers/{{id}}/delivery-points/{{point_id}}"),
            patch(deliverypoint_update),
        )
        .route(&format!("{WS}/customer-visits"), get(customervisit_list))
        .route(
            &format!("{WS}/customer-visits/{{id}}"),
            patch(customervisit_update),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ, UPDATE};

    const VIEW: Option<&str> = Some(super::VIEW_PERMISSION);
    const MANAGE: Option<&str> = Some(super::MANAGE_PERMISSION);
    const LWW: Option<Concurrency> = Some(Concurrency::FieldLww);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("customer_list", VIEW, None, READ),
        file_op("customer_create", MANAGE, None, CREATE),
        file_op("customer_get", VIEW, None, READ),
        file_op("customer_update", MANAGE, LWW, UPDATE),
        file_op("customer_import", MANAGE, None, CREATE),
        file_op("deliverypoint_list", VIEW, None, READ),
        file_op("deliverypoint_create", MANAGE, None, CREATE),
        file_op("deliverypoint_update", MANAGE, LWW, UPDATE),
        file_op("customervisit_list", MANAGE, None, READ),
        file_op("customervisit_create", MANAGE, None, CREATE),
        file_op("customervisit_update", MANAGE, LWW, UPDATE),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        customer_list,
        customer_create,
        customer_get,
        customer_update,
        customer_import,
        deliverypoint_list,
        deliverypoint_create,
        deliverypoint_update,
        customervisit_list,
        customervisit_create,
        customervisit_update
    ),
    components(schemas(
        Customer,
        NewCustomer,
        CustomerContact,
        CustomerImport,
        CustomerImportResult,
        DeliveryPoint,
        NewDeliveryPoint,
        CustomerVisit,
        NewCustomerVisit
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "customers",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};

#[cfg(test)]
#[allow(clippy::unwrap_used, clippy::indexing_slicing)]
mod tests {
    use super::*;

    #[test]
    fn csv_keeps_quoted_cells_and_line_numbers() {
        let rows =
            parse_csv("\u{feff}code;name\r\nA;\"One; \"\"two\"\"\nthree\"\r\n\r\nB;x").unwrap();
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[1], (2, vec!["A".into(), "One; \"two\"\nthree".into()]));
        assert_eq!(rows[2], (5, vec!["B".into(), "x".into()]));
        assert!(parse_csv("code\n\"open").is_err());
    }

    #[test]
    fn audit_values_hide_personal_fields() {
        let old = json!({"kind": "bar", "email": "a@example.com", "phone": "1"});
        let new = json!({"kind": "bar", "email": "b@example.com", "phone": "1"});
        let value = masked(&new, Some(&old), &["email", "phone"]);
        assert_eq!(value, json!({"kind": "bar", "email": {"changed": true}}));
        let value = masked(&json!({"email": null}), None, &["email"]);
        assert_eq!(value, json!({}));
    }
}
