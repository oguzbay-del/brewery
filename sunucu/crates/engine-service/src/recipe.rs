//! `RecipeService` implementation: maps the metric wire request to `engine::recipe::RecipeInput`
//! (BeerSmith units) and computes the recipe summary (ADR-0005 items 2-5).

use engine::adjust::{self, AdjustTarget};
use engine::calibration::{self, Outcome};
use engine::density::{self, ColorUnit};
use engine::home::ScaleMode;
use engine::hops::{self, HopEquation};
use engine::recipe::{
    ABV_FORMULA, COLOR_FORMULA, Equipment, FG_FORMULA, Fermentable, FormulaRef, GrainType,
    GrainUse, Hop, HopForm, HopUse, Mash, MashStep, Misc, MiscUse, OG_FORMULA, Options,
    RecipeInput, RecipeType, StepKind, Yeast, YeastForm, ibu_formula, og_uses_pre_trub_volume,
};
use engine::scale::{ScaleTarget, scale_to_equipment};
use tonic::{Request, Response, Status};

use crate::convert;
use crate::proto::{
    self, AdjustToTargetRequest, AdjustToTargetResponse, CalculateRecipeRequest,
    CalibrateEfficiencyRequest, CalibrateEfficiencyResponse, CalibrationOutcome, RecipeSummary,
    ScaleRecipeRequest, ScaleRecipeResponse,
    recipe_service_server::{RecipeService, RecipeServiceServer},
};
use crate::status::{bad_request, from_engine};

/// Handler implementing the recipe gRPC service.
#[derive(Debug, Default, Clone, Copy)]
pub struct RecipeHandler;

/// Maps a proto enum value to the engine code (`N - 1`); UNSPECIFIED (0), negative or unknown
/// values are `INVALID_ARGUMENT` naming `field`.
pub(crate) fn engine_code<T>(
    field: &str,
    raw: i32,
    from_code: impl FnOnce(i64) -> engine::Result<T>,
) -> Result<T, Status> {
    if raw <= 0 {
        return Err(bad_request(
            "enum value must be specified",
            field,
            "must not be UNSPECIFIED",
        ));
    }
    from_code(i64::from(raw) - 1)
        .map_err(|_| bad_request("unknown enum value", field, "unknown enum value"))
}

fn require<'a, T>(field: &str, value: Option<&'a T>) -> Result<&'a T, Status> {
    value.ok_or_else(|| bad_request("message is required", field, "must be set"))
}

fn map_fermentable(i: usize, f: &proto::Fermentable) -> Result<Fermentable, Status> {
    Ok(Fermentable {
        name: f.name.clone(),
        amount_oz: convert::kg_to_oz(f.amount_kg),
        yield_pct: f.yield_pct,
        color_srm: f.color_srm,
        kind: engine_code(
            &format!("fermentables[{i}].kind"),
            f.kind,
            GrainType::from_code,
        )?,
        usage: engine_code(
            &format!("fermentables[{i}].usage"),
            f.usage,
            GrainUse::from_code,
        )?,
        not_fermentable: f.not_fermentable,
        late_extract_min: f.late_extract_min,
        max_in_batch_pct: f.max_in_batch_pct,
        ibu_gal_per_lb: convert::ibu_l_per_kg_to_gal_per_lb(f.ibu_l_per_kg),
    })
}

fn map_hop(i: usize, h: &proto::Hop) -> Result<Hop, Status> {
    let form = engine_code(&format!("hops[{i}].form"), h.form, HopForm::from_code)?;
    // Amounts of the extract forms are mL, all others g.
    let amount_oz = if matches!(form, HopForm::Co2Extract | HopForm::IsomerizedExtract) {
        convert::ml_to_floz(h.amount)
    } else {
        convert::g_to_oz(h.amount)
    };
    Ok(Hop {
        amount_oz,
        alpha_pct: h.alpha_pct,
        form,
        usage: engine_code(&format!("hops[{i}].usage"), h.usage, HopUse::from_code)?,
        time_min: h.time_min,
        whirlpool_temp_f: convert::c_to_f(h.whirlpool_temp_c),
    })
}

fn map_yeast(y: &proto::RecipeYeast) -> Yeast {
    Yeast {
        min_attenuation_pct: y.min_attenuation_pct,
        max_attenuation_pct: y.max_attenuation_pct,
        tolerance_abv_pct: y.tolerance_abv_pct,
        add_to_secondary: y.add_to_secondary,
        form: YeastForm::Liquid,
        total_cells_billion: 0.0,
        viable_cells_billion: 0.0,
        packs: 0.0,
        viability_pct: 0.0,
        use_packages: true,
        amount_oz: 0.0,
        cells_per_ml_billion: 0.0,
        dry_pitch_rate_g_per_hl: 0.0,
    }
}

fn map_options(o: Option<&proto::RecipeOptions>) -> Options {
    let mut out = Options::default();
    let Some(o) = o else { return out };
    if let Some(v) = o.steep_efficiency_pct {
        out.steep_efficiency_pct = v;
    }
    if let Some(v) = o.mash_fg_adjust {
        out.mash_fg_adjust = v;
    }
    if let Some(v) = o.mash_fg_adj_temp_c {
        out.mash_fg_adj_temp_f = convert::c_to_f(v);
    }
    if let Some(v) = o.mash_fg_adj_slope_pct_per_c {
        out.mash_fg_adj_slope_pct_per_f = convert::per_c_to_per_f(v);
    }
    if let Some(v) = o.hop_first_wort_adj_pct {
        out.hop.first_wort_adj_pct = v;
    }
    if let Some(v) = o.hop_type_adj {
        out.hop.type_adj = v;
    }
    if let Some(v) = o.hop_leaf_adj_pct {
        out.hop.leaf_adj_pct = v;
    }
    if let Some(v) = o.hop_plug_adj_pct {
        out.hop.plug_adj_pct = v;
    }
    if let Some(v) = o.hop_pellet_adj_pct {
        out.hop.pellet_adj_pct = v;
    }
    if let Some(v) = o.hop_mash_adj_pct {
        out.hop.mash_adj_pct = v;
    }
    out
}

