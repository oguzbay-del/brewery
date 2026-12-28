//! Batch cost report (spec 08 §1.5): litre cost of the completed batches, the average, and the
//! batches that are far from the median of their recipe.
//!
//! The API does not calculate. It reads the stock ledger and the packaged volumes, maps them to
//! one engine request (`BreweryService.BatchCostReport`) and maps the answer back.
//!
//! - Actual cost (spec 08 §1.2): the `consume` movements of the batch times the unit cost of the
//!   lot. A lot without a unit cost uses the newest purchase price of the ingredient, or else the
//!   ingredient price (per kg, `kg` lots only); the batch is then `estimated`.
//! - A batch that was merged into another batch gives its consumption to that batch.
//! - Litres: the packaged volume (`packaging_run_lines`), or else the actual volume of the batch.
//! - The money of one answer is in one currency: the currency of most lots. A batch with a line
//!   without a price in that currency is `incomplete` and has no part in averages and medians.
//! - Water, energy and packaging material are not in the cost: the database has no price for them.
//!
//! Permission: `recipe.view` and `cost.view`.

use std::collections::{BTreeSet, HashMap};

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::get,
};
use chrono::{Days, NaiveDate};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    context::RequestContext,
    engine::{CalcScope, proto},
    error::{ApiQuery, ApiResult},
    library::{issue, not_found, workspace},
    recipe_cost::main_currency,
    stock::COST_PERMISSION,
};

/// Newest batches that one report reads.
const MAX_BATCHES: usize = 200;
/// Days of the default range.
const DEFAULT_DAYS: u64 = 365;
/// Deviation from the recipe median that marks a batch, percent (spec 08 §1.5).
const THRESHOLD_PCT: &str = "15";
const ESTIMATE_LOT: &str = "estimate";

/// Query of `batch_cost_report`.
#[derive(Debug, Deserialize)]
pub struct BatchCostQuery {
    /// First day of completion. Default: 365 days before `to`.
    pub from: Option<NaiveDate>,
    /// Last day of completion. Default: today in the workspace time zone.
    pub to: Option<NaiveDate>,
    /// Only the batches of this recipe.
    pub recipe_id: Option<Uuid>,
}

/// A recipe that has completed batches in the range.
#[derive(Debug, Serialize, ToSchema)]
pub struct BatchCostRecipe {
    /// The recipe.
    pub id: Uuid,
    /// Name of the recipe.
    pub name: String,
}

/// One batch of the report.
#[derive(Debug, Serialize, ToSchema)]
pub struct BatchCostItem {
    /// The batch.
    pub batch_id: Uuid,
    /// Batch number.
    pub code: String,
    /// Name of the batch.
    pub name: String,
    /// The recipe.
    pub recipe_id: Uuid,
    /// Name of the recipe.
    pub recipe_name: String,
    /// Day of completion in the workspace time zone.
    pub date: NaiveDate,
    /// `ok`, `incomplete` (a price is missing), `no_price`, `no_consumption` (no stock
    /// deduction) or `no_volume`.
    pub status: String,
    /// Divisor of the litre cost, L.
    pub volume_l: Option<f64>,
    /// True when `volume_l` is the packaged volume, false for the actual batch volume.
    pub packaged: bool,
    /// Ingredient cost, decimal text with 2 decimals.
    pub total_cost: Option<String>,
    /// Cost per litre, decimal text with 3 decimals.
    pub cost_per_l: Option<String>,
    /// Median litre cost of the recipe; `null` below 3 complete batches.
    pub baseline_per_l: Option<String>,
    /// Deviation from the median, percent with 1 decimal.
    pub deviation_pct: Option<String>,
    /// The deviation is at or above `threshold_pct`.
    pub outlier: bool,
    /// True when a lot without a unit cost uses the last purchase price.
    pub estimated: bool,
}

