//! `engine::scale` (formuller/07 §4) against the `scale_recipe` vectors (`vektorler/07.json`)
//! and, in target mode, against the source OG and IBU of a `scale_bitterness` vector recipe
//! (`vektorler/02.json`).
#![allow(clippy::expect_used, clippy::unwrap_used)]
mod ortak;

use engine::density as d;
use engine::home::ScaleMode;
use engine::hops::{self, HopEquation};
use engine::recipe::{
    Equipment, Fermentable, GrainType, GrainUse, Hop, HopForm, HopUse, Mash, Options, RecipeInput,
    RecipeType,
};
use engine::scale::{ScaleTarget, is_aroma_hop, scale_to_equipment};
use engine::units::l_to_floz;
use serde_json::Value;

fn close(a: f64, b: f64) -> bool {
    (a - b).abs() <= 1e-9 * b.abs().max(1.0)
}

/// The `scale_recipe` ingredient list as a recipe: `mash` grain, `seker` sugar, `hop_ibu` a
/// boil hop, `hop_aroma` a whirlpool hop. Alpha is 0, so no IBU step runs and the hops keep
/// the first estimate. `tuz`, `misc` and `maya_paket` lines use the outcome factors.
fn recipe(c: &ortak::Case) -> (RecipeInput, Vec<(String, String, f64)>) {
    let ing = c.v("ing").as_object().expect("ing");
    let mut rows = Vec::new();
    let mut fermentables = Vec::new();
    let mut hop_lines = Vec::new();
    for (name, v) in ing {
        let amount = v[0].as_f64().expect("amount");
        let kind = v[1].as_str().expect("kind").to_owned();
        match kind.as_str() {
            "mash" | "seker" => fermentables.push(Fermentable {
                name: name.clone(),
                amount_oz: amount,
                yield_pct: 80.0,
                color_srm: 0.0,
                kind: if kind == "mash" {
                    GrainType::Grain
                } else {
                    GrainType::Sugar
                },
                usage: if kind == "mash" {
                    GrainUse::Mash
                } else {
                    GrainUse::Boil
                },
                not_fermentable: false,
                late_extract_min: 0.0,
                max_in_batch_pct: 0.0,
                ibu_gal_per_lb: 0.0,
            }),
            "hop_ibu" | "hop_aroma" => hop_lines.push(Hop {
                amount_oz: amount,
                alpha_pct: 0.0,
                form: HopForm::Pellet,
                usage: if kind == "hop_ibu" {
                    HopUse::Boil
                } else {
                    HopUse::Whirlpool
                },
                time_min: 0.0,
                whirlpool_temp_f: 0.0,
            }),
            _ => {}
        }
        rows.push((name.clone(), kind, amount));
    }
    let volume = l_to_floz(c.f("v0"));
    let r = RecipeInput {
        kind: RecipeType::AllGrain,
        volume_floz: volume,
        boil_vol_floz: volume,
        boil_time_min: 60.0,
        efficiency_pct: c.f("eff0") * 100.0,
        equipment: Equipment {
            trub_loss_floz: 0.0,
            pre_trub_loss_floz: 0.0,
            altitude_ft: 0.0,
            hop_util_pct: 100.0,
            whirlpool_carry: false,
            whirlpool_time_min: 0.0,
        },
        fermentables,
        hops: hop_lines,
        yeasts: vec![],
        miscs: vec![],
        mash: Mash {
            grain_weight_oz: 0.0,
            biab: false,
            steps: vec![],
        },
        options: Options::default(),
    };
    (r, rows)
}

fn mode(c: &ortak::Case) -> ScaleMode {
    match c.v("mode").as_str() {
        Some("oran") => ScaleMode::Ratio,
        _ => ScaleMode::Target,
    }
}

