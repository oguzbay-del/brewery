//! Recipe cost per litre (#1878, E02 cost line): the engine batch cost (`BreweryService.BatchCost`,
//! spec 08 §1.2–1.4) for the lines of one recipe version.
//!
//! The API does not calculate. It reads the recipe lines, the stock lots and the ingredient
//! prices, maps them to the engine request and maps the answer back (the pattern of
//! `crate::tools`). Prices (spec 08 §1):
//!
//! - Each line with a library or workspace ingredient draws FIFO from the stock lots of that
//!   ingredient in acceptance order (`received_on`, then creation), lots with a unit cost in the
//!   unit of the line only (`kg` for fermentables and hops, `count` for yeast packs, `kg` or `l`
//!   for other ingredients). Lines of one ingredient share its lots: a line draws only what the
//!   lines before it left, as the stock deduction of the batch does.
//! - The part that the stock does not cover uses the last purchase price: the unit cost of the
//!   newest lot in the currency of the line, or else the ingredient price (per kg, `kg` lines
//!   only). The engine gets it as a
//!   last lot named `estimate`; the line is then `estimated`.
//! - The money of one answer is in one currency: the currency of most priced lines. Lines in
//!   another currency, lines without an ingredient and lines without a price are in `unpriced`.
//! - Water, energy and packaging are off (spec 08 §1.3 default). The litre cost divides by the
//!   batch volume of the version (the recipe has no packaged volume yet).
//!
//! Permission: `recipe.view` and `cost.view`; cost values never go to a member without
//! `cost.view` (plan › roles).

use std::collections::HashMap;

use axum::{
    Json, Router,
    extract::{Path, State},
    routing::post,
};
use serde::Serialize;
use serde_json::Value;
use sqlx::PgConnection;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    context::RequestContext,
    engine::{CalcScope, Source, proto},
    error::ApiResult,
    library::workspace,
    recipes::version_json,
    stock::COST_PERMISSION,
};

/// Lot name of the last purchase price (the part that the stock does not cover).
const ESTIMATE_LOT: &str = "estimate";

/// One priced line of the recipe cost.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct RecipeCostLine {
    /// The recipe line.
    pub line_id: Uuid,
    /// `fermentable`, `hop`, `yeast` or `misc`.
    pub kind: String,
    /// Name of the line.
    pub name: String,
    /// Quantity of the line in `unit`.
    pub quantity: f64,
    /// `kg`, `l` or `count`.
    pub unit: String,
    /// Cost of the line, decimal text with 2 decimals (sum of the rounded FIFO rows).
    pub cost: String,
    /// Quantity that neither the stock nor a last purchase price covers, decimal text (`0` when
    /// covered). This part has no cost.
    pub missing: String,
    /// True when a part uses the last purchase price instead of a stock lot.
    pub estimated: bool,
}

/// A recipe line without a cost.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct RecipeCostSkipped {
    /// The recipe line.
    pub line_id: Uuid,
    /// `fermentable`, `hop`, `yeast` or `misc`.
    pub kind: String,
    /// Name of the line.
    pub name: String,
    /// `no_ingredient` (no library or workspace ingredient), `no_price` (no lot cost and no
    /// ingredient price) or `other_currency` (the price is in another currency).
    pub reason: String,
}

/// Cost of one recipe version.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct RecipeCost {
    /// Engine version; `null` when no line has a price (no engine call).
    pub engine_version: Option<String>,
    /// ISO 4217 currency of the money values; `null` when no line has a price.
    pub currency: Option<String>,
    /// Batch volume of the version, L: the divisor of `cost_per_l`.
    pub volume_l: f64,
    /// Sum of the line costs, decimal text with 2 decimals; `null` when no line has a price.
    pub ingredients_cost: Option<String>,
    /// Total cost (ingredients only: water, energy and packaging are off), decimal text.
    pub total_cost: Option<String>,
    /// Cost per litre of the batch volume, decimal text with 3 decimals.
    pub cost_per_l: Option<String>,
    /// True when one or more lines use a last purchase price.
    pub estimated: bool,
    /// The priced lines, in recipe order (fermentables, hops, yeasts, others).
    pub lines: Vec<RecipeCostLine>,
    /// The lines without a cost.
    pub unpriced: Vec<RecipeCostSkipped>,
    /// `engine`, `redis` or `database` (where the engine result came from); `null` without an
    /// engine call.
    pub source: Option<String>,
}

/// One recipe line as the cost reads it.
struct Line {
    id: Uuid,
    kind: &'static str,
    name: String,
    ingredient: Option<Uuid>,
    quantity: f64,
    unit: &'static str,
}

