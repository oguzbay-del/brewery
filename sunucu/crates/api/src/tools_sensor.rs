//! Sensor tools (T3.2): device calibration and conversion on the engine.
//!
//! iSpindel angle -> SG polynomial calibration and conversion (`home::ispindel_cal`,
//! `home::ispindel_eval`) and Tilt bias calibration and application (`home::tilt_cal`,
//! `home::tilt_apply`). The engine does the maths and its own range checks; the API only
//! checks the shape of the body and the field limits of `common::catalog`.
//!
//! Permission: any member of the workspace (no extra permission). A tool call writes nothing
//! for the user, so it has no idempotency key.

#![allow(clippy::too_many_lines)]

use axum::{Json, Router, extract::State, routing::post};
use serde_json::{Value, json};
use utoipa::OpenApi as _;

use crate::{
    AppState,
    context::RequestContext,
    engine::proto,
    error::{ApiJson, ApiResult},
    modules::Module,
    tools::{Reader, SG, enum_name, read, run},
};

/// The module, as registered in `modules.rs`.
pub(crate) const MODULE: Module = Module {
    name: "tools_sensor",
    routes,
    openapi: SensorToolsDoc::openapi,
    operations: spec::OPERATIONS,
};

/// Longest list accepted by a sensor body.
const MAX_LIST: usize = 200;

/// The calibration warning names, lower-case.
fn warnings_json(codes: &[i32]) -> Value {
    let list: Vec<Value> = codes
        .iter()
        .map(|c| enum_name!(proto::CalibrationWarning, "CALIBRATION_WARNING_", *c))
        .collect();
    json!(list)
}

/// Reads a list of numbers of a body (`angles_deg`, `tilt_sg`).
fn numbers(r: &Reader<'_>, key: &str, limit: Option<&str>) -> Vec<f64> {
    match r.value.get(key) {
        None | Some(Value::Null) => Vec::new(),
        Some(Value::Array(items)) if items.len() <= MAX_LIST => items
            .iter()
            .enumerate()
            .filter_map(|(i, v)| {
                let Some(n) = v.as_f64() else {
                    r.fail(&format!("{key}/{i}"), "invalid_type");
                    return None;
                };
                if let Some(limit) = limit
                    && let Err(e) = common::catalog::validate(limit, n, None)
                {
                    r.fail(&format!("{key}/{i}"), e.code());
                    return None;
                }
                Some(n)
            })
            .collect(),
        Some(Value::Array(_)) => {
            r.fail(key, "too_many_items");
            Vec::new()
        }
        Some(_) => {
            r.fail(key, "invalid_type");
            Vec::new()
        }
    }
}

/// Reads an optional polynomial degree (`u32`, 1..=5). The default is the engine default 2.
fn degree(r: &Reader<'_>) -> Option<u32> {
    match r.value.get("degree") {
        None | Some(Value::Null) => None,
        Some(v) => {
            let Some(raw) = v.as_u64() else {
                r.fail("degree", "invalid_type");
                return None;
            };
            let Ok(n) = u32::try_from(raw) else {
                r.fail("degree", "out_of_range");
                return None;
            };
            if !(1..=5).contains(&n) {
                r.fail("degree", "out_of_range");
                return None;
            }
            Some(n)
        }
    }
}

// --- iSpindel ----------------------------------------------------------------------------------