/// Maps the request to the engine input; the boil volume for IBU is read from the result.
/// Brewhouse efficiency of the request. Both split fields (Home advanced mode) set: their
/// product. One set: error, because half a split has no meaning. None set: `efficiency_pct`.
fn efficiency_pct(r: &CalculateRecipeRequest) -> Result<f64, Status> {
    split_or_single(
        r.efficiency_pct,
        r.conversion_efficiency_pct,
        r.lauter_efficiency_pct,
    )
}

fn split_or_single(
    efficiency_pct: f64,
    conversion: Option<f64>,
    lauter: Option<f64>,
) -> Result<f64, Status> {
    match (conversion, lauter) {
        (None, None) => Ok(efficiency_pct),
        (Some(c), Some(l)) => density::split_efficiency_pct(c, l).map_err(|e| from_engine(&e)),
        (Some(_), None) => Err(bad_request(
            "efficiency split is incomplete",
            "lauter_efficiency_pct",
            "must be set with conversion_efficiency_pct",
        )),
        (None, Some(_)) => Err(bad_request(
            "efficiency split is incomplete",
            "conversion_efficiency_pct",
            "must be set with lauter_efficiency_pct",
        )),
    }
}

/// The pre-trub volume of the equipment, litres: the stored value when it is positive, else
/// batch plus trub loss (spec 05 §5.5, `PreTrubLossVolFunc`). Extract recipes take their OG
/// volume from it (spec 01 §3.3), so an unset value must not give the volume 0 (#1885).
fn pre_trub_l(eq: &proto::Equipment, batch_volume_l: f64) -> f64 {
    if eq.pre_trub_loss_l > 0.0 {
        eq.pre_trub_loss_l
    } else {
        engine::mash::pre_trub_vol(batch_volume_l, eq.trub_loss_l)
    }
}

fn map_equipment(eq: &proto::Equipment, batch_volume_l: f64) -> Equipment {
    Equipment {
        trub_loss_floz: convert::l_to_floz(eq.trub_loss_l),
        pre_trub_loss_floz: convert::l_to_floz(pre_trub_l(eq, batch_volume_l)),
        altitude_ft: convert::m_to_ft(eq.altitude_m),
        hop_util_pct: eq.hop_util_pct,
        whirlpool_carry: eq.whirlpool_carry,
        whirlpool_time_min: eq.whirlpool_time_min,
    }
}

fn to_engine(r: &CalculateRecipeRequest) -> Result<RecipeInput, Status> {
    let eq = require("equipment", r.equipment.as_ref())?;
    let mash = require("mash", r.mash.as_ref())?;
    let kind = engine_code("kind", r.kind, RecipeType::from_code)?;
    // Bound the lists before iterating so the per-item error path stays cheap; the engine
    // `validate()` repeats the check.
    for (name, len) in [
        ("fermentables", r.fermentables.len()),
        ("hops", r.hops.len()),
        ("yeasts", r.yeasts.len()),
        ("miscs", r.miscs.len()),
        ("mash.steps", mash.steps.len()),
    ] {
        if len > engine::recipe::MAX_LIST_LEN {
            return Err(bad_request(
                "too many items",
                name,
                "too many items (max 128)",
            ));
        }
    }
    let fermentables = r
        .fermentables
        .iter()
        .enumerate()
        .map(|(i, f)| map_fermentable(i, f))
        .collect::<Result<Vec<_>, _>>()?;
    let hops = r
        .hops
        .iter()
        .enumerate()
        .map(|(i, h)| map_hop(i, h))
        .collect::<Result<Vec<_>, _>>()?;
    let miscs = r
        .miscs
        .iter()
        .enumerate()
        .map(|(i, m)| {
            Ok(Misc {
                usage: engine_code(&format!("miscs[{i}].usage"), m.usage, MiscUse::from_code)?,
                time_min: m.time_min,
            })
        })
        .collect::<Result<Vec<_>, Status>>()?;
    let steps = mash
        .steps
        .iter()
        .enumerate()
        .map(|(i, s)| {
            Ok(MashStep {
                kind: engine_code(
                    &format!("mash.steps[{i}].kind"),
                    s.kind,
                    StepKind::from_code,
                )?,
                temp_f: convert::c_to_f(s.temp_c),
                infusion_floz: convert::l_to_floz(s.infusion_l),
            })
        })
        .collect::<Result<Vec<_>, Status>>()?;
    Ok(RecipeInput {
        kind,
        volume_floz: convert::l_to_floz(r.batch_volume_l),
        boil_vol_floz: convert::l_to_floz(r.boil_volume_l),
        boil_time_min: r.boil_time_min,
        efficiency_pct: efficiency_pct(r)?,
        equipment: map_equipment(eq, r.batch_volume_l),
        fermentables,
        hops,
        yeasts: r.yeasts.iter().map(map_yeast).collect(),
        miscs,
        mash: Mash {
            grain_weight_oz: convert::kg_to_oz(mash.grain_weight_kg),
            biab: mash.biab,
            steps,
        },
        options: map_options(r.options.as_ref()),
    })
}

fn ibu_equation(raw: i32) -> Result<HopEquation, Status> {
    match proto::IbuEquation::try_from(raw) {
        Ok(proto::IbuEquation::Tinseth) => Ok(HopEquation::Tinseth),
        Ok(proto::IbuEquation::Rager) => Ok(HopEquation::Rager),
        Ok(proto::IbuEquation::Garetz) => Ok(HopEquation::Garetz),
        Ok(proto::IbuEquation::Unspecified) | Err(_) => Err(bad_request(
            "IBU equation must be specified",
            "ibu_equation",
            "must be TINSETH, RAGER or GARETZ",
        )),
    }
}

/// A non-finite result is an error, never a NaN response.
fn finite(field: &str, v: f64) -> Result<f64, Status> {
    if v.is_finite() {
        Ok(v)
    } else {
        Err(Status::invalid_argument(format!(
            "{field} is not finite for this recipe"
        )))
    }
}

