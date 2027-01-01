//! The tools of the trade modules (scope v2, 2.11): reads, and drafts that a person completes.
//!
//! Each tool is one row of data: its `/v1` operations and its input schema. The arguments are
//! checked against the same schema that `tools/list` shows, and the `/v1` handler does the
//! validation, the permission checks, the record filter of the role and the audit row. No tool
//! approves, sends, moves stock, records a delivery or deletes.

use axum::http::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

use super::{
    dispatch::Operation,
    tools::{
        Call, DEFAULT_PAGE, MAX_PAGE, Tool, ToolError, array, boolean, compact, id, integer,
        number, object, one_of, paged, pick, read, safe_pointer, text, tool,
    },
};
use crate::{auth::tokens::hex, oauth::scopes};

pub(super) const TOOLS: &[Tool] = &[
    tool!(
        "list_customers",
        "List customers",
        "Lists customers, one page at a time. Contact persons, telephone numbers, e-mail and street addresses are not in the answer.",
        "sales:read",
        "production",
        "sales.view",
        false,
        ["customer_list"]
    ),
    tool!(
        "list_products",
        "List finished products",
        "Lists the finished products that orders use, one page at a time.",
        "sales:read",
        "production",
        "sales.view",
        false,
        ["finishedproduct_list"]
    ),
    tool!(
        "list_sales_orders",
        "List sales orders",
        "Lists sales orders with their lines, newest first, one page at a time.",
        "sales:read",
        "production",
        "sales.view",
        false,
        ["salesorder_list"]
    ),
    tool!(
        "get_sales_order",
        "Get a sales order",
        "Reads one sales order with its lines and the free stock of its products.",
        "sales:read",
        "production",
        "sales.view",
        false,
        ["salesorder_get"]
    ),
    tool!(
        "list_shipments",
        "List shipments",
        "Lists delivery trips with their stops and loads, newest first, one page at a time.",
        "sales:read",
        "production",
        "sales.view",
        false,
        ["shipment_list"]
    ),
    tool!(
        "list_keg_balances",
        "List keg balances",
        "Lists the customers that have kegs or an open deposit, one page at a time.",
        "sales:read",
        "production",
        "sales.view",
        false,
        ["kegbalance_list"]
    ),
    tool!(
        "list_complaints",
        "List complaints",
        "Lists customer complaints, newest first, one page at a time.",
        "sales:read",
        "production",
        "complaints.view",
        false,
        ["complaint_list"]
    ),
    tool!(
        "get_complaint",
        "Get a complaint",
        "Reads one complaint with its history.",
        "sales:read",
        "production",
        "complaints.view",
        false,
        ["complaint_get"]
    ),
    tool!(
        "list_finished_stock",
        "List finished stock",
        "Lists the packages in stock by product and warehouse.",
        "finished_stock:read",
        "production",
        "packaging.view",
        false,
        ["finishedstock_list"]
    ),
    tool!(
        "list_suppliers",
        "List suppliers",
        "Lists suppliers, one page at a time. Contact persons, telephone numbers, e-mail and street addresses are not in the answer.",
        "purchasing:read",
        "production",
        "purchasing.view",
        false,
        ["supplier_list"]
    ),
    tool!(
        "list_purchase_items",
        "List purchase items",
        "Lists the items that the brewery buys with their units, one page at a time.",
        "purchasing:read",
        "production",
        "purchasing.view",
        false,
        ["purchaseitem_list"]
    ),
    tool!(
        "list_purchase_requests",
        "List purchase requests",
        "Lists purchase requests with their lines, newest first, one page at a time.",
        "purchasing:read",
        "production",
        "purchasing.request",
        false,
        ["purchaserequest_list"]
    ),
    tool!(
        "list_purchase_orders",
        "List purchase orders",
        "Lists purchase orders with their lines and prices, newest first, one page at a time. It also needs the scope `costs:read`.",
        "purchasing:read",
        "production",
        "purchasing.view",
        false,
        ["purchaseorder_list"]
    ),
    tool!(
        "get_production_plan",
        "Get the production plan",
        "Reads the weekly plan of the finished products, one page at a time, and the brews that the plan suggests for the products on the page.",
        "planning:read",
        "production",
        "planning.view",
        false,
        ["planboard_list", "brewsuggestion_list"]
    ),
    tool!(
        "create_draft_sales_order",
        "Create a draft sales order",
        "Creates a sales order with the status draft. Without `unit_price` the price lists give the price. A person submits and approves it; this tool cannot.",
        "sales:draft",
        "production",
        "sales.manage",
        true,
        ["salesorder_create"]
    ),
    tool!(
        "create_visit_note",
        "Create a visit note",
        "Adds a planned or done customer visit of the user with its note and follow-up task.",
        "sales:draft",
        "production",
        "sales.manage",
        true,
        ["customervisit_create"]
    ),
    tool!(
        "create_draft_purchase_request",
        "Create a draft purchase request",
        "Creates a purchase request with the status draft. A person submits and approves it; this tool cannot.",
        "purchasing:draft",
        "production",
        "purchasing.request",
        true,
        ["purchaserequest_create"]
    ),
    tool!(
        "create_draft_purchase_order",
        "Create a draft purchase order",
        "Creates a purchase order with the status draft. A person submits, approves and sends it; this tool cannot. It also needs the scope `costs:read`.",
        "purchasing:draft",
        "production",
        "purchasing.manage",
        true,
        ["purchaseorder_create"]
    ),
    tool!(
        "propose_production",
        "Propose a production",
        "Adds a planned batch for a product that get_production_plan suggests to brew. It reserves no fermenter and no material, and nothing starts; a person places the batch, starts it or removes it.",
        "planning:draft",
        "production",
        "planning.manage",
        true,
        ["brewsuggestion_accept"]
    ),
];

