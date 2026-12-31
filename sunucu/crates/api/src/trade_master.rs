//! Trade masters: stage 1 of the purchasing and sales-distribution plan (migration `0295`).
//!
//! Three cards: purchase items (with unit conversions), warehouses and finished product cards.
//! Nothing is deleted. The write routes are create, patch and deactivate. Deactivation sets
//! `active = false` and keeps the row, so documents of earlier days still resolve.
//!
//! Units: `purchase_item_units` holds the factor of one unit in base units
//! (`1 unit = factor x base unit`), for example `1 sack = 25 kg`, `1 pallet = 1000 kg`.
//!
//! Permissions: purchase items `purchasing.view` / `purchasing.manage`, warehouses
//! `purchasing.view` / `warehouse.manage`, finished products `sales.view` / `sales.manage`.
//! The product module is Production (`modules::MODULE_KEY_MAP`), so Home mode cannot use it.
//! Patch and deactivate need `If-Match`. Each write runs in one transaction with one audit row.

use axum::{
    Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{Json, Response},
    routing::{get, post},
};
use db::{AuditEvent, NewAuditEntry};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection, postgres::PgRow};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState, concurrency,
    concurrency::Concurrency,
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, FieldIssue, MergePatch},
    library::{created_response, id_cursor, issue, merge, not_found, paging, sqlstate, workspace},
    pagination::{ListParams, Page},
    recipe_org::conflict,
};

const PURCHASING_VIEW: &str = "purchasing.view";
const PURCHASING_MANAGE: &str = "purchasing.manage";
const WAREHOUSE_MANAGE: &str = "warehouse.manage";
const SALES_VIEW: &str = "sales.view";
const SALES_MANAGE: &str = "sales.manage";

const NOTES_MAX: usize = 2000;

// Table names are constants of the code, never request input.
const ITEM_SQL: &str = "SELECT id, code, name, category, ingredient_id, base_unit AS unit, \
    min_stock::float8 AS min_stock, notes, active AS is_active, version FROM purchase_items t \
    WHERE t.deleted_at IS NULL";
const UNIT_SQL: &str = "SELECT id, unit, factor::float8 AS factor, is_purchase_default \
    FROM purchase_item_units WHERE item_id = $1 AND deleted_at IS NULL ORDER BY id";
const WAREHOUSE_SQL: &str = "SELECT id, code, name, address, is_default, notes, active AS is_active, version \
    FROM warehouses t WHERE t.deleted_at IS NULL";
const PRODUCT_SQL: &str = "SELECT t.id, t.code AS sku, t.name, t.recipe_id, t.package_type_id, \
    p.name AS package_type, t.shelf_life_days, t.barcode, \
    t.deposit_amount::float8 AS deposit_amount, t.deposit_currency::text AS deposit_currency, \
    t.notes, t.active AS is_active, t.version \
    FROM finished_products t JOIN package_types p ON p.id = t.package_type_id \
    WHERE t.deleted_at IS NULL";

// --- representations ----------------------------------------------------------------------

/// One unit of a purchase item.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct ItemUnit {
    /// Identifier.
    pub id: Uuid,
    /// Unit symbol, for example `sack`.
    pub unit: String,
    /// Base units in one unit.
    pub factor: f64,
    /// The unit that purchase documents pick by default.
    pub is_purchase_default: bool,
}

/// A purchase item card.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct PurchaseItem {
    /// Identifier.
    pub id: Uuid,
    /// Card code.
    pub code: String,
    /// Card name.
    pub name: String,
    /// Free category.
    pub category: Option<String>,
    /// The ingredient card that this item buys.
    pub ingredient_id: Option<Uuid>,
    /// Base unit.
    pub unit: String,
    /// Reorder level in base units.
    pub min_stock: f64,
    /// Free text.
    pub notes: Option<String>,
    /// `false` after deactivation.
    pub is_active: bool,
    /// Record version (`ETag`).
    pub version: i64,
}

/// A purchase item with its units.
#[derive(Debug, Serialize, ToSchema)]
pub struct PurchaseItemDetail {
    /// The card.
    #[serde(flatten)]
    pub item: PurchaseItem,
    /// Unit conversions.
    pub units: Vec<ItemUnit>,
}

/// A warehouse.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct Warehouse {
    /// Identifier.
    pub id: Uuid,
    /// Code.
    pub code: String,
    /// Name.
    pub name: String,
    /// Street address.
    pub address: Option<String>,
    /// The warehouse that documents use when they name none.
    pub is_default: bool,
    /// Free text.
    pub notes: Option<String>,
    /// `false` after deactivation.
    pub is_active: bool,
    /// Record version (`ETag`).
    pub version: i64,
}

/// A finished product card.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct FinishedProduct {
    /// Identifier.
    pub id: Uuid,
    /// Stock code, unique in the workspace.
    pub sku: String,
    /// Card name.
    pub name: String,
    /// The recipe of the product.
    pub recipe_id: Option<Uuid>,
    /// Package type.
    pub package_type_id: Uuid,
    /// Name of the package type.
    pub package_type: String,
    /// Shelf life in days.
    pub shelf_life_days: Option<i32>,
    /// Barcode of the pack.
    pub barcode: Option<String>,
    /// Deposit of the package.
    pub deposit_amount: Option<f64>,
    /// ISO currency of the deposit.
    pub deposit_currency: Option<String>,
    /// Free text.
    pub notes: Option<String>,
    /// `false` after deactivation.
    pub is_active: bool,
    /// Record version (`ETag`).
    pub version: i64,
}

/// A page of purchase items.
#[derive(Debug, Serialize, ToSchema)]
pub struct PurchaseItemList {
    /// The rows of this page.
    pub items: Vec<PurchaseItem>,
    /// Cursor of the next page; `null` on the last page.
    pub next_cursor: Option<String>,
}

/// A page of warehouses.
#[derive(Debug, Serialize, ToSchema)]
pub struct WarehouseList {
    /// The rows of this page.
    pub items: Vec<Warehouse>,
    /// Cursor of the next page; `null` on the last page.
    pub next_cursor: Option<String>,
}

