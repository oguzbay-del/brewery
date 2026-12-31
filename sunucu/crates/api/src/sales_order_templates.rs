//! Frequent orders of a customer (PS7, #2269, migration 0301, rule SAT-07). A template holds
//! products and quantities and no price: an order from it takes the list prices of the day.
//! A template that is not used gets `active: false`.

use std::collections::HashSet;

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, patch, post},
};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    customers::{MANAGE_PERMISSION, audit_masked, own_only, require_customer, require_manage},
    error::{ApiJson, ApiResult, FieldIssue, MergePatch},
    library::{issue, not_found, sqlstate, workspace},
    recipe_org::conflict,
    sales_orders::{
        NewSalesOrder, NewSalesOrderLine, SalesOrder, SalesOrderCopy, insert_order, order_created,
        order_example,
    },
    trade_master::{constraint_error, done, patched, text},
};

const MAX_LINES: usize = 200;

/// A product of a template.
#[derive(Debug, Clone, Serialize, Deserialize, FromRow, ToSchema)]
pub struct OrderTemplateLine {
    /// Finished product.
    pub product_id: Uuid,
    /// 1 to 1,000,000 packages.
    pub quantity: i32,
    /// Tax rate in percent, 0 to 100.
    #[serde(default)]
    pub tax_rate: f64,
}

/// A frequent order of a customer.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct OrderTemplate {
    /// Identifier.
    pub id: Uuid,
    /// Customer.
    pub customer_id: Uuid,
    /// Name, unique in the active templates of the customer.
    pub name: String,
    /// A template that is not used gets `false`.
    pub active: bool,
    /// Version (`ETag`).
    pub version: i64,
    /// Products.
    #[sqlx(skip)]
    pub lines: Vec<OrderTemplateLine>,
}

/// Body of a new template.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewOrderTemplate {
    /// 1 to 200 characters.
    pub name: String,
    /// Default `true`.
    #[serde(default = "yes")]
    pub active: bool,
    /// 1 to 200 lines. An update replaces all lines.
    pub lines: Vec<OrderTemplateLine>,
}

fn yes() -> bool {
    true
}

async fn lines_of(tx: &mut PgConnection, templates: &mut [OrderTemplate]) -> ApiResult<()> {
    #[derive(FromRow)]
    struct Row {
        template_id: Uuid,
        #[sqlx(flatten)]
        line: OrderTemplateLine,
    }
    let ids: Vec<Uuid> = templates.iter().map(|t| t.id).collect();
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT template_id, product_id, quantity, tax_rate::float8 AS tax_rate \
         FROM sales_order_template_lines WHERE template_id = ANY($1) ORDER BY line_no",
    )
    .bind(&ids)
    .fetch_all(tx)
    .await?;
    for row in rows {
        if let Some(t) = templates.iter_mut().find(|t| t.id == row.template_id) {
            t.lines.push(row.line);
        }
    }
    Ok(())
}

async fn template(
    tx: &mut PgConnection,
    own: Option<Uuid>,
    id: Uuid,
    lock: bool,
) -> ApiResult<OrderTemplate> {
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT t.id, t.customer_id, t.name, t.active, t.version FROM sales_order_templates t \
         JOIN customers c ON c.id = t.customer_id WHERE t.id = $1 AND t.deleted_at IS NULL \
           AND ($2::uuid IS NULL OR c.sales_rep_id = $2){}",
        if lock { " FOR UPDATE OF t" } else { "" }
    ));
    let mut row: OrderTemplate = sqlx::query_as(sql)
        .bind(id)
        .bind(own)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    lines_of(tx, std::slice::from_mut(&mut row)).await?;
    Ok(row)
}

