//! Trade master data (PS1, #2263): purchase items with unit conversions, warehouses and finished
//! product cards (migration 0295). Nothing is deleted: a card that is no longer used gets
//! `active: false`, so old documents keep their reference.

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
};
use db::{AuditEvent, NewAuditEntry};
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
    library::{
        created_response, issue, merge, name_cursor, not_found, paging, sqlstate, workspace,
    },
    pagination::{ListParams, Page},
    recipe_org::conflict,
};

const ITEM_READ: &[&str] = &["purchasing.view"];
const ITEM_MANAGE: &[&str] = &["purchasing.manage"];
const WAREHOUSE_READ: &[&str] = &[
    "purchasing.view",
    "sales.view",
    "packaging.view",
    "warehouse.manage",
];
const WAREHOUSE_MANAGE: &[&str] = &["warehouse.manage"];
const PRODUCT_READ: &[&str] = &["sales.view", "packaging.view"];
const PRODUCT_MANAGE: &[&str] = &["packaging.manage"];

pub(crate) fn require_any(ctx: &RequestContext, permissions: &[&str]) -> ApiResult<()> {
    if permissions.iter().any(|p| ctx.has_permission(p)) {
        Ok(())
    } else {
        Err(ApiError::new(ErrorCode::Forbidden))
    }
}

/// Filter of a card list.
#[derive(Debug, Default, Deserialize)]
pub struct CardFilter {
    /// Text in the code or the name (case blind).
    pub q: Option<String>,
    /// Only active or only inactive cards.
    pub active: Option<bool>,
}

/// A unit conversion of a purchase item: 1 `unit` = `factor` base units.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct ItemUnit {
    /// Unit code, for example `bag`.
    pub unit: String,
    /// Base units in one unit.
    pub factor: f64,
    /// The unit that a new order line starts with.
    #[serde(default)]
    pub is_purchase_default: bool,
}

/// A purchase item.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct PurchaseItem {
    /// Identifier.
    pub id: Uuid,
    /// Code, unique in the workspace.
    pub code: String,
    /// Name.
    pub name: String,
    /// Free category.
    pub category: Option<String>,
    /// The ingredient card that this item buys.
    pub ingredient_id: Option<Uuid>,
    /// Unit of the stock.
    pub base_unit: String,
    /// Reorder level in the base unit.
    pub min_stock: f64,
    /// Inactive cards are not offered for new documents.
    pub active: bool,
    /// Notes.
    pub notes: Option<String>,
    /// Version (`ETag`).
    pub version: i64,
    /// Unit conversions.
    #[sqlx(skip)]
    pub units: Vec<ItemUnit>,
}

/// Body of a new purchase item.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewPurchaseItem {
    /// 1 to 100 characters.
    pub code: String,
    /// 1 to 200 characters.
    pub name: String,
    /// Up to 100 characters.
    pub category: Option<String>,
    /// Ingredient card.
    pub ingredient_id: Option<Uuid>,
    /// 1 to 20 characters.
    pub base_unit: String,
    /// Zero or more.
    #[serde(default)]
    pub min_stock: f64,
    /// Default `true`.
    #[serde(default = "yes")]
    pub active: bool,
    /// Up to 2000 characters.
    pub notes: Option<String>,
    /// Unit conversions.
    #[serde(default)]
    pub units: Vec<ItemUnit>,
}

/// A warehouse.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Warehouse {
    /// Identifier.
    pub id: Uuid,
    /// Code, unique in the workspace.
    pub code: String,
    /// Name.
    pub name: String,
    /// Address.
    pub address: Option<String>,
    /// The warehouse that new documents start with. A workspace has at most one.
    pub is_default: bool,
    /// Inactive warehouses are not offered for new documents.
    pub active: bool,
    /// Notes.
    pub notes: Option<String>,
    /// Version (`ETag`).
    pub version: i64,
}

/// Body of a new warehouse.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewWarehouse {
    /// 1 to 50 characters.
    pub code: String,
    /// 1 to 200 characters.
    pub name: String,
    /// Up to 500 characters.
    pub address: Option<String>,
    /// Makes this the default warehouse.
    #[serde(default)]
    pub is_default: bool,
    /// Default `true`.
    #[serde(default = "yes")]
    pub active: bool,
    /// Up to 2000 characters.
    pub notes: Option<String>,
}

