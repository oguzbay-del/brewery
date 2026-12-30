//! Brewery tools (business mode): blend, blend to target, yeast reuse, malt analysis,
//! diastatic check and label energy.
//!
//! Same shape as [`crate::tools`]: one path per operation, the engine does the maths, the API
//! checks the field limits of `common::catalog` and the shape of the body. A missing optional
//! object stays unset in the engine request (its own default applies).

use axum::{Json, Router, extract::State, routing::post};
use serde_json::{Value, json};

use crate::{
    AppState,
    context::RequestContext,
    engine::proto,
    error::{ApiError, ApiJson, ApiResult},
    tools::{MASS, VOL, enum_name, read, run, spec::CALC},
};

// --- blend ------------------------------------------------------------------------------------

/// `Blend` — a blend of tanks or batches: volume-weighted ABV, IBU, SRM, CO2 and extract.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/blend",
    tag = "tools",
    operation_id = "tool_blend",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"components": [
        {"source": "tank-a", "volume_l": 15.0, "abv_pct": 5.2, "ibu": 35.0, "color_srm": 8.0,
            "co2_vol": 2.4, "extract_p": 12.5},
        {"source": "tank-b", "volume_l": 5.0, "abv_pct": 6.5, "ibu": 55.0, "color_srm": 20.0,
            "co2_vol": 2.4, "extract_p": 14.0}]})),
    responses((status = 200, description = "The blend result", body = Object,
        example = json!({"volume_l": 20.0, "abv_pct": 5.525, "ibu": 40.0, "color_srm": 11.0,
            "co2_vol": 2.4, "extract_p": 12.875, "engine_version": "0.1.0",
            "source": "engine"})))
)]
pub async fn tool_blend(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    // The reader does not expose the raw value, so the sources are read from the body here,
    // by position. `source` is only echoed for traceability (spec 08 §2.3).
    let sources: Vec<String> = body
        .get("components")
        .and_then(Value::as_array)
        .map(|items| {
            items
                .iter()
                .map(|item| {
                    item.get("source")
                        .and_then(Value::as_str)
                        .unwrap_or_default()
                        .to_owned()
                })
                .collect()
        })
        .unwrap_or_default();
    let request = read(&body, |r| {
        if r.missing("components") {
            r.fail("components", "required");
        }
        let components: Vec<proto::BlendComponent> = r
            .list("components")
            .iter()
            .enumerate()
            .map(|(i, c)| proto::BlendComponent {
                source: sources.get(i).cloned().unwrap_or_default(),
                volume_l: c.num("volume_l", VOL),
                abv_pct: c.num("abv_pct", None),
                ibu: c.num("ibu", None),
                color_srm: c.num("color_srm", None),
                co2_vol: c.num("co2_vol", None),
                extract_p: c.num("extract_p", None),
            })
            .collect();
        proto::BlendRequest { components }
    })?;
    if request.components.is_empty() {
        return Err(ApiError::validation(vec![crate::error::FieldIssue::new(
            "/components",
            "required",
        )]));
    }
    run(
        &state,
        &ctx,
        "tool_blend",
        request,
        |ch, r| async move {
            proto::brewery_service_client::BreweryServiceClient::new(ch)
                .blend(r)
                .await
        },
        |o| {
            json!({
                "volume_l": o.volume_l, "abv_pct": o.abv_pct, "ibu": o.ibu,
                "color_srm": o.color_srm, "co2_vol": o.co2_vol, "extract_p": o.extract_p,
            })
        },
    )
    .await
}

/// Volume of a second component that brings the blend to a target value.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/blend-to-target",
    tag = "tools",
    operation_id = "tool_blend_to_target",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"first_volume_l": 15.0, "first_value": 30.0,
        "second_value": 60.0, "target_value": 40.0})),
    responses((status = 200, description = "The volume of the second component", body = Object,
        example = json!({"second_volume_l": 10.0, "engine_version": "0.1.0",
            "source": "engine"})))
)]
pub async fn tool_blend_to_target(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::BlendToTargetRequest {
        first_volume_l: r.num("first_volume_l", VOL),
        first_value: r.num("first_value", None),
        second_value: r.num("second_value", None),
        target_value: r.num("target_value", None),
    })?;
    run(
        &state,
        &ctx,
        "tool_blend_to_target",
        request,
        |ch, r| async move {
            proto::brewery_service_client::BreweryServiceClient::new(ch)
                .blend_to_target(r)
                .await
        },
        |o| json!({"second_volume_l": o.second_volume_l}),
    )
    .await
}

// --- yeast reuse ------------------------------------------------------------------------------

