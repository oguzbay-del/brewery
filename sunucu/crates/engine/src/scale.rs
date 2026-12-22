//! Equipment-aware recipe scaling (formuller/07 §4): the scaling screen moves a recipe to a
//! target volume, efficiency and equipment.
//!
//! This module only puts the spec steps together; the maths is in other modules:
//! - First estimate, every line: [`home::scale_factor`] (07 §4.1 table, §4.2).
//! - Target mode, OG: [`density::scale_gravity`] to the source OG (01 §3.7).
//! - Target mode, IBU: [`hops::scale_bitterness`] on the bittering hops (02 §6.1), with the
//!   target equipment. The aroma hops keep the first estimate (07 §4.1, g/L kept). The recipe
//!   IBU is the sum of independent hop IBUs (02 §5.4), so the bittering target is the source
//!   IBU less the IBU of the aroma hops.
//! - Mash profile: [`density::scale_mash_from_grain_weight`] (01 §3.8).
//!
//! Not here (07 §4.1 recomputes them with other sections): acid (03), yeast packs (04 §1.8,
//! [`home::yeast_packs`]). Rounding (07 §4.3) is a separate step ([`home::round_to`]).

use crate::density;
use crate::error::{Result, ensure_finite, ensure_positive};
use crate::home::{self, IngredientKind, ScaleFactorInput, ScaleMode};
use crate::hops::{self, HopEquation, ScaleBitternessInput, ScaleStatus};
use crate::recipe::{Equipment, Fermentable, Hop, HopUse, RecipeInput};
use crate::units::floz_to_l;

/// Values closer than this are equal.
const SAME: f64 = 1e-9;

/// The target of a scaling. Volumes in US fl oz, efficiency in %.
#[derive(Debug, Clone, PartialEq)]
pub struct ScaleTarget {
    /// Target batch volume into the fermenter (fl oz).
    pub volume_floz: f64,
    /// Target boil volume (fl oz).
    pub boil_vol_floz: f64,
    /// Target brewhouse efficiency (%).
    pub efficiency_pct: f64,
    /// Target equipment.
    pub equipment: Equipment,
    /// Scaling mode.
    pub mode: ScaleMode,
}

/// Result of [`scale_to_equipment`].
#[derive(Debug, Clone, PartialEq)]
pub struct ScaleOutcome {
    /// The scaled recipe: target volumes, efficiency and equipment; new fermentable and hop
    /// amounts; mash profile scaled to the new grain weight.
    pub recipe: RecipeInput,
    /// `r = V1 / V0`.
    pub volume_ratio: f64,
    /// Factor of misc lines (07 §4.1 `misc`; no line is marked "per batch").
    pub misc_factor: f64,
    /// Factor of water salts (07 §4.1 `tuz`; falls back to `r` without water volumes).
    pub salt_factor: f64,
    /// Factor of yeast lines (07 §4.1 `maya_paket`, first estimate).
    pub yeast_factor: f64,
    /// Target mode: the scaled OG equals the source OG. `None` in ratio mode.
    pub og_reached: Option<bool>,
    /// Target mode: the scaled IBU equals the source IBU. `None` in ratio mode.
    pub ibu_reached: Option<bool>,
}

/// Aroma hops keep `g/L` (07 §4.1): whirlpool and dry hop. The other uses are bittering.
#[must_use]
pub fn is_aroma_hop(h: &Hop) -> bool {
    matches!(h.usage, HopUse::Whirlpool | HopUse::DryHop)
}

/// Mashed grain gets `r·η0/η1` (07 §4.1): the brewhouse efficiency applies to it (01 §2.1).
#[must_use]
pub fn is_mashed(g: &Fermentable) -> bool {
    !g.kind.is_fixed_yield() && g.usage.is_mash_or_sparge()
}

fn mash_grain_oz(r: &RecipeInput) -> f64 {
    r.fermentables
        .iter()
        .filter(|g| is_mashed(g))
        .map(|g| g.amount_oz)
        .sum()
}

