//! Import and export of recipes and data (T2.26, plan "İçe aktarma" and "Dışa aktarma").
//!
//! Import has two steps. `POST /imports` takes the file as the request body (`BeerXML`,
//! `BeerJSON` or a Brewfather JSON backup), parses it with the limits of the `interchange`
//! crate (no DOCTYPE, no entities, size, depth and element limits) and stores the parsed
//! document in `import_sources`. The answer lists what the file holds, with the values the file
//! states (OG, IBU, color). `POST /imports/{id}/apply` creates the recipes (a draft each),
//! creates or matches equipment, matches ingredients by name, calculates each recipe with the
//! engine and returns the source values and the calculated values side by side. Every mapping
//! decision goes to `import_sources.mapping_decisions`.
//! The preview gives the library ingredient that the apply takes for each line, and the apply body
//! can name another one, or none, for a line (#1519).
//!
//! Export is a worker job. `POST /exports` queues a row in `export_jobs`; the worker writes the
//! file to the object store (see `worker::export`). `GET /exports/{id}` gives the status and,
//! when the file is ready, a presigned download link with its expiry time. A user starts one
//! full export (scope `workspace`) in 24 hours. Recipe and batch exports have no limit.
//!
//! Report runs (`/report-definitions`, `/report-runs`, #1602) use the same job table with scope
//! `report`. `GET /exports/{id}` does not return them.
//!
//! `.bsmx` (`BeerSmith` 2) import is tested with the sample file in
//! `interchange/tests/fixtures/bsmx` (`bsmx_import_shows_source_and_calculated_values`).
//! TODO: misc lines and the recipe types cider, mead and wine are not verified: the sample has
//! none. A `BeerSmith` 3 file with them is necessary (T2.26).

#![allow(clippy::too_many_lines)]

use std::{
    collections::{HashMap, HashSet},
    time::Duration,
};

use axum::{
    Json, Router,
    body::Bytes,
    extract::{DefaultBodyLimit, Path, State},
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{get, post},
};
use chrono::{DateTime, Utc};
use interchange::{Document, Recipe};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    auth::step_up::ProtectedAction,
    context::RequestContext,
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue},
    library::{issue, not_found, workspace},
    recipe_org::{conflict, optional_body, recipe_event},
    recipes::{NewRecipe, insert_recipe, store_draft_summary},
};

/// Permission that imports recipes.
pub const IMPORT_PERMISSION: &str = "recipe.edit";
/// Permission that starts and reads exports.
pub const EXPORT_PERMISSION: &str = "reports.export";
/// Largest import file, bytes.
pub const MAX_IMPORT_BYTES: usize = 8 * 1024 * 1024;
/// How long a finished export stays in the object store.
pub const EXPORT_KEEP: Duration = Duration::from_hours(7 * 24);
/// Lifetime of one presigned download link.
const LINK_TTL: Duration = Duration::from_mins(30);
/// A user starts one full export in this time.
const FULL_EXPORT_INTERVAL_HOURS: i64 = 24;

// --- import -------------------------------------------------------------------------------

/// Query of the import upload.
#[derive(Debug, Default, Deserialize)]
pub struct ImportQuery {
    /// `beerxml`, `beerjson`, `brewfather` or `beersmith` (`.bsmx`). Missing: detected from the content.
    pub format: Option<String>,
    /// Name of the uploaded file (shown later).
    pub file_name: Option<String>,
}

/// Values a file states about a recipe.
#[derive(Debug, Serialize, Deserialize, ToSchema)]
pub struct SourceFigures {
    /// Original gravity, SG.
    pub og_sg: Option<f64>,
    /// Final gravity, SG.
    pub fg_sg: Option<f64>,
    /// Bitterness, IBU.
    pub ibu: Option<f64>,
    /// Color, SRM.
    pub srm: Option<f64>,
    /// Alcohol, percent.
    pub abv_pct: Option<f64>,
}

/// One recipe in an uploaded file.
#[derive(Debug, Serialize, ToSchema)]
pub struct ImportItem {
    /// Position in the file; use it in the apply body.
    pub index: usize,
    /// Name.
    pub name: String,
    /// Kind (`all_grain`, `extract`, ...).
    pub kind: String,
    /// Style name in the file.
    pub style: Option<String>,
    /// What the file states.
    pub source: SourceFigures,
    /// Name of the equipment in the file.
    pub equipment: Option<String>,
    /// Number of fermentable, hop, yeast and misc lines.
    pub lines: [usize; 4],
    /// Things the parser changed or could not map.
    pub warnings: Vec<String>,
    /// The ingredient lines of the recipe, with the library ingredient that the apply takes.
    pub matches: Vec<ImportLineMatch>,
}

/// One ingredient line of a file and its match in the library.
#[derive(Debug, Serialize, ToSchema)]
pub struct ImportLineMatch {
    /// `fermentables`, `hops`, `yeasts` or `miscs`.
    pub section: String,
    /// Position of the line in its section; use it with `section` in the apply body.
    pub index: usize,
    /// Name in the file.
    pub name: String,
    /// Library ingredient that the apply takes when the body names none; `null` when the library
    /// has no ingredient with this name.
    pub ingredient_id: Option<Uuid>,
    /// Name of that ingredient.
    pub ingredient_name: Option<String>,
    /// Manufacturer of that ingredient; several ingredients can have one name.
    pub ingredient_manufacturer: Option<String>,
    /// `matched`, `matched_first_of_many` or `kept_file_values`.
    pub decision: String,
}

/// An uploaded import file.
#[derive(Debug, Serialize, ToSchema)]
pub struct ImportPreview {
    /// Identifier.
    pub id: Uuid,
    /// `beerxml`, `beerjson`, `brewfather` or `beersmith` (`.bsmx`).
    pub format: String,
    /// `parsed` or `applied`.
    pub status: String,
    /// Name of the uploaded file.
    pub file_name: Option<String>,
    /// The recipes of the file.
    pub recipes: Vec<ImportItem>,
    /// Names of the equipment profiles of the file (recipes and stand-alone).
    pub equipment: Vec<String>,
    /// Warnings of the whole file.
    pub warnings: Vec<String>,
    /// The mapping decisions (after the apply).
    #[schema(value_type = Option<Object>)]
    pub mapping_decisions: Option<Value>,
    /// The first recipe the apply created.
    pub recipe_id: Option<Uuid>,
}

#[derive(FromRow)]
struct ImportRow {
    id: Uuid,
    format: String,
    status: String,
    file_name: Option<String>,
    parsed: Option<Value>,
    mapping_decisions: Option<Value>,
    recipe_id: Option<Uuid>,
}

fn figures(r: &Recipe) -> SourceFigures {
    SourceFigures {
        og_sg: r.source.og_sg,
        fg_sg: r.source.fg_sg,
        ibu: r.source.ibu,
        srm: r.source.srm,
        abv_pct: r.source.abv_pct,
    }
}

fn document(parsed: Option<&Value>) -> ApiResult<Document> {
    Ok(parsed
        .map(Document::deserialize)
        .transpose()
        .map_err(|_| ApiError::new(ErrorCode::Internal))?
        .unwrap_or_default())
}

