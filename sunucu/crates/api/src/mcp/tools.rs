//! The MCP tools (ADR-0015 rule 4). A tool is a name, a scope, a schema and a plan. The plan is
//! a list of `/v1` requests, each with its operation id. No tool reads the database itself.
//!
//! The catalog holds no publish, approve, archive or delete tool. A test checks that every step
//! names an operation of the `/v1` allow list and that no step uses `DELETE`.

use axum::http::Method;
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};
use std::collections::BTreeSet;
use uuid::Uuid;

/// One MCP tool.
#[derive(Debug)]
pub struct Tool {
    /// Name the client calls.
    pub name: &'static str,
    /// One sentence for the client. A fixed text (never user data).
    pub description: &'static str,
    /// The scope the token needs.
    pub scope: &'static str,
    /// Whether the tool changes data (audit row, idempotency key, Redis gate).
    pub write: bool,
    /// Kind of the record a write call changes (audit row `record_kind`).
    pub record_kind: &'static str,
    /// Input schema builder.
    pub schema: fn() -> Value,
}

/// A tool failure: a code and a message for the client.
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct ToolFailure {
    /// Stable code (for example `validation_failed`, `insufficient_scope`).
    pub code: String,
    /// Text for the client.
    pub message: String,
}

impl ToolFailure {
    /// A failure with a code and a message.
    #[must_use]
    pub fn new(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
        }
    }
}

/// How a step gets its `If-Match` tag.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum IfMatch {
    /// A tag the client gave.
    Given(String),
    /// The `ETag` of an earlier step with this label.
    FromStep(&'static str),
}

/// One `/v1` request of a plan.
#[derive(Debug, Clone, PartialEq)]
pub struct Step {
    /// Result key of the step.
    pub label: &'static str,
    /// Operation id the request must map to (checked by the contract tests).
    pub operation: &'static str,
    /// HTTP method.
    pub method: Method,
    /// Path with the workspace id, for example `/v1/workspaces/{ws}/recipes`.
    pub path: String,
    /// Query pairs.
    pub query: Vec<(&'static str, String)>,
    /// JSON body, when there is one.
    pub body: Option<Value>,
    /// The `If-Match` tag, for an update.
    pub if_match: Option<IfMatch>,
    /// Whether the step changes data.
    pub write: bool,
}

impl Step {
    /// Full request target with the query string.
    #[must_use]
    pub fn uri(&self) -> String {
        if self.query.is_empty() {
            return self.path.clone();
        }
        let mut serializer = url::form_urlencoded::Serializer::new(String::new());
        for (k, v) in &self.query {
            serializer.append_pair(k, v);
        }
        format!("{}?{}", self.path, serializer.finish())
    }

    /// Whether the method changes state (such a request carries an `Idempotency-Key`).
    #[must_use]
    pub fn method_is_unsafe(&self) -> bool {
        !matches!(self.method, Method::GET | Method::HEAD | Method::OPTIONS)
    }

    fn get(label: &'static str, operation: &'static str, path: String) -> Self {
        Self {
            label,
            operation,
            method: Method::GET,
            path,
            query: Vec::new(),
            body: None,
            if_match: None,
            write: false,
        }
    }