/// The batch cost report.
#[derive(Debug, Serialize, ToSchema)]
pub struct BatchCostSummary {
    /// First day of the range.
    pub from: NaiveDate,
    /// Last day of the range.
    pub to: NaiveDate,
    /// ISO 4217 currency of the money values; `null` when no lot has a price.
    pub currency: Option<String>,
    /// Total cost of the complete batches.
    pub total_cost: Option<String>,
    /// Litres of the complete batches.
    pub volume_l: Option<String>,
    /// `total_cost / volume_l`.
    pub cost_per_l: Option<String>,
    /// Deviation from the recipe median that marks a batch, percent.
    pub threshold_pct: String,
    /// The recipes of the range (also with a recipe filter).
    pub recipes: Vec<BatchCostRecipe>,
    /// The batches, oldest first.
    pub batches: Vec<BatchCostItem>,
    /// True when the range has more batches than one report reads; the oldest are not here.
    pub truncated: bool,
}

#[derive(Debug, FromRow)]
struct BatchRow {
    id: Uuid,
    code: String,
    name: String,
    recipe_id: Uuid,
    recipe_name: String,
    date: NaiveDate,
    packaged_l: Option<f64>,
    actual_volume_l: Option<f64>,
}

/// The consumption of one lot by one batch.
#[derive(Debug, FromRow)]
struct UseRow {
    batch_id: Uuid,
    ingredient_id: Uuid,
    lot_id: Uuid,
    unit: String,
    quantity: String,
    unit_cost: Option<String>,
    cost_currency: Option<String>,
}

/// Last purchase prices: (ingredient, unit, currency) to unit price.
type Prices = HashMap<(Uuid, String, String), String>;

async fn batches(
    tx: &mut PgConnection,
    ws: Uuid,
    from: NaiveDate,
    to: NaiveDate,
) -> ApiResult<Vec<BatchRow>> {
    let limit = i64::try_from(MAX_BATCHES + 1).unwrap_or(i64::MAX);
    Ok(sqlx::query_as(
        "SELECT b.id, b.code, b.name, r.id AS recipe_id, r.name AS recipe_name, d.date, \
                p.litres AS packaged_l, b.actual_volume_l \
         FROM batches b \
         JOIN workspaces w ON w.id = b.workspace_id \
         JOIN recipe_versions v ON v.workspace_id = b.workspace_id AND v.id = b.recipe_version_id \
         JOIN recipes r ON r.workspace_id = v.workspace_id AND r.id = v.recipe_id \
         LEFT JOIN LATERAL ( \
             SELECT sum(l.volume_l) AS litres, max(pr.packaged_at) AS last_at \
             FROM batches s \
             JOIN packaging_run_lines l ON l.workspace_id = s.workspace_id AND l.batch_id = s.id \
             JOIN packaging_runs pr ON pr.workspace_id = l.workspace_id AND pr.id = l.run_id \
             WHERE s.workspace_id = b.workspace_id \
               AND (s.id = b.id OR s.merged_into_batch_id = b.id) \
               AND l.deleted_at IS NULL AND pr.deleted_at IS NULL) p ON true \
         CROSS JOIN LATERAL ( \
             SELECT (COALESCE(b.completed_at, p.last_at, b.started_at, b.created_at) \
                     AT TIME ZONE w.time_zone)::date AS date) d \
         WHERE b.workspace_id = $1 AND b.deleted_at IS NULL AND b.merged_into_batch_id IS NULL \
           AND b.stage = 'completed' AND d.date BETWEEN $2 AND $3 \
         ORDER BY d.date DESC, b.id DESC LIMIT $4",
    )
    .bind(ws)
    .bind(from)
    .bind(to)
    .bind(limit)
    .fetch_all(tx)
    .await?)
}

async fn consumption(tx: &mut PgConnection, ws: Uuid, ids: &[Uuid]) -> ApiResult<Vec<UseRow>> {
    Ok(sqlx::query_as(
        "SELECT COALESCE(b.merged_into_batch_id, b.id) AS batch_id, l.ingredient_id, \
                l.id AS lot_id, l.unit, \
                round((-sum(m.quantity))::numeric, 6)::text AS quantity, \
                l.unit_cost::text AS unit_cost, l.cost_currency \
         FROM stock_movements m \
         JOIN batches b ON b.workspace_id = m.workspace_id AND b.id = m.batch_id \
         JOIN stock_lots l ON l.workspace_id = m.workspace_id AND l.id = m.lot_id \
         WHERE m.workspace_id = $1 AND m.kind = 'consume' \
           AND (b.id = ANY($2) OR b.merged_into_batch_id = ANY($2)) \
         GROUP BY 1, l.ingredient_id, l.id, l.unit, l.unit_cost, l.cost_currency \
         HAVING round((-sum(m.quantity))::numeric, 6) > 0 \
         ORDER BY 1, l.id",
    )
    .bind(ws)
    .bind(ids)
    .fetch_all(tx)
    .await?)
}

