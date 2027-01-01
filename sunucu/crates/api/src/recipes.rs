//! Recipes and recipe versions (T2.21, ADR-0007 section 3 "Tarif").
//!
//! A recipe holds the identity. The content lives in versions with a number. A draft changes in
//! place (`If-Match` required). A publish makes the version immutable (status `approved`, enforced
//! by database triggers), runs the calculation and stores the summary in `calc_summary`. A
//! change after the publish starts a new draft that copies the published version. A draft save
//! also stores the summary of the new content in `calc_summary`, so lists show current figures
//! (B8); the calculate endpoint calculates a draft again each time.
//!
//! The lines of a version (fermentables, hops, yeasts, miscs, water additions) copy the
//! properties of the library ingredient when the line is written (the snapshot of an
//! `IngredientUse`). The recipe does not change when the library changes. The equipment is copied
//! into `equipment_snapshot` in the same way, and again at the publish.
//!
//! The API has no formulas. Gravities, alcohol, bitterness and colour come from the engine.
//! TODO: `est_cells_ml` and `honey_pct` are simple ratios computed here. Move them into the engine
//! (ADR-0006 gaps) when the engine has the per-fermentable points.

#![allow(clippy::too_many_lines)]

use std::collections::HashMap;
use std::fmt::Write as _;

use axum::{
    Json, Router,
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::get,
};
use chrono::{DateTime, Utc};
use db::{AuditEvent, NewAuditEntry};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};
use sqlx::{FromRow, PgConnection};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::{
    AppState,
    concurrency::{self, Concurrency, check_if_match},
    context::RequestContext,
    engine::{CalcScope, CalcTarget, proto},
    error::{ApiError, ApiJson, ApiQuery, ApiResult, ErrorCode, FieldIssue, MergePatch},
    library::{created_response, issue, merge, name_cursor, not_found, paging, workspace},
    pagination::{ListParams, Page},
    recipe_org::{conflict, optional_body, recipe_event},
};

/// Permission that reads recipes.
pub const READ_PERMISSION: &str = "recipe.view";
/// Permission that changes recipes and drafts (and publishes in Home mode).
pub const WRITE_PERMISSION: &str = "recipe.edit";
/// Permission that publishes a version in Business mode.
pub const APPROVE_PERMISSION: &str = "recipe.approve";

const KINDS: &[&str] = &[
    "extract",
    "partial_mash",
    "all_grain",
    "cider",
    "mead",
    "wine",
    "seltzer",
];

/// Columns that a line row sends to the client are all except these.
const LINE_STRIP: &str = "ARRAY['workspace_id','recipe_version_id','created_at','updated_at','deleted_at','created_by','updated_by','version']";

/// Line sections of a version: (JSON key, table, columns without the common ones).
const SECTIONS: &[(&str, &str, &str)] = &[
    (
        "fermentables",
        "recipe_fermentables",
        "ingredient_id, name, amount_kg, usage, grain_type, yield_pct, color_srm, \
         not_fermentable, late_extract_min, max_in_batch_pct, ibu_l_per_kg, acid_pct",
    ),
    (
        "hops",
        "recipe_hops",
        "ingredient_id, name, amount_kg, alpha_pct, form, usage, time_min, whirlpool_temp_c",
    ),
    (
        "yeasts",
        "recipe_yeasts",
        "ingredient_id, name, form, min_attenuation_pct, max_attenuation_pct, tolerance_abv_pct, \
         add_to_secondary, total_cells_billion, viable_cells_billion, packs, viability_pct, \
         use_packages, amount_kg, cells_per_ml_billion, dry_pitch_rate_g_per_hl",
    ),
    (
        "miscs",
        "recipe_miscs",
        "ingredient_id, name, amount, is_liquid, usage, time_min",
    ),
    (
        "water_additions",
        "recipe_water_additions",
        "agent, stage, amount_kg, concentration_pct",
    ),
];

const HEADER_KEYS: &[&str] = &[
    "kind",
    "style_id",
    "equipment_id",
    "batch_volume_l",
    "boil_volume_l",
    "boil_time_min",
    "efficiency_pct",
    "target_og_sg",
    "target_fg_sg",
    "target_ibu",
    "target_srm",
    "target_abv_pct",
    "target_co2_vols",
    "change_note",
    "mash_snapshot",
    "fermentation_snapshot",
    "water_snapshot",
    "options",
];

// --- representations ----------------------------------------------------------------------

/// A recipe (the identity; the content is in the versions).
#[derive(Debug, Clone, Serialize, FromRow, ToSchema)]
pub struct Recipe {
    /// Identifier.
    pub id: Uuid,
    /// Name.
    pub name: String,
    /// Folder.
    pub folder_id: Option<Uuid>,
    /// The owner closed the recipe to changes (Home mode).
    pub is_locked: bool,
    /// Notes.
    pub notes: Option<String>,
    /// The last published version.
    pub approved_version_id: Option<Uuid>,
    /// The open draft.
    pub draft_version_id: Option<Uuid>,
    /// Kind of the published (or else the draft) version.
    pub kind: Option<String>,
    /// Calculation summary of the published (or else the draft) version, as in
    /// `recipe_version_get`. A draft gets its summary when it is saved; `null` when the version
    /// has no fermentables or the calculation was not available.
    #[schema(value_type = Option<Object>)]
    pub calc_summary: Option<Value>,
    /// Tags of the recipe.
    pub tag_ids: Vec<Uuid>,
    /// The caller marked the recipe as favorite.
    pub is_favorite: bool,
    /// Created at.
    pub created_at: DateTime<Utc>,
    /// Updated at.
    pub updated_at: DateTime<Utc>,
    /// Deleted at (soft delete).
    pub deleted_at: Option<DateTime<Utc>>,
    /// Record version (`ETag`).
    pub version: i64,
}

/// One ingredient line of a version. All properties are copies (the snapshot).
#[derive(Debug, Default, Clone, Deserialize, ToSchema)]
pub struct FermentableLine {
    /// Keep this line identifier when the lines are replaced.
    pub id: Option<Uuid>,
    /// Library ingredient. Missing properties are copied from it.
    pub ingredient_id: Option<Uuid>,
    /// Name.
    pub name: Option<String>,
    /// Amount, kg.
    pub amount_kg: f64,
    /// `mash` (default), `steep`, `boil`, `whirlpool`, `primary`, `secondary`, `tertiary`, `bottling`, `sparge`.
    pub usage: Option<String>,
    /// `grain`, `extract`, `sugar`, `adjunct`, `dry_extract`, `fruit`, `juice`, `honey`, `acid`.
    pub grain_type: Option<String>,
    /// Yield, percent.
    pub yield_pct: Option<f64>,
    /// Color, SRM.
    pub color_srm: Option<f64>,
    /// The fermentable adds no fermentable extract.
    pub not_fermentable: Option<bool>,
    /// Late extract, minutes before the end of the boil.
    pub late_extract_min: Option<f64>,
    /// Largest share in a batch, percent.
    pub max_in_batch_pct: Option<f64>,
    /// Bitterness an extract adds, IBU L per kg.
    pub ibu_l_per_kg: Option<f64>,
    /// Acid share of an acid malt, percent (`F_G_ACID_PCT`, formuller/03 §5.4b). Only a grain
    /// whose name marks an acid malt uses it.
    #[schema(minimum = 0, maximum = 100)]
    pub acid_pct: Option<f64>,
}

/// A hop line.
#[derive(Debug, Default, Clone, Deserialize, ToSchema)]
pub struct HopLine {
    /// Keep this line identifier when the lines are replaced.
    pub id: Option<Uuid>,
    /// Library ingredient.
    pub ingredient_id: Option<Uuid>,
    /// Name.
    pub name: Option<String>,
    /// Amount, kg (liter for extracts).
    pub amount_kg: f64,
    /// Alpha acid, percent.
    pub alpha_pct: Option<f64>,
    /// `pellet` (default), `plug`, `leaf`, `co2_extract`, `isomerized_extract`.
    pub form: Option<String>,
    /// `boil` (default), `dry_hop`, `mash`, `first_wort`, `whirlpool`.
    pub usage: Option<String>,
    /// Time, minutes.
    pub time_min: Option<f64>,
    /// Whirlpool temperature, degrees C.
    pub whirlpool_temp_c: Option<f64>,
}

/// A yeast line.
#[derive(Debug, Default, Clone, Deserialize, ToSchema)]
pub struct YeastLine {
    /// Keep this line identifier when the lines are replaced.
    pub id: Option<Uuid>,
    /// Library ingredient.
    pub ingredient_id: Option<Uuid>,
    /// Name.
    pub name: Option<String>,
    /// `liquid`, `dry`, `slant`, `culture`.
    pub form: Option<String>,
    /// Lowest apparent attenuation, percent.
    pub min_attenuation_pct: Option<f64>,
    /// Highest apparent attenuation, percent.
    pub max_attenuation_pct: Option<f64>,
    /// Alcohol tolerance, percent ABV.
    pub tolerance_abv_pct: Option<f64>,
    /// Added in secondary.
    pub add_to_secondary: Option<bool>,
    /// Cells in one pack, billion.
    pub total_cells_billion: Option<f64>,
    /// Viable cells in one pack, billion.
    pub viable_cells_billion: Option<f64>,
    /// Packs (default 1).
    pub packs: Option<f64>,
    /// Viability, percent.
    pub viability_pct: Option<f64>,
    /// Use the pack counts (default true).
    pub use_packages: Option<bool>,
    /// Amount, kg (dry yeast).
    pub amount_kg: Option<f64>,
    /// Cells per mL, billion.
    pub cells_per_ml_billion: Option<f64>,
    /// Dry pitch rate, g per hL.
    pub dry_pitch_rate_g_per_hl: Option<f64>,
}

/// A misc line.
#[derive(Debug, Default, Clone, Deserialize, ToSchema)]
pub struct MiscLine {
    /// Keep this line identifier when the lines are replaced.
    pub id: Option<Uuid>,
    /// Library ingredient.
    pub ingredient_id: Option<Uuid>,
    /// Name.
    pub name: Option<String>,
    /// Amount (L for a liquid, else kg).
    pub amount: f64,
    /// The misc is a liquid.
    pub is_liquid: Option<bool>,
    /// `boil` (default), `mash`, `primary`, `secondary`, `bottling`, `sparge`, `whirlpool`.
    pub usage: Option<String>,
    /// Time, minutes.
    pub time_min: Option<f64>,
}

/// A water addition line.
#[derive(Debug, Default, Clone, Deserialize, ToSchema)]
pub struct WaterAdditionLine {
    /// Keep this line identifier when the lines are replaced.
    pub id: Option<Uuid>,
    /// Salt or acid (`gypsum`, `calcium_chloride`, `epsom_salt`, `baking_soda`, `chalk`, ...).
    pub agent: String,
    /// `mash` (default), `sparge`, `boil`.
    pub stage: Option<String>,
    /// Amount, kg.
    pub amount_kg: f64,
    /// Concentration of an acid solution, percent.
    pub concentration_pct: Option<f64>,
}

/// The editable content of a version (create and the merge target of a patch).
#[derive(Debug, Default, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct VersionInput {
    /// `extract`, `partial_mash`, `all_grain` (default), `cider`, `mead`, `wine`, `seltzer`.
    pub kind: Option<String>,
    /// Style.
    pub style_id: Option<Uuid>,
    /// Equipment. Missing volumes and efficiency come from it.
    pub equipment_id: Option<Uuid>,
    /// Batch volume into the fermenter, L.
    pub batch_volume_l: Option<f64>,
    /// Pre-boil volume, L.
    pub boil_volume_l: Option<f64>,
    /// Boil time, minutes.
    pub boil_time_min: Option<f64>,
    /// Brewhouse efficiency, percent. Missing: the value of the equipment, else 72.
    pub efficiency_pct: Option<f64>,
    /// Target OG, SG.
    pub target_og_sg: Option<f64>,
    /// Target FG, SG.
    pub target_fg_sg: Option<f64>,
    /// Target bitterness, IBU.
    pub target_ibu: Option<f64>,
    /// Target color, SRM.
    pub target_srm: Option<f64>,
    /// Target alcohol, percent.
    pub target_abv_pct: Option<f64>,
    /// Target CO2, volumes.
    pub target_co2_vols: Option<f64>,
    /// Note on the change.
    pub change_note: Option<String>,
    /// Mash profile snapshot: `{biab, steps: [{kind, temp_c, infusion_l, time_min}]}`.
    #[schema(value_type = Option<Object>)]
    pub mash_snapshot: Option<Value>,
    /// Fermentation profile snapshot: `{steps: [{name, days, temp_c}]}`.
    #[schema(value_type = Option<Object>)]
    pub fermentation_snapshot: Option<Value>,
    /// Water profile snapshot (B9): `{source, target_ph, ph_model}`. `source` is the source
    /// water, a copy of a water profile: `water_profile_id`, `name`, `calcium_mg_l`,
    /// `magnesium_mg_l`, `sodium_mg_l`, `sulfate_mg_l`, `chloride_mg_l`, `bicarbonate_mg_l`,
    /// `ph`. `target_ph` is the target mash pH (default 5.2); `ph_model` is `mph3` (default) or
    /// `bw`. Without `source` the summary has no `water_profile`.
    #[schema(value_type = Option<Object>)]
    pub water_snapshot: Option<Value>,
    /// Calculation options (engine `RecipeOptions` keys and `ibu_equation`). A missing option
    /// uses the workspace setting, then the default of the engine. Plan keys (B9):
    /// `ale_type` (`ale` default, `lager`, `hybrid`) for the yeast pitch rate,
    /// `carbonation_temp_c` (default: the highest fermentation step temperature) and
    /// `priming_agent` (`corn_sugar` default, `dme`, `table_sugar`) for the priming plan.
    #[schema(value_type = Option<Object>)]
    pub options: Option<Value>,
    /// Fermentable lines (replaces all).
    pub fermentables: Option<Vec<FermentableLine>>,
    /// Hop lines (replaces all).
    pub hops: Option<Vec<HopLine>>,
    /// Yeast lines (replaces all).
    pub yeasts: Option<Vec<YeastLine>>,
    /// Misc lines (replaces all).
    pub miscs: Option<Vec<MiscLine>>,
    /// Water addition lines (replaces all).
    pub water_additions: Option<Vec<WaterAdditionLine>>,
}

/// Body of a recipe create.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewRecipe {
    /// Name, 1 to 200 characters.
    pub name: String,
    /// Folder.
    pub folder_id: Option<Uuid>,
    /// Notes.
    pub notes: Option<String>,
    /// Tags.
    #[serde(default)]
    pub tag_ids: Vec<Uuid>,
    /// Content of the first draft.
    #[serde(default)]
    pub version: VersionInput,
}

/// Merge patch of a recipe.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RecipePatch {
    /// Name.
    pub name: Option<String>,
    /// Folder (`null` removes it).
    pub folder_id: Option<Uuid>,
    /// Notes.
    pub notes: Option<String>,
    /// Lock the recipe against changes.
    pub is_locked: Option<bool>,
}

/// Body of a new draft.
#[derive(Debug, Default, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct NewDraft {
    /// Version to copy (default: the last published, else the newest).
    pub from_version_id: Option<Uuid>,
    /// Note on the change.
    pub change_note: Option<String>,
}

/// Body of a publish.
#[derive(Debug, Default, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct PublishBody {
    /// Note on the change.
    pub change_note: Option<String>,
}

/// Scaling mode of a scaling preview (formuller/07 §4.1, §4.2).
#[derive(Debug, Clone, Copy, Deserialize, Serialize, ToSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RecipeScaleMode {
    /// Keep the target values: the engine reaches the OG and the IBU of the source recipe with
    /// the target equipment and efficiency. Aroma hops, misc and salts keep their amount per
    /// litre.
    Target,
    /// Multiply every line by the volume ratio.
    Ratio,
}

/// Body of a scaling preview.
#[derive(Debug, Default, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ScaleBody {
    /// The volume ratio: the new batch volume is the current volume times this factor.
    pub factor: Option<f64>,
    /// Or: the new batch volume, L. With `equipment_id` and neither field, the batch volume
    /// of the equipment.
    pub batch_volume_l: Option<f64>,
    /// Target equipment profile: its efficiency, losses, altitude and hop utilisation are used.
    pub equipment_id: Option<Uuid>,
    /// `target` (default with `equipment_id`) or `ratio` (default without it).
    pub mode: Option<RecipeScaleMode>,
    /// Calculate the scaled recipe with the engine (default true).
    pub calculate: Option<bool>,
}

/// What a target adjustment changes.
#[derive(Debug, Clone, Copy, Deserialize, Serialize, ToSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AdjustTargetKind {
    /// Original gravity (SG). Fermentables scale; hops keep the IBU.
    Og,
    /// Bitterness (IBU). Hops scale.
    Ibu,
    /// Colour (SRM). The grain bill changes; the OG and the IBU stay.
    Color,
}

/// Body of a target adjustment preview.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct AdjustBody {
    /// What to adjust.
    pub target: AdjustTargetKind,
    /// Target value: SG for `og`, IBU for `ibu`, SRM for `color`.
    pub value: f64,
}

/// Filter of the recipe list.
#[derive(Debug, Default, Deserialize)]
pub struct RecipeFilter {
    /// Text in the name (case blind).
    pub q: Option<String>,
    /// Folder.
    pub folder_id: Option<Uuid>,
    /// Tag.
    pub tag_id: Option<Uuid>,
    /// Only favorites of the caller.
    pub favorite: Option<bool>,
    /// Kind of the version.
    pub kind: Option<String>,
}

// --- helpers ------------------------------------------------------------------------------

fn constraint_error(e: sqlx::Error) -> ApiError {
    match crate::library::sqlstate(&e).as_deref() {
        Some("23514" | "22003" | "22P02") => issue("/", "constraint_violated"),
        Some("23503") => issue("/", "reference_not_found"),
        Some("23505") => conflict("/", "draft_exists"),
        Some("23000") => conflict("/", "version_immutable"),
        _ => e.into(),
    }
}

fn recipe_cols(user: &str) -> String {
    format!(
        "r.id, r.name, r.folder_id, r.is_locked, r.notes, r.approved_version_id, \
         r.draft_version_id, \
         (SELECT v.kind FROM recipe_versions v \
            WHERE v.id = COALESCE(r.approved_version_id, r.draft_version_id)) AS kind, \
         (SELECT v.calc_summary FROM recipe_versions v \
            WHERE v.id = COALESCE(r.approved_version_id, r.draft_version_id)) AS calc_summary, \
         COALESCE((SELECT array_agg(t.tag_id ORDER BY t.tag_id) FROM recipe_tags t \
            WHERE t.recipe_id = r.id), '{{}}'::uuid[]) AS tag_ids, \
         EXISTS (SELECT 1 FROM favorites f WHERE f.recipe_id = r.id AND f.user_id = {user}) AS is_favorite, \
         r.created_at, r.updated_at, r.deleted_at, r.version"
    )
}

pub(crate) async fn fetch_recipe(tx: &mut PgConnection, user: Uuid, id: Uuid) -> ApiResult<Recipe> {
    sqlx::query_as(sqlx::AssertSqlSafe(format!(
        "SELECT {} FROM recipes r WHERE r.id = $2 AND r.deleted_at IS NULL",
        recipe_cols("$1")
    )))
    .bind(user)
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

fn version_sql() -> String {
    let mut parts = String::new();
    for (key, table, _) in SECTIONS {
        let _ = write!(
            parts,
            "'{key}', (SELECT COALESCE(jsonb_agg(to_jsonb(l) - {LINE_STRIP} ORDER BY l.position), \
             '[]'::jsonb) FROM {table} l WHERE l.recipe_version_id = v.id), "
        );
    }
    parts.truncate(parts.len() - 2);
    format!(
        "SELECT (to_jsonb(v) - ARRAY['workspace_id','created_by','updated_by','deleted_at']) \
         || jsonb_build_object({parts}) FROM recipe_versions v \
         WHERE v.id = $1 AND v.deleted_at IS NULL"
    )
}

/// The full version as JSON (header, snapshots, lines, `calc_summary`).
pub(crate) async fn version_json(tx: &mut PgConnection, id: Uuid) -> ApiResult<Value> {
    sqlx::query_scalar(sqlx::AssertSqlSafe(version_sql()))
        .bind(id)
        .fetch_optional(tx)
        .await?
        .ok_or_else(not_found)
}

fn num(v: &Value, key: &str) -> f64 {
    v.get(key).and_then(Value::as_f64).unwrap_or(0.0)
}

fn opt_num(v: &Value, key: &str) -> Option<f64> {
    v.get(key).and_then(Value::as_f64)
}

fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or_default()
}

fn flag(v: &Value, key: &str) -> bool {
    v.get(key).and_then(Value::as_bool).unwrap_or(false)
}

fn lines<'a>(v: &'a Value, key: &str) -> &'a [Value] {
    v.get(key)
        .and_then(Value::as_array)
        .map_or(&[], Vec::as_slice)
}

