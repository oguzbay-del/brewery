//! Cost tools API (T3.2): thin endpoints on the engine for the business-mode cost RPCs
//! (`LandedPrice`, `TaxReport`; see `sozlesme/proto/engine/v1/brewery.proto`).
//!
//! The API does not calculate. Money, stock and tax values travel as decimal text (the engine
//! parses `rust_decimal::Decimal`), so the API forwards the strings as given and checks only the
//! shape of the body and the enum names. The engine does the maths and the final range checks.
//!
//! Style, permission and caching follow [`crate::tools`].

use axum::{Json, Router, extract::State, routing::post};
use serde_json::{Value, json};

use crate::{
    AppState,
    context::RequestContext,
    engine::proto,
    error::{ApiJson, ApiResult},
    tools::{Reader, parse_enum, read, run},
};

// --- decimal text --------------------------------------------------------------------------

/// A required decimal-text field: a JSON number or a string, kept as the wire text.
fn dec(r: &Reader<'_>, key: &str) -> String {
    dec_opt(r, key).unwrap_or_else(|| {
        r.fail(key, "required");
        String::new()
    })
}

/// An optional decimal-text field.
fn dec_opt(r: &Reader<'_>, key: &str) -> Option<String> {
    let raw = r.value.get(key).filter(|v| !v.is_null())?;
    match raw {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => {
            r.fail(key, "invalid_type");
            None
        }
    }
}

/// A string field, empty when missing or not a string.
fn str_field(r: &Reader<'_>, key: &str) -> String {
    str_field_opt(r, key).unwrap_or_default()
}

/// An optional string field.
fn str_field_opt(r: &Reader<'_>, key: &str) -> Option<String> {
    match r.value.get(key) {
        None | Some(Value::Null) => None,
        Some(Value::String(s)) => Some(s.clone()),
        Some(_) => {
            r.fail(key, "invalid_type");
            None
        }
    }
}

/// A required unsigned count (missing = 0, negative or non-integer = type error).
fn uint(r: &Reader<'_>, key: &str) -> u32 {
    match r.value.get(key) {
        None | Some(Value::Null) => 0,
        Some(v) => v
            .as_u64()
            .and_then(|n| u32::try_from(n).ok())
            .unwrap_or_else(|| {
                r.fail(key, "invalid_type");
                0
            }),
    }
}

/// An optional bool field.
fn opt_bool(r: &Reader<'_>, key: &str) -> Option<bool> {
    match r.value.get(key) {
        None | Some(Value::Null) => None,
        Some(Value::Bool(b)) => Some(*b),
        Some(_) => {
            r.fail(key, "invalid_type");
            None
        }
    }
}

// --- tax enums ---------------------------------------------------------------------------

fn tax_method(r: &Reader<'_>, key: &str) -> i32 {
    r.choice(key, parse_enum!(proto::TaxMethod, "TAX_METHOD_"), true)
}

fn round_mode(r: &Reader<'_>, key: &str) -> i32 {
    r.choice(
        key,
        parse_enum!(proto::TaxRoundMode, "TAX_ROUND_MODE_"),
        true,
    )
}

fn enum_or_zero<T>(n: i32) -> T
where
    T: TryFrom<i32> + Default,
{
    T::try_from(n).unwrap_or_default()
}

/// Reads a `TaxInputRounding` object; requires `kind`.
fn input_rounding(r: &Reader<'_>) -> proto::TaxInputRounding {
    let kind: i32 = r.choice(
        "kind",
        parse_enum!(proto::tax_input_rounding::Kind, "KIND_"),
        true,
    );
    let decimal_places = uint(r, "decimal_places");
    if decimal_places > 12 {
        r.fail("decimal_places", "out_of_range");
    }
    let mode = match r.value.get("mode") {
        None | Some(Value::Null) => 0,
        Some(_) => round_mode(r, "mode"),
    };
    proto::TaxInputRounding {
        kind: enum_or_zero(kind),
        decimal_places,
        mode,
    }
}

fn bands(r: &Reader<'_>, key: &str) -> Vec<proto::TaxBand> {
    r.list(key)
        .iter()
        .map(|b| proto::TaxBand {
            upper: dec_opt(b, "upper"),
            rate: dec(b, "rate"),
        })
        .collect()
}

fn deduct(r: &Reader<'_>, key: &str) -> Vec<i32> {
    match r.value.get(key) {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::Array(items)) => items
            .iter()
            .enumerate()
            .map(|(i, v)| {
                v.as_str()
                    .and_then(parse_enum!(proto::VolumeEventKind, "VOLUME_EVENT_KIND_"))
                    .unwrap_or_else(|| {
                        r.fail(&format!("{key}/{i}"), "invalid_choice");
                        0
                    })
            })
            .collect(),
        Some(_) => {
            r.fail(key, "invalid_type");
            Vec::new()
        }
    }
}

