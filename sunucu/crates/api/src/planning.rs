//! Demand and production planning (PS13, #2277, scope v2 section 2.16, migration 0307).
//!
//! The plan is not stored. Each read makes it from the open sales orders, the standing weekly
//! orders, the minimum stock, the finished lots, the packaging orders and the open batches. A
//! person writes only the standing orders and the minimums, and accepts a brew suggestion. The
//! accepted suggestion makes a draft batch (stage `planned`); it starts nothing.
//!
//! A date that the data does not give is `null` with a reason, never a guess. The brew day comes
//! from the backward planning of the calendar: fermentation and conditioning of the recipe
//! version. Goods without a sure day (`undated_quantity`) are never promised.

use std::collections::HashMap;

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::{get, patch, post, put},
};
use chrono::{Datelike, Days, NaiveDate};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::{IntoParams, ToSchema};
use uuid::Uuid;

use crate::{
    AppState,
    batches::{Batch, NewBatch, batch_example, insert_batch},
    brew_day::{conditioning_days, fermentation_days},
    concurrency::{Concurrency, check_if_match, record_response},
    context::RequestContext,
    customers::{self, one_of, own_only},
    error::{ApiJson, ApiQuery, ApiResult, FieldIssue, MergePatch},
    library::{created_response, id_cursor, issue, not_found, paging, workspace},
    pagination::{ListParams, Page},
    planning_calc::{self as calc, Goods, Outcome},
    purchase_requests::{PurchaseRequest, request_created, request_example, request_for_batches},
    recipe_org::conflict,
    tank_plan,
    trade_master::{audit, constraint_error, done, optional, patched, require_any, text},
};

const VIEW_PERMISSION: &str = "planning.view";
const MANAGE_PERMISSION: &str = "planning.manage";
const DEFAULT_WEEKS: u32 = 8;
const MAX_WEEKS: u32 = 26;
const MAX_QUANTITY: i32 = 1_000_000;
/// Most products on one page of the board.
const MAX_BOARD: u32 = 50;
const MAX_ROWS: usize = 500;
const KINDS: &[&str] = &["open_order", "standing_order", "min_stock"];
/// Weeks of the sales history, and how many of them need a delivery before a mean is shown.
const HISTORY_WEEKS: i32 = 12;
const HISTORY_MIN: i64 = 8;

// --- representations ---------------------------------------------------------------------

/// A week of the plan of a product.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct PlanWeek {
    /// Monday.
    pub week_start: NaiveDate,
    /// Packages that open sales orders need in the week. An order whose day is past counts today.
    pub order_quantity: i64,
    /// Packages that standing weekly orders need, without what the customer ordered already.
    pub standing_quantity: i64,
    /// Packages that the plan fills in the week.
    pub supply_quantity: i64,
    /// Packages that are left at the end of the week.
    pub free_quantity: i64,
    /// Packages that the demands up to the end of the week still miss.
    pub missing_quantity: i64,
    /// Packages that can be promised for the last day of the week. Later demands keep theirs.
    pub promisable_quantity: i64,
    /// The packages that are left are fewer than the minimum stock.
    pub below_minimum: bool,
}

/// The weekly plan of a product.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct PlanProduct {
    /// Finished product.
    pub product_id: Uuid,
    /// Code of the product.
    pub product_code: String,
    /// Name of the product.
    pub product_name: String,
    /// Minimum stock in packages; 0 for no target.
    pub min_quantity: i64,
    /// Packages that can be sold today.
    pub sellable_quantity: i64,
    /// Packages in quarantine or in a batch or filling without a sure day. The weeks do not count
    /// them.
    pub undated_quantity: i64,
    /// Volume in open batches of the recipe that is not assigned to a package, L. The recipe has
    /// more than one product, so the plan does not count it.
    pub unassigned_volume_l: f64,
    /// The weeks, from the current one.
    pub weeks: Vec<PlanWeek>,
}

/// A row of the demand list.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct DemandItem {
    /// `open_order`, `standing_order` or `min_stock`.
    pub kind: String,
    /// Finished product.
    pub product_id: Uuid,
    /// Name of the product.
    pub product_name: String,
    /// The day of the need; for `min_stock` the first day below the minimum.
    pub needed_on: NaiveDate,
    /// Packages.
    pub quantity: i64,
    /// Packages that are not there on the day.
    pub short_quantity: i64,
    /// Sales order; `null` for another kind and for a role that does not see the order.
    pub order_id: Option<Uuid>,
    /// Number of the order.
    pub order_number: Option<String>,
    /// Name of the customer.
    pub customer_name: Option<String>,
    /// Standing order.
    pub standing_order_id: Option<Uuid>,
    /// Name of the standing order.
    pub standing_order_name: Option<String>,
}

/// Goods that the plan expects.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct SupplyItem {
    /// `packaging_order`, `batch` or `quarantine`.
    pub source: String,
    /// Packages.
    pub quantity: i64,
    /// The day on which they are there; `null` when it is not known.
    pub ready_on: Option<NaiveDate>,
    /// The day of the plan, before a delay.
    pub planned_on: Option<NaiveDate>,
    /// The goods come later than planned.
    pub late: bool,
    /// Packaging order.
    pub packaging_order_id: Option<Uuid>,
    /// Batch.
    pub batch_id: Option<Uuid>,
    /// Code of the batch.
    pub batch_code: Option<String>,
}

/// The mean of the past deliveries. It is information: the plan does not use it.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct SalesForecast {
    /// Packages in a week; `null` when the history is too short.
    pub weekly_quantity: Option<f64>,
    /// `mean_of_weeks`: delivered packages of the last complete weeks divided by their number.
    pub method: String,
    /// Complete weeks that the mean uses.
    pub weeks: i32,
    /// How many of them have a delivery. The mean needs at least 8 and a first delivery that is
    /// older than the weeks.
    pub weeks_with_deliveries: i64,
    /// `not_enough_data`, or `null`.
    pub reason: Option<String>,
}

/// Supply and demand of a product.
#[derive(Debug, Serialize, ToSchema)]
pub struct PlanProductDetail {
    /// The weeks.
    #[serde(flatten)]
    pub plan: PlanProduct,
    /// Demands, by day.
    pub demand: Vec<DemandItem>,
    /// Expected goods.
    pub supply: Vec<SupplyItem>,
    /// Mean of the past deliveries.
    pub forecast: SalesForecast,
}

/// The first day on which a quantity can be delivered.
#[derive(Debug, Serialize, ToSchema)]
pub struct EarliestDelivery {
    /// Finished product.
    pub product_id: Uuid,
    /// Packages.
    pub quantity: i32,
    /// The day; `null` when the known goods do not give one ("not calculated").
    pub date: Option<NaiveDate>,
    /// `stock`, `planned_supply` or `not_calculated`.
    pub basis: String,
    /// Packages that are on their way without a sure day. They can explain a missing date.
    pub undated_quantity: i64,
}

/// A brew that closes the gap of a product. Nothing is saved until a person accepts it.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct BrewSuggestion {
    /// Finished product.
    pub product_id: Uuid,
    /// Name of the product.
    pub product_name: String,
    /// Recipe of the product.
    pub recipe_id: Option<Uuid>,
    /// The newest approved version of the recipe.
    pub recipe_version_id: Option<Uuid>,
    /// Packages that are missing until the end of the weeks.
    pub quantity: i64,
    /// Their volume, L. The loss of the brewery is not in it.
    pub volume_l: f64,
    /// The first day on which goods are missing.
    pub needed_on: NaiveDate,
    /// Brew day; `null` when it cannot be calculated.
    pub brew_on: Option<NaiveDate>,
    /// The day on which the beer is ready to package.
    pub ready_on: Option<NaiveDate>,
    /// Days of the fermentation in the recipe version.
    pub fermentation_days: Option<i64>,
    /// Days of the conditioning in the recipe version, else 14 (the rule of the calendar).
    pub conditioning_days: Option<i64>,
    /// The beer is ready after the day of the need.
    pub late: bool,
    /// The smallest fermenter that is large enough and free on these days.
    pub vessel_id: Option<Uuid>,
    /// Short name of the fermenter.
    pub vessel_name: Option<String>,
    /// Why a value is missing: `recipe_missing`, `version_not_approved`,
    /// `fermentation_profile_missing` or `no_free_vessel`.
    pub reasons: Vec<String>,
    /// Goods without a sure day that were taken off the quantity.
    pub undated_quantity: i64,
}

/// Body that accepts a brew suggestion. The planner can change its values.
#[derive(Debug, Deserialize, ToSchema)]
pub struct AcceptSuggestion {
    /// Finished product of the suggestion.
    pub product_id: Uuid,
    /// 1 to 1,000,000 packages.
    pub quantity: i32,
    /// Brew day, not before today.
    pub brew_on: NaiveDate,
    /// Volume of the batch, L. Default: the volume of the packages. It is not less than that.
    pub volume_l: Option<f64>,
    /// Fermenter. It gets a planned placement from the brew day to the ready day.
    pub vessel_id: Option<Uuid>,
}

/// The draft batch of an accepted suggestion.
#[derive(Debug, Serialize, ToSchema)]
pub struct AcceptedSuggestion {
    /// The batch in stage `planned`. A person starts it.
    pub batch: Batch,
    /// Finished product.
    pub product_id: Uuid,
    /// Packages.
    pub quantity: i32,
    /// The day on which the beer is ready to package; `null` when it cannot be calculated.
    pub ready_on: Option<NaiveDate>,
    /// Fermenter of the planned placement.
    pub vessel_id: Option<Uuid>,
}

