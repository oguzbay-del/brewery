//! The tools (ADR-0015 rule 4): constant text, strict arguments and the calls of each one.
//! The tools of the trade modules are in [`super::trade`].
//! A tool never takes a derived number (OG, FG, IBU, colour, ABV, cost): the engine makes them.

use std::collections::BTreeSet;

use axum::http::StatusCode;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize, de::DeserializeOwned};
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use super::{
    dispatch::{Answer, Dispatcher, Operation},
    protocol::USER_TEXT_RULE,
    trade,
};
use crate::{auth::tokens::hex, context::Identity};

/// Largest page of a list tool.
pub(super) const MAX_PAGE: u32 = 50;
/// Page size when the agent gives none.
pub(super) const DEFAULT_PAGE: u32 = 20;

/// One tool.
#[derive(Debug)]
pub(crate) struct Tool {
    pub name: &'static str,
    pub(super) title: &'static str,
    pub(super) description: &'static str,
    /// The scope that the token needs.
    pub scope: &'static str,
    /// The product module.
    pub module: &'static str,
    /// The permission that the role needs.
    pub permission: &'static str,
    /// The tool writes records.
    pub write: bool,
    /// The only operations that the tool calls.
    pub(super) operations: &'static [&'static str],
}

macro_rules! tool {
    ($name:literal, $title:literal, $description:literal, $scope:literal, $module:literal,
     $permission:literal, $write:literal, [$($op:literal),+]) => {
        Tool {
            name: $name,
            title: $title,
            description: $description,
            scope: $scope,
            module: $module,
            permission: $permission,
            write: $write,
            operations: &[$($op),+],
        }
    };
}

pub(super) use tool;

/// The tools of recipes, batches and stock.
const TOOLS: &[Tool] = &[
    tool!(
        "search",
        "Search",
        "Searches recipes, batches, ingredients and stock lots. Only the result types that the granted scopes allow come back.",
        "recipes:read",
        "core",
        "recipe.view",
        false,
        ["search"]
    ),
    tool!(
        "list_recipes",
        "List recipes",
        "Lists recipes, one page at a time.",
        "recipes:read",
        "core",
        "recipe.view",
        false,
        ["recipe_list"]
    ),
    tool!(
        "get_recipe",
        "Get a recipe",
        "Reads one recipe and the list of its versions.",
        "recipes:read",
        "core",
        "recipe.view",
        false,
        ["recipe_get", "recipe_version_list"]
    ),
    tool!(
        "get_recipe_version",
        "Get a recipe version",
        "Reads one recipe version with its ingredient lines, its calculation summary and its `revision`.",
        "recipes:read",
        "core",
        "recipe.view",
        false,
        ["recipe_version_get"]
    ),
    tool!(
        "compare_recipe_versions",
        "Compare recipe versions",
        "Lists the differences of two recipe versions.",
        "recipes:read",
        "core",
        "recipe.view",
        false,
        ["recipe_version_compare"]
    ),
    tool!(
        "list_batches",
        "List batches",
        "Lists batches, one page at a time.",
        "batches:read",
        "core",
        "recipe.view",
        false,
        ["batch_list"]
    ),
    tool!(
        "get_batch",
        "Get a batch",
        "Reads one batch with its steps and its plan and actual summary.",
        "batches:read",
        "core",
        "recipe.view",
        false,
        ["batch_get", "batchstep_list", "batch_summary"]
    ),
    tool!(
        "get_fermentation_data",
        "Get fermentation data",
        "Lists the measurements of a batch in time order.",
        "batches:read",
        "core",
        "recipe.view",
        false,
        ["batch_get", "measurement_list"]
    ),
    tool!(
        "list_stock",
        "List stock",
        "Lists stock lots, one page at a time, and the total of each ingredient on the page.",
        "stock:read",
        "stock",
        "recipe.view",
        false,
        ["stock_lot_list", "stock_totals"]
    ),
    tool!(
        "get_shopping_list",
        "Get the shopping list",
        "Lists the shopping list, one page at a time.",
        "stock:read",
        "stock",
        "recipe.view",
        false,
        ["shopping_list"]
    ),
    tool!(
        "calculate_recipe",
        "Calculate a recipe",
        "Calculates a recipe version with the calculation engine. Saves nothing.",
        "calc",
        "core",
        "recipe.view",
        false,
        ["recipe_version_calculate"]
    ),
    tool!(
        "scale_recipe",
        "Scale a recipe",
        "Previews a recipe version at another batch volume or equipment. Give `factor` or `batch_volume_l` or `equipment_id`. Saves nothing.",
        "calc",
        "core",
        "recipe.view",
        false,
        ["recipe_version_scale"]
    ),
    tool!(
        "create_draft_recipe",
        "Create a draft",
        "Creates a draft. Give `name` for a new recipe, or `recipe_id` for a new draft version of a recipe. The engine calculates all derived values. It cannot publish or approve.",
        "recipes:draft",
        "core",
        "recipe.edit",
        true,
        ["recipe_create", "recipe_version_create"]
    ),
    tool!(
        "update_draft_version",
        "Update a draft version",
        "Changes a draft version. `revision` comes from get_recipe_version. The given values replace the stored ones, and a given list of lines replaces all lines of that kind.",
        "recipes:draft",
        "core",
        "recipe.edit",
        true,
        ["recipe_version_get", "recipe_version_update"]
    ),
    tool!(
        "add_measurement",
        "Add a measurement",
        "Adds one measured value to a batch. Values are in SI units.",
        "measurements:write",
        "core",
        "batch.record",
        true,
        ["measurement_create"]
    ),
    tool!(
        "add_to_shopping_list",
        "Add to the shopping list",
        "Give `recipe_version_id` to add what a recipe needs; open items of the same recipe version get the new amount, and items that the stock covers are removed. Or give `item_id` and `revision` (the `version` of the item) to tick an item or replace its amount.",
        "shopping:write",
        "stock",
        "stock.move",
        true,
        ["shopping_from_recipe", "shopping_update"]
    ),
];