/// Harvested-yeast reuse: cells needed, slurry density, viability and the slurry volume.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/yeast-reuse",
    tag = "tools",
    operation_id = "tool_yeast_reuse",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"pitch_rate_m_ml_p": 1.0,
        "wort_volume_l": 20.0, "wort_extract_p": 12.0,
        "count": {"total_counted": 250.0, "squares_counted": 5.0, "dilution": 10.0},
        "stain": {"unstained": 90.0, "stained": 10.0},
        "generation": 3.0, "harvest_age_days": 5.0, "history_differs": false})),
    responses((status = 200, description = "Cells needed, slurry and warnings", body = Object,
        example = json!({"cells_needed_billion": 240.0, "density_cells_ml": 1.0e9,
            "counted_density_cells_ml": 1.0e9, "viability_pct": 90.0,
            "slurry_volume_ml": 266.67, "warnings": [],
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_yeast_reuse(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::YeastReuseRequest {
        pitch_rate_m_ml_p: r.num("pitch_rate_m_ml_p", None),
        wort_volume_l: r.num("wort_volume_l", VOL),
        wort_extract_p: r.num("wort_extract_p", None),
        count: r.object("count", false).map(|c| proto::HemocytometerCount {
            total_counted: c.num("total_counted", None),
            squares_counted: c.num("squares_counted", None),
            dilution: c.num("dilution", None),
        }),
        measured_density_cells_ml: r.opt("measured_density_cells_ml", None),
        default_density_cells_ml: r.opt("default_density_cells_ml", None),
        stain: r.object("stain", false).map(|s| proto::StainCount {
            unstained: s.num("unstained", None),
            stained: s.num("stained", None),
        }),
        viability_pct: r.opt("viability_pct", None),
        generation: r.num("generation", None),
        harvest_age_days: r.num("harvest_age_days", None),
        max_generation: r.opt("max_generation", None),
        history_differs: r.flag("history_differs"),
    })?;
    run(
        &state,
        &ctx,
        "tool_yeast_reuse",
        request,
        |ch, r| async move {
            proto::brewery_service_client::BreweryServiceClient::new(ch)
                .yeast_reuse(r)
                .await
        },
        |o| {
            let warnings: Vec<Value> = o
                .warnings
                .iter()
                .map(|w| enum_name!(proto::YeastReuseWarning, "YEAST_REUSE_WARNING_", *w))
                .collect();
            json!({
                "cells_needed_billion": o.cells_needed_billion,
                "density_cells_ml": o.density_cells_ml,
                "counted_density_cells_ml": o.counted_density_cells_ml,
                "viability_pct": o.viability_pct, "slurry_volume_ml": o.slurry_volume_ml,
                "warnings": warnings,
            })
        },
    )
    .await
}

// --- malt analysis and diastatic check -------------------------------------------------------

/// Malt lab sheet to recipe potential and colour.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/malt-analysis",
    tag = "tools",
    operation_id = "tool_malt_analysis",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"lab": {"fine_grind_dry_pct": 80.0,
        "moisture_pct": 4.5, "fine_coarse_diff_pct": 1.0}, "color_ebc": 8.0})),
    responses((status = 200, description = "Recipe extract, potential and colour", body = Object,
        example = json!({"fine_grind_as_is_pct": 76.4, "coarse_grind_dry_pct": 79.0,
            "yield_pct": 75.0, "potential_sg": 1.037, "potential_sg_beersmith": 1.036,
            "ppg": 37.0, "color_srm": 4.2, "color_lovibond": 3.6,
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_malt_analysis(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::MaltAnalysisRequest {
        lab: r.object("lab", true).map(|l| proto::MaltLabValues {
            fine_grind_dry_pct: l.num("fine_grind_dry_pct", None),
            moisture_pct: l.num("moisture_pct", None),
            fine_coarse_diff_pct: l.num("fine_coarse_diff_pct", None),
        }),
        color_ebc: r.opt("color_ebc", None),
    })?;
    run(
        &state,
        &ctx,
        "tool_malt_analysis",
        request,
        |ch, r| async move {
            proto::brewery_service_client::BreweryServiceClient::new(ch)
                .malt_analysis(r)
                .await
        },
        |o| {
            json!({
                "fine_grind_as_is_pct": o.fine_grind_as_is_pct,
                "coarse_grind_dry_pct": o.coarse_grind_dry_pct, "yield_pct": o.yield_pct,
                "potential_sg": o.potential_sg,
                "potential_sg_beersmith": o.potential_sg_beersmith, "ppg": o.ppg,
                "color_srm": o.color_srm, "color_lovibond": o.color_lovibond,
            })
        },
    )
    .await
}

/// The grain bill weight-average diastatic power and the self-conversion check.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/diastatic-check",
    tag = "tools",
    operation_id = "tool_diastatic_check",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"grains": [
        {"amount_kg": 4.0, "diastatic_power_lintner": 120.0},
        {"amount_kg": 1.0, "diastatic_power_lintner": 0.0}], "threshold_lintner": 35.0})),
    responses((status = 200, description = "Average diastatic power and the flag", body = Object,
        example = json!({"average_lintner": 96.0, "low_diastatic_power": false,
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_diastatic_check(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::DiastaticCheckRequest {
        grains: r
            .list("grains")
            .iter()
            .map(|g| proto::DiastaticGrain {
                amount_kg: g.num("amount_kg", MASS),
                diastatic_power_lintner: g.num("diastatic_power_lintner", None),
            })
            .collect(),
        threshold_lintner: r.opt("threshold_lintner", None),
    })?;
    run(
        &state,
        &ctx,
        "tool_diastatic_check",
        request,
        |ch, r| async move {
            proto::brewery_service_client::BreweryServiceClient::new(ch)
                .diastatic_check(r)
                .await
        },
        |o| {
            json!({
                "average_lintner": o.average_lintner,
                "low_diastatic_power": o.low_diastatic_power,
            })
        },
    )
    .await
}

// --- label energy -------------------------------------------------------------------------------

/// EU 1169/2011 label energy and nutrition per 100 mL, and the declaration that applies.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/label-energy",
    tag = "tools",
    operation_id = "tool_label_energy",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"og_sg": 1.050, "fg_sg": 1.010,
        "protein_g_100ml": 0.4})),
    responses((status = 200, description = "Nutrition per 100 mL and the declaration", body = Object,
        example = json!({"abv_pct": 5.25, "abv_measured": false, "alcohol_g": 4.14,
            "real_extract_g": 2.6, "carbohydrate_g": 2.4, "protein_g": 0.4,
            "energy_kj": 180, "energy_kcal": 43, "declaration": "energy_optional",
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_label_energy(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::LabelEnergyRequest {
        og_sg: r.num("og_sg", crate::tools::OG),
        fg_sg: r.num("fg_sg", crate::tools::FG),
        protein_g_100ml: r.opt("protein_g_100ml", None),
        measured_abv_pct: r.opt("measured_abv_pct", None),
    })?;
    run(
        &state,
        &ctx,
        "tool_label_energy",
        request,
        |ch, r| async move {
            proto::brewery_service_client::BreweryServiceClient::new(ch)
                .label_energy(r)
                .await
        },
        |o| {
            json!({
                "abv_pct": o.abv_pct, "abv_measured": o.abv_measured,
                "alcohol_g": o.alcohol_g, "real_extract_g": o.real_extract_g,
                "carbohydrate_g": o.carbohydrate_g, "protein_g": o.protein_g,
                "energy_kj": o.energy_kj, "energy_kcal": o.energy_kcal,
                "declaration": enum_name!(proto::LabelDeclaration, "LABEL_DECLARATION_",
                    o.declaration),
            })
        },
    )
    .await
}

// --- routes and registry entry ---------------------------------------------------------------

/// The tool routes of this module, wrapped with the sign-in layer only (no idempotency key).
pub fn routes(state: &AppState) -> Router<AppState> {
    const T: &str = "/v1/workspaces/{ws}/tools";
    crate::authenticated(
        state,
        Router::new()
            .route(&format!("{T}/blend"), post(tool_blend))
            .route(&format!("{T}/blend-to-target"), post(tool_blend_to_target))
            .route(&format!("{T}/yeast-reuse"), post(tool_yeast_reuse))
            .route(&format!("{T}/malt-analysis"), post(tool_malt_analysis))
            .route(&format!("{T}/diastatic-check"), post(tool_diastatic_check))
            .route(&format!("{T}/label-energy"), post(tool_label_energy)),
    )
}

/// The operation registry rows of this module.
pub(crate) mod spec {
    use super::CALC;
    use crate::openapi::{OperationSpec, file_op};

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("tool_blend", None, None, CALC),
        file_op("tool_blend_to_target", None, None, CALC),
        file_op("tool_yeast_reuse", None, None, CALC),
        file_op("tool_malt_analysis", None, None, CALC),
        file_op("tool_diastatic_check", None, None, CALC),
        file_op("tool_label_energy", None, None, CALC),
    ];
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        tool_blend,
        tool_blend_to_target,
        tool_yeast_reuse,
        tool_malt_analysis,
        tool_diastatic_check,
        tool_label_energy
    ),
    tags((name = "tools", description = "Calculators and water tools on the engine (no recipe needed)"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "tools_blend",
    routes,
    operations: spec::OPERATIONS,
    openapi: || <ModuleDoc as utoipa::OpenApi>::openapi(),
};
