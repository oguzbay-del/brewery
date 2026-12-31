//! Sales price lists (PS5, #2267, migration 0299). A list is for one customer, for one kind of
//! customer or for all; it has first and last days and quantity steps for each product. The
//! price of a customer comes from its own list first, then from the list of its kind, then from
//! the list for all; in one group the list that started last wins.
//!
//! Many roles hold `sales.view` and must not see a price (the driver, the warehouse, quality), so
//! prices need `sales.manage`, and only the sales office (`sales.approve`) writes a list. The
//! discount limit of a list needs `workspace.manage`: who approves must not move the limit.

use std::collections::HashSet;

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, post},
};
use chrono::{NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    customers::{KINDS, MANAGE_PERMISSION, OFFICE_PERMISSION, own_only, require_customer},
    error::{ApiJson, ApiQuery, ApiResult, FieldIssue, MergePatch},
    library::{created_response, issue, name_cursor, not_found, paging, workspace},
    pagination::{ListParams, Page},
    trade_master::{amount, audit, constraint_error, done, patched, text},
};

/// Most lines in one list.
const MAX_ITEMS: usize = 2000;

/// The price of a product from a quantity up.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct PriceListItem {
    /// Finished product.
    pub product_id: Uuid,
    /// Smallest number of packages for this price; 1 or more.
    #[serde(default = "one")]
    pub min_quantity: i32,
    /// Price of one package; zero or more.
    pub unit_price: f64,
}

fn one() -> i32 {
    1
}

/// A price list without its lines.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct PriceList {
    /// Identifier.
    pub id: Uuid,
    /// Code, unique in the workspace.
    pub code: String,
    /// Name.
    pub name: String,
    /// The only customer of the list.
    pub customer_id: Option<Uuid>,
    /// The only kind of customer of the list.
    pub customer_kind: Option<String>,
    /// ISO currency.
    pub currency: String,
    /// First day.
    pub valid_from: NaiveDate,
    /// Last day.
    pub valid_until: Option<NaiveDate>,
    /// Largest discount in percent that needs no approval.
    pub max_discount_pct: f64,
    /// A list that is not used gets `false`.
    pub active: bool,
    /// Version (`ETag`).
    pub version: i64,
}

/// A price list with its lines.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct PriceListDetail {
    /// The list.
    #[serde(flatten)]
    pub list: PriceList,
    /// Lines by product and quantity.
    pub items: Vec<PriceListItem>,
}

/// Body of a new price list.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewPriceList {
    /// 1 to 50 characters.
    pub code: String,
    /// 1 to 200 characters.
    pub name: String,
    /// For one customer. Do not give `customer_kind` too.
    pub customer_id: Option<Uuid>,
    /// `dealer`, `distributor`, `bar`, `restaurant`, `hotel`, `market` or `event`. Without a
    /// customer and a kind the list is for all.
    pub customer_kind: Option<String>,
    /// Three capital letters.
    pub currency: String,
    /// First day.
    pub valid_from: NaiveDate,
    /// Last day.
    pub valid_until: Option<NaiveDate>,
    /// 0 to 100. Default 0: each discount needs an approval. Another value, or a change of it,
    /// needs `workspace.manage`.
    #[serde(default)]
    pub max_discount_pct: f64,
    /// Default `true`.
    #[serde(default = "yes")]
    pub active: bool,
    /// At most 2000 lines. An update replaces all lines.
    #[serde(default)]
    pub items: Vec<PriceListItem>,
}

fn yes() -> bool {
    true
}

const FIELDS: &[&str] = &[
    "code",
    "name",
    "customer_id",
    "customer_kind",
    "currency",
    "valid_from",
    "valid_until",
    "max_discount_pct",
    "active",
    "items",
];

/// The price that a customer pays for a product.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct CustomerPrice {
    /// Finished product.
    pub product_id: Uuid,
    /// Name of the product.
    pub product_name: String,
    /// The list that gives the price.
    pub price_list_id: Uuid,
    /// Quantity step of the price.
    pub min_quantity: i32,
    /// Price of one package.
    pub unit_price: f64,
    /// ISO currency.
    pub currency: String,
    /// Largest discount in percent that needs no approval.
    pub max_discount_pct: f64,
}

