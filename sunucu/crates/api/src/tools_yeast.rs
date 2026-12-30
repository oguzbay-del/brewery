//! Yeast tools API: mead nutrients, wine stabilizers and backsweetening on the engine.
//!
//! The API does not calculate. Each handler maps the JSON body to the engine request, calls the
//! engine through [`crate::tools::run`] and maps the answer back to JSON. The engine does the
//! maths and the final range checks; the API checks only the field limits of `common::catalog`
//! (the same limits as `/v1/meta/fields`) and the shape of the body.
//!
//! Permission: any member of the workspace (no extra permission); a tool call writes nothing, so
//! it has no idempotency key.

#![allow(clippy::too_many_lines)]

use axum::{Json, Router, extract::State, routing::post};
use serde_json::{Value, json};

use crate::{
    AppState,
    context::RequestContext,
    engine::proto,
    error::{ApiJson, ApiResult},
    tools::{parse_enum, read, run},
};

const MEAD_NITROGEN: fn(&str) -> Option<i32> = parse_enum!(proto::YeastNitrogen, "YEAST_NITROGEN_");
const MEAD_METHOD: fn(&str) -> Option<i32> = parse_enum!(proto::MeadMethod, "MEAD_METHOD_");
const BACKSWEETEN_AGENT: fn(&str) -> Option<i32> =
    parse_enum!(proto::BacksweetenAgent, "BACKSWEETEN_AGENT_");

