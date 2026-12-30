//! Suppliers (purchasing stage 2, migration 0296): supplier cards, contacts, price history and
//! comparison, and documents with an expiry date. Nothing is deleted: a supplier goes `passive`.
//!
//! This file also holds the small helpers that the other purchasing modules share (permission
//! guard, audit row, database error mapping, value checks, error rows of the `OpenAPI` table).

use axum::{
    Router,
    extract::{Path, Request, State},
    http::{HeaderMap, StatusCode},
    middleware::{Next, from_fn},
    response::Response,
    routing::{get, patch, post},
};
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use sqlx::{AssertSqlSafe, FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState, authenticated,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, FieldIssue, MergePatch, ProblemDetails},
    idempotent,
    library::{created_response, id_cursor, issue, merge, not_found, paging, sqlstate},
    pagination::{Cursor, ListParams, Page},
    recipe_org::conflict,
};

const VIEW: &str = "purchasing.view";
const MANAGE: &str = "purchasing.manage";
const COST: &str = "cost.view";

// --- shared helpers of the purchasing modules ---------------------------------------------

/// Checks `permission` before any later layer (the idempotency replay included) can answer.
pub(crate) fn guard(routes: Router<AppState>, permission: &'static str) -> Router<AppState> {
    routes.route_layer(from_fn(
        move |ctx: RequestContext, request: Request, next: Next| async move {
            ctx.require(permission)?;
            Ok::<Response, ApiError>(next.run(request).await)
        },
    ))
}

/// The workspace of the request.
pub(crate) fn workspace(ctx: &RequestContext) -> ApiResult<Uuid> {
    ctx.workspace_id.ok_or_else(not_found)
}

/// Writes one audit row in the request transaction. Values hold ids, states and numbers only,
/// never names or free text (ADR-0007 rule 5.5).
pub(crate) async fn audit(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    record_kind: &str,
    record_id: Uuid,
    action: &str,
    value: Value,
) -> ApiResult<()> {
    let mut new_value = json!({"action": action});
    merge(&mut new_value, &value);
    db::append_audit(
        tx,
        workspace(ctx)?,
        &db::NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event: db::AuditEvent::TradeWrite,
            record_kind: record_kind.to_owned(),
            record_id: Some(record_id),
            previous_value: None,
            new_value: Some(new_value),
            reason: None,
        },
    )
    .await?;
    Ok(())
}

/// Maps a constraint violation to a problem response; other errors stay `500`/`503`.
pub(crate) fn db_error(e: sqlx::Error) -> ApiError {
    match sqlstate(&e).as_deref() {
        Some("23505") => {
            let constraint = e
                .as_database_error()
                .and_then(|d| d.constraint())
                .unwrap_or_default();
            let field = [
                ("tax_number", "/tax_number"),
                ("number", "/number"),
                ("code", "/code"),
                ("document", "/document_no"),
                ("validity", "/valid_from"),
                ("primary", "/is_primary"),
                ("client_receipt", "/receipt_id"),
                ("day", "/day_of_week"),
            ]
            .iter()
            .find(|(part, _)| constraint.contains(part))
            .map_or("/", |(_, field)| field);
            conflict(field, "already_exists")
        }
        Some("23503") => issue("/", "reference_not_found"),
        Some("23000" | "23514" | "22003" | "22008" | "22P02") => issue("/", "constraint_violated"),
        _ => e.into(),
    }
}

/// A required text of at most `max` characters.
pub(crate) fn text(field: &str, value: &str, max: usize) -> ApiResult<()> {
    if value.trim().is_empty() {
        return Err(issue(field, "required"));
    }
    opt_text(field, Some(value), max)
}

/// An optional text of at most `max` characters.
pub(crate) fn opt_text(field: &str, value: Option<&str>, max: usize) -> ApiResult<()> {
    if value.is_some_and(|v| v.chars().count() > max) {
        return Err(ApiError::validation(vec![
            FieldIssue::new(field, "too_long").with_params(json!({"max": max})),
        ]));
    }
    Ok(())
}

/// A finite number in `0..=1e12`.
pub(crate) fn amount(field: &str, value: f64) -> ApiResult<()> {
    if value.is_finite() && (0.0..=1e12).contains(&value) {
        Ok(())
    } else {
        Err(issue(field, "out_of_range"))
    }
}

/// A quantity that stays positive with four decimals.
pub(crate) fn quantity(field: &str, value: f64) -> ApiResult<()> {
    if value.is_finite() && (0.0001..=1e12).contains(&value) {
        Ok(())
    } else {
        Err(issue(field, "out_of_range"))
    }
}