    fn post(
        label: &'static str,
        operation: &'static str,
        path: String,
        body: Option<Value>,
    ) -> Self {
        Self {
            label,
            operation,
            method: Method::POST,
            path,
            query: Vec::new(),
            body,
            if_match: None,
            write: true,
        }
    }
}

/// The `/v1` requests of one tool call.
#[derive(Debug, Clone, PartialEq)]
pub struct Plan {
    /// Steps in order.
    pub steps: Vec<Step>,
}

/// The catalog. Order is the order of `tools/list`.
pub const TOOLS: &[Tool] = &[
    Tool {
        name: "search",
        description: "Full-text search over recipes, batches, ingredients and stock lots of the workspace.",
        scope: "recipes:read",
        write: false,
        record_kind: "",
        schema: search_schema,
    },
    Tool {
        name: "list_recipes",
        description: "List recipes of the workspace, one page at a time.",
        scope: "recipes:read",
        write: false,
        record_kind: "",
        schema: list_recipes_schema,
    },
    Tool {
        name: "get_recipe",
        description: "Get one recipe with its versions.",
        scope: "recipes:read",
        write: false,
        record_kind: "",
        schema: id_schema,
    },
    Tool {
        name: "get_recipe_version",
        description: "Get one recipe version with its ingredients and calculation summary.",
        scope: "recipes:read",
        write: false,
        record_kind: "",
        schema: version_id_schema,
    },
    Tool {
        name: "compare_recipe_versions",
        description: "Compare two recipe versions field by field.",
        scope: "recipes:read",
        write: false,
        record_kind: "",
        schema: compare_schema,
    },
    Tool {
        name: "list_batches",
        description: "List batches of the workspace, one page at a time.",
        scope: "batches:read",
        write: false,
        record_kind: "",
        schema: list_schema,
    },
    Tool {
        name: "get_batch",
        description: "Get one batch with its steps and summary.",
        scope: "batches:read",
        write: false,
        record_kind: "",
        schema: id_schema,
    },
    Tool {
        name: "get_fermentation_data",
        description: "Get the measurements (gravity, temperature, pH and others) of one batch.",
        scope: "batches:read",
        write: false,
        record_kind: "",
        schema: list_id_schema,
    },
    Tool {
        name: "list_stock",
        description: "List stock lots and stock totals of the workspace.",
        scope: "stock:read",
        write: false,
        record_kind: "",
        schema: list_schema,
    },
    Tool {
        name: "get_shopping_list",
        description: "Get the shopping list of the workspace.",
        scope: "stock:read",
        write: false,
        record_kind: "",
        schema: empty_schema,
    },
    Tool {
        name: "calculate_recipe",
        description: "Calculate a recipe version with the calculation engine. Writes nothing.",
        scope: "calc",
        write: false,
        record_kind: "",
        schema: version_id_schema,
    },
    Tool {
        name: "scale_recipe",
        description: "Scale a recipe version to a new batch volume or factor. Writes nothing.",
        scope: "calc",
        write: false,
        record_kind: "",
        schema: scale_schema,
    },
    Tool {
        name: "create_draft_recipe",
        description: "Create a draft recipe with a draft version. The draft is not published.",
        scope: "recipes:draft",
        write: true,
        record_kind: "recipe",
        schema: create_recipe_schema,
    },
    Tool {
        name: "update_draft_version",
        description: "Change a draft recipe version. A published version cannot be changed.",
        scope: "recipes:draft",
        write: true,
        record_kind: "recipe_version",
        schema: update_version_schema,
    },
    Tool {
        name: "add_measurement",
        description: "Add measurements to a batch.",
        scope: "measurements:write",
        write: true,
        record_kind: "measurement",
        schema: add_measurement_schema,
    },
    Tool {
        name: "add_to_shopping_list",
        description: "Add the missing ingredients of a recipe version to the shopping list, or change one shopping list item.",
        scope: "shopping:write",
        write: true,
        record_kind: "shopping_item",
        schema: shopping_schema,
    },
];

/// The tool with this name, if the server offers it.
#[must_use]
pub fn find(name: &str) -> Option<&'static Tool> {
    TOOLS.iter().find(|t| t.name == name)
}

/// The `tools/list` answer.
#[must_use]
pub fn listing() -> Vec<Value> {
    TOOLS
        .iter()
        .map(|t| {
            json!({
                "name": t.name,
                "description": t.description,
                "inputSchema": (t.schema)(),
                "annotations": { "readOnlyHint": !t.write },
            })
        })
        .collect()
}

/// Refuses a call whose token lacks the tool's scope.
///
/// # Errors
/// `insufficient_scope` when the scope is missing.
pub fn check_scope(tool: &Tool, scopes: &BTreeSet<String>) -> Result<(), ToolFailure> {
    if scopes.contains(tool.scope) {
        Ok(())
    } else {
        Err(ToolFailure::new(
            "insufficient_scope",
            format!("the token lacks the scope {}", tool.scope),
        ))
    }
}

fn arg<'a>(args: &'a Value, key: &str) -> Option<&'a Value> {
    args.get(key).filter(|v| !v.is_null())
}

fn req_str(args: &Value, key: &str) -> Result<String, ToolFailure> {
    arg(args, key)
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
        .map(str::to_owned)
        .ok_or_else(|| invalid(key))
}