/// A second scope that a tool needs: purchase orders are all prices.
pub(super) fn extra_scope(tool: &Tool) -> Option<&'static str> {
    matches!(
        tool.name,
        "list_purchase_orders" | "create_draft_purchase_order"
    )
    .then_some(scopes::COSTS_READ)
}

/// Whether the prices of an answer are sales prices. `/v1` shows those to the sales roles,
/// which do not have `cost.view`.
pub(super) fn sales_prices(tool: &Tool) -> bool {
    matches!(tool.scope, "sales:read" | "sales:draft")
}

// --- schemas -----------------------------------------------------------------------------

fn date() -> Value {
    json!({"type": "string", "format": "date"})
}

/// The input schema; `None` for a tool of another file.
#[allow(clippy::too_many_lines)] // one table
pub(super) fn input_schema(name: &str) -> Option<Value> {
    let list = |fields| object(paged(fields), &[]);
    Some(match name {
        "list_customers" => list(vec![("q", text()), ("status", text()), ("kind", text())]),
        "list_products" | "list_purchase_items" => list(vec![("q", text()), ("active", boolean())]),
        "list_sales_orders" => list(vec![
            ("q", text()),
            ("status", text()),
            ("customer_id", id()),
            ("requested_from", date()),
            ("requested_until", date()),
        ]),
        "get_sales_order" | "get_complaint" => object(vec![("id", id())], &["id"]),
        "list_shipments" => list(vec![
            ("status", text()),
            ("planned_from", date()),
            ("planned_until", date()),
        ]),
        "list_keg_balances" => list(vec![("customer_id", id()), ("min_days", integer())]),
        "list_complaints" => list(vec![
            ("status", text()),
            ("kind", text()),
            ("severity", text()),
            ("customer_id", id()),
            ("product_id", id()),
            ("lot_id", id()),
        ]),
        "list_finished_stock" => object(vec![("product_id", id())], &[]),
        "list_suppliers" => list(vec![("q", text()), ("status", text())]),
        "list_purchase_requests" => list(vec![("status", text()), ("mine", boolean())]),
        "list_purchase_orders" => list(vec![("status", text()), ("supplier_id", id())]),
        "get_production_plan" => list(vec![("q", text()), ("weeks", integer())]),
        "create_draft_sales_order" => object(
            vec![
                ("customer_id", id()),
                ("delivery_point_id", id()),
                ("requested_date", date()),
                ("currency", text()),
                ("on_shortage", one_of(&["refuse", "partial", "backorder"])),
                ("notes", text()),
                (
                    "lines",
                    array(object(
                        vec![
                            ("product_id", id()),
                            ("quantity", integer()),
                            ("kind", one_of(&["sale", "free", "sample"])),
                            ("free_reason", text()),
                            ("unit_price", number()),
                            ("discount_pct", number()),
                            ("tax_rate", number()),
                        ],
                        &["product_id", "quantity"],
                    )),
                ),
            ],
            &["customer_id", "lines"],
        ),
        "create_visit_note" => object(
            vec![
                ("customer_id", id()),
                ("status", one_of(&["planned", "done"])),
                ("planned_on", date()),
                (
                    "visited_at",
                    json!({"type": "string", "format": "date-time"}),
                ),
                ("note", text()),
                ("follow_up", text()),
                ("follow_up_on", date()),
            ],
            &["customer_id", "status", "note"],
        ),
        "create_draft_purchase_request" => object(
            vec![
                ("title", text()),
                ("supplier_id", id()),
                ("warehouse_id", id()),
                ("needed_by", date()),
                ("notes", text()),
                (
                    "lines",
                    array(object(
                        vec![
                            ("item_id", id()),
                            ("description", text()),
                            ("quantity", number()),
                            ("unit", text()),
                        ],
                        &["quantity", "unit"],
                    )),
                ),
            ],
            &["title", "lines"],
        ),
        "create_draft_purchase_order" => object(
            vec![
                ("supplier_id", id()),
                ("warehouse_id", id()),
                ("order_date", date()),
                ("expected_date", date()),
                ("currency", text()),
                ("exchange_rate", number()),
                ("payment_terms", text()),
                ("delivery_terms", text()),
                ("notes", text()),
                (
                    "lines",
                    array(object(
                        vec![
                            ("item_id", id()),
                            ("description", text()),
                            ("quantity", number()),
                            ("unit", text()),
                            ("unit_price", number()),
                            ("discount_pct", number()),
                            ("tax_rate", number()),
                        ],
                        &["quantity", "unit", "unit_price"],
                    )),
                ),
            ],
            &["supplier_id", "currency", "lines"],
        ),
        "propose_production" => object(
            vec![
                ("product_id", id()),
                ("quantity", integer()),
                ("brew_on", date()),
                ("volume_l", number()),
            ],
            &["product_id", "quantity", "brew_on"],
        ),
        _ => return None,
    })
}

