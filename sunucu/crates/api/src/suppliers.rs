//! Suppliers (PS2, #2264): supplier cards with contacts, price lists with their history, price
//! comparison of a purchase item and documents with their expiry date (migration 0296). Nothing is
//! deleted: a supplier that is no longer used gets the status `passive`. Prices are purchase
//! prices, so they need `cost.view` too.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use chrono::{Days, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue, MergePatch},
    library::{created_response, id_cursor, name_cursor, not_found, paging, workspace},
    pagination::{ListParams, Page},
    trade_master::{amount, audit, constraint_error, done, optional, patched, text},
};

const READ_PERMISSION: &str = "purchasing.view";
const MANAGE_PERMISSION: &str = "purchasing.manage";
const COST_PERMISSION: &str = "cost.view";

const STATUSES: &[&str] = &["candidate", "approved", "suspended", "passive"];
const DOCUMENT_KINDS: &[&str] = &[
    "tax_certificate",
    "trade_registry",
    "signature_circular",
    "iso_certificate",
    "contract",
    "insurance",
    "other",
];

/// A contact person of a supplier.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct SupplierContact {
    /// 1 to 200 characters.
    pub full_name: String,
    /// Job title.
    pub title: Option<String>,
    /// E-mail address.
    pub email: Option<String>,
    /// Phone number.
    pub phone: Option<String>,
    /// The main contact. A supplier has at most one.
    #[serde(default)]
    pub is_primary: bool,
}

/// A supplier.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Supplier {
    /// Identifier.
    pub id: Uuid,
    /// Code, unique in the workspace.
    pub code: String,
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
    /// Web address.
    pub website: Option<String>,
    /// Street address.
    pub address: Option<String>,
    /// City.
    pub city: Option<String>,
    /// ISO 3166-1 alpha-2.
    pub country: Option<String>,
    /// ISO currency of the orders.
    pub currency: String,
    /// Days to pay.
    pub payment_term_days: i32,
    /// `candidate`, `approved`, `suspended` or `passive`.
    pub status: String,
    /// Notes.
    pub notes: Option<String>,
    /// Version (`ETag`).
    pub version: i64,
    /// Contact persons.
    #[sqlx(skip)]
    pub contacts: Vec<SupplierContact>,
}

/// Body of a new supplier.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewSupplier {
    /// 1 to 50 characters.
    pub code: String,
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
    /// Up to 300 characters.
    pub website: Option<String>,
    /// Up to 500 characters.
    pub address: Option<String>,
    /// Up to 100 characters.
    pub city: Option<String>,
    /// Two capital letters.
    pub country: Option<String>,
    /// Three capital letters.
    pub currency: String,
    /// Zero or more.
    #[serde(default)]
    pub payment_term_days: i32,
    /// Default `candidate`.
    #[serde(default = "candidate")]
    pub status: String,
    /// Up to 2000 characters.
    pub notes: Option<String>,
    /// Contact persons.
    #[serde(default)]
    pub contacts: Vec<SupplierContact>,
}

fn candidate() -> String {
    "candidate".to_owned()
}

/// A price of a supplier for a purchase item.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct SupplierPrice {
    /// Identifier.
    pub id: Uuid,
    /// The supplier.
    pub supplier_id: Uuid,
    /// Name of the supplier.
    pub supplier_name: String,
    /// The purchase item.
    pub item_id: Uuid,
    /// Price of one base unit of the item.
    pub price: f64,
    /// ISO currency.
    pub currency: String,
    /// First day of the price.
    pub valid_from: NaiveDate,
    /// Last day; `null` while the price is open.
    pub valid_to: Option<NaiveDate>,
    /// Smallest order quantity in the base unit.
    pub min_quantity: Option<f64>,
    /// Days from order to delivery.
    pub lead_time_days: Option<i32>,
}