fn req_uuid(args: &Value, key: &str) -> Result<Uuid, ToolFailure> {
    arg(args, key)
        .and_then(Value::as_str)
        .and_then(|s| Uuid::parse_str(s).ok())
        .ok_or_else(|| invalid(key))
}

fn opt_uuid(args: &Value, key: &str) -> Result<Option<Uuid>, ToolFailure> {
    match arg(args, key) {
        None => Ok(None),
        Some(_) => req_uuid(args, key).map(Some),
    }
}

fn req_object(args: &Value, key: &str) -> Result<Value, ToolFailure> {
    arg(args, key)
        .filter(|v| v.is_object())
        .cloned()
        .ok_or_else(|| invalid(key))
}

fn invalid(key: &str) -> ToolFailure {
    ToolFailure::new("validation_failed", format!("{key} is missing or invalid"))
}

/// Pagination and text arguments that go to the query string.
fn list_query(args: &Value) -> Result<Vec<(&'static str, String)>, ToolFailure> {
    let mut query = Vec::new();
    if let Some(limit) = arg(args, "limit") {
        let n = limit
            .as_u64()
            .filter(|n| (1..=200).contains(n))
            .ok_or_else(|| invalid("limit"))?;
        query.push(("limit", n.to_string()));
    }
    if let Some(cursor) = arg(args, "cursor").and_then(Value::as_str) {
        query.push(("cursor", cursor.to_owned()));
    }
    Ok(query)
}