/// A finished product card: a beer in one package type.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct FinishedProduct {
    /// Identifier.
    pub id: Uuid,
    /// Code, unique in the workspace.
    pub code: String,
    /// Name.
    pub name: String,
    /// The recipe.
    pub recipe_id: Option<Uuid>,
    /// The package type.
    pub package_type_id: Uuid,
    /// Days from packaging to the best-before date.
    pub shelf_life_days: Option<i32>,
    /// Barcode, unique in the workspace.
    pub barcode: Option<String>,
    /// Deposit of one package.
    pub deposit_amount: Option<f64>,
    /// ISO currency of the deposit.
    pub deposit_currency: Option<String>,
    /// Weight of one full package, for the load of a vehicle.
    pub gross_weight_kg: Option<f64>,
    /// Inactive cards are not offered for new documents.
    pub active: bool,
    /// Notes.
    pub notes: Option<String>,
    /// Version (`ETag`).
    pub version: i64,
}

/// Body of a new finished product card.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewFinishedProduct {
    /// 1 to 100 characters.
    pub code: String,
    /// 1 to 200 characters.
    pub name: String,
    /// Recipe.
    pub recipe_id: Option<Uuid>,
    /// Package type.
    pub package_type_id: Uuid,
    /// Zero or more.
    pub shelf_life_days: Option<i32>,
    /// 1 to 64 characters.
    pub barcode: Option<String>,
    /// Zero or more. Needs `deposit_currency`.
    pub deposit_amount: Option<f64>,
    /// Three capital letters. Needs `deposit_amount`.
    pub deposit_currency: Option<String>,
    /// Weight of one full package in kg; more than 0, up to 10,000.
    pub gross_weight_kg: Option<f64>,
    /// Default `true`.
    #[serde(default = "yes")]
    pub active: bool,
    /// Up to 2000 characters.
    pub notes: Option<String>,
}

fn yes() -> bool {
    true
}

const ITEM_COLUMNS: &str = "id, code, name, category, ingredient_id, base_unit, \
     min_stock::float8 AS min_stock, active, notes, version";
const WAREHOUSE_COLUMNS: &str = "id, code, name, address, is_default, active, notes, version";
const PRODUCT_COLUMNS: &str = "id, code, name, recipe_id, package_type_id, shelf_life_days, \
     barcode, deposit_amount::float8 AS deposit_amount, deposit_currency::text AS deposit_currency, \
     gross_weight_kg::float8 AS gross_weight_kg, active, notes, version";

// --- validation --------------------------------------------------------------------------

pub(crate) fn text(issues: &mut Vec<FieldIssue>, field: &str, value: &str, max: usize) {
    let v = value.trim();
    if v.is_empty() || v.chars().count() > max || v.chars().any(char::is_control) {
        issues.push(FieldIssue::new(field, "invalid_value"));
    }
}

pub(crate) fn optional(issues: &mut Vec<FieldIssue>, field: &str, value: Option<&str>, max: usize) {
    if value.is_some_and(|v| v.chars().count() > max) {
        issues.push(FieldIssue::new(field, "too_long"));
    }
}

pub(crate) fn amount(issues: &mut Vec<FieldIssue>, field: &str, value: f64) {
    if !(0.0..=1e12).contains(&value) {
        issues.push(FieldIssue::new(field, "out_of_range"));
    }
}

pub(crate) fn done(issues: Vec<FieldIssue>) -> ApiResult<()> {
    if issues.is_empty() {
        Ok(())
    } else {
        Err(ApiError::validation(issues))
    }
}

