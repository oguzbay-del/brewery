//! Global search (T2.27, ADR-0007 section "Arama").
//!
//! One query over recipes, batches, ingredients and stock lots with the PostgreSQL full-text
//! columns (`search`, configuration `simple`), and in a business workspace over customers,
//! suppliers, sales and purchase orders, trips and finished lots (#2280). Each kind needs the
//! right that its own list needs, and field sales and drivers find only the own records. Only rows of the workspace come back: each branch
//! filters on `workspace_id`, and row level security applies on top. Library ingredients have no
//! workspace; every workspace sees them. A word matches as a prefix (`zyth` finds `Zythum`). The
//! whole text also runs as a web search query, so a code such as `B-0001` matches exactly.

use axum::{Json, Router, extract::State, routing::get};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::FromRow;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    context::RequestContext,
    customers,
    error::{ApiError, ApiQuery, ApiResult, ErrorCode},
    library::{issue, workspace},
    shipments,
};

/// Permission that reads recipes, batches, ingredients and stock.
pub const READ_PERMISSION: &str = "recipe.view";

const TYPES: &[&str] = &[
    "recipe",
    "batch",
    "ingredient",
    "stock",
    "customer",
    "supplier",
    "sales_order",
    "purchase_order",
    "shipment",
    "finished_lot",
];
/// The first types of [`TYPES`] exist in each workspace, the others only in a business workspace.
const CORE_TYPES: usize = 4;
const DEFAULT_LIMIT: u32 = 20;
const MAX_LIMIT: u32 = 50;
const MAX_TOKENS: usize = 8;

/// A search hit.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct SearchHit {
    /// `recipe`, `batch`, `ingredient`, `stock`, `customer`, `supplier`, `sales_order`,
    /// `purchase_order`, `shipment` or `finished_lot`.
    #[serde(rename = "type")]
    #[sqlx(rename = "kind")]
    pub kind: String,
    /// Identifier of the record.
    pub id: Uuid,
    /// Name of the record (for stock: the ingredient; for orders and trips: the number).
    pub title: String,
    /// Second line: batch code, ingredient kind, lot code, customer or supplier, day of the trip.
    pub subtitle: Option<String>,
    /// Rank, higher is better.
    pub rank: f32,
}

/// The search answer.
#[derive(Debug, Serialize, ToSchema)]
pub struct SearchResults {
    /// The hits, best first. No paging: use `limit`.
    pub items: Vec<SearchHit>,
}

/// Query of the search.
#[derive(Debug, Deserialize)]
pub struct SearchQuery {
    /// The text.
    pub q: Option<String>,
    /// Comma separated types (default all).
    pub types: Option<String>,
    /// Number of hits, 1..=50 (default 20).
    pub limit: Option<u32>,
}

/// Makes `I`, `İ` and `ı` an `i`, as the `search` columns do (migration 0277).
fn fold_i(text: &str) -> String {
    text.replace(['I', 'İ', 'ı'], "i")
}

/// The prefix query of the words in `text`: `ab:* & cd:*`. Empty when the text has no word.
fn prefix_query(text: &str) -> String {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .take(MAX_TOKENS)
        .map(|w| format!("{}:*", w.to_lowercase()))
        .collect::<Vec<_>>()
        .join(" & ")
}

/// Whether the caller may read the records of a type. The same rights as the list of the type.
fn readable(ctx: &RequestContext, kind: &str) -> bool {
    match kind {
        "customer" | "sales_order" => customers::require_view(ctx).is_ok(),
        "supplier" => ctx.has_permission("purchasing.view"),
        "purchase_order" => {
            ctx.has_permission("purchasing.view") && ctx.has_permission("cost.view")
        }
        "shipment" => shipments::search_scope(ctx).is_some(),
        "finished_lot" => ctx.has_permission("packaging.view"),
        _ => ctx.has_permission(READ_PERMISSION),
    }
}

