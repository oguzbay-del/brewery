//! `engine::adjust` against the parity vectors of the steps it puts together:
//! `scale_gravity` and `do_adjust_color` (`vektorler/01.json`), `scale_bitterness`
//! (`vektorler/02.json`). Plus the IBU preservation of §3.7 and §8.3.
#![allow(clippy::expect_used, clippy::unwrap_used)]
mod ortak;

use engine::adjust::{AdjustStatus, AdjustTarget, adjust_to_target};
use engine::density as d;
use engine::hops::{self, HopEquation};
use engine::recipe::RecipeInput;
use ortak::recipe_input as recipe;
use serde_json::Value;

fn label(c: &ortak::Case) -> String {
    format!("case {} ({})", c.index, c.fonk)
}

fn close(a: f64, b: f64) -> bool {
    (a - b).abs() <= ortak::ABS_TOL + ortak::REL_TOL * b.abs()
}

fn nums(v: &Value) -> Vec<f64> {
    v.as_array()
        .expect("array")
        .iter()
        .map(|x| x.as_f64().expect("number"))
        .collect()
}

fn grain_amounts(r: &RecipeInput) -> Vec<f64> {
    r.fermentables.iter().map(|g| g.amount_oz).collect()
}

fn hop_amounts(r: &RecipeInput) -> Vec<f64> {
    r.hops.iter().map(|h| h.amount_oz).collect()
}

fn assert_all_close(label: &str, got: &[f64], expected: &[f64]) {
    assert_eq!(got.len(), expected.len(), "{label}: length");
    for (a, e) in got.iter().zip(expected) {
        assert!(close(*a, *e), "{label}: got {a}, expected {e}");
    }
}

#[test]
fn og_target_matches_scale_gravity_vectors() {
    let mut seen = 0;
    for c in ortak::load("01")
        .iter()
        .filter(|c| c.fonk == "scale_gravity")
    {
        let r = recipe(c.v("recipe"));
        let out = adjust_to_target(&r, AdjustTarget::Og(c.f("og_target")), HopEquation::Tinseth);
        if c.beklenen.get("hata").is_some() {
            assert!(out.is_err(), "{}: expected an error", label(c));
            continue;
        }
        let out = out.expect("adjusted");
        let expected = nums(&c.beklenen);
        let same = grain_amounts(&r)
            .iter()
            .zip(&expected)
            .all(|(a, e)| close(*a, *e));
        let status = if same {
            AdjustStatus::Unchanged
        } else {
            AdjustStatus::Adjusted
        };
        assert_eq!(out.status, status, "{}", label(c));
        assert!(r.hops.is_empty(), "{}: vector recipe has hops", label(c));
        assert_all_close(&label(c), &grain_amounts(&out.recipe), &expected);
        seen += 1;
    }
    assert!(seen > 0, "no scale_gravity vector");
}

#[test]
fn color_target_matches_do_adjust_color_vectors() {
    let mut seen = 0;
    for c in ortak::load("01")
        .iter()
        .filter(|c| c.fonk == "do_adjust_color")
    {
        let r = recipe(c.v("recipe"));
        let out = adjust_to_target(
            &r,
            AdjustTarget::ColorSrm(c.f("target")),
            HopEquation::Tinseth,
        )
        .expect("colour adjustment");
        let expected = c.beklenen.as_array().expect("array");
        let status = match out.status {
            AdjustStatus::NotApplicable => "not_applicable",
            AdjustStatus::OutOfRange => "out_of_range",
            AdjustStatus::Adjusted => "adjusted",
            other => panic!("{}: unexpected status {other:?}", label(c)),
        };
        assert_eq!(status, expected[0], "{}", label(c));
        assert!(close(
            d::recipe_color(&out.recipe),
            expected[1].as_f64().unwrap()
        ));
        assert_eq!(out.reached, expected[2].as_bool().unwrap(), "{}", label(c));
        assert_all_close(&label(c), &grain_amounts(&out.recipe), &nums(&expected[3]));
        assert_eq!(out.color_range.is_some(), status != "not_applicable");
        seen += 1;
    }
    assert!(seen > 0, "no do_adjust_color vector");
}