fn with_schema(field: &str, value: Option<Value>) -> ApiResult<Option<Value>> {
    match value {
        None | Some(Value::Null) => Ok(None),
        Some(Value::Object(mut m)) => {
            m.insert("schema_version".to_owned(), json!(1));
            Ok(Some(Value::Object(m)))
        }
        Some(_) => Err(issue(&format!("/{field}"), "invalid_value")),
    }
}

/// Schema of the equipment snapshot. From 2 on (#1925) the engine uses its
/// `grain_absorption_l_per_kg`.
const EQUIPMENT_SNAPSHOT_SCHEMA: i64 = 2;

/// The default grain absorption before #1925. It had no effect on a calculation.
const OLD_DEFAULT_ABSORPTION: f64 = 1.04;

/// The grain absorption of an equipment snapshot for the engine; `None` means the constant of
/// the engine. The old default in an old snapshot had no effect, so it stays without one: a
/// published version cannot change, and a draft from it must give the same water (#1925).
/// Migration 0280 does the same for the equipment rows.
fn snapshot_absorption(eq: &Value) -> Option<f64> {
    let schema = eq.get("schema_version").and_then(Value::as_i64);
    let old = schema.is_none_or(|v| v < EQUIPMENT_SNAPSHOT_SCHEMA);
    opt_num(eq, "grain_absorption_l_per_kg")
        .filter(|a| !(old && (a - OLD_DEFAULT_ABSORPTION).abs() < f64::EPSILON))
}

/// Copy of an equipment row for the version (the snapshot).
async fn equipment_snapshot(tx: &mut PgConnection, id: Uuid) -> ApiResult<Value> {
    let row: Option<Value> = sqlx::query_scalar(
        "SELECT to_jsonb(e) - ARRAY['workspace_id','created_at','updated_at','deleted_at', \
            'created_by','updated_by','version'] FROM equipment e \
         WHERE e.id = $1 AND e.deleted_at IS NULL",
    )
    .bind(id)
    .fetch_optional(tx)
    .await?;
    let mut row = row.ok_or_else(|| issue("/equipment_id", "not_found"))?;
    if let Some(m) = row.as_object_mut() {
        m.insert(
            "schema_version".to_owned(),
            json!(EQUIPMENT_SNAPSHOT_SCHEMA),
        );
        m.insert("equipment_id".to_owned(), json!(id));
    }
    Ok(row)
}

/// Brewhouse efficiency of a version without an efficiency and without equipment (#1890, K57):
/// the BeerSmith default, also the efficiency of the worked examples in `formuller/01`.
const DEFAULT_EFFICIENCY_PCT: f64 = 72.0;

/// Header of a version with the defaults filled.
struct Header {
    kind: String,
    style_id: Option<Uuid>,
    equipment_id: Option<Uuid>,
    batch_volume_l: f64,
    boil_volume_l: Option<f64>,
    boil_time_min: f64,
    efficiency_pct: f64,
    targets: [Option<f64>; 6],
    change_note: Option<String>,
    equipment_snapshot: Value,
    mash: Option<Value>,
    fermentation: Option<Value>,
    water: Option<Value>,
    options: Value,
}

async fn resolve_header(
    tx: &mut PgConnection,
    input: &VersionInput,
    previous: Option<(Option<Uuid>, Value)>,
) -> ApiResult<Header> {
    let kind = input.kind.clone().unwrap_or_else(|| "all_grain".to_owned());
    if !KINDS.contains(&kind.as_str()) {
        return Err(issue("/kind", "invalid_value"));
    }
    let equipment_snapshot = match (input.equipment_id, previous) {
        (Some(id), Some((Some(prev), snap))) if prev == id => snap,
        (Some(id), _) => equipment_snapshot(tx, id).await?,
        (None, Some((_, snap)))
            if input.equipment_id.is_none() && snap.get("equipment_id").is_none() =>
        {
            snap
        }
        (None, _) => json!({"schema_version": 1}),
    };
    let from_eq = |key: &str| opt_num(&equipment_snapshot, key);
    let batch_volume_l = input
        .batch_volume_l
        .or_else(|| from_eq("batch_volume_l"))
        .ok_or_else(|| issue("/batch_volume_l", "required"))?;
    let efficiency_pct = input
        .efficiency_pct
        .or_else(|| from_eq("efficiency_pct"))
        .unwrap_or(DEFAULT_EFFICIENCY_PCT);
    Ok(Header {
        kind,
        style_id: input.style_id,
        equipment_id: input.equipment_id,
        batch_volume_l,
        boil_volume_l: input.boil_volume_l.or_else(|| from_eq("boil_volume_l")),
        boil_time_min: input
            .boil_time_min
            .or_else(|| from_eq("boil_time_min"))
            .unwrap_or(60.0),
        efficiency_pct,
        targets: [
            input.target_og_sg,
            input.target_fg_sg,
            input.target_ibu,
            input.target_srm,
            input.target_abv_pct,
            input.target_co2_vols,
        ],
        change_note: input.change_note.clone(),
        equipment_snapshot,
        mash: with_schema("mash_snapshot", input.mash_snapshot.clone())?,
        fermentation: with_schema("fermentation_snapshot", input.fermentation_snapshot.clone())?,
        water: with_schema("water_snapshot", input.water_snapshot.clone())?,
        options: with_schema("options", input.options.clone())?
            .unwrap_or(json!({"schema_version": 1})),
    })
}

/// A library ingredient with its detail (`to_jsonb` of both rows).
async fn library_row(
    tx: &mut PgConnection,
    kind: &str,
    section: &str,
    idx: usize,
    id: Uuid,
) -> ApiResult<Value> {
    let table = match kind {
        "fermentable" => "ingredient_fermentables",
        "hop" => "ingredient_hops",
        "yeast" => "ingredient_yeasts",
        _ => "ingredient_miscs",
    };
    sqlx::query_scalar(sqlx::AssertSqlSafe(format!(
        "SELECT to_jsonb(i) || to_jsonb(d) FROM ingredients i JOIN {table} d ON d.id = i.id \
         WHERE i.id = $1 AND i.kind = $2 AND i.deleted_at IS NULL"
    )))
    .bind(id)
    .bind(kind)
    .fetch_optional(tx)
    .await?
    .ok_or_else(|| issue(&format!("/{section}/{idx}/ingredient_id"), "not_found"))
}

fn required<T>(value: Option<T>, section: &str, idx: usize, field: &str) -> ApiResult<T> {
    value.ok_or_else(|| issue(&format!("/{section}/{idx}/{field}"), "required"))
}

async fn resolve_fermentable(
    tx: &mut PgConnection,
    idx: usize,
    l: &FermentableLine,
) -> ApiResult<Value> {
    let lib = match l.ingredient_id {
        Some(id) => Some(library_row(tx, "fermentable", "fermentables", idx, id).await?),
        None => None,
    };
    let lf = |k: &str| lib.as_ref().and_then(|v| opt_num(v, k));
    let ls = |k: &str| lib.as_ref().map(|v| text(v, k).to_owned());
    Ok(json!({
        "id": l.id.unwrap_or_else(Uuid::now_v7),
        "ingredient_id": l.ingredient_id,
        "name": required(l.name.clone().or_else(|| ls("name")), "fermentables", idx, "name")?,
        "amount_kg": l.amount_kg,
        "usage": l.usage.clone().unwrap_or_else(|| "mash".to_owned()),
        "grain_type": required(l.grain_type.clone().or_else(|| ls("grain_type")), "fermentables", idx, "grain_type")?,
        "yield_pct": required(l.yield_pct.or_else(|| lf("yield_pct")), "fermentables", idx, "yield_pct")?,
        "color_srm": l.color_srm.or_else(|| lf("color_srm")).unwrap_or(0.0),
        "not_fermentable": l.not_fermentable
            .or_else(|| lib.as_ref().and_then(|v| v.get("not_fermentable").and_then(Value::as_bool)))
            .unwrap_or(false),
        "late_extract_min": l.late_extract_min.unwrap_or(0.0),
        "max_in_batch_pct": l.max_in_batch_pct.or_else(|| lf("max_in_batch_pct")).unwrap_or(100.0),
        "ibu_l_per_kg": l.ibu_l_per_kg.or_else(|| lf("ibu_l_per_kg")).unwrap_or(0.0),
        "acid_pct": l.acid_pct,
    }))
}

async fn resolve_hop(tx: &mut PgConnection, idx: usize, l: &HopLine) -> ApiResult<Value> {
    let lib = match l.ingredient_id {
        Some(id) => Some(library_row(tx, "hop", "hops", idx, id).await?),
        None => None,
    };
    let lf = |k: &str| lib.as_ref().and_then(|v| opt_num(v, k));
    let ls = |k: &str| lib.as_ref().map(|v| text(v, k).to_owned());
    Ok(json!({
        "id": l.id.unwrap_or_else(Uuid::now_v7),
        "ingredient_id": l.ingredient_id,
        "name": required(l.name.clone().or_else(|| ls("name")), "hops", idx, "name")?,
        "amount_kg": l.amount_kg,
        "alpha_pct": required(l.alpha_pct.or_else(|| lf("alpha_pct")), "hops", idx, "alpha_pct")?,
        "form": l.form.clone().or_else(|| ls("form")).unwrap_or_else(|| "pellet".to_owned()),
        "usage": l.usage.clone().unwrap_or_else(|| "boil".to_owned()),
        "time_min": l.time_min.unwrap_or(0.0),
        "whirlpool_temp_c": l.whirlpool_temp_c,
    }))
}

async fn resolve_yeast(tx: &mut PgConnection, idx: usize, l: &YeastLine) -> ApiResult<Value> {
    let lib = match l.ingredient_id {
        Some(id) => Some(library_row(tx, "yeast", "yeasts", idx, id).await?),
        None => None,
    };
    let lf = |k: &str| lib.as_ref().and_then(|v| opt_num(v, k));
    let ls = |k: &str| lib.as_ref().map(|v| text(v, k).to_owned());
    Ok(json!({
        "id": l.id.unwrap_or_else(Uuid::now_v7),
        "ingredient_id": l.ingredient_id,
        "name": required(l.name.clone().or_else(|| ls("name")), "yeasts", idx, "name")?,
        "form": required(l.form.clone().or_else(|| ls("form")), "yeasts", idx, "form")?,
        "min_attenuation_pct": required(l.min_attenuation_pct.or_else(|| lf("min_attenuation_pct")), "yeasts", idx, "min_attenuation_pct")?,
        "max_attenuation_pct": required(l.max_attenuation_pct.or_else(|| lf("max_attenuation_pct")), "yeasts", idx, "max_attenuation_pct")?,
        "tolerance_abv_pct": l.tolerance_abv_pct.or_else(|| lf("tolerance_abv_pct")),
        "add_to_secondary": l.add_to_secondary.unwrap_or(false),
        "total_cells_billion": l.total_cells_billion.or_else(|| lf("total_cells_billion")),
        "viable_cells_billion": l.viable_cells_billion,
        "packs": l.packs.unwrap_or(1.0),
        "viability_pct": l.viability_pct,
        "use_packages": l.use_packages.unwrap_or(true),
        "amount_kg": l.amount_kg.unwrap_or(0.0),
        "cells_per_ml_billion": l.cells_per_ml_billion.or_else(|| lf("cells_per_ml_billion")),
        "dry_pitch_rate_g_per_hl": l.dry_pitch_rate_g_per_hl.or_else(|| lf("dry_pitch_rate_g_per_hl")),
    }))
}

async fn resolve_misc(tx: &mut PgConnection, idx: usize, l: &MiscLine) -> ApiResult<Value> {
    let lib = match l.ingredient_id {
        Some(id) => Some(library_row(tx, "misc", "miscs", idx, id).await?),
        None => None,
    };
    let ls = |k: &str| lib.as_ref().map(|v| text(v, k).to_owned());
    Ok(json!({
        "id": l.id.unwrap_or_else(Uuid::now_v7),
        "ingredient_id": l.ingredient_id,
        "name": required(l.name.clone().or_else(|| ls("name")), "miscs", idx, "name")?,
        "amount": l.amount,
        "is_liquid": l.is_liquid
            .or_else(|| lib.as_ref().and_then(|v| v.get("is_liquid").and_then(Value::as_bool)))
            .unwrap_or(false),
        "usage": l.usage.clone()
            .or_else(|| lib.as_ref().and_then(|v| v.get("default_usage").and_then(Value::as_str).map(str::to_owned)))
            .unwrap_or_else(|| "boil".to_owned()),
        "time_min": l.time_min.unwrap_or(0.0),
    }))
}

/// Resolves the lines of one section (library snapshot) into full line objects.
async fn resolve_section(
    tx: &mut PgConnection,
    key: &str,
    input: &VersionInput,
) -> ApiResult<Option<Vec<Value>>> {
    macro_rules! each {
        ($list:expr, $f:ident) => {{
            let Some(list) = $list.as_ref() else {
                return Ok(None);
            };
            let mut out = Vec::with_capacity(list.len());
            for (i, l) in list.iter().enumerate() {
                out.push($f(tx, i, l).await?);
            }
            Ok(Some(out))
        }};
    }
    match key {
        "fermentables" => each!(input.fermentables, resolve_fermentable),
        "hops" => each!(input.hops, resolve_hop),
        "yeasts" => each!(input.yeasts, resolve_yeast),
        "miscs" => each!(input.miscs, resolve_misc),
        _ => Ok(input.water_additions.as_ref().map(|list| {
            list.iter()
                .map(|l| {
                    json!({
                        "id": l.id.unwrap_or_else(Uuid::now_v7),
                        "agent": l.agent,
                        "stage": l.stage.clone().unwrap_or_else(|| "mash".to_owned()),
                        "amount_kg": l.amount_kg,
                        "concentration_pct": l.concentration_pct,
                    })
                })
                .collect()
        })),
    }
}

/// Replaces the lines of one section of a draft.
async fn write_section(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    version_id: Uuid,
    key: &str,
    rows: &[Value],
) -> ApiResult<()> {
    let (_, table, cols) = SECTIONS
        .iter()
        .find(|(k, _, _)| *k == key)
        .ok_or_else(|| ApiError::new(ErrorCode::Internal))?;
    sqlx::query(sqlx::AssertSqlSafe(format!(
        "DELETE FROM {table} WHERE recipe_version_id = $1"
    )))
    .bind(version_id)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    for (position, row) in rows.iter().enumerate() {
        let position = i32::try_from(position).unwrap_or(i32::MAX);
        let id = row
            .get("id")
            .and_then(Value::as_str)
            .and_then(|s| Uuid::parse_str(s).ok())
            .unwrap_or_else(Uuid::now_v7);
        let ingredient = row
            .get("ingredient_id")
            .and_then(Value::as_str)
            .and_then(|s| Uuid::parse_str(s).ok());
        let q = |sql: String| sqlx::AssertSqlSafe(sql);
        let head = format!(
            "INSERT INTO {table} (id, workspace_id, recipe_version_id, position, {cols}, created_by, updated_by) VALUES "
        );
        let result = match key {
            "fermentables" => {
                sqlx::query(q(format!(
                    "{head}($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$17)"
                )))
                .bind(id)
                .bind(ws)
                .bind(version_id)
                .bind(position)
                .bind(ingredient)
                .bind(text(row, "name"))
                .bind(num(row, "amount_kg"))
                .bind(text(row, "usage"))
                .bind(text(row, "grain_type"))
                .bind(num(row, "yield_pct"))
                .bind(num(row, "color_srm"))
                .bind(flag(row, "not_fermentable"))
                .bind(num(row, "late_extract_min"))
                .bind(num(row, "max_in_batch_pct"))
                .bind(num(row, "ibu_l_per_kg"))
                .bind(opt_num(row, "acid_pct"))
                .bind(user)
                .execute(&mut *tx)
                .await
            }
            "hops" => {
                sqlx::query(q(format!(
                    "{head}($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13)"
                )))
                .bind(id)
                .bind(ws)
                .bind(version_id)
                .bind(position)
                .bind(ingredient)
                .bind(text(row, "name"))
                .bind(num(row, "amount_kg"))
                .bind(num(row, "alpha_pct"))
                .bind(text(row, "form"))
                .bind(text(row, "usage"))
                .bind(num(row, "time_min"))
                .bind(opt_num(row, "whirlpool_temp_c"))
                .bind(user)
                .execute(&mut *tx)
                .await
            }
            "yeasts" => sqlx::query(q(format!(
                "{head}($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$20)"
            )))
            .bind(id)
            .bind(ws)
            .bind(version_id)
            .bind(position)
            .bind(ingredient)
            .bind(text(row, "name"))
            .bind(text(row, "form"))
            .bind(num(row, "min_attenuation_pct"))
            .bind(num(row, "max_attenuation_pct"))
            .bind(opt_num(row, "tolerance_abv_pct"))
            .bind(flag(row, "add_to_secondary"))
            .bind(opt_num(row, "total_cells_billion"))
            .bind(opt_num(row, "viable_cells_billion"))
            .bind(num(row, "packs"))
            .bind(opt_num(row, "viability_pct"))
            .bind(
                row.get("use_packages")
                    .and_then(Value::as_bool)
                    .unwrap_or(true),
            )
            .bind(num(row, "amount_kg"))
            .bind(opt_num(row, "cells_per_ml_billion"))
            .bind(opt_num(row, "dry_pitch_rate_g_per_hl"))
            .bind(user)
            .execute(&mut *tx)
            .await,
            "miscs" => {
                sqlx::query(q(format!("{head}($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)")))
                    .bind(id)
                    .bind(ws)
                    .bind(version_id)
                    .bind(position)
                    .bind(ingredient)
                    .bind(text(row, "name"))
                    .bind(num(row, "amount"))
                    .bind(flag(row, "is_liquid"))
                    .bind(text(row, "usage"))
                    .bind(num(row, "time_min"))
                    .bind(user)
                    .execute(&mut *tx)
                    .await
            }
            _ => {
                sqlx::query(q(format!("{head}($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)")))
                    .bind(id)
                    .bind(ws)
                    .bind(version_id)
                    .bind(position)
                    .bind(text(row, "agent"))
                    .bind(text(row, "stage"))
                    .bind(num(row, "amount_kg"))
                    .bind(opt_num(row, "concentration_pct"))
                    .bind(user)
                    .execute(&mut *tx)
                    .await
            }
        };
        result.map_err(constraint_error)?;
    }
    Ok(())
}

// --- engine request and summary -----------------------------------------------------------