/// A batch or a filling that comes later than planned.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct LateSupply {
    /// Batch.
    pub batch_id: Option<Uuid>,
    /// Code of the batch.
    pub batch_code: Option<String>,
    /// Packaging order.
    pub packaging_order_id: Option<Uuid>,
    /// Finished product.
    pub product_id: Uuid,
    /// Packages.
    pub quantity: i64,
    /// The day of the plan.
    pub planned_on: NaiveDate,
    /// The new day; `null` when it is not known.
    pub ready_on: Option<NaiveDate>,
}

/// The sales orders that a delay reaches.
#[derive(Debug, Serialize, ToSchema)]
pub struct AffectedOrders {
    /// What is late.
    pub late: Vec<LateSupply>,
    /// Orders that miss packages which they had without the delay, by day.
    /// `short_quantity` counts only the packages of the delay.
    pub orders: Vec<DemandItem>,
}

/// A standing weekly order.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct StandingOrder {
    /// Identifier.
    pub id: Uuid,
    /// Name.
    pub name: String,
    /// Finished product.
    pub product_id: Uuid,
    /// Name of the product.
    pub product_name: String,
    /// Customer; `null` for an own use.
    pub customer_id: Option<Uuid>,
    /// Name of the customer; `null` for a role that does not see it.
    pub customer_name: Option<String>,
    /// Packages in a week.
    pub quantity: i32,
    /// 1 (Monday) to 7 (Sunday).
    pub weekday: i32,
    /// First day.
    pub starts_on: NaiveDate,
    /// Last day.
    pub ends_on: Option<NaiveDate>,
    /// An order that is not used gets `false`.
    pub active: bool,
    /// Notes.
    pub notes: Option<String>,
    /// Version (`ETag`).
    pub version: i64,
    /// Sales person of the customer.
    #[serde(skip)]
    #[schema(ignore)]
    sales_rep_id: Option<Uuid>,
}

/// Body of a standing weekly order.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct NewStandingOrder {
    /// 1 to 200 characters.
    pub name: String,
    /// Active finished product.
    pub product_id: Uuid,
    /// Customer.
    pub customer_id: Option<Uuid>,
    /// 1 to 1,000,000 packages in a week.
    pub quantity: i32,
    /// 1 (Monday) to 7 (Sunday).
    pub weekday: i32,
    /// First day.
    pub starts_on: NaiveDate,
    /// Last day, not before the first one.
    pub ends_on: Option<NaiveDate>,
    /// Default: true.
    #[serde(default = "yes")]
    pub active: bool,
    /// Up to 2000 characters.
    pub notes: Option<String>,
}

fn yes() -> bool {
    true
}

const STANDING_FIELDS: &[&str] = &[
    "name",
    "product_id",
    "customer_id",
    "quantity",
    "weekday",
    "starts_on",
    "ends_on",
    "active",
    "notes",
];

/// The minimum stock of a product.
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct ProductMinimum {
    /// Finished product.
    pub product_id: Uuid,
    /// Packages; 0 for no target.
    pub min_quantity: i32,
    /// Version (`ETag`).
    pub version: i64,
}

/// Body of the minimum stock.
#[derive(Debug, Deserialize, ToSchema)]
pub struct NewProductMinimum {
    /// 0 to 1,000,000 packages. 0 removes the target.
    pub min_quantity: i32,
}

/// The length of the plan.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct PlanRange {
    /// Weeks from the current one, 1 to 26 (default 8).
    pub weeks: Option<u32>,
}

/// Filter of the board.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct BoardFilter {
    /// Weeks from the current one, 1 to 26 (default 8).
    pub weeks: Option<u32>,
    /// Text in the code or name of the product (case blind).
    pub q: Option<String>,
}

/// Filter of the demand list.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct DemandFilter {
    /// Weeks from the current one, 1 to 26 (default 8).
    pub weeks: Option<u32>,
    /// `open_order`, `standing_order` or `min_stock`.
    pub kind: Option<String>,
    /// Only this product.
    pub product_id: Option<Uuid>,
}

/// Question of the first delivery day.
#[derive(Debug, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct DeliveryQuestion {
    /// Active finished product.
    pub product_id: Uuid,
    /// 1 to 1,000,000 packages.
    pub quantity: i32,
}

/// Filter of the standing orders.
#[derive(Debug, Default, Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct StandingFilter {
    /// Only this product.
    pub product_id: Option<Uuid>,
    /// Only active or only not active orders.
    pub active: Option<bool>,
}

// --- the plan ----------------------------------------------------------------------------

#[derive(FromRow)]
struct ProductRow {
    id: Uuid,
    code: String,
    name: String,
    recipe_id: Option<Uuid>,
    volume_l: f64,
    min_quantity: i32,
    quarantine: i64,
}

/// A demand of a product with where it comes from.
#[derive(Debug, Clone)]
struct Demand {
    kind: &'static str,
    day: NaiveDate,
    quantity: i64,
    order: Option<(Uuid, String)>,
    standing: Option<(Uuid, String)>,
    customer: Option<String>,
}

struct Plan {
    row: ProductRow,
    goods: Goods,
    outcome: Outcome,
    demand: Vec<Demand>,
    supply: Vec<SupplyItem>,
    undated: i64,
    unassigned: f64,
}

#[derive(FromRow)]
struct BatchRow {
    id: Uuid,
    code: String,
    stage: String,
    recipe_id: Uuid,
    planned_date: Option<NaiveDate>,
    started_on: Option<NaiveDate>,
    ferment_end: Option<NaiveDate>,
    conditioning_on: Option<NaiveDate>,
    volume_l: Option<f64>,
    fermentation_snapshot: Option<Value>,
    link_product: Option<Uuid>,
    link_quantity: Option<i32>,
    link_ready_on: Option<NaiveDate>,
    has_filling: bool,
}

/// When a batch is ready to package: the day of the plan and the day of today's knowledge.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
struct Ready {
    planned: Option<NaiveDate>,
    now: Option<NaiveDate>,
}

fn plus(day: NaiveDate, days: i64) -> Option<NaiveDate> {
    day.checked_add_signed(chrono::Duration::try_days(days)?)
}

/// Fermentation and conditioning days. `None` without a fermentation profile: the calendar then
/// takes a default, and the plan must not promise on it.
fn durations(snapshot: Option<&Value>) -> Option<(i64, i64)> {
    let known = snapshot?.get("steps")?.as_array()?.iter().any(|s| {
        s.get("days")
            .and_then(Value::as_f64)
            .is_some_and(|d| d > 0.0)
    });
    let version = json!({"fermentation_snapshot": snapshot});
    #[allow(clippy::cast_possible_truncation)]
    known.then(|| {
        (
            fermentation_days(&version).round() as i64,
            conditioning_days(&version).round() as i64,
        )
    })
}

/// A day that is past and did not happen says nothing about the new day.
fn ready(b: &BatchRow, today: NaiveDate) -> Ready {
    let days = durations(b.fermentation_snapshot.as_ref());
    let planned = b.link_ready_on.or_else(|| {
        let (f, c) = days?;
        plus(b.planned_date?, f + c)
    });
    let now = match (b.stage.as_str(), days) {
        ("packaging", _) => Some(today),
        ("conditioning", Some((_, c))) => b.conditioning_on.and_then(|d| plus(d, c)),
        ("planned", Some((f, c))) => b
            .planned_date
            .filter(|d| *d >= today)
            .and_then(|d| plus(d, f + c)),
        ("brewing" | "fermenting", Some((f, c))) => b
            .started_on
            .and_then(|d| plus(d, f))
            .map(|end| b.ferment_end.map_or(end, |step| step.max(end)))
            .filter(|end| *end >= today)
            .and_then(|end| plus(end, c)),
        _ => None,
    };
    Ready {
        planned,
        now: now.filter(|d| *d >= today),
    }
}

/// Whole packages in a volume.
#[allow(clippy::cast_possible_truncation)]
fn packages(volume_l: f64, package_l: f64) -> i64 {
    // The small part keeps 60 / 0.33 / 0.33 style rounding from losing a package.
    (volume_l / package_l + 1e-6).floor() as i64
}

fn supply_item(
    source: &str,
    quantity: i64,
    ready: Ready,
    batch: Option<(Uuid, String)>,
    packaging_order_id: Option<Uuid>,
) -> SupplyItem {
    let (batch_id, batch_code) = batch.unzip();
    SupplyItem {
        source: source.to_owned(),
        quantity,
        ready_on: ready.now,
        planned_on: ready.planned,
        late: ready
            .planned
            .is_some_and(|p| ready.now.is_none_or(|n| n > p)),
        packaging_order_id,
        batch_id,
        batch_code,
    }
}

/// The days of a plan. The balance always runs to `last` and takes every known order, so that a
/// short plan does not promise the goods of a later order.
struct Range {
    today: NaiveDate,
    /// Monday of this week.
    monday: NaiveDate,
    /// Last day that the answer shows.
    until: NaiveDate,
    last: NaiveDate,
    weeks: u32,
}

async fn range(tx: &mut PgConnection, ws: Uuid, weeks: Option<u32>) -> ApiResult<Range> {
    let weeks = weeks.unwrap_or(DEFAULT_WEEKS);
    if !(1..=MAX_WEEKS).contains(&weeks) {
        return Err(issue("weeks", "out_of_range"));
    }
    let today = tank_plan::today(tx, ws).await?;
    let monday = today - Days::new(u64::from(today.weekday().num_days_from_monday()));
    Ok(Range {
        today,
        monday,
        until: monday + Days::new(u64::from(weeks) * 7 - 1),
        last: monday + Days::new(u64::from(MAX_WEEKS) * 7 - 1),
        weeks,
    })
}