/// An ISO 4217 code: three capital letters.
pub(crate) fn currency(field: &str, value: &str) -> ApiResult<()> {
    if value.len() == 3 && value.bytes().all(|b| b.is_ascii_uppercase()) {
        Ok(())
    } else {
        Err(issue(field, "invalid_value"))
    }
}

/// Applies a JSON Merge Patch to the editable fields of `current`.
pub(crate) fn patched<R: Serialize, T: DeserializeOwned>(
    current: &R,
    patch: &Value,
) -> ApiResult<T> {
    if !patch.is_object() {
        return Err(issue("/", "invalid"));
    }
    let mut value = serde_json::to_value(current).unwrap_or(Value::Null);
    merge(&mut value, patch);
    serde_json::from_value(value).map_err(|_| issue("/", "invalid"))
}

/// Today in the workspace time zone.
pub(crate) async fn today(tx: &mut PgConnection, ws: Uuid) -> ApiResult<NaiveDate> {
    sqlx::query_scalar("SELECT (now() AT TIME ZONE time_zone)::date FROM workspaces WHERE id = $1")
        .bind(ws)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

/// Error rows of the `OpenAPI` table, shared by the purchasing modules.
pub(crate) mod errors {
    use crate::error::ErrorCode::{
        self, Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch, Internal,
        MalformedRequest, NotFound, PayloadTooLarge, PreconditionRequired, RateLimited,
        Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
        VersionMismatch,
    };

    /// `GET`.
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
    /// Writing `POST`, `PATCH` and `PUT`.
    pub(crate) const WRITE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        IdempotencyInProgress,
        VersionMismatch,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        IdempotencyMismatch,
        PreconditionRequired,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
}

// --- shapes --------------------------------------------------------------------------------

/// A supplier card.
#[derive(Debug, Default, Serialize, ToSchema, FromRow)]
pub struct Supplier {
    /// Id.
    pub id: Uuid,
    /// Short code, unique in the workspace.
    pub code: String,
    /// Legal name.
    pub legal_name: String,
    /// Trade name.
    pub trade_name: Option<String>,
    /// Tax number, unique in the workspace.
    pub tax_number: Option<String>,
    /// Tax office.
    pub tax_office: Option<String>,
    /// E-mail.
    pub email: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// Web site.
    pub website: Option<String>,
    /// Address.
    pub address: Option<String>,
    /// City.
    pub city: Option<String>,
    /// ISO 3166 country code.
    pub country: Option<String>,
    /// Currency of the supplier.
    pub currency: String,
    /// Payment term in days.
    pub payment_term_days: i32,
    /// `candidate`, `approved`, `suspended` or `passive`.
    pub status: String,
    /// Notes.
    pub notes: Option<String>,
    /// Version for `If-Match`.
    pub version: i64,
    /// Created.
    pub created_at: DateTime<Utc>,
    /// Last change.
    pub updated_at: DateTime<Utc>,
}

const SUPPLIER_COLUMNS: &str = "id, code, legal_name, trade_name, tax_number, tax_office, email, \
     phone, website, address, city, country, currency::text AS currency, payment_term_days, \
     status, notes, version, created_at, updated_at";

/// Editable fields of a supplier.
#[derive(Debug, Deserialize, ToSchema)]
pub struct SupplierInput {
    /// Short code.
    pub code: String,
    /// Legal name.
    pub legal_name: String,
    /// Trade name.
    pub trade_name: Option<String>,
    /// Tax number.
    pub tax_number: Option<String>,
    /// Tax office.
    pub tax_office: Option<String>,
    /// E-mail.
    pub email: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// Web site.
    pub website: Option<String>,
    /// Address.
    pub address: Option<String>,
    /// City.
    pub city: Option<String>,
    /// ISO 3166 country code.
    pub country: Option<String>,
    /// Currency; default `TRY`.
    pub currency: Option<String>,
    /// Payment term in days.
    pub payment_term_days: Option<i32>,
    /// Status; default `candidate`.
    pub status: Option<String>,
    /// Notes.
    pub notes: Option<String>,
}

impl SupplierInput {
    fn check(&self) -> ApiResult<()> {
        text("/code", &self.code, 50)?;
        text("/legal_name", &self.legal_name, 300)?;
        if let Some(tax) = &self.tax_number {
            text("/tax_number", tax, 50)?;
        }
        opt_text("/trade_name", self.trade_name.as_deref(), 300)?;
        opt_text("/tax_office", self.tax_office.as_deref(), 200)?;
        opt_text("/email", self.email.as_deref(), 320)?;
        opt_text("/phone", self.phone.as_deref(), 50)?;
        opt_text("/website", self.website.as_deref(), 300)?;
        opt_text("/address", self.address.as_deref(), 2000)?;
        opt_text("/city", self.city.as_deref(), 100)?;
        opt_text("/notes", self.notes.as_deref(), 2000)?;
        if self
            .country
            .as_ref()
            .is_some_and(|c| c.chars().count() != 2)
        {
            return Err(issue("/country", "invalid_value"));
        }
        currency("/currency", self.currency.as_deref().unwrap_or("TRY"))?;
        if self
            .payment_term_days
            .is_some_and(|d| !(0..=3650).contains(&d))
        {
            return Err(issue("/payment_term_days", "out_of_range"));
        }
        if let Some(status) = &self.status
            && !["candidate", "approved", "suspended", "passive"].contains(&status.as_str())
        {
            return Err(issue("/status", "invalid_value"));
        }
        Ok(())
    }
}

/// Filter of the supplier list.
#[derive(Debug, Deserialize)]
pub struct SupplierFilter {
    /// Only this status.
    pub status: Option<String>,
    /// Text in the code or the name.
    pub q: Option<String>,
}

/// A contact person of a supplier.
#[derive(Debug, Default, Serialize, ToSchema, FromRow)]
pub struct SupplierContact {
    /// Id.
    pub id: Uuid,
    /// Supplier.
    pub supplier_id: Uuid,
    /// Name.
    pub full_name: String,
    /// Job title.
    pub title: Option<String>,
    /// E-mail.
    pub email: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// Main contact; one per supplier.
    pub is_primary: bool,
}

const CONTACT_COLUMNS: &str = "id, supplier_id, full_name, title, email, phone, is_primary";

/// A new contact.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewContact {
    /// Name.
    pub full_name: String,
    /// Job title.
    pub title: Option<String>,
    /// E-mail.
    pub email: Option<String>,
    /// Phone.
    pub phone: Option<String>,
    /// Main contact.
    #[serde(default)]
    pub is_primary: bool,
}