pub(crate) fn build_request(v: &Value) -> proto::CalculateRecipeRequest {
    use proto::{
        FermentableKind as FK, FermentableUse as FU, HopForm, HopUse, MiscUse, RecipeKind,
    };
    let kind = match text(v, "kind") {
        "extract" => RecipeKind::Extract,
        "partial_mash" => RecipeKind::PartialMash,
        "cider" => RecipeKind::Cider,
        "mead" => RecipeKind::Mead,
        "wine" => RecipeKind::Wine,
        "seltzer" => RecipeKind::Seltzer,
        _ => RecipeKind::AllGrain,
    };
    let eq = v.get("equipment_snapshot").cloned().unwrap_or(Value::Null);
    let equipment = proto::Equipment {
        trub_loss_l: num(&eq, "trub_loss_l"),
        pre_trub_loss_l: num(&eq, "pre_trub_loss_l"),
        altitude_m: num(&eq, "altitude_m"),
        hop_util_pct: opt_num(&eq, "hop_utilization_pct").unwrap_or(100.0),
        whirlpool_carry: flag(&eq, "whirlpool_carry"),
        whirlpool_time_min: num(&eq, "whirlpool_time_min"),
    };
    let fermentables: Vec<proto::Fermentable> = lines(v, "fermentables")
        .iter()
        .map(|l| proto::Fermentable {
            name: text(l, "name").to_owned(),
            amount_kg: num(l, "amount_kg"),
            yield_pct: num(l, "yield_pct"),
            color_srm: num(l, "color_srm"),
            kind: match text(l, "grain_type") {
                "extract" => FK::Extract,
                "sugar" => FK::Sugar,
                "adjunct" => FK::Adjunct,
                "dry_extract" => FK::DryExtract,
                "fruit" => FK::Fruit,
                "juice" => FK::Juice,
                "honey" => FK::Honey,
                "acid" => FK::Acid,
                _ => FK::Grain,
            } as i32,
            usage: match text(l, "usage") {
                "steep" => FU::Steep,
                "boil" => FU::Boil,
                "whirlpool" => FU::Whirlpool,
                "primary" => FU::Primary,
                "secondary" => FU::Secondary,
                "tertiary" => FU::Tertiary,
                "bottling" => FU::Bottling,
                "sparge" => FU::Sparge,
                _ => FU::Mash,
            } as i32,
            not_fermentable: flag(l, "not_fermentable"),
            late_extract_min: num(l, "late_extract_min"),
            max_in_batch_pct: num(l, "max_in_batch_pct"),
            ibu_l_per_kg: num(l, "ibu_l_per_kg"),
        })
        .collect();
    let hops = lines(v, "hops")
        .iter()
        .map(|l| {
            let form = match text(l, "form") {
                "plug" => HopForm::Plug,
                "leaf" => HopForm::Leaf,
                "co2_extract" => HopForm::Co2Extract,
                "isomerized_extract" => HopForm::IsomerizedExtract,
                _ => HopForm::Pellet,
            };
            // The engine takes grams (mL for extracts); the line holds kg (L for extracts).
            proto::Hop {
                amount: num(l, "amount_kg") * 1000.0,
                alpha_pct: num(l, "alpha_pct"),
                form: form as i32,
                usage: match text(l, "usage") {
                    "dry_hop" => HopUse::DryHop,
                    "mash" => HopUse::Mash,
                    "first_wort" => HopUse::FirstWort,
                    "whirlpool" => HopUse::Whirlpool,
                    _ => HopUse::Boil,
                } as i32,
                time_min: num(l, "time_min"),
                whirlpool_temp_c: num(l, "whirlpool_temp_c"),
            }
        })
        .collect();
    let yeasts = lines(v, "yeasts")
        .iter()
        .map(|l| proto::RecipeYeast {
            min_attenuation_pct: num(l, "min_attenuation_pct"),
            max_attenuation_pct: num(l, "max_attenuation_pct"),
            tolerance_abv_pct: num(l, "tolerance_abv_pct"),
            add_to_secondary: flag(l, "add_to_secondary"),
        })
        .collect();
    let miscs = lines(v, "miscs")
        .iter()
        .map(|l| proto::Misc {
            usage: match text(l, "usage") {
                "mash" => MiscUse::Mash,
                "primary" => MiscUse::Primary,
                "secondary" => MiscUse::Secondary,
                "bottling" => MiscUse::Bottling,
                "sparge" => MiscUse::Sparge,
                "whirlpool" => MiscUse::Whirlpool,
                _ => MiscUse::Boil,
            } as i32,
            time_min: num(l, "time_min"),
        })
        .collect();
    let mash_src = v.get("mash_snapshot").cloned().unwrap_or(Value::Null);
    let grain_kg: f64 = lines(v, "fermentables")
        .iter()
        .filter(|l| text(l, "grain_type") == "grain" && text(l, "usage") == "mash")
        .map(|l| num(l, "amount_kg"))
        .sum();
    let steps = lines(&mash_src, "steps")
        .iter()
        .map(|s| proto::MashStep {
            kind: match text(s, "kind") {
                "decoction" => proto::MashStepKind::Decoction,
                "temperature" => proto::MashStepKind::Temperature,
                _ => proto::MashStepKind::Infusion,
            } as i32,
            temp_c: num(s, "temp_c"),
            infusion_l: num(s, "infusion_l"),
        })
        .collect();
    let o = v.get("options").cloned().unwrap_or(Value::Null);
    let options = proto::RecipeOptions {
        steep_efficiency_pct: opt_num(&o, "steep_efficiency_pct"),
        mash_fg_adjust: o.get("mash_fg_adjust").and_then(Value::as_bool),
        mash_fg_adj_temp_c: opt_num(&o, "mash_fg_adj_temp_c"),
        mash_fg_adj_slope_pct_per_c: opt_num(&o, "mash_fg_adj_slope_pct_per_c"),
        hop_first_wort_adj_pct: opt_num(&o, "hop_first_wort_adj_pct"),
        hop_type_adj: o.get("hop_type_adj").and_then(Value::as_bool),
        hop_leaf_adj_pct: opt_num(&o, "hop_leaf_adj_pct"),
        hop_plug_adj_pct: opt_num(&o, "hop_plug_adj_pct"),
        hop_pellet_adj_pct: opt_num(&o, "hop_pellet_adj_pct"),
        hop_mash_adj_pct: opt_num(&o, "hop_mash_adj_pct"),
    };
    let ibu_equation = match text(&o, "ibu_equation") {
        "rager" => proto::IbuEquation::Rager,
        "garetz" => proto::IbuEquation::Garetz,
        _ => proto::IbuEquation::Tinseth,
    };
    let batch = num(v, "batch_volume_l");
    proto::CalculateRecipeRequest {
        kind: kind as i32,
        batch_volume_l: batch,
        boil_volume_l: opt_num(v, "boil_volume_l").unwrap_or(batch),
        boil_time_min: num(v, "boil_time_min"),
        efficiency_pct: num(v, "efficiency_pct"),
        equipment: Some(equipment),
        fermentables,
        hops,
        yeasts,
        miscs,
        mash: Some(proto::Mash {
            grain_weight_kg: grain_kg,
            biab: flag(&mash_src, "biab"),
            steps,
        }),
        options: Some(options),
        ibu_equation: ibu_equation as i32,
        // From the equipment snapshot (T2.40). Both set: the engine uses their product. One set
        // alone: the engine rejects the request (the database allows only both or none).
        conversion_efficiency_pct: opt_num(&eq, "conversion_efficiency_pct"),
        lauter_efficiency_pct: opt_num(&eq, "lauter_efficiency_pct"),
    }
}

/// Million viable cells per mL of wort (`est_cells_ml`: cells in billions times 1000 over the
/// volume in mL). TODO: move into the engine.
fn est_cells_ml(v: &Value) -> f64 {
    let billions: f64 = lines(v, "yeasts")
        .iter()
        .map(|y| {
            let per_pack = opt_num(y, "viable_cells_billion").unwrap_or_else(|| {
                opt_num(y, "total_cells_billion").unwrap_or(0.0)
                    * opt_num(y, "viability_pct").unwrap_or(100.0)
                    / 100.0
            });
            per_pack * opt_num(y, "packs").unwrap_or(1.0)
        })
        .sum();
    let volume_ml = num(v, "batch_volume_l") * 1000.0;
    billions * 1000.0 / volume_ml.max(0.1)
}

/// Share of the fermentable extract that comes from honey, percent. The weight of a fermentable
/// is its amount times its yield. TODO: use the OG points of the engine.
fn honey_pct(v: &Value) -> Option<f64> {
    let points = |l: &Value| num(l, "amount_kg") * num(l, "yield_pct");
    let all: f64 = lines(v, "fermentables")
        .iter()
        .filter(|l| !flag(l, "not_fermentable"))
        .map(points)
        .sum();
    let honey: f64 = lines(v, "fermentables")
        .iter()
        .filter(|l| text(l, "grain_type") == "honey" && !flag(l, "not_fermentable"))
        .map(points)
        .sum();
    (all > 0.0).then(|| honey / all * 100.0)
}

/// The engine request of the recipe water plan (B9). The volumes come from the equipment
/// snapshot (boil-off, trub, cooling, top-up, losses, mash tun, grain absorption), the steps and the grain
/// temperature from the mash snapshot, and the fermentables and kind from `request`. A pre-boil
/// volume of the version replaces the calculated one.
fn water_request(v: &Value, request: &proto::CalculateRecipeRequest) -> proto::RecipeWaterRequest {
    let eq = v.get("equipment_snapshot").cloned().unwrap_or(Value::Null);
    let mash_src = v.get("mash_snapshot").cloned().unwrap_or(Value::Null);
    let mash = request.mash.clone().unwrap_or_default();
    proto::RecipeWaterRequest {
        kind: request.kind,
        batch_l: request.batch_volume_l,
        boil_time_min: request.boil_time_min,
        preboil_l: opt_num(v, "boil_volume_l"),
        boil_off_l_per_h: num(&eq, "boil_off_l_per_h"),
        trub_l: num(&eq, "trub_loss_l"),
        cool_pct: num(&eq, "cooling_shrinkage_pct"),
        topup_fermenter_l: num(&eq, "top_up_l"),
        topup_kettle_l: 0.0,
        fermenter_loss_l: num(&eq, "fermenter_loss_l"),
        deadspace_l: num(&eq, "mash_dead_space_l"),
        tun: Some(proto::MashTun {
            mass_kg: num(&eq, "mash_tun_mass_kg"),
            specific_heat_cal: num(&eq, "mash_tun_specific_heat"),
            volume_l: num(&eq, "mash_tun_volume_l"),
        }),
        steps: mash.steps,
        biab: mash.biab,
        grain_c: opt_num(&mash_src, "grain_temp_c"),
        tun_c: None,
        boil_c: None,
        fermentables: request.fermentables.clone(),
        has_boil_ingredients: has_boil_ingredients(v),
        grain_absorption_l_per_kg: snapshot_absorption(&eq),
    }
}

/// The version has a fermentable, hop or misc line used in the boil (`F_R_HAS_BOIL_ING`).
fn has_boil_ingredients(v: &Value) -> bool {
    let boil_use = |key: &str, uses: &[&str]| {
        lines(v, key)
            .iter()
            .any(|l| uses.contains(&text(l, "usage")))
    };
    boil_use("fermentables", &["boil"])
        || boil_use("hops", &["boil", "first_wort"])
        || boil_use("miscs", &["boil"])
}

/// The water plan for the summary (B9): volumes, mash steps with strike and infusion
/// temperatures, sparge and total water, all litres and C.
fn water_json(w: &proto::RecipeWaterResponse) -> Value {
    let vol = w.volumes.unwrap_or_default();
    let steps: Vec<Value> = w
        .steps
        .iter()
        .map(|s| {
            json!({
                "infusion_l": s.infusion_l, "tun_addition_l": s.tun_addition_l,
                "total_infusion_l": s.total_infusion_l, "start_volume_l": s.start_volume_l,
                "start_c": s.start_c, "infusion_c": s.infusion_c, "decoction_l": s.decoction_l,
                "above_boiling": s.above_boiling, "no_water": s.no_water,
            })
        })
        .collect();
    json!({
        "boil_off_l": vol.boil_off_l, "preboil_l": vol.preboil_l, "postboil_l": vol.postboil_l,
        "cool_loss_l": vol.cool_loss_l, "cold_wort_l": vol.cold_wort_l,
        "pretrub_l": vol.pretrub_l, "evap_pct_per_h": vol.evap_pct_per_h,
        "bottle_l": vol.bottle_l,
        "mash_grain_kg": w.mash_grain_kg, "absorption_l": w.absorption_l,
        "biab_volume_l": w.biab_volume_l, "mash_water_l": w.mash_water_l,
        "sparge_l": w.sparge_l, "total_water_l": w.total_water_l,
        "strike_c": w.steps.first().and_then(|s| s.infusion_c),
        "mash_steps": steps,
    })
}

/// The engine request of the yeast pitch plan of a version (B9): the wort volume (batch), the
/// calculated OG and the yeast lines. `options.ale_type` (`ale`, `lager`, `hybrid`; default
/// `ale`) selects the recommended pitch rate (spec 04 `F_R_ALE_TYPE`). A line without a package
/// date has age 0.
fn pitch_request(
    v: &Value,
    request: &proto::CalculateRecipeRequest,
    og_sg: f64,
) -> proto::PitchPlanRequest {
    let o = v.get("options").cloned().unwrap_or(Value::Null);
    let ale_type = match text(&o, "ale_type") {
        "lager" => proto::AleType::Lager,
        "hybrid" => proto::AleType::Hybrid,
        _ => proto::AleType::Ale,
    };
    let yeasts = lines(v, "yeasts")
        .iter()
        .map(|l| {
            let form = match text(l, "form") {
                "dry" => proto::YeastForm::Dry,
                "slant" => proto::YeastForm::Slant,
                "culture" => proto::YeastForm::Culture,
                _ => proto::YeastForm::Liquid,
            };
            // Grams for dry yeast, mL for the other forms; the line holds kg (or L).
            let amount = opt_num(l, "amount_kg").unwrap_or(0.0) * 1000.0;
            // Cells of one pack: the total cells, else the viable cells typed on the line with
            // viability 100 (viable = total · viability, spec 04 §1.4), so the engine keeps them.
            let total = opt_num(l, "total_cells_billion").filter(|c| *c > 0.0);
            let viable = opt_num(l, "viable_cells_billion").filter(|c| *c > 0.0);
            let (cells_per_pack, viability_pct) = match (total, viable) {
                (Some(t), _) => (t, opt_num(l, "viability_pct")),
                (None, Some(v)) => (v, Some(100.0)),
                (None, None) => (0.0, opt_num(l, "viability_pct")),
            };
            let mut use_packages = l
                .get("use_packages")
                .and_then(Value::as_bool)
                .unwrap_or(true);
            // A dry yeast without cells per pack (a library yeast) but with a mass: weight mode,
            // grams · 10 billion (spec 04 §1.5), not 0 cells (#1886).
            if use_packages
                && form == proto::YeastForm::Dry
                && cells_per_pack <= 0.0
                && amount > 0.0
            {
                use_packages = false;
            }
            proto::PitchYeast {
                form: form as i32,
                add_to_secondary: flag(l, "add_to_secondary"),
                use_packages,
                packs: opt_num(l, "packs").unwrap_or(1.0),
                cells_per_pack_billion: cells_per_pack,
                amount,
                cells_per_ml_billion: opt_num(l, "cells_per_ml_billion"),
                dry_pitch_rate_g_per_hl: opt_num(l, "dry_pitch_rate_g_per_hl"),
                viability_pct,
                ..Default::default()
            }
        })
        .collect();
    proto::PitchPlanRequest {
        volume_l: request.batch_volume_l,
        og_sg,
        target: Some(proto::pitch_plan_request::Target::Recipe(
            proto::RecipePitchTarget {
                kind: request.kind,
                ale_type: ale_type as i32,
            },
        )),
        yeasts,
        ..Default::default()
    }
}

fn yeast_json(y: &proto::PitchPlanResponse) -> Value {
    json!({
        "cells_needed_billion": y.cells_needed_billion,
        "cells_available_billion": y.cells_available_billion,
        "pitched_m_per_ml": y.pitched_m_per_ml,
        "pitch_rate_m_ml_p": y.pitch_rate_m_ml_p,
        "pitch_min_m_ml_p": y.pitch_min_m_ml_p, "pitch_max_m_ml_p": y.pitch_max_m_ml_p,
        "pack_count": y.pack_count, "pack_viability_pct": y.pack_viability_pct,
        "packs_needed": y.packs_needed,
        "dry_by_weight": y.dry_by_weight, "dry_needed_g": y.dry_needed_g,
        "dry_packs_11_5g": y.dry_packs_11_5g, "dry_packs_5g": y.dry_packs_5g,
        "dry_in_recipe_g": y.dry_in_recipe_g, "rehydrate_water_ml": y.rehydrate_water_ml,
    })
}

/// The engine request of the priming plan (B9), or `None` when the version has no target CO2
/// or no temperature. The temperature is `options.carbonation_temp_c`, else the highest step
/// temperature of the fermentation snapshot (spec 04 §3.2: the highest beer temperature after
/// fermentation). The volume is the planned bottling volume, else the batch volume. The agent
/// is `options.priming_agent` (`corn_sugar` default, `dme`, `table_sugar`).
fn carbonation_request(
    v: &Value,
    water: Option<&proto::RecipeWaterResponse>,
) -> Option<proto::CarbonationRequest> {
    let co2 = opt_num(v, "target_co2_vols")?;
    let o = v.get("options").cloned().unwrap_or(Value::Null);
    let fermentation = v
        .get("fermentation_snapshot")
        .cloned()
        .unwrap_or(Value::Null);
    let temp_c = opt_num(&o, "carbonation_temp_c").or_else(|| {
        lines(&fermentation, "steps")
            .iter()
            .filter_map(|s| opt_num(s, "temp_c"))
            .reduce(f64::max)
    })?;
    let volume_l = water
        .and_then(|w| w.volumes.as_ref())
        .map(|vol| vol.bottle_l)
        .filter(|l| *l > 0.0)
        .unwrap_or_else(|| num(v, "batch_volume_l"));
    let agent = match text(&o, "priming_agent") {
        "dme" => proto::PrimingAgent::Dme,
        "table_sugar" => proto::PrimingAgent::TableSugar,
        _ => proto::PrimingAgent::CornSugar,
    };
    Some(proto::CarbonationRequest {
        r#type: proto::CarbonationType::Bottle as i32,
        co2_volumes: co2,
        temp_c,
        volume_l,
        agent: agent as i32,
        carb_rate_pct: None,
    })
}

fn carbonation_json(r: &proto::CarbonationRequest, c: &proto::CarbonationResponse) -> Value {
    let agent = match proto::PrimingAgent::try_from(r.agent) {
        Ok(proto::PrimingAgent::Dme) => "dme",
        Ok(proto::PrimingAgent::TableSugar) => "table_sugar",
        _ => "corn_sugar",
    };
    json!({
        "co2_volumes": r.co2_volumes, "temp_c": r.temp_c, "volume_l": r.volume_l,
        "agent": agent,
        "residual_co2_volumes": c.residual_co2_volumes, "priming_g": c.priming_g,
        "corn_sugar_g": c.corn_sugar_g, "dme_g": c.dme_g, "table_sugar_g": c.table_sugar_g,
        "keg_pressure_bar": c.keg_pressure_bar,
    })
}

/// Default target mash pH when the water snapshot has none: `F_R_TARGET_PH` (spec 03 §8).
const DEFAULT_TARGET_PH: f64 = 5.2;

/// The engine salt of a water addition agent; `None` for an acid.
fn water_salt(agent: &str) -> Option<proto::WaterSalt> {
    use proto::WaterSalt as S;
    Some(match agent {
        "gypsum" => S::Gypsum,
        "calcium_chloride" => S::CalciumChloride,
        "epsom_salt" => S::Epsom,
        "baking_soda" => S::BakingSoda,
        "chalk" => S::Chalk,
        "table_salt" => S::TableSalt,
        "slaked_lime" => S::PicklingLime,
        "magnesium_chloride" => S::MagnesiumChloride,
        _ => return None,
    })
}

/// Acid malt recognition (formuller/03 §5.4, `BSGrain::IsAcidMalt`): the name holds "Acid Malt"
/// or "Acidulated", or the Turkish name of the app ("asit malt", "asitli malt"); case is
/// ignored. The caller checks the grain type.
fn is_acid_malt(name: &str) -> bool {
    let n = name.to_lowercase();
    ["acid malt", "acidulated", "asit malt", "asitli malt"]
        .iter()
        .any(|k| n.contains(k))
}

/// The engine acid of a liquid acid agent; `None` for any other agent.
fn liquid_acid(agent: &str) -> Option<proto::AcidKind> {
    match agent {
        "lactic_acid" => Some(proto::AcidKind::Lactic),
        "phosphoric_acid" => Some(proto::AcidKind::Phosphoric),
        _ => None,
    }
}