async fn open_batches(tx: &mut PgConnection) -> ApiResult<Vec<BatchRow>> {
    Ok(sqlx::query_as(
        "SELECT b.id, b.code, b.stage, v.recipe_id, b.planned_date, \
             (b.started_at AT TIME ZONE w.time_zone)::date AS started_on, \
             (SELECT (max(s.planned_end_at) AT TIME ZONE w.time_zone)::date FROM batch_steps s \
                 WHERE s.batch_id = b.id AND s.kind = 'ferment' AND s.deleted_at IS NULL) \
                 AS ferment_end, \
             (SELECT (max(e.occurred_at) AT TIME ZONE w.time_zone)::date FROM stage_events e \
                 WHERE e.batch_id = b.id AND e.to_stage = 'conditioning') AS conditioning_on, \
             coalesce(b.actual_volume_l, b.target_volume_l) AS volume_l, \
             v.fermentation_snapshot, a.finished_product_id AS link_product, \
             a.quantity AS link_quantity, a.ready_on AS link_ready_on, \
             (EXISTS (SELECT 1 FROM packaging_work_orders o WHERE o.batch_id = b.id \
                  AND o.deleted_at IS NULL AND o.status <> 'cancelled') \
              OR EXISTS (SELECT 1 FROM packaging_run_lines l WHERE l.batch_id = b.id \
                  AND l.deleted_at IS NULL)) AS has_filling \
         FROM batches b JOIN workspaces w ON w.id = b.workspace_id \
         JOIN recipe_versions v ON v.id = b.recipe_version_id \
         LEFT JOIN plan_accepted_suggestions a ON a.batch_id = b.id \
         WHERE b.deleted_at IS NULL AND b.stage NOT IN ('completed', 'cancelled') ORDER BY b.id",
    )
    .fetch_all(tx)
    .await?)
}

/// The open packages of the sales orders: not delivered and not in a vehicle.
async fn order_demand(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    products: &[Uuid],
    range: &Range,
) -> ApiResult<Vec<(Uuid, Demand)>> {
    #[derive(FromRow)]
    struct Row {
        product_id: Uuid,
        order_id: Uuid,
        order_number: String,
        customer_name: String,
        sales_rep_id: Option<Uuid>,
        requested_date: Option<NaiveDate>,
        quantity: i64,
    }
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT * FROM (SELECT l.product_id, o.id AS order_id, o.order_number, \
             c.legal_name AS customer_name, c.sales_rep_id, o.requested_date, \
             sum(l.quantity - l.delivered_quantity - coalesce((SELECT \
                 sum(x.quantity - x.delivered_quantity - x.returned_quantity) \
                 FROM shipment_load_lines x \
                 JOIN sales_order_reservations r ON r.id = x.reservation_id \
                 WHERE x.order_line_id = l.id AND x.deleted_at IS NULL \
                   AND r.status = 'consumed'), 0))::bigint AS quantity \
         FROM sales_order_lines l JOIN sales_orders o ON o.id = l.order_id \
         JOIN customers c ON c.id = o.customer_id \
         WHERE l.product_id = ANY($1) AND l.deleted_at IS NULL AND o.deleted_at IS NULL \
           AND o.status IN ('pending_approval', 'approved', 'picking', 'loaded', 'in_transit', \
               'partially_delivered') \
         GROUP BY l.product_id, o.id, c.id) q \
         WHERE quantity > 0 ORDER BY requested_date NULLS FIRST, order_id",
    )
    .bind(products)
    .fetch_all(tx)
    .await?;
    let (sees, own) = (customers::require_view(ctx).is_ok(), own_only(ctx));
    Ok(rows
        .into_iter()
        .map(|r| {
            let shown = sees && (own.is_none() || own == r.sales_rep_id);
            let demand = Demand {
                kind: "open_order",
                day: r.requested_date.unwrap_or(range.today).max(range.today),
                quantity: r.quantity,
                order: shown.then_some((r.order_id, r.order_number)),
                standing: None,
                customer: shown.then_some(r.customer_name),
            };
            (r.product_id, demand)
        })
        .collect())
}

/// The standing orders of the weeks, without what the customer ordered for the same week.
async fn standing_demand(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    products: &[Uuid],
    range: &Range,
) -> ApiResult<Vec<(Uuid, Demand)>> {
    let rows: Vec<StandingOrder> = sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "{STANDING_SELECT} AND s.active AND s.finished_product_id = ANY($1) \
           AND s.starts_on <= $2 AND (s.ends_on IS NULL OR s.ends_on >= $3) \
         ORDER BY s.weekday, s.id"
    )))
    .bind(products)
    .bind(range.last)
    .bind(range.monday)
    .fetch_all(&mut *tx)
    .await?;
    let ordered: Vec<(Uuid, Uuid, NaiveDate, i64)> = sqlx::query_as(
        "SELECT o.customer_id, l.product_id, \
             date_trunc('week', coalesce(o.requested_date, o.order_date)::timestamp)::date, \
             sum(l.quantity)::bigint \
         FROM sales_order_lines l JOIN sales_orders o ON o.id = l.order_id \
         WHERE l.product_id = ANY($1) AND l.deleted_at IS NULL AND o.deleted_at IS NULL \
           AND o.status NOT IN ('draft', 'rejected', 'cancelled') \
           AND coalesce(o.requested_date, o.order_date) BETWEEN $2 AND $3 GROUP BY 1, 2, 3",
    )
    .bind(products)
    .bind(range.monday)
    .bind(range.last)
    .fetch_all(tx)
    .await?;
    let mut ordered: HashMap<(Uuid, Uuid, NaiveDate), i64> = ordered
        .into_iter()
        .map(|r| ((r.0, r.1, r.2), r.3))
        .collect();
    let mut out = Vec::new();
    for week in (0..MAX_WEEKS).map(|w| range.monday + Days::new(u64::from(w) * 7)) {
        for r in &rows {
            let day = week + Days::new(u64::try_from(r.weekday - 1).unwrap_or(0));
            if day < r.starts_on || r.ends_on.is_some_and(|end| day > end) {
                continue;
            }
            let mut quantity = i64::from(r.quantity);
            let key = r.customer_id.map(|c| (c, r.product_id, week));
            if let Some(n) = key.and_then(|k| ordered.get_mut(&k)) {
                let taken = quantity.min(*n);
                quantity -= taken;
                *n -= taken;
            }
            if quantity > 0 && day >= range.today {
                let shown = r.clone().hide(ctx);
                let name = (r.customer_id.is_none() || shown.customer_name.is_some())
                    .then_some((r.id, r.name.clone()));
                let demand = Demand {
                    kind: "standing_order",
                    day,
                    quantity,
                    order: None,
                    standing: name,
                    customer: shown.customer_name,
                };
                out.push((r.product_id, demand));
            }
        }
    }
    Ok(out)
}

/// Packaging order, product, batch, packages and planned day.
type Filling = (Uuid, Uuid, Option<Uuid>, i32, Option<NaiveDate>);

/// The fillings and the open batches as expected goods, and the volume without a product.
async fn expected(
    tx: &mut PgConnection,
    products: &[ProductRow],
    batches: &[BatchRow],
    today: NaiveDate,
) -> ApiResult<(Vec<(Uuid, SupplyItem)>, HashMap<Uuid, f64>)> {
    let mut out = Vec::new();
    let ids: Vec<Uuid> = products.iter().map(|p| p.id).collect();
    let fillings: Vec<Filling> = sqlx::query_as(
        "SELECT id, finished_product_id, batch_id, planned_quantity, planned_on \
         FROM packaging_work_orders WHERE finished_product_id = ANY($1) AND deleted_at IS NULL \
           AND status IN ('open', 'in_progress') ORDER BY id",
    )
    .bind(&ids)
    .fetch_all(&mut *tx)
    .await?;
    for (id, product, batch, quantity, planned_on) in fillings {
        let batch = batch.and_then(|b| batches.iter().find(|r| r.id == b));
        let of_batch = batch.map(|b| ready(b, today));
        let own = planned_on.filter(|d| *d >= today);
        let now = match of_batch {
            // The filling waits for the beer.
            Some(b) if planned_on.is_none() => b.now,
            Some(b) if b.planned.is_some() || b.now.is_some() => {
                own.and_then(|d| b.now.map(|n| n.max(d)))
            }
            _ => own,
        };
        let ready = Ready {
            planned: planned_on.or(of_batch.and_then(|b| b.planned)),
            now,
        };
        let batch = batch.map(|b| (b.id, b.code.clone()));
        let item = supply_item("packaging_order", quantity.into(), ready, batch, Some(id));
        out.push((product, item));
    }
    // How many products a recipe has: one product takes the whole batch.
    let recipes: Vec<Uuid> = batches.iter().map(|b| b.recipe_id).collect();
    let of_recipe: Vec<(Uuid, Uuid)> = sqlx::query_as(
        "SELECT recipe_id, id FROM finished_products WHERE recipe_id = ANY($1) AND active \
           AND deleted_at IS NULL",
    )
    .bind(&recipes)
    .fetch_all(tx)
    .await?;
    let mut unassigned: HashMap<Uuid, f64> = HashMap::new();
    for b in batches.iter().filter(|b| !b.has_filling) {
        let mut candidates = of_recipe.iter().filter(|r| r.0 == b.recipe_id).map(|r| r.1);
        let product = b
            .link_product
            .or_else(|| match (candidates.next(), candidates.next()) {
                (Some(only), None) => Some(only),
                _ => None,
            });
        let Some(product) = product else {
            *unassigned.entry(b.recipe_id).or_default() += b.volume_l.unwrap_or(0.0);
            continue;
        };
        let Some(p) = products.iter().find(|p| p.id == product) else {
            continue;
        };
        let full = b.volume_l.map_or(0, |v| packages(v, p.volume_l));
        // The planner can brew more than the packages of the suggestion; the loss is in it.
        let quantity = b.link_quantity.map_or(full, |n| full.min(i64::from(n)));
        if quantity > 0 {
            let batch = Some((b.id, b.code.clone()));
            let item = supply_item("batch", quantity, ready(b, today), batch, None);
            out.push((product, item));
        }
    }
    Ok((out, unassigned))
}