/// Body of a new price. An older price stays as history.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewSupplierPrice {
    /// The purchase item.
    pub item_id: Uuid,
    /// Zero or more.
    pub price: f64,
    /// Three capital letters.
    pub currency: String,
    /// First day of the price.
    pub valid_from: NaiveDate,
    /// Last day.
    pub valid_to: Option<NaiveDate>,
    /// More than zero.
    pub min_quantity: Option<f64>,
    /// Zero or more.
    pub lead_time_days: Option<i32>,
}

/// A document of a supplier.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct SupplierDocument {
    /// Identifier.
    pub id: Uuid,
    /// The supplier.
    pub supplier_id: Uuid,
    /// Name of the supplier.
    pub supplier_name: String,
    /// `tax_certificate`, `trade_registry`, `signature_circular`, `iso_certificate`, `contract`,
    /// `insurance` or `other`.
    pub kind: String,
    /// Title.
    pub title: String,
    /// Number of the document.
    pub document_no: Option<String>,
    /// Issue date.
    pub issued_on: Option<NaiveDate>,
    /// Expiry date.
    pub expires_on: Option<NaiveDate>,
}

/// Body of a new document record.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewSupplierDocument {
    /// Document kind.
    pub kind: String,
    /// 1 to 200 characters.
    pub title: String,
    /// 1 to 100 characters.
    pub document_no: Option<String>,
    /// Issue date.
    pub issued_on: Option<NaiveDate>,
    /// Expiry date.
    pub expires_on: Option<NaiveDate>,
}

/// Filter of the supplier list.
#[derive(Debug, Default, Deserialize)]
pub struct SupplierFilter {
    /// Text in the code or a name (case blind).
    pub q: Option<String>,
    /// Only this status.
    pub status: Option<String>,
}

/// Filter of the expiring documents.
#[derive(Debug, Default, Deserialize)]
pub struct ExpiryFilter {
    /// Documents that expire on or before this day. Default: 30 days from today.
    pub expires_until: Option<NaiveDate>,
}

const COLUMNS: &str = "id, code, legal_name, trade_name, tax_number, tax_office, email, phone, \
     website, address, city, country, currency::text AS currency, payment_term_days, status, \
     notes, version";
const PRICE_SELECT: &str = "SELECT p.id, p.supplier_id, s.legal_name AS supplier_name, p.item_id, \
     p.price::float8 AS price, p.currency::text AS currency, p.valid_from, p.valid_to, \
     p.min_quantity::float8 AS min_quantity, p.lead_time_days \
     FROM supplier_item_prices p JOIN suppliers s ON s.id = p.supplier_id \
     WHERE p.deleted_at IS NULL";
const DOCUMENT_SELECT: &str = "SELECT d.id, d.supplier_id, s.legal_name AS supplier_name, d.kind, \
     d.title, d.document_no, d.issued_on, d.expires_on \
     FROM supplier_documents d JOIN suppliers s ON s.id = d.supplier_id \
     WHERE d.deleted_at IS NULL AND s.deleted_at IS NULL";

fn require_prices(ctx: &RequestContext, permission: &str) -> ApiResult<()> {
    ctx.require(permission)?;
    ctx.require(COST_PERMISSION)
}

fn currency_code(issues: &mut Vec<FieldIssue>, field: &str, value: &str) {
    if value.len() != 3 || !value.bytes().all(|b| b.is_ascii_uppercase()) {
        issues.push(FieldIssue::new(field, "invalid_value"));
    }
}