fn summarize(r: &CalculateRecipeRequest) -> Result<RecipeSummary, Status> {
    let equation = ibu_equation(r.ibu_equation)?;
    let input = to_engine(r)?;
    input.validate().map_err(|e| from_engine(&e))?;
    let mut summary = summarize_input(&input, equation)?;
    summary.formulas = result_formulas(r, &input, equation, &summary);
    let weights: Vec<f64> = r.fermentables.iter().map(|f| f.amount_kg).collect();
    summary.fermentable_share_pct = engine::home::grist_share_pct(&weights);
    Ok(summary)
}

fn formula_input(name: &str, value: f64, unit: &str) -> proto::FormulaInput {
    proto::FormulaInput {
        name: name.to_owned(),
        value,
        unit: unit.to_owned(),
    }
}

fn result_formula(
    metric: &str,
    formula: FormulaRef,
    inputs: Vec<proto::FormulaInput>,
) -> proto::ResultFormula {
    proto::ResultFormula {
        metric: metric.to_owned(),
        formula_id: formula.id.to_owned(),
        formula_name: formula.name.to_owned(),
        inputs,
    }
}

/// The formula of each main result with its scalar input values in the metric units of the
/// request (owner decision K39): no intermediate values, steps or warnings. `input` gives the
/// brewhouse efficiency after the Home split (spec 08 §4.3) and the steep efficiency default.
fn result_formulas(
    r: &CalculateRecipeRequest,
    input: &RecipeInput,
    equation: HopEquation,
    s: &RecipeSummary,
) -> Vec<proto::ResultFormula> {
    let eq = r.equipment.unwrap_or_default();
    let volume = if og_uses_pre_trub_volume(input.kind) {
        formula_input("pre_trub_loss_l", pre_trub_l(&eq, r.batch_volume_l), "L")
    } else {
        formula_input("batch_volume_l", r.batch_volume_l, "L")
    };
    let efficiency = formula_input("efficiency_pct", input.efficiency_pct, "%");
    let steep = formula_input(
        "steep_efficiency_pct",
        input.options.steep_efficiency_pct,
        "%",
    );
    vec![
        result_formula(
            "og",
            OG_FORMULA,
            vec![volume.clone(), efficiency.clone(), steep.clone()],
        ),
        result_formula("fg", FG_FORMULA, vec![volume, efficiency, steep]),
        result_formula(
            "abv",
            ABV_FORMULA,
            vec![
                formula_input("og_sg", s.og_sg, "SG"),
                formula_input("fg_sg", s.fg_sg, "SG"),
            ],
        ),
        result_formula(
            "ibu",
            ibu_formula(equation),
            vec![
                formula_input("batch_volume_l", r.batch_volume_l, "L"),
                formula_input("trub_loss_l", eq.trub_loss_l, "L"),
                formula_input("boil_volume_l", r.boil_volume_l, "L"),
                formula_input("boil_time_min", r.boil_time_min, "min"),
                formula_input("altitude_m", eq.altitude_m, "m"),
                formula_input("hop_util_pct", eq.hop_util_pct, "%"),
            ],
        ),
        result_formula(
            "color",
            COLOR_FORMULA,
            vec![
                formula_input("batch_volume_l", r.batch_volume_l, "L"),
                formula_input("trub_loss_l", eq.trub_loss_l, "L"),
            ],
        ),
    ]
}

fn summarize_input(input: &RecipeInput, equation: HopEquation) -> Result<RecipeSummary, Status> {
    let e = |err: engine::Error| from_engine(&err);

    let og = finite("og_sg", density::recipe_og(input))?;
    let fg = finite("fg_sg", density::recipe_fg(input))?;
    let virtual_og = finite("virtual_og_sg", density::recipe_virtual_og(input))?;
    let pre_boil = finite("pre_boil_sg", density::est_post_mash_og(input))?;
    let abv = finite("abv_pct", density::abv(og, fg).map_err(e)?)?;
    let abw = finite("abw_pct", density::abw(og, fg).map_err(e)?)?;
    let ibu = finite(
        "ibu",
        hops::recipe_ibu(input, equation, input.boil_vol_floz).map_err(e)?,
    )?;
    let srm = finite(
        "color_srm",
        density::recipe_color_checked(input).map_err(e)?,
    )?;
    let ebc = finite(
        "color_ebc",
        density::convert_color(srm, ColorUnit::Srm, ColorUnit::Ebc).map_err(e)?,
    )?;
    let mash_eff = finite(
        "mash_efficiency_pct",
        density::recipe_est_mash_efficiency(input),
    )?;
    let kcal = finite(
        "energy_kcal_per_100ml",
        convert::per_12floz_to_per_100ml(density::calories_total(og, fg).map_err(e)?),
    )?;
    let carbs_g = finite(
        "carbohydrates_g_per_100ml",
        convert::per_12floz_to_per_100ml(density::carbohydrates_grams(
            density::calories_carbs(og, fg).map_err(e)?,
        )),
    )?;
    Ok(RecipeSummary {
        og_sg: og,
        fg_sg: fg,
        virtual_og_sg: virtual_og,
        pre_boil_sg: pre_boil,
        abv_pct: abv,
        abw_pct: abw,
        ibu,
        color_srm: srm,
        color_ebc: ebc,
        mash_efficiency_pct: mash_eff,
        energy_kcal_per_100ml: kcal,
        carbohydrates_g_per_100ml: carbs_g,
        formulas: Vec::new(),
        fermentable_share_pct: Vec::new(),
    })
}

/// Engine target of an `AdjustToTarget` request.
fn adjust_target(r: &AdjustToTargetRequest) -> Result<AdjustTarget, Status> {
    let value = r.value;
    if !value.is_finite() {
        return Err(bad_request(
            "value must be finite",
            "value",
            "must be finite",
        ));
    }
    match proto::AdjustTarget::try_from(r.target) {
        Ok(proto::AdjustTarget::Og) => Ok(AdjustTarget::Og(value)),
        Ok(proto::AdjustTarget::Ibu) => Ok(AdjustTarget::Ibu(value)),
        Ok(proto::AdjustTarget::Color) => Ok(AdjustTarget::ColorSrm(value)),
        Ok(proto::AdjustTarget::Unspecified) | Err(_) => Err(bad_request(
            "target must be specified",
            "target",
            "must be OG, IBU or COLOR",
        )),
    }
}