/// Makes the plan of the products. `only` narrows it to these products.
async fn plans(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    range: &Range,
    only: Option<&[Uuid]>,
    batches: &[BatchRow],
) -> ApiResult<Vec<Plan>> {
    let products: Vec<ProductRow> = sqlx::query_as(
        "SELECT p.id, p.code, p.name, p.recipe_id, k.volume_l, \
             coalesce(m.min_quantity, 0) AS min_quantity, \
             coalesce((SELECT sum(g.quantity) FROM finished_goods_lots g \
                 WHERE g.finished_product_id = p.id AND g.status = 'quarantine' \
                   AND g.deleted_at IS NULL \
                   AND (g.expires_on IS NULL OR g.expires_on >= $2)), 0)::bigint AS quarantine \
         FROM finished_products p JOIN package_types k ON k.id = p.package_type_id \
         LEFT JOIN plan_product_minimums m ON m.finished_product_id = p.id \
         WHERE p.active AND p.deleted_at IS NULL AND ($1::uuid[] IS NULL OR p.id = ANY($1)) \
         ORDER BY p.name, p.id",
    )
    .bind(only)
    .bind(range.today)
    .fetch_all(&mut *tx)
    .await?;
    let ids: Vec<Uuid> = products.iter().map(|p| p.id).collect();
    let lots: Vec<(Uuid, Option<NaiveDate>, i64)> = sqlx::query_as(
        "SELECT finished_product_id, expires_on, sum(quantity)::bigint FROM finished_goods_lots \
         WHERE finished_product_id = ANY($1) AND status = 'sellable' AND quantity > 0 \
           AND deleted_at IS NULL AND (expires_on IS NULL OR expires_on >= $2) GROUP BY 1, 2",
    )
    .bind(&ids)
    .bind(range.today)
    .fetch_all(&mut *tx)
    .await?;
    // The orders come before the standing orders: an order is sure.
    let mut demand = order_demand(tx, ctx, &ids, range).await?;
    demand.extend(standing_demand(tx, ctx, &ids, range).await?);
    let (supply, unassigned) = expected(tx, &products, batches, range.today).await?;
    let mut stock_of: HashMap<Uuid, Vec<calc::Stock>> = HashMap::new();
    for (product, last, n) in lots {
        stock_of.entry(product).or_default().push((last, n));
    }
    let mut demand_of: HashMap<Uuid, Vec<Demand>> = HashMap::new();
    for (product, d) in demand {
        demand_of.entry(product).or_default().push(d);
    }
    let mut supply_of: HashMap<Uuid, Vec<SupplyItem>> = HashMap::new();
    for (product, s) in supply {
        supply_of.entry(product).or_default().push(s);
    }
    Ok(products
        .into_iter()
        .map(|row| {
            let mut demand = demand_of.remove(&row.id).unwrap_or_default();
            demand.sort_by_key(|d| d.day);
            let mut supply = supply_of.remove(&row.id).unwrap_or_default();
            if row.quarantine > 0 {
                let ready = Ready::default();
                supply.push(supply_item("quarantine", row.quarantine, ready, None, None));
            }
            supply.sort_by_key(|s| (s.ready_on.is_none(), s.ready_on));
            let goods = Goods {
                stock: stock_of.remove(&row.id).unwrap_or_default(),
                supply: supply
                    .iter()
                    .filter_map(|s| Some((s.ready_on?, s.quantity)))
                    .collect(),
                demand: demand.iter().map(|d| (d.day, d.quantity)).collect(),
            };
            Plan {
                outcome: calc::run(range.today, &goods),
                undated: supply
                    .iter()
                    .filter(|s| s.ready_on.is_none())
                    .map(|s| s.quantity)
                    .sum(),
                unassigned: row
                    .recipe_id
                    .and_then(|r| unassigned.get(&r).copied())
                    .unwrap_or(0.0),
                row,
                goods,
                demand,
                supply,
            }
        })
        .collect())
}

impl Plan {
    fn board(&self, range: &Range) -> PlanProduct {
        let minimum = i64::from(self.row.min_quantity);
        let weeks = (0..range.weeks)
            .map(|w| {
                let start = range.monday + Days::new(u64::from(w) * 7);
                let end = start + Days::new(6);
                let sum = |kind: &str| {
                    self.demand
                        .iter()
                        .filter(|d| d.kind == kind && d.day >= start && d.day <= end)
                        .map(|d| d.quantity)
                        .sum()
                };
                let balance = self.outcome.at(end);
                PlanWeek {
                    week_start: start,
                    order_quantity: sum("open_order"),
                    standing_quantity: sum("standing_order"),
                    supply_quantity: self
                        .goods
                        .supply
                        .iter()
                        .filter(|s| s.0 >= start && s.0 <= end)
                        .map(|s| s.1)
                        .sum(),
                    free_quantity: balance.free,
                    missing_quantity: balance.missing,
                    promisable_quantity: calc::promisable(
                        range.today,
                        &self.goods,
                        &self.outcome,
                        end,
                    ),
                    below_minimum: balance.free < minimum,
                }
            })
            .collect();
        PlanProduct {
            product_id: self.row.id,
            product_code: self.row.code.clone(),
            product_name: self.row.name.clone(),
            min_quantity: minimum,
            sellable_quantity: self.goods.stock.iter().map(|s| s.1).sum(),
            undated_quantity: self.undated,
            unassigned_volume_l: self.unassigned,
            weeks,
        }
    }

    fn item(&self, demand: &Demand, short: i64) -> DemandItem {
        let (order_id, order_number) = demand.order.clone().unzip();
        let (standing_order_id, standing_order_name) = demand.standing.clone().unzip();
        DemandItem {
            kind: demand.kind.to_owned(),
            product_id: self.row.id,
            product_name: self.row.name.clone(),
            needed_on: demand.day,
            quantity: demand.quantity,
            short_quantity: short,
            order_id,
            order_number,
            customer_name: demand.customer.clone(),
            standing_order_id,
            standing_order_name,
        }
    }

    /// The demands by day, with the row of the minimum stock when the plan goes below it.
    fn demands(&self, range: &Range) -> Vec<DemandItem> {
        let mut rows: Vec<DemandItem> = self
            .demand
            .iter()
            .zip(&self.outcome.short)
            .map(|(d, short)| self.item(d, *short))
            .collect();
        let minimum = i64::from(self.row.min_quantity);
        if let Some(b) = self.outcome.days.iter().find(|b| b.free < minimum) {
            let demand = Demand {
                kind: "min_stock",
                day: b.day,
                quantity: minimum,
                order: None,
                standing: None,
                customer: None,
            };
            rows.push(self.item(&demand, minimum - b.free));
            rows.sort_by_key(|r| r.needed_on);
        }
        rows.retain(|r| r.needed_on <= range.until);
        rows
    }
}

// --- brew suggestions --------------------------------------------------------------------

#[derive(FromRow)]
struct VersionRow {
    recipe_id: Uuid,
    id: Uuid,
    fermentation_snapshot: Option<Value>,
}

/// The newest approved version of each recipe.
async fn versions(tx: &mut PgConnection, recipes: &[Uuid]) -> ApiResult<Vec<VersionRow>> {
    Ok(sqlx::query_as(
        "SELECT DISTINCT ON (recipe_id) recipe_id, id, fermentation_snapshot \
         FROM recipe_versions WHERE recipe_id = ANY($1) AND status IN ('approved', 'released') \
           AND deleted_at IS NULL ORDER BY recipe_id, number DESC",
    )
    .bind(recipes)
    .fetch_all(tx)
    .await?)
}

struct Fermenter {
    id: Uuid,
    code: String,
    capacity_l: f64,
    /// First day and the day on which it is free again; `None` for an end that is not known.
    busy: Vec<(NaiveDate, Option<NaiveDate>)>,
}

impl Fermenter {
    fn free(&self, from: NaiveDate, until: NaiveDate) -> bool {
        self.busy
            .iter()
            .all(|(start, end)| *start >= until || end.is_some_and(|e| e <= from))
    }
}