/// One price of a supplier for a purchase item. Price fields are absent without `cost.view`.
#[derive(Debug, Default, Serialize, ToSchema, FromRow)]
pub struct SupplierPrice {
    /// Id.
    pub id: Uuid,
    /// Supplier.
    pub supplier_id: Uuid,
    /// Supplier name.
    pub supplier_name: String,
    /// Purchase item.
    pub item_id: Uuid,
    /// Price of one base unit.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub price: Option<f64>,
    /// Currency of the price.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub currency: Option<String>,
    /// First day of validity.
    pub valid_from: NaiveDate,
    /// Last day of validity; open when absent.
    pub valid_to: Option<NaiveDate>,
    /// Smallest order quantity.
    pub min_quantity: Option<f64>,
    /// Delivery time in days.
    pub lead_time_days: Option<i32>,
}

const PRICE_SQL: &str = "SELECT p.id, p.supplier_id, s.legal_name AS supplier_name, p.item_id, \
     p.price::float8 AS price, p.currency::text AS currency, p.valid_from, p.valid_to, \
     p.min_quantity::float8 AS min_quantity, p.lead_time_days \
     FROM supplier_item_prices p \
     JOIN suppliers s ON s.workspace_id = p.workspace_id AND s.id = p.supplier_id \
     WHERE p.workspace_id = $1 AND p.deleted_at IS NULL AND s.deleted_at IS NULL";

fn hide_price(ctx: &RequestContext, rows: &mut [SupplierPrice]) {
    if !ctx.has_permission(COST) {
        for row in rows {
            row.price = None;
            row.currency = None;
        }
    }
}

/// A new price.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewPrice {
    /// Purchase item.
    pub item_id: Uuid,
    /// Price of one base unit.
    pub price: f64,
    /// Currency.
    pub currency: String,
    /// First day of validity.
    pub valid_from: NaiveDate,
    /// Last day of validity.
    pub valid_to: Option<NaiveDate>,
    /// Smallest order quantity.
    pub min_quantity: Option<f64>,
    /// Delivery time in days.
    pub lead_time_days: Option<i32>,
}

/// Filter of the price history and the comparison.
#[derive(Debug, Deserialize)]
pub struct PriceFilter {
    /// Purchase item.
    pub item_id: Option<Uuid>,
}

/// The current prices of one item, cheapest first within a currency.
#[derive(Debug, Serialize, ToSchema)]
pub struct PriceComparison {
    /// Purchase item.
    pub item_id: Uuid,
    /// One current price per supplier and currency.
    pub items: Vec<SupplierPrice>,
}