/// Write tools that replace or remove stored values. MCP keeps `destructiveHint: false` for tools
/// that only add, and a client may skip the question to the user for those.
const REPLACES: &[&str] = &["update_draft_version", "add_to_shopping_list"];

/// Every tool, in the order of `tools/list`.
pub(crate) fn all() -> impl Iterator<Item = &'static Tool> {
    TOOLS.iter().chain(trade::TOOLS)
}

pub(crate) fn find(name: &str) -> Option<&'static Tool> {
    all().find(|t| t.name == name)
}

// --- schemas -----------------------------------------------------------------------------

pub(super) fn object(properties: Vec<(&str, Value)>, required: &[&str]) -> Value {
    let properties: Map<String, Value> = properties
        .into_iter()
        .map(|(k, v)| (k.to_owned(), v))
        .collect();
    json!({"type": "object", "properties": properties, "required": required,
           "additionalProperties": false})
}

pub(super) fn id() -> Value {
    json!({"type": "string", "format": "uuid"})
}

pub(super) fn text() -> Value {
    json!({"type": "string"})
}

pub(super) fn number() -> Value {
    json!({"type": "number"})
}

pub(super) fn integer() -> Value {
    json!({"type": "integer"})
}

pub(super) fn boolean() -> Value {
    json!({"type": "boolean"})
}

pub(super) fn one_of(values: &[&str]) -> Value {
    json!({"type": "string", "enum": values})
}

#[allow(clippy::needless_pass_by_value)] // as the other schema helpers
pub(super) fn array(items: Value) -> Value {
    json!({"type": "array", "items": items})
}