fn check_item(body: &NewPurchaseItem) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/code", &body.code, 100);
    text(&mut issues, "/name", &body.name, 200);
    text(&mut issues, "/base_unit", &body.base_unit, 20);
    optional(&mut issues, "/category", body.category.as_deref(), 100);
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    amount(&mut issues, "/min_stock", body.min_stock);
    let mut seen = vec![body.base_unit.trim().to_lowercase()];
    for (i, u) in body.units.iter().enumerate() {
        text(&mut issues, &format!("/units/{i}/unit"), &u.unit, 20);
        if !(u.factor > 0.0 && u.factor <= 1e9) {
            issues.push(FieldIssue::new(
                format!("/units/{i}/factor"),
                "out_of_range",
            ));
        }
        let name = u.unit.trim().to_lowercase();
        if seen.contains(&name) {
            issues.push(FieldIssue::new(format!("/units/{i}/unit"), "duplicate"));
        }
        seen.push(name);
    }
    if body.units.iter().filter(|u| u.is_purchase_default).count() > 1 {
        issues.push(FieldIssue::new("/units", "invalid_value"));
    }
    done(issues)
}

fn check_warehouse(body: &NewWarehouse) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/code", &body.code, 50);
    text(&mut issues, "/name", &body.name, 200);
    optional(&mut issues, "/address", body.address.as_deref(), 500);
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    if body.is_default && !body.active {
        issues.push(FieldIssue::new("/is_default", "invalid_value"));
    }
    done(issues)
}

fn check_product(body: &NewFinishedProduct) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/code", &body.code, 100);
    text(&mut issues, "/name", &body.name, 200);
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    if let Some(b) = &body.barcode {
        text(&mut issues, "/barcode", b, 64);
    }
    if body.shelf_life_days.is_some_and(|d| d < 0) {
        issues.push(FieldIssue::new("/shelf_life_days", "out_of_range"));
    }
    if let Some(a) = body.deposit_amount {
        amount(&mut issues, "/deposit_amount", a);
    }
    if body
        .gross_weight_kg
        .is_some_and(|w| !(0.001..=10_000.0).contains(&w))
    {
        issues.push(FieldIssue::new("/gross_weight_kg", "out_of_range"));
    }
    if body.deposit_amount.is_some() != body.deposit_currency.is_some()
        || body
            .deposit_currency
            .as_ref()
            .is_some_and(|c| c.len() != 3 || !c.bytes().all(|b| b.is_ascii_uppercase()))
    {
        issues.push(FieldIssue::new("/deposit_currency", "invalid_value"));
    }
    done(issues)
}

pub(crate) fn constraint_error(e: sqlx::Error) -> ApiError {
    let constraint = e
        .as_database_error()
        .and_then(sqlx::error::DatabaseError::constraint)
        .unwrap_or_default()
        .to_owned();
    match sqlstate(&e).as_deref() {
        Some("23505") if constraint.contains("barcode") => conflict("/barcode", "duplicate"),
        Some("23505") if constraint.contains("ingredient") => {
            conflict("/ingredient_id", "duplicate")
        }
        Some("23505") if constraint.contains("recipe_package") => {
            conflict("/package_type_id", "duplicate")
        }
        Some("23505") => conflict("/code", "duplicate"),
        Some("23503") => issue("/", "reference_not_found"),
        Some("23514" | "22003" | "22P02") => issue("/", "constraint_violated"),
        _ => e.into(),
    }
}

/// Applies a merge patch to the writable fields of a card and reads the result as a new body.
pub(crate) fn patched<T: Serialize, B: serde::de::DeserializeOwned + Serialize>(
    before: &T,
    writable: &[&str],
    patch: &Value,
) -> ApiResult<B> {
    let Some(fields) = patch.as_object() else {
        return Err(issue("/", "invalid"));
    };
    if let Some(bad) = fields.keys().find(|k| !writable.contains(&k.as_str())) {
        return Err(issue(&format!("/{bad}"), "read_only"));
    }
    let mut merged = serde_json::to_value(before).map_err(|_| issue("/", "invalid"))?;
    merge(&mut merged, patch);
    serde_json::from_value(merged).map_err(|_| issue("/", "invalid_value"))
}

// --- rows --------------------------------------------------------------------------------