fn preview(row: ImportRow) -> ApiResult<ImportPreview> {
    let doc = document(row.parsed.as_ref())?;
    let mut equipment: Vec<String> = doc
        .recipes
        .iter()
        .filter_map(|r| r.equipment.as_ref().map(|e| e.name.clone()))
        .chain(doc.equipment.iter().map(|e| e.name.clone()))
        .collect();
    // Keeps the first of equal names, also when they are not next to each other.
    let mut seen = std::collections::HashSet::new();
    equipment.retain(|name| seen.insert(name.clone()));
    Ok(ImportPreview {
        id: row.id,
        format: row.format,
        status: row.status,
        file_name: row.file_name,
        recipes: doc
            .recipes
            .iter()
            .enumerate()
            .map(|(index, r)| ImportItem {
                index,
                name: r.name.clone(),
                kind: r.kind.clone(),
                style: r.style.clone(),
                source: figures(r),
                equipment: r.equipment.as_ref().map(|e| e.name.clone()),
                lines: [
                    r.fermentables.len(),
                    r.hops.len(),
                    r.yeasts.len(),
                    r.miscs.len(),
                ],
                warnings: r.warnings.clone(),
                matches: Vec::new(),
            })
            .collect(),
        equipment,
        warnings: doc.warnings,
        mapping_decisions: row.mapping_decisions,
        recipe_id: row.recipe_id,
    })
}

fn detect(body: &[u8]) -> &'static str {
    match body.iter().find(|b| !b.is_ascii_whitespace()) {
        Some(b'<') if body.windows(11).take(4096).any(|w| w == b"<Selections") => "beersmith",
        Some(b'<') => "beerxml",
        _ if body.windows(8).take(4096).any(|w| w == b"beerjson") => "beerjson",
        _ => "brewfather",
    }
}

fn parse_error(e: &interchange::Error) -> ApiError {
    use interchange::Error as E;
    match e {
        E::TooLarge => ApiError::new(ErrorCode::PayloadTooLarge),
        E::DoctypeNotAllowed => issue("/body", "xml_doctype_not_allowed"),
        E::EntityNotAllowed => issue("/body", "xml_entity_not_allowed"),
        E::TooComplex => issue("/body", "file_too_complex"),
        E::Xml(_) | E::Json(_) => issue("/body", "invalid_file"),
        E::Format(_) => issue("/body", "unknown_format"),
    }
}

const SELECT_IMPORT: &str = "SELECT id, format, status, file_name, parsed, mapping_decisions, \
    recipe_id FROM import_sources WHERE id = $1 AND deleted_at IS NULL";

/// Uploads a recipe file and parses it (nothing is created yet).
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/imports",
    tag = "import-export",
    operation_id = "import_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("format" = Option<String>, Query, description = "`beerxml`, `beerjson`, `brewfather` or `beersmith` (`.bsmx`) (default: detected)"),
        ("file_name" = Option<String>, Query, description = "Name of the file")
    ),
    request_body(content = String, content_type = "application/octet-stream",
        description = "The file (up to 8 MiB)"),
    responses((status = 201, description = "The parsed file", body = ImportPreview,
        example = json!({"id": "0192f1c0-7a3b-7000-8000-000000000001", "format": "beerxml", "status": "parsed",
            "file_name": "pale.xml", "recipes": [{"index": 0, "name": "Pale Ale", "kind": "all_grain",
            "style": "American Pale Ale", "source": {"og_sg": 1.052, "fg_sg": 1.011, "ibu": 38.0,
            "srm": 7.5, "abv_pct": 5.4}, "equipment": "Kettle 30 L", "lines": [2, 2, 1, 1],
            "warnings": [], "matches": [{"section": "hops", "index": 0, "name": "Cascade",
            "ingredient_id": "0192f1c0-7a3b-7000-8000-000000000004", "ingredient_name": "Cascade",
            "ingredient_manufacturer": null,
            "decision": "matched"}]}], "equipment": ["Kettle 30 L"], "warnings": [],
            "mapping_decisions": null, "recipe_id": null})))
)]
pub async fn import_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(q): ApiQuery<ImportQuery>,
    body: Bytes,
) -> ApiResult<Response> {
    ctx.require(IMPORT_PERMISSION)?;
    let ws = workspace(&ctx)?;
    if body.is_empty() {
        return Err(issue("/body", "required"));
    }
    let format = match q.format.as_deref() {
        None => detect(&body),
        Some("beerxml") => "beerxml",
        Some("beerjson") => "beerjson",
        Some("brewfather") => "brewfather",
        Some("beersmith" | "bsmx") => "beersmith",
        Some(_) => return Err(issue("/format", "invalid_value")),
    };
    let parsed = match format {
        "beerxml" => interchange::beerxml::parse(&body),
        "beerjson" => interchange::beerjson::parse(&body),
        "beersmith" => interchange::bsmx::parse(&body),
        _ => interchange::brewfather::parse(&body),
    }
    .map_err(|e| parse_error(&e))?;
    let file_name = q.file_name.map(|n| {
        n.chars()
            .filter(|c| !c.is_control())
            .take(255)
            .collect::<String>()
    });
    let id = Uuid::now_v7();
    // The original file is kept as an attachment of the recipes (plan: "kaynak dosya saklanır").
    let key = format!("{ws}/imports/{id}");
    if let Some(store) = &state.store {
        let content_type = if format == "beerxml" || format == "beersmith" {
            "application/xml"
        } else {
            "application/json"
        };
        if let Err(e) = store.put(&key, content_type, body.to_vec()).await {
            tracing::warn!(error = %e, "import source file was not stored");
        }
    }
    let mut tx = ctx.begin(&state.db).await?;
    sqlx::query(
        "INSERT INTO import_sources (id, workspace_id, object_key, format, status, parsed, \
         file_name, created_by, updated_by) VALUES ($1, $2, $3, $4, 'parsed', $5, $6, $7, $7)",
    )
    .bind(id)
    .bind(ws)
    .bind(&key)
    .bind(format)
    .bind(serde_json::to_value(&parsed).map_err(|_| ApiError::new(ErrorCode::Internal))?)
    .bind(&file_name)
    .bind(ctx.identity.user_id)
    .execute(&mut *tx)
    .await?;
    let row: ImportRow = sqlx::query_as(SELECT_IMPORT)
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    let out = preview_with_matches(&mut tx, row).await?;
    tx.commit().await?;
    Ok((StatusCode::CREATED, Json(out)).into_response())
}