/// One stock lot with a unit cost.
#[derive(sqlx::FromRow)]
struct LotRow {
    ingredient_id: Uuid,
    id: Uuid,
    unit: String,
    quantity: f64,
    unit_cost: String,
    cost_currency: String,
}

/// The price inputs of one line.
struct Priced<'a> {
    /// The lots of the ingredient in the unit of the line, acceptance order (empty lots too).
    lots: Vec<&'a LotRow>,
    /// Ingredient price per kg and its currency (`kg` lines only).
    list_price: Option<&'a (String, String)>,
}

impl<'a> Priced<'a> {
    /// The currency of the first lot with stock, or else of the last purchase price.
    fn currency(&self) -> Option<&'a str> {
        self.lots
            .iter()
            .find(|l| l.quantity > 0.0)
            .or(self.lots.last())
            .map(|l| l.cost_currency.as_str())
            .or(self.list_price.map(|p| p.1.as_str()))
    }

    /// The last purchase price in `currency`: the newest lot, or else the ingredient price.
    fn last_price(&self, currency: &str) -> Option<&'a str> {
        self.lots
            .iter()
            .rev()
            .find(|l| l.cost_currency == currency)
            .map(|l| l.unit_cost.as_str())
            .or(self
                .list_price
                .filter(|p| p.1 == currency)
                .map(|p| p.0.as_str()))
    }
}

/// Removes the floating point noise of a subtraction (stock quantities have fewer decimals).
fn clean(quantity: f64) -> f64 {
    (quantity * 1e9).round() / 1e9
}

fn text(v: &Value, key: &str) -> String {
    v.get(key)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_owned()
}

fn num(v: &Value, key: &str) -> f64 {
    v.get(key).and_then(Value::as_f64).unwrap_or(0.0)
}

fn uuid_of(v: &Value, key: &str) -> Option<Uuid> {
    v.get(key)
        .and_then(Value::as_str)
        .and_then(|s| Uuid::parse_str(s).ok())
}

/// The lines of the version with their quantity and stock unit.
fn lines(v: &Value) -> Vec<Line> {
    let mut out = Vec::new();
    let section = |key: &str| {
        v.get(key)
            .and_then(Value::as_array)
            .cloned()
            .unwrap_or_default()
    };
    let mut push = |l: &Value, kind: &'static str, quantity: f64, unit: &'static str| {
        if let Some(id) = uuid_of(l, "id") {
            out.push(Line {
                id,
                kind,
                name: text(l, "name"),
                ingredient: uuid_of(l, "ingredient_id"),
                quantity,
                unit,
            });
        }
    };
    for l in section("fermentables") {
        push(&l, "fermentable", num(&l, "amount_kg"), "kg");
    }
    for l in section("hops") {
        push(&l, "hop", num(&l, "amount_kg"), "kg");
    }
    for l in section("yeasts") {
        push(&l, "yeast", num(&l, "packs"), "count");
    }
    for l in section("miscs") {
        let liquid = l.get("is_liquid").and_then(Value::as_bool).unwrap_or(false);
        push(
            &l,
            "misc",
            num(&l, "amount"),
            if liquid { "l" } else { "kg" },
        );
    }
    out
}

fn skipped(l: &Line, reason: &str) -> RecipeCostSkipped {
    RecipeCostSkipped {
        line_id: l.id,
        kind: l.kind.to_owned(),
        name: l.name.clone(),
        reason: reason.to_owned(),
    }
}

/// The currency that most lines use; on a tie the first one in line order.
pub(crate) fn main_currency(currencies: &[&str]) -> Option<String> {
    let mut counts: Vec<(&str, usize)> = Vec::new();
    for c in currencies {
        match counts.iter_mut().find(|(k, _)| k == c) {
            Some((_, n)) => *n += 1,
            None => counts.push((c, 1)),
        }
    }
    let best = counts.iter().map(|(_, n)| *n).max()?;
    counts
        .into_iter()
        .find(|(_, n)| *n == best)
        .map(|(c, _)| c.to_owned())
}

/// The stock lots with a unit cost and the ingredient prices of the lines.
async fn load_prices(
    tx: &mut PgConnection,
    ws: Uuid,
    all: &[Line],
) -> ApiResult<(Vec<LotRow>, HashMap<Uuid, (String, String)>)> {
    let ingredient_ids: Vec<Uuid> = all.iter().filter_map(|l| l.ingredient).collect();
    let lots: Vec<LotRow> = sqlx::query_as(
        "SELECT ingredient_id, id, unit, quantity, unit_cost::text AS unit_cost, cost_currency
         FROM stock_lots
         WHERE workspace_id = $1 AND ingredient_id = ANY($2) AND deleted_at IS NULL
           AND unit_cost IS NOT NULL
         ORDER BY ingredient_id, received_on NULLS LAST, created_at, id",
    )
    .bind(ws)
    .bind(&ingredient_ids)
    .fetch_all(&mut *tx)
    .await?;
    let list_prices: HashMap<Uuid, (String, String)> = sqlx::query_as::<_, (Uuid, String, String)>(
        "SELECT id, price::text, price_currency FROM ingredients
         WHERE id = ANY($1) AND deleted_at IS NULL AND price IS NOT NULL",
    )
    .bind(&ingredient_ids)
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .map(|(id, price, currency)| (id, (price, currency)))
    .collect();
    Ok((lots, list_prices))
}

