//! Water profile tools (T3.2): the `ProfileTool` and `DescribeProfile` engine RPCs exposed as
//! tool endpoints. See [`crate::tools`] for the shared body reader, the field errors and the
//! engine cache.

use axum::{Json, Router, extract::State, routing::post};
use serde_json::{Value, json};

use crate::{
    AppState,
    context::RequestContext,
    engine::proto,
    error::{ApiJson, ApiResult},
    tools::{Reader, VOL, enum_name, ions, ions_json, ions_of, parse_enum, read, run, salts_json},
};

const WATER_SALT: fn(&str) -> Option<i32> = parse_enum!(proto::WaterSalt, "WATER_SALT_");

/// Lower-case name of a `SulfateChlorideBalance` value.
fn balance_name(n: i32) -> Value {
    enum_name!(
        proto::SulfateChlorideBalance,
        "SULFATE_CHLORIDE_BALANCE_",
        n
    )
}

/// Reads the `excluded` salt list: salt enum names, each one a known non-zero value.
fn excluded(r: &Reader<'_>) -> Vec<i32> {
    match r.value.get("excluded") {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::Array(items)) => items
            .iter()
            .enumerate()
            .map(|(i, v)| {
                v.as_str().and_then(WATER_SALT).unwrap_or_else(|| {
                    r.fail(&format!("excluded/{i}"), "invalid_choice");
                    0
                })
            })
            .collect(),
        Some(_) => {
            r.fail("excluded", "invalid_type");
            Vec::new()
        }
    }
}

/// `ProfileTool`: mix the base and dilution water, then the best salt additions for the target.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/profile-tool",
    tag = "tools",
    operation_id = "tool_profile_tool",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({
        "base": {"calcium_ppm": 50.0, "magnesium_ppm": 10.0, "sodium_ppm": 15.0,
            "sulfate_ppm": 40.0, "chloride_ppm": 30.0, "bicarbonate_ppm": 150.0},
        "base_l": 20.0,
        "dilution": {"calcium_ppm": 0.0, "magnesium_ppm": 0.0, "sodium_ppm": 0.0,
            "sulfate_ppm": 0.0, "chloride_ppm": 0.0, "bicarbonate_ppm": 0.0},
        "dilution_l": 5.0,
        "target": {"calcium_ppm": 100.0, "magnesium_ppm": 15.0, "sodium_ppm": 20.0,
            "sulfate_ppm": 250.0, "chloride_ppm": 60.0, "bicarbonate_ppm": 150.0},
        "excluded": ["chalk"]
    })),
    responses((status = 200, description = "The mixed profile and the salt additions", body = Object,
        example = json!({
            "mix": {"calcium_ppm": 40.0, "magnesium_ppm": 8.0, "sodium_ppm": 12.0,
                "sulfate_ppm": 32.0, "chloride_ppm": 24.0, "bicarbonate_ppm": 120.0},
            "additions": [{"salt": "gypsum", "amount_g": 4.0}],
            "best_fit": {"calcium_ppm": 100.0, "magnesium_ppm": 15.0, "sodium_ppm": 20.0,
                "sulfate_ppm": 250.0, "chloride_ppm": 60.0, "bicarbonate_ppm": 150.0},
            "residual_ppm": 12.5,
            "engine_version": "0.1.0", "source": "engine"
        })))
)]
pub async fn tool_profile_tool(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::ProfileToolRequest {
        base: ions_of(r, "base"),
        base_l: r.num("base_l", VOL),
        dilution: ions_of(r, "dilution"),
        dilution_l: r.num("dilution_l", VOL),
        target: ions_of(r, "target"),
        excluded: excluded(r),
    })?;
    run(
        &state,
        &ctx,
        "tool_profile_tool",
        request,
        |ch, r| async move {
            proto::water_service_client::WaterServiceClient::new(ch)
                .profile_tool(r)
                .await
        },
        |o| {
            json!({
                "mix": ions_json(o.mix.as_ref()),
                "additions": salts_json(&o.additions),
                "best_fit": ions_json(o.best_fit.as_ref()),
                "residual_ppm": o.residual_ppm,
            })
        },
    )
    .await
}

/// `DescribeProfile`: the derived figures of one ion profile (alkalinity, hardness, RA, the
/// sulfate/chloride ratio and balance, the suggested colour range).
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/profile-describe",
    tag = "tools",
    operation_id = "tool_profile_describe",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({
        "ions": {"calcium_ppm": 50.0, "magnesium_ppm": 10.0, "sodium_ppm": 0.0,
            "sulfate_ppm": 40.0, "chloride_ppm": 30.0, "bicarbonate_ppm": 150.0}
    })),
    responses((status = 200, description = "The derived figures of the profile", body = Object,
        example = json!({
            "alkalinity_ppm": 122.95, "hardness_ppm": 41.6, "residual_alkalinity_ppm": 81.35,
            "sulfate_chloride_ratio": 1.33, "balance": "balanced",
            "color_min_srm": 11.9, "color_max_srm": 14.0,
            "engine_version": "0.1.0", "source": "engine"
        })))
)]
pub async fn tool_profile_describe(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::DescribeProfileRequest {
        ions: r.object("ions", true).map(|o| ions(&o)),
    })?;
    run(
        &state,
        &ctx,
        "tool_profile_describe",
        request,
        |ch, r| async move {
            proto::water_service_client::WaterServiceClient::new(ch)
                .describe_profile(r)
                .await
        },
        |o| {
            let Some(s) = o.stats.as_ref() else {
                return Value::Null;
            };
            json!({
                "alkalinity_ppm": s.alkalinity_ppm,
                "hardness_ppm": s.hardness_ppm,
                "residual_alkalinity_ppm": s.residual_alkalinity_ppm,
                "sulfate_chloride_ratio": s.sulfate_chloride_ratio,
                "balance": balance_name(s.balance),
                "color_min_srm": s.color_min_srm,
                "color_max_srm": s.color_max_srm,
            })
        },
    )
    .await
}

/// The tool routes, wrapped with the sign-in layer only (no idempotency key: no write).
pub fn routes(state: &AppState) -> Router<AppState> {
    const T: &str = "/v1/workspaces/{ws}/tools";
    crate::authenticated(
        state,
        Router::new()
            .route(&format!("{T}/profile-tool"), post(tool_profile_tool))
            .route(
                &format!("{T}/profile-describe"),
                post(tool_profile_describe),
            ),
    )
}

/// The tool operations of this module (the shared calc error set).
pub(crate) const OPERATIONS: &[crate::openapi::OperationSpec] = &[
    crate::openapi::file_op("tool_profile_tool", None, None, crate::tools::spec::CALC),
    crate::openapi::file_op(
        "tool_profile_describe",
        None,
        None,
        crate::tools::spec::CALC,
    ),
];

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(tool_profile_tool, tool_profile_describe),
    tags((name = "tools", description = "Calculators and water tools on the engine (no recipe needed)"))
)]
pub struct WaterToolsApi;

/// The module registration, read by `crate::modules`.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "tools_water",
    operations: OPERATIONS,
    openapi: <WaterToolsApi as utoipa::OpenApi>::openapi,
    routes,
};