/// Reads an uploaded import file.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/imports/{id}",
    tag = "import-export",
    operation_id = "import_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Import")
    ),
    responses((status = 200, description = "The import", body = ImportPreview,
        example = json!({"id": "0192f1c0-7a3b-7000-8000-000000000001", "format": "beerxml", "status": "parsed",
            "file_name": "pale.xml", "recipes": [{"index": 0, "name": "Pale Ale", "kind": "all_grain",
            "style": "American Pale Ale", "source": {"og_sg": 1.052, "fg_sg": 1.011, "ibu": 38.0,
            "srm": 7.5, "abv_pct": 5.4}, "equipment": "Kettle 30 L", "lines": [2, 2, 1, 1],
            "warnings": [], "matches": [{"section": "hops", "index": 0, "name": "Cascade",
            "ingredient_id": "0192f1c0-7a3b-7000-8000-000000000004", "ingredient_name": "Cascade",
            "ingredient_manufacturer": null,
            "decision": "matched"}]}], "equipment": ["Kettle 30 L"], "warnings": [],
            "mapping_decisions": null, "recipe_id": null})))
)]
pub async fn import_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<ImportPreview>> {
    ctx.require(IMPORT_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row: ImportRow = sqlx::query_as(SELECT_IMPORT)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    Ok(Json(preview_with_matches(&mut tx, row).await?))
}

/// What to create from one recipe of the file.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ApplyRecipe {
    /// Index in the file (from the preview).
    pub index: usize,
    /// Use this equipment (default: match the equipment of the file by name, else create it).
    pub equipment_id: Option<Uuid>,
    /// Create the equipment of the file when no match exists (default true).
    pub create_equipment: Option<bool>,
    /// Name for the new recipe (default: the name in the file).
    pub name: Option<String>,
    /// The library ingredient of lines. A client that showed the preview sends each line with the
    /// id that it showed, so the apply links that record. An absent line gets the match by name.
    pub ingredients: Option<Vec<ApplyIngredient>>,
}

/// The choice of the user for one ingredient line.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ApplyIngredient {
    /// `fermentables`, `hops`, `yeasts` or `miscs`.
    pub section: String,
    /// Position of the line in its section.
    pub index: usize,
    /// Ingredient of the shared library or of the workspace, of the kind of the section. The line
    /// takes its name; amounts and figures stay as in the file. `null` or absent: no link.
    pub ingredient_id: Option<Uuid>,
}

/// Body of the apply.
#[derive(Debug, Default, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ApplyBody {
    /// The recipes to create (default: all).
    pub recipes: Option<Vec<ApplyRecipe>>,
}

/// Values the engine calculated.
#[derive(Debug, Serialize, ToSchema)]
pub struct CalculatedFigures {
    /// Original gravity, SG.
    pub og_sg: Option<f64>,
    /// Final gravity, SG.
    pub fg_sg: Option<f64>,
    /// Bitterness, IBU.
    pub ibu: Option<f64>,
    /// Color, SRM.
    pub color_srm: Option<f64>,
    /// Alcohol, percent.
    pub abv_pct: Option<f64>,
}

/// A recipe the apply created.
#[derive(Debug, Serialize, ToSchema)]
pub struct AppliedRecipe {
    /// Index in the file.
    pub index: usize,
    /// The new recipe.
    pub recipe_id: Uuid,
    /// Its first draft.
    pub version_id: Uuid,
    /// Name.
    pub name: String,
    /// What the file states.
    pub source: SourceFigures,
    /// What the server calculated; `null` when the calculation is not available.
    pub calculated: Option<CalculatedFigures>,
    /// Equipment of the recipe.
    pub equipment_id: Option<Uuid>,
}

/// Result of the apply.
#[derive(Debug, Serialize, ToSchema)]
pub struct ApplyResult {
    /// The import.
    pub import_id: Uuid,
    /// The created recipes.
    pub recipes: Vec<AppliedRecipe>,
    /// Equipment created from stand-alone profiles of the file.
    pub equipment_ids: Vec<Uuid>,
    /// The decisions that were saved in the import.
    #[schema(value_type = Object)]
    pub mapping_decisions: Value,
}

async fn find_equipment(tx: &mut PgConnection, name: &str) -> ApiResult<Option<Uuid>> {
    Ok(sqlx::query_scalar(
        "SELECT id FROM equipment WHERE lower(name) = lower($1) AND deleted_at IS NULL \
         ORDER BY created_at LIMIT 1",
    )
    .bind(name)
    .fetch_optional(tx)
    .await?)
}

async fn create_equipment(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    e: &interchange::Equipment,
    fallback_batch: f64,
    fallback_eff: f64,
) -> ApiResult<Uuid> {
    let id = Uuid::now_v7();
    let pos = |v: Option<f64>| v.filter(|x| *x > 0.0);
    let non_neg = |v: Option<f64>| v.filter(|x| *x >= 0.0).unwrap_or(0.0);
    sqlx::query(
        "INSERT INTO equipment (id, workspace_id, name, batch_volume_l, boil_volume_l, \
         boil_time_min, boil_off_l_per_h, trub_loss_l, fermenter_loss_l, efficiency_pct, \
         created_by, updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11)",
    )
    .bind(id)
    .bind(ws)
    .bind(e.name.chars().take(200).collect::<String>())
    .bind(pos(e.batch_volume_l).unwrap_or(fallback_batch))
    .bind(pos(e.boil_volume_l))
    .bind(non_neg(e.boil_time_min.or(Some(60.0))))
    .bind(non_neg(e.boil_off_l_per_h))
    .bind(non_neg(e.trub_loss_l))
    .bind(non_neg(e.fermenter_loss_l))
    .bind(e.efficiency_pct.unwrap_or(fallback_eff).clamp(0.0, 100.0))
    .bind(user)
    .execute(tx)
    .await
    .map_err(|e| {
        crate::library::sqlstate(&e)
            .map_or_else(|| e.into(), |_| issue("/equipment", "constraint_violated"))
    })?;
    Ok(id)
}

/// The sections of the lines of a recipe, with the ingredient kind of each.
const SECTIONS: [(&str, &str); 4] = [
    ("fermentables", "fermentable"),
    ("hops", "hop"),
    ("yeasts", "yeast"),
    ("miscs", "misc"),
];

/// Names of the lines of one recipe, in the order of [`SECTIONS`].
fn line_names(r: &Recipe) -> [Vec<&str>; 4] {
    [
        r.fermentables.iter().map(|l| l.name.as_str()).collect(),
        r.hops.iter().map(|l| l.name.as_str()).collect(),
        r.yeasts.iter().map(|l| l.name.as_str()).collect(),
        r.miscs.iter().map(|l| l.name.as_str()).collect(),
    ]
}

/// The library match of one `(kind, name)`.
#[derive(Debug, Clone)]
struct Match {
    id: Option<Uuid>,
    name: Option<String>,
    manufacturer: Option<String>,
    decision: &'static str,
}

/// One answer of [`MATCH_SQL`]: id, name, manufacturer and the number of records with the name.
type MatchRow = (Option<Uuid>, Option<String>, Option<String>, Option<i64>);

/// The query of [`match_ingredients`]. The names are lowered once, outside the RLS table: the
/// index on `(kind, name_lower)` then serves the search.
const MATCH_SQL: &str = "SELECT m.id, m.name, m.manufacturer, m.total \
     FROM (SELECT u.kind, lower(u.name) AS key, u.ord \
           FROM unnest($1::text[], $2::text[]) WITH ORDINALITY AS u(kind, name, ord) \
           OFFSET 0) q \
     LEFT JOIN LATERAL (SELECT i.id, i.name, i.manufacturer, count(*) OVER () AS total \
         FROM ingredients i \
         WHERE i.kind = q.kind AND i.name_lower = q.key AND i.deleted_at IS NULL \
         ORDER BY i.workspace_id IS NULL, i.created_at, i.id LIMIT 1) m ON true \
     ORDER BY q.ord";

