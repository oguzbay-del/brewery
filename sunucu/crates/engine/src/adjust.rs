//! Recipe adjustment to a target OG, IBU or colour (formuller/01 §3.7 `DoAdjustGravity`,
//! §8.3 `DoAdjustColor`; formuller/02 §6.1 `DoAdjustBitterness`).
//!
//! This module only puts the spec steps together; the maths is in [`density`] and [`hops`]:
//! - OG: [`density::scale_gravity`], then `ScaleBitterness(recipe, IBU_old)` keeps the IBU.
//! - IBU: [`hops::scale_bitterness`] to the target.
//! - Colour: [`density::do_adjust_color`], then `ScaleBitterness(recipe, IBU_old)` keeps the
//!   IBU (§8.3 `AdjustColor` ends with this call).
//!
//! The IBU uses the recipe boil volume, as the recipe summary does.

use crate::density::{self, ColorAdjustStatus, ColorRange};
use crate::error::{Result, ensure_finite};
use crate::hops::{self, HopEquation, ScaleBitternessInput, ScaleStatus};
use crate::recipe::RecipeInput;

/// What to adjust and the target value.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum AdjustTarget {
    /// Original gravity, SG.
    Og(f64),
    /// Bitterness, IBU.
    Ibu(f64),
    /// Colour, SRM.
    ColorSrm(f64),
}

/// What happened.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AdjustStatus {
    /// Amounts changed.
    Adjusted,
    /// The target equals the current value, or the recipe has nothing to scale.
    Unchanged,
    /// Colour target outside the reachable range: recipe unchanged.
    OutOfRange,
    /// Colour adjustment on a recipe type 3 or higher (cider, mead, ...): recipe unchanged.
    NotApplicable,
    /// IBU target or current IBU is about zero: recipe unchanged.
    Failed,
}

/// Result of [`adjust_to_target`].
#[derive(Debug, Clone, PartialEq)]
pub struct AdjustOutcome {
    /// What happened.
    pub status: AdjustStatus,
    /// The recipe; only fermentable and hop amounts differ from the input.
    pub recipe: RecipeInput,
    /// The adjusted recipe has the target value. Colour: `|colour - target| < 0.049` (§8.3).
    /// OG and IBU: a difference below `1e-6`. An IBU target below the IBU of the hopped extract
    /// is out of reach (02 §6.1: the hopped extract does not scale, `T' = max(target - E, 0)`).
    /// False when the status is not `Adjusted`.
    pub reached: bool,
    /// Colour only: the reachable colour range (`GetColorAdjRange`).
    pub color_range: Option<ColorRange>,
}

/// Values closer than this are equal (`DoAdjust*` does nothing when the value did not change).
const SAME: f64 = 1e-9;

/// Tolerance of `reached` for OG and IBU, as in [`crate::scale`].
const REACHED: f64 = 1e-6;

/// `ScaleBitterness(recipe, ibu_target)` on the hops of `r`. A failed or unchanged scaling
/// leaves the hops as they are.
fn scale_hops(r: &mut RecipeInput, ibu_target: f64, equation: HopEquation) -> Result<ScaleStatus> {
    let current = hops::recipe_ibu(r, equation, r.boil_vol_floz)?;
    let scaled = hops::scale_bitterness(&ScaleBitternessInput {
        current_ibu: current,
        target_ibu: ibu_target,
        recipe: r,
        equation,
        v_boil_floz: r.boil_vol_floz,
    })?;
    if scaled.status == ScaleStatus::Ok {
        for (h, a) in r.hops.iter_mut().zip(scaled.amounts_oz) {
            h.amount_oz = a;
        }
    }
    Ok(scaled.status)
}

/// Adjusts the fermentable and hop amounts of `r` to the target.
///
/// # Errors
/// A non-finite target, an OG target `<= 1.000` ([`density::scale_gravity`]) or an engine
/// error of the IBU calculation.
pub fn adjust_to_target(
    r: &RecipeInput,
    target: AdjustTarget,
    equation: HopEquation,
) -> Result<AdjustOutcome> {
    let unchanged = |status| AdjustOutcome {
        status,
        recipe: r.clone(),
        reached: false,
        color_range: None,
    };
    match target {
        AdjustTarget::Og(og) => {
            ensure_finite("og_target", og)?;
            let current = density::recipe_og(r);
            let mut out = density::scale_gravity(r, og)?;
            if current <= 1.0 || (current - og).abs() < SAME {
                return Ok(unchanged(AdjustStatus::Unchanged));
            }
            let ibu_old = hops::recipe_ibu(r, equation, r.boil_vol_floz)?;
            if ibu_old > SAME {
                scale_hops(&mut out, ibu_old, equation)?;
            }
            Ok(AdjustOutcome {
                status: AdjustStatus::Adjusted,
                reached: (density::recipe_og(&out) - og).abs() < REACHED,
                recipe: out,
                color_range: None,
            })
        }
        AdjustTarget::Ibu(ibu) => {
            ensure_finite("ibu_target", ibu)?;
            let mut out = r.clone();
            Ok(match scale_hops(&mut out, ibu, equation)? {
                ScaleStatus::Ok => AdjustOutcome {
                    status: AdjustStatus::Adjusted,
                    reached: (hops::recipe_ibu(&out, equation, out.boil_vol_floz)? - ibu).abs()
                        < REACHED,
                    recipe: out,
                    color_range: None,
                },
                ScaleStatus::Unchanged => unchanged(AdjustStatus::Unchanged),
                ScaleStatus::Failed => unchanged(AdjustStatus::Failed),
            })
        }
        AdjustTarget::ColorSrm(srm) => {
            ensure_finite("color_target", srm)?;
            let applicable = r.kind.code() < 3;
            let range = applicable.then(|| density::color_adj_range(r));
            let done = density::do_adjust_color(r, srm);
            let status = match done.status {
                ColorAdjustStatus::NotApplicable => AdjustStatus::NotApplicable,
                ColorAdjustStatus::OutOfRange => AdjustStatus::OutOfRange,
                ColorAdjustStatus::Adjusted => AdjustStatus::Adjusted,
            };
            if status != AdjustStatus::Adjusted {
                return Ok(AdjustOutcome {
                    color_range: range,
                    ..unchanged(status)
                });
            }
            let mut out = done.recipe;
            let ibu_old = hops::recipe_ibu(r, equation, r.boil_vol_floz)?;
            if ibu_old > SAME {
                scale_hops(&mut out, ibu_old, equation)?;
            }
            Ok(AdjustOutcome {
                status,
                recipe: out,
                reached: done.success,
                color_range: range,
            })
        }
    }
}