/// A page of finished product cards.
#[derive(Debug, Serialize, ToSchema)]
pub struct FinishedProductList {
    /// The rows of this page.
    pub items: Vec<FinishedProduct>,
    /// Cursor of the next page; `null` on the last page.
    pub next_cursor: Option<String>,
}

/// The answer of a unit conversion.
#[derive(Debug, Serialize, ToSchema)]
pub struct Conversion {
    /// Source unit.
    pub from: String,
    /// Target unit.
    pub to: String,
    /// Quantity in the source unit.
    pub quantity: f64,
    /// Quantity in the target unit.
    pub result: f64,
}

// --- requests -----------------------------------------------------------------------------

/// Filter of the list endpoints.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct TradeFilter {
    /// Only active (`true`) or inactive (`false`) records.
    pub is_active: Option<bool>,
    /// Text in the code or the name (case blind).
    pub q: Option<String>,
}

/// One unit of a new purchase item, or the body of `POST .../units`.
#[derive(Debug, Deserialize, ToSchema)]
pub struct UnitBody {
    /// Unit symbol.
    pub unit: String,
    /// Base units in one unit.
    pub factor: f64,
    /// The unit that purchase documents pick by default.
    #[serde(default)]
    pub is_purchase_default: bool,
}

/// A purchase item. `PATCH` merges into the same fields; `code` and `units` do not change there.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct PurchaseItemBody {
    /// Card code, unique in the workspace.
    pub code: String,
    /// Card name.
    pub name: String,
    /// Base unit.
    pub unit: String,
    /// Free category.
    pub category: Option<String>,
    /// An ingredient of this workspace or a library ingredient; one item for each ingredient.
    pub ingredient_id: Option<Uuid>,
    /// Reorder level in base units.
    pub min_stock: Option<f64>,
    /// Free text.
    pub notes: Option<String>,
    /// Active unless the body says otherwise.
    pub is_active: Option<bool>,
    /// Unit conversions (create only).
    #[serde(default)]
    pub units: Vec<UnitBody>,
}

/// A warehouse.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct WarehouseBody {
    /// Code, unique in the workspace.
    pub code: String,
    /// Name.
    pub name: String,
    /// Street address.
    pub address: Option<String>,
    /// `true` moves the default from the other warehouse to this one.
    pub is_default: Option<bool>,
    /// Free text.
    pub notes: Option<String>,
    /// Active unless the body says otherwise.
    pub is_active: Option<bool>,
}

/// A finished product card.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct FinishedProductBody {
    /// Stock code, unique in the workspace.
    pub sku: String,
    /// Card name.
    pub name: String,
    /// The recipe of the product.
    pub recipe_id: Option<Uuid>,
    /// A package type of this workspace or a system package type.
    pub package_type_id: Uuid,
    /// Shelf life in days.
    pub shelf_life_days: Option<i32>,
    /// Barcode, unique in the workspace.
    pub barcode: Option<String>,
    /// Deposit amount. Give it together with `deposit_currency`.
    pub deposit_amount: Option<f64>,
    /// ISO currency of the deposit.
    pub deposit_currency: Option<String>,
    /// Free text.
    pub notes: Option<String>,
    /// Active unless the body says otherwise.
    pub is_active: Option<bool>,
}

/// Deactivation request.
#[derive(Debug, Default, Deserialize, ToSchema)]
pub struct DeactivateBody {
    /// Why the card is deactivated (kept in the audit log).
    pub note: Option<String>,
}

/// Query of the unit conversion.
#[derive(Debug, Deserialize, ToSchema)]
pub struct ConvertQuery {
    /// Unit of the quantity.
    pub from: String,
    /// Unit of the answer.
    pub to: String,
    /// Quantity in `from` units (default 1).
    pub quantity: Option<f64>,
}

// --- checks -------------------------------------------------------------------------------

fn text(field: &str, value: &str, max: usize) -> ApiResult<String> {
    let value = value.trim();
    if value.is_empty() {
        return Err(issue(field, "required"));
    }
    if value.chars().count() > max {
        return Err(issue(field, "too_long"));
    }
    Ok(value.to_owned())
}

fn optional_text(field: &str, value: Option<&str>, max: usize) -> ApiResult<Option<String>> {
    match value.map(str::trim).filter(|s| !s.is_empty()) {
        None => Ok(None),
        Some(v) => text(field, v, max).map(Some),
    }
}

fn non_negative(field: &str, value: f64) -> ApiResult<f64> {
    if value.is_finite() && value >= 0.0 {
        Ok(value)
    } else {
        Err(issue(field, "must_not_be_negative"))
    }
}

fn unit_of(body: &UnitBody) -> ApiResult<(String, f64)> {
    // `numeric(19,6)`: a smaller factor would be stored as zero.
    if !(body.factor.is_finite() && body.factor >= 0.000_001) {
        return Err(issue("/factor", "must_be_positive"));
    }
    Ok((text("/unit", &body.unit, 20)?, body.factor))
}

/// Maps the constraints of migration `0295` to problem responses.
fn db_error(e: sqlx::Error) -> ApiError {
    let index = e
        .as_database_error()
        .and_then(sqlx::error::DatabaseError::constraint)
        .unwrap_or_default()
        .to_owned();
    match sqlstate(&e).as_deref() {
        Some("23505") => {
            let field = if index.contains("ingredient") {
                "/ingredient_id"
            } else if index.contains("units_default") {
                "/is_purchase_default"
            } else if index.contains("barcode") {
                "/barcode"
            } else if index.contains("recipe_package") {
                "/recipe_id"
            } else if index.contains("unit") {
                "/unit"
            } else if index.contains("default") {
                "/is_default"
            } else if index.contains("finished_products") {
                "/sku"
            } else {
                "/code"
            };
            conflict(field, "already_exists")
        }
        Some("23503") => issue("/", "reference_not_found"),
        Some("23514" | "22003") => issue("/", "constraint_violated"),
        _ => e.into(),
    }
}

// --- shared helpers -----------------------------------------------------------------------

