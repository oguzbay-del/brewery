//! Fermentation tool endpoints: `TrackFermentation`, `FermentationSchedule`,
//! `Spunding`, `CaskConditioning` and `NoChillIbu`. The engine does the maths; the API checks
//! the field limits of `common::catalog` and the shape of the body.

use utoipa::OpenApi as _;

use axum::{Json, Router, extract::State, routing::post};
use serde_json::{Value, json};

use crate::{
    AppState,
    context::RequestContext,
    engine::proto,
    error::{ApiJson, ApiResult},
    tools::{CO2, FG, MASS, OG, Reader, SG, TEMP, VOL, parse_enum, read, run},
};

/// Fermentation kind for the trigger default and the lagering rule.
const KIND: fn(&str) -> Option<i32> = parse_enum!(proto::FermentationKind, "FERMENTATION_KIND_");
/// Source of one gravity reading.
const READING_SOURCE: fn(&str) -> Option<i32> =
    parse_enum!(proto::GravityReadingSource, "GRAVITY_READING_SOURCE_");
/// Priming sugar of keg and cask conditioning.
const SUGAR: fn(&str) -> Option<i32> = parse_enum!(proto::ConditioningSugar, "CONDITIONING_SUGAR_");
/// No-chill extra-time mode.
const NO_CHILL_MODE: fn(&str) -> Option<i32> = parse_enum!(proto::NoChillMode, "NO_CHILL_MODE_");

/// A non-negative count from a JSON number (`u32`); a fraction is truncated.
fn count(v: Option<f64>) -> Option<u32> {
    v.map(|x| {
        if x.is_finite() && x >= 0.0 && x <= f64::from(u32::MAX) {
            #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
            {
                x as u32
            }
        } else {
            0
        }
    })
}

/// Readings of a batch, as they arrive.
fn readings(r: &Reader<'_>) -> Vec<proto::GravityReading> {
    r.list("readings")
        .iter()
        .map(|g| proto::GravityReading {
            time_h: g.num("time_h", None),
            sg: g.num("sg", SG),
            source: g.choice("source", READING_SOURCE, true),
        })
        .collect()
}

/// The JSON of a conditioning warning, with lower-case code and point names.
fn warning_json(w: &proto::ConditioningWarning) -> Value {
    json!({
        "code": crate::tools::enum_name!(proto::ConditioningWarningCode,
            "CONDITIONING_WARNING_CODE_", w.code),
        "point": crate::tools::enum_name!(proto::CarbonationPoint, "CARBONATION_POINT_",
            w.point),
        "temp_c": w.temp_c, "co2_vol": w.co2_vol, "peak_bar": w.peak_bar,
        "limit_bar": w.limit_bar,
    })
}

fn warnings_json(list: &[proto::ConditioningWarning]) -> Vec<Value> {
    list.iter().map(warning_json).collect()
}