fn check_supplier(body: &NewSupplier) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/code", &body.code, 50);
    text(&mut issues, "/legal_name", &body.legal_name, 300);
    if let Some(t) = &body.tax_number {
        text(&mut issues, "/tax_number", t, 50);
    }
    for (field, value, max) in [
        ("/trade_name", &body.trade_name, 300),
        ("/tax_office", &body.tax_office, 200),
        ("/email", &body.email, 320),
        ("/phone", &body.phone, 50),
        ("/website", &body.website, 300),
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
    currency_code(&mut issues, "/currency", &body.currency);
    if !(0..=3650).contains(&body.payment_term_days) {
        issues.push(FieldIssue::new("/payment_term_days", "out_of_range"));
    }
    if !STATUSES.contains(&body.status.as_str()) {
        issues.push(FieldIssue::new("/status", "invalid_value"));
    }
    for (i, c) in body.contacts.iter().enumerate() {
        text(
            &mut issues,
            &format!("/contacts/{i}/full_name"),
            &c.full_name,
            200,
        );
        optional(&mut issues, "/contacts", c.title.as_deref(), 200);
        optional(&mut issues, "/contacts", c.email.as_deref(), 320);
        optional(&mut issues, "/contacts", c.phone.as_deref(), 50);
    }
    if body.contacts.iter().filter(|c| c.is_primary).count() > 1 {
        issues.push(FieldIssue::new("/contacts", "invalid_value"));
    }
    done(issues)
}

#[derive(FromRow)]
struct ContactRow {
    supplier_id: Uuid,
    #[sqlx(flatten)]
    contact: SupplierContact,
}

async fn contacts_of(tx: &mut PgConnection, suppliers: &mut [Supplier]) -> ApiResult<()> {
    let ids: Vec<Uuid> = suppliers.iter().map(|s| s.id).collect();
    let rows: Vec<ContactRow> = sqlx::query_as(
        "SELECT supplier_id, full_name, title, email, phone, is_primary FROM supplier_contacts \
         WHERE supplier_id = ANY($1) AND deleted_at IS NULL \
         ORDER BY is_primary DESC, lower(full_name)",
    )
    .bind(&ids)
    .fetch_all(tx)
    .await?;
    for row in rows {
        if let Some(s) = suppliers.iter_mut().find(|s| s.id == row.supplier_id) {
            s.contacts.push(row.contact);
        }
    }
    Ok(())
}

async fn supplier(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<Supplier> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {COLUMNS} FROM suppliers WHERE id = $1 AND deleted_at IS NULL{}",
        if lock { " FOR UPDATE" } else { "" }
    ));
    let mut row: Supplier = sqlx::query_as(sql)
        .bind(id)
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
    supplier_id: Uuid,
    contacts: &[SupplierContact],
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE supplier_contacts SET deleted_at = now(), updated_by = $2 \
         WHERE supplier_id = $1 AND deleted_at IS NULL",
    )
    .bind(supplier_id)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    for c in contacts {
        sqlx::query(
            "INSERT INTO supplier_contacts (id, workspace_id, supplier_id, full_name, title, \
                 email, phone, is_primary, created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(supplier_id)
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

/// The writable columns, bound in the order `$2`..`$16` of the insert and the update.
fn bind_supplier<'q>(
    query: sqlx::query::Query<'q, sqlx::Postgres, sqlx::postgres::PgArguments>,
    b: &'q NewSupplier,
) -> sqlx::query::Query<'q, sqlx::Postgres, sqlx::postgres::PgArguments> {
    query
        .bind(b.code.trim())
        .bind(b.legal_name.trim())
        .bind(&b.trade_name)
        .bind(&b.tax_number)
        .bind(&b.tax_office)
        .bind(&b.email)
        .bind(&b.phone)
        .bind(&b.website)
        .bind(&b.address)
        .bind(&b.city)
        .bind(&b.country)
        .bind(&b.currency)
        .bind(b.payment_term_days)
        .bind(&b.status)
        .bind(&b.notes)
}

fn supplier_constraint(e: sqlx::Error) -> ApiError {
    let tax = e
        .as_database_error()
        .and_then(sqlx::error::DatabaseError::constraint)
        .is_some_and(|c| c.contains("tax_number"));
    if tax {
        crate::recipe_org::conflict("/tax_number", "duplicate")
    } else {
        constraint_error(e)
    }
}

async fn require_supplier(tx: &mut PgConnection, id: Uuid) -> ApiResult<()> {
    let found: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM suppliers WHERE id = $1 AND deleted_at IS NULL")
            .bind(id)
            .fetch_optional(tx)
            .await?;
    found.map(|_| ()).ok_or_else(not_found)
}