#[test]
fn ibu_target_matches_scale_bitterness_vectors() {
    // `adjust_to_target` reads the current IBU and the boil volume from the recipe. The
    // vectors give both as inputs, so the recipe takes the vector boil volume, and only the
    // vectors whose current IBU is the recipe IBU apply.
    let mut seen = 0;
    for c in ortak::load("02")
        .iter()
        .filter(|c| c.fonk == "scale_bitterness")
    {
        let mut r = recipe(c.v("recipe"));
        r.boil_vol_floz = c.f("v_boil");
        let Ok(eq) = HopEquation::from_code(c.i("equation")) else {
            continue;
        };
        let Ok(current) = hops::recipe_ibu(&r, eq, r.boil_vol_floz) else {
            continue;
        };
        let Some(status) = c.beklenen.get("status").and_then(Value::as_str) else {
            continue;
        };
        if !close(c.f("current_ibu"), current) {
            continue;
        }
        let out = adjust_to_target(&r, AdjustTarget::Ibu(c.f("target")), eq).expect("ibu");
        let expected_status = match status {
            "ok" => AdjustStatus::Adjusted,
            "unchanged" => AdjustStatus::Unchanged,
            _ => AdjustStatus::Failed,
        };
        assert_eq!(out.status, expected_status, "{}", label(c));
        assert_all_close(
            &label(c),
            &hop_amounts(&out.recipe),
            &nums(&c.beklenen["amounts"]),
        );
        seen += 1;
    }
    assert!(seen > 0, "no scale_bitterness vector with the recipe IBU");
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
    (recipe(c.v("recipe")), eq)
}

#[test]
fn og_target_keeps_the_ibu() {
    let (r, eq) = hopped_recipe();
    let ibu_old = hops::recipe_ibu(&r, eq, r.boil_vol_floz).unwrap();
    let og_new = d::recipe_og(&r) + 0.010;
    let out = adjust_to_target(&r, AdjustTarget::Og(og_new), eq).unwrap();
    assert_eq!(out.status, AdjustStatus::Adjusted);
    assert!((d::recipe_og(&out.recipe) - og_new).abs() < 1e-9);
    let ibu_new = hops::recipe_ibu(&out.recipe, eq, r.boil_vol_floz).unwrap();
    assert!((ibu_new - ibu_old).abs() < 1e-6, "{ibu_new} vs {ibu_old}");
    assert_ne!(hop_amounts(&out.recipe), hop_amounts(&r));
}

#[test]
fn ibu_target_reaches_the_target() {
    let (r, eq) = hopped_recipe();
    let out = adjust_to_target(&r, AdjustTarget::Ibu(35.0), eq).unwrap();
    assert_eq!(out.status, AdjustStatus::Adjusted);
    let ibu = hops::recipe_ibu(&out.recipe, eq, r.boil_vol_floz).unwrap();
    assert!((ibu - 35.0).abs() < 1e-6, "{ibu}");
    assert_eq!(grain_amounts(&out.recipe), grain_amounts(&r));
}

#[test]
fn same_og_is_unchanged_and_bad_targets_are_errors() {
    let (r, eq) = hopped_recipe();
    let og = d::recipe_og(&r);
    let out = adjust_to_target(&r, AdjustTarget::Og(og), eq).unwrap();
    assert_eq!(out.status, AdjustStatus::Unchanged);
    assert_eq!(out.recipe, r);
    assert!(adjust_to_target(&r, AdjustTarget::Og(f64::NAN), eq).is_err());
    assert!(adjust_to_target(&r, AdjustTarget::Og(0.998), eq).is_err());
    assert!(adjust_to_target(&r, AdjustTarget::Ibu(f64::INFINITY), eq).is_err());
    assert!(adjust_to_target(&r, AdjustTarget::ColorSrm(f64::NAN), eq).is_err());
}