/// Hop amount on the wire: g, or mL for the extract forms (inverse of `map_hop`).
fn hop_amount_out(h: &Hop) -> f64 {
    if matches!(h.form, HopForm::Co2Extract | HopForm::IsomerizedExtract) {
        convert::floz_to_ml(h.amount_oz)
    } else {
        convert::oz_to_g(h.amount_oz)
    }
}

fn adjust(r: &AdjustToTargetRequest) -> Result<AdjustToTargetResponse, Status> {
    let recipe = require("recipe", r.recipe.as_ref())?;
    let equation = ibu_equation(recipe.ibu_equation)?;
    let target = adjust_target(r)?;
    let input = to_engine(recipe)?;
    input.validate().map_err(|e| from_engine(&e))?;
    let done = adjust::adjust_to_target(&input, target, equation).map_err(|e| from_engine(&e))?;
    let status = match done.status {
        adjust::AdjustStatus::Adjusted => proto::AdjustStatus::Adjusted,
        adjust::AdjustStatus::Unchanged => proto::AdjustStatus::Unchanged,
        adjust::AdjustStatus::OutOfRange => proto::AdjustStatus::OutOfRange,
        adjust::AdjustStatus::NotApplicable => proto::AdjustStatus::NotApplicable,
        adjust::AdjustStatus::Failed => proto::AdjustStatus::Failed,
    };
    let fermentable_amounts_kg = done
        .recipe
        .fermentables
        .iter()
        .map(|g| finite("fermentable_amounts_kg", convert::oz_to_kg(g.amount_oz)))
        .collect::<Result<Vec<_>, _>>()?;
    let hop_amounts = done
        .recipe
        .hops
        .iter()
        .map(|h| finite("hop_amounts", hop_amount_out(h)))
        .collect::<Result<Vec<_>, _>>()?;
    Ok(AdjustToTargetResponse {
        status: status as i32,
        fermentable_amounts_kg,
        hop_amounts,
        summary: Some({
            let mut summary = summarize_input(&done.recipe, equation)?;
            summary.formulas = result_formulas(recipe, &done.recipe, equation, &summary);
            summary
        }),
        reached: done.reached,
        color_min_srm: done.color_range.map(|c| c.lo_srm),
        color_max_srm: done.color_range.map(|c| c.hi_srm),
    })
}

fn scale_mode(raw: i32) -> Result<ScaleMode, Status> {
    match proto::ScaleMode::try_from(raw) {
        Ok(proto::ScaleMode::Target) => Ok(ScaleMode::Target),
        Ok(proto::ScaleMode::Ratio) => Ok(ScaleMode::Ratio),
        Ok(proto::ScaleMode::Unspecified) | Err(_) => Err(bad_request(
            "scale mode must be specified",
            "mode",
            "must be TARGET or RATIO",
        )),
    }
}

/// Scales the source recipe to the target (spec 07 §4) with `engine::scale`.
fn scale(r: &ScaleRecipeRequest) -> Result<ScaleRecipeResponse, Status> {
    let recipe = require("recipe", r.recipe.as_ref())?;
    let equation = ibu_equation(recipe.ibu_equation)?;
    let mode = scale_mode(r.mode)?;
    let eq = require("equipment", r.equipment.as_ref())?;
    let input = to_engine(recipe)?;
    input.validate().map_err(|e| from_engine(&e))?;
    let target = ScaleTarget {
        volume_floz: convert::l_to_floz(finite("batch_volume_l", r.batch_volume_l)?),
        boil_vol_floz: convert::l_to_floz(finite("boil_volume_l", r.boil_volume_l)?),
        efficiency_pct: finite(
            "efficiency_pct",
            split_or_single(
                r.efficiency_pct,
                r.conversion_efficiency_pct,
                r.lauter_efficiency_pct,
            )?,
        )?,
        equipment: map_equipment(eq, r.batch_volume_l),
        mode,
    };
    let mut check = input.clone();
    check.equipment = target.equipment.clone();
    check.validate().map_err(|e| from_engine(&e))?;
    let done = scale_to_equipment(&input, &target, equation).map_err(|e| from_engine(&e))?;
    let fermentable_amounts_kg = done
        .recipe
        .fermentables
        .iter()
        .map(|g| finite("fermentable_amounts_kg", convert::oz_to_kg(g.amount_oz)))
        .collect::<Result<Vec<_>, _>>()?;
    let hop_amounts = done
        .recipe
        .hops
        .iter()
        .map(|h| finite("hop_amounts", hop_amount_out(h)))
        .collect::<Result<Vec<_>, _>>()?;
    let mash_infusion_l = done
        .recipe
        .mash
        .steps
        .iter()
        .map(|s| finite("mash_infusion_l", convert::floz_to_l(s.infusion_floz)))
        .collect::<Result<Vec<_>, _>>()?;
    Ok(ScaleRecipeResponse {
        volume_ratio: finite("volume_ratio", done.volume_ratio)?,
        fermentable_amounts_kg,
        hop_amounts,
        misc_factor: finite("misc_factor", done.misc_factor)?,
        salt_factor: finite("salt_factor", done.salt_factor)?,
        yeast_factor: finite("yeast_factor", done.yeast_factor)?,
        mash_infusion_l,
        og_reached: done.og_reached,
        ibu_reached: done.ibu_reached,
    })
}

/// Most batches of one calibration request.
const MAX_CALIBRATION_BATCHES: usize = 20;

