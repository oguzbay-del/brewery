//! The sales and delivery reports (PS10, #2272, scope v2 section 2.13 i): sales by customer,
//! product or sales person, order fulfilment, on time in full, reasons of a refusal, and customers
//! that do not order any more. The kegs at the customers are in `keg_tracking.rs` (`keg-balances`).
//!
//! A sale is a package that arrived; the day is the day of the delivery in the time zone of the
//! workspace. Field sales gets only its own customers. Amounts are for the sales roles and for the
//! accounting; the other roles get packages and litres.

use axum::{Json, Router, extract::State, routing::get};
use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    AppState,
    accounting_export::EXPORT_PERMISSION,
    context::RequestContext,
    customers::{
        MANAGE_PERMISSION, OFFICE_PERMISSION, VIEW_PERMISSION, one_of, own_only, require_view,
    },
    error::{ApiQuery, ApiResult},
    library::{issue, workspace},
};

/// Rows of one report.
const MAX_ROWS: i64 = 1000;

/// Period of a report.
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct ReportPeriod {
    /// First day, in the time zone of the workspace.
    pub from: NaiveDate,
    /// Last day; at most 366 days after the first.
    pub to: NaiveDate,
    /// Only this customer.
    pub customer_id: Option<Uuid>,
}

impl ReportPeriod {
    fn check(&self) -> ApiResult<()> {
        if (0..=366).contains(&(self.to - self.from).num_days()) {
            Ok(())
        } else {
            Err(issue("to", "out_of_range"))
        }
    }
}

/// Groups of the sales report.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct SalesGroup {
    /// `customer` (default), `product` or `sales_rep`.
    pub group_by: Option<String>,
}

/// The sales of one customer, product or sales person in one currency.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct SalesReportRow {
    /// Customer, product or sales person; `null` for customers without a sales person.
    pub id: Option<Uuid>,
    /// Name.
    pub name: Option<String>,
    /// Packages that arrived, with free goods and samples.
    pub packages: i64,
    /// Litres.
    pub volume_l: f64,
    /// Amount before tax; `null` for a role that does not see amounts.
    pub net_amount: Option<f64>,
    /// Currency; `null` for a role that does not see amounts.
    pub currency: Option<String>,
}

/// The sales in a period.
#[derive(Debug, Serialize, ToSchema)]
pub struct SalesReport {
    /// `customer`, `product` or `sales_rep`.
    pub group_by: String,
    /// The rows, the most litres first; at most 1000.
    pub rows: Vec<SalesReportRow>,
}

/// Deliveries that were refused or not complete, by reason.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct RefusalReason {
    /// `refused`, `customer_closed`, `not_visited`, `damaged`, `wrong_goods` or `other`.
    pub reason_code: String,
    /// Deliveries.
    pub deliveries: i64,
}

/// How the orders of a period were delivered.
#[derive(Debug, Serialize, ToSchema)]
pub struct DeliveryReport {
    /// Approved orders with a requested day in the period that is not after today.
    pub orders: i64,
    /// Packages that were ordered.
    pub ordered_packages: i64,
    /// Packages that arrived.
    pub delivered_packages: i64,
    /// Delivered of ordered packages in percent; `null` without orders.
    pub fulfilment_pct: Option<f64>,
    /// Orders that arrived complete and not later than the requested day.
    pub on_time_in_full: i64,
    /// Those orders in percent; `null` without orders.
    pub on_time_in_full_pct: Option<f64>,
    /// Reasons of the deliveries in the period that were refused or not complete.
    pub reasons: Vec<RefusalReason>,
}

/// Filter of the customers that do not order.
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct DormantFilter {
    /// Days without an order, 1 to 3650. Default 60.
    pub days: Option<i32>,
}

/// A customer that did not order for a long time.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct DormantCustomer {
    /// Customer.
    pub customer_id: Uuid,
    /// Name.
    pub customer_name: String,
    /// Sales person.
    pub sales_rep_id: Option<Uuid>,
    /// Day of the last order; `null` when there is none.
    pub last_order_on: Option<NaiveDate>,
    /// Days since then.
    pub days: Option<i32>,
}