const INGREDIENT_REF: &str = "SELECT true FROM ingredients WHERE id = $1 AND deleted_at IS NULL";
const PACKAGE_TYPE_REF: &str =
    "SELECT true FROM package_types WHERE id = $1 AND deleted_at IS NULL";
const RECIPE_REF: &str = "SELECT true FROM recipes WHERE id = $1 AND deleted_at IS NULL";

/// A new reference must point to a live row that RLS shows: of this workspace, or shared.
async fn check_references(
    tx: &mut PgConnection,
    references: &[(&str, &'static str, Option<Uuid>)],
) -> ApiResult<()> {
    for (field, sql, id) in references {
        let Some(id) = id else { continue };
        let found: Option<bool> = sqlx::query_scalar(*sql)
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
        if found.is_none() {
            return Err(issue(field, "not_found"));
        }
    }
    Ok(())
}

async fn fetch<T>(tx: &mut PgConnection, select: &str, id: Uuid, lock: bool) -> ApiResult<T>
where
    T: for<'r> FromRow<'r, PgRow> + Send + Unpin,
{
    let lock = if lock { " FOR UPDATE OF t" } else { "" };
    sqlx::query_as(sqlx::AssertSqlSafe(format!("{select} AND t.id = $1{lock}")))
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

async fn list<T>(
    state: &AppState,
    ctx: &RequestContext,
    select: &str,
    params: &ListParams,
    filter: &TradeFilter,
    id_of: fn(&T) -> Uuid,
) -> ApiResult<Page<T>>
where
    T: for<'r> FromRow<'r, PgRow> + Send + Unpin,
{
    let paging = paging(params, &["id"], "id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{select} AND ($1::boolean IS NULL OR t.active = $1) \
           AND ($2::text IS NULL OR strpos(lower(t.code), lower($2)) > 0 \
                OR strpos(lower(t.name), lower($2)) > 0) \
           AND ($3::uuid IS NULL OR t.id {cmp} $3) \
         ORDER BY t.id {dir} LIMIT $4"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<T> = sqlx::query_as(sql)
        .bind(filter.is_active)
        .bind(&filter.q)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Page::from_rows(rows, paging.limit, &paging.sort, |r| {
        id_cursor(id_of(r))
    }))
}

/// Writes one audit row. `notes` and `address` are free text, so only the fact of a change is
/// stored (ADR-0007 rule 5.5).
#[allow(clippy::too_many_arguments)]
async fn audit(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    event: AuditEvent,
    kind: &str,
    id: Uuid,
    previous: Option<Value>,
    new: Value,
    reason: Option<String>,
) -> ApiResult<()> {
    let redact = |mut v: Value| {
        for field in ["notes", "address"] {
            if let Some(x) = v.get_mut(field).filter(|x| !x.is_null()) {
                *x = json!("(set)");
            }
        }
        v
    };
    db::append_audit(
        tx,
        workspace(ctx)?,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(ctx.identity.user_id),
            event,
            record_kind: kind.to_owned(),
            record_id: Some(id),
            previous_value: previous.map(redact),
            new_value: Some(redact(new)),
            reason,
        },
    )
    .await?;
    Ok(())
}

fn to_value<T: Serialize>(record: &T) -> Value {
    serde_json::to_value(record).unwrap_or(Value::Null)
}

/// Merges a JSON Merge Patch into the current record and reads it as a request body, so create
/// and patch have one set of checks. `code` and `sku` are fixed after create.
fn patched<B: DeserializeOwned>(current: &Value, patch: &Value) -> ApiResult<B> {
    let Some(fields) = patch.as_object() else {
        return Err(issue("/", "invalid_value"));
    };
    for (name, path) in [("code", "/code"), ("sku", "/sku")] {
        if fields.contains_key(name) && fields.get(name) != current.get(name) {
            return Err(issue(path, "read_only"));
        }
    }
    if fields.contains_key("units") {
        return Err(issue("/units", "read_only"));
    }
    let mut target = current.clone();
    if let Some(map) = target.as_object_mut() {
        for server_field in ["id", "version", "package_type", "units"] {
            map.remove(server_field);
        }
    }
    merge(&mut target, patch);
    serde_json::from_value(target)
        .map_err(|_| ApiError::validation(vec![FieldIssue::new("/", "invalid_value")]))
}

async fn deactivate_row(
    tx: &mut PgConnection,
    table: &'static str,
    id: Uuid,
    user: Uuid,
) -> ApiResult<()> {
    let extra = if table == "warehouses" {
        ", is_default = false"
    } else {
        ""
    };
    sqlx::query(sqlx::AssertSqlSafe(format!(
        "UPDATE {table} SET active = false{extra}, updated_by = $2 WHERE id = $1"
    )))
    .bind(id)
    .bind(user)
    .execute(tx)
    .await?;
    Ok(())
}

// --- purchase items -----------------------------------------------------------------------

struct ItemValues {
    name: String,
    base_unit: String,
    category: Option<String>,
    ingredient_id: Option<Uuid>,
    min_stock: f64,
    notes: Option<String>,
    active: bool,
}

fn item_values(body: &PurchaseItemBody) -> ApiResult<ItemValues> {
    Ok(ItemValues {
        name: text("/name", &body.name, 200)?,
        base_unit: text("/unit", &body.unit, 20)?,
        category: optional_text("/category", body.category.as_deref(), 100)?,
        ingredient_id: body.ingredient_id,
        min_stock: non_negative("/min_stock", body.min_stock.unwrap_or(0.0))?,
        notes: optional_text("/notes", body.notes.as_deref(), NOTES_MAX)?,
        active: body.is_active.unwrap_or(true),
    })
}

async fn insert_unit(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    item: Uuid,
    base_unit: &str,
    body: &UnitBody,
) -> ApiResult<Uuid> {
    let (unit, factor) = unit_of(body)?;
    if unit.eq_ignore_ascii_case(base_unit) {
        return Err(issue("/unit", "is_base_unit"));
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO purchase_item_units (id, workspace_id, item_id, unit, factor, \
             is_purchase_default, created_by) VALUES ($1, $2, $3, $4, $5::float8, $6, $7)",
    )
    .bind(id)
    .bind(workspace(ctx)?)
    .bind(item)
    .bind(unit)
    .bind(factor)
    .bind(body.is_purchase_default)
    .bind(ctx.identity.user_id)
    .execute(tx)
    .await
    .map_err(db_error)?;
    Ok(id)
}

async fn item_detail(tx: &mut PgConnection, id: Uuid) -> ApiResult<PurchaseItemDetail> {
    let item: PurchaseItem = fetch(tx, ITEM_SQL, id, false).await?;
    let units = sqlx::query_as(UNIT_SQL).bind(id).fetch_all(tx).await?;
    Ok(PurchaseItemDetail { item, units })
}

/// Lists purchase items.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/purchase-items", tag = "trade",
    operation_id = "purchase_item_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("is_active" = Option<bool>, Query, description = "Only active or inactive"),
        ("q" = Option<String>, Query, description = "Text in code or name"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`id` (default) or `-id`")),
    responses((status = 200, description = "A page of items", body = PurchaseItemList,
        example = json!({"items": [item_example()], "next_cursor": null}))))]
pub async fn purchase_item_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<TradeFilter>,
) -> ApiResult<Json<PurchaseItemList>> {
    ctx.require(PURCHASING_VIEW)?;
    let page = list::<PurchaseItem>(&state, &ctx, ITEM_SQL, &params, &filter, |r| r.id).await?;
    Ok(Json(PurchaseItemList {
        items: page.items,
        next_cursor: page.next_cursor,
    }))
}