pub(super) fn paged(mut properties: Vec<(&'static str, Value)>) -> Vec<(&'static str, Value)> {
    properties.push((
        "limit",
        json!({"type": "integer", "minimum": 1, "maximum": MAX_PAGE, "default": DEFAULT_PAGE}),
    ));
    properties.push(("cursor", text()));
    properties
}

/// The editable fields of a draft. No target of a derived value is here.
#[allow(clippy::too_many_lines)] // one table
fn version_fields() -> Vec<(&'static str, Value)> {
    let line = |fields: Vec<(&str, Value)>, required: &[&str]| array(object(fields, required));
    vec![
        (
            "kind",
            one_of(&[
                "extract",
                "partial_mash",
                "all_grain",
                "cider",
                "mead",
                "wine",
                "seltzer",
            ]),
        ),
        ("style_id", id()),
        ("equipment_id", id()),
        ("batch_volume_l", number()),
        ("boil_volume_l", number()),
        ("boil_time_min", number()),
        ("efficiency_pct", number()),
        ("target_co2_vols", number()),
        ("change_note", text()),
        (
            "mash_snapshot",
            object(
                vec![
                    ("biab", boolean()),
                    (
                        "steps",
                        line(
                            vec![
                                ("kind", text()),
                                ("temp_c", number()),
                                ("infusion_l", number()),
                                ("time_min", number()),
                            ],
                            &[],
                        ),
                    ),
                ],
                &[],
            ),
        ),
        (
            "fermentation_snapshot",
            object(
                vec![(
                    "steps",
                    line(
                        vec![("name", text()), ("days", number()), ("temp_c", number())],
                        &[],
                    ),
                )],
                &[],
            ),
        ),
        (
            "fermentables",
            line(
                vec![
                    ("id", id()),
                    ("ingredient_id", id()),
                    ("name", text()),
                    ("amount_kg", number()),
                    ("usage", text()),
                    ("grain_type", text()),
                    ("yield_pct", number()),
                    ("color_srm", number()),
                    ("not_fermentable", boolean()),
                    ("late_extract_min", number()),
                    ("max_in_batch_pct", number()),
                    ("ibu_l_per_kg", number()),
                ],
                &["amount_kg"],
            ),
        ),
        (
            "hops",
            line(
                vec![
                    ("id", id()),
                    ("ingredient_id", id()),
                    ("name", text()),
                    ("amount_kg", number()),
                    ("alpha_pct", number()),
                    ("form", text()),
                    ("usage", text()),
                    ("time_min", number()),
                    ("whirlpool_temp_c", number()),
                ],
                &["amount_kg"],
            ),
        ),
        (
            "yeasts",
            line(
                vec![
                    ("id", id()),
                    ("ingredient_id", id()),
                    ("name", text()),
                    ("form", text()),
                    ("min_attenuation_pct", number()),
                    ("max_attenuation_pct", number()),
                    ("tolerance_abv_pct", number()),
                    ("add_to_secondary", boolean()),
                    ("total_cells_billion", number()),
                    ("viable_cells_billion", number()),
                    ("packs", number()),
                    ("viability_pct", number()),
                    ("use_packages", boolean()),
                    ("amount_kg", number()),
                    ("cells_per_ml_billion", number()),
                    ("dry_pitch_rate_g_per_hl", number()),
                ],
                &[],
            ),
        ),
        (
            "miscs",
            line(
                vec![
                    ("id", id()),
                    ("ingredient_id", id()),
                    ("name", text()),
                    ("amount", number()),
                    ("is_liquid", boolean()),
                    ("usage", text()),
                    ("time_min", number()),
                ],
                &["amount"],
            ),
        ),
        (
            "water_additions",
            line(
                vec![
                    ("id", id()),
                    ("agent", text()),
                    ("stage", text()),
                    ("amount_kg", number()),
                    ("concentration_pct", number()),
                ],
                &["agent", "amount_kg"],
            ),
        ),
    ]
}

#[allow(clippy::too_many_lines)] // one table
fn input_schema(name: &str) -> Value {
    match name {
        "search" => object(
            vec![
                ("q", text()),
                (
                    "types",
                    array(one_of(&["recipe", "batch", "ingredient", "stock"])),
                ),
                (
                    "limit",
                    json!({"type": "integer", "minimum": 1, "maximum": MAX_PAGE}),
                ),
            ],
            &["q"],
        ),
        "list_recipes" => object(
            paged(vec![
                ("q", text()),
                ("folder_id", id()),
                ("tag_id", id()),
                ("favorite", boolean()),
                ("kind", text()),
                ("sort", one_of(&["name", "-name"])),
            ]),
            &[],
        ),
        "get_recipe" => object(vec![("recipe_id", id())], &["recipe_id"]),
        "get_recipe_version" | "calculate_recipe" => {
            object(vec![("version_id", id())], &["version_id"])
        }
        "compare_recipe_versions" => object(
            vec![("version_id", id()), ("other_version_id", id())],
            &["version_id", "other_version_id"],
        ),
        "list_batches" => object(
            paged(vec![("stage", text()), ("q", text()), ("recipe_id", id())]),
            &[],
        ),
        "get_batch" => object(vec![("batch_id", id())], &["batch_id"]),
        "get_fermentation_data" => object(
            paged(vec![
                ("batch_id", id()),
                ("kind", text()),
                ("from", json!({"type": "string", "format": "date-time"})),
                ("to", json!({"type": "string", "format": "date-time"})),
                ("sort", one_of(&["measured_at", "-measured_at"])),
            ]),
            &["batch_id"],
        ),
        "list_stock" => object(
            paged(vec![
                ("ingredient_id", id()),
                ("q", text()),
                ("negative", boolean()),
            ]),
            &[],
        ),
        "get_shopping_list" => object(paged(vec![("checked", boolean())]), &[]),
        "scale_recipe" => object(
            vec![
                ("version_id", id()),
                ("factor", number()),
                ("batch_volume_l", number()),
                ("equipment_id", id()),
                ("mode", one_of(&["target", "ratio"])),
            ],
            &["version_id"],
        ),
        "create_draft_recipe" => {
            let mut fields = version_fields();
            fields.retain(|(k, _)| *k != "change_note");
            object(
                vec![
                    ("name", text()),
                    ("notes", text()),
                    ("folder_id", id()),
                    ("version", object(fields, &[])),
                    ("recipe_id", id()),
                    ("from_version_id", id()),
                    ("change_note", text()),
                ],
                &[],
            )
        }
        "update_draft_version" => object(
            vec![
                ("version_id", id()),
                ("revision", integer()),
                ("changes", object(version_fields(), &[])),
            ],
            &["version_id", "revision", "changes"],
        ),
        "add_measurement" => object(
            vec![
                ("batch_id", id()),
                (
                    "kind",
                    one_of(&["sg", "temp_c", "ph", "pressure_bar", "volume_l", "abv_pct"]),
                ),
                ("value", number()),
                (
                    "measured_at",
                    json!({"type": "string", "format": "date-time"}),
                ),
            ],
            &["batch_id", "kind", "value", "measured_at"],
        ),
        "add_to_shopping_list" => object(
            vec![
                ("recipe_version_id", id()),
                ("batch_volume_l", number()),
                ("subtract_stock", boolean()),
                ("item_id", id()),
                ("revision", integer()),
                ("checked", boolean()),
                ("quantity", number()),
            ],
            &[],
        ),
        _ => trade::input_schema(name).unwrap_or_else(|| object(vec![], &[])),
    }
}

/// The `tools/list` entry.
pub(crate) fn descriptor(tool: &Tool) -> Value {
    let mut annotations = json!({"readOnlyHint": !tool.write, "openWorldHint": false});
    if tool.write {
        annotations["destructiveHint"] = json!(REPLACES.contains(&tool.name));
    }
    json!({
        "name": tool.name,
        "title": tool.title,
        "description": format!("{} {USER_TEXT_RULE}", tool.description),
        "inputSchema": input_schema(tool.name),
        "annotations": annotations,
    })
}

// --- errors ------------------------------------------------------------------------------

/// Why a tool has no result.
#[derive(Debug)]
pub(crate) struct ToolError {
    pub status: u16,
    pub code: String,
    errors: Vec<(String, String)>,
    retry_after: Option<u64>,
    advice: Option<&'static str>,
}

impl ToolError {
    pub(crate) fn new(status: StatusCode, code: &str) -> Self {
        Self {
            status: status.as_u16(),
            code: code.to_owned(),
            errors: Vec::new(),
            retry_after: None,
            advice: None,
        }
    }

    fn field(mut self, field: &str, code: &str) -> Self {
        self.errors.push((field.to_owned(), code.to_owned()));
        self
    }

    pub(crate) const fn retry_after(mut self, secs: Option<u64>) -> Self {
        self.retry_after = secs;
        self
    }

    pub(crate) const fn advice(mut self, advice: &'static str) -> Self {
        self.advice = Some(advice);
        self
    }

    pub(super) fn invalid(field: &str, code: &str) -> Self {
        Self::new(StatusCode::UNPROCESSABLE_ENTITY, "validation_failed").field(field, code)
    }

    /// The problem of a `/v1` answer: codes and field pointers only. The current record of a
    /// `412` holds user text and is left out.
    fn from_answer(answer: &Answer) -> Self {
        let code = answer.body["code"].as_str().unwrap_or("internal");
        let mut error = Self::new(answer.status, code).retry_after(answer.retry_after);
        for issue in answer.body["errors"].as_array().into_iter().flatten() {
            error = error.field(
                &safe_pointer(issue["field"].as_str().unwrap_or_default()),
                &safe_pointer(issue["code"].as_str().unwrap_or_default()),
            );
        }
        error
    }

    /// `structuredContent` of the tool result.
    pub(crate) fn content(&self) -> Value {
        let mut error = json!({"code": self.code, "status": self.status});
        if !self.errors.is_empty() {
            error["errors"] = self
                .errors
                .iter()
                .map(|(field, code)| json!({"field": field, "code": code}))
                .collect();
        }
        if let Some(secs) = self.retry_after {
            error["retry_after"] = json!(secs);
        }
        if let Some(advice) = self.advice {
            error["advice"] = json!(advice);
        }
        json!({"error": error})
    }
}

pub(super) fn safe_pointer(raw: &str) -> String {
    raw.chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '/'))
        .take(60)
        .collect()
}