/// The fermenters, the smallest first, with their actual and planned batches.
async fn fermenters(
    tx: &mut PgConnection,
    batches: &[BatchRow],
    today: NaiveDate,
) -> ApiResult<Vec<Fermenter>> {
    let mut rows: Vec<Fermenter> = sqlx::query_as::<_, (Uuid, String, f64)>(
        "SELECT id, code, capacity_l FROM vessels WHERE kind = 'fermenter' AND deleted_at IS NULL \
         ORDER BY capacity_l, code, id",
    )
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .map(|(id, code, capacity_l)| Fermenter {
        id,
        code,
        capacity_l,
        busy: Vec::new(),
    })
    .collect();
    let busy: Vec<(Uuid, Uuid, NaiveDate, Option<NaiveDate>)> = sqlx::query_as(
        "SELECT o.vessel_id, o.batch_id, (lower(o.period) AT TIME ZONE w.time_zone)::date, \
             (upper(o.period) AT TIME ZONE w.time_zone)::date \
         FROM vessel_occupancies o JOIN workspaces w ON w.id = o.workspace_id \
         JOIN batches b ON b.id = o.batch_id AND b.deleted_at IS NULL \
         WHERE o.deleted_at IS NULL AND (upper_inf(o.period) OR upper(o.period) > now()) \
           AND (o.status = 'actual' OR b.stage NOT IN ('completed', 'cancelled'))",
    )
    .fetch_all(tx)
    .await?;
    for (vessel, batch, start, end) in busy {
        // An open occupancy ends when its batch is ready.
        let end = end.or_else(|| {
            let batch = batches.iter().find(|b| b.id == batch)?;
            ready(batch, today).now?.checked_add_days(Days::new(1))
        });
        if let Some(v) = rows.iter_mut().find(|v| v.id == vessel) {
            v.busy.push((start, end));
        }
    }
    Ok(rows)
}

#[allow(clippy::cast_precision_loss)]
fn volume_of(quantity: i64, package_l: f64) -> f64 {
    quantity as f64 * package_l
}

fn suggestion(
    plan: &Plan,
    version: Option<&VersionRow>,
    vessels: &mut [Fermenter],
    range: &Range,
) -> Option<BrewSuggestion> {
    let days = version.and_then(|v| durations(v.fermentation_snapshot.as_ref()));
    let first_ready = days.and_then(|(f, c)| plus(range.today, f + c));
    let shown = Outcome {
        days: plan
            .outcome
            .days
            .iter()
            .copied()
            .filter(|b| b.day <= range.until)
            .collect(),
        short: Vec::new(),
    };
    let gap = calc::gap(
        &shown,
        &plan.goods.supply,
        i64::from(plan.row.min_quantity),
        plan.undated,
        first_ready,
    )?;
    let volume_l = volume_of(gap.quantity, plan.row.volume_l);
    let mut reasons = Vec::new();
    if plan.row.recipe_id.is_none() {
        reasons.push("recipe_missing".to_owned());
    } else if version.is_none() {
        reasons.push("version_not_approved".to_owned());
    } else if days.is_none() {
        reasons.push("fermentation_profile_missing".to_owned());
    }
    let brew_on = days
        .and_then(|(f, c)| plus(gap.since, -(f + c)))
        .map(|d| d.max(range.today));
    let ready_on = brew_on.and_then(|d| days.and_then(|(f, c)| plus(d, f + c)));
    let mut vessel = None;
    if let (Some(from), Some(until)) = (brew_on, ready_on) {
        vessel = vessels
            .iter_mut()
            .find(|v| v.capacity_l >= volume_l && v.free(from, until));
        if let Some(v) = &mut vessel {
            // The next suggestion of the list gets another one.
            v.busy.push((from, Some(until)));
        } else {
            reasons.push("no_free_vessel".to_owned());
        }
    }
    Some(BrewSuggestion {
        product_id: plan.row.id,
        product_name: plan.row.name.clone(),
        recipe_id: plan.row.recipe_id,
        recipe_version_id: version.map(|v| v.id),
        quantity: gap.quantity,
        volume_l,
        needed_on: gap.since,
        brew_on,
        ready_on,
        fermentation_days: days.map(|d| d.0),
        conditioning_days: days.map(|d| d.1),
        late: ready_on.is_some_and(|d| d > gap.since),
        vessel_id: vessel.as_ref().map(|v| v.id),
        vessel_name: vessel.map(|v| v.code.clone()),
        reasons,
        undated_quantity: plan.undated,
    })
}

async fn suggestions(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    range: &Range,
    only: Option<&[Uuid]>,
) -> ApiResult<Vec<BrewSuggestion>> {
    let batches = open_batches(tx).await?;
    let mut plans = plans(tx, ctx, range, only, &batches).await?;
    let recipes: Vec<Uuid> = plans.iter().filter_map(|p| p.row.recipe_id).collect();
    let versions = versions(tx, &recipes).await?;
    let mut vessels = fermenters(tx, &batches, range.today).await?;
    // The product that runs out first chooses its fermenter first.
    plans.sort_by_key(|p| {
        let minimum = i64::from(p.row.min_quantity);
        let days = &p.outcome.days;
        let first = days.iter().find(|b| b.free < minimum || b.missing > 0);
        (first.is_none(), first.map(|b| b.day))
    });
    let mut rows: Vec<BrewSuggestion> = plans
        .iter()
        .filter_map(|p| {
            let version = versions
                .iter()
                .find(|v| Some(v.recipe_id) == p.row.recipe_id);
            suggestion(p, version, &mut vessels, range)
        })
        .collect();
    rows.sort_by_key(|s| (s.brew_on.is_none(), s.brew_on, s.needed_on));
    Ok(rows)
}

/// One change of the plan at a time: two planners do not brew or buy for the same gap.
async fn lock_plan(tx: &mut PgConnection, ws: Uuid) -> ApiResult<()> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1::text, 307))")
        .bind(ws)
        .execute(tx)
        .await?;
    Ok(())
}

// --- standing orders ---------------------------------------------------------------------

const STANDING_SELECT: &str = "SELECT s.id, s.name, s.finished_product_id AS product_id, \
     p.name AS product_name, s.customer_id, c.legal_name AS customer_name, s.quantity, s.weekday, \
     s.starts_on, s.ends_on, s.active, s.notes, s.version, c.sales_rep_id \
     FROM plan_standing_orders s JOIN finished_products p ON p.id = s.finished_product_id \
     LEFT JOIN customers c ON c.id = s.customer_id WHERE s.deleted_at IS NULL";

impl StandingOrder {
    /// Removes the customer for a role that does not see it. The name and the notes can hold it.
    fn hide(mut self, ctx: &RequestContext) -> Self {
        let own = own_only(ctx);
        let sees =
            customers::require_view(ctx).is_ok() && (own.is_none() || own == self.sales_rep_id);
        if self.customer_id.is_some() && !sees {
            self.customer_id = None;
            self.customer_name = None;
            self.name = String::new();
            self.notes = None;
        }
        self
    }
}

async fn standing_order(tx: &mut PgConnection, id: Uuid, lock: bool) -> ApiResult<StandingOrder> {
    let lock = if lock { " FOR UPDATE OF s" } else { "" };
    let sql = sqlx::AssertSqlSafe(format!("{STANDING_SELECT} AND s.id = $1{lock}"));
    sqlx::query_as(sql)
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

async fn check_product(tx: &mut PgConnection, field: &str, id: Uuid) -> ApiResult<()> {
    let known: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM finished_products WHERE id = $1 AND active \
           AND deleted_at IS NULL)",
    )
    .bind(id)
    .fetch_one(tx)
    .await?;
    if known {
        Ok(())
    } else {
        Err(issue(field, "reference_not_found"))
    }
}

fn check_standing(body: &NewStandingOrder) -> ApiResult<()> {
    let mut issues = Vec::new();
    text(&mut issues, "/name", &body.name, 200);
    optional(&mut issues, "/notes", body.notes.as_deref(), 2000);
    if !(1..=MAX_QUANTITY).contains(&body.quantity) {
        issues.push(FieldIssue::new("/quantity", "out_of_range"));
    }
    if !(1..=7).contains(&body.weekday) {
        issues.push(FieldIssue::new("/weekday", "out_of_range"));
    }
    if body.ends_on.is_some_and(|end| end < body.starts_on) {
        issues.push(FieldIssue::new("/ends_on", "before_start"));
    }
    done(issues)
}

/// Checks the references that are new. An old one can be inactive now.
async fn check_standing_references(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    body: &NewStandingOrder,
    before: Option<&StandingOrder>,
) -> ApiResult<()> {
    if before.is_none_or(|b| b.product_id != body.product_id) {
        check_product(tx, "/product_id", body.product_id).await?;
    }
    if let Some(customer) = body.customer_id
        && before.is_none_or(|b| b.customer_id != Some(customer))
    {
        customers::require_customer(tx, ctx, customer)
            .await
            .map_err(|_| issue("/customer_id", "reference_not_found"))?;
    }
    Ok(())
}

/// The audit value. The name of the customer is personal data and stays out.
fn standing_value(row: &StandingOrder) -> Value {
    let mut value = json!(row);
    if let Some(fields) = value.as_object_mut() {
        fields.remove("customer_name");
        if row.customer_id.is_some() {
            fields.remove("name");
            fields.remove("notes");
        }
    }
    value
}

// --- examples ----------------------------------------------------------------------------

fn board_example() -> Value {
    json!({
        "product_id": "0192f1c07a3b7000800000000000000a", "product_code": "PALE-30",
        "product_name": "Pale Ale 30 l keg", "min_quantity": 10, "sellable_quantity": 24,
        "undated_quantity": 0, "unassigned_volume_l": 0.0,
        "weeks": [{"week_start": "2027-01-04", "order_quantity": 12, "standing_quantity": 4,
            "supply_quantity": 0, "free_quantity": 8, "missing_quantity": 0,
            "promisable_quantity": 8, "below_minimum": true}]
    })
}