/// A document of a supplier.
#[derive(Debug, Default, Serialize, ToSchema, FromRow)]
pub struct SupplierDocument {
    /// Id.
    pub id: Uuid,
    /// Supplier.
    pub supplier_id: Uuid,
    /// Supplier name.
    pub supplier_name: String,
    /// Kind of document.
    pub kind: String,
    /// Title.
    pub title: String,
    /// Document number.
    pub document_no: Option<String>,
    /// Issue day.
    pub issued_on: Option<NaiveDate>,
    /// Last day of validity.
    pub expires_on: Option<NaiveDate>,
}

const DOCUMENT_SQL: &str = "SELECT d.id, d.supplier_id, s.legal_name AS supplier_name, d.kind, \
     d.title, d.document_no, d.issued_on, d.expires_on \
     FROM supplier_documents d \
     JOIN suppliers s ON s.workspace_id = d.workspace_id AND s.id = d.supplier_id \
     WHERE d.workspace_id = $1 AND d.deleted_at IS NULL AND s.deleted_at IS NULL";

/// A new document.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewDocument {
    /// `tax_certificate`, `trade_registry`, `signature_circular`, `iso_certificate`,
    /// `contract`, `insurance` or `other`.
    pub kind: String,
    /// Title.
    pub title: String,
    /// Document number.
    pub document_no: Option<String>,
    /// Issue day.
    pub issued_on: Option<NaiveDate>,
    /// Last day of validity.
    pub expires_on: Option<NaiveDate>,
}

/// Filter of the expiring documents.
#[derive(Debug, Deserialize)]
pub struct ExpiringFilter {
    /// Days ahead, 0 to 730 (default 30). Expired documents are included.
    pub days: Option<u32>,
}

// --- handlers ------------------------------------------------------------------------------

async fn fetch_supplier(
    tx: &mut PgConnection,
    ws: Uuid,
    id: Uuid,
    lock: bool,
) -> ApiResult<Supplier> {
    let lock = if lock { " FOR UPDATE" } else { "" };
    sqlx::query_as(AssertSqlSafe(format!(
        "SELECT {SUPPLIER_COLUMNS} FROM suppliers \
         WHERE workspace_id = $1 AND id = $2 AND deleted_at IS NULL{lock}"
    )))
    .bind(ws)
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

/// Lists the suppliers.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/suppliers", tag = "suppliers",
    operation_id = "supplier_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("status" = Option<String>, Query, description = "Only this status"),
        ("q" = Option<String>, Query, description = "Text in the code or the name"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")),
    responses((status = 200, description = "A page of suppliers", body = Page<Supplier>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn supplier_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<SupplierFilter>,
) -> ApiResult<axum::Json<Page<Supplier>>> {
    ctx.require(VIEW)?;
    let ws = workspace(&ctx)?;
    let page = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = page.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Supplier> = sqlx::query_as(AssertSqlSafe(format!(
        "SELECT {SUPPLIER_COLUMNS} FROM suppliers \
         WHERE workspace_id = $1 AND deleted_at IS NULL AND ($2::text IS NULL OR status = $2) \
           AND ($3::text IS NULL OR strpos(lower(code || ' ' || legal_name), lower($3)) > 0) \
           AND ($4::uuid IS NULL OR id {cmp} $4) \
         ORDER BY id {dir} LIMIT $5"
    )))
    .bind(ws)
    .bind(&filter.status)
    .bind(&filter.q)
    .bind(page.id)
    .bind(i64::from(page.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    Ok(axum::Json(Page::from_rows(
        rows,
        page.limit,
        &page.sort,
        |r| id_cursor(r.id),
    )))
}

/// Reads one supplier.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/suppliers/{id}", tag = "suppliers",
    operation_id = "supplier_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier")),
    responses((status = 200, description = "The supplier", body = Supplier,
        example = json!(Supplier::default())),
        (status = 304, description = "Not modified")))]
pub async fn supplier_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(VIEW)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = fetch_supplier(&mut tx, ws, id, false).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

/// Creates a supplier.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/suppliers", tag = "suppliers",
    operation_id = "supplier_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = SupplierInput,
    responses((status = 201, description = "The supplier", body = Supplier,
        example = json!(Supplier::default()))))]
pub async fn supplier_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<SupplierInput>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    let ws = workspace(&ctx)?;
    body.check()?;
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query(
        "INSERT INTO suppliers (id, workspace_id, code, legal_name, trade_name, tax_number, \
             tax_office, email, phone, website, address, city, country, currency, \
             payment_term_days, status, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, \
             $18, $18)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.code.trim())
    .bind(body.legal_name.trim())
    .bind(&body.trade_name)
    .bind(&body.tax_number)
    .bind(&body.tax_office)
    .bind(&body.email)
    .bind(&body.phone)
    .bind(&body.website)
    .bind(&body.address)
    .bind(&body.city)
    .bind(&body.country)
    .bind(body.currency.as_deref().unwrap_or("TRY"))
    .bind(body.payment_term_days.unwrap_or(0))
    .bind(body.status.as_deref().unwrap_or("candidate"))
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let row = fetch_supplier(&mut tx, ws, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        "suppliers",
        id,
        "supplier.create",
        json!({"status": row.status}),
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/suppliers/{id}"),
        row.version,
        &row,
    ))
}