async fn list_cards<T>(
    tx: &mut PgConnection,
    table: &str,
    columns: &str,
    filter: &CardFilter,
    params: &ListParams,
) -> ApiResult<(Vec<T>, crate::library::Paging)>
where
    T: for<'r> FromRow<'r, sqlx::postgres::PgRow> + Send + Unpin,
{
    let paging = paging(params, &["name"], "name")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {columns} FROM {table} WHERE deleted_at IS NULL \
           AND ($1::text IS NULL OR strpos(lower(code || ' ' || name), lower($1)) > 0) \
           AND ($2::boolean IS NULL OR active = $2) \
           AND ($3::text IS NULL OR (name, id) {cmp} ($3, $4)) \
         ORDER BY name {dir}, id {dir} LIMIT $5"
    ));
    let rows = sqlx::query_as(sql)
        .bind(filter.q.as_deref())
        .bind(filter.active)
        .bind(paging.key.as_deref())
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(tx)
        .await?;
    Ok((rows, paging))
}

async fn card<T>(
    tx: &mut PgConnection,
    table: &str,
    columns: &str,
    id: Uuid,
    lock: bool,
) -> ApiResult<T>
where
    T: for<'r> FromRow<'r, sqlx::postgres::PgRow> + Send + Unpin,
{
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {columns} FROM {table} WHERE id = $1 AND deleted_at IS NULL{}",
        if lock { " FOR UPDATE" } else { "" }
    ));
    sqlx::query_as(sql)
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

async fn units_of(tx: &mut PgConnection, items: &mut [PurchaseItem]) -> ApiResult<()> {
    let ids: Vec<Uuid> = items.iter().map(|i| i.id).collect();
    let rows: Vec<(Uuid, String, f64, bool)> = sqlx::query_as(
        "SELECT item_id, unit, factor::float8, is_purchase_default FROM purchase_item_units \
         WHERE item_id = ANY($1) AND deleted_at IS NULL ORDER BY lower(unit)",
    )
    .bind(&ids)
    .fetch_all(tx)
    .await?;
    for (item_id, unit, factor, is_purchase_default) in rows {
        if let Some(item) = items.iter_mut().find(|i| i.id == item_id) {
            item.units.push(ItemUnit {
                unit,
                factor,
                is_purchase_default,
            });
        }
    }
    Ok(())
}