/// Looks up the library ingredient of each `(kind, name)`; the name is case blind. RLS limits the
/// search to the shared library and the workspace. The record of the workspace wins.
async fn match_ingredients<'a>(
    tx: &mut PgConnection,
    wanted: HashSet<(&'static str, &'a str)>,
) -> ApiResult<HashMap<(&'static str, &'a str), Match>> {
    let wanted: Vec<(&'static str, &'a str)> = wanted.into_iter().collect();
    let (kinds, names): (Vec<&str>, Vec<&str>) = wanted.iter().copied().unzip();
    let rows: Vec<MatchRow> = sqlx::query_as(MATCH_SQL)
        .bind(&kinds)
        .bind(&names)
        .fetch_all(tx)
        .await?;
    Ok(wanted
        .into_iter()
        .zip(rows)
        .map(|(key, (id, name, manufacturer, total))| {
            let decision = match total {
                Some(1) => "matched",
                Some(_) => "matched_first_of_many",
                None => "kept_file_values",
            };
            let found = Match {
                id,
                name,
                manufacturer,
                decision,
            };
            (key, found)
        })
        .collect())
}

/// The preview of a stored import, with the match of each ingredient line.
async fn preview_with_matches(tx: &mut PgConnection, row: ImportRow) -> ApiResult<ImportPreview> {
    let doc = document(row.parsed.as_ref())?;
    let wanted = doc
        .recipes
        .iter()
        .flat_map(|r| {
            SECTIONS
                .iter()
                .zip(line_names(r))
                .flat_map(|((_, kind), names)| names.into_iter().map(move |n| (*kind, n)))
        })
        .collect();
    let found = match_ingredients(tx, wanted).await?;
    let mut out = preview(row)?;
    for (item, recipe) in out.recipes.iter_mut().zip(&doc.recipes) {
        for ((section, kind), names) in SECTIONS.iter().zip(line_names(recipe)) {
            for (index, name) in names.into_iter().enumerate() {
                let Some(m) = found.get(&(*kind, name)) else {
                    continue;
                };
                item.matches.push(ImportLineMatch {
                    section: (*section).to_owned(),
                    index,
                    name: name.to_owned(),
                    ingredient_id: m.id,
                    ingredient_name: m.name.clone(),
                    ingredient_manufacturer: m.manufacturer.clone(),
                    decision: m.decision.to_owned(),
                });
            }
        }
    }
    Ok(out)
}

/// Checks the ingredient choices of one recipe of the apply body: each one names a line of the
/// recipe once, and an ingredient of the kind of its section that the workspace sees.
async fn check_choices(
    tx: &mut PgConnection,
    n: usize,
    recipe: &Recipe,
    choices: &[ApplyIngredient],
) -> ApiResult<HashMap<(&'static str, usize), Option<Uuid>>> {
    // One query for all lines. RLS limits the ingredients to the shared library and the
    // workspace.
    let ids: Vec<Uuid> = choices.iter().filter_map(|c| c.ingredient_id).collect();
    let known: HashSet<(Uuid, String)> = sqlx::query_as(
        "SELECT id, kind FROM ingredients WHERE id = ANY($1) AND deleted_at IS NULL",
    )
    .bind(&ids)
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .collect();
    let names = line_names(recipe);
    let mut out = HashMap::new();
    for (j, c) in choices.iter().enumerate() {
        let at = |field: &str| format!("/recipes/{n}/ingredients/{j}/{field}");
        let ((section, kind), lines) = SECTIONS
            .iter()
            .zip(&names)
            .find(|((section, _), _)| *section == c.section)
            .ok_or_else(|| issue(&at("section"), "invalid_value"))?;
        if c.index >= lines.len() {
            return Err(issue(&at("index"), "not_found"));
        }
        if let Some(id) = c.ingredient_id
            && !known.contains(&(id, (*kind).to_owned()))
        {
            return Err(issue(&at("ingredient_id"), "not_found"));
        }
        if out.insert((*section, c.index), c.ingredient_id).is_some() {
            return Err(issue(&at("index"), "duplicate"));
        }
    }
    Ok(out)
}

fn calc_figures(summary: &Value) -> CalculatedFigures {
    let f = |k: &str| summary.get(k).and_then(Value::as_f64);
    CalculatedFigures {
        og_sg: f("og_sg"),
        fg_sg: f("fg_sg"),
        ibu: f("ibu"),
        color_srm: f("color_srm"),
        abv_pct: f("abv_pct"),
    }
}