/// The engine request and the line lists (spec 08 §1 price rules, see the module notes).
struct Prepared<'a> {
    request: proto::BatchCostRequest,
    priced: Vec<&'a Line>,
    unpriced: Vec<RecipeCostSkipped>,
    currency: Option<String>,
}

fn prepare<'a>(
    all: &'a [Line],
    lots: &[LotRow],
    list_prices: &HashMap<Uuid, (String, String)>,
    volume_l: f64,
) -> Prepared<'a> {
    // The price inputs of each line, before the currency choice.
    let mut unpriced = Vec::new();
    let mut candidates: Vec<(&Line, Priced, &str)> = Vec::new();
    for line in all.iter().filter(|l| l.quantity > 0.0) {
        let Some(ingredient) = line.ingredient else {
            unpriced.push(skipped(line, "no_ingredient"));
            continue;
        };
        let p = Priced {
            lots: lots
                .iter()
                .filter(|l| l.ingredient_id == ingredient && l.unit == line.unit)
                .collect(),
            list_price: list_prices.get(&ingredient).filter(|_| line.unit == "kg"),
        };
        match p.currency() {
            Some(currency) => candidates.push((line, p, currency)),
            None => unpriced.push(skipped(line, "no_price")),
        }
    }
    let currency = main_currency(&candidates.iter().map(|c| c.2).collect::<Vec<_>>());

    let mut request = proto::BatchCostRequest {
        pack_units: "0".to_owned(),
        pack_unit_cost: "0".to_owned(),
        packaged_l: volume_l.to_string(),
        ..Default::default()
    };
    let mut priced: Vec<&Line> = Vec::new();
    // The quantity that the lines before the current one left in each lot.
    let mut left: HashMap<Uuid, f64> = lots.iter().map(|l| (l.id, l.quantity)).collect();
    for (line, p, line_currency) in candidates {
        if Some(line_currency) != currency.as_deref() {
            unpriced.push(skipped(line, "other_currency"));
            continue;
        }
        let mut engine_lots = Vec::new();
        let mut need = line.quantity;
        for lot in p.lots.iter().filter(|l| l.cost_currency == line_currency) {
            let remaining = left.entry(lot.id).or_default();
            if need <= 0.0 || *remaining <= 0.0 {
                continue;
            }
            engine_lots.push(proto::StockLot {
                lot: lot.id.to_string(),
                remaining: remaining.to_string(),
                unit_price: lot.unit_cost.clone(),
            });
            let take = remaining.min(need);
            *remaining = clean(*remaining - take);
            need = clean(need - take);
        }
        if let Some(price) = p.last_price(line_currency) {
            engine_lots.push(proto::StockLot {
                lot: ESTIMATE_LOT.to_owned(),
                remaining: line.quantity.to_string(),
                unit_price: price.to_owned(),
            });
        }
        request.ingredients.push(proto::CostIngredient {
            name: line.id.to_string(),
            lots: engine_lots,
            quantity: line.quantity.to_string(),
        });
        priced.push(line);
    }
    Prepared {
        request,
        priced,
        unpriced,
        currency,
    }
}