/// Reads one purchase item with its units.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/purchase-items/{id}", tag = "trade",
    operation_id = "purchase_item_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase item")),
    responses((status = 200, description = "The item", body = PurchaseItemDetail,
        example = json!(item_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")))]
pub async fn purchase_item_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(PURCHASING_VIEW)?;
    let mut tx = ctx.begin(&state.db).await?;
    let detail = item_detail(&mut tx, id).await?;
    Ok(concurrency::conditional_get(
        &headers,
        detail.item.version,
        &detail,
    ))
}

/// Creates a purchase item with its units.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-items", tag = "trade",
    operation_id = "purchase_item_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = PurchaseItemBody,
    responses((status = 201, description = "The new item", body = PurchaseItemDetail,
        example = json!(item_example()))))]
pub async fn purchase_item_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<PurchaseItemBody>,
) -> ApiResult<Response> {
    ctx.require(PURCHASING_MANAGE)?;
    let ws = workspace(&ctx)?;
    let code = text("/code", &body.code, 100)?;
    let v = item_values(&body)?;
    if !body.units.is_empty() {
        crate::ensure_bulk_len("/units", body.units.len())?;
    }
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    check_references(
        &mut tx,
        &[("/ingredient_id", INGREDIENT_REF, v.ingredient_id)],
    )
    .await?;
    sqlx::query(
        "INSERT INTO purchase_items (id, workspace_id, code, name, category, base_unit, \
             min_stock, notes, active, created_by, ingredient_id) \
         VALUES ($1, $2, $3, $4, $5, $6, $7::float8, $8, $9, $10, $11)",
    )
    .bind(id)
    .bind(ws)
    .bind(code)
    .bind(&v.name)
    .bind(&v.category)
    .bind(&v.base_unit)
    .bind(v.min_stock)
    .bind(&v.notes)
    .bind(v.active)
    .bind(ctx.identity.user_id)
    .bind(v.ingredient_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    for unit in &body.units {
        insert_unit(&mut tx, &ctx, id, &v.base_unit, unit).await?;
    }
    let detail = item_detail(&mut tx, id).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordCreate,
        "purchase_item",
        id,
        None,
        to_value(&detail),
        None,
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/purchase-items/{id}"),
        detail.item.version,
        &detail,
    ))
}

/// Changes a purchase item (JSON Merge Patch).
#[utoipa::path(patch, path = "/v1/workspaces/{workspace_id}/purchase-items/{id}", tag = "trade",
    operation_id = "purchase_item_update",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase item"),
        ("If-Match" = String, Header, description = "Current version")),
    request_body(content = Object, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The item", body = PurchaseItemDetail,
        example = json!(item_example()))))]
pub async fn purchase_item_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(PURCHASING_MANAGE)?;
    let mut tx = ctx.begin(&state.db).await?;
    let _: PurchaseItem = fetch(&mut tx, ITEM_SQL, id, true).await?;
    let before = item_detail(&mut tx, id).await?;
    let previous = to_value(&before);
    concurrency::check_if_match(
        Concurrency::Optimistic,
        &headers,
        before.item.version,
        || previous.clone(),
    )?;
    let v = item_values(&patched::<PurchaseItemBody>(&previous, &patch)?)?;
    // The factors count in the base unit, so the base unit is fixed once units exist.
    if !before.units.is_empty() && v.base_unit != before.item.unit {
        return Err(issue("/unit", "has_units"));
    }
    check_references(
        &mut tx,
        &[(
            "/ingredient_id",
            INGREDIENT_REF,
            v.ingredient_id
                .filter(|i| before.item.ingredient_id != Some(*i)),
        )],
    )
    .await?;
    sqlx::query(
        "UPDATE purchase_items SET name = $2, category = $3, base_unit = $4, \
             min_stock = $5::float8, notes = $6, active = $7, updated_by = $8, \
             ingredient_id = $9 WHERE id = $1",
    )
    .bind(id)
    .bind(&v.name)
    .bind(&v.category)
    .bind(&v.base_unit)
    .bind(v.min_stock)
    .bind(&v.notes)
    .bind(v.active)
    .bind(ctx.identity.user_id)
    .bind(v.ingredient_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let detail = item_detail(&mut tx, id).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordUpdate,
        "purchase_item",
        id,
        Some(previous),
        to_value(&detail),
        None,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        detail.item.version,
        &detail,
    ))
}

/// Deactivates a purchase item. The row stays.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-items/{id}/deactivate",
    tag = "trade", operation_id = "purchase_item_deactivate",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase item"),
        ("If-Match" = String, Header, description = "Current version")),
    request_body = DeactivateBody,
    responses((status = 200, description = "The inactive item", body = PurchaseItemDetail,
        example = json!(item_example()))))]