/// Changes a supplier. `status = passive` takes the supplier out of use.
#[utoipa::path(patch, path = "/v1/workspaces/{workspace_id}/suppliers/{id}", tag = "suppliers",
    operation_id = "supplier_update",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier"),
        ("If-Match" = String, Header, description = "Version `ETag`")),
    request_body(content = SupplierInput, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The supplier", body = Supplier,
        example = json!(Supplier::default()))))]
pub async fn supplier_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch_supplier(&mut tx, ws, id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    let body: SupplierInput = patched(&before, &patch)?;
    body.check()?;
    sqlx::query(
        "UPDATE suppliers SET code = $3, legal_name = $4, trade_name = $5, tax_number = $6, \
             tax_office = $7, email = $8, phone = $9, website = $10, address = $11, city = $12, \
             country = $13, currency = $14, payment_term_days = $15, status = $16, notes = $17, \
             updated_by = $18 \
         WHERE workspace_id = $1 AND id = $2",
    )
    .bind(ws)
    .bind(id)
    .bind(body.code.trim())
    .bind(body.legal_name.trim())
    .bind(&body.trade_name)
    .bind(&body.tax_number)
    .bind(&body.tax_office)
    .bind(&body.email)
    .bind(&body.phone)
    .bind(&body.website)
    .bind(&body.address)
    .bind(&body.city)
    .bind(&body.country)
    .bind(body.currency.as_deref().unwrap_or("TRY"))
    .bind(body.payment_term_days.unwrap_or(0))
    .bind(body.status.as_deref().unwrap_or("candidate"))
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let row = fetch_supplier(&mut tx, ws, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        "suppliers",
        id,
        "supplier.update",
        json!({"status": row.status, "previous_status": before.status}),
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// Lists the contacts of a supplier.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/suppliers/{id}/contacts",
    tag = "suppliers", operation_id = "supplier_contact_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")),
    responses((status = 200, description = "A page of contacts", body = Page<SupplierContact>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn supplier_contact_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(params): ApiQuery<ListParams>,
) -> ApiResult<axum::Json<Page<SupplierContact>>> {
    ctx.require(VIEW)?;
    let page = paging(&params, &["id"], "id")?;
    let (cmp, dir) = page.dir();
    let mut tx = ctx.begin(&state.db).await?;
    fetch_supplier(&mut tx, ws, id, false).await?;
    let rows: Vec<SupplierContact> = sqlx::query_as(AssertSqlSafe(format!(
        "SELECT {CONTACT_COLUMNS} FROM supplier_contacts \
         WHERE workspace_id = $1 AND supplier_id = $2 AND deleted_at IS NULL \
           AND ($3::uuid IS NULL OR id {cmp} $3) ORDER BY id {dir} LIMIT $4"
    )))
    .bind(ws)
    .bind(id)
    .bind(page.id)
    .bind(i64::from(page.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    Ok(axum::Json(Page::from_rows(
        rows,
        page.limit,
        &page.sort,
        |r| id_cursor(r.id),
    )))
}

/// Adds a contact to a supplier.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/suppliers/{id}/contacts",
    tag = "suppliers", operation_id = "supplier_contact_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = NewContact,
    responses((status = 201, description = "The contact", body = SupplierContact,
        example = json!(SupplierContact::default()))))]
pub async fn supplier_contact_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewContact>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    text("/full_name", &body.full_name, 200)?;
    opt_text("/title", body.title.as_deref(), 200)?;
    opt_text("/email", body.email.as_deref(), 320)?;
    opt_text("/phone", body.phone.as_deref(), 50)?;
    let mut tx = ctx.begin(&state.db).await?;
    fetch_supplier(&mut tx, ws, id, true).await?;
    let row: SupplierContact = sqlx::query_as(AssertSqlSafe(format!(
        "INSERT INTO supplier_contacts (id, workspace_id, supplier_id, full_name, title, email, \
             phone, is_primary, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) RETURNING {CONTACT_COLUMNS}"
    )))
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(id)
    .bind(body.full_name.trim())
    .bind(&body.title)
    .bind(&body.email)
    .bind(&body.phone)
    .bind(body.is_primary)
    .bind(ctx.identity.user_id)
    .fetch_one(&mut *tx)
    .await
    .map_err(db_error)?;
    audit(
        &mut tx,
        &ctx,
        "supplier_contacts",
        row.id,
        "supplier_contact.create",
        json!({"supplier_id": id}),
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/suppliers/{id}/contacts"),
        1,
        &row,
    ))
}