/// Creates the recipes of an uploaded file, with the mapping and the calculated values.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/imports/{id}/apply",
    tag = "import-export",
    operation_id = "import_apply",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Import")
    ),
    request_body = ApplyBody,
    responses((status = 201, description = "Recipes created", body = ApplyResult,
        example = json!({"import_id": "0192f1c0-7a3b-7000-8000-000000000001", "recipes": [{"index": 0,
            "recipe_id": "0192f1c0-7a3b-7000-8000-000000000002",
            "version_id": "0192f1c0-7a3b-7000-8000-000000000003", "name": "Pale Ale",
            "source": {"og_sg": 1.052, "fg_sg": 1.011, "ibu": 38.0, "srm": 7.5, "abv_pct": 5.4},
            "calculated": {"og_sg": 1.051, "fg_sg": 1.012, "ibu": 36.0, "color_srm": 7.2, "abv_pct": 5.2},
            "equipment_id": null}], "equipment_ids": [],
            "mapping_decisions": {"schema_version": 1, "format": "beerxml", "recipes": [], "equipment": []}})))
)]
pub async fn import_apply(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    body: Bytes,
) -> ApiResult<Response> {
    ctx.require(IMPORT_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let body: ApplyBody = optional_body(&body)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row: ImportRow = sqlx::query_as(sqlx::AssertSqlSafe(format!("{SELECT_IMPORT} FOR UPDATE")))
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    if row.status == "applied" {
        return Err(conflict("/", "already_applied"));
    }
    let doc: Document = serde_json::from_value(row.parsed.clone().unwrap_or(Value::Null))
        .map_err(|_| ApiError::new(ErrorCode::Internal))?;
    let picks: Vec<ApplyRecipe> = body.recipes.unwrap_or_else(|| {
        (0..doc.recipes.len())
            .map(|index| ApplyRecipe {
                index,
                equipment_id: None,
                create_equipment: None,
                name: None,
                ingredients: None,
            })
            .collect()
    });
    if picks.len() > 100 {
        return Err(issue("/recipes", "too_many"));
    }
    let mut equipment_by_name: HashMap<String, Uuid> = HashMap::new();
    let mut decisions = Vec::new();
    let mut applied = Vec::new();
    let mut first_recipe = None;
    for (n, pick) in picks.iter().enumerate() {
        let mut recipe = doc
            .recipes
            .get(pick.index)
            .cloned()
            .ok_or_else(|| issue(&format!("/recipes/{n}/index"), "not_found"))?;
        let choices = check_choices(
            &mut tx,
            n,
            &recipe,
            pick.ingredients.as_deref().unwrap_or(&[]),
        )
        .await?;
        let defaults = recipe.fill_defaults();
        // Equipment: the user's choice, a match by name, or a new record.
        let (equipment_id, equipment_how) = match (&pick.equipment_id, &recipe.equipment) {
            (Some(eid), _) => (Some(*eid), "chosen_by_user"),
            (None, Some(e)) if pick.create_equipment != Some(false) => {
                let key = e.name.to_lowercase();
                if let Some(existing) = equipment_by_name.get(&key) {
                    (Some(*existing), "reused_in_import")
                } else if let Some(existing) = find_equipment(&mut tx, &e.name).await? {
                    equipment_by_name.insert(key, existing);
                    (Some(existing), "matched_by_name")
                } else {
                    let created = create_equipment(
                        &mut tx,
                        ws,
                        user,
                        e,
                        recipe.batch_volume_l.unwrap_or(20.0),
                        recipe.efficiency_pct.unwrap_or(70.0),
                    )
                    .await?;
                    equipment_by_name.insert(key, created);
                    (Some(created), "created")
                }
            }
            _ => (None, "none"),
        };
        let eid_text = equipment_id.map(|e| e.to_string());
        let mut version = recipe.version_input(eid_text.as_deref());
        // The choice of the user, else the match by name; a line with no match keeps the values
        // of the file.
        let found = match_ingredients(
            &mut tx,
            SECTIONS
                .iter()
                .zip(line_names(&recipe))
                .flat_map(|((_, kind), names)| names.into_iter().map(move |n| (*kind, n)))
                .collect(),
        )
        .await?;
        let mut matches = Vec::new();
        for ((section, kind), names) in SECTIONS.iter().zip(line_names(&recipe)) {
            let Some(lines) = version.get_mut(*section).and_then(Value::as_array_mut) else {
                continue;
            };
            for (i, (line, name)) in lines.iter_mut().zip(names).enumerate() {
                let auto = found
                    .get(&(*kind, name))
                    .map_or((None, "kept_file_values"), |m| (m.id, m.decision));
                let (ingredient, how) = match choices.get(&(*section, i)) {
                    // The sent id is the automatic match: the user changed nothing.
                    Some(sent) if *sent == auto.0 => auto,
                    Some(Some(id)) => (Some(*id), "chosen_by_user"),
                    Some(None) => (None, "unlinked_by_user"),
                    None => auto,
                };
                if let (Some(id), Some(o)) = (ingredient, line.as_object_mut()) {
                    o.insert("ingredient_id".into(), json!(id));
                    // A chosen ingredient gives the line its name.
                    if how == "chosen_by_user" {
                        o.remove("name");
                    }
                }
                matches.push(json!({"section": section, "index": i, "name": name,
                    "ingredient_id": ingredient, "decision": how}));
            }
        }
        let name = pick.name.clone().unwrap_or_else(|| recipe.name.clone());
        let name = name.trim().chars().take(200).collect::<String>();
        if name.is_empty() {
            return Err(issue(&format!("/recipes/{n}/name"), "invalid_value"));
        }
        let new: NewRecipe = serde_json::from_value(json!({
            "name": name, "notes": recipe.notes, "version": version,
        }))
        .map_err(|_| issue(&format!("/recipes/{n}"), "invalid_value"))?;
        let (recipe_id, version_id) = insert_recipe(&mut tx, ws, user, &new, &name).await?;
        recipe_event(&mut tx, ws, "recipe.created", recipe_id, 1, None).await?;
        first_recipe.get_or_insert(recipe_id);
        // The calculation must not break the import: a failure gives no figures (B8: the
        // summary is stored on the draft, so lists show it).
        let calculated = store_draft_summary(&state, &mut tx, &ctx, ws, version_id)
            .await?
            .map(|summary| calc_figures(&summary));
        decisions.push(json!({
            "index": pick.index,
            "recipe_id": recipe_id,
            "equipment": {"id": equipment_id, "decision": equipment_how},
            "ingredients": matches,
            "defaults_applied": defaults,
            "warnings": recipe.warnings,
            "kept_source_values": {
                "og_sg": recipe.source.og_sg, "fg_sg": recipe.source.fg_sg,
                "ibu": recipe.source.ibu, "srm": recipe.source.srm,
                "abv_pct": recipe.source.abv_pct, "ibu_method": recipe.ibu_method,
                "style": recipe.style,
            },
            "note": "the source values became the targets of the draft",
        }));
        applied.push(AppliedRecipe {
            index: pick.index,
            recipe_id,
            version_id,
            name,
            source: figures(&recipe),
            calculated,
            equipment_id,
        });
    }
    // Stand-alone equipment profiles of the file (for example a Brewfather equipment list).
    let mut equipment_ids = Vec::new();
    let mut equipment_decisions = Vec::new();
    for e in &doc.equipment {
        let key = e.name.to_lowercase();
        if equipment_by_name.contains_key(&key) {
            continue;
        }
        if let Some(existing) = find_equipment(&mut tx, &e.name).await? {
            equipment_decisions
                .push(json!({"name": e.name, "id": existing, "decision": "matched_by_name"}));
            continue;
        }
        let created = create_equipment(&mut tx, ws, user, e, 20.0, 70.0).await?;
        equipment_ids.push(created);
        equipment_decisions.push(json!({"name": e.name, "id": created, "decision": "created"}));
    }
    let mapping = json!({
        "schema_version": 1,
        "format": row.format,
        "recipes": decisions,
        "equipment": equipment_decisions,
    });
    sqlx::query(
        "UPDATE import_sources SET status = 'applied', mapping_decisions = $2, recipe_id = $3, \
         updated_by = $4 WHERE id = $1",
    )
    .bind(id)
    .bind(&mapping)
    .bind(first_recipe)
    .bind(user)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    let result = ApplyResult {
        import_id: id,
        recipes: applied,
        equipment_ids,
        mapping_decisions: mapping,
    };
    Ok((StatusCode::CREATED, Json(result)).into_response())
}

// --- export -------------------------------------------------------------------------------

/// Body of an export request.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewExport {
    /// `recipe`, `batch` or `workspace` (the full export).
    pub scope: String,
    /// The recipe or batch (required for those scopes).
    pub scope_id: Option<Uuid>,
    /// Recipe: `beerxml`, `beerjson`, `json`. Batch: `csv`, `json`, `zip`. Workspace: `zip`.
    pub format: String,
    /// Batch only: first measurement time.
    pub from: Option<DateTime<Utc>>,
    /// Batch only: last measurement time.
    pub to: Option<DateTime<Utc>>,
}

/// The download link of a finished export job or report run.
///
/// Not the same schema as the file `DownloadLink` (no `content_type`, no `size_bytes`).
#[derive(Debug, Serialize, ToSchema)]
pub struct ExportDownload {
    /// Presigned `GET` URL.
    pub url: String,
    /// When this link stops working.
    pub expires_at: DateTime<Utc>,
}

/// An export job.
#[derive(Debug, Serialize, ToSchema)]
pub struct ExportJob {
    /// Identifier.
    pub id: Uuid,
    /// `recipe`, `batch` or `workspace`.
    pub scope: String,
    /// The recipe or batch.
    pub scope_id: Option<Uuid>,
    /// File format.
    pub format: String,
    /// `queued`, `running`, `done`, `failed` or `expired`.
    pub status: String,
    /// Error text of a failed job.
    pub error: Option<String>,
    /// Size of the finished file, bytes.
    pub size_bytes: Option<i64>,
    /// When the finished file is removed.
    pub expires_at: Option<DateTime<Utc>>,
    /// Created at.
    pub created_at: DateTime<Utc>,
    /// The download link, when the file is ready.
    pub download: Option<ExportDownload>,
}