/// The last purchase prices of the ingredients whose lots have no unit cost.
async fn last_prices(tx: &mut PgConnection, ws: Uuid, uses: &[UseRow]) -> ApiResult<Prices> {
    let ids: Vec<Uuid> = uses
        .iter()
        .filter(|u| u.unit_cost.is_none())
        .map(|u| u.ingredient_id)
        .collect();
    let mut prices = Prices::new();
    if ids.is_empty() {
        return Ok(prices);
    }
    let list: Vec<(Uuid, String, String)> = sqlx::query_as(
        "SELECT id, price_currency::text, price::text FROM ingredients \
         WHERE id = ANY($1) AND deleted_at IS NULL AND price IS NOT NULL",
    )
    .bind(&ids)
    .fetch_all(&mut *tx)
    .await?;
    for (id, currency, price) in list {
        prices.insert((id, "kg".to_owned(), currency), price);
    }
    // A lot price is newer information than the ingredient price, so it replaces it.
    let lots: Vec<(Uuid, String, String, String)> = sqlx::query_as(
        "SELECT DISTINCT ON (ingredient_id, unit, cost_currency) \
                ingredient_id, unit, cost_currency::text, unit_cost::text \
         FROM stock_lots \
         WHERE workspace_id = $1 AND ingredient_id = ANY($2) AND unit_cost IS NOT NULL \
           AND deleted_at IS NULL \
         ORDER BY ingredient_id, unit, cost_currency, received_on DESC NULLS LAST, \
             created_at DESC, id DESC",
    )
    .bind(ws)
    .bind(&ids)
    .fetch_all(tx)
    .await?;
    for (id, unit, currency, price) in lots {
        prices.insert((id, unit, currency), price);
    }
    Ok(prices)
}

/// The days of the report: the query, or else the last 365 days in the workspace time zone.
async fn range(
    tx: &mut PgConnection,
    ws: Uuid,
    query: &BatchCostQuery,
) -> ApiResult<(NaiveDate, NaiveDate)> {
    let to = match query.to {
        Some(day) => day,
        None => sqlx::query_scalar(
            "SELECT (now() AT TIME ZONE time_zone)::date FROM workspaces WHERE id = $1",
        )
        .bind(ws)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)?,
    };
    let from = match query.from {
        Some(day) => day,
        None => to
            .checked_sub_days(Days::new(DEFAULT_DAYS))
            .ok_or_else(|| issue("/to", "out_of_range"))?,
    };
    if from > to {
        return Err(issue("/from", "out_of_range"));
    }
    Ok((from, to))
}

/// The engine input of one batch and its state before the calculation.
struct Prepared {
    status: &'static str,
    estimated: bool,
    volume_l: Option<f64>,
    input: Option<proto::ReportBatch>,
}

