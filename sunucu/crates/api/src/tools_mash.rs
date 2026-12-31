//! Mash tools on the engine: sparge plan, the whole mash schedule, decoction volume and total
//! brewing water. The API does not calculate: it maps the JSON body to the engine request,
//! runs the call through [`crate::tools::run`] and maps the answer back.

use axum::{Json, Router, extract::State, routing::post};
use serde_json::{Value, json};

use crate::{
    AppState,
    context::RequestContext,
    engine::proto,
    error::{ApiJson, ApiResult},
    tools::{self, MASS, Reader, STEP, TEMP, VOL, parse_enum, read, run},
};

const STEP_KIND: fn(&str) -> Option<i32> = parse_enum!(proto::MashStepKind, "MASH_STEP_KIND_");
const RECIPE_KIND: fn(&str) -> Option<i32> = parse_enum!(proto::RecipeKind, "RECIPE_KIND_");

/// Reads the mash steps of a `MashScheduleRequest`.
fn steps(r: &Reader<'_>) -> Vec<proto::MashStep> {
    r.list("steps")
        .iter()
        .map(|s| proto::MashStep {
            kind: s.choice("kind", STEP_KIND, true),
            temp_c: s.num("temp_c", STEP),
            infusion_l: s.num("infusion_l", VOL),
        })
        .collect()
}

/// A batch sparge plan: the drain and add steps in order.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/sparge-plan",
    tag = "tools",
    operation_id = "tool_sparge_plan",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"sparge_l": 19.0, "absorb_l": 5.0,
        "grain_kg": 5.0, "tun_l": 40.0, "fill_pct": 95.0, "mash_water_l": 16.0,
        "even": true, "drain_first": true})),
    responses((status = 200, description = "The sparge steps", body = Object,
        example = json!({"steps": [{"index": 0, "volume_l": 11.0, "action": "drain"},
            {"index": 1, "volume_l": 19.0, "action": "add"}],
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_sparge_plan(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::SpargePlanRequest {
        sparge_l: r.num("sparge_l", VOL),
        absorb_l: r.num("absorb_l", VOL),
        grain_kg: r.num("grain_kg", MASS),
        tun_l: r.num("tun_l", VOL),
        fill_pct: r.num("fill_pct", None),
        mash_water_l: r.num("mash_water_l", VOL),
        even: r.flag("even"),
        drain_first: r.flag("drain_first"),
    })?;
    run(
        &state,
        &ctx,
        "tool_sparge_plan",
        request,
        |ch, r| async move {
            proto::mash_service_client::MashServiceClient::new(ch)
                .sparge_plan(r)
                .await
        },
        |o| {
            let steps: Vec<Value> = o
                .steps
                .iter()
                .map(|s| {
                    json!({
                        "index": s.index,
                        "volume_l": s.volume_l,
                        "action": tools::enum_name!(proto::SpargeAction, "SPARGE_ACTION_",
                            s.action),
                    })
                })
                .collect();
            json!({"steps": steps})
        },
    )
    .await
}

/// The whole mash schedule: per-step water, temperatures and decoction volumes.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/mash-schedule",
    tag = "tools",
    operation_id = "tool_mash_schedule",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({
        "steps": [
            {"kind": "infusion", "temp_c": 66.0, "infusion_l": 15.0},
            {"kind": "infusion", "temp_c": 72.0, "infusion_l": 4.0}
        ],
        "grain_kg": 5.0, "grain_c": 20.0,
        "tun": {"mass_kg": 4.0, "specific_heat_cal": 0.12, "volume_l": 40.0},
        "deadspace_l": 1.0})),
    responses((status = 200, description = "The mash steps and the total mash water",
        body = Object,
        example = json!({"steps": [{"infusion_l": 15.0, "tun_addition_l": 1.0,
            "total_infusion_l": 16.0, "start_volume_l": 0.0, "start_c": 0.0,
            "infusion_c": 72.3, "decoction_l": 0.0, "above_boiling": false, "no_water": false}],
            "mash_water_l": 23.0, "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_mash_schedule(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::MashScheduleRequest {
        steps: steps(r),
        grain_kg: r.num("grain_kg", MASS),
        grain_c: r.num("grain_c", TEMP),
        tun: tools::tun(r),
        tun_c: r.opt("tun_c", TEMP),
        deadspace_l: r.opt("deadspace_l", VOL).unwrap_or(0.0),
        boil_c: r.opt("boil_c", TEMP),
        biab: r.flag("biab"),
        biab_volume_l: r.opt("biab_volume_l", VOL).unwrap_or(0.0),
    })?;
    run(
        &state,
        &ctx,
        "tool_mash_schedule",
        request,
        |ch, r| async move {
            proto::mash_service_client::MashServiceClient::new(ch)
                .mash_schedule(r)
                .await
        },
        |o| {
            let steps: Vec<Value> = o
                .steps
                .iter()
                .map(|s| {
                    json!({
                        "infusion_l": s.infusion_l,
                        "tun_addition_l": s.tun_addition_l,
                        "total_infusion_l": s.total_infusion_l,
                        "start_volume_l": s.start_volume_l,
                        "start_c": s.start_c,
                        "infusion_c": s.infusion_c,
                        "decoction_l": s.decoction_l,
                        "above_boiling": s.above_boiling,
                        "no_water": s.no_water,
                    })
                })
                .collect();
            json!({"steps": steps, "mash_water_l": o.mash_water_l})
        },
    )
    .await
}

/// Mash volume to pull and boil for a decoction step.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/decoction-volume",
    tag = "tools",
    operation_id = "tool_decoction_volume",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"target_c": 72.0,
        "mash_water_l": 15.0, "mash_c": 66.0, "grain_kg": 5.0,
        "tun": {"mass_kg": 4.0, "specific_heat_cal": 0.12, "volume_l": 40.0},
        "boil_c": 100.0})),
    responses((status = 200, description = "The decoction volume", body = Object,
        example = json!({"decoction_l": 3.2, "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_decoction_volume(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::DecoctionVolumeRequest {
        target_c: r.num("target_c", STEP),
        mash_water_l: r.num("mash_water_l", VOL),
        mash_c: r.num("mash_c", TEMP),
        grain_kg: r.num("grain_kg", MASS),
        tun: tools::tun(r),
        boil_c: r.opt("boil_c", TEMP),
    })?;
    run(
        &state,
        &ctx,
        "tool_decoction_volume",
        request,
        |ch, r| async move {
            proto::mash_service_client::MashServiceClient::new(ch)
                .decoction_volume(r)
                .await
        },
        |o| json!({"decoction_l": o.decoction_l}),
    )
    .await
}

/// Total brewing water for a recipe kind.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/total-water",
    tag = "tools",
    operation_id = "tool_total_water",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"kind": "all_grain",
        "has_boil_ingredients": true, "mash_water_l": 16.0, "sparge_l": 19.0,
        "topup_kettle_l": 1.0, "topup_fermenter_l": 2.0, "batch_l": 23.0,
        "preboil_l": 29.0})),
    responses((status = 200, description = "The total brewing water", body = Object,
        example = json!({"total_water_l": 38.0, "engine_version": "0.1.0",
            "source": "engine"})))
)]
pub async fn tool_total_water(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::TotalWaterRequest {
        kind: r.choice("kind", RECIPE_KIND, true),
        has_boil_ingredients: r.flag("has_boil_ingredients"),
        mash_water_l: r.num("mash_water_l", VOL),
        sparge_l: r.num("sparge_l", VOL),
        topup_kettle_l: r.num("topup_kettle_l", VOL),
        topup_fermenter_l: r.num("topup_fermenter_l", VOL),
        batch_l: r.num("batch_l", VOL),
        preboil_l: r.num("preboil_l", VOL),
    })?;
    run(
        &state,
        &ctx,
        "tool_total_water",
        request,
        |ch, r| async move {
            proto::mash_service_client::MashServiceClient::new(ch)
                .total_water(r)
                .await
        },
        |o| json!({"total_water_l": o.total_water_l}),
    )
    .await
}