/// Scales `r` to the target (07 §4.1 target mode, §4.2 ratio mode).
///
/// # Errors
/// Non-finite target values, a source volume `<= 0`, a target efficiency `<= 0` in target
/// mode ([`home::scale_factor`]), or an engine error of the IBU calculation.
pub fn scale_to_equipment(
    r: &RecipeInput,
    target: &ScaleTarget,
    equation: HopEquation,
) -> Result<ScaleOutcome> {
    ensure_positive("volume_floz", target.volume_floz)?;
    ensure_finite("boil_vol_floz", target.boil_vol_floz)?;
    ensure_finite("efficiency_pct", target.efficiency_pct)?;
    let factor = |kind| {
        home::scale_factor(&ScaleFactorInput {
            kind,
            v0_l: floz_to_l(r.volume_floz),
            v1_l: floz_to_l(target.volume_floz),
            eff0: r.efficiency_pct / 100.0,
            eff1: target.efficiency_pct / 100.0,
            mode: target.mode,
            per_batch: false,
            water_ratio: None,
        })
    };
    let mash_f = factor(IngredientKind::Mash)?;
    let sugar_f = factor(IngredientKind::Sugar)?;
    let bitter_f = factor(IngredientKind::HopBittering)?;
    let aroma_f = factor(IngredientKind::HopAroma)?;

    let mut out = r.clone();
    out.volume_floz = target.volume_floz;
    out.boil_vol_floz = target.boil_vol_floz;
    out.efficiency_pct = target.efficiency_pct;
    out.equipment = target.equipment.clone();
    for g in &mut out.fermentables {
        g.amount_oz *= if is_mashed(g) { mash_f } else { sugar_f };
    }
    for h in &mut out.hops {
        h.amount_oz *= if is_aroma_hop(h) { aroma_f } else { bitter_f };
    }

    let (og_reached, ibu_reached) = if target.mode == ScaleMode::Target {
        let og0 = density::recipe_og(r);
        let ibu0 = hops::recipe_ibu(r, equation, r.boil_vol_floz)?;
        if og0 > 1.0 && density::recipe_og(&out) > 1.0 {
            out = density::scale_gravity(&out, og0)?;
        }
        let og_ok = (density::recipe_og(&out) - og0).abs() < 1e-6;
        let ibu_ok = if ibu0 > SAME {
            scale_bittering_hops(&mut out, ibu0, equation)?;
            (hops::recipe_ibu(&out, equation, out.boil_vol_floz)? - ibu0).abs() < 1e-6
        } else {
            true
        };
        (Some(og_ok), Some(ibu_ok))
    } else {
        (None, None)
    };

    let old_grain = mash_grain_oz(r);
    if old_grain > 0.0 && r.mash.grain_weight_oz > 0.0 {
        let new_weight = r.mash.grain_weight_oz * mash_grain_oz(&out) / old_grain;
        out.mash = density::scale_mash_from_grain_weight(&r.mash, new_weight);
    }

    Ok(ScaleOutcome {
        recipe: out,
        volume_ratio: target.volume_floz / r.volume_floz,
        misc_factor: factor(IngredientKind::Misc)?,
        salt_factor: factor(IngredientKind::Salt)?,
        yeast_factor: factor(IngredientKind::YeastPack)?,
        og_reached,
        ibu_reached,
    })
}

/// `ScaleBitterness` on the bittering hops of `r` to `ibu_target` less the IBU of the aroma
/// hops (02 §5.4: hop IBUs add up). A failed or unchanged scaling leaves the hops as they are.
fn scale_bittering_hops(r: &mut RecipeInput, ibu_target: f64, equation: HopEquation) -> Result<()> {
    let bitter_idx: Vec<usize> = (0..r.hops.len())
        .filter(|&i| !is_aroma_hop(&r.hops[i]))
        .collect();
    if bitter_idx.is_empty() {
        return Ok(());
    }
    let mut bitter = r.clone();
    bitter.hops = bitter_idx.iter().map(|&i| r.hops[i].clone()).collect();
    let total = hops::recipe_ibu(r, equation, r.boil_vol_floz)?;
    let current = hops::recipe_ibu(&bitter, equation, bitter.boil_vol_floz)?;
    let aroma_ibu = total - current;
    if ibu_target - aroma_ibu <= SAME {
        return Ok(());
    }
    let scaled = hops::scale_bitterness(&ScaleBitternessInput {
        current_ibu: current,
        target_ibu: ibu_target - aroma_ibu,
        recipe: &bitter,
        equation,
        v_boil_floz: bitter.boil_vol_floz,
    })?;
    if scaled.status == ScaleStatus::Ok {
        for (&i, a) in bitter_idx.iter().zip(scaled.amounts_oz) {
            r.hops[i].amount_oz = a;
        }
    }
    Ok(())
}