/// Price history of a supplier, newest validity first.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/suppliers/{id}/prices",
    tag = "suppliers", operation_id = "supplier_price_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier"),
        ("item_id" = Option<Uuid>, Query, description = "Only this purchase item"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")),
    responses((status = 200, description = "A page of prices", body = Page<SupplierPrice>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn supplier_price_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<PriceFilter>,
) -> ApiResult<axum::Json<Page<SupplierPrice>>> {
    ctx.require(VIEW)?;
    let page = paging(&params, &["valid_from"], "-valid_from")?;
    let (cmp, dir) = page.dir();
    let mut tx = ctx.begin(&state.db).await?;
    fetch_supplier(&mut tx, ws, id, false).await?;
    let mut rows: Vec<SupplierPrice> = sqlx::query_as(AssertSqlSafe(format!(
        "{PRICE_SQL} AND p.supplier_id = $2 AND ($3::uuid IS NULL OR p.item_id = $3) \
           AND ($4::text IS NULL OR (p.valid_from, p.id) {cmp} ($4::date, $5)) \
         ORDER BY p.valid_from {dir}, p.id {dir} LIMIT $6"
    )))
    .bind(ws)
    .bind(id)
    .bind(filter.item_id)
    .bind(&page.key)
    .bind(page.id)
    .bind(i64::from(page.limit) + 1)
    .fetch_all(&mut *tx)
    .await
    .map_err(db_error)?;
    hide_price(&ctx, &mut rows);
    Ok(axum::Json(Page::from_rows(
        rows,
        page.limit,
        &page.sort,
        |r| Cursor {
            key: json!(r.valid_from),
            id: r.id,
        },
    )))
}

/// Adds a price. A price is never changed; a new validity start replaces it.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/suppliers/{id}/prices",
    tag = "suppliers", operation_id = "supplier_price_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = NewPrice,
    responses((status = 201, description = "The price", body = SupplierPrice,
        example = json!(SupplierPrice::default()))))]
pub async fn supplier_price_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewPrice>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    // Writing a hidden field is forbidden.
    ctx.require(COST)?;
    amount("/price", body.price)?;
    currency("/currency", &body.currency)?;
    if let Some(min) = body.min_quantity {
        quantity("/min_quantity", min)?;
    }
    if body
        .lead_time_days
        .is_some_and(|d| !(0..=3650).contains(&d))
    {
        return Err(issue("/lead_time_days", "out_of_range"));
    }
    if body.valid_to.is_some_and(|to| to < body.valid_from) {
        return Err(issue("/valid_to", "before_start"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    fetch_supplier(&mut tx, ws, id, false).await?;
    let price_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO supplier_item_prices (id, workspace_id, supplier_id, item_id, price, \
             currency, valid_from, valid_to, min_quantity, lead_time_days, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5::float8::numeric, $6, $7, $8, $9::float8::numeric, $10, \
             $11, $11)",
    )
    .bind(price_id)
    .bind(ws)
    .bind(id)
    .bind(body.item_id)
    .bind(body.price)
    .bind(&body.currency)
    .bind(body.valid_from)
    .bind(body.valid_to)
    .bind(body.min_quantity)
    .bind(body.lead_time_days)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let row: SupplierPrice = sqlx::query_as(AssertSqlSafe(format!("{PRICE_SQL} AND p.id = $2")))
        .bind(ws)
        .bind(price_id)
        .fetch_one(&mut *tx)
        .await?;
    audit(
        &mut tx,
        &ctx,
        "supplier_item_prices",
        price_id,
        "supplier_price.create",
        json!({"supplier_id": id, "item_id": body.item_id, "price": body.price,
            "currency": body.currency}),
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/suppliers/{id}/prices"),
        1,
        &row,
    ))
}

/// Compares the prices that are valid today for one purchase item.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/supplier-price-comparison",
    tag = "suppliers", operation_id = "supplier_price_compare",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("item_id" = Uuid, Query, description = "Purchase item")),
    responses((status = 200, description = "Current prices", body = PriceComparison,
        example = json!({"item_id": "0192f1c07a3b7000800000000000000a", "items": []}))))]