/// The mash tool routes, wrapped with the sign-in layer only (no idempotency key: no write).
pub fn routes(state: &AppState) -> Router<AppState> {
    const T: &str = "/v1/workspaces/{ws}/tools";
    crate::authenticated(
        state,
        Router::new()
            .route(&format!("{T}/sparge-plan"), post(tool_sparge_plan))
            .route(&format!("{T}/mash-schedule"), post(tool_mash_schedule))
            .route(
                &format!("{T}/decoction-volume"),
                post(tool_decoction_volume),
            )
            .route(&format!("{T}/total-water"), post(tool_total_water)),
    )
}

pub(crate) mod spec {
    use crate::openapi::{OperationSpec, file_op};
    use crate::tools::spec::CALC;

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("tool_sparge_plan", None, None, CALC),
        file_op("tool_mash_schedule", None, None, CALC),
        file_op("tool_decoction_volume", None, None, CALC),
        file_op("tool_total_water", None, None, CALC),
    ];
}

/// Registry entry of this module: the routes, the `file_op` rows and the `OpenAPI` fragment.
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "tools_mash",
    routes,
    operations: spec::OPERATIONS,
    openapi,
};

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        tool_sparge_plan,
        tool_mash_schedule,
        tool_decoction_volume,
        tool_total_water
    ),
    tags((name = "tools", description = "Calculators and water tools on the engine (no recipe needed)"))
)]
struct MashToolsApi;

fn openapi() -> utoipa::openapi::OpenApi {
    <MashToolsApi as utoipa::OpenApi>::openapi()
}