fn supplier_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000a", "code": "S-1", "legal_name": "Example Malt Ltd",
        "trade_name": null, "tax_number": "1234567890", "tax_office": null, "email": null,
        "phone": null, "website": null, "address": null, "city": "Leeds", "country": "GB",
        "currency": "GBP", "payment_term_days": 30, "status": "approved", "notes": null,
        "version": 1,
        "contacts": [{"full_name": "A. Buyer", "title": null, "email": null, "phone": null,
                      "is_primary": true}]
    })
}

fn price_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000b",
        "supplier_id": "0192f1c07a3b7000800000000000000a", "supplier_name": "Example Malt Ltd",
        "item_id": "0192f1c07a3b7000800000000000000c", "price": 1.25, "currency": "GBP",
        "valid_from": "2027-01-01", "valid_to": null, "min_quantity": 25.0, "lead_time_days": 5
    })
}

fn document_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000d",
        "supplier_id": "0192f1c07a3b7000800000000000000a", "supplier_name": "Example Malt Ltd",
        "kind": "iso_certificate", "title": "ISO 22000", "document_no": "F-1",
        "issued_on": "2026-03-01", "expires_on": "2029-03-01"
    })
}

// --- suppliers ---------------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/suppliers",
    tag = "trade",
    operation_id = "supplier_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("q" = Option<String>, Query, description = "Text in the code or a name"),
        ("status" = Option<String>, Query, description = "Only this status"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`name` (default) or `-name`")
    ),
    responses((status = 200, description = "A page of suppliers", body = Page<Supplier>,
        example = json!({"items": [supplier_example()], "next_cursor": null})))
)]
pub async fn supplier_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<SupplierFilter>,
) -> ApiResult<Json<Page<Supplier>>> {
    ctx.require(READ_PERMISSION)?;
    let paging = paging(&params, &["name"], "name")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {COLUMNS} FROM suppliers WHERE deleted_at IS NULL \
           AND ($1::text IS NULL OR strpos(lower(code || ' ' || legal_name || ' ' \
                || coalesce(trade_name, '')), lower($1)) > 0) \
           AND ($2::text IS NULL OR status = $2) \
           AND ($3::text IS NULL OR (legal_name, id) {cmp} ($3, $4)) \
         ORDER BY legal_name {dir}, id {dir} LIMIT $5"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let mut rows: Vec<Supplier> = sqlx::query_as(sql)
        .bind(filter.q.as_deref())
        .bind(filter.status.as_deref())
        .bind(paging.key.as_deref())
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    contacts_of(&mut tx, &mut rows).await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| name_cursor(&r.legal_name, r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/suppliers",
    tag = "trade",
    operation_id = "supplier_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewSupplier,
    responses((status = 201, description = "The supplier", body = Supplier,
        example = json!(supplier_example())))
)]
pub async fn supplier_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewSupplier>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_supplier(&body)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    let insert = sqlx::query(
        "INSERT INTO suppliers (id, code, legal_name, trade_name, tax_number, tax_office, email, \
             phone, website, address, city, country, currency, payment_term_days, status, notes, \
             workspace_id, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, \
             $18, $18)",
    )
    .bind(id);
    bind_supplier(insert, &body)
        .bind(ws)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(supplier_constraint)?;
    set_contacts(&mut tx, ws, user, id, &body.contacts).await?;
    let row = supplier(&mut tx, id, false).await?;
    audit(&mut tx, &ctx, ws, "supplier", id, None, &row).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/suppliers/{id}"),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/suppliers/{id}",
    tag = "trade",
    operation_id = "supplier_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier")
    ),
    responses(
        (status = 200, description = "The supplier", body = Supplier,
            example = json!(supplier_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn supplier_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = supplier(&mut tx, id, false).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/suppliers/{id}",
    tag = "trade",
    operation_id = "supplier_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated supplier", body = Supplier,
        example = json!(supplier_example())))
)]
pub async fn supplier_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = supplier(&mut tx, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let body: NewSupplier = patched(
        &before,
        &[
            "code",
            "legal_name",
            "trade_name",
            "tax_number",
            "tax_office",
            "email",
            "phone",
            "website",
            "address",
            "city",
            "country",
            "currency",
            "payment_term_days",
            "status",
            "notes",
            "contacts",
        ],
        &patch,
    )?;
    check_supplier(&body)?;
    let update = sqlx::query(
        "UPDATE suppliers SET code = $2, legal_name = $3, trade_name = $4, tax_number = $5, \
             tax_office = $6, email = $7, phone = $8, website = $9, address = $10, city = $11, \
             country = $12, currency = $13, payment_term_days = $14, status = $15, notes = $16, \
             updated_by = $17 WHERE id = $1",
    )
    .bind(id);
    bind_supplier(update, &body)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(supplier_constraint)?;
    if patch.get("contacts").is_some() {
        set_contacts(&mut tx, ws, user, id, &body.contacts).await?;
    }
    let row = supplier(&mut tx, id, false).await?;
    audit(&mut tx, &ctx, ws, "supplier", id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

// --- prices ------------------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/suppliers/{id}/prices",
    tag = "trade",
    operation_id = "supplierprice_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "Price history of the supplier",
        body = Page<SupplierPrice>,
        example = json!({"items": [price_example()], "next_cursor": null})))
)]
pub async fn supplierprice_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(params): ApiQuery<ListParams>,
) -> ApiResult<Json<Page<SupplierPrice>>> {
    require_prices(&ctx, READ_PERMISSION)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{PRICE_SELECT} AND p.supplier_id = $1 AND ($2::uuid IS NULL OR p.id {cmp} $2) \
         ORDER BY p.id {dir} LIMIT $3"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    require_supplier(&mut tx, id).await?;
    let rows: Vec<SupplierPrice> = sqlx::query_as(sql)
        .bind(id)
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
    path = "/v1/workspaces/{workspace_id}/trade/suppliers/{id}/prices",
    tag = "trade",
    operation_id = "supplierprice_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier")
    ),
    request_body = NewSupplierPrice,
    responses((status = 201, description = "The price", body = SupplierPrice,
        example = json!(price_example())))
)]
pub async fn supplierprice_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, supplier_id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewSupplierPrice>,
) -> ApiResult<Response> {
    require_prices(&ctx, MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut issues = Vec::new();
    amount(&mut issues, "/price", body.price);
    currency_code(&mut issues, "/currency", &body.currency);
    if body.valid_to.is_some_and(|to| to < body.valid_from) {
        issues.push(FieldIssue::new("/valid_to", "invalid_value"));
    }
    if body.min_quantity.is_some_and(|q| !(q > 0.0 && q <= 1e12)) {
        issues.push(FieldIssue::new("/min_quantity", "out_of_range"));
    }
    if body.lead_time_days.is_some_and(|d| d < 0) {
        issues.push(FieldIssue::new("/lead_time_days", "out_of_range"));
    }
    done(issues)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    require_supplier(&mut tx, supplier_id).await?;
    sqlx::query(
        "INSERT INTO supplier_item_prices (id, workspace_id, supplier_id, item_id, price, \
             currency, valid_from, valid_to, min_quantity, lead_time_days, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5::float8, $6, $7, $8, $9::float8, $10, $11, $11)",
    )
    .bind(id)
    .bind(ws)
    .bind(supplier_id)
    .bind(body.item_id)
    .bind(body.price)
    .bind(&body.currency)
    .bind(body.valid_from)
    .bind(body.valid_to)
    .bind(body.min_quantity)
    .bind(body.lead_time_days)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
        if crate::library::sqlstate(&e).as_deref() == Some("23505") {
            crate::recipe_org::conflict("/valid_from", "duplicate")
        } else {
            constraint_error(e)
        }
    })?;
    let sql = sqlx::AssertSqlSafe(format!("{PRICE_SELECT} AND p.id = $1"));
    let row: SupplierPrice = sqlx::query_as(sql).bind(id).fetch_one(&mut *tx).await?;
    audit(&mut tx, &ctx, ws, "supplier_price", id, None, &row).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(row)).into_response())
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-items/{id}/prices",
    tag = "trade",
    operation_id = "purchaseitemprice_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase item")
    ),
    responses((status = 200,
        description = "Today's price of each supplier and currency, lowest first",
        body = Vec<SupplierPrice>, example = json!([price_example()])))
)]
pub async fn purchaseitemprice_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, item_id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Vec<SupplierPrice>>> {
    require_prices(&ctx, READ_PERMISSION)?;
    let sql = "SELECT * FROM (SELECT DISTINCT ON (p.supplier_id, p.currency) p.id, p.supplier_id, \
             s.legal_name AS supplier_name, p.item_id, p.price::float8 AS price, \
             p.currency::text AS currency, p.valid_from, p.valid_to, \
             p.min_quantity::float8 AS min_quantity, p.lead_time_days \
           FROM supplier_item_prices p JOIN suppliers s ON s.id = p.supplier_id \
           WHERE p.deleted_at IS NULL AND s.deleted_at IS NULL AND s.status <> 'passive' \
             AND p.item_id = $1 AND p.valid_from <= $2 \
             AND (p.valid_to IS NULL OR p.valid_to >= $2) \
           ORDER BY p.supplier_id, p.currency, p.valid_from DESC) current \
         ORDER BY currency, price, supplier_name";
    let mut tx = ctx.begin(&state.db).await?;
    let item: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM purchase_items WHERE id = $1 AND deleted_at IS NULL")
            .bind(item_id)
            .fetch_optional(&mut *tx)
            .await?;
    item.ok_or_else(not_found)?;
    let rows = sqlx::query_as(sql)
        .bind(item_id)
        .bind(Utc::now().date_naive())
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(rows))
}