fn sees_amounts(ctx: &RequestContext) -> bool {
    [OFFICE_PERMISSION, MANAGE_PERMISSION, EXPORT_PERMISSION]
        .iter()
        .any(|p| ctx.has_permission(p))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/reports/sales",
    tag = "trade",
    operation_id = "salesreport_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"), ReportPeriod, SalesGroup),
    responses((status = 200, description = "Packages, litres and amounts that arrived in the \
        period", body = SalesReport, example = json!({"group_by": "customer", "rows": [{
            "id": "0192f1c07a3b7000800000000000000c", "name": "The Example", "packages": 10,
            "volume_l": 300.0, "net_amount": 902.5, "currency": "GBP"}]})))
)]
pub async fn salesreport_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(period): ApiQuery<ReportPeriod>,
    ApiQuery(group): ApiQuery<SalesGroup>,
) -> ApiResult<Json<SalesReport>> {
    require_view(&ctx)?;
    period.check()?;
    one_of(
        "group_by",
        group.group_by.as_deref(),
        &["customer", "product", "sales_rep"],
    )?;
    let group_by = group.group_by.unwrap_or_else(|| "customer".to_owned());
    let (id, name) = match group_by.as_str() {
        "product" => ("p.id", "p.name"),
        "sales_rep" => ("c.sales_rep_id", "u.display_name"),
        _ => ("c.id", "coalesce(c.trade_name, c.legal_name)"),
    };
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {id} AS id, {name} AS name, sum(x.delivered_quantity)::int8 AS packages, \
             sum(x.delivered_quantity * y.volume_l)::float8 AS volume_l, \
             CASE WHEN $6 THEN sum(round(x.delivered_quantity * l.unit_price \
                 * (100 - l.discount_pct) / 100, 4))::float8 END AS net_amount, \
             CASE WHEN $6 THEN o.currency::text END AS currency \
         FROM shipment_load_lines x \
         JOIN deliveries d ON d.stop_id = x.stop_id AND d.deleted_at IS NULL \
         JOIN sales_order_lines l ON l.id = x.order_line_id \
         JOIN sales_orders o ON o.id = l.order_id \
         JOIN customers c ON c.id = o.customer_id \
         JOIN finished_products p ON p.id = l.product_id \
         JOIN package_types y ON y.id = p.package_type_id \
         JOIN workspaces w ON w.id = x.workspace_id \
         LEFT JOIN users u ON u.id = c.sales_rep_id \
         WHERE w.id = $1 AND x.deleted_at IS NULL AND x.delivered_quantity > 0 \
           AND d.delivered_at >= $2::date::timestamp AT TIME ZONE w.time_zone \
           AND d.delivered_at < ($3::date + 1)::timestamp AT TIME ZONE w.time_zone \
           AND ($4::uuid IS NULL OR c.id = $4) AND ($5::uuid IS NULL OR c.sales_rep_id = $5) \
         GROUP BY 1, 2, CASE WHEN $6 THEN o.currency::text END \
         ORDER BY volume_l DESC, name, id, currency LIMIT $7"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows = sqlx::query_as(sql)
        .bind(workspace(&ctx)?)
        .bind(period.from)
        .bind(period.to)
        .bind(period.customer_id)
        .bind(own_only(&ctx))
        .bind(sees_amounts(&ctx))
        .bind(MAX_ROWS)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(SalesReport { group_by, rows }))
}