#[derive(FromRow)]
struct ExportRow {
    id: Uuid,
    scope: String,
    scope_id: Option<Uuid>,
    format: String,
    status: String,
    error: Option<String>,
    size_bytes: Option<i64>,
    expires_at: Option<DateTime<Utc>>,
    created_at: DateTime<Utc>,
    result_object_key: Option<String>,
}

const SELECT_EXPORT: &str = "SELECT id, scope, scope_id, format, status, error, size_bytes, \
    expires_at, created_at, result_object_key FROM export_jobs WHERE id = $1 AND deleted_at IS NULL";

/// The status the client sees: a `done` job whose file is past its expiry time is `expired`.
fn visible_status(status: &str, expires_at: Option<DateTime<Utc>>) -> String {
    if status == "done" && expires_at.is_some_and(|t| t <= Utc::now()) {
        "expired".to_owned()
    } else {
        status.to_owned()
    }
}

/// A presigned link to the finished file of a job (export or report run), when there is one.
fn download_link(
    status: &str,
    key: Option<&str>,
    expires_at: Option<DateTime<Utc>>,
    state: &AppState,
) -> ApiResult<Option<ExportDownload>> {
    let (Some(key), Some(store), Some(expires)) = (key, &state.store, expires_at) else {
        return Ok(None);
    };
    if status != "done" {
        return Ok(None);
    }
    let remaining = (expires - Utc::now()).to_std().unwrap_or(Duration::ZERO);
    let ttl = remaining.min(LINK_TTL);
    let link = store.presign_get(key, ttl).map_err(|e| {
        tracing::error!(error = %e, "presign of an export failed");
        ApiError::new(ErrorCode::Internal)
    })?;
    Ok(Some(ExportDownload {
        url: link.url,
        expires_at: link.expires_at,
    }))
}

fn export_job(row: ExportRow, state: &AppState) -> ApiResult<ExportJob> {
    let status = visible_status(&row.status, row.expires_at);
    let download = download_link(
        &status,
        row.result_object_key.as_deref(),
        row.expires_at,
        state,
    )?;
    Ok(ExportJob {
        id: row.id,
        scope: row.scope,
        scope_id: row.scope_id,
        format: row.format,
        status,
        error: row.error,
        size_bytes: row.size_bytes,
        expires_at: row.expires_at,
        created_at: row.created_at,
        download,
    })
}

/// Queues an export. The full export (`scope` `workspace`) runs once in 24 hours for a user.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/exports",
    tag = "import-export",
    operation_id = "export_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewExport,
    responses((status = 202, description = "The queued job", body = ExportJob,
        example = json!({"id": "0192f1c0-7a3b-7000-8000-000000000004", "scope": "workspace", "scope_id": null,
            "format": "zip", "status": "done", "error": null, "size_bytes": 20480,
            "expires_at": "2026-11-28T10:00:00Z", "created_at": "2026-11-21T10:00:00Z",
            "download": {"url": "https://files.example.test/x?sig=abc", "expires_at": "2026-11-21T10:30:00Z"}})))
)]
pub async fn export_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(new): ApiJson<NewExport>,
) -> ApiResult<Response> {
    ctx.require(EXPORT_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let allowed: &[&str] = match new.scope.as_str() {
        "recipe" => &["beerxml", "beerjson", "json"],
        "batch" => &["csv", "json", "zip"],
        "workspace" => &["zip"],
        _ => return Err(issue("/scope", "invalid_value")),
    };
    if !allowed.contains(&new.format.as_str()) {
        return Err(issue("/format", "invalid_value"));
    }
    if new.scope == "workspace" {
        if new.scope_id.is_some() {
            return Err(issue("/scope_id", "not_allowed"));
        }
        if let Some(svc) = &state.auth_services {
            svc.require_step_up(&ctx, ProtectedAction::FullExport)
                .await?;
        }
    } else if new.scope_id.is_none() {
        return Err(issue("/scope_id", "required"));
    }
    if new.scope != "batch" && (new.from.is_some() || new.to.is_some()) {
        return Err(issue("/from", "not_allowed"));
    }
    if let (Some(a), Some(b)) = (new.from, new.to)
        && a > b
    {
        return Err(issue("/from", "invalid_value"));
    }
    let mut tx = ctx.begin(&state.db).await?;
    if let Some(sid) = new.scope_id {
        let table = if new.scope == "recipe" {
            "recipes"
        } else {
            "batches"
        };
        let found: Option<Uuid> = sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
            "SELECT id FROM {table} WHERE id = $1 AND deleted_at IS NULL"
        )))
        .bind(sid)
        .fetch_optional(&mut *tx)
        .await?;
        if found.is_none() {
            return Err(issue("/scope_id", "not_found"));
        }
    }
    if new.scope == "workspace" {
        // Two requests of one user at the same time must not both pass.
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 26))")
            .bind(format!("full-export:{ws}:{user}"))
            .execute(&mut *tx)
            .await?;
        let last: Option<DateTime<Utc>> = sqlx::query_scalar(
            "SELECT max(created_at) FROM export_jobs WHERE scope = 'workspace' \
             AND created_by = $1 AND status <> 'failed' \
             AND created_at > now() - make_interval(hours => $2::int)",
        )
        .bind(user)
        .bind(i32::try_from(FULL_EXPORT_INTERVAL_HOURS).unwrap_or(24))
        .fetch_one(&mut *tx)
        .await?;
        if let Some(last) = last {
            let retry = (last + chrono::Duration::hours(FULL_EXPORT_INTERVAL_HOURS) - Utc::now())
                .num_seconds()
                .max(1);
            return Err(ApiError::new(ErrorCode::RateLimited)
                .with_errors(vec![FieldIssue::new("/scope", "full_export_once_per_day")])
                .with_retry_after(u64::try_from(retry).unwrap_or(1)));
        }
    }
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO export_jobs (id, workspace_id, scope, scope_id, format, params, created_by, \
         updated_by) VALUES ($1, $2, $3, $4, $5, $6, $7, $7)",
    )
    .bind(id)
    .bind(ws)
    .bind(&new.scope)
    .bind(new.scope_id)
    .bind(&new.format)
    .bind(json!({"from": new.from, "to": new.to}))
    .bind(user)
    .execute(&mut *tx)
    .await?;
    let row: ExportRow = sqlx::query_as(SELECT_EXPORT)
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    let job = export_job(row, &state)?;
    let mut response = (StatusCode::ACCEPTED, Json(job)).into_response();
    if let Ok(v) = format!("/v1/workspaces/{ws}/exports/{id}").parse() {
        response
            .headers_mut()
            .insert(axum::http::header::LOCATION, v);
    }
    Ok(response)
}