pub async fn purchase_item_deactivate(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<DeactivateBody>,
) -> ApiResult<Response> {
    ctx.require(PURCHASING_MANAGE)?;
    let note = optional_text("/note", body.note.as_deref(), NOTES_MAX)?;
    let mut tx = ctx.begin(&state.db).await?;
    let _: PurchaseItem = fetch(&mut tx, ITEM_SQL, id, true).await?;
    let before = item_detail(&mut tx, id).await?;
    let previous = to_value(&before);
    concurrency::check_if_match(
        Concurrency::Optimistic,
        &headers,
        before.item.version,
        || previous.clone(),
    )?;
    deactivate_row(&mut tx, "purchase_items", id, ctx.identity.user_id).await?;
    let detail = item_detail(&mut tx, id).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordUpdate,
        "purchase_item",
        id,
        Some(previous),
        to_value(&detail),
        note,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        detail.item.version,
        &detail,
    ))
}

/// Adds a unit conversion to a purchase item.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/purchase-items/{id}/units",
    tag = "trade", operation_id = "purchase_item_unit_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase item"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = UnitBody,
    responses((status = 201, description = "The item with the new unit", body = PurchaseItemDetail,
        example = json!(item_example()))))]
pub async fn purchase_item_unit_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<UnitBody>,
) -> ApiResult<Response> {
    ctx.require(PURCHASING_MANAGE)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let item: PurchaseItem = fetch(&mut tx, ITEM_SQL, id, true).await?;
    let unit_id = insert_unit(&mut tx, &ctx, id, &item.unit, &body).await?;
    let detail = item_detail(&mut tx, id).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordCreate,
        "purchase_item_unit",
        unit_id,
        None,
        json!({"item_id": id, "unit": body.unit, "factor": body.factor,
            "is_purchase_default": body.is_purchase_default}),
        None,
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/purchase-items/{id}"),
        detail.item.version,
        &detail,
    ))
}

/// Converts a quantity between two units of a purchase item.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/purchase-items/{id}/convert",
    tag = "trade", operation_id = "purchase_item_convert",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Purchase item"),
        ("from" = String, Query, description = "Unit of the quantity"),
        ("to" = String, Query, description = "Unit of the answer"),
        ("quantity" = Option<f64>, Query, description = "Default 1")),
    responses((status = 200, description = "The converted quantity", body = Conversion,
        example = json!({"from": "pallet", "to": "sack", "quantity": 1.0, "result": 40.0}))))]
pub async fn purchase_item_convert(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(query): ApiQuery<ConvertQuery>,
) -> ApiResult<Json<Conversion>> {
    ctx.require(PURCHASING_VIEW)?;
    let quantity = non_negative("quantity", query.quantity.unwrap_or(1.0))?;
    let mut tx = ctx.begin(&state.db).await?;
    let detail = item_detail(&mut tx, id).await?;
    let factor = |field: &str, unit: &str| {
        if unit.eq_ignore_ascii_case(&detail.item.unit) {
            return Ok(1.0);
        }
        detail
            .units
            .iter()
            .find(|u| u.unit.eq_ignore_ascii_case(unit))
            .map(|u| u.factor)
            .ok_or_else(|| issue(field, "unknown_unit"))
    };
    let result = quantity * factor("from", &query.from)? / factor("to", &query.to)?;
    Ok(Json(Conversion {
        from: query.from,
        to: query.to,
        quantity,
        result,
    }))
}

// --- warehouses ---------------------------------------------------------------------------

struct WarehouseValues {
    name: String,
    address: Option<String>,
    is_default: bool,
    notes: Option<String>,
    active: bool,
}

fn warehouse_values(body: &WarehouseBody) -> ApiResult<WarehouseValues> {
    let v = WarehouseValues {
        name: text("/name", &body.name, 200)?,
        address: optional_text("/address", body.address.as_deref(), 500)?,
        is_default: body.is_default.unwrap_or(false),
        notes: optional_text("/notes", body.notes.as_deref(), NOTES_MAX)?,
        active: body.is_active.unwrap_or(true),
    };
    if v.is_default && !v.active {
        return Err(issue("/is_default", "inactive"));
    }
    Ok(v)
}

/// Removes the default flag from the current default warehouse; returns its id.
async fn clear_default(tx: &mut PgConnection, user: Uuid, keep: Uuid) -> ApiResult<Option<Uuid>> {
    Ok(sqlx::query_scalar(
        "UPDATE warehouses SET is_default = false, updated_by = $1 \
         WHERE is_default AND deleted_at IS NULL AND id <> $2 RETURNING id",
    )
    .bind(user)
    .bind(keep)
    .fetch_optional(tx)
    .await?)
}

fn with_previous_default(record: &Warehouse, previous: Option<Uuid>) -> Value {
    let mut value = to_value(record);
    if let Some(id) = previous {
        value["previous_default_id"] = json!(id);
    }
    value
}

/// Lists warehouses.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/warehouses", tag = "trade",
    operation_id = "warehouse_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("is_active" = Option<bool>, Query, description = "Only active or inactive"),
        ("q" = Option<String>, Query, description = "Text in code or name"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`id` (default) or `-id`")),
    responses((status = 200, description = "A page of warehouses", body = WarehouseList,
        example = json!({"items": [warehouse_example()], "next_cursor": null}))))]
pub async fn warehouse_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<TradeFilter>,
) -> ApiResult<Json<WarehouseList>> {
    ctx.require(PURCHASING_VIEW)?;
    let page = list::<Warehouse>(&state, &ctx, WAREHOUSE_SQL, &params, &filter, |r| r.id).await?;
    Ok(Json(WarehouseList {
        items: page.items,
        next_cursor: page.next_cursor,
    }))
}