/// Filter of the price lists.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct PriceListFilter {
    /// Text in the code or the name (case blind).
    pub q: Option<String>,
    /// Only the lists of this customer.
    pub customer_id: Option<Uuid>,
    /// Only the lists of this kind of customer.
    pub customer_kind: Option<String>,
    /// Only active or only inactive lists.
    pub active: Option<bool>,
}

/// What the customer buys and when.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct PriceQuery {
    /// Only this product.
    pub product_id: Option<Uuid>,
    /// Number of packages, default 1.
    pub quantity: Option<i32>,
    /// Day of the price, default today (UTC).
    pub on: Option<NaiveDate>,
}

/// The lists that a customer `c` can buy from on day `$2`, with their lines.
const VALID_ITEMS: &str = "JOIN price_lists l ON l.customer_id = c.id OR l.customer_kind = c.kind \
         OR (l.customer_id IS NULL AND l.customer_kind IS NULL) \
     JOIN price_list_items i ON i.price_list_id = l.id \
     WHERE c.id = $1 AND l.deleted_at IS NULL AND l.active AND l.valid_from <= $2 \
         AND (l.valid_until IS NULL OR l.valid_until >= $2)";
/// The first row is the price: own list, list of the kind, list for all; then the newest list and
/// the highest quantity step.
const PRIORITY: &str = "l.customer_id IS NULL, l.customer_kind IS NULL, l.valid_from DESC, \
     l.id DESC, i.min_quantity DESC";
/// Sets the discount limit of a list. Not the approve right: a seller who also approves could
/// raise the limit and skip the approval of an own order.
const LIMIT_PERMISSION: &str = "workspace.manage";

const COLUMNS: &str = "l.id, l.code, l.name, l.customer_id, l.customer_kind, \
     l.currency::text AS currency, l.valid_from, l.valid_until, \
     l.max_discount_pct::float8 AS max_discount_pct, l.active, l.version";
/// Field sales does not see the list of another person's customer. `$1` is [`own_only`].
const VISIBLE: &str = "l.deleted_at IS NULL AND ($1::uuid IS NULL OR l.customer_id IS NULL \
     OR EXISTS (SELECT 1 FROM customers c WHERE c.id = l.customer_id AND c.sales_rep_id = $1))";

fn check_list(body: &NewPriceList) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/code", &body.code, 50);
    text(&mut issues, "/name", &body.name, 200);
    if body
        .customer_kind
        .as_deref()
        .is_some_and(|k| !KINDS.contains(&k) || body.customer_id.is_some())
    {
        issues.push(FieldIssue::new("/customer_kind", "invalid_value"));
    }
    if body.currency.len() != 3 || !body.currency.bytes().all(|b| b.is_ascii_uppercase()) {
        issues.push(FieldIssue::new("/currency", "invalid_value"));
    }
    if body.valid_until.is_some_and(|d| d < body.valid_from) {
        issues.push(FieldIssue::new("/valid_until", "invalid_value"));
    }
    if !(0.0..=100.0).contains(&body.max_discount_pct) {
        issues.push(FieldIssue::new("/max_discount_pct", "out_of_range"));
    }
    if body.items.len() > MAX_ITEMS {
        issues.push(FieldIssue::new("/items", "too_many"));
    }
    let mut seen = HashSet::new();
    for (i, item) in body.items.iter().enumerate() {
        amount(
            &mut issues,
            &format!("/items/{i}/unit_price"),
            item.unit_price,
        );
        let step = format!("/items/{i}/min_quantity");
        if item.min_quantity < 1 {
            issues.push(FieldIssue::new(step, "out_of_range"));
        } else if !seen.insert((item.product_id, item.min_quantity)) {
            issues.push(FieldIssue::new(step, "duplicate"));
        }
    }
    done(issues)
}

async fn price_list(
    tx: &mut PgConnection,
    id: Uuid,
    own: Option<Uuid>,
    lock: bool,
) -> ApiResult<PriceListDetail> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {COLUMNS} FROM price_lists l WHERE {VISIBLE} AND l.id = $2{}",
        if lock { " FOR UPDATE" } else { "" }
    ));
    let list: PriceList = sqlx::query_as(sql)
        .bind(own)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    let items = sqlx::query_as(
        "SELECT i.product_id, i.min_quantity, i.unit_price::float8 AS unit_price \
         FROM price_list_items i JOIN finished_products p ON p.id = i.product_id \
         WHERE i.price_list_id = $1 ORDER BY lower(p.name), p.id, i.min_quantity",
    )
    .bind(id)
    .fetch_all(tx)
    .await?;
    Ok(PriceListDetail { list, items })
}