/// Calculates the cost of a recipe version with the engine batch cost: FIFO stock lots, the last
/// purchase price for the part that the stock does not cover, cost per litre of the batch volume.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/recipe-versions/{id}/cost",
    tag = "recipes",
    operation_id = "recipe_version_cost",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe version")
    ),
    responses((status = 200, description = "The cost of the version (engine `BatchCost`, spec \
        08 §1). Needs `recipe.view` and `cost.view`. Money values are decimal text", body = RecipeCost,
        example = json!({"engine_version": "0.1.1", "currency": "USD", "volume_l": 23.0,
            "ingredients_cost": "42.35", "total_cost": "42.35", "cost_per_l": "1.841",
            "estimated": true, "lines": [{"line_id": "0192f1c07a3b7000800000000000000a",
            "kind": "fermentable", "name": "Pale Ale malt", "quantity": 4.5, "unit": "kg",
            "cost": "9.00", "missing": "0", "estimated": false}],
            "unpriced": [{"line_id": "0192f1c07a3b7000800000000000000b", "kind": "misc",
            "name": "Irish moss", "reason": "no_price"}], "source": "engine"})))
)]
pub async fn recipe_version_cost(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<RecipeCost>> {
    ctx.require("recipe.view")?;
    ctx.require(COST_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let v = version_json(&mut tx, id).await?;
    let volume_l = num(&v, "batch_volume_l");
    let all = lines(&v);
    let (lots, list_prices) = load_prices(&mut tx, ws, &all).await?;
    let Prepared {
        request,
        priced,
        unpriced,
        currency,
    } = prepare(&all, &lots, &list_prices, volume_l);

    if priced.is_empty() {
        tx.commit().await?;
        return Ok(Json(RecipeCost {
            engine_version: None,
            currency: None,
            volume_l,
            ingredients_cost: None,
            total_cost: None,
            cost_per_l: None,
            estimated: false,
            lines: Vec::new(),
            unpriced,
            source: None,
        }));
    }
    let scope = CalcScope::new(ws, Some(ctx.identity.user_id));
    let done = state
        .engine
        .calculate(
            &mut tx,
            &scope,
            "recipe_cost",
            request,
            |ch, r| async move {
                proto::brewery_service_client::BreweryServiceClient::new(ch)
                    .batch_cost(r)
                    .await
            },
        )
        .await?;
    tx.commit().await?;
    let out = done.output;
    let lines: Vec<RecipeCostLine> = priced
        .iter()
        .zip(&out.ingredients)
        .map(|(line, cost)| RecipeCostLine {
            line_id: line.id,
            kind: line.kind.to_owned(),
            name: line.name.clone(),
            quantity: line.quantity,
            unit: line.unit.to_owned(),
            cost: cost.cost.clone(),
            missing: cost.missing.clone(),
            estimated: cost.rows.iter().any(|r| r.lot == ESTIMATE_LOT),
        })
        .collect();
    let source = match done.source {
        Source::Redis => "redis",
        Source::Database => "database",
        Source::Engine => "engine",
    };
    Ok(Json(RecipeCost {
        engine_version: Some(done.engine_version),
        currency,
        volume_l,
        ingredients_cost: Some(out.ingredients_cost),
        total_cost: Some(out.total_cost),
        cost_per_l: Some(out.cost_per_l),
        estimated: lines.iter().any(|l| l.estimated),
        lines,
        unpriced,
        source: Some(source.to_owned()),
    }))
}

/// Routes of this module.
pub fn routes(state: &AppState) -> Router<AppState> {
    crate::authenticated(
        state,
        Router::new().route(
            "/v1/workspaces/{ws}/recipe-versions/{id}/cost",
            post(recipe_version_cost),
        ),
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

    pub(super) const OPERATIONS: &[OperationSpec] = &[file_op(
        "recipe_version_cost",
        Some("cost.view"),
        None,
        CALC,
    )];
}

/// `OpenAPI` fragment of this module; `crate::openapi` merges it.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(recipe_version_cost),
    components(schemas(RecipeCost, RecipeCostLine, RecipeCostSkipped))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "recipe_cost",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn main_currency_is_the_most_used_then_the_first() {
        assert_eq!(main_currency(&[]), None);
        assert_eq!(main_currency(&["USD"]).as_deref(), Some("USD"));
        assert_eq!(
            main_currency(&["EUR", "USD", "USD"]).as_deref(),
            Some("USD")
        );
        assert_eq!(main_currency(&["EUR", "USD"]).as_deref(), Some("EUR"));
    }

    #[test]
    fn lines_have_the_stock_unit_of_their_kind() {
        let id = |n: u8| format!("0192f1c0-7a3b-7000-8000-0000000000{n:02}");
        let v = json!({
            "fermentables": [{"id": id(1), "name": "Pale", "amount_kg": 4.5}],
            "hops": [{"id": id(2), "name": "Citra", "amount_kg": 0.05}],
            "yeasts": [{"id": id(3), "name": "US-05", "packs": 2.0, "amount_kg": 0.0}],
            "miscs": [{"id": id(4), "name": "Lactic", "amount": 0.01, "is_liquid": true},
                      {"id": id(5), "name": "Gypsum", "amount": 0.005}]
        });
        let got: Vec<(&str, f64, &str)> = lines(&v)
            .iter()
            .map(|l| (l.kind, l.quantity, l.unit))
            .collect();
        assert_eq!(
            got,
            [
                ("fermentable", 4.5, "kg"),
                ("hop", 0.05, "kg"),
                ("yeast", 2.0, "count"),
                ("misc", 0.01, "l"),
                ("misc", 0.005, "kg"),
            ]
        );
    }
}