pub async fn supplier_price_compare(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(filter): ApiQuery<PriceFilter>,
) -> ApiResult<axum::Json<PriceComparison>> {
    ctx.require(VIEW)?;
    let ws = workspace(&ctx)?;
    let item_id = filter.item_id.ok_or_else(|| issue("item_id", "required"))?;
    let mut tx = ctx.begin(&state.db).await?;
    let today = today(&mut tx, ws).await?;
    // The order by price would show the ranking to a caller who cannot see prices.
    let order = if ctx.has_permission(COST) {
        "currency, price, supplier_name"
    } else {
        "supplier_name, supplier_id"
    };
    let mut rows: Vec<SupplierPrice> = sqlx::query_as(AssertSqlSafe(format!(
        "SELECT * FROM (SELECT DISTINCT ON (c.supplier_id, c.currency) c.* FROM ({PRICE_SQL} \
             AND p.item_id = $2 AND p.valid_from <= $3 \
             AND (p.valid_to IS NULL OR p.valid_to >= $3) AND s.status <> 'passive') c \
         ORDER BY c.supplier_id, c.currency, c.valid_from DESC) latest ORDER BY {order} LIMIT 200"
    )))
    .bind(ws)
    .bind(item_id)
    .bind(today)
    .fetch_all(&mut *tx)
    .await?;
    hide_price(&ctx, &mut rows);
    Ok(axum::Json(PriceComparison {
        item_id,
        items: rows,
    }))
}

/// Lists the documents of a supplier.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/suppliers/{id}/documents",
    tag = "suppliers", operation_id = "supplier_document_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")),
    responses((status = 200, description = "A page of documents", body = Page<SupplierDocument>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn supplier_document_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(params): ApiQuery<ListParams>,
) -> ApiResult<axum::Json<Page<SupplierDocument>>> {
    ctx.require(VIEW)?;
    let page = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = page.dir();
    let mut tx = ctx.begin(&state.db).await?;
    fetch_supplier(&mut tx, ws, id, false).await?;
    let rows: Vec<SupplierDocument> = sqlx::query_as(AssertSqlSafe(format!(
        "{DOCUMENT_SQL} AND d.supplier_id = $2 AND ($3::uuid IS NULL OR d.id {cmp} $3) \
         ORDER BY d.id {dir} LIMIT $4"
    )))
    .bind(ws)
    .bind(id)
    .bind(page.id)
    .bind(i64::from(page.limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    Ok(axum::Json(Page::from_rows(
        rows,
        page.limit,
        &page.sort,
        |r| id_cursor(r.id),
    )))
}

/// Adds a document to a supplier.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/suppliers/{id}/documents",
    tag = "suppliers", operation_id = "supplier_document_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = NewDocument,
    responses((status = 201, description = "The document", body = SupplierDocument,
        example = json!(SupplierDocument::default()))))]
pub async fn supplier_document_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewDocument>,
) -> ApiResult<Response> {
    ctx.require(MANAGE)?;
    text("/title", &body.title, 200)?;
    if let Some(no) = &body.document_no {
        text("/document_no", no, 100)?;
    }
    if ![
        "tax_certificate",
        "trade_registry",
        "signature_circular",
        "iso_certificate",
        "contract",
        "insurance",
        "other",
    ]
    .contains(&body.kind.as_str())
    {
        return Err(issue("/kind", "invalid_value"));
    }
    if matches!((body.issued_on, body.expires_on), (Some(a), Some(b)) if b < a) {
        return Err(issue("/expires_on", "before_start"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    fetch_supplier(&mut tx, ws, id, false).await?;
    let document_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO supplier_documents (id, workspace_id, supplier_id, kind, title, \
             document_no, issued_on, expires_on, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)",
    )
    .bind(document_id)
    .bind(ws)
    .bind(id)
    .bind(&body.kind)
    .bind(body.title.trim())
    .bind(&body.document_no)
    .bind(body.issued_on)
    .bind(body.expires_on)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let row: SupplierDocument =
        sqlx::query_as(AssertSqlSafe(format!("{DOCUMENT_SQL} AND d.id = $2")))
            .bind(ws)
            .bind(document_id)
            .fetch_one(&mut *tx)
            .await?;
    audit(
        &mut tx,
        &ctx,
        "supplier_documents",
        document_id,
        "supplier_document.create",
        json!({"supplier_id": id, "kind": body.kind}),
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/suppliers/{id}/documents"),
        1,
        &row,
    ))
}

/// Documents that expire soon or have expired, earliest first.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/supplier-documents/expiring",
    tag = "suppliers", operation_id = "supplier_document_expiring",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("days" = Option<u32>, Query, description = "Days ahead, 0 to 730 (default 30)"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page")),
    responses((status = 200, description = "A page of documents", body = Page<SupplierDocument>,
        example = json!({"items": [], "next_cursor": null}))))]