/// Reads one warehouse.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/warehouses/{id}", tag = "trade",
    operation_id = "warehouse_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Warehouse")),
    responses((status = 200, description = "The warehouse", body = Warehouse,
        example = json!(warehouse_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")))]
pub async fn warehouse_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(PURCHASING_VIEW)?;
    let mut tx = ctx.begin(&state.db).await?;
    let record: Warehouse = fetch(&mut tx, WAREHOUSE_SQL, id, false).await?;
    Ok(concurrency::conditional_get(
        &headers,
        record.version,
        &record,
    ))
}

/// Creates a warehouse.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/warehouses", tag = "trade",
    operation_id = "warehouse_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = WarehouseBody,
    responses((status = 201, description = "The new warehouse", body = Warehouse,
        example = json!(warehouse_example()))))]
pub async fn warehouse_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<WarehouseBody>,
) -> ApiResult<Response> {
    ctx.require(WAREHOUSE_MANAGE)?;
    let ws = workspace(&ctx)?;
    let code = text("/code", &body.code, 50)?;
    let v = warehouse_values(&body)?;
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    let previous_default = if v.is_default {
        clear_default(&mut tx, ctx.identity.user_id, id).await?
    } else {
        None
    };
    sqlx::query(
        "INSERT INTO warehouses (id, workspace_id, code, name, address, is_default, notes, \
             active, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
    )
    .bind(id)
    .bind(ws)
    .bind(code)
    .bind(&v.name)
    .bind(&v.address)
    .bind(v.is_default)
    .bind(&v.notes)
    .bind(v.active)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let record: Warehouse = fetch(&mut tx, WAREHOUSE_SQL, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordCreate,
        "warehouse",
        id,
        None,
        with_previous_default(&record, previous_default),
        None,
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/warehouses/{id}"),
        record.version,
        &record,
    ))
}

/// Changes a warehouse (JSON Merge Patch).
#[utoipa::path(patch, path = "/v1/workspaces/{workspace_id}/warehouses/{id}", tag = "trade",
    operation_id = "warehouse_update",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Warehouse"),
        ("If-Match" = String, Header, description = "Current version")),
    request_body(content = Object, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The warehouse", body = Warehouse,
        example = json!(warehouse_example()))))]
pub async fn warehouse_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(WAREHOUSE_MANAGE)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before: Warehouse = fetch(&mut tx, WAREHOUSE_SQL, id, true).await?;
    let previous = to_value(&before);
    concurrency::check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        previous.clone()
    })?;
    let v = warehouse_values(&patched::<WarehouseBody>(&previous, &patch)?)?;
    let previous_default = if v.is_default && !before.is_default {
        clear_default(&mut tx, ctx.identity.user_id, id).await?
    } else {
        None
    };
    sqlx::query(
        "UPDATE warehouses SET name = $2, address = $3, is_default = $4, notes = $5, \
             active = $6, updated_by = $7 WHERE id = $1",
    )
    .bind(id)
    .bind(&v.name)
    .bind(&v.address)
    .bind(v.is_default)
    .bind(&v.notes)
    .bind(v.active)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let record: Warehouse = fetch(&mut tx, WAREHOUSE_SQL, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordUpdate,
        "warehouse",
        id,
        Some(previous),
        with_previous_default(&record, previous_default),
        None,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        record.version,
        &record,
    ))
}

/// Deactivates a warehouse. The row stays and loses the default flag.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/warehouses/{id}/deactivate",
    tag = "trade", operation_id = "warehouse_deactivate",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Warehouse"),
        ("If-Match" = String, Header, description = "Current version")),
    request_body = DeactivateBody,
    responses((status = 200, description = "The inactive warehouse", body = Warehouse,
        example = json!(warehouse_example()))))]
pub async fn warehouse_deactivate(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<DeactivateBody>,
) -> ApiResult<Response> {
    ctx.require(WAREHOUSE_MANAGE)?;
    let note = optional_text("/note", body.note.as_deref(), NOTES_MAX)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before: Warehouse = fetch(&mut tx, WAREHOUSE_SQL, id, true).await?;
    let previous = to_value(&before);
    concurrency::check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        previous.clone()
    })?;
    deactivate_row(&mut tx, "warehouses", id, ctx.identity.user_id).await?;
    let record: Warehouse = fetch(&mut tx, WAREHOUSE_SQL, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordUpdate,
        "warehouse",
        id,
        Some(previous),
        to_value(&record),
        note,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        record.version,
        &record,
    ))
}

// --- finished products --------------------------------------------------------------------

struct ProductValues {
    name: String,
    recipe_id: Option<Uuid>,
    package_type_id: Uuid,
    shelf_life_days: Option<i32>,
    barcode: Option<String>,
    deposit_amount: Option<f64>,
    deposit_currency: Option<String>,
    notes: Option<String>,
    active: bool,
}

fn product_values(body: &FinishedProductBody) -> ApiResult<ProductValues> {
    if body.shelf_life_days.is_some_and(|days| days < 0) {
        return Err(issue("/shelf_life_days", "must_not_be_negative"));
    }
    let deposit_currency = optional_text("/deposit_currency", body.deposit_currency.as_deref(), 3)?
        .map(|c| c.to_ascii_uppercase());
    if deposit_currency
        .as_deref()
        .is_some_and(|c| c.len() != 3 || !c.bytes().all(|b| b.is_ascii_uppercase()))
    {
        return Err(issue("/deposit_currency", "must_be_iso_currency"));
    }
    let deposit_amount = body
        .deposit_amount
        .map(|v| non_negative("/deposit_amount", v))
        .transpose()?;
    if deposit_amount.is_some() != deposit_currency.is_some() {
        return Err(issue(
            "/deposit_currency",
            "amount_and_currency_go_together",
        ));
    }
    Ok(ProductValues {
        name: text("/name", &body.name, 200)?,
        recipe_id: body.recipe_id,
        package_type_id: body.package_type_id,
        shelf_life_days: body.shelf_life_days,
        barcode: optional_text("/barcode", body.barcode.as_deref(), 64)?,
        deposit_amount,
        deposit_currency,
        notes: optional_text("/notes", body.notes.as_deref(), NOTES_MAX)?,
        active: body.is_active.unwrap_or(true),
    })
}