/// Builds the plan of a tool call. Pure: it reads only the arguments, the workspace and a seed.
/// The seed makes the idempotency keys and the measurement ids of a repeated call the same.
///
/// # Errors
/// `validation_failed` for a missing or wrong argument.
#[allow(clippy::too_many_lines)]
pub fn plan(tool: &Tool, args: &Value, ws: Uuid, seed: &str) -> Result<Plan, ToolFailure> {
    let base = format!("/v1/workspaces/{ws}");
    let steps = match tool.name {
        "search" => {
            let mut step = Step::get("result", "search", format!("{base}/search"));
            step.query.push(("q", req_str(args, "q")?));
            if let Some(types) = arg(args, "types").and_then(Value::as_str) {
                step.query.push(("types", types.to_owned()));
            }
            if let Some(limit) = arg(args, "limit") {
                step.query.push(("limit", limit.to_string()));
            }
            vec![step]
        }
        "list_recipes" => {
            let mut step = Step::get("result", "recipe_list", format!("{base}/recipes"));
            step.query = list_query(args)?;
            vec![step]
        }
        "get_recipe" => {
            let id = req_uuid(args, "id")?;
            vec![
                Step::get("recipe", "recipe_get", format!("{base}/recipes/{id}")),
                Step::get(
                    "versions",
                    "recipe_version_list",
                    format!("{base}/recipes/{id}/versions"),
                ),
            ]
        }
        "get_recipe_version" => {
            let id = req_uuid(args, "id")?;
            vec![Step::get(
                "version",
                "recipe_version_get",
                format!("{base}/recipe-versions/{id}"),
            )]
        }
        "compare_recipe_versions" => {
            let id = req_uuid(args, "id")?;
            let other = req_uuid(args, "other_id")?;
            vec![Step::get(
                "comparison",
                "recipe_version_compare",
                format!("{base}/recipe-versions/{id}/compare/{other}"),
            )]
        }
        "list_batches" => {
            let mut step = Step::get("result", "batch_list", format!("{base}/batches"));
            step.query = list_query(args)?;
            vec![step]
        }
        "get_batch" => {
            let id = req_uuid(args, "id")?;
            vec![
                Step::get("batch", "batch_get", format!("{base}/batches/{id}")),
                Step::get(
                    "steps",
                    "batchstep_list",
                    format!("{base}/batches/{id}/steps"),
                ),
                Step::get(
                    "summary",
                    "batch_summary",
                    format!("{base}/batches/{id}/summary"),
                ),
            ]
        }
        "get_fermentation_data" => {
            let id = req_uuid(args, "id")?;
            let mut step = Step::get(
                "measurements",
                "measurement_list",
                format!("{base}/batches/{id}/measurements"),
            );
            step.query = list_query(args)?;
            vec![step]
        }
        "list_stock" => {
            let mut lots = Step::get("lots", "stock_lot_list", format!("{base}/stock/lots"));
            lots.query = list_query(args)?;
            vec![
                lots,
                Step::get("totals", "stock_totals", format!("{base}/stock/totals")),
            ]
        }
        "get_shopping_list" => vec![Step::get(
            "items",
            "shopping_list",
            format!("{base}/shopping-list"),
        )],
        "calculate_recipe" => {
            let id = req_uuid(args, "id")?;
            // A calculation is a POST that writes nothing (ADR-0015 rule 4).
            let mut step = Step::post(
                "calculation",
                "recipe_version_calculate",
                format!("{base}/recipe-versions/{id}/calculate"),
                None,
            );
            step.write = false;
            vec![step]
        }
        "scale_recipe" => {
            let id = req_uuid(args, "id")?;
            let mut body = Map::new();
            for key in ["factor", "batch_volume_l", "calculate"] {
                if let Some(v) = arg(args, key) {
                    body.insert(key.to_owned(), v.clone());
                }
            }
            // Scaling writes nothing (ADR-0015 rule 4).
            let mut step = Step::post(
                "scaled",
                "recipe_version_scale",
                format!("{base}/recipe-versions/{id}/scale"),
                Some(Value::Object(body)),
            );
            step.write = false;
            vec![step]
        }
        "create_draft_recipe" => {
            let mut body = Map::new();
            body.insert("name".to_owned(), json!(req_str(args, "name")?));
            for key in ["folder_id", "notes", "tag_ids", "version"] {
                if let Some(v) = arg(args, key) {
                    body.insert(key.to_owned(), v.clone());
                }
            }
            vec![Step::post(
                "recipe",
                "recipe_create",
                format!("{base}/recipes"),
                Some(Value::Object(body)),
            )]
        }
        "update_draft_version" => {
            let id = req_uuid(args, "version_id")?;
            let patch = req_object(args, "patch")?;
            let target = format!("{base}/recipe-versions/{id}");
            let mut steps = Vec::new();
            let if_match = if let Some(tag) = arg(args, "if_match").and_then(Value::as_str) {
                IfMatch::Given(tag.to_owned())
            } else {
                steps.push(Step::get("current", "recipe_version_get", target.clone()));
                IfMatch::FromStep("current")
            };
            let mut update = Step {
                label: "updated",
                operation: "recipe_version_update",
                method: axum::http::Method::PATCH,
                path: target,
                query: Vec::new(),
                body: Some(patch),
                if_match: Some(if_match),
                write: true,
            };
            update.write = true;
            steps.push(update);
            steps
        }
        "add_measurement" => {
            let id = req_uuid(args, "batch_id")?;
            let items = arg(args, "items")
                .and_then(Value::as_array)
                .filter(|a| !a.is_empty() && a.len() <= 500)
                .ok_or_else(|| invalid("items"))?;
            let mut out = Vec::with_capacity(items.len());
            for (i, item) in items.iter().enumerate() {
                let mut obj = item.as_object().cloned().ok_or_else(|| invalid("items"))?;
                if !obj.get("kind").is_some_and(Value::is_string)
                    || !obj.get("value").is_some_and(Value::is_number)
                    || !obj.get("measured_at").is_some_and(Value::is_string)
                {
                    return Err(invalid("items"));
                }
                // A client id is needed to repeat a call safely: derive one when it is missing.
                if !obj.contains_key("id") {
                    obj.insert("id".to_owned(), json!(derived_id(seed, i)));
                }
                out.push(Value::Object(obj));
            }
            vec![Step::post(
                "measurements",
                "measurement_create",
                format!("{base}/batches/{id}/measurements"),
                Some(json!({ "items": out })),
            )]
        }
        "add_to_shopping_list" => {
            if let Some(item) = opt_uuid(args, "item_id")? {
                let patch = req_object(args, "patch")?;
                vec![Step {
                    label: "item",
                    operation: "shopping_update",
                    method: axum::http::Method::PATCH,
                    path: format!("{base}/shopping-list/{item}"),
                    query: Vec::new(),
                    body: Some(patch),
                    if_match: None,
                    write: true,
                }]
            } else {
                let recipe = req_uuid(args, "recipe_version_id")?;
                let mut body = Map::new();
                body.insert("recipe_version_id".to_owned(), json!(recipe));
                for key in ["batch_volume_l", "subtract_stock"] {
                    if let Some(v) = arg(args, key) {
                        body.insert(key.to_owned(), v.clone());
                    }
                }
                vec![Step::post(
                    "items",
                    "shopping_from_recipe",
                    format!("{base}/shopping-list/from-recipe"),
                    Some(Value::Object(body)),
                )]
            }
        }
        _ => return Err(ToolFailure::new("unknown_tool", "no such tool")),
    };
    Ok(Plan { steps })
}