/// Checks `value` against one of the schemas above. Only names of fields go back.
fn check(schema: &Value, value: &Value, at: &str) -> Result<(), ToolError> {
    let good = match schema["type"].as_str() {
        Some("object") => {
            let map = value
                .as_object()
                .ok_or_else(|| ToolError::invalid(at, "invalid_value"))?;
            for name in schema["required"].as_array().into_iter().flatten() {
                let name = name.as_str().unwrap_or_default();
                if !map.contains_key(name) {
                    return Err(ToolError::invalid(&format!("{at}/{name}"), "required"));
                }
            }
            for (key, item) in map {
                let here = format!("{at}/{}", safe_pointer(key));
                let field = schema["properties"]
                    .get(key)
                    .ok_or_else(|| ToolError::invalid(&here, "unknown_field"))?;
                check(field, item, &here)?;
            }
            true
        }
        Some("array") => {
            let items = value
                .as_array()
                .ok_or_else(|| ToolError::invalid(at, "invalid_value"))?;
            for (i, item) in items.iter().enumerate() {
                check(&schema["items"], item, &format!("{at}/{i}"))?;
            }
            true
        }
        Some("integer") => value.is_i64(),
        Some("number") => value.is_number(),
        Some("boolean") => value.is_boolean(),
        _ => value.as_str().is_some_and(|text| {
            schema["enum"]
                .as_array()
                .is_none_or(|all| all.iter().any(|v| v == text))
                && (schema["format"] != "uuid" || Uuid::parse_str(text).is_ok())
        }),
    };
    if good {
        Ok(())
    } else {
        Err(ToolError::invalid(at, "invalid_value"))
    }
}

// --- calls -------------------------------------------------------------------------------

/// Keeps the rows whose `product_id` is in `wanted`.
fn of_products(rows: &mut Value, key: &str, wanted: &[&str]) {
    if let Some(rows) = rows.as_array_mut() {
        rows.retain(|r| r[key].as_str().is_some_and(|id| wanted.contains(&id)));
    }
}

/// Takes an identifier out of the checked arguments.
fn take_id(args: &mut Value, name: &str) -> Result<Uuid, ToolError> {
    args.as_object_mut()
        .and_then(|map| map.remove(name))
        .and_then(|v| v.as_str().and_then(|s| Uuid::parse_str(s).ok()))
        .ok_or_else(|| ToolError::invalid(&format!("/{name}"), "required"))
}