fn prepare(
    batch: &BatchRow,
    uses: &[&UseRow],
    prices: &Prices,
    currency: Option<&str>,
) -> Prepared {
    let volume_l = batch
        .packaged_l
        .or(batch.actual_volume_l)
        .filter(|v| *v > 0.0);
    let mut ingredients = Vec::new();
    let mut unpriced = 0;
    let mut estimated = false;
    for u in uses {
        let own = u
            .unit_cost
            .as_ref()
            .filter(|_| u.cost_currency.as_deref() == currency);
        let price = own.cloned().or_else(|| {
            // A lot with a price in another currency is not replaced by an older price.
            if u.unit_cost.is_some() {
                return None;
            }
            let key = (u.ingredient_id, u.unit.clone(), currency?.to_owned());
            prices.get(&key).cloned()
        });
        let Some(unit_price) = price else {
            unpriced += 1;
            continue;
        };
        let lot = if own.is_some() {
            u.lot_id.to_string()
        } else {
            estimated = true;
            ESTIMATE_LOT.to_owned()
        };
        ingredients.push(proto::CostIngredient {
            name: u.lot_id.to_string(),
            lots: vec![proto::StockLot {
                lot,
                remaining: u.quantity.clone(),
                unit_price,
            }],
            quantity: u.quantity.clone(),
        });
    }
    let status = if uses.is_empty() {
        "no_consumption"
    } else if ingredients.is_empty() {
        "no_price"
    } else if volume_l.is_none() {
        "no_volume"
    } else if unpriced > 0 {
        "incomplete"
    } else {
        "ok"
    };
    let input = volume_l
        .filter(|_| !ingredients.is_empty())
        .map(|volume| proto::ReportBatch {
            id: batch.id.to_string(),
            group: batch.recipe_id.to_string(),
            comparable: unpriced == 0,
            cost: Some(proto::BatchCostRequest {
                ingredients,
                pack_units: "0".to_owned(),
                pack_unit_cost: "0".to_owned(),
                packaged_l: volume.to_string(),
                ..Default::default()
            }),
        });
    Prepared {
        status,
        estimated,
        volume_l,
        input,
    }
}

/// Joins the engine rows to the batches.
fn items(
    rows: Vec<BatchRow>,
    prepared: Vec<Prepared>,
    output: Option<&proto::BatchCostReportResponse>,
) -> Vec<BatchCostItem> {
    let mut calculated: HashMap<&str, &proto::ReportRow> = output
        .into_iter()
        .flat_map(|o| &o.batches)
        .map(|r| (r.id.as_str(), r))
        .collect();
    rows.into_iter()
        .zip(prepared)
        .map(|(row, p)| {
            let result = calculated.remove(row.id.to_string().as_str());
            let cost = result.and_then(|r| r.cost.as_ref());
            BatchCostItem {
                batch_id: row.id,
                code: row.code,
                name: row.name,
                recipe_id: row.recipe_id,
                recipe_name: row.recipe_name,
                date: row.date,
                status: p.status.to_owned(),
                volume_l: p.volume_l,
                packaged: row.packaged_l.is_some(),
                total_cost: cost.map(|c| c.total_cost.clone()),
                cost_per_l: cost.map(|c| c.cost_per_l.clone()),
                baseline_per_l: result.and_then(|r| r.baseline_per_l.clone()),
                deviation_pct: result.and_then(|r| r.deviation_pct.clone()),
                outlier: result.is_some_and(|r| r.outlier),
                estimated: p.estimated,
            }
        })
        .collect()
}