#[allow(clippy::too_many_lines)] // one query
/// Searches the records of the workspace that the caller may read. A type without the right gives
/// no hits; a caller who may read no type at all gets 403.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/search",
    tag = "search",
    operation_id = "search",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("q" = String, Query, description = "Text, 1 to 200 characters"),
        ("types" = Option<String>, Query, description = "Comma separated: `recipe`, `batch`, `ingredient`, `stock`, `customer`, `supplier`, `sales_order`, `purchase_order`, `shipment`, `finished_lot` (default all)"),
        ("limit" = Option<u32>, Query, description = "Number of hits, 1..=50 (default 20)")
    ),
    responses((status = 200, description = "The hits, best first", body = SearchResults,
        example = json!({"items": [{"type": "recipe", "id": "0192f1c07a3b7000800000000000000b",
            "title": "House IPA", "subtitle": null, "rank": 0.06}]})))
)]
pub async fn search(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(query): ApiQuery<SearchQuery>,
) -> ApiResult<Json<SearchResults>> {
    if !TYPES.iter().any(|kind| readable(&ctx, kind)) {
        return Err(ApiError::new(ErrorCode::Forbidden));
    }
    let ws = workspace(&ctx)?;
    let text = query.q.as_deref().map(str::trim).unwrap_or_default();
    if text.is_empty() {
        return Err(issue("q", "required"));
    }
    if text.chars().count() > 200 {
        return Err(issue("q", "invalid_length"));
    }
    let types: Vec<String> = match query.types.as_deref() {
        None | Some("") => TYPES.iter().map(|t| (*t).to_owned()).collect(),
        Some(list) => {
            let mut out = Vec::new();
            for t in list.split(',').map(str::trim) {
                if !TYPES.contains(&t) {
                    return Err(issue("types", "invalid_value"));
                }
                out.push(t.to_owned());
            }
            out
        }
    };
    // An OAuth token sees only the result types that its scopes allow (ADR-0015 rule 4).
    let types = match &ctx.identity.oauth {
        Some(binding) => types_for_scopes(types, &binding.scopes),
        None => types,
    };
    let types: Vec<String> = types.into_iter().filter(|t| readable(&ctx, t)).collect();
    let limit = query.limit.unwrap_or(DEFAULT_LIMIT);
    if !(1..=MAX_LIMIT).contains(&limit) {
        return Err(ApiError::validation(vec![
            crate::error::FieldIssue::new("limit", "out_of_range")
                .with_params(json!({"min": 1, "max": MAX_LIMIT})),
        ]));
    }
    let text = fold_i(text);
    let prefix = prefix_query(&text);
    if prefix.is_empty() {
        return Ok(Json(SearchResults { items: Vec::new() }));
    }
    let (driver, rep) = shipments::search_scope(&ctx).unwrap_or_default();
    let mut tx = ctx.begin(&state.db).await?;
    let business: bool =
        sqlx::query_scalar("SELECT mode = 'business' FROM workspaces WHERE id = $1")
            .bind(ws)
            .fetch_one(&mut *tx)
            .await?;
    let types: Vec<String> = types
        .into_iter()
        .filter(|t| business || TYPES[..CORE_TYPES].contains(&t.as_str()))
        .collect();
    let items: Vec<SearchHit> = sqlx::query_as(
        "WITH q AS (SELECT websearch_to_tsquery('simple', $1) || to_tsquery('simple', $2) AS t) \
         SELECT kind, id, title, subtitle, rank FROM ( \
             SELECT 'recipe' AS kind, r.id, r.name AS title, NULL::text AS subtitle, \
                 ts_rank(r.search, q.t) AS rank \
             FROM recipes r, q \
             WHERE 'recipe' = ANY($4) AND r.workspace_id = $3 AND r.deleted_at IS NULL \
               AND r.search @@ q.t \
             UNION ALL \
             SELECT 'batch', b.id, CASE WHEN b.name = '' THEN b.code ELSE b.name END, b.code, \
                 ts_rank(b.search, q.t) \
             FROM batches b, q \
             WHERE 'batch' = ANY($4) AND b.workspace_id = $3 AND b.deleted_at IS NULL \
               AND b.search @@ q.t \
             UNION ALL \
             SELECT 'ingredient', i.id, i.name, i.kind, ts_rank(i.search, q.t) \
             FROM ingredients i, q \
             WHERE 'ingredient' = ANY($4) AND (i.workspace_id = $3 OR i.workspace_id IS NULL) \
               AND i.deleted_at IS NULL AND i.search @@ q.t \
             UNION ALL \
             SELECT 'stock', l.id, i.name, l.lot_code, \
                 GREATEST(ts_rank(l.search, q.t), ts_rank(i.search, q.t)) \
             FROM stock_lots l \
             JOIN ingredients i ON i.id = l.ingredient_id, q \
             WHERE 'stock' = ANY($4) AND l.workspace_id = $3 AND l.deleted_at IS NULL \
               AND (l.search @@ q.t OR i.search @@ q.t) \
             UNION ALL \
             SELECT d.kind, d.id, d.title, d.subtitle, ts_rank(d.search, q.t) FROM ( \
                 SELECT r.*, to_tsvector('simple', \
                     translate(r.words, 'Iİı-/._', 'iii    ')) AS search FROM ( \
                     SELECT 'customer' AS kind, c.id, c.legal_name AS title, c.code AS subtitle, \
                         concat_ws(' ', c.code, c.legal_name, c.trade_name) AS words \
                     FROM customers c \
                     WHERE 'customer' = ANY($4) AND c.workspace_id = $3 AND c.deleted_at IS NULL \
                       AND ($6::uuid IS NULL OR c.sales_rep_id = $6) \
                     UNION ALL \
                     SELECT 'supplier', s.id, s.legal_name, s.code, \
                         concat_ws(' ', s.code, s.legal_name, s.trade_name) \
                     FROM suppliers s \
                     WHERE 'supplier' = ANY($4) AND s.workspace_id = $3 AND s.deleted_at IS NULL \
                     UNION ALL \
                     SELECT 'sales_order', o.id, o.order_number, c.legal_name, o.order_number \
                     FROM sales_orders o JOIN customers c ON c.id = o.customer_id \
                     WHERE 'sales_order' = ANY($4) AND o.workspace_id = $3 \
                       AND o.deleted_at IS NULL AND ($6::uuid IS NULL OR c.sales_rep_id = $6) \
                     UNION ALL \
                     SELECT 'purchase_order', o.id, o.order_number, s.legal_name, o.order_number \
                     FROM purchase_orders o JOIN suppliers s ON s.id = o.supplier_id \
                     WHERE 'purchase_order' = ANY($4) AND o.workspace_id = $3 \
                       AND o.deleted_at IS NULL \
                     UNION ALL \
                     SELECT 'shipment', t.id, t.number, t.planned_on::text, t.number \
                     FROM shipments t \
                     WHERE 'shipment' = ANY($4) AND t.workspace_id = $3 AND t.deleted_at IS NULL \
                       AND ($7::uuid IS NULL OR t.driver_id = $7) \
                       AND ($8::uuid IS NULL OR EXISTS (SELECT 1 FROM shipment_stops p \
                           JOIN sales_orders o ON o.id = p.order_id \
                           JOIN customers c ON c.id = o.customer_id \
                           WHERE p.shipment_id = t.id AND p.deleted_at IS NULL \
                             AND c.sales_rep_id = $8)) \
                     UNION ALL \
                     SELECT 'finished_lot', g.id, g.lot_code, f.name, \
                         concat_ws(' ', g.lot_code, f.name) \
                     FROM finished_goods_lots g \
                     LEFT JOIN finished_products f ON f.id = g.finished_product_id \
                     WHERE 'finished_lot' = ANY($4) AND g.workspace_id = $3 \
                       AND g.deleted_at IS NULL \
                 ) r \
             ) d, q WHERE d.search @@ q.t \
         ) h ORDER BY rank DESC, title, id LIMIT $5",
    )
    .bind(&text)
    .bind(&prefix)
    .bind(ws)
    .bind(&types)
    .bind(i64::from(limit))
    .bind(customers::own_only(&ctx))
    .bind(driver)
    .bind(rep)
    .fetch_all(&mut *tx)
    .await?;
    Ok(Json(SearchResults { items }))
}