fn calibrate(r: &CalibrateEfficiencyRequest) -> Result<CalibrateEfficiencyResponse, Status> {
    if r.batches.len() > MAX_CALIBRATION_BATCHES {
        return Err(bad_request(
            "too many items",
            "batches",
            "too many items (max 20)",
        ));
    }
    let mut measured = Vec::with_capacity(r.batches.len());
    for batch in &r.batches {
        let input = to_engine(require("batches.recipe", batch.recipe.as_ref())?)?;
        input.validate().map_err(|e| from_engine(&e))?;
        for (field, v) in [
            ("batches.og_sg", batch.og_sg),
            ("batches.volume_l", batch.volume_l),
        ] {
            if !(v.is_finite() && v > 0.0) {
                return Err(bad_request("invalid measurement", field, "must be above 0"));
            }
        }
        measured.push(finite(
            "batch_efficiency_pct",
            density::recipe_actual_efficiency(
                &input,
                batch.og_sg,
                convert::l_to_floz(batch.volume_l),
            ),
        )?);
    }
    let current = finite("current_efficiency_pct", r.current_efficiency_pct)?;
    let (outcome, suggested) = match calibration::suggest(current, &measured) {
        Outcome::Suggested(v) => (CalibrationOutcome::Suggested, Some(v)),
        Outcome::NotEnoughBatches => (CalibrationOutcome::NotEnoughBatches, None),
        Outcome::InconsistentBatches => (CalibrationOutcome::InconsistentBatches, None),
        Outcome::NoConsistentDifference => (CalibrationOutcome::NoConsistentDifference, None),
    };
    Ok(CalibrateEfficiencyResponse {
        batch_efficiency_pct: measured,
        suggested_efficiency_pct: suggested,
        outcome: outcome.into(),
    })
}

#[tonic::async_trait]
impl RecipeService for RecipeHandler {
    async fn calculate(
        &self,
        request: Request<CalculateRecipeRequest>,
    ) -> Result<Response<RecipeSummary>, Status> {
        summarize(&request.into_inner()).map(Response::new)
    }

    async fn adjust_to_target(
        &self,
        request: Request<AdjustToTargetRequest>,
    ) -> Result<Response<AdjustToTargetResponse>, Status> {
        adjust(request.get_ref()).map(Response::new)
    }

    async fn scale(
        &self,
        request: Request<ScaleRecipeRequest>,
    ) -> Result<Response<ScaleRecipeResponse>, Status> {
        scale(request.get_ref()).map(Response::new)
    }

    async fn calibrate_efficiency(
        &self,
        request: Request<CalibrateEfficiencyRequest>,
    ) -> Result<Response<CalibrateEfficiencyResponse>, Status> {
        calibrate(request.get_ref()).map(Response::new)
    }
}