/// The engine request of the water profile and mash pH of a version (B9), and the inputs for
/// the summary. `None` when the water snapshot has no `source` water.
///
/// - Source water: `water_snapshot.source` with the ion fields of a water profile
///   (`calcium_mg_l`, `magnesium_mg_l`, `sodium_mg_l`, `sulfate_mg_l`, `chloride_mg_l`,
///   `bicarbonate_mg_l`, `ph`); its amount is the total water of the plan.
/// - Salts: the water additions of a salt agent, grams, in the stage of the line.
/// - Liquid acids: the mash additions of `lactic_acid` and `phosphoric_acid` with a
///   concentration, as the mass of the solution (the engine turns it into a volume). Sparge and
///   boil acids do not change the mash pH. `acid_malt` additions and acids without a
///   concentration are listed in `ignored`.
/// - Acid malt: a mash grain whose name marks an acid malt (formuller/03 §5.4, `IsAcidMalt`)
///   adds its acid term with the `acid_pct` of the line (§5.4b). Without an `acid_pct` the term
///   is 0 (the spec default) and the line is listed in `ignored` (`no_acid_pct`).
/// - Volumes: the water plan (a negative sparge volume sends 0: no sparge water).
/// - Mash pH (mash kinds with mash grain only): the mash fermentables, the main mash thickness
///   of the engine plan, `water_snapshot.target_ph` (default 5.2) and
///   `water_snapshot.ph_model` (`mph3` default, `bw`).
fn water_profile_request(
    v: &Value,
    request: &proto::CalculateRecipeRequest,
    plan: &proto::RecipeWaterResponse,
) -> Option<(proto::CalculateWaterRequest, Value)> {
    let snapshot = v.get("water_snapshot").cloned().unwrap_or(Value::Null);
    let source = snapshot.get("source").filter(|s| s.is_object())?;
    let ions = proto::IonProfile {
        calcium_ppm: num(source, "calcium_mg_l"),
        magnesium_ppm: num(source, "magnesium_mg_l"),
        sodium_ppm: num(source, "sodium_mg_l"),
        sulfate_ppm: num(source, "sulfate_mg_l"),
        chloride_ppm: num(source, "chloride_mg_l"),
        bicarbonate_ppm: num(source, "bicarbonate_mg_l"),
    };
    let source_ph = opt_num(source, "ph");
    let mut salts = Vec::new();
    let mut salt_json = Vec::new();
    let mut acids = Vec::new();
    let mut acid_json = Vec::new();
    let mut ignored = Vec::new();
    for l in lines(v, "water_additions") {
        let agent = text(l, "agent");
        let stage = match text(l, "stage") {
            "" => "mash",
            other => other,
        };
        // kg to g is a metric prefix, no unit system change.
        let grams = num(l, "amount_kg") * 1000.0;
        if let Some(salt) = water_salt(agent) {
            let usage = match stage {
                "sparge" => proto::MiscUse::Sparge,
                "boil" => proto::MiscUse::Boil,
                _ => proto::MiscUse::Mash,
            };
            salts.push(proto::SaltAddition {
                salt: salt as i32,
                amount_g: grams,
                usage: usage as i32,
            });
            salt_json.push(json!({"agent": agent, "stage": stage, "amount_g": grams}));
        } else if let (Some(acid), Some(conc)) =
            (liquid_acid(agent), opt_num(l, "concentration_pct"))
        {
            let in_mash = stage == "mash";
            if in_mash {
                acids.push(proto::LiquidAcid {
                    acid: acid as i32,
                    volume_ml: 0.0,
                    concentration_pct: conc,
                    mass_g: grams,
                });
            }
            acid_json.push(json!({
                "agent": agent, "stage": stage, "mass_g": grams, "concentration_pct": conc,
                "in_mash_ph": in_mash,
            }));
        } else {
            let reason = if liquid_acid(agent).is_some() {
                "no_concentration"
            } else {
                "not_supported"
            };
            ignored.push(json!({"agent": agent, "stage": stage, "reason": reason}));
        }
    }
    let vol = plan.volumes.unwrap_or_default();
    let eq = v.get("equipment_snapshot").cloned().unwrap_or(Value::Null);
    let mash_kind = request.kind == proto::RecipeKind::AllGrain as i32
        || request.kind == proto::RecipeKind::PartialMash as i32;
    let line_rows = lines(v, "fermentables");
    let mut grains: Vec<proto::MashGrain> = Vec::new();
    for (i, f) in request.fermentables.iter().enumerate() {
        if f.usage != proto::FermentableUse::Mash as i32 {
            continue;
        }
        let acid_malt = f.kind == proto::FermentableKind::Grain as i32 && is_acid_malt(&f.name);
        let acid_pct = line_rows
            .get(i)
            .and_then(|l| opt_num(l, "acid_pct"))
            .filter(|p| *p > 0.0);
        if acid_malt && acid_pct.is_none() {
            ignored.push(json!({
                "agent": "acid_malt", "stage": "mash", "name": f.name, "reason": "no_acid_pct",
            }));
        }
        grains.push(proto::MashGrain {
            amount_kg: f.amount_kg,
            color_srm: f.color_srm,
            kind: f.kind,
            acid_malt: acid_malt && acid_pct.is_some(),
            acid_pct: acid_pct.unwrap_or(0.0),
        });
    }
    let thickness = plan.main_mash_thickness_l_per_kg;
    let target_ph = opt_num(&snapshot, "target_ph").unwrap_or(DEFAULT_TARGET_PH);
    let (model, model_name) = match text(&snapshot, "ph_model") {
        "bw" => (proto::PhModel::Bw, "bw"),
        _ => (proto::PhModel::Mph3, "mph3"),
    };
    let has_mash_ph = mash_kind && thickness > 0.0 && grains.iter().any(|g| g.amount_kg > 0.0);
    let calc = proto::CalculateWaterRequest {
        kind: request.kind,
        waters: vec![proto::SourceWater {
            amount_l: plan.total_water_l.max(0.0),
            ions: Some(ions),
            ph: source_ph.unwrap_or(0.0),
        }],
        salts,
        ignore_salts: false,
        volumes: Some(proto::WaterVolumes {
            mash_water_l: plan.mash_water_l,
            sparge_l: plan.sparge_l.max(0.0),
            mash_available_l: 0.0,
            kettle_top_up_l: 0.0,
            boil_l: vol.preboil_l,
            post_boil_l: vol.postboil_l,
            cool_loss_l: vol.cool_loss_l,
            trub_loss_l: num(&eq, "trub_loss_l"),
            fermenter_top_up_l: num(&eq, "top_up_l"),
            batch_l: request.batch_volume_l,
            has_boil_ingredients: has_boil_ingredients(v),
        }),
        model: model as i32,
        beersmith_compatible: false,
        mash_ph: has_mash_ph.then_some(proto::MashPhInput {
            grains,
            mash_thickness_l_per_kg: thickness,
            acids,
            target_ph,
        }),
    };
    let inputs = json!({
        "source": {
            "water_profile_id": source.get("water_profile_id").cloned().unwrap_or(Value::Null),
            "name": source.get("name").cloned().unwrap_or(Value::Null),
            "calcium_ppm": ions.calcium_ppm, "magnesium_ppm": ions.magnesium_ppm,
            "sodium_ppm": ions.sodium_ppm, "sulfate_ppm": ions.sulfate_ppm,
            "chloride_ppm": ions.chloride_ppm, "bicarbonate_ppm": ions.bicarbonate_ppm,
            "ph": source_ph, "amount_l": plan.total_water_l.max(0.0),
        },
        "salts": salt_json,
        "acids": acid_json,
        "ignored": ignored,
        "mash_water_l": plan.mash_water_l,
        "sparge_l": plan.sparge_l.max(0.0),
        "mash_thickness_l_per_kg": thickness,
        "target_ph": target_ph,
        "ph_model": model_name,
    });
    Some((calc, inputs))
}

/// The water profile of the summary (B9): the inputs and the engine answer (the fields of
/// `tool_water_calculate`).
fn water_profile_json(inputs: Value, o: &proto::CalculateWaterResponse) -> Value {
    let mut out = crate::tools::water_result_json(o);
    if let Some(m) = out.as_object_mut() {
        m.insert("inputs".to_owned(), inputs);
    }
    out
}

/// The optional plans of a summary (B9). Each one is `None` when it is not available.
#[derive(Default)]
struct Plans {
    water: Option<proto::RecipeWaterResponse>,
    water_profile: Option<Value>,
    yeast: Option<proto::PitchPlanResponse>,
    carbonation: Option<(proto::CarbonationRequest, proto::CarbonationResponse)>,
}

/// Runs one optional engine call; a failure gives `None` and a warning.
async fn optional_calc<Req, Resp, F, Fut>(
    state: &AppState,
    tx: &mut PgConnection,
    scope: &CalcScope,
    kind: &str,
    request: Req,
    call: F,
) -> Option<Resp>
where
    Req: prost::Message,
    Resp: prost::Message + Default,
    F: FnOnce(tonic::transport::Channel, Req) -> Fut,
    Fut: std::future::Future<Output = Result<tonic::Response<Resp>, tonic::Status>>,
{
    match state.engine.calculate(tx, scope, kind, request, call).await {
        Ok(done) => Some(done.output),
        Err(e) => {
            tracing::warn!(kind, error = ?e.problem().status, "optional calculation failed");
            None
        }
    }
}

fn summary_json(s: &proto::RecipeSummary, engine_version: &str, v: &Value, plans: &Plans) -> Value {
    json!({
        "schema_version": 1,
        "engine_version": engine_version,
        "og_sg": s.og_sg, "fg_sg": s.fg_sg, "virtual_og_sg": s.virtual_og_sg,
        "pre_boil_sg": s.pre_boil_sg, "abv_pct": s.abv_pct, "abw_pct": s.abw_pct,
        "ibu": s.ibu, "color_srm": s.color_srm, "color_ebc": s.color_ebc,
        "mash_efficiency_pct": s.mash_efficiency_pct,
        "energy_kcal_per_100ml": s.energy_kcal_per_100ml,
        "carbohydrates_g_per_100ml": s.carbohydrates_g_per_100ml,
        "formulas": s.formulas.iter().map(|f| json!({
            "metric": f.metric, "formula_id": f.formula_id, "formula_name": f.formula_name,
            "inputs": f.inputs.iter().map(|i| json!({
                "name": i.name, "value": i.value, "unit": i.unit,
            })).collect::<Vec<_>>(),
        })).collect::<Vec<_>>(),
        // The yeast plan of the engine when there is one, so the summary and the plan agree
        // (#1886); the simple ratio only when the plan failed.
        "est_cells_ml": plans.yeast.as_ref().map_or_else(|| est_cells_ml(v), |y| y.pitched_m_per_ml),
        "honey_pct": honey_pct(v),
        "fermentable_shares": fermentable_shares(s, v),
        "water": plans.water.as_ref().map(water_json),
        "water_profile": plans.water_profile.clone(),
        "yeast": plans.yeast.as_ref().map(yeast_json),
        "carbonation": plans.carbonation.as_ref().map(|(r, c)| carbonation_json(r, c)),
    })
}

/// The share of each fermentable line in the grain bill by weight (#1878): the engine values
/// (`fermentable_share_pct`, spec 07 §9) with the line ids of the version, in line order. Empty
/// when the engine sent no value for each line.
fn fermentable_shares(s: &proto::RecipeSummary, v: &Value) -> Vec<Value> {
    let fermentables = lines(v, "fermentables");
    if s.fermentable_share_pct.len() != fermentables.len() {
        return Vec::new();
    }
    fermentables
        .iter()
        .zip(&s.fermentable_share_pct)
        .map(|(l, share)| json!({"line_id": l.get("id"), "share_pct": share}))
        .collect()
}

/// The calculation keys of the workspace settings (E08): `ibu_equation` and the keys of the engine
/// `RecipeOptions`.
const WORKSPACE_OPTIONS: &[&str] = &[
    "ibu_equation",
    "steep_efficiency_pct",
    "mash_fg_adjust",
    "mash_fg_adj_temp_c",
    "mash_fg_adj_slope_pct_per_c",
    "hop_first_wort_adj_pct",
    "hop_type_adj",
    "hop_leaf_adj_pct",
    "hop_plug_adj_pct",
    "hop_pellet_adj_pct",
    "hop_mash_adj_pct",
];

/// The workspace settings that apply to a version (#2306). A draft uses the present settings. A
/// version after the draft uses the ones of its stored summary, so its figures never change. A
/// setting without a value is not in the map: the engine then uses its default.
async fn workspace_options(
    tx: &mut PgConnection,
    ws: Uuid,
    v: &Value,
) -> ApiResult<Map<String, Value>> {
    let source: Value = if text(v, "status") == "draft" {
        sqlx::query_scalar("SELECT settings FROM workspaces WHERE id = $1")
            .bind(ws)
            .fetch_one(tx)
            .await?
    } else {
        v.pointer("/calc_summary/workspace_options")
            .cloned()
            .unwrap_or(Value::Null)
    };
    Ok(WORKSPACE_OPTIONS
        .iter()
        .filter_map(|key| {
            let value = source.get(*key).filter(|value| !value.is_null())?;
            Some(((*key).to_owned(), value.clone()))
        })
        .collect())
}

/// The version with `defaults` under its own options: an option of the recipe wins.
pub(crate) async fn with_workspace_options(
    tx: &mut PgConnection,
    ws: Uuid,
    v: &Value,
) -> ApiResult<(Value, Map<String, Value>)> {
    let defaults = workspace_options(tx, ws, v).await?;
    let mut v = v.clone();
    if !defaults.is_empty() {
        let mut options = defaults.clone();
        if let Some(own) = v.get("options").and_then(Value::as_object) {
            options.extend(
                own.iter()
                    .filter(|(_, value)| !value.is_null())
                    .map(|(key, value)| (key.clone(), value.clone())),
            );
        }
        v["options"] = Value::Object(options);
    }
    Ok((v, defaults))
}

/// The engine request of a version with its water plan (B9). The plan runs first: its pre-boil
/// volume replaces the batch volume when the version sets no boil volume. A failure of the plan
/// does not stop the calculation (no plan, the batch volume as before). The last value holds the
/// workspace settings that the request uses.
async fn prepared_request(
    state: &AppState,
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    v: &Value,
) -> ApiResult<(
    proto::CalculateRecipeRequest,
    Option<proto::RecipeWaterResponse>,
    Map<String, Value>,
)> {
    let (effective, defaults) = with_workspace_options(tx, ws, v).await?;
    let mut request = build_request(&effective);
    let scope = CalcScope::new(ws, Some(ctx.identity.user_id));
    let water = optional_calc(
        state,
        tx,
        &scope,
        "recipe_water",
        water_request(v, &request),
        |ch, r| async move {
            proto::mash_service_client::MashServiceClient::new(ch)
                .recipe_water(r)
                .await
        },
    )
    .await;
    if opt_num(v, "boil_volume_l").is_none()
        && let Some(pre) = water
            .as_ref()
            .and_then(|w| w.volumes.as_ref())
            .map(|vol| vol.preboil_l)
            .filter(|pre| *pre > 0.0)
    {
        request.boil_volume_l = pre;
    }
    Ok((request, water, defaults))
}

/// Calculates a version JSON with the engine. Returns the summary and where it came from.
pub(crate) async fn calculate_json(
    state: &AppState,
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    v: &Value,
    target: CalcTarget,
) -> ApiResult<(Value, &'static str)> {
    let (request, water, defaults) = prepared_request(state, tx, ctx, ws, v).await?;
    let base = request.clone();
    let mut scope = CalcScope::new(ws, Some(ctx.identity.user_id));
    scope.target = target;
    let done = state
        .engine
        .calculate(tx, &scope, "recipe_summary", request, |ch, r| async move {
            proto::recipe_service_client::RecipeServiceClient::new(ch)
                .calculate(r)
                .await
        })
        .await?;
    let source = match done.source {
        crate::engine::Source::Redis => "redis",
        crate::engine::Source::Database => "database",
        crate::engine::Source::Engine => "engine",
    };
    // The yeast and priming plans need the calculated gravity and the planned volumes (B9).
    let plain = CalcScope::new(ws, Some(ctx.identity.user_id));
    let yeast = if lines(v, "yeasts").is_empty() {
        None
    } else {
        optional_calc(
            state,
            tx,
            &plain,
            "recipe_pitch",
            pitch_request(v, &base, done.output.og_sg),
            |ch, r| async move {
                proto::yeast_service_client::YeastServiceClient::new(ch)
                    .pitch_plan(r)
                    .await
            },
        )
        .await
    };
    let carbonation = match carbonation_request(v, water.as_ref()) {
        Some(r) => optional_calc(
            state,
            tx,
            &plain,
            "recipe_carbonation",
            r,
            |ch, r| async move {
                proto::yeast_service_client::YeastServiceClient::new(ch)
                    .carbonation(r)
                    .await
            },
        )
        .await
        .map(|c| (r, c)),
        None => None,
    };
    let water_profile = match water
        .as_ref()
        .and_then(|w| water_profile_request(v, &base, w))
    {
        Some((r, inputs)) => optional_calc(
            state,
            tx,
            &plain,
            "recipe_water_profile",
            r,
            |ch, r| async move {
                proto::water_service_client::WaterServiceClient::new(ch)
                    .calculate_water(r)
                    .await
            },
        )
        .await
        .map(|o| water_profile_json(inputs, &o)),
        None => None,
    };
    let plans = Plans {
        water,
        water_profile,
        yeast,
        carbonation,
    };
    let mut summary = summary_json(&done.output, &done.engine_version, v, &plans);
    if !defaults.is_empty() {
        summary["workspace_options"] = Value::Object(defaults);
    }
    Ok((summary, source))
}

/// The summary of a draft for `calc_summary` (B8): the stored value lets lists and other
/// readers show the current figures of a draft. The calculation must not block the save, so an
/// engine failure rolls back to a savepoint and gives `None`. A draft without fermentables has
/// no summary.
pub(crate) async fn draft_summary(
    state: &AppState,
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    v: &Value,
) -> ApiResult<Option<Value>> {
    if lines(v, "fermentables").is_empty() {
        return Ok(None);
    }
    sqlx::query("SAVEPOINT draft_calc")
        .execute(&mut *tx)
        .await?;
    match calculate_json(state, tx, ctx, ws, v, CalcTarget::None).await {
        Ok((summary, _)) => {
            sqlx::query("RELEASE SAVEPOINT draft_calc")
                .execute(&mut *tx)
                .await?;
            Ok(Some(summary))
        }
        Err(e) => {
            tracing::warn!(error = ?e.problem().status, "draft calculation failed");
            sqlx::query("ROLLBACK TO SAVEPOINT draft_calc")
                .execute(&mut *tx)
                .await?;
            Ok(None)
        }
    }
}

/// Calculates a draft as it is stored now and writes the summary into `calc_summary` (B8).
/// A version that is not a draft does not change. Returns the summary.
pub(crate) async fn store_draft_summary(
    state: &AppState,
    tx: &mut PgConnection,
    ctx: &RequestContext,
    ws: Uuid,
    id: Uuid,
) -> ApiResult<Option<Value>> {
    let v = version_json(tx, id).await?;
    if text(&v, "status") != "draft" {
        return Ok(None);
    }
    let summary = draft_summary(state, tx, ctx, ws, &v).await?;
    sqlx::query(
        "UPDATE recipe_versions SET calc_summary = $2, engine_version = $3, \
             calculated_at = CASE WHEN $2::jsonb IS NULL THEN NULL ELSE now() END \
         WHERE id = $1 AND status = 'draft'",
    )
    .bind(id)
    .bind(&summary)
    .bind(
        summary
            .as_ref()
            .map(|s| text(s, "engine_version").to_owned()),
    )
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    Ok(summary)
}

/// The copied summary of a new draft names the lines of the source version. This writes the ids
/// of the copied lines (same section and position) into it.
async fn copy_summary_line_ids(tx: &mut PgConnection, source: Uuid, draft: Uuid) -> ApiResult<()> {
    let summary: Option<Value> =
        sqlx::query_scalar("SELECT calc_summary FROM recipe_versions WHERE id = $1")
            .bind(draft)
            .fetch_one(&mut *tx)
            .await?;
    let Some(mut summary) = summary else {
        return Ok(());
    };
    let Some(shares) = summary
        .get_mut("fermentable_shares")
        .and_then(Value::as_array_mut)
    else {
        return Ok(());
    };
    let ids: HashMap<String, String> = sqlx::query_as(
        "SELECT s.id::text, d.id::text FROM recipe_fermentables s \
         JOIN recipe_fermentables d ON d.position = s.position AND d.recipe_version_id = $2 \
         WHERE s.recipe_version_id = $1",
    )
    .bind(source)
    .bind(draft)
    .fetch_all(&mut *tx)
    .await?
    .into_iter()
    .collect();
    for share in shares {
        if let Some(id) = share["line_id"].as_str().and_then(|id| ids.get(id)) {
            share["line_id"] = json!(id);
        }
    }
    sqlx::query("UPDATE recipe_versions SET calc_summary = $2 WHERE id = $1")
        .bind(draft)
        .bind(&summary)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    Ok(())
}

/// The header fields of `h` as the version JSON names them (for a calculation before the
/// header is written).
fn header_json(h: &Header) -> Map<String, Value> {
    let mut m = Map::new();
    let mut put = |k: &str, v: Value| {
        m.insert(k.to_owned(), v);
    };
    put("kind", json!(h.kind));
    put("style_id", json!(h.style_id));
    put("equipment_id", json!(h.equipment_id));
    put("batch_volume_l", json!(h.batch_volume_l));
    put("boil_volume_l", json!(h.boil_volume_l));
    put("boil_time_min", json!(h.boil_time_min));
    put("efficiency_pct", json!(h.efficiency_pct));
    for (key, value) in [
        "target_og_sg",
        "target_fg_sg",
        "target_ibu",
        "target_srm",
        "target_abv_pct",
        "target_co2_vols",
    ]
    .iter()
    .zip(h.targets)
    {
        put(key, json!(value));
    }
    put("equipment_snapshot", h.equipment_snapshot.clone());
    put("mash_snapshot", json!(h.mash));
    put("fermentation_snapshot", json!(h.fermentation));
    put("water_snapshot", json!(h.water));
    put("options", h.options.clone());
    m
}

/// The version JSON, plus the fields of `patch` that differ from it (for the `412` body).
fn with_conflicts(mut current: Value, patch: &Value) -> Value {
    let fields: Vec<String> = patch
        .as_object()
        .map(|p| {
            p.iter()
                .filter(|(k, v)| current.get(k.as_str()) != Some(*v))
                .map(|(k, _)| k.clone())
                .collect()
        })
        .unwrap_or_default();
    if let Some(m) = current.as_object_mut() {
        m.insert("conflicting_fields".to_owned(), json!(fields));
    }
    current
}