/// A UUID derived from the call seed and the item position (not random, so a repeat matches).
fn derived_id(seed: &str, index: usize) -> Uuid {
    let digest = Sha256::digest(format!("{seed}:{index}").as_bytes());
    let mut bytes = [0_u8; 16];
    bytes.copy_from_slice(&digest[..16]);
    Uuid::from_bytes(bytes)
}

fn schema(properties: Value, required: &[&str]) -> Value {
    let mut out = json!({
        "type": "object",
        "required": required,
        "additionalProperties": false,
    });
    out["properties"] = properties;
    out
}

fn uuid_prop(description: &str) -> Value {
    json!({ "type": "string", "format": "uuid", "description": description })
}

fn page_props() -> Value {
    json!({
        "limit": { "type": "integer", "minimum": 1, "maximum": 200 },
        "cursor": { "type": "string" },
    })
}

fn merge(a: Value, b: Value) -> Value {
    let mut out = match a {
        Value::Object(map) => map,
        _ => Map::new(),
    };
    if let Value::Object(extra) = b {
        out.extend(extra);
    }
    Value::Object(out)
}

fn empty_schema() -> Value {
    schema(json!({}), &[])
}

fn id_schema() -> Value {
    schema(json!({ "id": uuid_prop("Id of the record") }), &["id"])
}

fn version_id_schema() -> Value {
    schema(
        json!({ "id": uuid_prop("Id of the recipe version") }),
        &["id"],
    )
}

fn list_id_schema() -> Value {
    schema(
        merge(json!({ "id": uuid_prop("Id of the batch") }), page_props()),
        &["id"],
    )
}

fn list_schema() -> Value {
    schema(page_props(), &[])
}

fn list_recipes_schema() -> Value {
    schema(page_props(), &[])
}

fn search_schema() -> Value {
    schema(
        json!({
            "q": { "type": "string", "minLength": 1 },
            "types": { "type": "string", "description": "Comma separated: recipe, batch, ingredient, stock" },
            "limit": { "type": "integer", "minimum": 1, "maximum": 200 },
        }),
        &["q"],
    )
}

fn compare_schema() -> Value {
    schema(
        json!({ "id": uuid_prop("First recipe version"), "other_id": uuid_prop("Second recipe version") }),
        &["id", "other_id"],
    )
}

fn scale_schema() -> Value {
    schema(
        json!({
            "id": uuid_prop("Recipe version"),
            "factor": { "type": "number" },
            "batch_volume_l": { "type": "number" },
            "calculate": { "type": "boolean" },
        }),
        &["id"],
    )
}

fn create_recipe_schema() -> Value {
    schema(
        json!({
            "name": { "type": "string", "minLength": 1 },
            "folder_id": uuid_prop("Folder"),
            "notes": { "type": "string" },
            "tag_ids": { "type": "array", "items": { "type": "string", "format": "uuid" } },
            "version": { "type": "object", "description": "Draft version fields, as the API accepts them" },
        }),
        &["name"],
    )
}

fn update_version_schema() -> Value {
    schema(
        json!({
            "version_id": uuid_prop("Draft recipe version"),
            "if_match": { "type": "string", "description": "Version tag. Read from the tool when left out." },
            "patch": { "type": "object", "description": "Merge patch of the draft fields" },
        }),
        &["version_id", "patch"],
    )
}