/// `part` of `whole` in percent with one decimal.
fn percent(part: i64, whole: i64) -> Option<f64> {
    let (part, whole) = (
        f64::from(i32::try_from(part).ok()?),
        f64::from(i32::try_from(whole).ok()?),
    );
    (whole > 0.0).then(|| (part * 1000.0 / whole).round() / 10.0)
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/reports/deliveries",
    tag = "trade",
    operation_id = "deliveryreport_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"), ReportPeriod),
    responses((status = 200, description = "Order fulfilment, on time in full and the reasons of \
        refused deliveries", body = DeliveryReport, example = json!({"orders": 8,
            "ordered_packages": 80, "delivered_packages": 76, "fulfilment_pct": 95.0,
            "on_time_in_full": 6, "on_time_in_full_pct": 75.0,
            "reasons": [{"reason_code": "customer_closed", "deliveries": 1}]})))
)]
pub async fn deliveryreport_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(period): ApiQuery<ReportPeriod>,
) -> ApiResult<Json<DeliveryReport>> {
    require_view(&ctx)?;
    period.check()?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let (orders, ordered, delivered, complete): (i64, i64, i64, i64) = sqlx::query_as(
        "SELECT count(*), coalesce(sum(q.ordered), 0)::int8, coalesce(sum(q.delivered), 0)::int8, \
             count(*) FILTER (WHERE q.ordered > 0 AND q.delivered = q.ordered \
                 AND q.last_day <= o.requested_date) \
         FROM sales_orders o JOIN workspaces w ON w.id = o.workspace_id \
         JOIN customers c ON c.id = o.customer_id \
         CROSS JOIN LATERAL (SELECT sum(l.quantity) AS ordered, \
                 sum(l.delivered_quantity) AS delivered, \
                 (SELECT max((d.delivered_at AT TIME ZONE w.time_zone)::date) \
                  FROM shipment_stops t JOIN deliveries d ON d.stop_id = t.id \
                  WHERE t.order_id = o.id AND d.outcome <> 'refused' AND d.deleted_at IS NULL) \
                     AS last_day \
             FROM sales_order_lines l WHERE l.order_id = o.id AND l.deleted_at IS NULL) q \
         WHERE w.id = $1 AND o.deleted_at IS NULL \
           AND o.status NOT IN ('draft', 'pending_approval', 'rejected', 'cancelled') \
           AND o.requested_date BETWEEN $2 AND least($3, (now() AT TIME ZONE w.time_zone)::date) \
           AND ($4::uuid IS NULL OR c.id = $4) AND ($5::uuid IS NULL OR c.sales_rep_id = $5)",
    )
    .bind(ws)
    .bind(period.from)
    .bind(period.to)
    .bind(period.customer_id)
    .bind(own_only(&ctx))
    .fetch_one(&mut *tx)
    .await?;
    let reasons = sqlx::query_as(
        "SELECT d.reason_code, count(*) AS deliveries FROM deliveries d \
         JOIN workspaces w ON w.id = d.workspace_id JOIN shipment_stops t ON t.id = d.stop_id \
         JOIN sales_orders o ON o.id = t.order_id JOIN customers c ON c.id = o.customer_id \
         WHERE w.id = $1 AND d.deleted_at IS NULL AND d.reason_code IS NOT NULL \
           AND d.delivered_at >= $2::date::timestamp AT TIME ZONE w.time_zone \
           AND d.delivered_at < ($3::date + 1)::timestamp AT TIME ZONE w.time_zone \
           AND ($4::uuid IS NULL OR c.id = $4) AND ($5::uuid IS NULL OR c.sales_rep_id = $5) \
         GROUP BY d.reason_code ORDER BY deliveries DESC, d.reason_code",
    )
    .bind(ws)
    .bind(period.from)
    .bind(period.to)
    .bind(period.customer_id)
    .bind(own_only(&ctx))
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(DeliveryReport {
        orders,
        ordered_packages: ordered,
        delivered_packages: delivered,
        fulfilment_pct: percent(delivered, ordered),
        on_time_in_full: complete,
        on_time_in_full_pct: percent(complete, orders),
        reasons,
    }))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/reports/dormant-customers",
    tag = "trade",
    operation_id = "dormantcustomer_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"), DormantFilter),
    responses((status = 200, description = "Active customers without an order for the given days, \
        the longest first; at most 1000", body = [DormantCustomer], example = json!([{
            "customer_id": "0192f1c07a3b7000800000000000000c", "customer_name": "The Example",
            "sales_rep_id": null, "last_order_on": "2026-10-01", "days": 92}])))
)]
pub async fn dormantcustomer_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(filter): ApiQuery<DormantFilter>,
) -> ApiResult<Json<Vec<DormantCustomer>>> {
    require_view(&ctx)?;
    let days = filter.days.unwrap_or(60);
    if !(1..=3650).contains(&days) {
        return Err(issue("days", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    // A customer card younger than the limit without an order is new, not dormant.
    let rows = sqlx::query_as(
        "SELECT c.id AS customer_id, coalesce(c.trade_name, c.legal_name) AS customer_name, \
             c.sales_rep_id, q.last_day AS last_order_on, t.today - q.last_day AS days \
         FROM customers c JOIN workspaces w ON w.id = c.workspace_id \
         CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE w.time_zone)::date AS today) t \
         CROSS JOIN LATERAL (SELECT max(o.order_date) AS last_day FROM sales_orders o \
             WHERE o.customer_id = c.id AND o.deleted_at IS NULL \
               AND o.status NOT IN ('draft', 'rejected', 'cancelled')) q \
         WHERE w.id = $1 AND c.deleted_at IS NULL AND c.status = 'active' \
           AND t.today - coalesce(q.last_day, (c.created_at AT TIME ZONE w.time_zone)::date) >= $2 \
           AND ($3::uuid IS NULL OR c.sales_rep_id = $3) \
         ORDER BY q.last_day NULLS FIRST, c.id LIMIT $4",
    )
    .bind(workspace(&ctx)?)
    .bind(days)
    .bind(own_only(&ctx))
    .bind(MAX_ROWS)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(rows))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade/reports";
    crate::authenticated(
        state,
        Router::new()
            .route(&format!("{WS}/sales"), get(salesreport_get))
            .route(&format!("{WS}/deliveries"), get(deliveryreport_get))
            .route(
                &format!("{WS}/dormant-customers"),
                get(dormantcustomer_list),
            ),
    )
}

mod spec {
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::READ;

    const VIEW: Option<&str> = Some(super::VIEW_PERMISSION);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("salesreport_get", VIEW, None, READ),
        file_op("deliveryreport_get", VIEW, None, READ),
        file_op("dormantcustomer_list", VIEW, None, READ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(salesreport_get, deliveryreport_get, dormantcustomer_list),
    components(schemas(SalesReport, DeliveryReport, DormantCustomer))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "trade_reports",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