async fn recipe_row_lock(tx: &mut PgConnection, id: Uuid) -> ApiResult<(bool, Option<Uuid>)> {
    sqlx::query_as(
        "SELECT is_locked, draft_version_id FROM recipes \
         WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(id)
    .fetch_optional(tx)
    .await?
    .ok_or_else(not_found)
}

async fn insert_header(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    id: Uuid,
    recipe_id: Uuid,
    number: i32,
    h: &Header,
) -> ApiResult<()> {
    sqlx::query(
        "INSERT INTO recipe_versions (id, workspace_id, recipe_id, number, kind, style_id, \
             equipment_id, batch_volume_l, boil_volume_l, boil_time_min, efficiency_pct, \
             target_og_sg, target_fg_sg, target_ibu, target_srm, target_abv_pct, target_co2_vols, \
             change_note, equipment_snapshot, mash_snapshot, fermentation_snapshot, water_snapshot, \
             options, created_by, updated_by) \
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$24)",
    )
    .bind(id)
    .bind(ws)
    .bind(recipe_id)
    .bind(number)
    .bind(&h.kind)
    .bind(h.style_id)
    .bind(h.equipment_id)
    .bind(h.batch_volume_l)
    .bind(h.boil_volume_l)
    .bind(h.boil_time_min)
    .bind(h.efficiency_pct)
    .bind(h.targets[0])
    .bind(h.targets[1])
    .bind(h.targets[2])
    .bind(h.targets[3])
    .bind(h.targets[4])
    .bind(h.targets[5])
    .bind(&h.change_note)
    .bind(&h.equipment_snapshot)
    .bind(&h.mash)
    .bind(&h.fermentation)
    .bind(&h.water)
    .bind(&h.options)
    .bind(user)
    .execute(tx)
    .await
    .map_err(constraint_error)?;
    Ok(())
}

// --- recipe endpoints ---------------------------------------------------------------------

macro_rules! recipe_example {
    () => {
        json!({
        "id": "0192f1c07a3b7000800000000000000b", "name": "House IPA", "folder_id": null,
        "is_locked": false, "notes": null, "approved_version_id": null,
        "draft_version_id": "0192f1c07a3b7000800000000000000c", "kind": "all_grain",
        "calc_summary": null, "tag_ids": [], "is_favorite": false, "created_at": "2026-11-20T10:00:00Z",
        "updated_at": "2026-11-20T10:00:00Z", "deleted_at": null, "version": 1
        })
    };
}

macro_rules! version_example {
    () => {
        json!({
        "id": "0192f1c07a3b7000800000000000000c", "recipe_id": "0192f1c07a3b7000800000000000000b",
        "number": 1, "status": "draft", "kind": "all_grain", "batch_volume_l": 20.0,
        "boil_time_min": 60.0, "efficiency_pct": 72.0, "fermentables": [], "hops": [],
        "yeasts": [], "miscs": [], "water_additions": [], "calc_summary": null, "version": 1
        })
    };
}

/// Lists the recipes of the workspace.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recipes",
    tag = "recipes",
    operation_id = "recipe_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("q" = Option<String>, Query, description = "Text in the name (case blind)"),
        ("folder_id" = Option<Uuid>, Query, description = "Folder"),
        ("tag_id" = Option<Uuid>, Query, description = "Tag"),
        ("favorite" = Option<bool>, Query, description = "Only favorites of the caller"),
        ("kind" = Option<String>, Query, description = "Kind of the version (`mead`, `cider`, ...)"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`name` (default) or `-name`")
    ),
    responses((status = 200, description = "A page of recipes", body = Page<Recipe>,
        example = json!({"items": [recipe_example!()], "next_cursor": null})))
)]
pub async fn recipe_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiQuery(params): ApiQuery<ListParams>,
    ApiQuery(filter): ApiQuery<RecipeFilter>,
) -> ApiResult<Json<Page<Recipe>>> {
    ctx.require(READ_PERMISSION)?;
    let paging = paging(&params, &["name"], "name")?;
    if filter.kind.as_deref().is_some_and(|k| !KINDS.contains(&k)) {
        return Err(issue("kind", "invalid_value"));
    }
    let (cmp, dir) = paging.dir();
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT {cols} FROM recipes r WHERE r.deleted_at IS NULL \
           AND ($2::text IS NULL OR strpos(lower(r.name), lower($2)) > 0) \
           AND ($3::uuid IS NULL OR r.folder_id = $3) \
           AND ($4::uuid IS NULL OR EXISTS (SELECT 1 FROM recipe_tags t \
                 WHERE t.recipe_id = r.id AND t.tag_id = $4)) \
           AND ($5::bool IS NOT TRUE OR EXISTS (SELECT 1 FROM favorites f \
                 WHERE f.recipe_id = r.id AND f.user_id = $1)) \
           AND ($6::text IS NULL OR EXISTS (SELECT 1 FROM recipe_versions v \
                 WHERE v.id = COALESCE(r.approved_version_id, r.draft_version_id) AND v.kind = $6)) \
           AND ($7::text IS NULL OR (r.name, r.id) {cmp} ($7::text, $8::uuid)) \
         ORDER BY r.name {dir}, r.id {dir} LIMIT $9",
        cols = recipe_cols("$1")
    ));
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Recipe> = sqlx::query_as(sql)
        .bind(ctx.identity.user_id)
        .bind(&filter.q)
        .bind(filter.folder_id)
        .bind(filter.tag_id)
        .bind(filter.favorite)
        .bind(&filter.kind)
        .bind(&paging.key)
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

/// One line of a recipe that uses an ingredient.
#[derive(Debug, Serialize, Deserialize, ToSchema)]
pub struct IngredientRecipeLine {
    /// Use of the line: the `usage` of the line; `primary` or `secondary` for a yeast.
    pub usage: String,
    /// Amount in `unit`.
    pub amount: f64,
    /// `kg`, `l` or `pack` (a yeast counted in packages).
    pub unit: String,
    /// Time of a boil, whirlpool or misc line; `null` for a fermentable and a yeast.
    pub time_min: Option<f64>,
}

/// A recipe that uses an ingredient, with the lines of its current version.
#[derive(Debug, Serialize, FromRow, ToSchema)]
pub struct IngredientRecipe {
    pub recipe_id: Uuid,
    pub name: String,
    /// The approved version; the draft when no version is approved (as `recipe_list`).
    pub version_id: Uuid,
    pub version_number: i32,
    /// `draft`, `in_review`, `approved` or `archived`.
    pub status: String,
    #[sqlx(json)]
    pub lines: Vec<IngredientRecipeLine>,
}

/// The lines of version `v` that name ingredient `$1`, in the order of the recipe sections.
const INGREDIENT_LINES: &str = "
    SELECT 1 AS section, position, usage, amount_kg AS amount, 'kg' AS unit,
           NULL::float8 AS time_min
      FROM recipe_fermentables
     WHERE recipe_version_id = v.id AND ingredient_id = $1 AND deleted_at IS NULL
    UNION ALL
    SELECT 2, position, usage, amount_kg,
           CASE WHEN form IN ('co2_extract', 'isomerized_extract') THEN 'l' ELSE 'kg' END, time_min
      FROM recipe_hops
     WHERE recipe_version_id = v.id AND ingredient_id = $1 AND deleted_at IS NULL
    UNION ALL
    SELECT 3, position, CASE WHEN add_to_secondary THEN 'secondary' ELSE 'primary' END,
           CASE WHEN use_packages THEN packs ELSE amount_kg END,
           CASE WHEN use_packages THEN 'pack' ELSE 'kg' END, NULL
      FROM recipe_yeasts
     WHERE recipe_version_id = v.id AND ingredient_id = $1 AND deleted_at IS NULL
    UNION ALL
    SELECT 4, position, usage, amount, CASE WHEN is_liquid THEN 'l' ELSE 'kg' END, time_min
      FROM recipe_miscs
     WHERE recipe_version_id = v.id AND ingredient_id = $1 AND deleted_at IS NULL";

/// The recipes of the workspace whose current version uses the ingredient, by name. The current
/// version is the approved one, or the draft when no version is approved.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/ingredients/{id}/recipes",
    tag = "recipes",
    operation_id = "ingredient_recipes",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Ingredient of the shared library or of the workspace"),
        ("limit" = Option<u32>, Query, description = "Page size, 1..=200 (default 50)"),
        ("cursor" = Option<String>, Query, description = "`next_cursor` of the previous page"),
        ("sort" = Option<String>, Query, description = "`name` (default) or `-name`")
    ),
    responses((status = 200, description = "A page of recipes", body = Page<IngredientRecipe>,
        example = json!({"items": [{
            "recipe_id": "0192f1c07a3b7000800000000000000b", "name": "Pale ale",
            "version_id": "0192f1c07a3b7000800000000000000c", "version_number": 2,
            "status": "approved",
            "lines": [{"usage": "dry_hop", "amount": 0.06, "unit": "kg", "time_min": 4320.0}]
        }], "next_cursor": null})))
)]
pub async fn ingredient_recipes(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(params): ApiQuery<ListParams>,
) -> ApiResult<Json<Page<IngredientRecipe>>> {
    ctx.require(READ_PERMISSION)?;
    let paging = paging(&params, &["name"], "name")?;
    let (cmp, dir) = paging.dir();
    let mut tx = ctx.begin(&state.db).await?;
    // RLS limits the ingredients to the shared library and the workspace of the request.
    let known: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM ingredients WHERE id = $1 AND deleted_at IS NULL)",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    if !known {
        return Err(not_found());
    }
    let sql = sqlx::AssertSqlSafe(format!(
        "SELECT r.id AS recipe_id, r.name, v.id AS version_id, v.number AS version_number, \
                v.status, x.lines \
           FROM recipes r \
           JOIN recipe_versions v ON v.id = COALESCE(r.approved_version_id, r.draft_version_id) \
          CROSS JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('usage', l.usage, \
                    'amount', l.amount, 'unit', l.unit, 'time_min', l.time_min) \
                    ORDER BY l.section, l.position) AS lines FROM ({INGREDIENT_LINES}) l) x \
          WHERE r.deleted_at IS NULL AND x.lines IS NOT NULL \
            AND ($2::text IS NULL OR (r.name, r.id) {cmp} ($2::text, $3::uuid)) \
          ORDER BY r.name {dir}, r.id {dir} LIMIT $4"
    ));
    let rows: Vec<IngredientRecipe> = sqlx::query_as(sql)
        .bind(id)
        .bind(&paging.key)
        .bind(paging.id)
        .bind(i64::from(paging.limit) + 1)
        .fetch_all(&mut *tx)
        .await?;
    Ok(Json(Page::from_rows(
        rows,
        paging.limit,
        &paging.sort,
        |r| name_cursor(&r.name, r.recipe_id),
    )))
}

/// Inserts a recipe with its first draft (the body of `recipe_create`, also used by the import).
/// Returns the recipe and draft version identifiers. The caller emits the event and commits.
pub(crate) async fn insert_recipe(
    tx: &mut PgConnection,
    ws: Uuid,
    user: Uuid,
    new: &NewRecipe,
    name: &str,
) -> ApiResult<(Uuid, Uuid)> {
    let id = Uuid::now_v7();
    let version_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO recipes (id, workspace_id, name, folder_id, notes, created_by, updated_by) \
         VALUES ($1, $2, $3, $4, $5, $6, $6)",
    )
    .bind(id)
    .bind(ws)
    .bind(name)
    .bind(new.folder_id)
    .bind(&new.notes)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let header = resolve_header(&mut *tx, &new.version, None).await?;
    insert_header(&mut *tx, ws, user, version_id, id, 1, &header).await?;
    for (key, _, _) in SECTIONS {
        if let Some(rows) = resolve_section(&mut *tx, key, &new.version).await? {
            write_section(&mut *tx, ws, user, version_id, key, &rows).await?;
        }
    }
    sqlx::query("UPDATE recipes SET draft_version_id = $2 WHERE id = $1")
        .bind(id)
        .bind(version_id)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    for tag_id in &new.tag_ids {
        sqlx::query(
            "INSERT INTO recipe_tags (workspace_id, recipe_id, tag_id, created_by) \
             VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING",
        )
        .bind(ws)
        .bind(id)
        .bind(tag_id)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    Ok((id, version_id))
}

/// Creates a recipe with its first draft.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/recipes",
    tag = "recipes",
    operation_id = "recipe_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewRecipe,
    responses((status = 201, description = "Recipe created with draft number 1", body = Recipe,
        example = json!(recipe_example!())))
)]
pub async fn recipe_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(new): ApiJson<NewRecipe>,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let name = new.name.trim().to_owned();
    if name.is_empty() || name.chars().count() > 200 {
        return Err(issue("/name", "invalid_value"));
    }
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let (id, version_id) = insert_recipe(&mut tx, ws, user, &new, &name).await?;
    store_draft_summary(&state, &mut tx, &ctx, ws, version_id).await?;
    let row = fetch_recipe(&mut tx, user, id).await?;
    recipe_event(&mut tx, ws, "recipe.created", id, row.version, None).await?;
    crate::oauth::verify::audit_write(&mut tx, &ctx.identity, ws, "recipe", id).await?;
    tx.commit().await?;
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/recipes/{id}"),
        row.version,
        &row,
    ))
}

/// Reads a recipe.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recipes/{id}",
    tag = "recipes",
    operation_id = "recipe_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe")
    ),
    responses(
        (status = 200, description = "The recipe", body = Recipe, example = json!(recipe_example!())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn recipe_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let row = fetch_recipe(&mut tx, ctx.identity.user_id, id).await?;
    Ok(concurrency::conditional_get(&headers, row.version, &row))
}

/// Changes the name, folder, notes or lock of a recipe.
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/recipes/{id}",
    tag = "recipes",
    operation_id = "recipe_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe"),
        ("If-Match" = String, Header, description = "Version `ETag` of the recipe")
    ),
    request_body(content = RecipePatch, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated recipe", body = Recipe,
        example = json!(recipe_example!())))
)]
pub async fn recipe_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    if !patch.is_object() {
        return Err(issue("/", "invalid"));
    }
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch_recipe(&mut tx, user, id).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        with_conflicts(json!(before), &patch)
    })?;
    let mut merged = json!({
        "name": before.name, "folder_id": before.folder_id,
        "notes": before.notes, "is_locked": before.is_locked
    });
    merge(&mut merged, &patch);
    let input: RecipePatch = serde_json::from_value(merged).map_err(|e| {
        ApiError::validation(vec![
            FieldIssue::new("/", "invalid").with_params(json!({"reason": e.to_string()})),
        ])
    })?;
    // The folders are a list of the workspace, not a part of the shared recipe.
    if ctx.via_share && input.folder_id != before.folder_id {
        return Err(ApiError::new(ErrorCode::Forbidden));
    }
    // The lock stops an accidental change. A request that releases it can change other fields also.
    if before.is_locked && input.is_locked.unwrap_or(false) {
        return Err(conflict("/", "recipe_locked"));
    }
    let name = input.name.unwrap_or_default().trim().to_owned();
    if name.is_empty() || name.chars().count() > 200 {
        return Err(issue("/name", "invalid_value"));
    }
    sqlx::query(
        "UPDATE recipes SET name = $2, folder_id = $3, notes = $4, is_locked = $5, updated_by = $6 \
         WHERE id = $1 AND deleted_at IS NULL",
    )
    .bind(id)
    .bind(&name)
    .bind(input.folder_id)
    .bind(&input.notes)
    .bind(input.is_locked.unwrap_or(false))
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let row = fetch_recipe(&mut tx, user, id).await?;
    tx.commit().await?;
    Ok(concurrency::record_response(
        StatusCode::OK,
        row.version,
        &row,
    ))
}

/// Deletes a recipe (soft delete). Batches that use its versions keep their data.
#[utoipa::path(
    delete,
    path = "/v1/workspaces/{workspace_id}/recipes/{id}",
    tag = "recipes",
    operation_id = "recipe_delete",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe"),
        ("If-Match" = String, Header, description = "Version `ETag` of the recipe")
    ),
    responses((status = 204, description = "Deleted"))
)]
pub async fn recipe_delete(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let before = fetch_recipe(&mut tx, user, id).await?;
    check_if_match(Concurrency::Optimistic, &headers, before.version, || {
        json!(before)
    })?;
    if before.is_locked {
        return Err(conflict("/", "recipe_locked"));
    }
    sqlx::query("UPDATE recipes SET deleted_at = now(), updated_by = $2 WHERE id = $1")
        .bind(id)
        .bind(user)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

// --- version endpoints --------------------------------------------------------------------

/// Lists the versions of a recipe, newest first (header only, no lines).
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recipes/{id}/versions",
    tag = "recipes",
    operation_id = "recipe_version_list",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe")
    ),
    responses((status = 200, description = "The versions", body = Object,
        example = json!({"items": [{"id": "0192f1c07a3b7000800000000000000c", "number": 1,
            "status": "approved", "kind": "all_grain", "change_note": null,
            "approved_at": "2026-11-20T10:00:00Z", "version": 2}], "next_cursor": null})))
)]
pub async fn recipe_version_list(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Value>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    fetch_recipe(&mut tx, ctx.identity.user_id, id).await?;
    let items: Value = sqlx::query_scalar(
        "SELECT COALESCE(jsonb_agg(jsonb_build_object('id', v.id, 'recipe_id', v.recipe_id, \
             'number', v.number, 'status', v.status, 'kind', v.kind, \
             'batch_volume_l', v.batch_volume_l, 'change_note', v.change_note, \
             'approved_at', v.approved_at, 'created_at', v.created_at, 'version', v.version) \
             ORDER BY v.number DESC), '[]'::jsonb) \
         FROM recipe_versions v WHERE v.recipe_id = $1 AND v.deleted_at IS NULL",
    )
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    Ok(Json(json!({"items": items, "next_cursor": null})))
}

/// Starts a new draft that copies a published version.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/recipes/{id}/versions",
    tag = "recipes",
    operation_id = "recipe_version_create",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = NewDraft,
    responses((status = 201, description = "The new draft", body = Object, example = json!(version_example!())))
)]
pub async fn recipe_version_create(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    body: axum::body::Bytes,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let input: NewDraft = optional_body(&body)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let (locked, draft) = recipe_row_lock(&mut tx, id).await?;
    if locked {
        return Err(conflict("/", "recipe_locked"));
    }
    if draft.is_some() {
        return Err(conflict("/", "draft_exists"));
    }
    let source: Option<Uuid> = match input.from_version_id {
        Some(v) => sqlx::query_scalar(
            "SELECT id FROM recipe_versions WHERE id = $1 AND recipe_id = $2 AND deleted_at IS NULL",
        )
        .bind(v)
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?,
        // Default source: the current approved or released version of the recipe
        // (`recipes.approved_version_id`), then the newest approved or released version, then
        // the newest version. Release keeps the pointer, so a release never makes an older
        // approved version the default.
        None => sqlx::query_scalar(
            "SELECT v.id FROM recipe_versions v JOIN recipes r ON r.id = v.recipe_id \
             WHERE v.recipe_id = $1 AND v.deleted_at IS NULL \
             ORDER BY COALESCE(v.id = r.approved_version_id, false) DESC, \
                      (v.status::text IN ('approved', 'released')) DESC, v.number DESC LIMIT 1",
        )
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?,
    };
    let source = source.ok_or_else(|| issue("/from_version_id", "not_found"))?;
    let new_id = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO recipe_versions (id, workspace_id, recipe_id, number, kind, style_id, \
             equipment_id, batch_volume_l, boil_volume_l, boil_time_min, efficiency_pct, \
             target_og_sg, target_fg_sg, target_ibu, target_srm, target_abv_pct, target_co2_vols, \
             change_note, equipment_snapshot, mash_snapshot, fermentation_snapshot, water_snapshot, \
             options, calc_summary, engine_version, calculated_at, created_by, updated_by) \
         SELECT $2, workspace_id, recipe_id, \
             (SELECT max(number) + 1 FROM recipe_versions WHERE recipe_id = $3), kind, style_id, \
             equipment_id, batch_volume_l, boil_volume_l, boil_time_min, efficiency_pct, \
             target_og_sg, target_fg_sg, target_ibu, target_srm, target_abv_pct, target_co2_vols, \
             $4, equipment_snapshot, mash_snapshot, fermentation_snapshot, water_snapshot, \
             options, calc_summary, engine_version, calculated_at, $5, $5 \
         FROM recipe_versions WHERE id = $1",
    )
    .bind(source)
    .bind(new_id)
    .bind(id)
    .bind(&input.change_note)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    for (_, table, cols) in SECTIONS {
        sqlx::query(sqlx::AssertSqlSafe(format!(
            "INSERT INTO {table} (id, workspace_id, recipe_version_id, position, {cols}, created_by, updated_by) \
             SELECT gen_random_uuid(), workspace_id, $2, position, {cols}, $3, $3 \
             FROM {table} WHERE recipe_version_id = $1"
        )))
        .bind(source)
        .bind(new_id)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    }
    copy_summary_line_ids(&mut tx, source, new_id).await?;
    sqlx::query("UPDATE recipes SET draft_version_id = $2, updated_by = $3 WHERE id = $1")
        .bind(id)
        .bind(new_id)
        .bind(user)
        .execute(&mut *tx)
        .await
        .map_err(constraint_error)?;
    let version = version_json(&mut tx, new_id).await?;
    recipe_event(&mut tx, ws, "recipe.draft_started", id, 0, None).await?;
    crate::oauth::verify::audit_write(&mut tx, &ctx.identity, ws, "recipe_version", new_id).await?;
    tx.commit().await?;
    let row_version = version["version"].as_i64().unwrap_or(1);
    Ok(created_response(
        &format!("/v1/workspaces/{ws}/recipe-versions/{new_id}"),
        row_version,
        &version,
    ))
}