/// Lists finished product cards.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/finished-products", tag = "trade",
    operation_id = "finished_product_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("is_active" = Option<bool>, Query, description = "Only active or inactive"),
        ("q" = Option<String>, Query, description = "Text in code or name"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`id` (default) or `-id`")),
    responses((status = 200, description = "A page of cards", body = FinishedProductList,
        example = json!({"items": [product_example()], "next_cursor": null}))))]
pub async fn finished_product_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<TradeFilter>,
) -> ApiResult<Json<FinishedProductList>> {
    ctx.require(SALES_VIEW)?;
    let page =
        list::<FinishedProduct>(&state, &ctx, PRODUCT_SQL, &params, &filter, |r| r.id).await?;
    Ok(Json(FinishedProductList {
        items: page.items,
        next_cursor: page.next_cursor,
    }))
}

/// Reads one finished product card.
#[utoipa::path(get, path = "/v1/workspaces/{workspace_id}/finished-products/{id}", tag = "trade",
    operation_id = "finished_product_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Finished product")),
    responses((status = 200, description = "The card", body = FinishedProduct,
        example = json!(product_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")))]
pub async fn finished_product_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(SALES_VIEW)?;
    let mut tx = ctx.begin(&state.db).await?;
    let record: FinishedProduct = fetch(&mut tx, PRODUCT_SQL, id, false).await?;
    Ok(concurrency::conditional_get(
        &headers,
        record.version,
        &record,
    ))
}

/// Creates a finished product card.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/finished-products", tag = "trade",
    operation_id = "finished_product_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key")),
    request_body = FinishedProductBody,
    responses((status = 201, description = "The new card", body = FinishedProduct,
        example = json!(product_example()))))]
pub async fn finished_product_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<FinishedProductBody>,
) -> ApiResult<Response> {
    ctx.require(SALES_MANAGE)?;
    let ws = workspace(&ctx)?;
    let code = text("/sku", &body.sku, 100)?;
    let v = product_values(&body)?;
    let id = Uuid::now_v7();
    let mut tx = ctx.begin(&state.db).await?;
    check_references(
        &mut tx,
        &[
            (
                "/package_type_id",
                PACKAGE_TYPE_REF,
                Some(v.package_type_id),
            ),
            ("/recipe_id", RECIPE_REF, v.recipe_id),
        ],
    )
    .await?;
    sqlx::query(
        "INSERT INTO finished_products (id, workspace_id, code, name, recipe_id, \
             package_type_id, shelf_life_days, barcode, deposit_amount, deposit_currency, \
             notes, active, created_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::float8, $10, $11, $12, $13)",
    )
    .bind(id)
    .bind(ws)
    .bind(code)
    .bind(&v.name)
    .bind(v.recipe_id)
    .bind(v.package_type_id)
    .bind(v.shelf_life_days)
    .bind(&v.barcode)
    .bind(v.deposit_amount)
    .bind(&v.deposit_currency)
    .bind(&v.notes)
    .bind(v.active)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let record: FinishedProduct = fetch(&mut tx, PRODUCT_SQL, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordCreate,
        "finished_product",
        id,
        None,
        to_value(&record),
        None,
    )
    .await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/finished-products/{id}"),
        record.version,
        &record,
    ))
}

/// Changes a finished product card (JSON Merge Patch).
#[utoipa::path(patch, path = "/v1/workspaces/{workspace_id}/finished-products/{id}", tag = "trade",
    operation_id = "finished_product_update",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Finished product"),
        ("If-Match" = String, Header, description = "Current version")),
    request_body(content = Object, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The card", body = FinishedProduct,
        example = json!(product_example()))))]
pub async fn finished_product_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(SALES_MANAGE)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before: FinishedProduct = fetch(&mut tx, PRODUCT_SQL, id, true).await?;
    let previous = to_value(&before);
    concurrency::check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        previous.clone()
    })?;
    let v = product_values(&patched::<FinishedProductBody>(&previous, &patch)?)?;
    check_references(
        &mut tx,
        &[
            (
                "/package_type_id",
                PACKAGE_TYPE_REF,
                (v.package_type_id != before.package_type_id).then_some(v.package_type_id),
            ),
            (
                "/recipe_id",
                RECIPE_REF,
                v.recipe_id.filter(|r| before.recipe_id != Some(*r)),
            ),
        ],
    )
    .await?;
    sqlx::query(
        "UPDATE finished_products SET name = $2, recipe_id = $3, package_type_id = $4, \
             shelf_life_days = $5, barcode = $6, deposit_amount = $7::float8, \
             deposit_currency = $8, notes = $9, active = $10, updated_by = $11 WHERE id = $1",
    )
    .bind(id)
    .bind(&v.name)
    .bind(v.recipe_id)
    .bind(v.package_type_id)
    .bind(v.shelf_life_days)
    .bind(&v.barcode)
    .bind(v.deposit_amount)
    .bind(&v.deposit_currency)
    .bind(&v.notes)
    .bind(v.active)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(db_error)?;
    let record: FinishedProduct = fetch(&mut tx, PRODUCT_SQL, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordUpdate,
        "finished_product",
        id,
        Some(previous),
        to_value(&record),
        None,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        record.version,
        &record,
    ))
}

/// Deactivates a finished product card. The row stays.
#[utoipa::path(post, path = "/v1/workspaces/{workspace_id}/finished-products/{id}/deactivate",
    tag = "trade", operation_id = "finished_product_deactivate",
    params(("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Finished product"),
        ("If-Match" = String, Header, description = "Current version")),
    request_body = DeactivateBody,
    responses((status = 200, description = "The inactive card", body = FinishedProduct,
        example = json!(product_example()))))]
pub async fn finished_product_deactivate(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    ApiJson(body): ApiJson<DeactivateBody>,
) -> ApiResult<Response> {
    ctx.require(SALES_MANAGE)?;
    let note = optional_text("/note", body.note.as_deref(), NOTES_MAX)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before: FinishedProduct = fetch(&mut tx, PRODUCT_SQL, id, true).await?;
    let previous = to_value(&before);
    concurrency::check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        previous.clone()
    })?;
    deactivate_row(&mut tx, "finished_products", id, ctx.identity.user_id).await?;
    let record: FinishedProduct = fetch(&mut tx, PRODUCT_SQL, id, false).await?;
    audit(
        &mut tx,
        &ctx,
        AuditEvent::RecordUpdate,
        "finished_product",
        id,
        Some(previous),
        to_value(&record),
        note,
    )
    .await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        record.version,
        &record,
    ))
}