/// Mead tool: yeast amount, rehydration, the TOSNA/TiOSNA nutrient programme and YAN.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/mead-nutrients",
    tag = "tools",
    operation_id = "tool_mead_nutrients",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"og_sg": 1.100, "volume_l": 19.0,
        "honey_pct": 100.0, "nitrogen": "low", "method": "tosna", "yeast_g": 5.0})),
    responses((status = 200, description = "Yeast, GoFerm, water and the nutrient programme",
        body = Object,
        example = json!({"pitch_rate_g_per_l": 0.25, "recommended_yeast_g": 4.75,
            "goferm_g": 6.25, "hydrate_water_ml": 125.0, "yan_target_ppm": 178.27,
            "nutrient_total_g": 17.9, "nutrient_per_addition_g": 4.47,
            "yan_added_ppm": 37.7, "yan_equivalent_ppm": 150.8,
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_mead_nutrients(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| {
        // The catalog has no honey share limit; the engine accepts any non-negative percent.
        let honey_pct = match r.value.get("honey_pct") {
            None | Some(Value::Null) => None,
            Some(Value::Number(n)) => match n.as_f64() {
                Some(v) if v.is_finite() && v >= 0.0 => Some(v),
                _ => {
                    r.fail("honey_pct", "out_of_range");
                    None
                }
            },
            Some(_) => {
                r.fail("honey_pct", "invalid_type");
                None
            }
        };
        proto::MeadNutrientsRequest {
            og_sg: r.num("og_sg", crate::tools::OG),
            volume_l: r.num("volume_l", crate::tools::VOL),
            honey_pct,
            nitrogen: r.choice("nitrogen", MEAD_NITROGEN, true),
            method: r.choice("method", MEAD_METHOD, true),
            yeast_g: r.opt("yeast_g", None),
        }
    })?;
    run(
        &state,
        &ctx,
        "tool_mead_nutrients",
        request,
        |ch, r| async move {
            proto::yeast_service_client::YeastServiceClient::new(ch)
                .mead_nutrients(r)
                .await
        },
        |o| {
            json!({
                "pitch_rate_g_per_l": o.pitch_rate_g_per_l,
                "recommended_yeast_g": o.recommended_yeast_g,
                "goferm_g": o.goferm_g, "hydrate_water_ml": o.hydrate_water_ml,
                "yan_target_ppm": o.yan_target_ppm,
                "nutrient_total_g": o.nutrient_total_g,
                "nutrient_per_addition_g": o.nutrient_per_addition_g,
                "yan_added_ppm": o.yan_added_ppm,
                "yan_equivalent_ppm": o.yan_equivalent_ppm,
            })
        },
    )
    .await
}

/// Wine tool: recommended free SO2, potassium metabisulfite and sorbate.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/wine-stabilizers",
    tag = "tools",
    operation_id = "tool_wine_stabilizers",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"ph": 3.4, "volume_l": 19.0,
        "free_so2_ppm": 10.0, "target_so2_ppm": 35.0})),
    responses((status = 200, description = "Recommended SO2, metabisulfite and sorbate", body = Object,
        example = json!({"recommended_so2_ppm": 14.3, "kmeta_g": 4.8, "sorbate_g": 23.7,
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_wine_stabilizers(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| {
        // The catalog pH range (0..14) admits a non-wine value; the engine needs 0..1 pH units
        // from the mash range, so wine pH is checked here as a field error.
        let ph = r.num("ph", None);
        if (0.0..=14.0).contains(&ph) && !(3.0..=4.0).contains(&ph) {
            r.fail("ph", "out_of_range");
        }
        proto::WineStabilizersRequest {
            ph,
            volume_l: r.num("volume_l", crate::tools::VOL),
            free_so2_ppm: r.opt("free_so2_ppm", None),
            target_so2_ppm: r.opt("target_so2_ppm", None),
        }
    })?;
    run(
        &state,
        &ctx,
        "tool_wine_stabilizers",
        request,
        |ch, r| async move {
            proto::yeast_service_client::YeastServiceClient::new(ch)
                .wine_stabilizers(r)
                .await
        },
        |o| {
            json!({
                "recommended_so2_ppm": o.recommended_so2_ppm,
                "kmeta_g": o.kmeta_g, "sorbate_g": o.sorbate_g,
            })
        },
    )
    .await
}

/// Backsweetening tool: the agent volume and its weight.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/backsweeten",
    tag = "tools",
    operation_id = "tool_backsweeten",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"volume_l": 19.0, "beverage_sg": 0.998,
        "target_sg": 1.010, "agent": "honey"})),
    responses((status = 200, description = "The agent volume and weight", body = Object,
        example = json!({"agent_brix": 82.5, "agent_l": 0.526, "agent_kg": 0.760,
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_backsweeten(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::BacksweetenRequest {
        volume_l: r.num("volume_l", crate::tools::VOL),
        beverage_sg: r.num("beverage_sg", crate::tools::FG),
        target_sg: r.num("target_sg", crate::tools::FG),
        agent: r.choice("agent", BACKSWEETEN_AGENT, true),
        agent_brix: r.opt("agent_brix", None),
    })?;
    run(
        &state,
        &ctx,
        "tool_backsweeten",
        request,
        |ch, r| async move {
            proto::yeast_service_client::YeastServiceClient::new(ch)
                .backsweeten(r)
                .await
        },
        |o| {
            json!({
                "agent_brix": o.agent_brix, "agent_l": o.agent_l, "agent_kg": o.agent_kg,
            })
        },
    )
    .await
}

// --- routes and registry entry -----------------------------------------------------------------

/// The yeast tool routes, wrapped with the sign-in layer only (no idempotency key: no write).
pub fn routes(state: &AppState) -> Router<AppState> {
    const T: &str = "/v1/workspaces/{ws}/tools";
    crate::authenticated(
        state,
        Router::new()
            .route(&format!("{T}/mead-nutrients"), post(tool_mead_nutrients))
            .route(
                &format!("{T}/wine-stabilizers"),
                post(tool_wine_stabilizers),
            )
            .route(&format!("{T}/backsweeten"), post(tool_backsweeten)),
    )
}

pub(crate) mod spec {
    use crate::openapi::{OperationSpec, file_op};
    use crate::tools::spec::CALC;

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("tool_mead_nutrients", None, None, CALC),
        file_op("tool_wine_stabilizers", None, None, CALC),
        file_op("tool_backsweeten", None, None, CALC),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(tool_mead_nutrients, tool_wine_stabilizers, tool_backsweeten),
    tags((name = "tools", description = "Calculators and water tools on the engine (no recipe needed)"))
)]
struct Api;

/// Returns the `OpenAPI` fragment of the yeast tools.
#[must_use]
pub fn openapi() -> utoipa::openapi::OpenApi {
    <Api as utoipa::OpenApi>::openapi()
}

/// Module registry entry: routes, operations and the `OpenAPI` fragment.
pub(crate) const MODULE: crate::modules::Module = crate::modules::Module {
    name: "tools_yeast",
    routes,
    operations: spec::OPERATIONS,
    openapi,
};