/// Reads a version with its lines, snapshots and the calculation summary (`null` when the
/// version has no fermentables or the calculation was not available).
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recipe-versions/{id}",
    tag = "recipes",
    operation_id = "recipe_version_get",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe version")
    ),
    responses(
        (status = 200, description = "The version", body = Object, example = json!(version_example!())),
        (status = 304, description = "Not modified (`If-None-Match` matched)")
    )
)]
pub async fn recipe_version_get(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
) -> ApiResult<Response> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let v = version_json(&mut tx, id).await?;
    let version = v["version"].as_i64().unwrap_or(1);
    Ok(concurrency::conditional_get(&headers, version, &v))
}

/// Changes a draft. Arrays replace the lines of their section. A stale `If-Match` answers `412`
/// with the current version and `conflicting_fields` (the fields of the patch that differ).
#[utoipa::path(
    patch,
    path = "/v1/workspaces/{workspace_id}/recipe-versions/{id}",
    tag = "recipes",
    operation_id = "recipe_version_update",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe version"),
        ("If-Match" = String, Header, description = "Version `ETag` of the draft")
    ),
    request_body(content = VersionInput, content_type = "application/merge-patch+json"),
    responses((status = 200, description = "The updated draft", body = Object, example = json!(version_example!())))
)]
pub async fn recipe_version_update(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    MergePatch(patch): MergePatch<Value>,
) -> ApiResult<Response> {
    update_draft(&state, &ctx, id, &headers, &patch).await
}

/// Merges `patch` into a draft and makes its calculation summary again.
pub(crate) async fn update_draft(
    state: &AppState,
    ctx: &RequestContext,
    id: Uuid,
    headers: &HeaderMap,
    patch: &Value,
) -> ApiResult<Response> {
    ctx.require(WRITE_PERMISSION)?;
    let ws = workspace(ctx)?;
    if !patch.is_object() {
        return Err(issue("/", "invalid"));
    }
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let (status, recipe_id): (String, Uuid) = sqlx::query_as(
        "SELECT status, recipe_id FROM recipe_versions \
         WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    let current = version_json(&mut tx, id).await?;
    if status != "draft" {
        return Err(conflict("/status", "version_immutable"));
    }
    let (locked, _) = recipe_row_lock(&mut tx, recipe_id).await?;
    if locked {
        return Err(conflict("/", "recipe_locked"));
    }
    let row_version = current["version"].as_i64().unwrap_or(0);
    check_if_match(Concurrency::Optimistic, headers, row_version, || {
        with_conflicts(current.clone(), patch)
    })?;
    let mut base = Map::new();
    for key in HEADER_KEYS {
        if let Some(v) = current.get(*key) {
            base.insert((*key).to_owned(), v.clone());
        }
    }
    for (key, _, _) in SECTIONS {
        if let Some(v) = current.get(*key) {
            base.insert((*key).to_owned(), v.clone());
        }
    }
    let mut merged = Value::Object(base);
    merge(&mut merged, patch);
    crate::home_share::check_references(&mut tx, ctx, &current, &merged).await?;
    let input: VersionInput = serde_json::from_value(merged).map_err(|e| {
        ApiError::validation(vec![
            FieldIssue::new("/", "invalid").with_params(json!({"reason": e.to_string()})),
        ])
    })?;
    let previous = Some((
        current
            .get("equipment_id")
            .and_then(Value::as_str)
            .and_then(|s| Uuid::parse_str(s).ok()),
        current
            .get("equipment_snapshot")
            .cloned()
            .unwrap_or(json!({"schema_version": 1})),
    ));
    let h = resolve_header(&mut tx, &input, previous).await?;
    // The lines first, then the header with the summary of the new content: one UPDATE of the
    // version row, so the row version goes up by one (B8).
    for (key, _, _) in SECTIONS {
        if patch.get(*key).is_some()
            && let Some(rows) = resolve_section(&mut tx, key, &input).await?
        {
            write_section(&mut tx, ws, user, id, key, &rows).await?;
        }
    }
    let mut preview = version_json(&mut tx, id).await?;
    if let Some(m) = preview.as_object_mut() {
        m.extend(header_json(&h));
    }
    let summary = draft_summary(state, &mut tx, ctx, ws, &preview).await?;
    sqlx::query(
        "UPDATE recipe_versions SET kind = $2, style_id = $3, equipment_id = $4, \
             batch_volume_l = $5, boil_volume_l = $6, boil_time_min = $7, efficiency_pct = $8, \
             target_og_sg = $9, target_fg_sg = $10, target_ibu = $11, target_srm = $12, \
             target_abv_pct = $13, target_co2_vols = $14, change_note = $15, \
             equipment_snapshot = $16, mash_snapshot = $17, fermentation_snapshot = $18, \
             water_snapshot = $19, options = $20, updated_by = $21, calc_summary = $22, \
             engine_version = $23, \
             calculated_at = CASE WHEN $22::jsonb IS NULL THEN NULL ELSE now() END \
         WHERE id = $1",
    )
    .bind(id)
    .bind(&h.kind)
    .bind(h.style_id)
    .bind(h.equipment_id)
    .bind(h.batch_volume_l)
    .bind(h.boil_volume_l)
    .bind(h.boil_time_min)
    .bind(h.efficiency_pct)
    .bind(h.targets[0])
    .bind(h.targets[1])
    .bind(h.targets[2])
    .bind(h.targets[3])
    .bind(h.targets[4])
    .bind(h.targets[5])
    .bind(&h.change_note)
    .bind(&h.equipment_snapshot)
    .bind(&h.mash)
    .bind(&h.fermentation)
    .bind(&h.water)
    .bind(&h.options)
    .bind(user)
    .bind(&summary)
    .bind(
        summary
            .as_ref()
            .map(|s| text(s, "engine_version").to_owned()),
    )
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    let v = version_json(&mut tx, id).await?;
    recipe_event(&mut tx, ws, "recipe.updated", recipe_id, 0, None).await?;
    crate::oauth::verify::audit_write(&mut tx, &ctx.identity, ws, "recipe_version", id).await?;
    tx.commit().await?;
    let version = v["version"].as_i64().unwrap_or(1);
    Ok(concurrency::record_response(StatusCode::OK, version, &v))
}

/// The stored summary of a version that is not a draft (a draft is calculated again).
fn stored_summary(v: &Value) -> Option<&Value> {
    if text(v, "status") == "draft" {
        return None;
    }
    v.get("calc_summary").filter(|s| s.is_object())
}

/// Calculates a version with the engine. A published version returns its stored summary; a
/// draft is calculated now (its `calc_summary`, written when it is saved, is for lists).
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/recipe-versions/{id}/calculate",
    tag = "recipes",
    operation_id = "recipe_version_calculate",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe version")
    ),
    responses((status = 200, description = "The calculation summary. `water` is the water plan \
        (B9): `preboil_l`, `boil_off_l`, `postboil_l`, `cool_loss_l`, `cold_wort_l`, `pretrub_l`, \
        `evap_pct_per_h`, `bottle_l`, `mash_grain_kg`, `absorption_l`, `biab_volume_l`, \
        `mash_water_l`, `sparge_l` (negative: more mash water than the pre-boil volume needs), \
        `total_water_l`, `strike_c` and `mash_steps` (per step: `infusion_l`, `tun_addition_l`, \
        `total_infusion_l`, `start_volume_l`, `start_c`, `infusion_c`, `decoction_l`, \
        `above_boiling`, `no_water`); `null` when the plan was not available. The volumes come \
        from the equipment snapshot; a version without `boil_volume_l` uses the planned pre-boil \
        volume. `yeast` is the pitch plan of the yeast lines (`cells_needed_billion`, \
        `cells_available_billion`, `pitched_m_per_ml`, `pitch_rate_m_ml_p`, `pitch_min_m_ml_p`, \
        `pitch_max_m_ml_p`, `pack_count`, `pack_viability_pct`, `packs_needed`, `dry_by_weight`, \
        `dry_needed_g`, `dry_packs_11_5g`, `dry_packs_5g`, `dry_in_recipe_g`, \
        `rehydrate_water_ml`); `null` without yeast lines. `carbonation` is the priming plan for \
        `target_co2_vols` (`co2_volumes`, `temp_c`, `volume_l`, `agent`, \
        `residual_co2_volumes`, `priming_g` (negative: the target is below the residual CO2), \
        `corn_sugar_g`, `dme_g`, `table_sugar_g`, `keg_pressure_bar`); `null` without a target \
        CO2 or a temperature. `water_profile` is the water chemistry of the source water in \
        `water_snapshot` with the water additions: the fields of `tool_water_calculate` \
        (`base`, `water_ph`, `mash`, `sparge`, `mash_and_sparge`, `boil`, `beer`, `boil_scale`, \
        `mash_stats` with `residual_alkalinity_ppm`, `mash_ph` with `estimated_ph` and \
        `adjusted_ph`, `warnings`) and `inputs` (`source`, `salts`, `acids` (mash acids change \
        the mash pH: `in_mash_ph`), `ignored` (`acid_malt` additions, acids without a \
        concentration, acid malt grains without an `acid_pct`: reason `no_acid_pct`), `mash_water_l`, `sparge_l`, `mash_thickness_l_per_kg` (engine main mash \
        thickness), `target_ph`, `ph_model`); `null` without a source water or a water plan. \
        `mash_ph` is `null` for kinds without a mash. `fermentable_shares` is the share of \
        each fermentable line in the grain bill by weight (`line_id`, `share_pct`), in line \
        order; a stored summary from before #1878 does not have it. `workspace_options` has the \
        workspace settings that the calculation used; it is absent when none is set", body = Object,
        example = json!({"schema_version": 1, "engine_version": "0.1.0", "og_sg": 1.060,
            "fg_sg": 1.012, "abv_pct": 6.3, "ibu": 40.0, "color_srm": 8.0, "est_cells_ml": 0.0,
            "honey_pct": null, "fermentable_shares": [{"line_id":
            "0192f1c07a3b7000800000000000000a", "share_pct": 85.71}], "source": "engine"})))
)]
pub async fn recipe_version_calculate(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
) -> ApiResult<Json<Value>> {
    ctx.require(READ_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let v = version_json(&mut tx, id).await?;
    // A draft is calculated again: its stored summary is for lists and may be older than the
    // engine (B8).
    if let Some(stored) = stored_summary(&v) {
        let mut out = stored.clone();
        out["source"] = json!("stored");
        return Ok(Json(out));
    }
    let (mut summary, source) =
        calculate_json(&state, &mut tx, &ctx, ws, &v, CalcTarget::None).await?;
    summary["source"] = json!(source);
    tx.commit().await?;
    Ok(Json(summary))
}

// --- calculation explanation (API-GAP E51) ----------------------------------------------------

/// Metric selector of `recipe_version_calculation_explain`.
#[derive(Debug, Clone, Copy, Default, Deserialize, Serialize, ToSchema, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ExplainMetric {
    /// Bitterness.
    Ibu,
    /// Original gravity.
    Og,
    /// Final gravity.
    Fg,
    /// Alcohol by volume.
    Abv,
    /// Colour.
    Color,
    /// Every metric (default).
    #[default]
    All,
}

/// Query of `recipe_version_calculation_explain`.
#[derive(Debug, Deserialize)]
pub struct ExplainQuery {
    /// The metric to explain (default `all`).
    pub metric: Option<ExplainMetric>,
}

/// One input value of the formula of a metric.
#[derive(Debug, Deserialize, Serialize, ToSchema)]
pub struct FormulaInputValue {
    /// Input name, for example `batch_volume_l`.
    pub name: String,
    /// Input value.
    pub value: f64,
    /// Unit: `L`, `%`, `min`, `m` or `SG`.
    pub unit: String,
}

/// The total of one metric with its precision and, from phase 2 (owner decision K39), the
/// formula in `formuller/` that produced it with its input values. No intermediate values,
/// steps or warnings.
#[derive(Debug, Serialize, ToSchema)]
pub struct MetricExplanation {
    /// The metric: `ibu`, `og`, `fg`, `abv` or `color`.
    pub metric: String,
    /// Final value.
    pub value: f64,
    /// Unit of the value.
    pub unit: String,
    /// Decimal places of `value`.
    pub precision: i32,
    /// Spec file number and section of the formula, for example `01 §3.3`. `null` when a
    /// stored summary was saved before the record existed.
    pub formula_id: Option<String>,
    /// Function name in the spec, for example `RecipeOGFunc`. `null` as `formula_id`.
    pub formula_name: Option<String>,
    /// Scalar input values of the formula, metric units; the ingredient lines are not
    /// repeated. Empty as `formula_id`.
    pub inputs: Vec<FormulaInputValue>,
}

/// How a calculated value was derived. The Rust engine makes it on the server; no formula code
/// goes to the client.
#[derive(Debug, Serialize, ToSchema)]
pub struct CalculationExplanation {
    /// Engine version.
    pub engine_version: String,
    /// Version of the calculation schema.
    pub schema_version: i32,
    /// `stored` for a published version, `engine` for a draft.
    pub source: String,
    /// One entry per explained metric.
    pub metrics: Vec<MetricExplanation>,
}