/// Reads a `TaxRateRow` object (the keys of `row`, of a chain entry and of the top-level body).
fn rate_row(r: &Reader<'_>) -> proto::TaxRateRow {
    let method = tax_method(r, "method");
    let row_trigger = match r.value.get("trigger") {
        None | Some(Value::Null) => 0,
        Some(_) => r.choice(
            "trigger",
            parse_enum!(proto::TaxTrigger, "TAX_TRIGGER_"),
            true,
        ),
    };
    let scope = match r.value.get("rounding_scope") {
        None | Some(Value::Null) => 0,
        Some(_) => r.choice(
            "rounding_scope",
            parse_enum!(proto::TaxRoundingScope, "TAX_ROUNDING_SCOPE_"),
            true,
        ),
    };
    let money_mode = match r.value.get("money_mode") {
        None | Some(Value::Null) => 0,
        Some(_) => round_mode(r, "money_mode"),
    };
    let money_places = uint(r, "money_decimal_places");
    if money_places > 12 {
        r.fail("money_decimal_places", "out_of_range");
    }
    proto::TaxRateRow {
        row_id: str_field(r, "row_id"),
        currency: str_field(r, "currency"),
        method,
        rate: dec_opt(r, "rate"),
        bands: bands(r, "bands"),
        tiers: bands(r, "tiers"),
        bands_inclusive: opt_bool(r, "bands_inclusive"),
        plato_truncate: opt_bool(r, "plato_truncate"),
        relief_per_lpa: str_field(r, "relief_per_lpa"),
        input_rounding: r.object("input_rounding", true).map(|o| input_rounding(&o)),
        trigger: row_trigger,
        deduct: deduct(r, "deduct"),
        money_decimal_places: money_places,
        money_mode,
        rounding_scope: scope,
        official_source: str_field_opt(r, "official_source"),
        source_date: str_field_opt(r, "source_date"),
        rate_class: str_field(r, "rate_class"),
        chain_position: uint(r, "chain_position"),
        valid_from: str_field(r, "valid_from"),
        valid_to: str_field_opt(r, "valid_to"),
        discount_conditions: r.object("discount_conditions", false).map(|o| {
            proto::TaxDiscountConditions {
                abv_below: dec_opt(&o, "abv_below"),
                ytd_hl_below: dec_opt(&o, "ytd_hl_below"),
            }
        }),
    }
}

fn volume_event(r: &Reader<'_>) -> proto::VolumeEvent {
    proto::VolumeEvent {
        date: str_field(r, "date"),
        kind: r.choice(
            "kind",
            parse_enum!(proto::VolumeEventKind, "VOLUME_EVENT_KIND_"),
            true,
        ),
        volume_l: dec(r, "volume_l"),
    }
}

fn product_line(r: &Reader<'_>) -> proto::TaxProductLine {
    let volume = if r.missing("events") && r.missing("taxable_l") {
        r.fail("volume", "required");
        None
    } else if !r.missing("events") {
        let events = r.list("events").iter().map(volume_event).collect();
        Some(proto::tax_product_line::Volume::Events(
            proto::TaxVolumeEvents { events },
        ))
    } else {
        Some(proto::tax_product_line::Volume::TaxableL(dec(
            r,
            "taxable_l",
        )))
    };
    proto::TaxProductLine {
        product: str_field(r, "product"),
        package: str_field(r, "package"),
        volume,
        abv_pct: dec_opt(r, "abv_pct"),
        abv_estimated: r.flag("abv_estimated"),
        original_extract_p: dec_opt(r, "original_extract_p"),
        ytd_hl: str_field(r, "ytd_hl"),
    }
}

// --- endpoints -----------------------------------------------------------------------------