/// Builds the tonic server wrapper for the recipe handler.
#[must_use]
pub fn server() -> RecipeServiceServer<RecipeHandler> {
    RecipeServiceServer::new(RecipeHandler)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::proto::{
        CalculateRecipeRequest, Equipment as PEquipment, Fermentable as PFermentable, Hop as PHop,
        IbuEquation, Mash as PMash, MashStep as PMashStep, RecipeYeast as PYeast,
    };
    use tonic::Code;

    const TOL: f64 = 1e-9;

    /// BeerSmith code (engine) to proto enum value.
    fn p(code: i32) -> i32 {
        code + 1
    }

    #[allow(clippy::too_many_arguments)]
    fn ferm(name: &str, oz: f64, yield_pct: f64, srm: f64, kind: i32, usage: i32) -> PFermentable {
        PFermentable {
            name: name.into(),
            amount_kg: convert::oz_to_kg(oz),
            yield_pct,
            color_srm: srm,
            kind: p(kind),
            usage: p(usage),
            not_fermentable: false,
            late_extract_min: 0.0,
            max_in_batch_pct: 100.0,
            ibu_l_per_kg: 0.0,
        }
    }

    fn hop(oz: f64, alpha: f64, form: i32, usage: i32, time: f64) -> PHop {
        let amount = if form >= 3 {
            convert::floz_to_ml(oz)
        } else {
            convert::oz_to_g(oz)
        };
        PHop {
            amount,
            alpha_pct: alpha,
            form: p(form),
            usage: p(usage),
            time_min: time,
            whirlpool_temp_c: convert::f_to_c(176.0),
        }
    }

    fn yeast(min: f64, max: f64, tol: f64) -> PYeast {
        PYeast {
            min_attenuation_pct: min,
            max_attenuation_pct: max,
            tolerance_abv_pct: tol,
            add_to_secondary: false,
        }
    }

    fn equipment(trub_floz: f64, pre_trub_floz: f64) -> PEquipment {
        PEquipment {
            trub_loss_l: convert::floz_to_l(trub_floz),
            pre_trub_loss_l: convert::floz_to_l(pre_trub_floz),
            altitude_m: 0.0,
            hop_util_pct: 100.0,
            whirlpool_carry: false,
            whirlpool_time_min: 0.0,
        }
    }

    /// 01.json `recipe_og`/`recipe_fg`, note `tarif=ornek_ag`.
    fn ornek_ag() -> CalculateRecipeRequest {
        CalculateRecipeRequest {
            kind: p(2),
            batch_volume_l: convert::floz_to_l(704.0),
            boil_volume_l: 0.0,
            boil_time_min: 60.0,
            efficiency_pct: 72.0,
            equipment: Some(equipment(0.0, 0.0)),
            fermentables: vec![
                ferm("2-row", 160.0, 80.0, 2.0, 0, 0),
                ferm("Crystal", 16.0, 72.0, 60.0, 0, 0),
                ferm("Corn sugar", 16.0, 100.0, 0.0, 2, 2),
            ],
            hops: vec![],
            yeasts: vec![yeast(73.0, 77.0, 10.0)],
            miscs: vec![],
            mash: Some(PMash {
                grain_weight_kg: 0.0,
                biab: false,
                steps: vec![PMashStep {
                    kind: p(0),
                    temp_c: convert::f_to_c(152.0),
                    infusion_l: convert::floz_to_l(10.0),
                }],
            }),
            options: None,
            ibu_equation: IbuEquation::Tinseth as i32,
            conversion_efficiency_pct: None,
            lauter_efficiency_pct: None,
        }
    }

    /// 01.json, note `tarif=steep25` (extract recipe, steep efficiency 25).
    fn steep25() -> CalculateRecipeRequest {
        CalculateRecipeRequest {
            kind: p(0),
            batch_volume_l: convert::floz_to_l(640.0),
            boil_volume_l: 0.0,
            boil_time_min: 60.0,
            efficiency_pct: 72.0,
            equipment: Some(equipment(64.0, 704.0)),
            fermentables: vec![
                ferm("LME", 96.0, 78.0, 8.0, 1, 2),
                ferm("Crystal steep", 24.0, 72.0, 40.0, 0, 1),
                ferm("Roast steep", 8.0, 70.0, 400.0, 3, 1),
            ],
            hops: vec![],
            yeasts: vec![yeast(70.0, 78.0, 11.0)],
            miscs: vec![],
            mash: Some(PMash::default()),
            options: Some(proto::RecipeOptions {
                steep_efficiency_pct: Some(25.0),
                ..Default::default()
            }),
            ibu_equation: IbuEquation::Tinseth as i32,
            conversion_efficiency_pct: None,
            lauter_efficiency_pct: None,
        }
    }

    /// 02.json `recipe_ibu`, note `carry + rakım` (equation 0, 3000 ft, whirlpool carry).
    fn ibu_recipe() -> CalculateRecipeRequest {
        let mut eq = equipment(0.0, 0.0);
        eq.altitude_m = convert::ft_to_m(3000.0);
        eq.whirlpool_carry = true;
        eq.whirlpool_time_min = 20.0;
        CalculateRecipeRequest {
            kind: p(2),
            batch_volume_l: convert::floz_to_l(640.0),
            boil_volume_l: convert::floz_to_l(768.0),
            boil_time_min: 60.0,
            efficiency_pct: 72.0,
            equipment: Some(eq),
            fermentables: vec![
                ferm("pale", 160.0, 80.0, 2.0, 0, 0),
                ferm("munich", 32.0, 75.0, 9.0, 0, 0),
            ],
            hops: vec![
                hop(1.0, 12.0, 0, 0, 60.0),
                hop(1.5, 5.5, 1, 0, 15.0),
                hop(1.0, 6.0, 0, 3, 90.0),
                hop(2.0, 4.0, 2, 4, 15.0),
                hop(1.0, 9.0, 0, 1, 0.0),
                hop(0.5, 14.0, 0, 2, 60.0),
                hop(0.1, 50.0, 4, 0, 0.0),
            ],
            yeasts: vec![],
            miscs: vec![],
            mash: Some(PMash::default()),
            options: None,
            ibu_equation: IbuEquation::Tinseth as i32,
            conversion_efficiency_pct: None,
            lauter_efficiency_pct: None,
        }
    }

    async fn calc(r: CalculateRecipeRequest) -> Result<RecipeSummary, Status> {
        RecipeHandler
            .calculate(Request::new(r))
            .await
            .map(Response::into_inner)
    }

    fn close(name: &str, a: f64, b: f64) {
        assert!((a - b).abs() < TOL, "{name}: {a} != {b}");
    }

    #[tokio::test]
    async fn all_grain_og_fg_match_vectors() {
        let s = calc(ornek_ag()).await.unwrap();
        close("og", s.og_sg, 1.060_873_890_909_091);
        close("fg", s.fg_sg, 1.010_210_996_363_636_3);
        assert!(s.abv_pct > 0.0 && s.abw_pct > 0.0);
        assert!(s.energy_kcal_per_100ml > 0.0 && s.carbohydrates_g_per_100ml > 0.0);
        close("ebc", s.color_ebc, s.color_srm * 1.97);
    }

    #[tokio::test]
    async fn extract_steep_og_fg_match_vectors() {
        let s = calc(steep25()).await.unwrap();
        close("og", s.og_sg, 1.042_131_818_181_818_2);
        close("fg", s.fg_sg, 1.010_954_272_727_272_7);
    }

    #[tokio::test]
    async fn ibu_matches_vector() {
        let s = calc(ibu_recipe()).await.unwrap();
        close("ibu", s.ibu, 157.980_844_325_717_33);
    }

    fn input_of<'a>(f: &'a proto::ResultFormula, name: &str) -> &'a proto::FormulaInput {
        f.inputs
            .iter()
            .find(|i| i.name == name)
            .unwrap_or_else(|| panic!("{}: no input {name}", f.metric))
    }

    #[tokio::test]
    async fn result_formulas_name_the_spec_and_carry_inputs() {
        // K39: formula id and name from formuller/, input values; vector recipe 01 ornek_ag.
        let r = ornek_ag();
        let s = calc(r.clone()).await.unwrap();
        let ids: Vec<(&str, &str, &str)> = s
            .formulas
            .iter()
            .map(|f| {
                (
                    f.metric.as_str(),
                    f.formula_id.as_str(),
                    f.formula_name.as_str(),
                )
            })
            .collect();
        assert_eq!(
            ids,
            [
                ("og", "01 §3.3", "RecipeOGFunc"),
                ("fg", "01 §5.1", "RecipeFGFunc"),
                ("abv", "01 §6.3", "CalcABV"),
                ("ibu", "02 §5.4", "RecipeIBUTinseth"),
                ("color", "01 §8.1", "RecipeColorFunc"),
            ]
        );
        let og = &s.formulas[0];
        close(
            "og volume",
            input_of(og, "batch_volume_l").value,
            r.batch_volume_l,
        );
        assert_eq!(input_of(og, "batch_volume_l").unit, "L");
        close("og eff", input_of(og, "efficiency_pct").value, 72.0);
        close("og steep", input_of(og, "steep_efficiency_pct").value, 15.0);
        let abv = &s.formulas[2];
        close(
            "abv og",
            input_of(abv, "og_sg").value,
            1.060_873_890_909_091,
        );
        close(
            "abv fg",
            input_of(abv, "fg_sg").value,
            1.010_210_996_363_636_3,
        );
        let color = &s.formulas[4];
        close("color trub", input_of(color, "trub_loss_l").value, 0.0);
    }

    #[tokio::test]
    async fn extract_og_derives_an_unset_pre_trub_volume() {
        // #1885: an unset pre-trub volume (0) is batch plus trub (spec 05 §5.5). In 01
        // steep25 these are 640 + 64 = 704 fl oz, the stored value of the vector.
        let stored = calc(steep25()).await.unwrap();
        let mut r = steep25();
        r.equipment = Some(equipment(64.0, 0.0));
        let derived = calc(r).await.unwrap();
        close("og", derived.og_sg, stored.og_sg);
        close("abv", derived.abv_pct, stored.abv_pct);
        assert!(derived.og_sg > 1.0 && derived.abv_pct > 0.0);
        close(
            "pre-trub input",
            input_of(&derived.formulas[0], "pre_trub_loss_l").value,
            convert::floz_to_l(704.0),
        );
    }

    #[tokio::test]
    async fn result_formulas_follow_the_recipe() {
        // Extract (01 steep25): OG and FG read the pre-trub volume (spec 01 §3.3).
        let s = calc(steep25()).await.unwrap();
        let og = &s.formulas[0];
        assert!(og.inputs.iter().all(|i| i.name != "batch_volume_l"));
        close(
            "pre-trub",
            input_of(og, "pre_trub_loss_l").value,
            convert::floz_to_l(704.0),
        );
        close("steep", input_of(og, "steep_efficiency_pct").value, 25.0);
        // 02 recipe_ibu (carry + altitude): Rager names its spec variant.
        let mut r = ibu_recipe();
        let tinseth = calc(r.clone()).await.unwrap();
        let ibu = &tinseth.formulas[3];
        close(
            "altitude",
            input_of(ibu, "altitude_m").value,
            convert::ft_to_m(3000.0),
        );
        close(
            "boil",
            input_of(ibu, "boil_volume_l").value,
            convert::floz_to_l(768.0),
        );
        // #1890: the IBU volume is batch + trub (spec 02 §5.3).
        r.equipment.as_mut().unwrap().trub_loss_l = 1.5;
        let trub = calc(r.clone()).await.unwrap();
        close(
            "trub",
            input_of(&trub.formulas[3], "trub_loss_l").value,
            1.5,
        );
        r.ibu_equation = IbuEquation::Rager as i32;
        let rager = calc(r).await.unwrap();
        assert_eq!(rager.formulas[3].formula_name, "RecipeIBURager");
        assert_eq!(rager.formulas[3].formula_id, "02 §5.4");
    }

    async fn scale_rpc(
        recipe: CalculateRecipeRequest,
        mode: proto::ScaleMode,
    ) -> Result<ScaleRecipeResponse, Status> {
        // Volume and efficiency change of the 07 §7 vector 4.1: 23 L -> 40 L, 72 % -> 78 %.
        let ratio = 40.0 / 23.0;
        let req = ScaleRecipeRequest {
            batch_volume_l: recipe.batch_volume_l * ratio,
            boil_volume_l: recipe.boil_volume_l * ratio,
            efficiency_pct: 78.0,
            equipment: recipe.equipment,
            mode: mode as i32,
            conversion_efficiency_pct: None,
            lauter_efficiency_pct: None,
            recipe: Some(recipe),
        };
        RecipeHandler
            .scale(Request::new(req))
            .await
            .map(Response::into_inner)
    }

    #[tokio::test]
    async fn scale_target_mode_reaches_the_source_og_and_ibu() {
        let r = ibu_recipe();
        let source = calc(r.clone()).await.unwrap();
        let out = scale_rpc(r.clone(), proto::ScaleMode::Target)
            .await
            .unwrap();
        assert_eq!(out.og_reached, Some(true));
        assert_eq!(out.ibu_reached, Some(true));
        close("ratio", out.volume_ratio, 40.0 / 23.0);
        let mut scaled = r.clone();
        scaled.batch_volume_l *= out.volume_ratio;
        scaled.boil_volume_l *= out.volume_ratio;
        scaled.efficiency_pct = 78.0;
        for (f, a) in scaled
            .fermentables
            .iter_mut()
            .zip(&out.fermentable_amounts_kg)
        {
            f.amount_kg = *a;
        }
        for (h, a) in scaled.hops.iter_mut().zip(&out.hop_amounts) {
            h.amount = *a;
        }
        let s = calc(scaled).await.unwrap();
        assert!((s.og_sg - source.og_sg).abs() < 1e-9);
        assert!(
            (s.ibu - source.ibu).abs() < 1e-6,
            "{} vs {}",
            s.ibu,
            source.ibu
        );
    }

    #[tokio::test]
    async fn scale_ratio_mode_multiplies_and_rejects_bad_input() {
        let r = ornek_ag();
        let out = scale_rpc(r.clone(), proto::ScaleMode::Ratio).await.unwrap();
        assert_eq!(out.og_reached, None);
        for (f, a) in r.fermentables.iter().zip(&out.fermentable_amounts_kg) {
            close("fermentable", *a, f.amount_kg * 40.0 / 23.0);
        }
        close("misc", out.misc_factor, 40.0 / 23.0);
        assert_eq!(out.mash_infusion_l.len(), 1);
        let bad = scale_rpc(r.clone(), proto::ScaleMode::Unspecified)
            .await
            .unwrap_err();
        assert_eq!(bad.code(), Code::InvalidArgument);
        assert_eq!(field_of(&bad), "mode");
        let mut nan = r;
        nan.batch_volume_l = f64::NAN;
        let bad = scale_rpc(nan, proto::ScaleMode::Ratio).await.unwrap_err();
        assert_eq!(bad.code(), Code::InvalidArgument);
    }

    #[tokio::test]
    async fn efficiency_split_equals_the_product_as_single_efficiency() {
        let mut single = ornek_ag();
        single.efficiency_pct = 0.9 * 80.0;
        let mut split = ornek_ag();
        split.efficiency_pct = 10.0; // ignored when the split is set
        split.conversion_efficiency_pct = Some(90.0);
        split.lauter_efficiency_pct = Some(80.0);
        let (a, b) = (calc(single).await.unwrap(), calc(split).await.unwrap());
        close("og", b.og_sg, a.og_sg);
        close("mash_eff", b.mash_efficiency_pct, a.mash_efficiency_pct);
    }

    #[tokio::test]
    async fn efficiency_split_rejects_half_and_out_of_range() {
        let mut r = ornek_ag();
        r.conversion_efficiency_pct = Some(90.0);
        assert_eq!(field_of(&invalid(r).await), "lauter_efficiency_pct");
        let mut r = ornek_ag();
        r.lauter_efficiency_pct = Some(80.0);
        assert_eq!(field_of(&invalid(r).await), "conversion_efficiency_pct");
        let mut r = ornek_ag();
        r.conversion_efficiency_pct = Some(101.0);
        r.lauter_efficiency_pct = Some(80.0);
        invalid(r).await;
    }

    async fn invalid(r: CalculateRecipeRequest) -> Status {
        let e = calc(r).await.unwrap_err();
        assert_eq!(e.code(), Code::InvalidArgument, "{e:?}");
        e
    }

    fn field_of(s: &Status) -> String {
        use tonic_types::StatusExt;
        s.get_error_details()
            .bad_request()
            .unwrap()
            .field_violations[0]
            .field
            .clone()
    }

    #[tokio::test]
    async fn unspecified_and_unknown_enums_are_rejected_with_field() {
        let mut r = ornek_ag();
        r.fermentables[2].kind = 0;
        assert_eq!(field_of(&invalid(r).await), "fermentables[2].kind");
        let mut r = ornek_ag();
        r.fermentables[1].usage = 99;
        assert_eq!(field_of(&invalid(r).await), "fermentables[1].usage");
        let mut r = ornek_ag();
        r.kind = 0;
        assert_eq!(field_of(&invalid(r).await), "kind");
        let mut r = ibu_recipe();
        r.ibu_equation = 0;
        assert_eq!(field_of(&invalid(r).await), "ibu_equation");
        let mut r = ibu_recipe();
        r.hops[3].form = 0;
        assert_eq!(field_of(&invalid(r).await), "hops[3].form");
    }

    #[tokio::test]
    async fn nan_volume_is_rejected() {
        let mut r = ornek_ag();
        r.batch_volume_l = f64::NAN;
        invalid(r).await;
    }

    #[tokio::test]
    async fn missing_messages_are_rejected() {
        let mut r = ornek_ag();
        r.equipment = None;
        assert_eq!(field_of(&invalid(r).await), "equipment");
        let mut r = ornek_ag();
        r.mash = None;
        assert_eq!(field_of(&invalid(r).await), "mash");
    }

    #[tokio::test]
    async fn too_many_hops_are_rejected() {
        let mut r = ibu_recipe();
        r.hops = vec![hop(1.0, 5.0, 0, 0, 60.0); 129];
        assert_eq!(field_of(&invalid(r).await), "hops");
    }

    async fn adjust_rpc(
        recipe: CalculateRecipeRequest,
        target: proto::AdjustTarget,
        value: f64,
    ) -> Result<AdjustToTargetResponse, Status> {
        RecipeHandler
            .adjust_to_target(Request::new(AdjustToTargetRequest {
                recipe: Some(recipe),
                target: target as i32,
                value,
            }))
            .await
            .map(Response::into_inner)
    }

    #[tokio::test]
    async fn adjust_og_matches_scale_gravity_vector() {
        // 01.json scale_gravity, tarif=ornek_ag, og_target 1.04: amounts in oz.
        let r = adjust_rpc(ornek_ag(), proto::AdjustTarget::Og, 1.04)
            .await
            .unwrap();
        assert_eq!(r.status, proto::AdjustStatus::Adjusted as i32);
        let expected = [
            105.135_385_703_499_2,
            10.513_538_570_349_92,
            10.513_538_570_349_92,
        ];
        for (kg, oz) in r.fermentable_amounts_kg.iter().zip(expected) {
            close("amount_kg", *kg, convert::oz_to_kg(oz));
        }
        close("og_sg", r.summary.unwrap().og_sg, 1.04);
    }

    #[tokio::test]
    async fn adjust_og_keeps_ibu_and_adjust_ibu_reaches_target() {
        let before = calc(ibu_recipe()).await.unwrap();
        let og = adjust_rpc(ibu_recipe(), proto::AdjustTarget::Og, before.og_sg + 0.008)
            .await
            .unwrap();
        let summary = og.summary.unwrap();
        assert!(
            (summary.ibu - before.ibu).abs() < 1e-6,
            "{} vs {}",
            summary.ibu,
            before.ibu
        );
        assert_eq!(og.hop_amounts.len(), 7);

        let ibu = adjust_rpc(ibu_recipe(), proto::AdjustTarget::Ibu, 30.0)
            .await
            .unwrap();
        assert_eq!(ibu.status, proto::AdjustStatus::Adjusted as i32);
        assert!((ibu.summary.unwrap().ibu - 30.0).abs() < 1e-6);
        // Fermentables do not change on an IBU target.
        for (kg, f) in ibu
            .fermentable_amounts_kg
            .iter()
            .zip(&ibu_recipe().fermentables)
        {
            close("amount_kg", *kg, f.amount_kg);
        }
    }

    #[tokio::test]
    async fn adjust_color_reports_range_and_status() {
        let r = adjust_rpc(ornek_ag(), proto::AdjustTarget::Color, 150.0)
            .await
            .unwrap();
        assert_eq!(r.status, proto::AdjustStatus::OutOfRange as i32);
        let (lo, hi) = (r.color_min_srm.unwrap(), r.color_max_srm.unwrap());
        assert!(lo < hi);
        let mid = adjust_rpc(
            ornek_ag(),
            proto::AdjustTarget::Color,
            f64::midpoint(lo, hi),
        )
        .await
        .unwrap();
        assert_eq!(mid.status, proto::AdjustStatus::Adjusted as i32);
    }

    #[tokio::test]
    async fn adjust_rejects_bad_input_with_field() {
        let s = adjust_rpc(ornek_ag(), proto::AdjustTarget::Unspecified, 1.05)
            .await
            .unwrap_err();
        assert_eq!(s.code(), Code::InvalidArgument);
        assert_eq!(field_of(&s), "target");
        let s = adjust_rpc(ornek_ag(), proto::AdjustTarget::Og, f64::NAN)
            .await
            .unwrap_err();
        assert_eq!(field_of(&s), "value");
        let s = RecipeHandler
            .adjust_to_target(Request::new(AdjustToTargetRequest {
                recipe: None,
                target: proto::AdjustTarget::Og as i32,
                value: 1.05,
            }))
            .await
            .unwrap_err();
        assert_eq!(field_of(&s), "recipe");
    }
}