// --- documents ---------------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/suppliers/{id}/documents",
    tag = "trade",
    operation_id = "supplierdocument_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier")
    ),
    responses((status = 200, description = "Documents of the supplier",
        body = Vec<SupplierDocument>, example = json!([document_example()])))
)]
pub async fn supplierdocument_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Vec<SupplierDocument>>> {
    ctx.require(READ_PERMISSION)?;
    let sql = sqlx::AssertSqlSafe(format!(
        "{DOCUMENT_SELECT} AND d.supplier_id = $1 ORDER BY d.id DESC LIMIT 500"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    require_supplier(&mut tx, id).await?;
    let rows = sqlx::query_as(sql).bind(id).fetch_all(&mut *tx).await?;
    Ok(Json(rows))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/suppliers/{id}/documents",
    tag = "trade",
    operation_id = "supplierdocument_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Supplier")
    ),
    request_body = NewSupplierDocument,
    responses((status = 201, description = "The document record", body = SupplierDocument,
        example = json!(document_example())))
)]
pub async fn supplierdocument_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, supplier_id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewSupplierDocument>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut issues = Vec::new();
    if !DOCUMENT_KINDS.contains(&body.kind.as_str()) {
        issues.push(FieldIssue::new("/kind", "invalid_value"));
    }
    text(&mut issues, "/title", &body.title, 200);
    if let Some(n) = &body.document_no {
        text(&mut issues, "/document_no", n, 100);
    }
    if matches!((body.issued_on, body.expires_on), (Some(a), Some(b)) if b < a) {
        issues.push(FieldIssue::new("/expires_on", "invalid_value"));
    }
    done(issues)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    require_supplier(&mut tx, supplier_id).await?;
    sqlx::query(
        "INSERT INTO supplier_documents (id, workspace_id, supplier_id, kind, title, document_no, \
             issued_on, expires_on, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(supplier_id)
    .bind(&body.kind)
    .bind(body.title.trim())
    .bind(&body.document_no)
    .bind(body.issued_on)
    .bind(body.expires_on)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(|e| {
        if crate::library::sqlstate(&e).as_deref() == Some("23505") {
            crate::recipe_org::conflict("/document_no", "duplicate")
        } else {
            constraint_error(e)
        }
    })?;
    let sql = sqlx::AssertSqlSafe(format!("{DOCUMENT_SELECT} AND d.id = $1"));
    let row: SupplierDocument = sqlx::query_as(sql).bind(id).fetch_one(&mut *tx).await?;
    audit(&mut tx, &ctx, ws, "supplier_document", id, None, &row).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(row)).into_response())
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/supplier-documents",
    tag = "trade",
    operation_id = "supplierdocumentexpiry_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("expires_until" = Option<String>, Query,
            description = "Day (YYYY-MM-DD); default 30 days from today")
    ),
    responses((status = 200, description = "Expired and soon expiring documents, oldest first",
        body = Vec<SupplierDocument>, example = json!([document_example()])))
)]
pub async fn supplierdocumentexpiry_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(filter): ApiQuery<ExpiryFilter>,
) -> ApiResult<Json<Vec<SupplierDocument>>> {
    ctx.require(READ_PERMISSION)?;
    let until = match filter.expires_until {
        Some(day) => day,
        None => Utc::now()
            .date_naive()
            .checked_add_days(Days::new(30))
            .ok_or_else(|| ApiError::new(ErrorCode::Internal))?,
    };
    let sql = sqlx::AssertSqlSafe(format!(
        "{DOCUMENT_SELECT} AND s.status <> 'passive' AND d.expires_on <= $1 \
         ORDER BY d.expires_on, d.id LIMIT 500"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows = sqlx::query_as(sql).bind(until).fetch_all(&mut *tx).await?;
    Ok(Json(rows))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/suppliers"), post(supplier_create))
            .route(
                &format!("{WS}/suppliers/{{id}}/prices"),
                post(supplierprice_create),
            )
            .route(
                &format!("{WS}/suppliers/{{id}}/documents"),
                post(supplierdocument_create),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/suppliers"), get(supplier_list))
        .route(
            &format!("{WS}/suppliers/{{id}}"),
            get(supplier_get).patch(supplier_update),
        )
        .route(
            &format!("{WS}/suppliers/{{id}}/prices"),
            get(supplierprice_list),
        )
        .route(
            &format!("{WS}/suppliers/{{id}}/documents"),
            get(supplierdocument_list),
        )
        .route(
            &format!("{WS}/purchase-items/{{id}}/prices"),
            get(purchaseitemprice_list),
        )
        .route(
            &format!("{WS}/supplier-documents"),
            get(supplierdocumentexpiry_list),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ, UPDATE};

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("supplier_list", Some("purchasing.view"), None, READ),
        file_op("supplier_create", Some("purchasing.manage"), None, CREATE),
        file_op("supplier_get", Some("purchasing.view"), None, READ),
        file_op(
            "supplier_update",
            Some("purchasing.manage"),
            Some(Concurrency::FieldLww),
            UPDATE,
        ),
        file_op("supplierprice_list", Some("cost.view"), None, READ),
        file_op(
            "supplierprice_create",
            Some("purchasing.manage"),
            None,
            CREATE,
        ),
        file_op("purchaseitemprice_list", Some("cost.view"), None, READ),
        file_op("supplierdocument_list", Some("purchasing.view"), None, READ),
        file_op(
            "supplierdocument_create",
            Some("purchasing.manage"),
            None,
            CREATE,
        ),
        file_op(
            "supplierdocumentexpiry_list",
            Some("purchasing.view"),
            None,
            READ,
        ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        supplier_list,
        supplier_create,
        supplier_get,
        supplier_update,
        supplierprice_list,
        supplierprice_create,
        purchaseitemprice_list,
        supplierdocument_list,
        supplierdocument_create,
        supplierdocumentexpiry_list
    ),
    components(schemas(
        Supplier,
        NewSupplier,
        SupplierContact,
        SupplierPrice,
        NewSupplierPrice,
        SupplierDocument,
        NewSupplierDocument
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "suppliers",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