fn demand_example() -> Value {
    json!({
        "kind": "open_order", "product_id": "0192f1c07a3b7000800000000000000a",
        "product_name": "Pale Ale 30 l keg", "needed_on": "2027-01-08", "quantity": 12,
        "short_quantity": 0, "order_id": "0192f1c07a3b7000800000000000000b",
        "order_number": "SS-2027-00001", "customer_name": "Example Bar Ltd",
        "standing_order_id": null, "standing_order_name": null
    })
}

fn detail_example() -> Value {
    let mut row = board_example();
    row["demand"] = json!([demand_example()]);
    row["supply"] = json!([{"source": "batch", "quantity": 30, "ready_on": "2027-01-29",
        "planned_on": "2027-01-29", "late": false, "packaging_order_id": null,
        "batch_id": "0192f1c07a3b7000800000000000000c", "batch_code": "B-0007"}]);
    row["forecast"] = json!({"weekly_quantity": null, "method": "mean_of_weeks", "weeks": 12,
        "weeks_with_deliveries": 3, "reason": "not_enough_data"});
    row
}

fn suggestion_example() -> Value {
    json!({
        "product_id": "0192f1c07a3b7000800000000000000a", "product_name": "Pale Ale 30 l keg",
        "recipe_id": "0192f1c07a3b7000800000000000000d",
        "recipe_version_id": "0192f1c07a3b7000800000000000000e", "quantity": 30,
        "volume_l": 900.0, "needed_on": "2027-02-12", "brew_on": "2027-01-15",
        "ready_on": "2027-02-12", "fermentation_days": 14, "conditioning_days": 14,
        "late": false, "vessel_id": "0192f1c07a3b7000800000000000000f", "vessel_name": "FV-1",
        "reasons": [], "undated_quantity": 0
    })
}

fn accepted_example() -> Value {
    json!({
        "batch": batch_example(), "product_id": "0192f1c07a3b7000800000000000000a",
        "quantity": 30, "ready_on": "2027-02-12",
        "vessel_id": "0192f1c07a3b7000800000000000000f"
    })
}

fn affected_example() -> Value {
    let mut order = demand_example();
    order["short_quantity"] = json!(12);
    json!({
        "late": [{"batch_id": "0192f1c07a3b7000800000000000000c", "batch_code": "B-0007",
            "packaging_order_id": null, "product_id": "0192f1c07a3b7000800000000000000a",
            "quantity": 30, "planned_on": "2027-01-06", "ready_on": null}],
        "orders": [order]
    })
}

fn standing_example() -> Value {
    json!({
        "id": "0192f1c07a3b70008000000000000010", "name": "Friday kegs",
        "product_id": "0192f1c07a3b7000800000000000000a", "product_name": "Pale Ale 30 l keg",
        "customer_id": "0192f1c07a3b70008000000000000011", "customer_name": "Example Bar Ltd",
        "quantity": 4, "weekday": 5, "starts_on": "2027-01-01", "ends_on": null, "active": true,
        "notes": null, "version": 1
    })
}

// --- plan operations ---------------------------------------------------------------------

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/planning/board",
    tag = "trade",
    operation_id = "planboard_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        BoardFilter,
        ("limit" = Option<u32>, Query, description = "Page size; a page has at most 50 products"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`id` (default) or `-id`")
    ),
    responses((status = 200, description = "The weekly plan of the active products",
        body = Page<PlanProduct>,
        example = json!({"items": [board_example()], "next_cursor": null})))
)]
pub async fn planboard_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<BoardFilter>,
) -> ApiResult<Json<Page<PlanProduct>>> {
    ctx.require(VIEW_PERMISSION)?;
    let paging = paging(&params, &["id"], "id")?;
    let limit = paging.limit.min(MAX_BOARD);
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    let range = range(&mut tx, workspace(&ctx)?, filter.weeks).await?;
    let ids: Vec<Uuid> = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "SELECT id FROM finished_products WHERE active AND deleted_at IS NULL \
           AND ($1::text IS NULL OR strpos(lower(code || ' ' || name), lower($1)) > 0) \
           AND ($2::uuid IS NULL OR id {cmp} $2) ORDER BY id {dir} LIMIT $3"
    )))
    .bind(filter.q.as_deref())
    .bind(paging.id)
    .bind(i64::from(limit) + 1)
    .fetch_all(&mut *tx)
    .await?;
    let batches = open_batches(&mut tx).await?;
    let rows = plans(&mut tx, &ctx, &range, Some(&ids), &batches).await?;
    let rows: Vec<PlanProduct> = ids
        .iter()
        .filter_map(|id| rows.iter().find(|p| p.row.id == *id))
        .map(|p| p.board(&range))
        .collect();
    Ok(Json(Page::from_rows(rows, limit, &paging.sort, |r| {
        id_cursor(r.product_id)
    })))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/planning/products/{product_id}",
    tag = "trade",
    operation_id = "planproduct_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("product_id" = Uuid, Path, description = "Active finished product"),
        PlanRange
    ),
    responses((status = 200, description = "Supply and demand of the product",
        body = PlanProductDetail, example = json!(detail_example())))
)]
pub async fn planproduct_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, product_id)): Path<(Uuid, Uuid)>,
    ApiQuery(query): ApiQuery<PlanRange>,
) -> ApiResult<Json<PlanProductDetail>> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let range = range(&mut tx, ws, query.weeks).await?;
    let batches = open_batches(&mut tx).await?;
    let plan = plans(&mut tx, &ctx, &range, Some(&[product_id]), &batches)
        .await?
        .pop()
        .ok_or_else(not_found)?;
    let forecast = forecast(&mut tx, product_id, range.monday).await?;
    Ok(Json(PlanProductDetail {
        plan: plan.board(&range),
        demand: plan.demands(&range),
        supply: plan.supply,
        forecast,
    }))
}

async fn forecast(
    tx: &mut PgConnection,
    product: Uuid,
    monday: NaiveDate,
) -> ApiResult<SalesForecast> {
    let (sum, active, old): (i64, i64, bool) = sqlx::query_as(
        "SELECT coalesce(sum(q.n) FILTER (WHERE q.week >= f.since), 0)::bigint, \
             count(*) FILTER (WHERE q.week >= f.since), \
             coalesce(min(q.week) <= f.since, false) \
         FROM (SELECT $2::date - 7 * $3::int AS since) f LEFT JOIN ( \
             SELECT date_trunc('week', d.delivered_at AT TIME ZONE w.time_zone)::date AS week, \
                 sum(x.delivered_quantity) AS n \
             FROM shipment_load_lines x JOIN deliveries d ON d.stop_id = x.stop_id \
             JOIN sales_order_lines l ON l.id = x.order_line_id \
             JOIN workspaces w ON w.id = x.workspace_id \
             WHERE l.product_id = $1 AND x.deleted_at IS NULL AND x.delivered_quantity > 0 \
             GROUP BY 1) q ON q.week < $2 GROUP BY f.since",
    )
    .bind(product)
    .bind(monday)
    .bind(HISTORY_WEEKS)
    .fetch_one(tx)
    .await?;
    let enough = old && active >= HISTORY_MIN;
    #[allow(clippy::cast_precision_loss)]
    let mean = sum as f64 / f64::from(HISTORY_WEEKS);
    Ok(SalesForecast {
        weekly_quantity: enough.then_some(mean),
        method: "mean_of_weeks".to_owned(),
        weeks: HISTORY_WEEKS,
        weeks_with_deliveries: active,
        reason: (!enough).then(|| "not_enough_data".to_owned()),
    })
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/planning/demand",
    tag = "trade",
    operation_id = "plandemand_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"), DemandFilter),
    responses((status = 200, description = "The first 500 demands, by day",
        body = [DemandItem], example = json!([demand_example()])))
)]
pub async fn plandemand_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(filter): ApiQuery<DemandFilter>,
) -> ApiResult<Json<Vec<DemandItem>>> {
    ctx.require(VIEW_PERMISSION)?;
    one_of("kind", filter.kind.as_deref(), KINDS)?;
    let mut tx = ctx.begin(&state.db).await?;
    let range = range(&mut tx, workspace(&ctx)?, filter.weeks).await?;
    let batches = open_batches(&mut tx).await?;
    let only = filter.product_id.map(|p| vec![p]);
    let mut rows: Vec<DemandItem> = plans(&mut tx, &ctx, &range, only.as_deref(), &batches)
        .await?
        .iter()
        .flat_map(|p| p.demands(&range))
        .filter(|d| filter.kind.as_ref().is_none_or(|k| *k == d.kind))
        .collect();
    rows.sort_by_key(|r| r.needed_on);
    rows.truncate(MAX_ROWS);
    Ok(Json(rows))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/planning/earliest-delivery",
    tag = "trade",
    operation_id = "plandelivery_get",
    params(("workspace_id" = Uuid, Path, description = "Workspace"), DeliveryQuestion),
    responses((status = 200, description = "The first day, or `not_calculated`",
        body = EarliestDelivery,
        example = json!({"product_id": "0192f1c07a3b7000800000000000000a", "quantity": 40,
            "date": null, "basis": "not_calculated", "undated_quantity": 12})))
)]
pub async fn plandelivery_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(query): ApiQuery<DeliveryQuestion>,
) -> ApiResult<Json<EarliestDelivery>> {
    // The sales screen asks this. Field sales has no other right in the plan.
    require_any(&ctx, &[VIEW_PERMISSION, customers::MANAGE_PERMISSION])?;
    if !(1..=MAX_QUANTITY).contains(&query.quantity) {
        return Err(issue("quantity", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let range = range(&mut tx, workspace(&ctx)?, None).await?;
    let batches = open_batches(&mut tx).await?;
    let plan = plans(&mut tx, &ctx, &range, Some(&[query.product_id]), &batches)
        .await?
        .pop()
        .ok_or_else(|| issue("product_id", "reference_not_found"))?;
    let date = calc::earliest(
        range.today,
        &plan.goods,
        &plan.outcome,
        query.quantity.into(),
    );
    let basis = match date {
        Some(d) if d == range.today => "stock",
        Some(_) => "planned_supply",
        None => "not_calculated",
    };
    Ok(Json(EarliestDelivery {
        product_id: query.product_id,
        quantity: query.quantity,
        date,
        basis: basis.to_owned(),
        undated_quantity: plan.undated,
    }))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/planning/brew-suggestions",
    tag = "trade",
    operation_id = "brewsuggestion_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace"), PlanRange),
    responses((status = 200, description = "One brew for each product that runs out, by brew day",
        body = [BrewSuggestion], example = json!([suggestion_example()])))
)]
pub async fn brewsuggestion_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(query): ApiQuery<PlanRange>,
) -> ApiResult<Json<Vec<BrewSuggestion>>> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let range = range(&mut tx, workspace(&ctx)?, query.weeks).await?;
    Ok(Json(suggestions(&mut tx, &ctx, &range, None).await?))
}