async fn check_template(tx: &mut PgConnection, body: &NewOrderTemplate) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/name", &body.name, 200);
    if body.lines.is_empty() || body.lines.len() > MAX_LINES {
        issues.push(FieldIssue::new("/lines", "out_of_range"));
    }
    for (i, l) in body.lines.iter().take(MAX_LINES).enumerate() {
        if !(1..=1_000_000).contains(&l.quantity) {
            issues.push(FieldIssue::new(
                format!("/lines/{i}/quantity"),
                "out_of_range",
            ));
        }
        if !(0.0..=100.0).contains(&l.tax_rate) {
            issues.push(FieldIssue::new(
                format!("/lines/{i}/tax_rate"),
                "out_of_range",
            ));
        }
    }
    done(issues)?;
    let ids: Vec<Uuid> = body.lines.iter().map(|l| l.product_id).collect();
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
            &format!("/lines/{i}/product_id"),
            "reference_not_found",
        )),
        None => Ok(()),
    }
}

async fn set_lines(
    tx: &mut PgConnection,
    (ws, user, id): (Uuid, Uuid, Uuid),
    lines: &[OrderTemplateLine],
) -> ApiResult<()> {
    sqlx::query("DELETE FROM sales_order_template_lines WHERE template_id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    for (i, l) in lines.iter().enumerate() {
        sqlx::query(
            "INSERT INTO sales_order_template_lines (id, workspace_id, template_id, line_no, \
                 product_id, quantity, tax_rate, created_by) \
             VALUES ($1, $2, $3, $4, $5, $6, $7::float8, $8)",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(id)
        .bind(i32::try_from(i + 1).unwrap_or(i32::MAX))
        .bind(l.product_id)
        .bind(l.quantity)
        .bind(l.tax_rate)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    Ok(())
}

fn template_constraint(e: sqlx::Error) -> crate::error::ApiError {
    if sqlstate(&e).as_deref() == Some("23505") {
        conflict("/name", "duplicate")
    } else {
        constraint_error(e)
    }
}

async fn audit_template(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    before: Option<&OrderTemplate>,
    after: &OrderTemplate,
) -> ApiResult<()> {
    let kind = ("sales_order_template", &["name"][..]);
    audit_masked(tx, ctx, (ws, after.id), kind, before, after).await
}

fn template_example() -> Value {
    json!({
        "id": "0192f1c07a3b70008000000000000011",
        "customer_id": "0192f1c07a3b7000800000000000000b", "name": "Weekly kegs",
        "active": true, "version": 1,
        "lines": [{"product_id": "0192f1c07a3b7000800000000000000f", "quantity": 10,
                   "tax_rate": 20.0}]
    })
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/customers/{id}/order-templates",
    tag = "trade",
    operation_id = "ordertemplate_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer")
    ),
    responses((status = 200, description = "Up to 200 templates, active ones first",
        body = Vec<OrderTemplate>, example = json!([template_example()])))
)]
pub async fn ordertemplate_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Vec<OrderTemplate>>> {
    require_manage(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    require_customer(&mut tx, &ctx, id).await?;
    let mut rows: Vec<OrderTemplate> = sqlx::query_as(
        "SELECT id, customer_id, name, active, version FROM sales_order_templates \
         WHERE customer_id = $1 AND deleted_at IS NULL \
         ORDER BY active DESC, lower(name), id LIMIT 200",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    lines_of(&mut tx, &mut rows).await?;
    Ok(Json(rows))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/customers/{id}/order-templates",
    tag = "trade",
    operation_id = "ordertemplate_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Customer")
    ),
    request_body = NewOrderTemplate,
    responses((status = 201, description = "The template", body = OrderTemplate,
        example = json!(template_example())))
)]
pub async fn ordertemplate_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, customer)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewOrderTemplate>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    let (id, user) = (Uuid::now_v7(), ctx.identity.user_id);
    let mut tx = ctx.begin(&state.db).await?;
    require_customer(&mut tx, &ctx, customer).await?;
    check_template(&mut tx, &body).await?;
    sqlx::query(
        "INSERT INTO sales_order_templates (id, workspace_id, customer_id, name, active, \
             created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $6)",
    )
    .bind(id)
    .bind(ws)
    .bind(customer)
    .bind(body.name.trim())
    .bind(body.active)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(template_constraint)?;
    set_lines(&mut tx, (ws, user, id), &body.lines).await?;
    let row = template(&mut tx, None, id, false).await?;
    audit_template(&mut tx, &ctx, ws, None, &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::CREATED,
        row.version,
        &row,
    ))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/order-templates/{id}",
    tag = "trade",
    operation_id = "ordertemplate_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Template")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The changed template", body = OrderTemplate,
        example = json!(template_example())))
)]
pub async fn ordertemplate_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = template(&mut tx, own_only(&ctx), id, true).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    let body: NewOrderTemplate = patched(&before, &["name", "active", "lines"], &patch)?;
    check_template(&mut tx, &body).await?;
    sqlx::query(
        "UPDATE sales_order_templates SET name = $2, active = $3, updated_by = $4 WHERE id = $1",
    )
    .bind(id)
    .bind(body.name.trim())
    .bind(body.active)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(template_constraint)?;
    if patch.get("lines").is_some() {
        set_lines(&mut tx, (ws, user, id), &body.lines).await?;
    }
    let row = template(&mut tx, None, id, false).await?;
    audit_template(&mut tx, &ctx, ws, Some(&before), &row).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/order-templates/{id}/orders",
    tag = "trade",
    operation_id = "ordertemplate_order",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Active template")
    ),
    request_body = SalesOrderCopy,
    responses((status = 201, description = "A new draft with the list prices of today",
        body = SalesOrder, example = json!(order_example())))
)]
pub async fn ordertemplate_order(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(copy): ApiJson<SalesOrderCopy>,
) -> ApiResult<Response> {
    require_manage(&ctx)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let source = template(&mut tx, own_only(&ctx), id, false).await?;
    if !source.active {
        return Err(conflict("/id", "not_active"));
    }
    let body = NewSalesOrder {
        customer_id: source.customer_id,
        delivery_point_id: copy.delivery_point_id,
        requested_date: copy.requested_date,
        currency: None,
        on_shortage: "refuse".to_owned(),
        notes: None,
        lines: source
            .lines
            .iter()
            .map(|l| NewSalesOrderLine {
                product_id: l.product_id,
                quantity: l.quantity,
                kind: "sale".to_owned(),
                free_reason: None,
                unit_price: None,
                discount_pct: 0.0,
                tax_rate: l.tax_rate,
            })
            .collect(),
    };
    let row = insert_order(&mut tx, &ctx, ws, &body).await?;
    tx.commit().await?;
    Ok(order_created(ws, &row))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(
                &format!("{WS}/customers/{{id}}/order-templates"),
                post(ordertemplate_create),
            )
            .route(
                &format!("{WS}/order-templates/{{id}}/orders"),
                post(ordertemplate_order),
            ),
    );
    let others = Router::new()
        .route(
            &format!("{WS}/customers/{{id}}/order-templates"),
            get(ordertemplate_list),
        )
        .route(
            &format!("{WS}/order-templates/{{id}}"),
            patch(ordertemplate_update),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ, STEP};

    const MANAGE: Option<&str> = Some(super::MANAGE_PERMISSION);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("ordertemplate_list", MANAGE, None, READ),
        file_op("ordertemplate_create", MANAGE, None, CREATE),
        file_op(
            "ordertemplate_update",
            MANAGE,
            Some(Concurrency::Optimistic),
            STEP,
        ),
        file_op("ordertemplate_order", MANAGE, None, CREATE),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        ordertemplate_list,
        ordertemplate_create,
        ordertemplate_update,
        ordertemplate_order
    ),
    components(schemas(OrderTemplate, OrderTemplateLine, NewOrderTemplate))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "sales_order_templates",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