/// Reads an export job. A finished job carries a download link with its expiry time.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/exports/{id}",
    tag = "import-export",
    operation_id = "export_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Export job")
    ),
    responses((status = 200, description = "The job", body = ExportJob,
        example = json!({"id": "0192f1c0-7a3b-7000-8000-000000000004", "scope": "workspace", "scope_id": null,
            "format": "zip", "status": "done", "error": null, "size_bytes": 20480,
            "expires_at": "2026-11-28T10:00:00Z", "created_at": "2026-11-21T10:00:00Z",
            "download": {"url": "https://files.example.test/x?sig=abc", "expires_at": "2026-11-21T10:30:00Z"}})))
)]
pub async fn export_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<ExportJob>> {
    ctx.require(EXPORT_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row: ExportRow = sqlx::query_as(SELECT_EXPORT)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    // A report run is in the same table; it is read only through `report_run_get`.
    if row.scope == REPORT_SCOPE {
        return Err(not_found());
    }
    Ok(Json(export_job(row, &state)?))
}

// --- report runs (#1602, K23) ---------------------------------------------------------------
// A report run is a separate endpoint (`export_create` does not change), but it uses the same
// queue: a row in `export_jobs` with scope `report` (migration 0267). The worker builds the
// result (`worker::report`): the dashboard widgets go to `export_jobs.result` (format `json`),
// the CSV file goes to the object store like an export file. In v1 the definitions are fixed in
// code and only the production summary exists (owner decision 2026-12-06 in #1002).

/// The `export_jobs.scope` of a report run.
pub const REPORT_SCOPE: &str = "report";
/// The only report definition of v1.
pub const PRODUCTION_SUMMARY: &str = "production-summary";

/// A parameter of a report definition.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ReportParameter {
    /// Parameter name.
    pub name: String,
    /// Value type, for example `string`, `date`, `uuid` or `number`.
    #[serde(rename = "type")]
    pub param_type: String,
    /// The run needs this parameter.
    pub required: bool,
}

/// A report or dashboard definition.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ReportDefinition {
    /// Identifier.
    pub id: String,
    /// `dashboard`, `regulatory` or `export`.
    pub kind: String,
    /// Title.
    pub title: String,
    /// Parameters of a run.
    pub parameters: Vec<ReportParameter>,
    /// Output formats.
    pub formats: Vec<String>,
}

/// The report definitions of a workspace.
#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct ReportDefinitionList {
    /// The definitions.
    pub items: Vec<ReportDefinition>,
}

/// Body that starts a report run.
#[derive(Debug, Clone, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewReportRun {
    /// The report definition.
    pub definition_id: String,
    /// Parameter values by name.
    pub parameters: Value,
    /// Output format.
    pub format: String,
}

/// A report run. The job and download link have the shape of an export job.
#[derive(Debug, Serialize, ToSchema)]
pub struct ReportRun {
    /// Identifier.
    pub id: Uuid,
    /// The report definition.
    pub definition_id: String,
    /// Output format.
    pub format: String,
    /// `queued`, `running`, `done`, `failed` or `expired`.
    pub status: String,
    /// Error text of a failed run.
    pub error: Option<String>,
    /// Size of the finished file, bytes.
    pub size_bytes: Option<i64>,
    /// When the finished file is removed.
    pub expires_at: Option<DateTime<Utc>>,
    /// Created at.
    pub created_at: DateTime<Utc>,
    /// The download link, when the file is ready.
    pub download: Option<ExportDownload>,
    /// Dashboard widgets of a finished `dashboard` run.
    pub widgets: Option<Vec<Value>>,
}

/// The report definitions of v1, fixed in code. Regulatory definitions come in a later version.
fn definitions() -> Vec<ReportDefinition> {
    let date = |name: &str| ReportParameter {
        name: name.to_owned(),
        param_type: "date".to_owned(),
        required: true,
    };
    vec![ReportDefinition {
        id: PRODUCTION_SUMMARY.to_owned(),
        kind: "dashboard".to_owned(),
        title: "Production summary".to_owned(),
        parameters: vec![date("from"), date("to")],
        formats: vec!["json".to_owned(), "csv".to_owned()],
    }]
}

/// Checks the body of a run against its definition. Returns the normalized parameters.
fn validate_run(body: &NewReportRun) -> ApiResult<Value> {
    let defs = definitions();
    let def = defs
        .iter()
        .find(|d| d.id == body.definition_id)
        .ok_or_else(|| issue("/definition_id", "invalid_value"))?;
    if !def.formats.iter().any(|f| f == &body.format) {
        return Err(issue("/format", "invalid_value"));
    }
    let given = body
        .parameters
        .as_object()
        .ok_or_else(|| issue("/parameters", "invalid_value"))?;
    if let Some(unknown) = given
        .keys()
        .find(|k| !def.parameters.iter().any(|p| &p.name == *k))
    {
        return Err(issue(&format!("/parameters/{unknown}"), "not_allowed"));
    }
    let mut dates = HashMap::new();
    let mut out = serde_json::Map::new();
    for p in &def.parameters {
        let pointer = format!("/parameters/{}", p.name);
        match given.get(&p.name) {
            None | Some(Value::Null) if p.required => return Err(issue(&pointer, "required")),
            None | Some(Value::Null) => {}
            Some(v) => {
                let day = v
                    .as_str()
                    .and_then(|t| chrono::NaiveDate::parse_from_str(t, "%Y-%m-%d").ok())
                    .ok_or_else(|| issue(&pointer, "invalid_value"))?;
                dates.insert(p.name.as_str(), day);
                out.insert(p.name.clone(), json!(day.format("%Y-%m-%d").to_string()));
            }
        }
    }
    if let (Some(from), Some(to)) = (dates.get("from"), dates.get("to"))
        && from > to
    {
        return Err(issue("/parameters/from", "invalid_value"));
    }
    Ok(Value::Object(out))
}

#[derive(FromRow)]
struct ReportRow {
    id: Uuid,
    format: String,
    status: String,
    error: Option<String>,
    size_bytes: Option<i64>,
    expires_at: Option<DateTime<Utc>>,
    created_at: DateTime<Utc>,
    result_object_key: Option<String>,
    params: Value,
    result: Option<Value>,
}

const SELECT_REPORT: &str = "SELECT id, format, status, error, size_bytes, expires_at, \
    created_at, result_object_key, params, result FROM export_jobs \
    WHERE id = $1 AND scope = 'report' AND deleted_at IS NULL";

fn report_run(row: ReportRow, state: &AppState) -> ApiResult<ReportRun> {
    let status = visible_status(&row.status, row.expires_at);
    let download = download_link(
        &status,
        row.result_object_key.as_deref(),
        row.expires_at,
        state,
    )?;
    let widgets = match (status.as_str(), row.result) {
        ("done", Some(Value::Array(items))) => Some(items),
        _ => None,
    };
    let definition_id = row
        .params
        .get("definition_id")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_owned();
    Ok(ReportRun {
        id: row.id,
        definition_id,
        format: row.format,
        status,
        error: row.error,
        size_bytes: row.size_bytes,
        expires_at: row.expires_at,
        created_at: row.created_at,
        download,
        widgets,
    })
}