// --- examples -----------------------------------------------------------------------------

fn item_example() -> Value {
    json!({"id": "0190f5c2-0000-7000-8000-000000000001", "code": "MALT-01",
        "name": "Pilsner malt", "category": "malt", "ingredient_id": null, "unit": "kg", "min_stock": 500.0,
        "notes": null, "is_active": true, "version": 1,
        "units": [{"id": "0190f5c2-0000-7000-8000-000000000002", "unit": "sack",
            "factor": 25.0, "is_purchase_default": true}]})
}

fn warehouse_example() -> Value {
    json!({"id": "0190f5c2-0000-7000-8000-000000000003", "code": "MAIN", "name": "Main store",
        "address": null, "is_default": true, "notes": null, "is_active": true, "version": 1})
}

fn product_example() -> Value {
    json!({"id": "0190f5c2-0000-7000-8000-000000000004", "sku": "IPA-K30",
        "name": "House IPA 30 L keg", "recipe_id": null,
        "package_type_id": "0190f5c2-0000-7000-8000-000000000005",
        "package_type": "Keg 30 L", "shelf_life_days": 90, "barcode": null,
        "deposit_amount": 30.0, "deposit_currency": "USD", "notes": null, "is_active": true,
        "version": 1})
}

// --- registry entry ----------------------------------------------------------------------

/// Routes of the trade masters.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/purchase-items"), post(purchase_item_create))
            .route(
                &format!("{WS}/purchase-items/{{id}}/units"),
                post(purchase_item_unit_create),
            )
            .route(&format!("{WS}/warehouses"), post(warehouse_create))
            .route(
                &format!("{WS}/finished-products"),
                post(finished_product_create),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/purchase-items"), get(purchase_item_list))
        .route(
            &format!("{WS}/purchase-items/{{id}}"),
            get(purchase_item_get).patch(purchase_item_update),
        )
        .route(
            &format!("{WS}/purchase-items/{{id}}/deactivate"),
            post(purchase_item_deactivate),
        )
        .route(
            &format!("{WS}/purchase-items/{{id}}/convert"),
            get(purchase_item_convert),
        )
        .route(&format!("{WS}/warehouses"), get(warehouse_list))
        .route(
            &format!("{WS}/warehouses/{{id}}"),
            get(warehouse_get).patch(warehouse_update),
        )
        .route(
            &format!("{WS}/warehouses/{{id}}/deactivate"),
            post(warehouse_deactivate),
        )
        .route(
            &format!("{WS}/finished-products"),
            get(finished_product_list),
        )
        .route(
            &format!("{WS}/finished-products/{{id}}"),
            get(finished_product_get).patch(finished_product_update),
        )
        .route(
            &format!("{WS}/finished-products/{{id}}/deactivate"),
            post(finished_product_deactivate),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency::{Append, Optimistic};
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch, Internal,
        MalformedRequest, NotFound, PayloadTooLarge, PreconditionRequired, RateLimited,
        Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
        VersionMismatch,
    };
    use crate::openapi::{OperationSpec, file_op};

    const READ: &[ErrorCode] = &[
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
    const CREATE: &[ErrorCode] = &[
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
    const UPDATE: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        VersionMismatch,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        PreconditionRequired,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    const PV: Option<&str> = Some(super::PURCHASING_VIEW);
    const PM: Option<&str> = Some(super::PURCHASING_MANAGE);
    const WM: Option<&str> = Some(super::WAREHOUSE_MANAGE);
    const SV: Option<&str> = Some(super::SALES_VIEW);
    const SM: Option<&str> = Some(super::SALES_MANAGE);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("purchase_item_list", PV, None, READ),
        file_op("purchase_item_get", PV, None, READ),
        file_op("purchase_item_create", PM, Some(Append), CREATE),
        file_op("purchase_item_update", PM, Some(Optimistic), UPDATE),
        file_op("purchase_item_deactivate", PM, Some(Optimistic), UPDATE),
        file_op("purchase_item_unit_create", PM, Some(Append), CREATE),
        file_op("purchase_item_convert", PV, None, READ),
        file_op("warehouse_list", PV, None, READ),
        file_op("warehouse_get", PV, None, READ),
        file_op("warehouse_create", WM, Some(Append), CREATE),
        file_op("warehouse_update", WM, Some(Optimistic), UPDATE),
        file_op("warehouse_deactivate", WM, Some(Optimistic), UPDATE),
        file_op("finished_product_list", SV, None, READ),
        file_op("finished_product_get", SV, None, READ),
        file_op("finished_product_create", SM, Some(Append), CREATE),
        file_op("finished_product_update", SM, Some(Optimistic), UPDATE),
        file_op("finished_product_deactivate", SM, Some(Optimistic), UPDATE),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        purchase_item_list,
        purchase_item_get,
        purchase_item_create,
        purchase_item_update,
        purchase_item_deactivate,
        purchase_item_unit_create,
        purchase_item_convert,
        warehouse_list,
        warehouse_get,
        warehouse_create,
        warehouse_update,
        warehouse_deactivate,
        finished_product_list,
        finished_product_get,
        finished_product_create,
        finished_product_update,
        finished_product_deactivate
    ),
    components(schemas(
        ItemUnit,
        PurchaseItem,
        PurchaseItemDetail,
        Warehouse,
        FinishedProduct,
        PurchaseItemList,
        WarehouseList,
        FinishedProductList,
        Conversion,
        TradeFilter,
        UnitBody,
        PurchaseItemBody,
        WarehouseBody,
        FinishedProductBody,
        DeactivateBody,
        ConvertQuery
    )),
    tags((name = "trade", description = "Purchase items, warehouses and finished product cards"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "trade_master",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