#[test]
fn lines_match_scale_recipe_vectors() {
    let mut seen = 0;
    for c in ortak::load("07")
        .iter()
        .filter(|c| c.fonk == "scale_recipe")
    {
        let (r, rows) = recipe(c);
        let target = ScaleTarget {
            volume_floz: l_to_floz(c.f("v1")),
            boil_vol_floz: l_to_floz(c.f("v1")),
            efficiency_pct: c.f("eff1") * 100.0,
            equipment: r.equipment.clone(),
            mode: mode(c),
        };
        let out = scale_to_equipment(&r, &target, HopEquation::Tinseth);
        if c.beklenen.get("hata").is_some() {
            assert!(out.is_err(), "case {}: expected an error", c.index);
            continue;
        }
        let out = out.expect("scaled");
        for (name, kind, amount) in rows {
            let got = match kind.as_str() {
                "mash" | "seker" => {
                    out.recipe
                        .fermentables
                        .iter()
                        .find(|g| g.name == name)
                        .expect("line")
                        .amount_oz
                }
                "hop_ibu" | "hop_aroma" => {
                    let i = c
                        .v("ing")
                        .as_object()
                        .unwrap()
                        .iter()
                        .filter(|(_, v)| v[1].as_str().unwrap().starts_with("hop"))
                        .position(|(n, _)| *n == name)
                        .unwrap();
                    out.recipe.hops[i].amount_oz
                }
                "tuz" => amount * out.salt_factor,
                "misc" => amount * out.misc_factor,
                "maya_paket" => amount * out.yeast_factor,
                other => panic!("unknown kind {other}"),
            };
            let expected = c.beklenen[&name].as_f64().expect("expected");
            assert!(
                close(got, expected),
                "case {} {name}: got {got}, expected {expected}",
                c.index
            );
        }
        assert_eq!(out.og_reached.is_some(), mode(c) == ScaleMode::Target);
        seen += 1;
    }
    assert!(seen >= 5, "scale_recipe vectors: {seen}");
}

/// A recipe with fermentables and hops: the first `scale_bitterness` vector with status ok.
fn hopped_recipe() -> (RecipeInput, HopEquation) {
    let c = ortak::load("02")
        .into_iter()
        .find(|c| {
            c.fonk == "scale_bitterness"
                && c.beklenen.get("status").and_then(Value::as_str) == Some("ok")
        })
        .expect("vector");
    let eq = HopEquation::from_code(c.i("equation")).expect("equation");
    (ortak::recipe_input(c.v("recipe")), eq)
}

#[test]
fn target_mode_keeps_the_source_og_and_ibu() {
    // Volume and efficiency change of the 07 §7 vector 4.1: 23 L -> 40 L, 72 % -> 78 %.
    let (r, eq) = hopped_recipe();
    let ratio = 40.0 / 23.0;
    let target = ScaleTarget {
        volume_floz: r.volume_floz * ratio,
        boil_vol_floz: r.boil_vol_floz * ratio,
        efficiency_pct: 78.0,
        equipment: r.equipment.clone(),
        mode: ScaleMode::Target,
    };
    let out = scale_to_equipment(&r, &target, eq).unwrap();
    assert_eq!(out.og_reached, Some(true));
    assert_eq!(out.ibu_reached, Some(true));
    let og0 = d::recipe_og(&r);
    assert!((d::recipe_og(&out.recipe) - og0).abs() < 1e-9);
    let ibu0 = hops::recipe_ibu(&r, eq, r.boil_vol_floz).unwrap();
    let ibu1 = hops::recipe_ibu(&out.recipe, eq, out.recipe.boil_vol_floz).unwrap();
    assert!((ibu1 - ibu0).abs() < 1e-6, "{ibu1} vs {ibu0}");
    assert!((out.volume_ratio - ratio).abs() < 1e-12);
    assert!(close(out.recipe.efficiency_pct, 78.0));
    for (old, new) in r.hops.iter().zip(&out.recipe.hops) {
        if is_aroma_hop(old) {
            assert!(close(new.amount_oz, old.amount_oz * ratio), "aroma hop");
        }
    }
}

#[test]
fn ratio_mode_multiplies_every_line() {
    let (r, eq) = hopped_recipe();
    let ratio = 40.0 / 23.0;
    let target = ScaleTarget {
        volume_floz: r.volume_floz * ratio,
        boil_vol_floz: r.boil_vol_floz * ratio,
        efficiency_pct: 78.0,
        equipment: r.equipment.clone(),
        mode: ScaleMode::Ratio,
    };
    let out = scale_to_equipment(&r, &target, eq).unwrap();
    assert_eq!(out.og_reached, None);
    for (old, new) in r.fermentables.iter().zip(&out.recipe.fermentables) {
        assert!(close(new.amount_oz, old.amount_oz * ratio));
    }
    for (old, new) in r.hops.iter().zip(&out.recipe.hops) {
        assert!(close(new.amount_oz, old.amount_oz * ratio));
    }
    assert!(close(out.misc_factor, ratio) && close(out.salt_factor, ratio));
}