async fn item(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<PurchaseItem> {
    let mut row: PurchaseItem = card(&mut *tx, "purchase_items", ITEM_COLUMNS, id, lock).await?;
    units_of(tx, std::slice::from_mut(&mut row)).await?;
    Ok(row)
}

async fn set_units(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    item_id: Uuid,
    units: &[ItemUnit],
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE purchase_item_units SET deleted_at = now(), updated_by = $2 \
         WHERE item_id = $1 AND deleted_at IS NULL",
    )
    .bind(item_id)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    for u in units {
        sqlx::query(
            "INSERT INTO purchase_item_units \
                 (id, workspace_id, item_id, unit, factor, is_purchase_default, created_by, updated_by) \
             VALUES ($1, $2, $3, $4, $5::float8, $6, $7, $7)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(item_id)
        .bind(u.unit.trim())
        .bind(u.factor)
        .bind(u.is_purchase_default)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    Ok(())
}

async fn clear_default(tx: &mut PgConnection, user: Uuid, keep: Uuid) -> ApiResult<()> {
    sqlx::query(
        "UPDATE warehouses SET is_default = false, updated_by = $2 \
         WHERE is_default AND id <> $1 AND deleted_at IS NULL",
    )
    .bind(keep)
    .bind(user)
    .execute(tx)
    .await?;
    Ok(())
}

async fn save_item(
    tx: &mut PgConnection,
    user: Uuid,
    id: Uuid,
    b: &NewPurchaseItem,
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE purchase_items SET code = $2, name = $3, category = $4, ingredient_id = $5, \
             base_unit = $6, min_stock = $7::float8, active = $8, notes = $9, updated_by = $10 \
         WHERE id = $1",
    )
    .bind(id)
    .bind(b.code.trim())
    .bind(b.name.trim())
    .bind(&b.category)
    .bind(b.ingredient_id)
    .bind(b.base_unit.trim())
    .bind(b.min_stock)
    .bind(b.active)
    .bind(&b.notes)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

async fn save_warehouse(
    tx: &mut PgConnection,
    user: Uuid,
    id: Uuid,
    b: &NewWarehouse,
) -> ApiResult<()> {
    if b.is_default {
        clear_default(&mut *tx, user, id).await?;
    }
    sqlx::query(
        "UPDATE warehouses SET code = $2, name = $3, address = $4, is_default = $5, \
             active = $6, notes = $7, updated_by = $8 WHERE id = $1",
    )
    .bind(id)
    .bind(b.code.trim())
    .bind(b.name.trim())
    .bind(&b.address)
    .bind(b.is_default)
    .bind(b.active)
    .bind(&b.notes)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

async fn save_product(
    tx: &mut PgConnection,
    user: Uuid,
    id: Uuid,
    b: &NewFinishedProduct,
) -> ApiResult<()> {
    sqlx::query(
        "UPDATE finished_products SET code = $2, name = $3, recipe_id = $4, package_type_id = $5, \
             shelf_life_days = $6, barcode = $7, deposit_amount = $8::float8, \
             deposit_currency = $9, active = $10, notes = $11, updated_by = $12, \
             gross_weight_kg = $13::float8 WHERE id = $1",
    )
    .bind(id)
    .bind(b.code.trim())
    .bind(b.name.trim())
    .bind(b.recipe_id)
    .bind(b.package_type_id)
    .bind(b.shelf_life_days)
    .bind(&b.barcode)
    .bind(b.deposit_amount)
    .bind(&b.deposit_currency)
    .bind(b.active)
    .bind(&b.notes)
    .bind(user)
    .bind(b.gross_weight_kg)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

// --- audit -------------------------------------------------------------------------------

/// Adds the create or change of a card to the audit chain (scope v2 section 2.8).
pub(crate) async fn audit<T: Serialize>(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    kind: &str,
    id: Uuid,
    before: Option<&T>,
    after: &T,
) -> ApiResult<()> {
    db::append_audit(
        tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event: if before.is_some() {
                AuditEvent::RecordUpdate
            } else {
                AuditEvent::RecordCreate
            },
            record_kind: kind.to_owned(),
            record_id: Some(id),
            previous_value: before.map(|b| json!(b)),
            new_value: Some(json!(after)),
            reason: None,
        },
    )
    .await?;
    Ok(())
}

// --- examples ----------------------------------------------------------------------------

fn item_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000a", "code": "MALT-PALE", "name": "Pale malt",
        "category": "malt", "ingredient_id": null, "base_unit": "kg", "min_stock": 100.0,
        "active": true, "notes": null, "version": 1,
        "units": [{"unit": "bag", "factor": 25.0, "is_purchase_default": true}]
    })
}

fn warehouse_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000b", "code": "MAIN", "name": "Main warehouse",
        "address": null, "is_default": true, "active": true, "notes": null, "version": 1
    })
}

fn product_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000c", "code": "IPA-K30", "name": "House IPA 30 l keg",
        "recipe_id": null, "package_type_id": "0192f1c07a3b7000800000000000000d",
        "shelf_life_days": 120, "barcode": null, "deposit_amount": 30.0,
        "deposit_currency": "GBP", "gross_weight_kg": 40.0, "active": true, "notes": null, "version": 1
    })
}