/// Checks that the customer and the products are in the workspace.
async fn check_references(tx: &mut PgConnection, body: &NewPriceList) -> ApiResult<()> {
    if let Some(customer) = body.customer_id {
        let found: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM customers WHERE id = $1 AND deleted_at IS NULL)",
        )
        .bind(customer)
        .fetch_one(&mut *tx)
        .await?;
        if !found {
            return Err(issue("/customer_id", "reference_not_found"));
        }
    }
    let ids: Vec<Uuid> = body.items.iter().map(|i| i.product_id).collect();
    let known: HashSet<Uuid> = sqlx::query_scalar(
        "SELECT id FROM finished_products WHERE id = ANY($1) AND deleted_at IS NULL",
    )
    .bind(&ids)
    .fetch_all(tx)
    .await?
    .into_iter()
    .collect();
    match ids.iter().position(|id| !known.contains(id)) {
        Some(i) => Err(issue(
            &format!("/items/{i}/product_id"),
            "reference_not_found",
        )),
        None => Ok(()),
    }
}

async fn set_items(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    list: Uuid,
    items: &[PriceListItem],
) -> ApiResult<()> {
    sqlx::query("DELETE FROM price_list_items WHERE price_list_id = $1")
        .bind(list)
        .execute(&mut *tx)
        .await?;
    let ids: Vec<Uuid> = items.iter().map(|_| Uuid::now_v7()).collect();
    let products: Vec<Uuid> = items.iter().map(|i| i.product_id).collect();
    let steps: Vec<i32> = items.iter().map(|i| i.min_quantity).collect();
    let prices: Vec<f64> = items.iter().map(|i| i.unit_price).collect();
    sqlx::query(
        "INSERT INTO price_list_items (id, workspace_id, price_list_id, product_id, \
             min_quantity, unit_price, created_by) \
         SELECT i.id, $1, $2, i.product, i.step, i.price, $3 \
         FROM unnest($4::uuid[], $5::uuid[], $6::int4[], $7::float8[]) \
             AS i(id, product, step, price)",
    )
    .bind(ws)
    .bind(list)
    .bind(user)
    .bind(ids)
    .bind(products)
    .bind(steps)
    .bind(prices)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

type PgQuery<'q> = sqlx::query::Query<'q, sqlx::Postgres, sqlx::postgres::PgArguments>;

/// The writable columns, bound in the order `$2`..`$10` of the insert and the update.
fn bind_list<'q>(query: PgQuery<'q>, b: &'q NewPriceList) -> PgQuery<'q> {
    query
        .bind(b.code.trim())
        .bind(b.name.trim())
        .bind(b.customer_id)
        .bind(&b.customer_kind)
        .bind(&b.currency)
        .bind(b.valid_from)
        .bind(b.valid_until)
        .bind(b.max_discount_pct)
        .bind(b.active)
}

fn list_example() -> Value {
    json!({
        "id": "0192f1c07a3b7000800000000000000a", "code": "BAR-2027", "name": "Bars 2027",
        "customer_id": null, "customer_kind": "bar", "currency": "GBP",
        "valid_from": "2027-01-01", "valid_until": "2027-12-31", "max_discount_pct": 5.0,
        "active": true, "version": 1
    })
}

fn detail_example() -> Value {
    let mut list = list_example();
    list["items"] = json!([
        {"product_id": "0192f1c07a3b7000800000000000000b", "min_quantity": 1, "unit_price": 95.0},
        {"product_id": "0192f1c07a3b7000800000000000000b", "min_quantity": 10, "unit_price": 90.0}
    ]);
    list
}

fn price_example() -> Value {
    json!({
        "product_id": "0192f1c07a3b7000800000000000000b", "product_name": "House IPA 30 l keg",
        "price_list_id": "0192f1c07a3b7000800000000000000a", "min_quantity": 10,
        "unit_price": 90.0, "currency": "GBP", "max_discount_pct": 5.0
    })
}

/// The list price of one order line.
#[derive(Debug, Clone, FromRow)]
pub(crate) struct LinePrice {
    pub(crate) price_list_id: Uuid,
    pub(crate) unit_price: f64,
    pub(crate) currency: String,
    pub(crate) max_discount_pct: f64,
}

/// The price of a customer today for each product and quantity, in the order of `lines`; `None`
/// without a valid price.
pub(crate) async fn line_prices(
    tx: &mut PgConnection,
    customer: Uuid,
    lines: &[(Uuid, i32)],
) -> ApiResult<Vec<Option<LinePrice>>> {
    let sql = format!(
        "SELECT l.id AS price_list_id, i.unit_price::float8 AS unit_price, \
             l.currency::text AS currency, l.max_discount_pct::float8 AS max_discount_pct \
         FROM customers c {VALID_ITEMS} AND i.product_id = $3 AND i.min_quantity <= $4 \
         ORDER BY {PRIORITY} LIMIT 1"
    );
    let today = Utc::now().date_naive();
    let mut prices = Vec::with_capacity(lines.len());
    for (product, quantity) in lines {
        prices.push(
            sqlx::query_as(sqlx::AssertSqlSafe(sql.clone()))
                .bind(customer)
                .bind(today)
                .bind(product)
                .bind(quantity)
                .fetch_optional(&mut *tx)
                .await?,
        );
    }
    Ok(prices)
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/price-lists",
    tag = "trade",
    operation_id = "pricelist_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        PriceListFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`name` (default) or `-name`")
    ),
    responses((status = 200, description = "A page of price lists without lines",
        body = Page<PriceList>,
        example = json!({"items": [list_example()], "next_cursor": null})))
)]
pub async fn pricelist_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<PriceListFilter>,
) -> ApiResult<Json<Page<PriceList>>> {
    ctx.require(MANAGE_PERMISSION)?;
    if filter
        .customer_kind
        .as_deref()
        .is_some_and(|k| !KINDS.contains(&k))
    {
        return Err(issue("customer_kind", "invalid_value"));
    }
    let paging = paging(&params, &["name"], "name")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {COLUMNS} FROM price_lists l WHERE {VISIBLE} \
           AND ($2::text IS NULL OR strpos(lower(l.code || ' ' || l.name), lower($2)) > 0) \
           AND ($3::uuid IS NULL OR l.customer_id = $3) \
           AND ($4::text IS NULL OR l.customer_kind = $4) \
           AND ($5::boolean IS NULL OR l.active = $5) \
           AND ($6::text IS NULL OR (l.name, l.id) {cmp} ($6, $7)) \
         ORDER BY l.name {dir}, l.id {dir} LIMIT $8"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<PriceList> = sqlx::query_as(sql)
        .bind(own_only(&ctx))
        .bind(filter.q.as_deref())
        .bind(filter.customer_id)
        .bind(filter.customer_kind.as_deref())
        .bind(filter.active)
        .bind(paging.key.as_deref())
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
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
    path = "/v1/workspaces/{workspace_id}/trade/price-lists",
    tag = "trade",
    operation_id = "pricelist_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewPriceList,
    responses((status = 201, description = "The price list", body = PriceListDetail,
        example = json!(detail_example())))
)]
pub async fn pricelist_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewPriceList>,
) -> ApiResult<Response> {
    ctx.require(OFFICE_PERMISSION)?;
    if body.max_discount_pct > 0.0 {
        ctx.require(LIMIT_PERMISSION)?;
    }
    let ws = workspace(&ctx)?;
    check_list(&body)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    check_references(&mut tx, &body).await?;
    let insert = sqlx::query(
        "INSERT INTO price_lists (id, code, name, customer_id, customer_kind, currency, \
             valid_from, valid_until, max_discount_pct, active, workspace_id, created_by, \
             updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::float8, $10, $11, $12, $12)",
    )
    .bind(id);
    bind_list(insert, &body)
        .bind(ws)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    set_items(&mut tx, ws, user, id, &body.items).await?;
    let row = price_list(&mut tx, id, None, false).await?;
    audit(&mut tx, &ctx, ws, "price_list", id, None, &row).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/price-lists/{id}"),
        row.list.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/price-lists/{id}",
    tag = "trade",
    operation_id = "pricelist_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Price list")
    ),
    responses(
        (status = 200, description = "The price list", body = PriceListDetail,
            example = json!(detail_example())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn pricelist_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = price_list(&mut tx, id, own_only(&ctx), false).await?;
    Ok(concurrency::conditional_get(
        &headers,
        row.list.version,
        &row,
    ))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/price-lists/{id}",
    tag = "trade",
    operation_id = "pricelist_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Price list")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated price list", body = PriceListDetail,
        example = json!(detail_example())))
)]
pub async fn pricelist_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(OFFICE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = price_list(&mut tx, id, None, true).await?;
    // An update can replace all lines, so a stale copy must not win.
    check_if_match(
        Concurrency::Optimistic,
        &headers,
        before.list.version,
        || json!(before),
    )?;
    let body: NewPriceList = patched(&before, FIELDS, &patch)?;
    if (body.max_discount_pct - before.list.max_discount_pct).abs() > f64::EPSILON {
        ctx.require(LIMIT_PERMISSION)?;
    }
    check_list(&body)?;
    check_references(&mut tx, &body).await?;
    let update = sqlx::query(
        "UPDATE price_lists SET code = $2, name = $3, customer_id = $4, customer_kind = $5, \
             currency = $6, valid_from = $7, valid_until = $8, max_discount_pct = $9::float8, \
             active = $10, updated_by = $11 WHERE id = $1",
    )
    .bind(id);
    bind_list(update, &body)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    if patch.get("items").is_some() {
        set_items(&mut tx, ws, user, id, &body.items).await?;
    }
    let row = price_list(&mut tx, id, None, false).await?;
    audit(&mut tx, &ctx, ws, "price_list", id, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.list.version,
        &row,
    ))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/customers/{id}/prices",
    tag = "trade",
    operation_id = "customerprice_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer"),
        PriceQuery
    ),
    responses((status = 200,
        description = "The price of each product for the customer, day and quantity. A product \
            without a valid price is not in the answer",
        body = Vec<CustomerPrice>, example = json!([price_example()])))
)]
pub async fn customerprice_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(query): ApiQuery<PriceQuery>,
) -> ApiResult<Json<Vec<CustomerPrice>>> {
    ctx.require(MANAGE_PERMISSION)?;
    let quantity = query.quantity.unwrap_or(1);
    if quantity < 1 {
        return Err(issue("quantity", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    require_customer(&mut tx, &ctx, id).await?;
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT prices.*, p.name AS product_name FROM (SELECT DISTINCT ON (i.product_id) \
                 i.product_id, l.id AS price_list_id, i.min_quantity, \
                 i.unit_price::float8 AS unit_price, l.currency::text AS currency, \
                 l.max_discount_pct::float8 AS max_discount_pct \
             FROM customers c {VALID_ITEMS} AND i.min_quantity <= $3 \
                 AND ($4::uuid IS NULL OR i.product_id = $4) \
             ORDER BY i.product_id, {PRIORITY}) prices \
         JOIN finished_products p ON p.id = prices.product_id \
         WHERE p.deleted_at IS NULL AND p.active ORDER BY lower(p.name), p.id"
    ));
    let rows = sqlx::query_as(sql)
        .bind(id)
        .bind(query.on.unwrap_or_else(|| Utc::now().date_naive()))
        .bind(quantity)
        .bind(query.product_id)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(rows))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new().route(&format!("{WS}/price-lists"), post(pricelist_create)),
    );
    let others = Router::new()
        .route(&format!("{WS}/price-lists"), get(pricelist_list))
        .route(
            &format!("{WS}/price-lists/{{id}}"),
            get(pricelist_get).patch(pricelist_update),
        )
        .route(
            &format!("{WS}/customers/{{id}}/prices"),
            get(customerprice_list),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ};

    /// The update errors and the missing `If-Match`.
    const STRICT_UPDATE: &[ErrorCode] = &[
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

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("pricelist_list", Some(super::MANAGE_PERMISSION), None, READ),
        file_op(
            "pricelist_create",
            Some(super::OFFICE_PERMISSION),
            None,
            CREATE,
        ),
        file_op("pricelist_get", Some(super::MANAGE_PERMISSION), None, READ),
        file_op(
            "pricelist_update",
            Some(super::OFFICE_PERMISSION),
            Some(Concurrency::Optimistic),
            STRICT_UPDATE,
        ),
        file_op(
            "customerprice_list",
            Some(super::MANAGE_PERMISSION),
            None,
            READ,
        ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        pricelist_list,
        pricelist_create,
        pricelist_get,
        pricelist_update,
        customerprice_list
    ),
    components(schemas(PriceList, PriceListDetail, PriceListItem, NewPriceList, CustomerPrice))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "price_lists",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