/// `TrackFermentation`: forecast, trigger, progress and FG stability from one batch's readings.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/fermentation-track",
    tag = "tools",
    operation_id = "tool_fermentation_track",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"readings": [{"time_h": 48.0,
        "sg": 1.030, "source": "manual"}, {"time_h": 96.0, "sg": 1.018, "source": "manual"}],
        "has_device": false, "og_sg": 1.050, "fg_recipe_sg": 1.012, "kind": "ale"})),
    responses((status = 200, description = "Forecast, trigger and stability", body = Object,
        example = json!({"method": "manual", "hourly_median": [], "device": null,
            "manual": {"status": "estimate", "fg_measured_sg": null, "k_per_h": 0.0218,
                "finish_h": 210.8, "finish_min_days": 6, "finish_max_days": 11,
                "remaining_min_days": 2, "remaining_max_days": 7, "inconsistent": false},
            "fg_reference_sg": 1.012, "fg_reference_source": "recipe", "progress_pct": 84.21,
            "trigger": {"delta_sg": 0.002, "threshold_sg": 1.014, "triggered_at_h": null,
                "needs_confirmation": false, "predicted": "at", "predicted_at_h": 147.07,
                "predicted_min_days": 6, "predicted_max_days": 7,
                "predicted_remaining_min_days": 2, "predicted_remaining_max_days": 3},
            "stability": {"state": "not_stable", "slope_sg_per_day": null},
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_fermentation_track(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::TrackFermentationRequest {
        readings: readings(r),
        has_device: r.flag("has_device"),
        og_sg: r.num("og_sg", OG),
        fg_recipe_sg: r.num("fg_recipe_sg", FG),
        kind: r.choice("kind", KIND, true),
        trigger_delta_sg: r.opt("trigger_delta_sg", None),
        trigger_consecutive: count(r.opt("trigger_consecutive", None)),
        finish_eps_sg: r.opt("finish_eps_sg", None),
        min_points: count(r.opt("min_points", None)),
        min_drop_pct: r.opt("min_drop_pct", None),
        stable_window_h: r.opt("stable_window_h", None),
        stable_min_points: count(r.opt("stable_min_points", None)),
        lag_h: r.opt("lag_h", None),
        fg_sigma_sg: r.opt("fg_sigma_sg", None),
    })?;
    run(
        &state,
        &ctx,
        "tool_fermentation_track",
        request,
        |ch, r| async move {
            proto::fermentation_service_client::FermentationServiceClient::new(ch)
                .track_fermentation(r)
                .await
        },
        |o| {
            let hourly: Vec<Value> = o
                .hourly_median
                .iter()
                .map(|p| json!({"time_h": p.time_h, "sg": p.sg}))
                .collect();
            let device = o.device.as_ref().map_or(Value::Null, |d| {
                json!({
                    "ready": d.ready, "fg_sg": d.fg_sg, "fg_low_sg": d.fg_low_sg,
                    "fg_high_sg": d.fg_high_sg, "a_sg": d.a_sg, "k_per_h": d.k_per_h,
                    "finish_h": d.finish_h, "remaining_h": d.remaining_h,
                    "fg_warning": d.fg_warning, "finished": d.finished,
                })
            });
            let manual = o.manual.as_ref().map_or(Value::Null, |m| {
                json!({
                    "status": crate::tools::enum_name!(proto::ManualForecastStatus,
                        "MANUAL_FORECAST_STATUS_", m.status),
                    "fg_measured_sg": m.fg_measured_sg, "k_per_h": m.k_per_h,
                    "finish_h": m.finish_h, "finish_min_days": m.finish_min_days,
                    "finish_max_days": m.finish_max_days,
                    "remaining_min_days": m.remaining_min_days,
                    "remaining_max_days": m.remaining_max_days, "inconsistent": m.inconsistent,
                })
            });
            let trigger = o.trigger.as_ref().map_or(Value::Null, |t| {
                json!({
                    "delta_sg": t.delta_sg, "threshold_sg": t.threshold_sg,
                    "triggered_at_h": t.triggered_at_h,
                    "needs_confirmation": t.needs_confirmation,
                    "predicted": crate::tools::enum_name!(proto::PredictedTriggerState,
                        "PREDICTED_TRIGGER_STATE_", t.predicted),
                    "predicted_at_h": t.predicted_at_h,
                    "predicted_min_days": t.predicted_min_days,
                    "predicted_max_days": t.predicted_max_days,
                    "predicted_remaining_min_days": t.predicted_remaining_min_days,
                    "predicted_remaining_max_days": t.predicted_remaining_max_days,
                })
            });
            let stability = o.stability.as_ref().map_or(Value::Null, |s| {
                json!({
                    "state": crate::tools::enum_name!(proto::FgStabilityState,
                        "FG_STABILITY_STATE_", s.state),
                    "slope_sg_per_day": s.slope_sg_per_day,
                })
            });
            json!({
                "method": crate::tools::enum_name!(proto::FermentationForecastMethod,
                    "FERMENTATION_FORECAST_METHOD_", o.method),
                "hourly_median": hourly, "device": device, "manual": manual,
                "fg_reference_sg": o.fg_reference_sg,
                "fg_reference_source": crate::tools::enum_name!(proto::FgReferenceSource,
                    "FG_REFERENCE_SOURCE_", o.fg_reference_source),
                "progress_pct": o.progress_pct, "trigger": trigger, "stability": stability,
            })
        },
    )
    .await
}

/// `FermentationSchedule`: ramp durations, lagering suggestion and the default trigger offset.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/fermentation-schedule",
    tag = "tools",
    operation_id = "tool_fermentation_schedule",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"og_sg": 1.048, "kind": "lager",
        "ramps": [{"from_c": 15.0, "to_c": 2.0, "rate_c_per_day": 2.0}]})),
    responses((status = 200, description = "Ramp durations, lagering and the trigger offset",
        body = Object,
        example = json!({"ramp_h": [156.0], "lager_weeks": 6, "default_delta_sg": 0.004,
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_fermentation_schedule(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::FermentationScheduleRequest {
        og_sg: r.num("og_sg", OG),
        kind: r.choice("kind", KIND, true),
        ramps: r
            .list("ramps")
            .iter()
            .map(|m| proto::TemperatureRamp {
                from_c: m.num("from_c", TEMP),
                to_c: m.num("to_c", TEMP),
                rate_c_per_day: m.opt("rate_c_per_day", None),
            })
            .collect(),
        lager_points_per_week: count(r.opt("lager_points_per_week", None)),
        lager_min_weeks: count(r.opt("lager_min_weeks", None)),
        lager_max_weeks: count(r.opt("lager_max_weeks", None)),
    })?;
    run(
        &state,
        &ctx,
        "tool_fermentation_schedule",
        request,
        |ch, r| async move {
            proto::fermentation_service_client::FermentationServiceClient::new(ch)
                .fermentation_schedule(r)
                .await
        },
        |o| {
            json!({
                "ramp_h": o.ramp_h, "lager_weeks": o.lager_weeks,
                "default_delta_sg": o.default_delta_sg,
            })
        },
    )
    .await
}

/// Spunding: closing gravity, valve setting and warnings for a tank.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/spunding",
    tag = "tools",
    operation_id = "tool_spunding",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"target_co2_vol": 2.4, "temp_c": 20.0,
        "fg_expected_sg": 1.012, "tank_max_bar": 1.5})),
    responses((status = 200, description = "Closing gravity, valve setting and warnings",
        body = Object,
        example = json!({"residual_co2_vol": 0.85, "needed_co2_g_l": 3.1,
            "closing_sg": 1.0176, "points_before_fg": 5.6, "setting_bar": 1.0,
            "setting_psi": 14.5, "warnings": [], "blocked": false,
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_spunding(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::SpundingRequest {
        target_co2_vol: r.num("target_co2_vol", CO2),
        temp_c: r.num("temp_c", TEMP),
        fg_expected_sg: r.num("fg_expected_sg", FG),
        tank_max_bar: r.opt("tank_max_bar", None),
        fg_low_sg: r.opt("fg_low_sg", FG),
        fg_high_sg: r.opt("fg_high_sg", FG),
        wide_limit_units: r.opt("wide_limit_units", None).map(|v| {
            #[allow(clippy::cast_possible_truncation)]
            {
                v as i64
            }
        }),
    })?;
    run(
        &state,
        &ctx,
        "tool_spunding",
        request,
        |ch, r| async move {
            proto::brewery_service_client::BreweryServiceClient::new(ch)
                .spunding(r)
                .await
        },
        |o| {
            let warnings: Vec<Value> = o
                .warnings
                .iter()
                .map(|w| crate::tools::enum_name!(proto::SpundingWarning, "SPUNDING_WARNING_", *w))
                .collect();
            json!({
                "residual_co2_vol": o.residual_co2_vol,
                "needed_co2_g_l": o.needed_co2_g_l, "closing_sg": o.closing_sg,
                "points_before_fg": o.points_before_fg, "setting_bar": o.setting_bar,
                "setting_psi": o.setting_psi, "warnings": warnings, "blocked": o.blocked,
            })
        },
    )
    .await
}

/// `CaskConditioning`: priming sugar from remaining extract, finings dose and days.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/cask-conditioning",
    tag = "tools",
    operation_id = "tool_cask_conditioning",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"volume_l": 20.0, "co2_vol": 1.1,
        "fermentation_max_c": 20.0, "rack_sg": 1.014, "fg_reference_sg": 1.012,
        "sugar": "invert", "cellar_c": 12.0})),
    responses((status = 200, description = "Priming sugar, finings and conditioning days",
        body = Object,
        example = json!({"residual_co2_vol": 0.85, "from_extract_co2_vol": 1.0,
            "missing_co2_vol": -0.75, "sugar_g": 0.0, "sugar_g_per_l": 0.0, "excess": true,
            "warnings": [], "finings_ml": 40.0, "conditioning_days": 21.0,
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_cask_conditioning(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::CaskConditioningRequest {
        volume_l: r.num("volume_l", VOL),
        co2_vol: r.opt("co2_vol", CO2),
        fermentation_max_c: r.num("fermentation_max_c", TEMP),
        rack_sg: r.num("rack_sg", SG),
        fg_reference_sg: r.num("fg_reference_sg", FG),
        sugar: r.choice("sugar", SUGAR, true),
        dry_matter_fraction: r.opt("dry_matter_fraction", None),
        finings_ml_per_l: r.opt("finings_ml_per_l", None),
        cellar_c: r.num("cellar_c", TEMP),
        base_days: r.opt("base_days", None),
        base_temp_c: r.opt("base_temp_c", TEMP),
    })?;
    run(
        &state,
        &ctx,
        "tool_cask_conditioning",
        request,
        |ch, r| async move {
            proto::fermentation_service_client::FermentationServiceClient::new(ch)
                .cask_conditioning(r)
                .await
        },
        |o| {
            json!({
                "residual_co2_vol": o.residual_co2_vol,
                "from_extract_co2_vol": o.from_extract_co2_vol,
                "missing_co2_vol": o.missing_co2_vol, "sugar_g": o.sugar_g,
                "sugar_g_per_l": o.sugar_g_per_l, "excess": o.excess,
                "warnings": warnings_json(&o.warnings), "finings_ml": o.finings_ml,
                "conditioning_days": o.conditioning_days,
            })
        },
    )
    .await
}

/// `NoChillIbu`: the base IBU and the IBU with the no-chill extra standing time.
#[utoipa::path(
    post,
    path = "/v1/workspaces/{workspace_id}/tools/no-chill-ibu",
    tag = "tools",
    operation_id = "tool_no_chill_ibu",
    params(("workspace_id" = uuid::Uuid, Path, description = "Workspace")),
    request_body(content = Object, example = json!({"hops": [{"amount_g": 30.0,
        "alpha_pct": 5.5, "time_min": 60.0}, {"amount_g": 50.0, "alpha_pct": 12.0,
        "time_min": 5.0}], "boil_sg": 1.050, "volume_l": 20.0, "mode": "rule"})),
    responses((status = 200, description = "Base and no-chill IBU", body = Object,
        example = json!({"base_ibu": 25.0, "no_chill_ibu": 34.5, "extra_min": 20.0,
            "engine_version": "0.1.0", "source": "engine"})))
)]
pub async fn tool_no_chill_ibu(
    State(state): State<AppState>,
    ctx: RequestContext,
    ApiJson(body): ApiJson<Value>,
) -> ApiResult<Json<Value>> {
    let request = read(&body, |r| proto::NoChillIbuRequest {
        hops: r
            .list("hops")
            .iter()
            .map(|h| proto::NoChillHop {
                amount_g: h.num("amount_g", MASS),
                alpha_pct: h.num("alpha_pct", None),
                time_min: h.num("time_min", None),
            })
            .collect(),
        boil_sg: r.num("boil_sg", SG),
        volume_l: r.num("volume_l", VOL),
        mode: r.choice("mode", NO_CHILL_MODE, true),
        cube_fill_c: r.opt("cube_fill_c", TEMP),
        ambient_c: r.opt("ambient_c", TEMP),
        cube_l: r.opt("cube_l", VOL),
    })?;
    run(
        &state,
        &ctx,
        "tool_no_chill_ibu",
        request,
        |ch, r| async move {
            proto::fermentation_service_client::FermentationServiceClient::new(ch)
                .no_chill_ibu(r)
                .await
        },
        |o| {
            json!({
                "base_ibu": o.base_ibu, "no_chill_ibu": o.no_chill_ibu,
                "extra_min": o.extra_min,
            })
        },
    )
    .await
}

// --- routes and registry entry ---------------------------------------------------------------

pub(crate) mod spec {
    use crate::openapi::{OperationSpec, file_op};

    use crate::tools::spec::CALC;

    pub(super) const OPERATIONS: &[OperationSpec] = &[
        file_op("tool_fermentation_track", None, None, CALC),
        file_op("tool_fermentation_schedule", None, None, CALC),
        file_op("tool_spunding", None, None, CALC),
        file_op("tool_cask_conditioning", None, None, CALC),
        file_op("tool_no_chill_ibu", None, None, CALC),
    ];
}

/// The fermentation tool routes, wrapped with the sign-in layer only (no idempotency key).
pub fn routes(state: &AppState) -> Router<AppState> {
    const T: &str = "/v1/workspaces/{ws}/tools";
    crate::authenticated(
        state,
        Router::new()
            .route(
                &format!("{T}/fermentation-track"),
                post(tool_fermentation_track),
            )
            .route(
                &format!("{T}/fermentation-schedule"),
                post(tool_fermentation_schedule),
            )
            .route(&format!("{T}/spunding"), post(tool_spunding))
            .route(
                &format!("{T}/cask-conditioning"),
                post(tool_cask_conditioning),
            )
            .route(&format!("{T}/no-chill-ibu"), post(tool_no_chill_ibu)),
    )
}

/// `OpenAPI` fragment of this module.
#[derive(Debug, utoipa::OpenApi)]
#[openapi(
    paths(
        tool_fermentation_track,
        tool_fermentation_schedule,
        tool_spunding,
        tool_cask_conditioning,
        tool_no_chill_ibu
    ),
    tags((name = "tools", description = "Calculators and water tools on the engine (no recipe needed)"))
)]
struct ModuleDoc;

/// Registry entry (`crate::modules`).
pub const MODULE: crate::modules::Module = crate::modules::Module {
    name: "tools_ferm",
    routes,
    openapi: ModuleDoc::openapi,
    operations: spec::OPERATIONS,
};