// --- purchase items ----------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-items",
    tag = "trade",
    operation_id = "purchaseitem_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("q" = Option<String>, Query, description = "Text in the code or name"),
        ("active" = Option<bool>, Query, description = "Only active or only inactive"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`name` (default) or `-name`")
    ),
    responses((status = 200, description = "A page of purchase items", body = Page<PurchaseItem>,
        example = json!({"items": [item_example()], "next_cursor": null})))
)]
pub async fn purchaseitem_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CardFilter>,
) -> ApiResult<Json<Page<PurchaseItem>>> {
    require_any(&ctx, ITEM_READ)?;
    let mut tx = ctx.begin(&state.db).await?;
    let (mut rows, paging): (Vec<PurchaseItem>, _) =
        list_cards(&mut tx, "purchase_items", ITEM_COLUMNS, &filter, &params).await?;
    units_of(&mut tx, &mut rows).await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| name_cursor(&r.name, r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-items",
    tag = "trade",
    operation_id = "purchaseitem_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewPurchaseItem,
    responses((status = 201, description = "The purchase item", body = PurchaseItem,
        example = json!(item_example())))
)]
pub async fn purchaseitem_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewPurchaseItem>,
) -> ApiResult<Response> {
    require_any(&ctx, ITEM_MANAGE)?;
    let ws = workspace(&ctx)?;
    check_item(&body)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query(
        "INSERT INTO purchase_items (id, workspace_id, code, name, category, ingredient_id, \
             base_unit, min_stock, active, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::float8, $9, $10, $11, $11)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.code.trim())
    .bind(body.name.trim())
    .bind(&body.category)
    .bind(body.ingredient_id)
    .bind(body.base_unit.trim())
    .bind(body.min_stock)
    .bind(body.active)
    .bind(&body.notes)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    set_units(&mut tx, ws, user, id, &body.units).await?;
    let row = item(&mut tx, id, false).await?;
    audit(&mut tx, &ctx, ws, "purchase_item", id, None, &row).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/purchase-items/{id}"),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-items/{id}",
    tag = "trade",
    operation_id = "purchaseitem_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase item")
    ),
    responses(
        (status = 200, description = "The purchase item", body = PurchaseItem,
            example = json!(item_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn purchaseitem_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    require_any(&ctx, ITEM_READ)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = item(&mut tx, id, false).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/purchase-items/{id}",
    tag = "trade",
    operation_id = "purchaseitem_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase item")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated purchase item", body = PurchaseItem,
        example = json!(item_example())))
)]
pub async fn purchaseitem_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    require_any(&ctx, ITEM_MANAGE)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = item(&mut tx, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let body: NewPurchaseItem = patched(
        &before,
        &[
            "code",
            "name",
            "category",
            "ingredient_id",
            "base_unit",
            "min_stock",
            "active",
            "notes",
            "units",
        ],
        &patch,
    )?;
    check_item(&body)?;
    save_item(&mut tx, user, id, &body).await?;
    if patch.get("units").is_some() {
        set_units(&mut tx, ws, user, id, &body.units).await?;
    }
    let row = item(&mut tx, id, false).await?;
    audit(&mut tx, &ctx, ws, "purchase_item", id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

// --- warehouses --------------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/warehouses",
    tag = "trade",
    operation_id = "warehouse_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("q" = Option<String>, Query, description = "Text in the code or name"),
        ("active" = Option<bool>, Query, description = "Only active or only inactive"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`name` (default) or `-name`")
    ),
    responses((status = 200, description = "A page of warehouses", body = Page<Warehouse>,
        example = json!({"items": [warehouse_example()], "next_cursor": null})))
)]
pub async fn warehouse_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CardFilter>,
) -> ApiResult<Json<Page<Warehouse>>> {
    require_any(&ctx, WAREHOUSE_READ)?;
    let mut tx = ctx.begin(&state.db).await?;
    let (rows, paging): (Vec<Warehouse>, _) =
        list_cards(&mut tx, "warehouses", WAREHOUSE_COLUMNS, &filter, &params).await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| name_cursor(&r.name, r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/warehouses",
    tag = "trade",
    operation_id = "warehouse_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewWarehouse,
    responses((status = 201, description = "The warehouse", body = Warehouse,
        example = json!(warehouse_example())))
)]
pub async fn warehouse_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewWarehouse>,
) -> ApiResult<Response> {
    require_any(&ctx, WAREHOUSE_MANAGE)?;
    let ws = workspace(&ctx)?;
    check_warehouse(&body)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    if body.is_default {
        clear_default(&mut tx, user, id).await?;
    }
    sqlx::query(
        "INSERT INTO warehouses (id, workspace_id, code, name, address, is_default, active, notes, \
             created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.code.trim())
    .bind(body.name.trim())
    .bind(&body.address)
    .bind(body.is_default)
    .bind(body.active)
    .bind(&body.notes)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row: Warehouse = card(&mut tx, "warehouses", WAREHOUSE_COLUMNS, id, false).await?;
    audit(&mut tx, &ctx, ws, "warehouse", id, None, &row).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/warehouses/{id}"),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/warehouses/{id}",
    tag = "trade",
    operation_id = "warehouse_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Warehouse")
    ),
    responses(
        (status = 200, description = "The warehouse", body = Warehouse,
            example = json!(warehouse_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn warehouse_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    require_any(&ctx, WAREHOUSE_READ)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row: Warehouse = card(&mut tx, "warehouses", WAREHOUSE_COLUMNS, id, false).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/warehouses/{id}",
    tag = "trade",
    operation_id = "warehouse_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Warehouse")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated warehouse", body = Warehouse,
        example = json!(warehouse_example())))
)]
pub async fn warehouse_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    require_any(&ctx, WAREHOUSE_MANAGE)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before: Warehouse = card(&mut tx, "warehouses", WAREHOUSE_COLUMNS, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let body: NewWarehouse = patched(
        &before,
        &["code", "name", "address", "is_default", "active", "notes"],
        &patch,
    )?;
    check_warehouse(&body)?;
    save_warehouse(&mut tx, ctx.identity.user_id, id, &body).await?;
    let row: Warehouse = card(&mut tx, "warehouses", WAREHOUSE_COLUMNS, id, false).await?;
    audit(&mut tx, &ctx, ws, "warehouse", id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

// --- finished products -------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/finished-products",
    tag = "trade",
    operation_id = "finishedproduct_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("q" = Option<String>, Query, description = "Text in the code or name"),
        ("active" = Option<bool>, Query, description = "Only active or only inactive"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`name` (default) or `-name`")
    ),
    responses((status = 200, description = "A page of finished products",
        body = Page<FinishedProduct>,
        example = json!({"items": [product_example()], "next_cursor": null})))
)]
pub async fn finishedproduct_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<CardFilter>,
) -> ApiResult<Json<Page<FinishedProduct>>> {
    require_any(&ctx, PRODUCT_READ)?;
    let mut tx = ctx.begin(&state.db).await?;
    let (rows, paging): (Vec<FinishedProduct>, _) = list_cards(
        &mut tx,
        "finished_products",
        PRODUCT_COLUMNS,
        &filter,
        &params,
    )
    .await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| name_cursor(&r.name, r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/finished-products",
    tag = "trade",
    operation_id = "finishedproduct_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewFinishedProduct,
    responses((status = 201, description = "The finished product", body = FinishedProduct,
        example = json!(product_example())))
)]
pub async fn finishedproduct_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewFinishedProduct>,
) -> ApiResult<Response> {
    require_any(&ctx, PRODUCT_MANAGE)?;
    let ws = workspace(&ctx)?;
    check_product(&body)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query(
        "INSERT INTO finished_products (id, workspace_id, code, name, recipe_id, package_type_id, \
             shelf_life_days, barcode, deposit_amount, deposit_currency, active, notes, \
             created_by, updated_by, gross_weight_kg) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::float8, $10, $11, $12, $13, $13, \
             $14::float8)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.code.trim())
    .bind(body.name.trim())
    .bind(body.recipe_id)
    .bind(body.package_type_id)
    .bind(body.shelf_life_days)
    .bind(&body.barcode)
    .bind(body.deposit_amount)
    .bind(&body.deposit_currency)
    .bind(body.active)
    .bind(&body.notes)
    .bind(user)
    .bind(body.gross_weight_kg)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row: FinishedProduct =
        card(&mut tx, "finished_products", PRODUCT_COLUMNS, id, false).await?;
    audit(&mut tx, &ctx, ws, "finished_product", id, None, &row).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/finished-products/{id}"),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/finished-products/{id}",
    tag = "trade",
    operation_id = "finishedproduct_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Finished product")
    ),
    responses(
        (status = 200, description = "The finished product", body = FinishedProduct,
            example = json!(product_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn finishedproduct_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    require_any(&ctx, PRODUCT_READ)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row: FinishedProduct =
        card(&mut tx, "finished_products", PRODUCT_COLUMNS, id, false).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/finished-products/{id}",
    tag = "trade",
    operation_id = "finishedproduct_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Finished product")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated finished product", body = FinishedProduct,
        example = json!(product_example())))
)]
pub async fn finishedproduct_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    require_any(&ctx, PRODUCT_MANAGE)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before: FinishedProduct =
        card(&mut tx, "finished_products", PRODUCT_COLUMNS, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before)
    })?;
    let body: NewFinishedProduct = patched(
        &before,
        &[
            "code",
            "name",
            "recipe_id",
            "package_type_id",
            "shelf_life_days",
            "barcode",
            "deposit_amount",
            "deposit_currency",
            "gross_weight_kg",
            "active",
            "notes",
        ],
        &patch,
    )?;
    check_product(&body)?;
    save_product(&mut tx, ctx.identity.user_id, id, &body).await?;
    let row: FinishedProduct =
        card(&mut tx, "finished_products", PRODUCT_COLUMNS, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        ws,
        "finished_product",
        id,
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
            .route(&format!("{WS}/purchase-items"), post(purchaseitem_create))
            .route(&format!("{WS}/warehouses"), post(warehouse_create))
            .route(
                &format!("{WS}/finished-products"),
                post(finishedproduct_create),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/purchase-items"), get(purchaseitem_list))
        .route(
            &format!("{WS}/purchase-items/{{id}}"),
            get(purchaseitem_get).patch(purchaseitem_update),
        )
        .route(&format!("{WS}/warehouses"), get(warehouse_list))
        .route(
            &format!("{WS}/warehouses/{{id}}"),
            get(warehouse_get).patch(warehouse_update),
        )
        .route(
            &format!("{WS}/finished-products"),
            get(finishedproduct_list),
        )
        .route(
            &format!("{WS}/finished-products/{{id}}"),
            get(finishedproduct_get).patch(finishedproduct_update),
        );
    crate::authenticated(state, creates.merge(others))
}

/// Error codes of the trade endpoints.
pub(crate) mod errors {
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch, Internal,
        MalformedRequest, NotFound, PayloadTooLarge, PreconditionRequired, RateLimited,
        Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
        VersionMismatch,
    };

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
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    /// The update errors and the missing `If-Match`.
    pub(crate) const STEP: &[ErrorCode] = &[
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
}

mod spec {
    use super::errors::{CREATE, READ, UPDATE};
    use crate::concurrency::Concurrency;
    use crate::openapi::{OperationSpec, file_op};

    const LWW: Option<Concurrency> = Some(Concurrency::FieldLww);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("purchaseitem_list", Some("purchasing.view"), None, READ),
        file_op(
            "purchaseitem_create",
            Some("purchasing.manage"),
            None,
            CREATE,
        ),
        file_op("purchaseitem_get", Some("purchasing.view"), None, READ),
        file_op(
            "purchaseitem_update",
            Some("purchasing.manage"),
            LWW,
            UPDATE,
        ),
        file_op("warehouse_list", Some("purchasing.view"), None, READ),
        file_op("warehouse_create", Some("warehouse.manage"), None, CREATE),
        file_op("warehouse_get", Some("purchasing.view"), None, READ),
        file_op("warehouse_update", Some("warehouse.manage"), LWW, UPDATE),
        file_op("finishedproduct_list", Some("sales.view"), None, READ),
        file_op(
            "finishedproduct_create",
            Some("packaging.manage"),
            None,
            CREATE,
        ),
        file_op("finishedproduct_get", Some("sales.view"), None, READ),
        file_op(
            "finishedproduct_update",
            Some("packaging.manage"),
            LWW,
            UPDATE,
        ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        purchaseitem_list,
        purchaseitem_create,
        purchaseitem_get,
        purchaseitem_update,
        warehouse_list,
        warehouse_create,
        warehouse_get,
        warehouse_update,
        finishedproduct_list,
        finishedproduct_create,
        finishedproduct_get,
        finishedproduct_update
    ),
    components(schemas(
        PurchaseItem,
        NewPurchaseItem,
        ItemUnit,
        Warehouse,
        NewWarehouse,
        FinishedProduct,
        NewFinishedProduct
    )),
    tags((name = "trade", description = "Trade master data: items, warehouses, finished products"))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "trade_master",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