// --- arguments ---------------------------------------------------------------------------

macro_rules! args {
    ($(struct $name:ident { $($(#[$m:meta])* $field:ident: $ty:ty),* $(,)? })*) => {$(
        #[derive(Debug, Deserialize, Serialize)]
        #[serde(deny_unknown_fields)]
        #[allow(clippy::struct_field_names)] // names of `/v1`
        struct $name { $($(#[$m])* $field: $ty),* }
    )*};
}

args! {
    struct SearchArgs { q: String, types: Option<Vec<String>>, limit: Option<u32> }
    struct RecipeListArgs {
        q: Option<String>, folder_id: Option<Uuid>, tag_id: Option<Uuid>,
        favorite: Option<bool>, kind: Option<String>, sort: Option<String>,
        limit: Option<u32>, cursor: Option<String>,
    }
    struct RecipeArgs { recipe_id: Uuid }
    struct VersionArgs { version_id: Uuid }
    struct CompareArgs { version_id: Uuid, other_version_id: Uuid }
    struct BatchListArgs {
        stage: Option<String>, q: Option<String>, recipe_id: Option<Uuid>,
        limit: Option<u32>, cursor: Option<String>,
    }
    struct BatchArgs { batch_id: Uuid }
    struct DataArgs {
        batch_id: Uuid, kind: Option<String>, from: Option<DateTime<Utc>>,
        to: Option<DateTime<Utc>>, sort: Option<String>, limit: Option<u32>,
        cursor: Option<String>,
    }
    struct StockArgs {
        ingredient_id: Option<Uuid>, q: Option<String>, negative: Option<bool>,
        limit: Option<u32>, cursor: Option<String>,
    }
    struct ShoppingListArgs { checked: Option<bool>, limit: Option<u32>, cursor: Option<String> }
    struct ScaleArgs {
        version_id: Uuid, factor: Option<f64>, batch_volume_l: Option<f64>,
        equipment_id: Option<Uuid>, mode: Option<String>,
    }
    struct CreateArgs {
        name: Option<String>, notes: Option<String>, folder_id: Option<Uuid>,
        version: Option<DraftFields>, recipe_id: Option<Uuid>,
        from_version_id: Option<Uuid>, change_note: Option<String>,
    }
    struct UpdateArgs { version_id: Uuid, revision: i64, changes: DraftFields }
    struct MeasurementArgs {
        batch_id: Uuid, kind: String, value: f64, measured_at: DateTime<Utc>,
    }
    struct ShoppingArgs {
        recipe_version_id: Option<Uuid>, batch_volume_l: Option<f64>,
        subtract_stock: Option<bool>, item_id: Option<Uuid>, revision: Option<i64>,
        checked: Option<bool>, quantity: Option<f64>,
    }
    struct DraftFields {
        kind: Option<String>, style_id: Option<Uuid>, equipment_id: Option<Uuid>,
        batch_volume_l: Option<f64>, boil_volume_l: Option<f64>, boil_time_min: Option<f64>,
        efficiency_pct: Option<f64>, target_co2_vols: Option<f64>,
        change_note: Option<String>, mash_snapshot: Option<Mash>,
        fermentation_snapshot: Option<Fermentation>, fermentables: Option<Vec<Fermentable>>,
        hops: Option<Vec<Hop>>, yeasts: Option<Vec<Yeast>>, miscs: Option<Vec<Misc>>,
        water_additions: Option<Vec<WaterAddition>>,
    }
    struct Mash { biab: Option<bool>, steps: Option<Vec<MashStep>> }
    struct MashStep {
        kind: Option<String>, temp_c: Option<f64>, infusion_l: Option<f64>,
        time_min: Option<f64>,
    }
    struct Fermentation { steps: Option<Vec<FermentationStep>> }
    struct FermentationStep { name: Option<String>, days: Option<f64>, temp_c: Option<f64> }
    struct Fermentable {
        id: Option<Uuid>, ingredient_id: Option<Uuid>, name: Option<String>, amount_kg: f64,
        usage: Option<String>, grain_type: Option<String>, yield_pct: Option<f64>,
        color_srm: Option<f64>, not_fermentable: Option<bool>, late_extract_min: Option<f64>,
        max_in_batch_pct: Option<f64>, ibu_l_per_kg: Option<f64>,
    }
    struct Hop {
        id: Option<Uuid>, ingredient_id: Option<Uuid>, name: Option<String>, amount_kg: f64,
        alpha_pct: Option<f64>, form: Option<String>, usage: Option<String>,
        time_min: Option<f64>, whirlpool_temp_c: Option<f64>,
    }
    struct Yeast {
        id: Option<Uuid>, ingredient_id: Option<Uuid>, name: Option<String>,
        form: Option<String>, min_attenuation_pct: Option<f64>,
        max_attenuation_pct: Option<f64>, tolerance_abv_pct: Option<f64>,
        add_to_secondary: Option<bool>, total_cells_billion: Option<f64>,
        viable_cells_billion: Option<f64>, packs: Option<f64>, viability_pct: Option<f64>,
        use_packages: Option<bool>, amount_kg: Option<f64>,
        cells_per_ml_billion: Option<f64>, dry_pitch_rate_g_per_hl: Option<f64>,
    }
    struct Misc {
        id: Option<Uuid>, ingredient_id: Option<Uuid>, name: Option<String>, amount: f64,
        is_liquid: Option<bool>, usage: Option<String>, time_min: Option<f64>,
    }
    struct WaterAddition {
        id: Option<Uuid>, agent: String, stage: Option<String>, amount_kg: f64,
        concentration_pct: Option<f64>,
    }
}

fn parse<T: DeserializeOwned>(args: &Value) -> Result<T, ToolError> {
    serde_json::from_value(args.clone()).map_err(|e| {
        // Only the name of a field goes back, never a value.
        let message = e.to_string();
        let name = message
            .split('`')
            .nth(1)
            .map(safe_pointer)
            .unwrap_or_default();
        let code = if message.starts_with("unknown field") {
            "unknown_field"
        } else if message.starts_with("missing field") {
            "required"
        } else {
            return ToolError::invalid("/", "invalid_value");
        };
        ToolError::invalid(&format!("/{name}"), code)
    })
}

/// A request body without the members that the agent left out.
pub(super) fn compact<T: Serialize>(value: &T) -> Value {
    fn strip(value: &mut Value) {
        match value {
            Value::Object(map) => {
                map.retain(|_, v| !v.is_null());
                map.values_mut().for_each(strip);
            }
            Value::Array(items) => items.iter_mut().for_each(strip),
            _ => {}
        }
    }
    let mut value = serde_json::to_value(value).unwrap_or_default();
    strip(&mut value);
    value
}

fn pairs(values: Vec<(&'static str, Option<String>)>) -> Vec<(&'static str, String)> {
    values
        .into_iter()
        .filter_map(|(k, v)| Some((k, v?)))
        .collect()
}

fn page(
    limit: Option<u32>,
    cursor: Option<String>,
    mut values: Vec<(&'static str, Option<String>)>,
) -> Vec<(&'static str, String)> {
    let limit = limit.unwrap_or(DEFAULT_PAGE).clamp(1, MAX_PAGE);
    values.push(("limit", Some(limit.to_string())));
    values.push(("cursor", cursor));
    pairs(values)
}

pub(super) fn read(id: &'static str, path: &[Uuid]) -> Operation {
    Operation {
        id,
        path: path.to_vec(),
        ..Operation::default()
    }
}

/// Keeps the totals of the ingredients on this page: `/v1` gives the totals of all stock, which
/// can be larger than one answer.
fn keep_listed(totals: &mut Value, lots: &Value) {
    let listed: BTreeSet<&str> = lots["items"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|lot| lot["ingredient_id"].as_str())
        .collect();
    for key in ["items", "warnings"] {
        if let Some(rows) = totals[key].as_array_mut() {
            rows.retain(|row| {
                row["ingredient_id"]
                    .as_str()
                    .is_some_and(|id| listed.contains(id))
            });
        }
    }
}

/// What a shopping list answer keeps of an item without the scope `stock:read`.
const ITEM_IDS: &[&str] = &["id", "version"];

/// The members `keys` of a record.
pub(super) fn pick(record: &Value, keys: &[&str]) -> Value {
    keys.iter()
        .filter_map(|k| Some(((*k).to_owned(), record.get(k)?.clone())))
        .collect::<Map<String, Value>>()
        .into()
}

/// The answer of `shopping_from_recipe` without stock amounts and names.
fn shopping_ids(result: &Value) -> Value {
    let count = |key: &str| result[key].as_array().map_or(0, Vec::len);
    let items: Vec<Value> = result["items"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|item| pick(item, ITEM_IDS))
        .collect();
    json!({"items": items, "covered_count": count("covered"),
           "unlinked_count": count("unlinked")})
}

// --- calls -------------------------------------------------------------------------------

/// One tool call.
pub(crate) struct Call<'a> {
    pub dispatcher: &'a Dispatcher,
    pub identity: &'a Identity,
    pub tool: &'static Tool,
    /// JSON-RPC id of the request (part of the idempotency key).
    pub rpc_id: &'a Value,
    pub args: Value,
}

impl Call<'_> {
    /// SHA-256 of grant, JSON-RPC id, tool, arguments and step: the same call gives the same
    /// key, so it makes no second record.
    pub(super) fn digest(&self, step: &str) -> [u8; 32] {
        let grant = self.identity.oauth.as_ref().map(|b| b.grant_id);
        let parts = json!([grant, self.rpc_id, self.tool.name, self.args, step]);
        Sha256::digest(parts.to_string().as_bytes()).into()
    }

    async fn answer(&self, op: Operation) -> Result<Answer, ToolError> {
        debug_assert!(self.tool.operations.contains(&op.id), "{}", op.id);
        let forbidden = || ToolError::new(StatusCode::FORBIDDEN, "forbidden");
        if !self.tool.operations.contains(&op.id) {
            return Err(forbidden());
        }
        let answer = self
            .dispatcher
            .call(self.identity, op)
            .await
            .ok_or_else(forbidden)?;
        if answer.status.is_success() {
            Ok(answer)
        } else {
            Err(ToolError::from_answer(&answer))
        }
    }

    pub(super) async fn body(&self, op: Operation) -> Result<Value, ToolError> {
        Ok(self.answer(op).await?.body)
    }

    pub(super) async fn query(
        &self,
        id: &'static str,
        path: &[Uuid],
        query: Vec<(&'static str, String)>,
    ) -> Result<Value, ToolError> {
        self.body(Operation {
            query,
            ..read(id, path)
        })
        .await
    }

    /// A version with the `revision` that a later change needs.
    fn version(answer: &Answer) -> Value {
        json!({"revision": answer.etag, "version": answer.body})
    }

    pub(super) fn has_scope(&self, scope: &str) -> bool {
        self.identity
            .oauth
            .as_ref()
            .is_some_and(|b| b.scopes.contains(scope))
    }

    /// The answer of a write to a version. A write scope does not include the read scope
    /// (ADR-0015 rule 4): without it, the answer has only what a next change needs.
    fn written_version(&self, answer: &Answer) -> Value {
        if self.has_scope("recipes:read") {
            return Self::version(answer);
        }
        let version = pick(&answer.body, &["id", "recipe_id", "number", "status"]);
        json!({"revision": answer.etag, "version": version})
    }

    /// Runs the tool.
    pub(crate) async fn run(&self) -> Result<Value, ToolError> {
        if trade::TOOLS.iter().any(|t| t.name == self.tool.name) {
            self.trade().await
        } else if self.tool.write {
            self.write().await
        } else {
            self.read().await
        }
    }

    #[allow(clippy::too_many_lines)] // one table
    async fn read(&self) -> Result<Value, ToolError> {
        let args = &self.args;
        match self.tool.name {
            "search" => {
                let a: SearchArgs = parse(args)?;
                let query = pairs(vec![
                    ("q", Some(a.q)),
                    ("types", a.types.map(|t| t.join(","))),
                    (
                        "limit",
                        Some(
                            a.limit
                                .unwrap_or(DEFAULT_PAGE)
                                .clamp(1, MAX_PAGE)
                                .to_string(),
                        ),
                    ),
                ]);
                self.query("search", &[], query).await
            }
            "list_recipes" => {
                let a: RecipeListArgs = parse(args)?;
                let query = page(
                    a.limit,
                    a.cursor,
                    vec![
                        ("q", a.q),
                        ("folder_id", a.folder_id.map(|v| v.to_string())),
                        ("tag_id", a.tag_id.map(|v| v.to_string())),
                        ("favorite", a.favorite.map(|v| v.to_string())),
                        ("kind", a.kind),
                        ("sort", a.sort),
                    ],
                );
                self.query("recipe_list", &[], query).await
            }
            "get_recipe" => {
                let a: RecipeArgs = parse(args)?;
                let recipe = self.body(read("recipe_get", &[a.recipe_id])).await?;
                let versions = self
                    .body(read("recipe_version_list", &[a.recipe_id]))
                    .await?;
                Ok(json!({"recipe": recipe, "versions": versions}))
            }
            "get_recipe_version" => {
                let a: VersionArgs = parse(args)?;
                let answer = self
                    .answer(read("recipe_version_get", &[a.version_id]))
                    .await?;
                Ok(Self::version(&answer))
            }
            "compare_recipe_versions" => {
                let a: CompareArgs = parse(args)?;
                let path = [a.version_id, a.other_version_id];
                self.body(read("recipe_version_compare", &path)).await
            }
            "list_batches" => {
                let a: BatchListArgs = parse(args)?;
                let query = page(
                    a.limit,
                    a.cursor,
                    vec![
                        ("stage", a.stage),
                        ("q", a.q),
                        ("recipe_id", a.recipe_id.map(|v| v.to_string())),
                    ],
                );
                self.query("batch_list", &[], query).await
            }
            "get_batch" => {
                let a: BatchArgs = parse(args)?;
                let batch = self.body(read("batch_get", &[a.batch_id])).await?;
                let steps = self.body(read("batchstep_list", &[a.batch_id])).await?;
                let summary = self.body(read("batch_summary", &[a.batch_id])).await?;
                Ok(json!({"batch": batch, "steps": steps, "summary": summary}))
            }
            "get_fermentation_data" => {
                let a: DataArgs = parse(args)?;
                // The list alone gives an empty page for a batch of another workspace.
                self.body(read("batch_get", &[a.batch_id])).await?;
                let query = page(
                    a.limit,
                    a.cursor,
                    vec![
                        ("kind", a.kind),
                        ("from", a.from.map(|v| v.to_rfc3339())),
                        ("to", a.to.map(|v| v.to_rfc3339())),
                        ("sort", a.sort),
                    ],
                );
                self.query("measurement_list", &[a.batch_id], query).await
            }
            "list_stock" => {
                let a: StockArgs = parse(args)?;
                let query = page(
                    a.limit,
                    a.cursor,
                    vec![
                        ("ingredient_id", a.ingredient_id.map(|v| v.to_string())),
                        ("q", a.q),
                        ("negative", a.negative.map(|v| v.to_string())),
                    ],
                );
                let lots = self.query("stock_lot_list", &[], query).await?;
                let mut totals = self.body(read("stock_totals", &[])).await?;
                keep_listed(&mut totals, &lots);
                Ok(json!({"lots": lots, "totals": totals}))
            }
            "get_shopping_list" => {
                let a: ShoppingListArgs = parse(args)?;
                let query = page(
                    a.limit,
                    a.cursor,
                    vec![("checked", a.checked.map(|v| v.to_string()))],
                );
                self.query("shopping_list", &[], query).await
            }
            "calculate_recipe" => {
                let a: VersionArgs = parse(args)?;
                self.body(read("recipe_version_calculate", &[a.version_id]))
                    .await
            }
            "scale_recipe" => {
                let a: ScaleArgs = parse(args)?;
                let mut body = compact(&a);
                if let Some(map) = body.as_object_mut() {
                    map.remove("version_id");
                }
                self.body(Operation {
                    body: Some(body),
                    ..read("recipe_version_scale", &[a.version_id])
                })
                .await
            }
            _ => Err(ToolError::new(StatusCode::NOT_FOUND, "not_found")),
        }
    }

    async fn write(&self) -> Result<Value, ToolError> {
        let args = &self.args;
        match self.tool.name {
            "create_draft_recipe" => self.create_draft(parse(args)?).await,
            "update_draft_version" => {
                let a: UpdateArgs = parse(args)?;
                // `/v1` refuses a version that is not a draft. A token that can read the
                // version gets the refusal before the write as well.
                if self.has_scope("recipes:read") {
                    let current = self
                        .body(read("recipe_version_get", &[a.version_id]))
                        .await?;
                    if current["status"] != "draft" {
                        return Err(ToolError::new(StatusCode::CONFLICT, "conflict")
                            .field("/status", "version_immutable"));
                    }
                }
                let answer = self
                    .answer(Operation {
                        body: Some(compact(&a.changes)),
                        if_match: Some(a.revision),
                        ..read("recipe_version_update", &[a.version_id])
                    })
                    .await?;
                Ok(self.written_version(&answer))
            }
            "add_measurement" => {
                let a: MeasurementArgs = parse(args)?;
                // The client id of the measurement comes from the call, so `/v1` stores a
                // repeated call once.
                let mut bytes = [0_u8; 16];
                bytes.copy_from_slice(&self.digest("measurement")[..16]);
                bytes[6] = (bytes[6] & 0x0f) | 0x80;
                bytes[8] = (bytes[8] & 0x3f) | 0x80;
                let item = json!({"id": Uuid::from_bytes(bytes), "kind": a.kind,
                    "value": a.value, "measured_at": a.measured_at});
                self.body(Operation {
                    body: Some(json!({"items": [item]})),
                    ..read("measurement_create", &[a.batch_id])
                })
                .await
            }
            "add_to_shopping_list" => self.shop(parse(args)?).await,
            _ => Err(ToolError::new(StatusCode::NOT_FOUND, "not_found")),
        }
    }

    async fn create_draft(&self, a: CreateArgs) -> Result<Value, ToolError> {
        if let Some(recipe_id) = a.recipe_id {
            if a.name.is_some() || a.notes.is_some() || a.folder_id.is_some() || a.version.is_some()
            {
                return Err(ToolError::invalid("/recipe_id", "not_with_a_new_recipe"));
            }
            let body = compact(&json!({"from_version_id": a.from_version_id,
                "change_note": a.change_note}));
            let answer = self
                .answer(Operation {
                    body: Some(body),
                    idempotency_key: Some(hex(&self.digest("version"))),
                    ..read("recipe_version_create", &[recipe_id])
                })
                .await?;
            return Ok(self.written_version(&answer));
        }
        let Some(name) = a.name else {
            return Err(ToolError::invalid("/name", "required"));
        };
        if a.from_version_id.is_some() || a.change_note.is_some() {
            return Err(ToolError::invalid("/recipe_id", "required"));
        }
        let mut body = compact(&json!({"name": name, "notes": a.notes,
            "folder_id": a.folder_id}));
        if let Some(version) = &a.version {
            body["version"] = compact(version);
        }
        let recipe = self
            .body(Operation {
                body: Some(body),
                idempotency_key: Some(hex(&self.digest("recipe"))),
                ..read("recipe_create", &[])
            })
            .await?;
        Ok(json!({"recipe": recipe}))
    }

    async fn shop(&self, a: ShoppingArgs) -> Result<Value, ToolError> {
        let change = a.item_id.is_some()
            || a.revision.is_some()
            || a.checked.is_some()
            || a.quantity.is_some();
        match (a.recipe_version_id, a.item_id) {
            (Some(version), None) if !change => {
                let body = compact(&json!({"recipe_version_id": version,
                    "batch_volume_l": a.batch_volume_l, "subtract_stock": a.subtract_stock}));
                let result = self
                    .body(Operation {
                        body: Some(body),
                        idempotency_key: Some(hex(&self.digest("shopping"))),
                        ..read("shopping_from_recipe", &[])
                    })
                    .await?;
                Ok(if self.has_scope("stock:read") {
                    result
                } else {
                    shopping_ids(&result)
                })
            }
            (None, Some(item)) if a.batch_volume_l.is_none() && a.subtract_stock.is_none() => {
                let Some(revision) = a.revision else {
                    return Err(ToolError::invalid("/revision", "required"));
                };
                let body = compact(&json!({"checked": a.checked, "quantity": a.quantity}));
                let item = self
                    .body(Operation {
                        body: Some(body),
                        if_match: Some(revision),
                        ..read("shopping_update", &[item])
                    })
                    .await?;
                Ok(if self.has_scope("stock:read") {
                    json!({"item": item})
                } else {
                    json!({"item": pick(&item, ITEM_IDS)})
                })
            }
            _ => Err(ToolError::invalid(
                "/",
                "exactly_one_of_recipe_version_id_or_item_id",
            )),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::oauth::scopes;

    #[test]
    fn each_tool_uses_only_listed_operations_with_a_matching_scope() {
        assert_eq!(all().count(), 34);
        for tool in all() {
            let info = scopes::info(tool.scope).unwrap();
            assert_eq!(info.write, tool.write, "{}", tool.name);
            assert!(info.permissions.contains(&tool.permission), "{}", tool.name);
            for op in tool.operations {
                let needed = scopes::scope_of_operation(op).expect(op);
                // A write tool may read first; a read tool never writes.
                let write = scopes::info(needed).unwrap().write;
                assert!(tool.write || !write, "{}: {op}", tool.name);
            }
            assert_eq!(input_schema(tool.name)["additionalProperties"], false);
            assert!(
                !input_schema(tool.name)["properties"]
                    .as_object()
                    .unwrap()
                    .is_empty()
            );
        }
    }

    #[test]
    fn only_a_tool_that_adds_and_never_replaces_says_it_is_not_destructive() {
        for tool in all() {
            let hints = &descriptor(tool)["annotations"];
            let expected = match tool.name {
                "update_draft_version" | "add_to_shopping_list" => json!(true),
                _ if tool.write => json!(false),
                _ => Value::Null,
            };
            assert_eq!(hints["destructiveHint"], expected, "{}", tool.name);
            assert_eq!(hints["readOnlyHint"], !tool.write, "{}", tool.name);
        }
    }

    #[test]
    fn stock_totals_are_only_for_the_listed_lots() {
        let lots = json!({"items": [{"ingredient_id": "a"}, {"ingredient_id": "a"}]});
        let mut totals = json!({
            "items": [{"ingredient_id": "a", "unit": "kg"}, {"ingredient_id": "b"}],
            "warnings": [{"ingredient_id": "b"}],
        });
        keep_listed(&mut totals, &lots);
        assert_eq!(
            totals,
            json!({"items": [{"ingredient_id": "a", "unit": "kg"}], "warnings": []})
        );
    }

    #[test]
    fn no_schema_has_a_derived_number() {
        let all: String = all().map(|t| input_schema(t.name).to_string()).collect();
        for key in [
            "\"og_sg\"",
            "\"fg_sg\"",
            "\"ibu\"",
            "\"color\"",
            "\"abv\"",
            "\"unit_cost\"",
            "\"target_og_sg\"",
            "\"target_ibu\"",
            "\"target_srm\"",
        ] {
            assert!(!all.contains(key), "{key}");
        }
    }
}