fn add_measurement_schema() -> Value {
    schema(
        json!({
            "batch_id": uuid_prop("Batch"),
            "items": {
                "type": "array",
                "minItems": 1,
                "maxItems": 500,
                "items": {
                    "type": "object",
                    "properties": {
                        "id": uuid_prop("Client id (optional; derived when missing)"),
                        "kind": { "type": "string" },
                        "value": { "type": "number" },
                        "measured_at": { "type": "string", "format": "date-time" },
                        "source": { "type": "string" },
                    },
                    "required": ["kind", "value", "measured_at"],
                },
            },
        }),
        &["batch_id", "items"],
    )
}

fn shopping_schema() -> Value {
    schema(
        json!({
            "recipe_version_id": uuid_prop("Recipe version to add the missing ingredients of"),
            "batch_volume_l": { "type": "number" },
            "subtract_stock": { "type": "boolean" },
            "item_id": uuid_prop("Shopping list item to change (with patch)"),
            "patch": { "type": "object", "description": "Merge patch of the item" },
        }),
        &[],
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::oauth::scopes;

    fn ws() -> Uuid {
        Uuid::from_u128(0x0190_0000_0000_7000_8000_0000_0000_0001)
    }

    fn id(n: u128) -> String {
        Uuid::from_u128(0x0190_0000_0000_7000_8000_0000_0000_0000 + n).to_string()
    }

    /// Valid arguments for every tool.
    fn sample(name: &str) -> Value {
        match name {
            "search" => json!({ "q": "pils", "types": "recipe", "limit": 5 }),
            "list_recipes" | "list_batches" | "list_stock" => {
                json!({ "limit": 10, "cursor": "abc" })
            }
            "get_recipe" | "get_recipe_version" | "get_batch" | "calculate_recipe" => {
                json!({ "id": id(1) })
            }
            "compare_recipe_versions" => json!({ "id": id(1), "other_id": id(2) }),
            "get_fermentation_data" => json!({ "id": id(1), "limit": 50 }),
            "get_shopping_list" => json!({}),
            "scale_recipe" => json!({ "id": id(1), "batch_volume_l": 20.0 }),
            "create_draft_recipe" => {
                json!({ "name": "Pils", "version": { "batch_volume_l": 20.0 } })
            }
            "update_draft_version" => json!({ "version_id": id(1), "patch": { "notes": "x" } }),
            "add_measurement" => json!({
                "batch_id": id(1),
                "items": [{ "kind": "gravity", "value": 1.012, "measured_at": "2026-12-01T10:00:00Z" }],
            }),
            "add_to_shopping_list" => json!({ "recipe_version_id": id(1), "batch_volume_l": 20.0 }),
            other => panic!("no sample for {other}"),
        }
    }

    fn all_scopes() -> BTreeSet<String> {
        scopes::SCOPES.iter().map(|s| s.name.to_owned()).collect()
    }

    #[test]
    fn the_catalog_has_the_sixteen_m3_tools_and_no_publish_approve_or_delete() {
        let names: Vec<&str> = TOOLS.iter().map(|t| t.name).collect();
        assert_eq!(names.len(), 16);
        let unique: BTreeSet<&str> = names.iter().copied().collect();
        assert_eq!(unique.len(), 16);
        for name in names {
            for banned in ["publish", "approve", "delete", "archive", "restore"] {
                assert!(!name.contains(banned), "{name} must not exist");
            }
        }
        assert!(find("recipe_version_publish").is_none());
        assert!(find("recipe_approve").is_none());
        assert!(find("delete_recipe").is_none());
    }

    #[test]
    fn each_tool_has_a_contract_test_its_steps_map_to_allowed_operations() {
        for tool in TOOLS {
            let plan = plan(tool, &sample(tool.name), ws(), "seed")
                .unwrap_or_else(|e| panic!("{}: {e:?}", tool.name));
            assert!(!plan.steps.is_empty(), "{}", tool.name);
            for step in &plan.steps {
                assert_eq!(
                    crate::oauth::scopes::operation_for(&step.method, &step.path),
                    Some(step.operation),
                    "{}: {} {} is not {}",
                    tool.name,
                    step.method,
                    step.path,
                    step.operation
                );
                // A read step of a write tool (the version tag of an update) needs the read
                // scope; `/v1` checks it on that request too.
                let needed = scopes::scope_of_operation(step.operation);
                assert!(
                    needed == Some(tool.scope) || (needed == Some("recipes:read") && tool.write),
                    "{}: operation {} has scope {needed:?}",
                    tool.name,
                    step.operation
                );
                assert!(step.path.starts_with(&format!("/v1/workspaces/{}/", ws())));
                assert_ne!(step.method, Method::DELETE, "{}", tool.name);
            }
            assert!(
                (tool.schema)().get("type").and_then(Value::as_str) == Some("object"),
                "{} schema",
                tool.name
            );
        }
    }

    #[test]
    fn write_tools_write_and_name_their_record_kind_read_tools_do_not() {
        for tool in TOOLS {
            let plan = plan(tool, &sample(tool.name), ws(), "seed").unwrap();
            let writes = plan.steps.iter().any(|s| s.write);
            assert_eq!(writes, tool.write, "{}", tool.name);
            if tool.write {
                assert!(!tool.record_kind.is_empty(), "{}", tool.name);
            }
        }
    }

    #[test]
    fn a_call_without_the_scope_is_refused() {
        let read_only: BTreeSet<String> = ["recipes:read".to_owned()].into();
        let draft = find("create_draft_recipe").unwrap();
        let failure = check_scope(draft, &read_only).unwrap_err();
        assert_eq!(failure.code, "insufficient_scope");
        assert!(check_scope(find("search").unwrap(), &read_only).is_ok());
        assert!(check_scope(draft, &all_scopes()).is_ok());
    }

    #[test]
    fn publish_approve_and_delete_have_no_operation_for_the_mcp_token() {
        let publish = "/v1/workspaces/{ws}/recipe-versions/{id}/publish";
        let path = publish
            .replace("{ws}", &ws().to_string())
            .replace("{id}", &id(1));
        let op = scopes::operation_for(&Method::POST, &path);
        assert!(op.is_none_or(|o| scopes::scope_of_operation(o).is_none()));
        let del = format!("/v1/workspaces/{}/recipes/{}", ws(), id(1));
        let op = scopes::operation_for(&Method::DELETE, &del);
        assert!(op.is_none_or(|o| scopes::scope_of_operation(o).is_none()));
    }

    #[test]
    fn a_measurement_without_an_id_gets_the_same_derived_id_on_a_repeat() {
        let tool = find("add_measurement").unwrap();
        let args = sample("add_measurement");
        let first = plan(tool, &args, ws(), "seed-a").unwrap();
        let again = plan(tool, &args, ws(), "seed-a").unwrap();
        let other = plan(tool, &args, ws(), "seed-b").unwrap();
        assert_eq!(first, again);
        assert_ne!(first, other);
    }

    #[test]
    fn bad_arguments_are_refused_before_any_request() {
        let search = find("search").unwrap();
        assert!(plan(search, &json!({}), ws(), "s").is_err());
        let list = find("list_recipes").unwrap();
        assert!(plan(list, &json!({ "limit": 0 }), ws(), "s").is_err());
        let measure = find("add_measurement").unwrap();
        let bad = json!({ "batch_id": id(1), "items": [{ "kind": "gravity" }] });
        assert!(plan(measure, &bad, ws(), "s").is_err());
    }

    #[test]
    fn the_update_reads_the_version_tag_when_none_is_given() {
        let tool = find("update_draft_version").unwrap();
        let plan = plan(tool, &sample("update_draft_version"), ws(), "s").unwrap();
        assert_eq!(plan.steps.len(), 2);
        assert_eq!(plan.steps[1].if_match, Some(IfMatch::FromStep("current")));
        let given = json!({ "version_id": id(1), "patch": {}, "if_match": "\"3\"" });
        let plan = plan_of(tool, &given);
        assert_eq!(plan.steps.len(), 1);
        assert_eq!(
            plan.steps[0].if_match,
            Some(IfMatch::Given("\"3\"".to_owned()))
        );
    }

    fn plan_of(tool: &Tool, args: &Value) -> Plan {
        plan(tool, args, ws(), "s").unwrap()
    }

    #[test]
    fn query_strings_are_encoded() {
        let step = &plan(find("search").unwrap(), &json!({ "q": "a b&c" }), ws(), "s")
            .unwrap()
            .steps[0];
        assert!(step.uri().ends_with("?q=a+b%26c"), "{}", step.uri());
    }
}