pub async fn supplier_document_expiring(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<ExpiringFilter>,
) -> ApiResult<axum::Json<Page<SupplierDocument>>> {
    ctx.require(VIEW)?;
    let ws = workspace(&ctx)?;
    let days = filter.days.unwrap_or(30);
    if days > 730 {
        return Err(issue("days", "out_of_range"));
    }
    let page = paging(&params, &["expires_on"], "expires_on")?;
    let (cmp, dir) = page.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let limit_day = today(&mut tx, ws).await? + chrono::Duration::days(i64::from(days));
    let rows: Vec<SupplierDocument> = sqlx::query_as(AssertSqlSafe(format!(
        "{DOCUMENT_SQL} AND s.status <> 'passive' AND d.expires_on <= $2 \
           AND ($3::text IS NULL OR (d.expires_on, d.id) {cmp} ($3::date, $4)) \
         ORDER BY d.expires_on {dir}, d.id {dir} LIMIT $5"
    )))
    .bind(ws)
    .bind(limit_day)
    .bind(&page.key)
    .bind(page.id)
    .bind(i64::from(page.limit) + 1)
    .fetch_all(&mut *tx)
    .await
    .map_err(db_error)?;
    Ok(axum::Json(Page::from_rows(
        rows,
        page.limit,
        &page.sort,
        |r| Cursor {
            key: json!(r.expires_on),
            id: r.id,
        },
    )))
}

/// The routes of the suppliers.
pub fn routes(state: &AppState) -> Router<AppState> {
    let reads = Router::new()
        .route(
            "/v1/workspaces/{workspace_id}/suppliers",
            get(supplier_list),
        )
        .route(
            "/v1/workspaces/{workspace_id}/suppliers/{id}",
            get(supplier_get),
        )
        .route(
            "/v1/workspaces/{workspace_id}/suppliers/{id}/contacts",
            get(supplier_contact_list),
        )
        .route(
            "/v1/workspaces/{workspace_id}/suppliers/{id}/prices",
            get(supplier_price_list),
        )
        .route(
            "/v1/workspaces/{workspace_id}/suppliers/{id}/documents",
            get(supplier_document_list),
        )
        .route(
            "/v1/workspaces/{workspace_id}/supplier-price-comparison",
            get(supplier_price_compare),
        )
        .route(
            "/v1/workspaces/{workspace_id}/supplier-documents/expiring",
            get(supplier_document_expiring),
        );
    let updates = Router::new().route(
        "/v1/workspaces/{workspace_id}/suppliers/{id}",
        patch(supplier_update),
    );
    let creates = idempotent(
        state,
        Router::new()
            .route(
                "/v1/workspaces/{workspace_id}/suppliers",
                post(supplier_create),
            )
            .route(
                "/v1/workspaces/{workspace_id}/suppliers/{id}/contacts",
                post(supplier_contact_create),
            )
            .route(
                "/v1/workspaces/{workspace_id}/suppliers/{id}/prices",
                post(supplier_price_create),
            )
            .route(
                "/v1/workspaces/{workspace_id}/suppliers/{id}/documents",
                post(supplier_document_create),
            ),
    );
    authenticated(state, reads.merge(updates).merge(guard(creates, MANAGE)))
}

mod spec {
    use crate::concurrency::Concurrency::{Append, Optimistic};
    use crate::openapi::{OperationSpec, file_op};

    use super::errors::{READ, WRITE};

    const fn read(id: &'static str) -> OperationSpec {
        file_op(id, Some(super::VIEW), None, READ)
    }
    const fn create(id: &'static str) -> OperationSpec {
        file_op(id, Some(super::MANAGE), Some(Append), WRITE)
    }

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        read("supplier_list"),
        read("supplier_get"),
        create("supplier_create"),
        file_op(
            "supplier_update",
            Some(super::MANAGE),
            Some(Optimistic),
            WRITE,
        ),
        read("supplier_contact_list"),
        create("supplier_contact_create"),
        read("supplier_price_list"),
        create("supplier_price_create"),
        read("supplier_price_compare"),
        read("supplier_document_list"),
        create("supplier_document_create"),
        read("supplier_document_expiring"),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(supplier_list, supplier_get, supplier_create, supplier_update, supplier_contact_list,
        supplier_contact_create, supplier_price_list, supplier_price_create,
        supplier_price_compare, supplier_document_list, supplier_document_create,
        supplier_document_expiring),
    components(schemas(Supplier, SupplierInput, SupplierContact, NewContact, SupplierPrice,
        NewPrice, PriceComparison, SupplierDocument, NewDocument, ProblemDetails)),
    tags((name = "suppliers", description = "Suppliers, price history and documents"))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "suppliers",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