/// Lot unit price including the shipping share, at stock acceptance.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/landed-price",
    tag = "tools",
    operation_id = "tool_landed_price",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"invoice_unit_price": "10.00",
        "quantity": "25", "shipping_share": "5.00"})),
    responses((status = 200, description = "The landed unit price", body = Object,
        example = json!({"unit_price": "10.20", "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_landed_price(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::LandedPriceRequest {
        invoice_unit_price: dec(r, "invoice_unit_price"),
        quantity: dec(r, "quantity"),
        shipping_share: dec(r, "shipping_share"),
    })?;
    run(
        &state,
        &ctx,
        "tool_landed_price",
        request,
        |ch, r| async move {
            proto::brewery_service_client::BreweryServiceClient::new(ch)
                .landed_price(r)
                .await
        },
        |o| json!({"unit_price": o.unit_price}),
    )
    .await
}

fn step_json(s: &proto::TaxStepResult) -> Value {
    json!({
        "position": s.position,
        "method": crate::tools::enum_name!(proto::TaxMethod, "TAX_METHOD_", s.method),
        "tax": s.tax,
        "lpa": s.lpa,
        "applied_rate": s.applied_rate,
        "discount_applied": s.discount_applied,
    })
}

fn line_json(l: &proto::TaxLineResult) -> Value {
    let steps: Vec<Value> = l.steps.iter().map(step_json).collect();
    json!({
        "product": l.product,
        "package": l.package,
        "abv_estimated": l.abv_estimated,
        "taxable_l": l.taxable_l,
        "trigger_l": l.trigger_l,
        "destroyed_l": l.destroyed_l,
        "returned_l": l.returned_l,
        "lab_l": l.lab_l,
        "tax_unrounded": l.tax_unrounded,
        "tax": l.tax,
        "lpa": l.lpa,
        "applied_rate": l.applied_rate,
        "ytd_start_hl": l.ytd_start_hl,
        "steps": steps,
    })
}

/// Regulatory tax report for one period: taxable volume per line, tax per line and the total.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/tax-report",
    tag = "tools",
    operation_id = "tool_tax_report",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({
        "row": {"row_id": "TR-1", "currency": "TRY", "method": "volume", "rate": "10.00",
            "trigger": "packaging", "deduct": ["destroyed", "returned"],
            "input_rounding": {"kind": "no_rounding"},
            "money_decimal_places": 2, "money_mode": "half_up", "rounding_scope": "line"},
        "period_start": "2024-01-01", "period_end": "2024-12-31",
        "lines": [{"product": "Pale Ale", "package": "keg",
            "events": [{"date": "2024-03-01", "kind": "packaging", "volume_l": "100"}]}],
        "ytd_hl": ""})),
    responses((status = 200, description = "The tax report", body = Object,
        example = json!({
            "lines": [{"product": "Pale Ale", "package": "keg", "abv_estimated": false,
                "taxable_l": "100", "trigger_l": "100", "destroyed_l": "0", "returned_l": "0",
                "lab_l": "0", "tax_unrounded": "10.00", "tax": "10.00", "lpa": null,
                "applied_rate": null, "ytd_start_hl": null, "steps": []}],
            "total_tax": "10.00", "currency": "TRY", "row_status": "verified",
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_tax_report(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| {
        let row = r.object("row", false).map(|o| rate_row(&o));
        let chain: Vec<proto::TaxRateRow> = r.list("chain").iter().map(rate_row).collect();
        if row.is_none() && chain.is_empty() {
            r.fail("row", "required");
        }
        if row.is_some() && !chain.is_empty() {
            r.fail("chain", "conflicts_with_row");
        }
        proto::TaxReportRequest {
            row,
            period_start: str_field(r, "period_start"),
            period_end: str_field(r, "period_end"),
            lines: r.list("lines").iter().map(product_line).collect(),
            chain,
            rate_class: str_field(r, "rate_class"),
            ytd_hl: str_field(r, "ytd_hl"),
        }
    })?;
    run(
        &state,
        &ctx,
        "tool_tax_report",
        request,
        |ch, r| async move {
            proto::brewery_service_client::BreweryServiceClient::new(ch)
                .tax_report(r)
                .await
        },
        |o| {
            let lines: Vec<Value> = o.lines.iter().map(line_json).collect();
            json!({
                "lines": lines,
                "total_tax": o.total_tax,
                "currency": o.currency,
                "row_status": crate::tools::enum_name!(
                    proto::TaxRowStatus, "TAX_ROW_STATUS_", o.row_status),
            })
        },
    )
    .await
}

// --- routes and registry entry -------------------------------------------------------------

/// The cost tool routes, wrapped with the sign-in layer only (no idempotency key: no write).
pub fn routes(state: &AppState) -> Router<AppState> {
    const T: &str = "/v1/workspaces/{ws}/tools";
    crate::authenticated(
        state,
        Router::new()
            .route(&format!("{T}/landed-price"), post(tool_landed_price))
            .route(&format!("{T}/tax-report"), post(tool_tax_report)),
    )
}

pub(crate) mod spec {
    use crate::error::ErrorCode;
    use crate::error::ErrorCode::{
        CalculationFailed, Forbidden, Internal, MalformedRequest, NotFound, PayloadTooLarge,
        RateLimited, Unauthenticated, Unavailable, UnsupportedMediaType, UpgradeRequired,
        ValidationFailed,
    };
    use crate::openapi::{OperationSpec, file_op};

    pub(crate) const CALC: &[ErrorCode] = &[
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
        file_op("tool_landed_price", None, None, CALC),
        file_op("tool_tax_report", None, None, CALC),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(tool_landed_price, tool_tax_report),
    tags((name = "tools", description = "Calculators and water tools on the engine (no recipe needed)"))
)]
pub(crate) struct ApiDoc;

/// Module registry entry.
pub(crate) const MODULE: crate::modules::Module = crate::modules::Module {
    name: "tools_cost",
    routes,
    openapi: || <ApiDoc as utoipa::OpenApi>::openapi(),
    operations: spec::OPERATIONS,
};