/// Reports the litre cost of the completed batches and the batches far from their recipe median.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/batch-costs",
    tag = "batches",
    operation_id = "batch_cost_report",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("from" = Option<NaiveDate>, Query, description = "First day of completion"),
        ("to" = Option<NaiveDate>, Query, description = "Last day of completion"),
        ("recipe_id" = Option<Uuid>, Query, description = "Only this recipe")
    ),
    responses((status = 200, description = "Actual ingredient cost of the completed batches \
        (spec 08 §1.5). Needs `recipe.view` and `cost.view`. Money values are decimal text",
        body = BatchCostSummary,
        example = json!({"from": "2025-12-28", "to": "2026-12-28", "currency": "USD",
            "total_cost": "72.00", "volume_l": "60", "cost_per_l": "1.200",
            "threshold_pct": "15", "truncated": false,
            "recipes": [{"id": "0192f1c07a3b7000800000000000000a", "name": "Pale Ale"}],
            "batches": [{"batch_id": "0192f1c07a3b7000800000000000000b", "code": "B-12",
            "name": "", "recipe_id": "0192f1c07a3b7000800000000000000a",
            "recipe_name": "Pale Ale", "date": "2026-12-01", "status": "ok", "volume_l": 20.0,
            "packaged": true, "total_cost": "30.00", "cost_per_l": "1.500",
            "baseline_per_l": "1.100", "deviation_pct": "36.4", "outlier": true,
            "estimated": false}]})))
)]
pub async fn batch_cost_report(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(_ws): Path<Uuid>,
    ApiQuery(query): ApiQuery<BatchCostQuery>,
) -> ApiResult<Json<BatchCostSummary>> {
    ctx.require(crate::batches::READ_PERMISSION)?;
    ctx.require(COST_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let (from, to) = range(&mut tx, ws, &query).await?;

    let mut rows = batches(&mut tx, ws, from, to).await?;
    let truncated = rows.len() > MAX_BATCHES;
    rows.truncate(MAX_BATCHES);
    rows.reverse();
    let recipes: BTreeSet<(String, Uuid)> = rows
        .iter()
        .map(|r| (r.recipe_name.clone(), r.recipe_id))
        .collect();
    if let Some(recipe) = query.recipe_id {
        rows.retain(|r| r.recipe_id == recipe);
    }

    let ids: Vec<Uuid> = rows.iter().map(|r| r.id).collect();
    let uses = consumption(&mut tx, ws, &ids).await?;
    let prices = last_prices(&mut tx, ws, &uses).await?;
    let currency = main_currency(
        &uses
            .iter()
            .filter_map(|u| u.cost_currency.as_deref())
            .collect::<Vec<_>>(),
    )
    // No used lot has a price: the currency of the last purchase prices.
    .or_else(|| prices.keys().map(|k| k.2.clone()).min());
    let mut by_batch: HashMap<Uuid, Vec<&UseRow>> = HashMap::new();
    for u in &uses {
        by_batch.entry(u.batch_id).or_default().push(u);
    }
    let prepared: Vec<Prepared> = rows
        .iter()
        .map(|row| {
            let lots = by_batch.get(&row.id).map_or(&[][..], Vec::as_slice);
            prepare(row, lots, &prices, currency.as_deref())
        })
        .collect();

    let request = proto::BatchCostReportRequest {
        batches: prepared.iter().filter_map(|p| p.input.clone()).collect(),
        outlier_threshold_pct: THRESHOLD_PCT.to_owned(),
    };
    let output = if request.batches.is_empty() {
        None
    } else {
        let scope = CalcScope::new(ws, Some(ctx.identity.user_id));
        let done = state
            .engine
            .calculate(
                &mut tx,
                &scope,
                "batch_cost_report",
                request,
                |ch, r| async move {
                    proto::brewery_service_client::BreweryServiceClient::new(ch)
                        .batch_cost_report(r)
                        .await
                },
            )
            .await?;
        Some(done.output)
    };
    tx.commit().await?;

    let items = items(rows, prepared, output.as_ref());
    let summary = output.as_ref().filter(|o| o.average_per_l.is_some());
    Ok(Json(BatchCostSummary {
        from,
        to,
        currency,
        total_cost: summary.map(|o| o.total_cost.clone()),
        volume_l: summary.map(|o| o.packaged_l.clone()),
        cost_per_l: summary.and_then(|o| o.average_per_l.clone()),
        threshold_pct: THRESHOLD_PCT.to_owned(),
        recipes: recipes
            .into_iter()
            .map(|(name, id)| BatchCostRecipe { id, name })
            .collect(),
        batches: items,
        truncated,
    }))
}

/// Routes of this module.
pub fn routes(state: &AppState) -> Router<AppState> {
    crate::authenticated(
        state,
        Router::new().route("/v1/workspaces/{ws}/batch-costs", get(batch_cost_report)),
    )
}

// --- registry entry ----------------------------------------------------------------------

/// Operation specs of this module (rows for `crate::openapi`).
mod spec {
    use crate::error::ErrorCode::{
        self, CalculationFailed, Forbidden, Internal, NotFound, RateLimited, Unauthenticated,
        Unavailable, UpgradeRequired, ValidationFailed,
    };
    use crate::openapi::{OperationSpec, file_op};

    const CALC: &[ErrorCode] = &[
        Unauthenticated,
        Forbidden,
        NotFound,
        ValidationFailed,
        CalculationFailed,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    pub(super) const OPERATIONS: &[OperationSpec] =
        &[file_op("batch_cost_report", Some("cost.view"), None, CALC)];
}

/// `OpenAPI` fragment of this module; `crate::openapi` merges it.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(batch_cost_report),
    components(schemas(BatchCostSummary, BatchCostItem, BatchCostRecipe))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "batch_cost_report",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