/// Lists the report and dashboard definitions.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/report-definitions",
    tag = "import-export",
    operation_id = "report_definition_list",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "The report definitions", body = ReportDefinitionList,
        example = json!({"items": [{"id": "batch-summary", "kind": "dashboard",
            "title": "Batch summary", "parameters": [{"name": "from", "type": "date", "required": true}],
            "formats": ["json", "csv"]}]})))
)]
pub async fn report_definition_list(
    ctx: RequestContext,
    Path(_ws): Path<Uuid>,
) -> ApiResult<Json<ReportDefinitionList>> {
    ctx.require(EXPORT_PERMISSION)?;
    Ok(Json(ReportDefinitionList {
        items: definitions(),
    }))
}

/// Starts a report run.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/report-runs",
    tag = "import-export",
    operation_id = "report_run_create",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    request_body = NewReportRun,
    responses((status = 202, description = "The queued run", body = ReportRun,
        example = json!({"id": "0192f1c0-7a3b-7000-8000-000000000005",
            "definition_id": "batch-summary", "format": "csv", "status": "queued",
            "error": null, "size_bytes": null, "expires_at": null,
            "created_at": "2026-11-21T10:00:00Z", "download": null, "widgets": null})))
)]
pub async fn report_run_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path(_ws): Path<Uuid>,
    ApiJson(body): ApiJson<NewReportRun>,
) -> ApiResult<Response> {
    ctx.require(EXPORT_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let user = ctx.identity.user_id;
    let parameters = validate_run(&body)?;
    let mut tx = ctx.begin(&state.db).await?;
    let id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO export_jobs (id, workspace_id, scope, format, params, created_by, updated_by) \
         VALUES ($1, $2, 'report', $3, $4, $5, $5)",
    )
    .bind(id)
    .bind(ws)
    .bind(&body.format)
    .bind(json!({"definition_id": body.definition_id, "parameters": parameters}))
    .bind(user)
    .execute(&mut *tx)
    .await?;
    let row: ReportRow = sqlx::query_as(SELECT_REPORT)
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    tx.commit().await?;
    let run = report_run(row, &state)?;
    let mut response = (StatusCode::ACCEPTED, Json(run)).into_response();
    if let Ok(v) = format!("/v1/workspaces/{ws}/report-runs/{id}").parse() {
        response
            .headers_mut()
            .insert(axum::http::header::LOCATION, v);
    }
    Ok(response)
}

/// Returns a report run, with the download link or the dashboard widgets when it is done.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/report-runs/{id}",
    tag = "import-export",
    operation_id = "report_run_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Report run")
    ),
    responses((status = 200, description = "The run", body = ReportRun,
        example = json!({"id": "0192f1c0-7a3b-7000-8000-000000000005",
            "definition_id": "batch-summary", "format": "csv", "status": "done",
            "error": null, "size_bytes": 2048, "expires_at": "2026-11-28T10:00:00Z",
            "created_at": "2026-11-21T10:00:00Z",
            "download": {"url": "https://files.example.test/x?sig=abc", "expires_at": "2026-11-21T10:30:00Z"},
            "widgets": null})))
)]
pub async fn report_run_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<ReportRun>> {
    ctx.require(EXPORT_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row: ReportRow = sqlx::query_as(SELECT_REPORT)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(not_found)?;
    Ok(Json(report_run(row, &state)?))
}

// --- routes -------------------------------------------------------------------------------

/// The routes, wrapped with the sign-in layer. The import upload has its own body limit.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let upload = Router::new()
        .route(&format!("{WS}/imports"), post(import_create))
        .layer(DefaultBodyLimit::max(MAX_IMPORT_BYTES));
    let others = Router::new()
        .route(&format!("{WS}/imports/{{id}}"), get(import_get))
        .route(&format!("{WS}/imports/{{id}}/apply"), post(import_apply))
        .route(&format!("{WS}/exports"), post(export_create))
        .route(&format!("{WS}/exports/{{id}}"), get(export_get))
        .route(
            &format!("{WS}/report-definitions"),
            get(report_definition_list),
        )
        .route(&format!("{WS}/report-runs"), post(report_run_create))
        .route(&format!("{WS}/report-runs/{{id}}"), get(report_run_get));
    crate::authenticated(state, upload.merge(others))
}

// --- registry entry ----------------------------------------------------------------------

mod spec {
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode::{
        Conflict, Forbidden, Internal, MalformedRequest, NotFound, PayloadTooLarge, RateLimited,
        StepUpRequired, Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired,
        ValidationFailed,
    };
    use crate::openapi::{OperationSpec, file_op};

    const READ: &[crate::error::ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    /// `WRITE` plus the second step (full export).
    const EXPORT: &[crate::error::ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        StepUpRequired,
        NotFound,
        Conflict,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    const WRITE: &[crate::error::ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op(
            "import_create",
            Some("recipe.edit"),
            Some(Concurrency::Append),
            WRITE,
        ),
        file_op("import_get", Some("recipe.edit"), None, READ),
        file_op(
            "import_apply",
            Some("recipe.edit"),
            Some(Concurrency::Append),
            WRITE,
        ),
        file_op(
            "export_create",
            Some("reports.export"),
            Some(Concurrency::Append),
            EXPORT,
        ),
        file_op("export_get", Some("reports.export"), None, READ),
        file_op("report_definition_list", Some("reports.export"), None, READ),
        file_op(
            "report_run_create",
            Some("reports.export"),
            Some(Concurrency::Append),
            WRITE,
        ),
        file_op("report_run_get", Some("reports.export"), None, READ),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        import_create,
        import_get,
        import_apply,
        export_create,
        export_get,
        report_definition_list,
        report_run_create,
        report_run_get
    ),
    components(schemas(
        SourceFigures,
        ImportItem,
        ImportPreview,
        ApplyRecipe,
        ApplyIngredient,
        ApplyBody,
        CalculatedFigures,
        AppliedRecipe,
        ApplyResult,
        NewExport,
        ExportDownload,
        ExportJob,
        ReportParameter,
        ReportDefinition,
        ReportDefinitionList,
        NewReportRun,
        ReportRun
    )),
    tags((name = "import-export", description = "Recipe import (BeerXML, BeerJSON, Brewfather) and data export jobs"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "import-export",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};

#[cfg(test)]
mod match_index_tests {
    use super::MATCH_SQL;
    use sqlx::{PgPool, Row as _};

    /// Under RLS the name search must use the index; a full scan per line is too slow.
    #[sqlx::test(migrator = "db::MIGRATOR")]
    async fn the_name_search_uses_its_index(pool: PgPool) -> Result<(), sqlx::Error> {
        let mut tx = pool.begin().await?;
        sqlx::query("SET LOCAL ROLE app_api")
            .execute(&mut *tx)
            .await?;
        // The test table is small: without this a scan is cheaper than any index.
        sqlx::query("SET LOCAL enable_seqscan = off")
            .execute(&mut *tx)
            .await?;
        let plan = sqlx::query(sqlx::AssertSqlSafe(format!("EXPLAIN {MATCH_SQL}")))
            .bind(vec!["hop"])
            .bind(vec!["Cascade"])
            .fetch_all(&mut *tx)
            .await?
            .iter()
            .map(|row| row.get::<String, _>(0))
            .collect::<Vec<_>>()
            .join("\n");
        assert!(plan.contains("ingredients_kind_name_lower_idx"), "{plan}");
        Ok(())
    }
}