/// Keeps the result types that the scopes of an OAuth token allow: batches need `batches:read`,
/// stock needs `stock:read`, recipes and library ingredients need `recipes:read`. No scope covers
/// the purchasing and sales records, so a token never finds them.
fn types_for_scopes(
    types: Vec<String>,
    scopes: &std::collections::BTreeSet<String>,
) -> Vec<String> {
    types
        .into_iter()
        .filter(|t| {
            let scope = match t.as_str() {
                "batch" => "batches:read",
                "stock" => "stock:read",
                "recipe" | "ingredient" => "recipes:read",
                _ => return false,
            };
            scopes.contains(scope)
        })
        .collect()
}

#[cfg(test)]
mod scope_tests {
    use super::*;

    #[test]
    fn a_token_sees_only_the_types_of_its_scopes() {
        let all: Vec<String> = TYPES.iter().map(|t| (*t).to_owned()).collect();
        let scopes = |s: &[&str]| s.iter().map(|x| (*x).to_owned()).collect();
        assert_eq!(
            types_for_scopes(all.clone(), &scopes(&["recipes:read"])),
            ["recipe", "ingredient"]
        );
        assert_eq!(
            types_for_scopes(all.clone(), &scopes(&["recipes:read", "batches:read"])),
            ["recipe", "batch", "ingredient"]
        );
        assert_eq!(
            types_for_scopes(all.clone(), &scopes(&["recipes:read", "stock:read"])),
            ["recipe", "ingredient", "stock"]
        );
        assert!(types_for_scopes(all, &scopes(&["calc"])).is_empty());
    }
}

/// The search route, wrapped with the sign-in layer.
pub fn routes(state: &AppState) -> Router<AppState> {
    crate::authenticated(
        state,
        Router::new().route("/v1/workspaces/{ws}/search", get(search)),
    )
}

// --- registry entry ----------------------------------------------------------------------

mod spec {
    use crate::error::ErrorCode::{
        Forbidden, Internal, MalformedRequest, NotFound, RateLimited, Unauthenticated, Unavailable,
        UpgradeRequired, ValidationFailed,
    };
    use crate::openapi::{OperationSpec, file_op};

    pub(super) const OPERATIONS: &[OperationSpec] = &[file_op(
        "search",
        None,
        None,
        &[
            MalformedRequest,
            Unauthenticated,
            Forbidden,
            NotFound,
            ValidationFailed,
            RateLimited,
            UpgradeRequired,
            Internal,
            Unavailable,
        ],
    )];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(search),
    components(schemas(SearchHit, SearchResults)),
    tags((name = "search", description = "Global search over the records of a workspace"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "search",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