/// Plans the batch for the fermenter. The placement of the tank plan allows an overlap; a
/// suggestion does not make one.
async fn place(
    tx: &mut PgConnection,
    ctx: &RequestContext,
    batch: &Batch,
    vessel_id: Uuid,
    (from, until): (NaiveDate, NaiveDate),
    today: NaiveDate,
) -> ApiResult<()> {
    let locked: Option<Uuid> = sqlx::query_scalar(
        "SELECT id FROM vessels WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(vessel_id)
    .fetch_optional(&mut *tx)
    .await?;
    let batches = open_batches(tx).await?;
    let vessels = fermenters(tx, &batches, today).await?;
    let vessel = vessels
        .iter()
        .find(|v| Some(v.id) == locked)
        .ok_or_else(|| issue("/vessel_id", "reference_not_found"))?;
    if batch.target_volume_l.is_some_and(|v| v > vessel.capacity_l) {
        return Err(issue("/volume_l", "target_capacity_exceeded"));
    }
    if !vessel.free(from, until) {
        return Err(conflict("/vessel_id", "vessel_occupied"));
    }
    sqlx::query(
        "INSERT INTO vessel_occupancies (id, workspace_id, batch_id, vessel_id, status, period, \
             volume_l, created_by, updated_by) \
         SELECT $1, w.id, $3, $4, 'planned', \
             tstzrange($5::date::timestamp AT TIME ZONE w.time_zone, \
                       $6::date::timestamp AT TIME ZONE w.time_zone, '[)'), $7, $8, $8 \
         FROM workspaces w WHERE w.id = $2",
    )
    .bind(Uuid::now_v7())
    .bind(workspace(ctx)?)
    .bind(batch.id)
    .bind(vessel_id)
    .bind(from)
    .bind(until)
    .bind(batch.target_volume_l)
    .bind(ctx.identity.user_id)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/planning/brew-suggestions/accept",
    tag = "trade",
    operation_id = "brewsuggestion_accept",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = AcceptSuggestion,
    responses((status = 201, description = "The draft batch. Nothing starts.",
        body = AcceptedSuggestion, example = json!(accepted_example())))
)]
pub async fn brewsuggestion_accept(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<AcceptSuggestion>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    if !(1..=MAX_QUANTITY).contains(&body.quantity) {
        return Err(issue("/quantity", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    lock_plan(&mut tx, ws).await?;
    check_product(&mut tx, "/product_id", body.product_id).await?;
    let range = range(&mut tx, ws, Some(MAX_WEEKS)).await?;
    if body.brew_on < range.today {
        return Err(issue("/brew_on", "in_past"));
    }
    if body.brew_on > range.last {
        return Err(issue("/brew_on", "out_of_range"));
    }
    let found = suggestions(&mut tx, &ctx, &range, Some(&[body.product_id]))
        .await?
        .pop()
        // Another planner accepted it, or the demand went away.
        .ok_or_else(|| conflict("/product_id", "no_suggestion"))?;
    let version = found.recipe_version_id.ok_or_else(|| {
        let reason = found
            .reasons
            .first()
            .map_or("version_not_approved", String::as_str);
        conflict("/product_id", reason)
    })?;
    let package_l: f64 = sqlx::query_scalar(
        "SELECT k.volume_l FROM finished_products p JOIN package_types k \
             ON k.id = p.package_type_id WHERE p.id = $1",
    )
    .bind(body.product_id)
    .fetch_one(&mut *tx)
    .await?;
    let least = volume_of(body.quantity.into(), package_l);
    let volume_l = body.volume_l.unwrap_or(least);
    if !(volume_l >= least && volume_l <= 1e9) {
        return Err(issue("/volume_l", "out_of_range"));
    }
    let ready_on = found
        .fermentation_days
        .zip(found.conditioning_days)
        .and_then(|(f, c)| plus(body.brew_on, f + c));
    let new = NewBatch {
        recipe_version_id: version,
        name: None,
        planned_date: Some(body.brew_on),
        ready_date: None,
        target_volume_l: Some(volume_l),
        equipment_id: None,
        notes: None,
    };
    let batch = insert_batch(&mut tx, &ctx, &new).await?;
    if let Some(vessel) = body.vessel_id {
        // Without the days of the recipe nobody knows when the fermenter is free again.
        let until =
            ready_on.ok_or_else(|| conflict("/vessel_id", "fermentation_profile_missing"))?;
        let days = (body.brew_on, until);
        place(&mut tx, &ctx, &batch, vessel, days, range.today).await?;
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO plan_accepted_suggestions (id, workspace_id, finished_product_id, batch_id, \
             quantity, brew_on, ready_on, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.product_id)
    .bind(batch.id)
    .bind(body.quantity)
    .bind(body.brew_on)
    .bind(ready_on)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let value = json!({"product_id": body.product_id, "batch_id": batch.id,
        "quantity": body.quantity, "volume_l": volume_l, "brew_on": body.brew_on,
        "ready_on": ready_on, "vessel_id": body.vessel_id});
    audit(&mut tx, &ctx, ws, "brew_suggestion", id, None, &value).await?;
    crate::oauth::verify::audit_write(&mut tx, &ctx.identity, ws, "brew_suggestion", id).await?;
    tx.commit().await?;
    let (batch_id, version) = (batch.id, batch.version);
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/batches/{batch_id}"),
        version,
        &AcceptedSuggestion {
            batch,
            product_id: body.product_id,
            quantity: body.quantity,
            ready_on,
            vessel_id: body.vessel_id,
        },
    ))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/planning/purchase-request",
    tag = "trade",
    operation_id = "planpurchase_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 201,
        description = "The draft request of the materials that the planned batches miss. \
            `409` `nothing_missing` when they are in stock or in a request or order.",
        body = PurchaseRequest, example = json!(request_example())))
)]
pub async fn planpurchase_create(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    lock_plan(&mut tx, ws).await?;
    let today = tank_plan::today(&mut tx, ws).await?;
    let first: Option<NaiveDate> = sqlx::query_scalar(
        "SELECT min(planned_date) FROM batches WHERE stage = 'planned' AND deleted_at IS NULL \
           AND planned_date >= $1",
    )
    .bind(today)
    .fetch_one(&mut *tx)
    .await?;
    let title = format!("Production plan {today}");
    let row = request_for_batches(&mut tx, &ctx, title, first).await?;
    tx.commit().await?;
    Ok(request_created(ws, &row))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/planning/affected-orders",
    tag = "trade",
    operation_id = "planaffected_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "The late batches and fillings and the orders that \
        miss goods because of them", body = AffectedOrders, example = json!(affected_example())))
)]
pub async fn planaffected_list(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Json<AffectedOrders>> {
    ctx.require(VIEW_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let range = range(&mut tx, workspace(&ctx)?, None).await?;
    let batches = open_batches(&mut tx).await?;
    let plans = plans(&mut tx, &ctx, &range, None, &batches).await?;
    let mut answer = AffectedOrders {
        late: Vec::new(),
        orders: Vec::new(),
    };
    for plan in plans.iter().filter(|p| p.supply.iter().any(|s| s.late)) {
        // The same plan without the delay.
        let mut goods = plan.goods.clone();
        goods.supply = plan
            .supply
            .iter()
            .filter_map(|s| {
                let day = if s.late { s.planned_on } else { s.ready_on };
                Some((day?, s.quantity))
            })
            .collect();
        let on_time = calc::run(range.today, &goods);
        for (i, d) in plan.demand.iter().enumerate() {
            let short = plan.outcome.short[i] - on_time.short[i];
            if d.kind == "open_order" && short > 0 {
                answer.orders.push(plan.item(d, short));
            }
        }
        for s in &plan.supply {
            if let (true, Some(planned_on)) = (s.late, s.planned_on) {
                answer.late.push(LateSupply {
                    batch_id: s.batch_id,
                    batch_code: s.batch_code.clone(),
                    packaging_order_id: s.packaging_order_id,
                    product_id: plan.row.id,
                    quantity: s.quantity,
                    planned_on,
                    ready_on: s.ready_on,
                });
            }
        }
    }
    answer.orders.sort_by_key(|o| o.needed_on);
    answer.orders.truncate(MAX_ROWS);
    answer.late.sort_by_key(|l| l.planned_on);
    Ok(Json(answer))
}

// --- minimum stock and standing orders ---------------------------------------------------

#[utoipa::path(
    put,
    path = "/v1/workspaces/{workspace_id}/trade/planning/products/{product_id}/minimum",
    tag = "trade",
    operation_id = "planminimum_put",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("product_id" = Uuid, Path, description = "Active finished product")
    ),
    request_body = NewProductMinimum,
    responses((status = 200, description = "The minimum stock", body = ProductMinimum,
        example = json!({"product_id": "0192f1c07a3b7000800000000000000a", "min_quantity": 10,
            "version": 1})))
)]
pub async fn planminimum_put(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, product_id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<NewProductMinimum>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    if !(0..=MAX_QUANTITY).contains(&body.min_quantity) {
        return Err(issue("/min_quantity", "out_of_range"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    lock_plan(&mut tx, ws).await?;
    check_product(&mut tx, "/product_id", product_id)
        .await
        .map_err(|_| not_found())?;
    let before: Option<ProductMinimum> = sqlx::query_as(
        "SELECT finished_product_id AS product_id, min_quantity, version \
         FROM plan_product_minimums WHERE finished_product_id = $1",
    )
    .bind(product_id)
    .fetch_optional(&mut *tx)
    .await?;
    let (id, row): (Uuid, ProductMinimum) = {
        #[derive(FromRow)]
        struct Row {
            id: Uuid,
            #[sqlx(flatten)]
            row: ProductMinimum,
        }
        let r: Row = sqlx::query_as(
            "INSERT INTO plan_product_minimums AS m (id, workspace_id, finished_product_id, \
                 min_quantity, created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $5) \
             ON CONFLICT (workspace_id, finished_product_id) \
             DO UPDATE SET min_quantity = $4, updated_by = $5 \
             RETURNING m.id, m.finished_product_id AS product_id, m.min_quantity, m.version",
        )
        .bind(Uuid::now_v7())
        .bind(ws)
        .bind(product_id)
        .bind(body.min_quantity)
        .bind(ctx.identity.user_id)
        .fetch_one(&mut *tx)
        .await
        .map_err(constraint_error)?;
        (r.id, r.row)
    };
    audit(&mut tx, &ctx, ws, "plan_minimum", id, before.as_ref(), &row).await?;
    tx.commit().await?;
    Ok(record_response(StatusCode::OK, row.version, &row))
}

#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/trade/planning/standing-orders",
    tag = "trade",
    operation_id = "standingorder_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        StandingFilter,
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`-id` (newest first, default) or `id`")
    ),
    responses((status = 200, description = "A page of standing orders", body = Page<StandingOrder>,
        example = json!({"items": [standing_example()], "next_cursor": null})))
)]
pub async fn standingorder_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<StandingFilter>,
) -> ApiResult<Json<Page<StandingOrder>>> {
    ctx.require(VIEW_PERMISSION)?;
    let paging = paging(&params, &["id"], "-id")?;
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "{STANDING_SELECT} AND ($1::uuid IS NULL OR s.finished_product_id = $1) \
           AND ($2::bool IS NULL OR s.active = $2) \
           AND ($3::uuid IS NULL OR s.id {cmp} $3) ORDER BY s.id {dir} LIMIT $4"
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<StandingOrder> = sqlx::query_as(sql)
        .bind(filter.product_id)
        .bind(filter.active)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    let rows = rows.into_iter().map(|r| r.hide(&ctx)).collect();
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| id_cursor(r.id),
    )))
}