/// The arguments of a list as query pairs, with the page size in its limits.
fn query_of(schema: &Value, args: &Value) -> Vec<(&'static str, String)> {
    const NAMES: &[&str] = &[
        "q",
        "status",
        "kind",
        "active",
        "customer_id",
        "requested_from",
        "requested_until",
        "planned_from",
        "planned_until",
        "min_days",
        "severity",
        "product_id",
        "lot_id",
        "mine",
        "supplier_id",
        "weeks",
        "cursor",
    ];
    let mut query: Vec<(&'static str, String)> = NAMES
        .iter()
        .filter_map(|name| {
            let value = args.get(name)?;
            let value = value
                .as_str()
                .map_or_else(|| value.to_string(), str::to_owned);
            Some((*name, value))
        })
        .collect();
    if schema["properties"].get("limit").is_some() {
        let limit = args["limit"]
            .as_i64()
            .unwrap_or_else(|| DEFAULT_PAGE.into())
            .clamp(1, MAX_PAGE.into());
        query.push(("limit", limit.to_string()));
    }
    query
}

impl Call<'_> {
    /// Runs a tool of this file.
    pub(super) async fn trade(&self) -> Result<Value, ToolError> {
        let not_found = || ToolError::new(StatusCode::NOT_FOUND, "not_found");
        let schema = input_schema(self.tool.name).ok_or_else(not_found)?;
        let mut args = compact(&self.args);
        check(&schema, &args, "")?;
        let op = *self.tool.operations.first().ok_or_else(not_found)?;
        if self.tool.write {
            return self.draft(op, args).await;
        }
        match self.tool.name {
            "get_sales_order" | "get_complaint" => {
                let id = take_id(&mut args, "id")?;
                self.body(read(op, &[id])).await
            }
            "list_finished_stock" => {
                let mut items = self.body(read(op, &[])).await?;
                if let Some(product) = args["product_id"].as_str() {
                    // The same form as in the answer: an agent can send capitals.
                    let product = product.to_ascii_lowercase();
                    of_products(&mut items, "finished_product_id", &[product.as_str()]);
                }
                Ok(json!({ "items": items }))
            }
            "get_production_plan" => {
                let plan = self.query(op, &[], query_of(&schema, &args)).await?;
                let weeks = args
                    .get("weeks")
                    .map(|w| ("weeks", w.to_string()))
                    .into_iter()
                    .collect();
                let mut suggestions = self.query("brewsuggestion_list", &[], weeks).await?;
                let listed: Vec<&str> = plan["items"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter_map(|p| p["product_id"].as_str())
                    .collect();
                of_products(&mut suggestions, "product_id", &listed);
                Ok(json!({"plan": plan, "suggestions": suggestions}))
            }
            _ => self.query(op, &[], query_of(&schema, &args)).await,
        }
    }

    /// Creates a draft. A write scope does not include the read scope: without it, the answer
    /// has only what identifies the draft.
    async fn draft(&self, op: &'static str, mut args: Value) -> Result<Value, ToolError> {
        let path = if op == "customervisit_create" {
            vec![take_id(&mut args, "customer_id")?]
        } else {
            Vec::new()
        };
        let draft = self
            .body(Operation {
                body: Some(args),
                idempotency_key: Some(hex(&self.digest("draft"))),
                ..read(op, &path)
            })
            .await?;
        let scope = match self.tool.scope {
            "sales:draft" => "sales:read",
            "purchasing:draft" => "purchasing:read",
            _ => "planning:read",
        };
        if self.has_scope(scope) {
            return Ok(json!({ "draft": draft }));
        }
        let record = draft.get("batch").unwrap_or(&draft);
        let keys = [
            "id",
            "code",
            "order_number",
            "request_number",
            "status",
            "stage",
            "version",
        ];
        Ok(json!({"draft": pick(record, &keys)}))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arguments_are_checked_against_the_schema_of_the_tool() {
        let schema = input_schema("create_draft_purchase_request").unwrap();
        let line = json!({"description": "Caps", "quantity": 2.5, "unit": "box"});
        let good = json!({"title": "Caps", "lines": [line]});
        assert!(check(&schema, &good, "").is_ok());
        for (args, field, code) in [
            (json!({"lines": []}), "/title", "required"),
            (
                json!({"title": "x", "lines": [], "status": "approved"}),
                "/status",
                "unknown_field",
            ),
            (json!({"title": 1, "lines": []}), "/title", "invalid_value"),
            (
                json!({"title": "x", "lines": [{"unit": "kg"}]}),
                "/lines/0/quantity",
                "required",
            ),
            (
                json!({"title": "x", "lines": [], "supplier_id": "s"}),
                "/supplier_id",
                "invalid_value",
            ),
        ] {
            let error = check(&schema, &args, "").unwrap_err().content();
            assert_eq!(
                error["error"]["errors"],
                json!([{"field": field, "code": code}]),
                "{args}"
            );
        }
    }

    #[test]
    fn each_filter_of_a_list_reaches_the_query() {
        for tool in TOOLS.iter().filter(|t| !t.write) {
            let schema = input_schema(tool.name).unwrap();
            let names = schema["properties"].as_object().unwrap();
            if names.contains_key("id") {
                continue;
            }
            let args: Value = names
                .keys()
                .map(|k| (k.clone(), json!(1)))
                .collect::<serde_json::Map<_, _>>()
                .into();
            assert_eq!(query_of(&schema, &args).len(), names.len(), "{}", tool.name);
        }
    }
}