/// Fits the iSpindel angle -> SG polynomial (`SG = Σ c_i·angle^i`).
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/ispindel-calibrate",
    tag = "tools",
    operation_id = "tool_ispindel_calibrate",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"points": [
        {"angle_deg": 25.0, "sg": 1.000},
        {"angle_deg": 38.2, "sg": 1.020},
        {"angle_deg": 49.0, "sg": 1.040},
        {"angle_deg": 58.7, "sg": 1.060},
        {"angle_deg": 66.5, "sg": 1.080}], "degree": 2})),
    responses((status = 200, description = "Polynomial coefficients and fit quality", body = Object,
        example = json!({"coefficients": [0.977, 0.0005, 1.5e-5], "r2": 0.9998,
            "max_residual_sg": 0.0007, "angle_min_deg": 25.0, "angle_max_deg": 66.5,
            "warnings": [], "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_ispindel_calibrate(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| {
        let points = r.list("points");
        if points.is_empty() {
            r.fail("points", "required");
        }
        let points: Vec<proto::IspindelPoint> = points
            .iter()
            .map(|p| proto::IspindelPoint {
                angle_deg: p.num("angle_deg", None),
                sg: p.num("sg", SG),
            })
            .collect();
        proto::CalibrateIspindelRequest {
            points,
            degree: degree(r),
        }
    })?;
    run(
        &state,
        &ctx,
        "tool_ispindel_calibrate",
        request,
        |ch, r| async move {
            proto::fermentation_service_client::FermentationServiceClient::new(ch)
                .calibrate_ispindel(r)
                .await
        },
        |o| {
            json!({
                "coefficients": o.coefficients,
                "r2": o.r2,
                "max_residual_sg": o.max_residual_sg,
                "angle_min_deg": o.angle_min_deg,
                "angle_max_deg": o.angle_max_deg,
                "warnings": warnings_json(&o.warnings),
            })
        },
    )
    .await
}

/// Converts iSpindel angles to SG with a stored calibration.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/ispindel-convert",
    tag = "tools",
    operation_id = "tool_ispindel_convert",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"coefficients": [0.977, 0.0005, 1.5e-5],
        "angle_min_deg": 25.0, "angle_max_deg": 66.5, "angles_deg": [25.0, 45.0, 66.5]})),
    responses((status = 200, description = "One SG per angle, in request order", body = Object,
        example = json!({"readings": [{"sg": 1.0, "warnings": []},
            {"sg": 1.032, "warnings": []}], "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_ispindel_convert(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| {
        let coefficients = numbers(r, "coefficients", None);
        if coefficients.is_empty() {
            r.fail("coefficients", "required");
        }
        let angles_deg = numbers(r, "angles_deg", None);
        if angles_deg.is_empty() {
            r.fail("angles_deg", "required");
        }
        proto::ConvertIspindelAnglesRequest {
            coefficients,
            angle_min_deg: r.num("angle_min_deg", None),
            angle_max_deg: r.num("angle_max_deg", None),
            angles_deg,
        }
    })?;
    run(
        &state,
        &ctx,
        "tool_ispindel_convert",
        request,
        |ch, r| async move {
            proto::fermentation_service_client::FermentationServiceClient::new(ch)
                .convert_ispindel_angles(r)
                .await
        },
        |o| {
            let readings: Vec<Value> = o
                .readings
                .iter()
                .map(|x| json!({"sg": x.sg, "warnings": warnings_json(&x.warnings)}))
                .collect();
            json!({"readings": readings})
        },
    )
    .await
}

// --- Tilt --------------------------------------------------------------------------------------

/// Fits the Tilt bias correction (`SG_flat = slope·SG_tilt + offset_sg`).
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/tilt-calibrate",
    tag = "tools",
    operation_id = "tool_tilt_calibrate",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"points": [
        {"tilt_sg": 1.002, "reference_sg": 1.000},
        {"tilt_sg": 1.030, "reference_sg": 1.0285},
        {"tilt_sg": 1.0545, "reference_sg": 1.052}]})),
    responses((status = 200, description = "The linear correction", body = Object,
        example = json!({"slope": 0.991, "offset_sg": 0.0071,
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_tilt_calibrate(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| {
        let points = r.list("points");
        if points.is_empty() {
            r.fail("points", "required");
        }
        let points: Vec<proto::TiltPoint> = points
            .iter()
            .map(|p| proto::TiltPoint {
                tilt_sg: p.num("tilt_sg", SG),
                reference_sg: p.num("reference_sg", SG),
            })
            .collect();
        proto::CalibrateTiltRequest { points }
    })?;
    run(
        &state,
        &ctx,
        "tool_tilt_calibrate",
        request,
        |ch, r| async move {
            proto::fermentation_service_client::FermentationServiceClient::new(ch)
                .calibrate_tilt(r)
                .await
        },
        |o| json!({"slope": o.slope, "offset_sg": o.offset_sg}),
    )
    .await
}

/// Applies a Tilt bias correction to raw readings.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/tilt-convert",
    tag = "tools",
    operation_id = "tool_tilt_convert",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"slope": 0.991,
        "offset_sg": 0.0071, "tilt_sg": [1.03, 1.0545]})),
    responses((status = 200, description = "Corrected SG, one per reading", body = Object,
        example = json!({"sg": [1.0285, 1.052],
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_tilt_convert(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| {
        let tilt_sg = numbers(r, "tilt_sg", SG);
        if tilt_sg.is_empty() {
            r.fail("tilt_sg", "required");
        }
        proto::ConvertTiltReadingsRequest {
            slope: r.num("slope", None),
            offset_sg: r.num("offset_sg", None),
            tilt_sg,
        }
    })?;
    run(
        &state,
        &ctx,
        "tool_tilt_convert",
        request,
        |ch, r| async move {
            proto::fermentation_service_client::FermentationServiceClient::new(ch)
                .convert_tilt_readings(r)
                .await
        },
        |o| json!({"sg": o.sg}),
    )
    .await
}

// --- routes and registry entry ---------------------------------------------------------------

/// The sensor tool routes, wrapped with the sign-in layer only.
pub fn routes(state: &AppState) -> Router<AppState> {
    const T: &str = "/v1/workspaces/{ws}/tools";
    crate::authenticated(
        state,
        Router::new()
            .route(
                &format!("{T}/ispindel-calibrate"),
                post(tool_ispindel_calibrate),
            )
            .route(
                &format!("{T}/ispindel-convert"),
                post(tool_ispindel_convert),
            )
            .route(&format!("{T}/tilt-calibrate"), post(tool_tilt_calibrate))
            .route(&format!("{T}/tilt-convert"), post(tool_tilt_convert)),
    )
}

pub(crate) mod spec {
    use crate::openapi::{OperationSpec, file_op};
    use crate::tools::spec::CALC;

    pub(crate) const OPERATIONS: &[OperationSpec] = &[
        file_op("tool_ispindel_calibrate", None, None, CALC),
        file_op("tool_ispindel_convert", None, None, CALC),
        file_op("tool_tilt_calibrate", None, None, CALC),
        file_op("tool_tilt_convert", None, None, CALC),
    ];
}

/// `OpenAPI` fragment of the sensor tools.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        tool_ispindel_calibrate,
        tool_ispindel_convert,
        tool_tilt_calibrate,
        tool_tilt_convert
    ),
    tags((name = "tools", description = "Calculators and water tools on the engine (no recipe needed)"))
)]
pub struct SensorToolsDoc;