#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/trade/planning/standing-orders",
    tag = "trade",
    operation_id = "standingorder_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewStandingOrder,
    responses((status = 201, description = "The standing order", body = StandingOrder,
        example = json!(standing_example())))
)]
pub async fn standingorder_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<NewStandingOrder>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    check_standing(&body)?;
    let mut tx = ctx.begin(&state.db).await?;
    check_standing_references(&mut tx, &ctx, &body, None).await?;
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO plan_standing_orders (id, workspace_id, name, finished_product_id, \
             customer_id, quantity, weekday, starts_on, ends_on, active, notes, created_by, \
             updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)",
    )
    .bind(id)
    .bind(ws)
    .bind(body.name.trim())
    .bind(body.product_id)
    .bind(body.customer_id)
    .bind(body.quantity)
    .bind(body.weekday)
    .bind(body.starts_on)
    .bind(body.ends_on)
    .bind(body.active)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = standing_order(&mut tx, id, false).await?;
    let value = standing_value(&row);
    audit(&mut tx, &ctx, ws, "standing_order", id, None, &value).await?;
    tx.commit().await?;
    let row = row.hide(&ctx);
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/trade/planning/standing-orders/{id}"),
        row.version,
        &row,
    ))
}

#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/trade/planning/standing-orders/{id}",
    tag = "trade",
    operation_id = "standingorder_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Standing order")
    ),
    request_body(content = Value, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated standing order", body = StandingOrder,
        example = json!(standing_example())))
)]
pub async fn standingorder_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(change): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(MANAGE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let before = standing_order(&mut tx, id, true).await?;
    check_if_match(Concurrency::FieldLww, &headers, before.version, || {
        json!(before.clone().hide(&ctx))
    })?;
    let body: NewStandingOrder = patched(&before, STANDING_FIELDS, &change)?;
    check_standing(&body)?;
    check_standing_references(&mut tx, &ctx, &body, Some(&before)).await?;
    sqlx::query(
        "UPDATE plan_standing_orders SET name = $2, finished_product_id = $3, customer_id = $4, \
             quantity = $5, weekday = $6, starts_on = $7, ends_on = $8, active = $9, notes = $10, \
             updated_by = $11 WHERE id = $1",
    )
    .bind(id)
    .bind(body.name.trim())
    .bind(body.product_id)
    .bind(body.customer_id)
    .bind(body.quantity)
    .bind(body.weekday)
    .bind(body.starts_on)
    .bind(body.ends_on)
    .bind(body.active)
    .bind(&body.notes)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = standing_order(&mut tx, id, false).await?;
    let (old, new) = (standing_value(&before), standing_value(&row));
    audit(&mut tx, &ctx, ws, "standing_order", id, Some(&old), &new).await?;
    tx.commit().await?;
    let row = row.hide(&ctx);
    Ok(record_response(StatusCode::OK, row.version, &row))
}

// --- registry entry ----------------------------------------------------------------------

/// The routes of the module.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}/trade/planning";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(
                &format!("{WS}/brew-suggestions/accept"),
                post(brewsuggestion_accept),
            )
            .route(&format!("{WS}/purchase-request"), post(planpurchase_create))
            .route(&format!("{WS}/standing-orders"), post(standingorder_create)),
    );
    let others = Router::new()
        .route(&format!("{WS}/board"), get(planboard_list))
        .route(
            &format!("{WS}/products/{{product_id}}"),
            get(planproduct_get),
        )
        .route(
            &format!("{WS}/products/{{product_id}}/minimum"),
            put(planminimum_put),
        )
        .route(&format!("{WS}/demand"), get(plandemand_list))
        .route(&format!("{WS}/earliest-delivery"), get(plandelivery_get))
        .route(&format!("{WS}/brew-suggestions"), get(brewsuggestion_list))
        .route(&format!("{WS}/affected-orders"), get(planaffected_list))
        .route(&format!("{WS}/standing-orders"), get(standingorder_list))
        .route(
            &format!("{WS}/standing-orders/{{id}}"),
            patch(standingorder_update),
        );
    crate::authenticated(state, creates.merge(others))
}

mod spec {
    use crate::concurrency::Concurrency;
    use crate::openapi::{OperationSpec, file_op};
    use crate::trade_master::errors::{CREATE, READ, UPDATE};

    const VIEW: Option<&str> = Some(super::VIEW_PERMISSION);
    const MANAGE: Option<&str> = Some(super::MANAGE_PERMISSION);

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("planboard_list", VIEW, None, READ),
        file_op("planproduct_get", VIEW, None, READ),
        file_op("plandemand_list", VIEW, None, READ),
        // Also for `sales.manage`.
        file_op("plandelivery_get", VIEW, None, READ),
        file_op("brewsuggestion_list", VIEW, None, READ),
        // Also needs `batch.plan`.
        file_op("brewsuggestion_accept", MANAGE, None, CREATE),
        // Also needs `purchasing.request`.
        file_op("planpurchase_create", MANAGE, None, CREATE),
        file_op("planaffected_list", VIEW, None, READ),
        file_op("planminimum_put", MANAGE, None, UPDATE),
        file_op("standingorder_list", VIEW, None, READ),
        file_op("standingorder_create", MANAGE, None, CREATE),
        file_op(
            "standingorder_update",
            MANAGE,
            Some(Concurrency::FieldLww),
            UPDATE,
        ),
    ];
}

#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        planboard_list,
        planproduct_get,
        plandemand_list,
        plandelivery_get,
        brewsuggestion_list,
        brewsuggestion_accept,
        planpurchase_create,
        planaffected_list,
        planminimum_put,
        standingorder_list,
        standingorder_create,
        standingorder_update
    ),
    components(schemas(
        PlanWeek,
        PlanProduct,
        PlanProductDetail,
        DemandItem,
        SupplyItem,
        SalesForecast,
        EarliestDelivery,
        BrewSuggestion,
        AcceptSuggestion,
        AcceptedSuggestion,
        LateSupply,
        AffectedOrders,
        StandingOrder,
        NewStandingOrder,
        ProductMinimum,
        NewProductMinimum
    ))
)]
struct ModuleDoc;

/// Registry entry.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "planning",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