/// Explains how the calculated values of a recipe version were derived. A published version
/// returns the stored explanation; a draft is recalculated, as in `recipe_version_calculate`.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recipe-versions/{id}/calculation-explanation",
    tag = "recipes",
    operation_id = "recipe_version_calculation_explain",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe version"),
        ("metric" = Option<ExplainMetric>, Query,
            description = "`ibu`, `og`, `fg`, `abv`, `color` or `all` (default)")
    ),
    responses((status = 200, description = "The calculation explanation",
        body = CalculationExplanation,
        example = json!({"engine_version": "0.1.0", "schema_version": 1, "source": "engine",
            "metrics": [
                {"metric": "og", "value": 1.052, "unit": "SG", "precision": 3,
                    "formula_id": "01 §3.3", "formula_name": "RecipeOGFunc",
                    "inputs": [{"name": "batch_volume_l", "value": 20.0, "unit": "L"},
                        {"name": "efficiency_pct", "value": 72.0, "unit": "%"},
                        {"name": "steep_efficiency_pct", "value": 15.0, "unit": "%"}]},
                {"metric": "abv", "value": 5.4, "unit": "%", "precision": 1,
                    "formula_id": "01 §6.3", "formula_name": "CalcABV",
                    "inputs": [{"name": "og_sg", "value": 1.052, "unit": "SG"},
                        {"name": "fg_sg", "value": 1.011, "unit": "SG"}]}]})))
)]
pub async fn recipe_version_calculation_explain(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiQuery(query): ApiQuery<ExplainQuery>,
) -> ApiResult<Json<CalculationExplanation>> {
    ctx.require(READ_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let v = version_json(&mut tx, id).await?;
    // Phase 1 (#1338, owner decision K6): the totals come from the engine summary, with the
    // existing fields. A published version uses its stored summary; a draft is calculated now.
    let (summary, source) = if let Some(stored) = stored_summary(&v) {
        (stored.clone(), "stored")
    } else {
        let (summary, _) = calculate_json(&state, &mut tx, &ctx, ws, &v, CalcTarget::None).await?;
        (summary, "engine")
    };
    tx.commit().await?;
    Ok(Json(explanation(
        &summary,
        source,
        query.metric.unwrap_or_default(),
    )))
}

/// The explained metrics in response order: metric, `calc_summary` key, unit, decimal places.
const EXPLAINED: &[(ExplainMetric, &str, &str, &str, i32)] = &[
    (ExplainMetric::Og, "og", "og_sg", "SG", 3),
    (ExplainMetric::Fg, "fg", "fg_sg", "SG", 3),
    (ExplainMetric::Abv, "abv", "abv_pct", "%", 1),
    (ExplainMetric::Ibu, "ibu", "ibu", "IBU", 1),
    (ExplainMetric::Color, "color", "color_srm", "SRM", 1),
];

/// Maps an engine summary to the phase 1 explanation. `value` is the engine value as stored;
/// `precision` is the number of decimal places to show. A metric without a value is left out.
fn explanation(summary: &Value, source: &str, metric: ExplainMetric) -> CalculationExplanation {
    let metrics = EXPLAINED
        .iter()
        .filter(|(m, ..)| metric == ExplainMetric::All || *m == metric)
        .filter_map(|&(_, name, key, unit, precision)| {
            let formula = summary
                .get("formulas")
                .and_then(Value::as_array)
                .and_then(|all| all.iter().find(|f| f["metric"] == name));
            opt_num(summary, key).map(|value| MetricExplanation {
                metric: name.to_owned(),
                value,
                unit: unit.to_owned(),
                precision,
                formula_id: formula
                    .and_then(|f| f["formula_id"].as_str())
                    .map(str::to_owned),
                formula_name: formula
                    .and_then(|f| f["formula_name"].as_str())
                    .map(str::to_owned),
                inputs: formula
                    .and_then(|f| f.get("inputs").cloned())
                    .and_then(|i| serde_json::from_value(i).ok())
                    .unwrap_or_default(),
            })
        })
        .collect();
    CalculationExplanation {
        engine_version: text(summary, "engine_version").to_owned(),
        schema_version: summary
            .get("schema_version")
            .and_then(Value::as_i64)
            .and_then(|n| i32::try_from(n).ok())
            .unwrap_or(1),
        source: source.to_owned(),
        metrics,
    }
}

/// Publishes a draft: refreshes the equipment snapshot, calculates, stores the summary and makes
/// the version immutable. Home mode needs `recipe.edit`; Business mode needs `recipe.approve`.
/// TODO: the review steps of Business mode (submit, review, reject) come in stage 6.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/recipe-versions/{id}/publish",
    tag = "recipes",
    operation_id = "recipe_version_publish",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe version"),
        ("If-Match" = String, Header, description = "Version `ETag` of the draft"),
        ("Idempotency-Key" = String, Header, description = "Client generated key (ADR-0008 rule 6)")
    ),
    request_body = PublishBody,
    responses((status = 200, description = "The published version", body = Object,
        example = json!(version_example!())))
)]
pub async fn recipe_version_publish(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    body: axum::body::Bytes,
) -> ApiResult<Response> {
    let ws = workspace(&ctx)?;
    let input: PublishBody = optional_body(&body)?;
    let user = ctx.identity.user_id;
    let mut tx = ctx.begin(&state.db).await?;
    let mode: String = sqlx::query_scalar("SELECT mode FROM workspaces WHERE id = $1")
        .bind(ws)
        .fetch_one(&mut *tx)
        .await?;
    ctx.require(if mode == "business" {
        APPROVE_PERMISSION
    } else {
        WRITE_PERMISSION
    })?;
    let (status, recipe_id, equipment_id): (String, Uuid, Option<Uuid>) = sqlx::query_as(
        "SELECT status, recipe_id, equipment_id FROM recipe_versions \
         WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    let current = version_json(&mut tx, id).await?;
    let row_version = current["version"].as_i64().unwrap_or(0);
    check_if_match(Concurrency::Optimistic, &headers, row_version, || {
        current.clone()
    })?;
    if status != "draft" {
        return Err(conflict("/status", "version_immutable"));
    }
    if lines(&current, "fermentables").is_empty() {
        return Err(ApiError::validation(vec![FieldIssue::new(
            "/fermentables",
            "too_few_items",
        )]));
    }
    recipe_row_lock(&mut tx, recipe_id).await?;
    // The equipment snapshot is refreshed at the publish.
    let mut v = current.clone();
    if let Some(eq) = equipment_id {
        let snapshot = equipment_snapshot(&mut tx, eq).await?;
        v["equipment_snapshot"] = snapshot;
    }
    let (summary, _) =
        calculate_json(&state, &mut tx, &ctx, ws, &v, CalcTarget::RecipeVersion(id)).await?;
    let engine_version = summary["engine_version"]
        .as_str()
        .unwrap_or_default()
        .to_owned();
    sqlx::query(
        "UPDATE recipe_versions SET status = 'approved', approved_by = $2, approved_at = now(), \
             submitted_by = $2, submitted_at = now(), engine_version = $3, calculated_at = now(), \
             calc_summary = $4, equipment_snapshot = $5, \
             change_note = COALESCE($6, change_note), updated_by = $2 WHERE id = $1",
    )
    .bind(id)
    .bind(user)
    .bind(&engine_version)
    .bind(&summary)
    .bind(&v["equipment_snapshot"])
    .bind(&input.change_note)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    sqlx::query(
        "UPDATE recipes SET approved_version_id = $2, draft_version_id = NULL, updated_by = $3 \
         WHERE id = $1",
    )
    .bind(recipe_id)
    .bind(id)
    .bind(user)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    db::append_audit(
        &mut tx,
        ws,
        &NewAuditEntry {
            actor_kind: ctx.identity.actor_kind,
            actor_id: Some(user),
            event: AuditEvent::RecipeApprove,
            record_kind: "recipe_version".to_owned(),
            record_id: Some(id),
            previous_value: None,
            new_value: Some(json!({"recipe_id": recipe_id, "number": current["number"]})),
            reason: None,
        },
    )
    .await?;
    let out = version_json(&mut tx, id).await?;
    recipe_event(
        &mut tx,
        ws,
        "recipe.published",
        recipe_id,
        0,
        Some(json!({"version_id": id})),
    )
    .await?;
    tx.commit().await?;
    let version = out["version"].as_i64().unwrap_or(1);
    Ok(concurrency::record_response(StatusCode::OK, version, &out))
}

/// Lines of `key` with each of `fields` multiplied by `factor` (a factor from the engine) and
/// without `id`, as in a scaling preview.
fn times_engine_factor(v: &Value, key: &str, fields: &[&str], factor: f64) -> Value {
    let rows: Vec<Value> = lines(v, key)
        .iter()
        .map(|l| {
            let mut l = l.clone();
            if let Some(m) = l.as_object_mut() {
                m.remove("id");
                for f in fields {
                    if let Some(x) = m.get(*f).and_then(Value::as_f64) {
                        m.insert((*f).to_owned(), json!(x * factor));
                    }
                }
            }
            l
        })
        .collect();
    Value::Array(rows)
}

/// The header of the scaled version: batch and boil volume, efficiency and, with a target
/// equipment, its snapshot. With a target equipment that sets both volumes, the boil volume is
/// the equipment boil volume for the new batch volume; else the current boil volume times the
/// volume ratio. Neither set: no boil volume (the calculation takes the water plan value).
fn scaled_header(v: &Value, volume: f64, factor: f64, equipment: Option<&Value>) -> Value {
    let mut scaled = v.clone();
    scaled["batch_volume_l"] = json!(volume);
    let eq_boil = equipment.and_then(|eq| {
        let batch = opt_num(eq, "batch_volume_l").filter(|b| *b > 0.0)?;
        opt_num(eq, "boil_volume_l").map(|boil| boil * volume / batch)
    });
    if let Some(b) = eq_boil.or_else(|| opt_num(v, "boil_volume_l").map(|b| b * factor)) {
        scaled["boil_volume_l"] = json!(b);
    }
    if let Some(eq) = equipment {
        if let Some(eff) = opt_num(eq, "efficiency_pct") {
            scaled["efficiency_pct"] = json!(eff);
        }
        scaled["equipment_snapshot"] = eq.clone();
        scaled["equipment_id"] = eq.get("equipment_id").cloned().unwrap_or(Value::Null);
    }
    scaled
}

/// Previews a recipe scaled to a new batch volume and, optionally, to another equipment
/// profile (formuller/07 §4). The engine scales the lines: in `target` mode mash grain by
/// `r·η0/η1`, then the OG and the IBU of the source recipe are reached with the target
/// equipment; in `ratio` mode every line by `r`. Nothing is saved: send the lines in a patch to
/// a draft to keep them.
/// TODO: rounding of small amounts (07 §4.3), salts by the mash and sparge water volumes,
/// acid and yeast packs recalculated (07 §4.1) come with the scaling screen.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/recipe-versions/{id}/scale",
    tag = "recipes",
    operation_id = "recipe_version_scale",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe version")
    ),
    request_body = ScaleBody,
    responses((status = 200, description = "The scaled lines and the calculation", body = Object,
        example = json!({"factor": 2.0, "mode": "ratio", "batch_volume_l": 40.0,
            "boil_volume_l": 50.0, "efficiency_pct": 72.0, "equipment_id": null,
            "og_reached": null, "ibu_reached": null,
            "fermentables": [], "hops": [], "yeasts": [], "miscs": [], "water_additions": [],
            "mash_snapshot": null, "summary": null})))
)]
pub async fn recipe_version_scale(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<ScaleBody>,
) -> ApiResult<Json<Value>> {
    ctx.require(READ_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let mut tx = ctx.begin(&state.db).await?;
    let v = version_json(&mut tx, id).await?;
    let equipment = match body.equipment_id {
        Some(eid) => Some(equipment_snapshot(&mut tx, eid).await?),
        None => None,
    };
    let base = num(&v, "batch_volume_l");
    if base <= 0.0 {
        return Err(issue("/factor", "out_of_range"));
    }
    let eq_volume = equipment
        .as_ref()
        .and_then(|eq| opt_num(eq, "batch_volume_l"));
    let volume = match (body.factor, body.batch_volume_l, eq_volume) {
        (Some(f), None, _) => base * f,
        (None, Some(volume), _) | (None, None, Some(volume)) => volume,
        _ => return Err(issue("/factor", "exactly_one_of_factor_or_batch_volume_l")),
    };
    let factor = volume / base;
    if !factor.is_finite() || factor <= 0.0 || factor > 1000.0 {
        return Err(issue("/factor", "out_of_range"));
    }
    let mode = body.mode.unwrap_or(if equipment.is_some() {
        RecipeScaleMode::Target
    } else {
        RecipeScaleMode::Ratio
    });

    // The engine scales the source recipe to the target (07 §4): the source request as in
    // `recipe_version_calculate`, the target header from the scaled version.
    let mut scaled = scaled_header(&v, volume, factor, equipment.as_ref());
    let (source, _, _) = prepared_request(&state, &mut tx, &ctx, ws, &v).await?;
    // With the water plan of the target: its boil volume is the one the summary below uses.
    let (target, _, _) = prepared_request(&state, &mut tx, &ctx, ws, &scaled).await?;
    let request = proto::ScaleRecipeRequest {
        mode: match mode {
            RecipeScaleMode::Target => proto::ScaleMode::Target,
            RecipeScaleMode::Ratio => proto::ScaleMode::Ratio,
        } as i32,
        batch_volume_l: volume,
        boil_volume_l: target.boil_volume_l,
        efficiency_pct: target.efficiency_pct,
        equipment: target.equipment,
        conversion_efficiency_pct: target.conversion_efficiency_pct,
        lauter_efficiency_pct: target.lauter_efficiency_pct,
        recipe: Some(source),
    };
    let scope = CalcScope::new(ws, Some(ctx.identity.user_id));
    let done = state
        .engine
        .calculate(
            &mut tx,
            &scope,
            "recipe_scale",
            request,
            |ch, r| async move {
                proto::recipe_service_client::RecipeServiceClient::new(ch)
                    .scale(r)
                    .await
            },
        )
        .await?;
    let o = &done.output;
    // The engine gives hop amounts in g (mL for extracts); the line holds kg (L).
    let hop_kg: Vec<f64> = o.hop_amounts.iter().map(|g| g / 1000.0).collect();
    scaled["fermentables"] = with_amounts(&v, "fermentables", &o.fermentable_amounts_kg);
    scaled["hops"] = with_amounts(&v, "hops", &hop_kg);
    scaled["yeasts"] = times_engine_factor(
        &v,
        "yeasts",
        &[
            // `total_cells_billion` and `viable_cells_billion` are cells of one pack: the
            // pack count carries the factor (#1887).
            "amount_kg",
            "packs",
        ],
        o.yeast_factor,
    );
    scaled["miscs"] = times_engine_factor(&v, "miscs", &["amount"], o.misc_factor);
    scaled["water_additions"] =
        times_engine_factor(&v, "water_additions", &["amount_kg"], o.salt_factor);
    if let Some(steps) = scaled
        .get_mut("mash_snapshot")
        .and_then(|m| m.get_mut("steps"))
        .and_then(Value::as_array_mut)
        && steps.len() == o.mash_infusion_l.len()
    {
        for (step, l) in steps.iter_mut().zip(&o.mash_infusion_l) {
            if step.get("infusion_l").and_then(Value::as_f64).is_some() {
                step["infusion_l"] = json!(l);
            }
        }
    }
    let summary = if body.calculate.unwrap_or(true) {
        Some(
            calculate_json(&state, &mut tx, &ctx, ws, &scaled, CalcTarget::None)
                .await?
                .0,
        )
    } else {
        None
    };
    tx.commit().await?;
    Ok(Json(json!({
        "factor": factor,
        "mode": mode,
        "batch_volume_l": scaled["batch_volume_l"],
        "boil_volume_l": scaled["boil_volume_l"],
        "efficiency_pct": scaled["efficiency_pct"],
        "equipment_id": body.equipment_id,
        "og_reached": o.og_reached,
        "ibu_reached": o.ibu_reached,
        "fermentables": scaled["fermentables"],
        "hops": scaled["hops"],
        "yeasts": scaled["yeasts"],
        "miscs": scaled["miscs"],
        "water_additions": scaled["water_additions"],
        "mash_snapshot": scaled.get("mash_snapshot").cloned().unwrap_or(Value::Null),
        "summary": summary,
    })))
}

/// Lines of `key` with `amount_kg` replaced by `amounts` (kg, line order) and without `id`, as
/// in a scaling preview.
fn with_amounts(v: &Value, key: &str, amounts: &[f64]) -> Value {
    let rows: Vec<Value> = lines(v, key)
        .iter()
        .enumerate()
        .map(|(i, l)| {
            let mut l = l.clone();
            if let Some(m) = l.as_object_mut() {
                m.remove("id");
                if let Some(a) = amounts.get(i) {
                    m.insert("amount_kg".to_owned(), json!(a));
                }
            }
            l
        })
        .collect();
    Value::Array(rows)
}

/// Previews a recipe adjusted to a target OG, IBU or colour (plan: Tarif editörü, Hedefle
/// ayarlama). The engine changes only fermentable and hop amounts. Nothing is saved: send the
/// lines in a patch to a draft (`recipe_version_update`) to keep them.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/recipe-versions/{id}/adjust",
    tag = "recipes",
    operation_id = "recipe_version_adjust",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "Recipe version")
    ),
    request_body(content = AdjustBody, example = json!({"target": "og", "value": 1.055})),
    responses((status = 200, description = "The adjusted lines and the calculation", body = Object,
        example = json!({"target": "og", "value": 1.055, "status": "adjusted", "reached": true,
            "color_min_srm": null, "color_max_srm": null, "fermentables": [], "hops": [],
            "summary": null})))
)]
pub async fn recipe_version_adjust(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id)): Path<(Uuid, Uuid)>,
    ApiJson(body): ApiJson<AdjustBody>,
) -> ApiResult<Json<Value>> {
    ctx.require(READ_PERMISSION)?;
    let ws = workspace(&ctx)?;
    let (target, limit) = match body.target {
        AdjustTargetKind::Og => (proto::AdjustTarget::Og, "measurement.og_sg"),
        AdjustTargetKind::Ibu => (proto::AdjustTarget::Ibu, "target.ibu"),
        AdjustTargetKind::Color => (proto::AdjustTarget::Color, "target.color_srm"),
    };
    if let Err(e) = common::catalog::validate(limit, body.value, None) {
        let mut field = FieldIssue::new("/value", e.code());
        if let common::catalog::FieldError::OutOfRange { min, max } = e {
            field = field.with_params(json!({"min": min, "max": max}));
        }
        return Err(ApiError::validation(vec![field]));
    }
    let mut tx = ctx.begin(&state.db).await?;
    let v = version_json(&mut tx, id).await?;
    // The water plan of the stored lines gives the pre-boil volume; the adjusted amounts change
    // the grain weight, so the preview summary carries no water plan.
    let (recipe, _, _) = prepared_request(&state, &mut tx, &ctx, ws, &v).await?;
    let request = proto::AdjustToTargetRequest {
        recipe: Some(recipe),
        target: target as i32,
        value: body.value,
    };
    let scope = CalcScope::new(ws, Some(ctx.identity.user_id));
    let done = state
        .engine
        .calculate(
            &mut tx,
            &scope,
            "recipe_adjust",
            request,
            |ch, r| async move {
                proto::recipe_service_client::RecipeServiceClient::new(ch)
                    .adjust_to_target(r)
                    .await
            },
        )
        .await?;
    tx.commit().await?;
    let o = &done.output;
    let status = match proto::AdjustStatus::try_from(o.status) {
        Ok(proto::AdjustStatus::Adjusted) => "adjusted",
        Ok(proto::AdjustStatus::Unchanged) => "unchanged",
        Ok(proto::AdjustStatus::OutOfRange) => "out_of_range",
        Ok(proto::AdjustStatus::NotApplicable) => "not_applicable",
        Ok(proto::AdjustStatus::Failed) => "failed",
        Ok(proto::AdjustStatus::Unspecified) | Err(_) => {
            return Err(ApiError::new(ErrorCode::Internal));
        }
    };
    // The engine gives hop amounts in g (mL for extracts); the line holds kg (L).
    let hop_kg: Vec<f64> = o.hop_amounts.iter().map(|g| g / 1000.0).collect();
    let mut adjusted = v.clone();
    adjusted["fermentables"] = with_amounts(&v, "fermentables", &o.fermentable_amounts_kg);
    adjusted["hops"] = with_amounts(&v, "hops", &hop_kg);
    let summary = o.summary.as_ref().map_or(Value::Null, |s| {
        summary_json(s, &done.engine_version, &adjusted, &Plans::default())
    });
    Ok(Json(json!({
        "target": body.target,
        "value": body.value,
        "status": status,
        "reached": o.reached,
        "color_min_srm": o.color_min_srm,
        "color_max_srm": o.color_max_srm,
        "fermentables": adjusted["fermentables"],
        "hops": adjusted["hops"],
        "summary": summary,
    })))
}

fn field_diff(a: &Value, b: &Value, keys: &[&str]) -> Vec<Value> {
    keys.iter()
        .filter(|k| a.get(**k) != b.get(**k))
        .map(|k| json!({"field": k, "a": a.get(*k), "b": b.get(*k)}))
        .collect()
}

fn line_key(section: &str, l: &Value) -> String {
    if section == "water_additions" {
        format!("{}/{}", text(l, "agent"), text(l, "stage"))
    } else {
        text(l, "name").to_owned()
    }
}

fn keyed<'a>(section: &str, rows: &'a [Value]) -> Vec<(String, &'a Value)> {
    let mut seen: HashMap<String, usize> = HashMap::new();
    rows.iter()
        .map(|l| {
            let base = line_key(section, l);
            let n = seen.entry(base.clone()).or_insert(0);
            *n += 1;
            (format!("{base}#{n}"), l)
        })
        .collect()
}

fn diff_section(section: &str, a: &Value, b: &Value) -> Value {
    let ka = keyed(section, lines(a, section));
    let kb = keyed(section, lines(b, section));
    let mut added = Vec::new();
    let mut removed = Vec::new();
    let mut changed = Vec::new();
    for (key, la) in &ka {
        match kb.iter().find(|(k, _)| k == key) {
            None => removed.push((*la).clone()),
            Some((_, lb)) => {
                let mut names: Vec<&String> = la
                    .as_object()
                    .into_iter()
                    .chain(lb.as_object())
                    .flat_map(Map::keys)
                    .filter(|k| !matches!(k.as_str(), "id" | "position"))
                    .collect();
                names.sort();
                names.dedup();
                let fields: Vec<Value> = names
                    .into_iter()
                    .filter(|k| la.get(k.as_str()) != lb.get(k.as_str()))
                    .map(|k| json!({"field": k, "a": la.get(k.as_str()), "b": lb.get(k.as_str())}))
                    .collect();
                if !fields.is_empty() {
                    changed.push(json!({"key": key, "fields": fields}));
                }
            }
        }
    }
    for (key, lb) in &kb {
        if !ka.iter().any(|(k, _)| k == key) {
            added.push((*lb).clone());
        }
    }
    json!({"added": added, "removed": removed, "changed": changed})
}

/// Compares two versions (of the same recipe or of two recipes): header fields, lines by name,
/// and the calculation summaries.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recipe-versions/{id}/compare/{other_id}",
    tag = "recipes",
    operation_id = "recipe_version_compare",
    params(
        ("workspace_id" = Uuid, Path, description = "Workspace"),
        ("id" = Uuid, Path, description = "First recipe version (`a`)"),
        ("other_id" = Uuid, Path, description = "Second recipe version (`b`)")
    ),
    responses((status = 200, description = "The differences", body = Object,
        example = json!({"a": {"id": "0192f1c07a3b7000800000000000000c", "recipe_id": "0192f1c07a3b7000800000000000000b", "number": 1},
            "b": {"id": "0192f1c07a3b7000800000000000000d", "recipe_id": "0192f1c07a3b7000800000000000000b", "number": 2},
            "fields": [], "lines": {"fermentables": {"added": [], "removed": [], "changed": []}},
            "summary": []})))
)]
pub async fn recipe_version_compare(
    State(state): State<AppState>,
    ctx: RequestContext,
    Path((_ws, id, other)): Path<(Uuid, Uuid, Uuid)>,
) -> ApiResult<Json<Value>> {
    ctx.require(READ_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let a = version_json(&mut tx, id).await?;
    let b = version_json(&mut tx, other).await?;
    let brief = |v: &Value| json!({"id": v["id"], "recipe_id": v["recipe_id"], "number": v["number"], "status": v["status"]});
    let mut lines_diff = Map::new();
    for (key, _, _) in SECTIONS {
        lines_diff.insert((*key).to_owned(), diff_section(key, &a, &b));
    }
    let summary_keys = [
        "og_sg",
        "fg_sg",
        "abv_pct",
        "ibu",
        "color_srm",
        "est_cells_ml",
        "honey_pct",
    ];
    let sa = a.get("calc_summary").cloned().unwrap_or(Value::Null);
    let sb = b.get("calc_summary").cloned().unwrap_or(Value::Null);
    Ok(Json(json!({
        "a": brief(&a),
        "b": brief(&b),
        "fields": field_diff(&a, &b, HEADER_KEYS),
        "lines": lines_diff,
        "summary": field_diff(&sa, &sb, &summary_keys),
    })))
}

/// Review state of a recipe version in Business mode.
#[derive(Debug, Clone, Copy, Serialize, ToSchema)]
#[serde(rename_all = "snake_case")]
pub enum ReviewState {
    /// Being edited.
    Draft,
    /// Waiting for a decision.
    InReview,
    /// Approved, not released.
    Approved,
    /// Sent back to the author.
    Rejected,
    /// Released for production.
    Released,
}

/// Body of `recipe_version_submit_review`.
#[derive(Debug, Default, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct SubmitReviewBody {
    /// Members asked to review.
    pub reviewer_ids: Option<Vec<Uuid>>,
    /// Note to the reviewers.
    pub note: Option<String>,
}

/// Body of `recipe_version_approve`.
#[derive(Debug, Default, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ApproveBody {
    /// Note on the decision.
    pub note: Option<String>,
}

/// Body of `recipe_version_reject`.
#[derive(Debug, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct RejectBody {
    /// Reason, required.
    pub reason: String,
}

/// Body of `recipe_version_release`.
#[derive(Debug, Default, Deserialize, ToSchema)]
#[serde(deny_unknown_fields)]
pub struct ReleaseBody {
    /// Date from which the version is in use.
    pub effective_from: Option<chrono::NaiveDate>,
}

/// One entry of the review history.
#[derive(Debug, Serialize, ToSchema)]
pub struct ReviewEvent {
    /// State after the event.
    pub state: ReviewState,
    /// Member who acted.
    pub actor_id: Uuid,
    /// Note or reason.
    pub note: Option<String>,
    /// Time of the event.
    pub at: chrono::DateTime<chrono::Utc>,
}

/// Recipe version with its review state.
#[derive(Debug, Serialize, ToSchema)]
pub struct ReviewedVersion {
    /// The recipe version, as `recipe_version_get` returns it.
    #[schema(value_type = Object)]
    pub version: Value,
    /// Review state.
    pub review_state: ReviewState,
    /// Review history, oldest first.
    pub review_history: Vec<ReviewEvent>,
}

/// Longest note or reason of a review step, in characters (the `recipe_review_events` check).
const REVIEW_NOTE_MAX: usize = 2000;
/// Most reviewers in one submission.
const REVIEWERS_MAX: usize = 50;

/// One review step with its validated input.
enum ReviewAction {
    Submit(SubmitReviewBody),
    Approve(ApproveBody),
    Reject(RejectBody),
    Release(ReleaseBody),
}

impl ReviewAction {
    /// Permission of the step (K35: no second approver, the role permissions stay).
    fn permission(&self) -> &'static str {
        match self {
            Self::Submit(_) => WRITE_PERMISSION,
            Self::Approve(_) | Self::Reject(_) | Self::Release(_) => APPROVE_PERMISSION,
        }
    }

    /// The status the version must have before the step.
    fn required_status(&self) -> &'static str {
        match self {
            Self::Submit(_) => "draft",
            Self::Approve(_) | Self::Reject(_) => "in_review",
            Self::Release(_) => "approved",
        }
    }

    /// The status after the step.
    fn to_status(&self) -> &'static str {
        match self {
            Self::Submit(_) => "in_review",
            Self::Approve(_) => "approved",
            Self::Reject(_) => "rejected",
            Self::Release(_) => "released",
        }
    }

    /// The note of the history entry. A reject needs a reason that is not blank.
    fn note(&self) -> ApiResult<Option<String>> {
        let (field, raw, required) = match self {
            Self::Submit(b) => ("/note", b.note.as_deref(), false),
            Self::Approve(b) => ("/note", b.note.as_deref(), false),
            Self::Reject(b) => ("/reason", Some(b.reason.as_str()), true),
            Self::Release(_) => ("/note", None, false),
        };
        let note = raw.map(str::trim).filter(|n| !n.is_empty());
        match note {
            None if required => Err(issue(field, "required")),
            Some(n) if n.chars().count() > REVIEW_NOTE_MAX => Err(issue(field, "too_long")),
            _ => Ok(note.map(str::to_owned)),
        }
    }

    fn effective_from(&self) -> Option<chrono::NaiveDate> {
        match self {
            Self::Release(b) => b.effective_from,
            _ => None,
        }
    }
}

fn state_of(status: &str) -> ReviewState {
    match status {
        "in_review" => ReviewState::InReview,
        "approved" => ReviewState::Approved,
        "rejected" => ReviewState::Rejected,
        "released" => ReviewState::Released,
        _ => ReviewState::Draft,
    }
}

/// The version with its review state and history (oldest first).
async fn reviewed_version(tx: &mut PgConnection, id: Uuid) -> ApiResult<ReviewedVersion> {
    let version = version_json(tx, id).await?;
    let rows: Vec<(String, Uuid, Option<String>, DateTime<Utc>)> = sqlx::query_as(
        "SELECT state, actor_id, note, created_at FROM recipe_review_events \
         WHERE recipe_version_id = $1 ORDER BY created_at, id",
    )
    .bind(id)
    .fetch_all(&mut *tx)
    .await?;
    let review_state = state_of(text(&version, "status"));
    let review_history = rows
        .into_iter()
        .map(|(state, actor_id, note, at)| ReviewEvent {
            state: state_of(&state),
            actor_id,
            note,
            at,
        })
        .collect();
    Ok(ReviewedVersion {
        version,
        review_state,
        review_history,
    })
}

/// Checks that each reviewer is an active member of the workspace. The list is not stored:
/// K35 has no second approver, so a reviewer gets no task.
async fn check_reviewers(tx: &mut PgConnection, ids: &[Uuid]) -> ApiResult<()> {
    if ids.len() > REVIEWERS_MAX {
        return Err(issue("/reviewer_ids", "too_many_items"));
    }
    for (i, reviewer) in ids.iter().enumerate() {
        let found: Option<i32> = sqlx::query_scalar(
            "SELECT 1 FROM workspace_members \
             WHERE user_id = $1 AND status = 'active' AND deleted_at IS NULL",
        )
        .bind(reviewer)
        .fetch_optional(&mut *tx)
        .await?;
        if found.is_none() {
            return Err(issue(&format!("/reviewer_ids/{i}"), "not_found"));
        }
    }
    Ok(())
}

/// Runs one review step: checks the permission, `If-Match` and the current status, changes the
/// status, appends a `recipe_review_events` row and writes the audit and outbox events.
/// An invalid transition gives `409` (`/status` `invalid_transition`).
async fn review_transition(
    state: &AppState,
    ctx: &RequestContext,
    id: Uuid,
    headers: &HeaderMap,
    action: ReviewAction,
) -> ApiResult<Response> {
    ctx.require(action.permission())?;
    let ws = workspace(ctx)?;
    let user = ctx.identity.user_id;
    let note = action.note()?;
    let mut tx = ctx.begin(&state.db).await?;
    let (status, recipe_id, equipment_id): (String, Uuid, Option<Uuid>) = sqlx::query_as(
        "SELECT status, recipe_id, equipment_id FROM recipe_versions \
         WHERE id = $1 AND deleted_at IS NULL FOR UPDATE",
    )
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(not_found)?;
    let current = version_json(&mut tx, id).await?;
    let row_version = current["version"].as_i64().unwrap_or(0);
    check_if_match(Concurrency::Optimistic, headers, row_version, || {
        current.clone()
    })?;
    if status != action.required_status() {
        return Err(conflict("/status", "invalid_transition"));
    }
    recipe_row_lock(&mut tx, recipe_id).await?;
    match &action {
        ReviewAction::Submit(body) => {
            check_reviewers(&mut tx, body.reviewer_ids.as_deref().unwrap_or_default()).await?;
            if lines(&current, "fermentables").is_empty() {
                return Err(issue("/fermentables", "too_few_items"));
            }
            // The version is immutable after this step (guard of migration 0260), so the
            // equipment snapshot and the summary are stored now, as in `recipe_version_publish`.
            let mut v = current.clone();
            if let Some(eq) = equipment_id {
                v["equipment_snapshot"] = equipment_snapshot(&mut tx, eq).await?;
            }
            let (summary, _) =
                calculate_json(state, &mut tx, ctx, ws, &v, CalcTarget::RecipeVersion(id)).await?;
            let engine_version = summary["engine_version"]
                .as_str()
                .unwrap_or_default()
                .to_owned();
            sqlx::query(
                "UPDATE recipe_versions SET status = 'in_review', submitted_by = $2, \
                     submitted_at = now(), engine_version = $3, calculated_at = now(), \
                     calc_summary = $4, equipment_snapshot = $5, updated_by = $2 WHERE id = $1",
            )
            .bind(id)
            .bind(user)
            .bind(&engine_version)
            .bind(&summary)
            .bind(&v["equipment_snapshot"])
            .execute(&mut *tx)
            .await
            .map_err(constraint_error)?;
        }
        ReviewAction::Approve(_) => {
            sqlx::query(
                "UPDATE recipe_versions SET status = 'approved', approved_by = $2, \
                     approved_at = now(), updated_by = $2 WHERE id = $1",
            )
            .bind(id)
            .bind(user)
            .execute(&mut *tx)
            .await
            .map_err(constraint_error)?;
            sqlx::query(
                "UPDATE recipes SET approved_version_id = $2, draft_version_id = \
                     CASE WHEN draft_version_id = $2 THEN NULL ELSE draft_version_id END, \
                     updated_by = $3 WHERE id = $1",
            )
            .bind(recipe_id)
            .bind(id)
            .bind(user)
            .execute(&mut *tx)
            .await
            .map_err(constraint_error)?;
        }
        ReviewAction::Reject(_) | ReviewAction::Release(_) => {
            sqlx::query("UPDATE recipe_versions SET status = $2, updated_by = $3 WHERE id = $1")
                .bind(id)
                .bind(action.to_status())
                .bind(user)
                .execute(&mut *tx)
                .await
                .map_err(constraint_error)?;
            if matches!(action, ReviewAction::Reject(_)) {
                // A rejected version is immutable; the author starts a new draft from it.
                sqlx::query(
                    "UPDATE recipes SET draft_version_id = NULL, updated_by = $3 \
                     WHERE id = $1 AND draft_version_id = $2",
                )
                .bind(recipe_id)
                .bind(id)
                .bind(user)
                .execute(&mut *tx)
                .await
                .map_err(constraint_error)?;
            }
        }
    }
    let effective_from = action.effective_from();
    sqlx::query(
        "INSERT INTO recipe_review_events \
             (id, workspace_id, recipe_version_id, state, actor_id, note, effective_from) \
         VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(id)
    .bind(action.to_status())
    .bind(user)
    .bind(&note)
    .bind(effective_from)
    .execute(&mut *tx)
    .await
    .map_err(constraint_error)?;
    if !matches!(action, ReviewAction::Submit(_)) {
        // K35: the actor and the time of each decision go to the audit trail.
        db::append_audit(
            &mut tx,
            ws,
            &NewAuditEntry {
                actor_kind: ctx.identity.actor_kind,
                actor_id: Some(user),
                event: AuditEvent::RecipeApprove,
                record_kind: "recipe_version".to_owned(),
                record_id: Some(id),
                previous_value: Some(json!({"status": status})),
                new_value: Some(json!({
                    "recipe_id": recipe_id,
                    "number": current["number"],
                    "status": action.to_status(),
                    "effective_from": effective_from,
                })),
                reason: note.clone(),
            },
        )
        .await?;
    }
    recipe_event(
        &mut tx,
        ws,
        "recipe.review_changed",
        recipe_id,
        0,
        Some(json!({"version_id": id, "state": action.to_status()})),
    )
    .await?;
    let out = reviewed_version(&mut tx, id).await?;
    tx.commit().await?;
    let version = out.version["version"].as_i64().unwrap_or(1);
    let body = serde_json::to_value(&out).map_err(|_| ApiError::new(ErrorCode::Internal))?;
    Ok(concurrency::record_response(StatusCode::OK, version, &body))
}

macro_rules! review_op {
    ($name:ident, $path:literal, $body:ty, $summary:literal, $action:path) => {
        #[doc = $summary]
        /// TODO: state machine and storage (contract only). An invalid transition gives 409.
        // The doc line above is part of the published contract text (`summary`). The handler is
        // real (#1605, #1606); change the text with the next contract update.
        #[utoipa::path(
            post,
            path = concat!("/v1/workspaces/{workspace_id}/recipe-versions/{id}/", $path),
            tag = "recipes",
            operation_id = stringify!($name),
            params(
                ("workspace_id" = Uuid, Path, description = "Workspace"),
                ("id" = Uuid, Path, description = "Recipe version"),
                ("If-Match" = String, Header, description = "Version `ETag` of the version")
            ),
            request_body = $body,
            responses((status = 200, description = "The version with review state and history",
                body = ReviewedVersion,
                example = json!({"version": {"id": "0192f1c07a3b7000800000000000000e", "version": 3},
                    "review_state": "in_review",
                    "review_history": [{"state": "in_review",
                        "actor_id": "0192f1c07a3b7000800000000000000d", "note": "Please check hops",
                        "at": "2026-12-01T09:00:00Z"}]})))
        )]
        pub async fn $name(
            State(state): State<AppState>,
            ctx: RequestContext,
            Path((_ws, id)): Path<(Uuid, Uuid)>,
            headers: HeaderMap,
            ApiJson(body): ApiJson<$body>,
        ) -> ApiResult<Response> {
            review_transition(&state, &ctx, id, &headers, $action(body)).await
        }
    };
}

review_op!(
    recipe_version_submit_review,
    "submit-review",
    SubmitReviewBody,
    "Submits a draft for review (Business mode).",
    ReviewAction::Submit
);
review_op!(
    recipe_version_approve,
    "approve",
    ApproveBody,
    "Approves a version in review (Business mode).",
    ReviewAction::Approve
);
review_op!(
    recipe_version_reject,
    "reject",
    RejectBody,
    "Rejects a version in review with a reason (Business mode).",
    ReviewAction::Reject
);
review_op!(
    recipe_version_release,
    "release",
    ReleaseBody,
    "Releases an approved version (Business mode).",
    ReviewAction::Release
);

/// One version that waits for an approver (E20 approval box).
#[derive(Debug, Serialize, ToSchema)]
pub struct ReviewQueueItem {
    /// Recipe version.
    pub version_id: Uuid,
    /// Recipe of the version.
    pub recipe_id: Uuid,
    /// Name of the recipe.
    pub recipe_name: String,
    /// Version number.
    pub number: i32,
    /// `in_review` waits for approve or reject; `approved` waits for release.
    pub review_state: ReviewState,
    /// Member who sent the version to review. The owner rule hides member names.
    pub requested_by: Option<Uuid>,
    /// Time of the last review step.
    pub requested_at: DateTime<Utc>,
    /// Row version for `If-Match` of the next step.
    pub version: i64,
}

/// The approval box: versions in review and approved versions that wait for release.
#[derive(Debug, Serialize, ToSchema)]
pub struct ReviewQueue {
    /// Oldest request first.
    pub items: Vec<ReviewQueueItem>,
}

/// Most entries in the approval box.
const REVIEW_QUEUE_MAX: i64 = 200;

/// Lists the versions that wait for an approver (Business mode, E20): versions in review and
/// approved versions that are not released. Oldest request first, at most 200.
#[utoipa::path(
    get,
    path = "/v1/workspaces/{workspace_id}/recipe-reviews",
    tag = "recipes",
    operation_id = "recipe_review_queue",
    params(("workspace_id" = Uuid, Path, description = "Workspace")),
    responses((status = 200, description = "The approval box", body = ReviewQueue,
        example = json!({"items": [{"version_id": "0192f1c07a3b7000800000000000000e",
            "recipe_id": "0192f1c07a3b7000800000000000000c", "recipe_name": "Pale Ale",
            "number": 3, "review_state": "in_review",
            "requested_by": "0192f1c07a3b7000800000000000000d",
            "requested_at": "2026-12-01T09:00:00Z", "version": 4}]})))
)]
pub async fn recipe_review_queue(
    State(state): State<AppState>,
    ctx: RequestContext,
) -> ApiResult<Json<ReviewQueue>> {
    type Row = (
        Uuid,
        Uuid,
        String,
        i32,
        String,
        Option<Uuid>,
        DateTime<Utc>,
        i64,
    );
    ctx.require(APPROVE_PERMISSION)?;
    let mut tx = ctx.begin(&state.db).await?;
    let rows: Vec<Row> = sqlx::query_as(
        "SELECT v.id, v.recipe_id, r.name, v.number, v.status, v.submitted_by, \
             COALESCE((SELECT max(e.created_at) FROM recipe_review_events e \
                 WHERE e.recipe_version_id = v.id), v.submitted_at, v.updated_at) AS requested_at, \
             v.version \
         FROM recipe_versions v JOIN recipes r ON r.id = v.recipe_id \
         WHERE v.status IN ('in_review', 'approved') AND v.deleted_at IS NULL \
           AND r.deleted_at IS NULL \
         ORDER BY requested_at, v.id LIMIT $1",
    )
    .bind(REVIEW_QUEUE_MAX)
    .fetch_all(&mut *tx)
    .await?;
    tx.commit().await?;
    let items = rows
        .into_iter()
        .map(
            |(
                version_id,
                recipe_id,
                recipe_name,
                number,
                status,
                requested_by,
                requested_at,
                version,
            )| {
                ReviewQueueItem {
                    version_id,
                    recipe_id,
                    recipe_name,
                    number,
                    review_state: state_of(&status),
                    requested_by,
                    requested_at,
                    version,
                }
            },
        )
        .collect();
    Ok(Json(ReviewQueue { items }))
}

// --- routes -------------------------------------------------------------------------------

/// The recipe routes, wrapped with the sign-in and idempotency layers.
pub fn routes(state: &AppState) -> Router<AppState> {
    const WS: &str = "/v1/workspaces/{ws}";
    let creates = crate::idempotent(
        state,
        Router::new()
            .route(&format!("{WS}/recipes"), axum::routing::post(recipe_create))
            .route(
                &format!("{WS}/recipes/{{id}}/versions"),
                axum::routing::post(recipe_version_create),
            )
            .route(
                &format!("{WS}/recipe-versions/{{id}}/publish"),
                axum::routing::post(recipe_version_publish),
            ),
    );
    let others = Router::new()
        .route(&format!("{WS}/recipes"), get(recipe_list))
        .route(
            &format!("{WS}/ingredients/{{id}}/recipes"),
            get(ingredient_recipes),
        )
        .route(
            &format!("{WS}/recipes/{{id}}"),
            get(recipe_get).patch(recipe_update).delete(recipe_delete),
        )
        .route(
            &format!("{WS}/recipes/{{id}}/versions"),
            get(recipe_version_list),
        )
        .route(
            &format!("{WS}/recipe-versions/{{id}}"),
            get(recipe_version_get).patch(recipe_version_update),
        )
        .route(
            &format!("{WS}/recipe-versions/{{id}}/calculate"),
            axum::routing::post(recipe_version_calculate),
        )
        .route(
            &format!("{WS}/recipe-versions/{{id}}/calculation-explanation"),
            get(recipe_version_calculation_explain),
        )
        .route(&format!("{WS}/recipe-reviews"), get(recipe_review_queue))
        .route(
            &format!("{WS}/recipe-versions/{{id}}/submit-review"),
            axum::routing::post(recipe_version_submit_review),
        )
        .route(
            &format!("{WS}/recipe-versions/{{id}}/approve"),
            axum::routing::post(recipe_version_approve),
        )
        .route(
            &format!("{WS}/recipe-versions/{{id}}/reject"),
            axum::routing::post(recipe_version_reject),
        )
        .route(
            &format!("{WS}/recipe-versions/{{id}}/release"),
            axum::routing::post(recipe_version_release),
        )
        .route(
            &format!("{WS}/recipe-versions/{{id}}/scale"),
            axum::routing::post(recipe_version_scale),
        )
        .route(
            &format!("{WS}/recipe-versions/{{id}}/adjust"),
            axum::routing::post(recipe_version_adjust),
        )
        .route(
            &format!("{WS}/recipe-versions/{{id}}/compare/{{other_id}}"),
            get(recipe_version_compare),
        );
    crate::authenticated(state, creates.merge(others))
}

// --- registry entry ----------------------------------------------------------------------

/// Operation specs of this module (rows for `crate::openapi`).
mod spec {
    use crate::concurrency::Concurrency;
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        CalculationFailed, Conflict, Forbidden, IdempotencyInProgress, IdempotencyMismatch,
        Internal, MalformedRequest, NotFound, PayloadTooLarge, PreconditionRequired, RateLimited,
        Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired, ValidationFailed,
        VersionMismatch,
    };
    use crate::openapi::{OperationSpec, file_op};

    const LIST: &[ErrorCode] = &[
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
    const READ: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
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
    const PUBLISH: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        Conflict,
        IdempotencyInProgress,
        VersionMismatch,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        IdempotencyMismatch,
        CalculationFailed,
        PreconditionRequired,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];
    const CALC: &[ErrorCode] = &[
        MalformedRequest,
        Unauthenticated,
        Forbidden,
        NotFound,
        PayloadTooLarge,
        UnsupportedMediaType,
        ValidationFailed,
        CalculationFailed,
        RateLimited,
        UpgradeRequired,
        Internal,
        Unavailable,
    ];

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("recipe_list", Some("recipe.view"), None, LIST),
        file_op("ingredient_recipes", Some("recipe.view"), None, LIST),
        file_op(
            "recipe_create",
            Some("recipe.edit"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op("recipe_get", Some("recipe.view"), None, READ),
        file_op(
            "recipe_update",
            Some("recipe.edit"),
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op(
            "recipe_delete",
            Some("recipe.edit"),
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op("recipe_version_list", Some("recipe.view"), None, READ),
        file_op(
            "recipe_version_create",
            Some("recipe.edit"),
            Some(Concurrency::Append),
            CREATE,
        ),
        file_op("recipe_version_get", Some("recipe.view"), None, READ),
        file_op(
            "recipe_version_update",
            Some("recipe.edit"),
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op("recipe_version_calculate", Some("recipe.view"), None, CALC),
        file_op(
            "recipe_version_calculation_explain",
            Some("recipe.view"),
            None,
            CALC,
        ),
        file_op(
            "recipe_version_publish",
            Some("recipe.edit"),
            Some(Concurrency::Optimistic),
            PUBLISH,
        ),
        file_op("recipe_review_queue", Some("recipe.approve"), None, READ),
        file_op(
            "recipe_version_submit_review",
            Some("recipe.edit"),
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op(
            "recipe_version_approve",
            Some("recipe.approve"),
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op(
            "recipe_version_reject",
            Some("recipe.approve"),
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op(
            "recipe_version_release",
            Some("recipe.approve"),
            Some(Concurrency::Optimistic),
            UPDATE,
        ),
        file_op("recipe_version_scale", Some("recipe.view"), None, CALC),
        file_op("recipe_version_adjust", Some("recipe.view"), None, CALC),
        file_op("recipe_version_compare", Some("recipe.view"), None, READ),
    ];
}

/// `OpenAPI` fragment of this module; `crate::openapi` merges it.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        recipe_list,
        ingredient_recipes,
        recipe_create,
        recipe_get,
        recipe_update,
        recipe_delete,
        recipe_version_list,
        recipe_version_create,
        recipe_version_get,
        recipe_version_update,
        recipe_version_calculate,
        recipe_version_calculation_explain,
        recipe_version_publish,
        recipe_review_queue,
        recipe_version_submit_review,
        recipe_version_approve,
        recipe_version_reject,
        recipe_version_release,
        recipe_version_scale,
        recipe_version_adjust,
        recipe_version_compare
    ),
    components(schemas(
        ReviewState,
        SubmitReviewBody,
        ApproveBody,
        RejectBody,
        ReleaseBody,
        ReviewEvent,
        ReviewedVersion,
        ReviewQueueItem,
        ReviewQueue,
        Recipe,
        NewRecipe,
        RecipePatch,
        VersionInput,
        FermentableLine,
        HopLine,
        YeastLine,
        MiscLine,
        WaterAdditionLine,
        NewDraft,
        PublishBody,
        ScaleBody,
        AdjustTargetKind,
        AdjustBody,
        ExplainMetric,
        MetricExplanation,
        FormulaInputValue,
        RecipeScaleMode,
        CalculationExplanation
    ))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "recipes",
    routes,
    operations: spec::OPERATIONS,
    openapi: <ModuleDoc as utoipa::OpenApi>::openapi,
};
