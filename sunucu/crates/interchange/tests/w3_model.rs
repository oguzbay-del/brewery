//! Integration tests for the public helpers of `interchange::model`.
//!
//! The tests call the public API only. They compare the results with expected values.

use interchange::model::{
    Fermentable, Hop, MashStep, Recipe, SourceValues, Yeast, kind_from, kind_to_xml, srm_to_ebc,
};

const TOL: f64 = 1e-9;

fn assert_close(actual: f64, expected: f64) {
    assert!(
        (actual - expected).abs() < TOL,
        "expected {expected}, got {actual}"
    );
}

/// A recipe with every source value and every volume set.
fn sample_recipe() -> Recipe {
    Recipe {
        name: "Test Pale Ale".to_owned(),
        kind: "all_grain".to_owned(),
        batch_volume_l: Some(20.0),
        boil_volume_l: Some(25.0),
        boil_time_min: Some(60.0),
        efficiency_pct: Some(72.0),
        source: SourceValues {
            og_sg: Some(1.050),
            fg_sg: Some(1.010),
            ibu: Some(35.0),
            srm: Some(8.0),
            abv_pct: Some(5.2),
        },
        ..Recipe::default()
    }
}

#[test]
fn srm_to_ebc_zero_is_zero() {
    assert_close(srm_to_ebc(0.0), 0.0);
}

#[test]
fn srm_to_ebc_known_values() {
    assert_close(srm_to_ebc(1.0), 1.97);
    assert_close(srm_to_ebc(2.0), 3.94);
    assert_close(srm_to_ebc(10.0), 19.7);
}

#[test]
fn srm_to_ebc_keeps_order() {
    assert!(srm_to_ebc(-1.0) < srm_to_ebc(0.0));
    assert!(srm_to_ebc(1.0) < srm_to_ebc(20.0));
}

#[test]
fn kind_from_maps_known_texts() {
    assert_eq!(kind_from("extract"), "extract");
    assert_eq!(kind_from("partial mash"), "partial_mash");
    assert_eq!(kind_from("cider"), "cider");
    assert_eq!(kind_from("mead"), "mead");
    assert_eq!(kind_from("wine"), "wine");
    assert_eq!(kind_from("seltzer"), "seltzer");
    assert_eq!(kind_from("all grain"), "all_grain");
}

#[test]
fn kind_from_unknown_text_is_all_grain() {
    assert_eq!(kind_from(""), "all_grain");
    assert_eq!(kind_from("kombucha"), "all_grain");
}

#[test]
fn kind_from_ignores_case_and_separators() {
    assert_eq!(kind_from("EXTRACT"), "extract");
    assert_eq!(kind_from("Partial_Mash"), "partial_mash");
    assert_eq!(kind_from("partial-mash"), "partial_mash");
    assert_eq!(kind_from("  mead  "), "mead");
}

#[test]
fn kind_to_xml_maps_known_kinds() {
    assert_eq!(kind_to_xml("extract"), "Extract");
    assert_eq!(kind_to_xml("partial_mash"), "Partial Mash");
    assert_eq!(kind_to_xml("all_grain"), "All Grain");
}

#[test]
fn kind_to_xml_unknown_kind_is_all_grain() {
    assert_eq!(kind_to_xml("cider"), "All Grain");
    assert_eq!(kind_to_xml("unknown"), "All Grain");
    assert_eq!(kind_to_xml(""), "All Grain");
}

#[test]
fn kind_round_trip_keeps_supported_kinds() {
    for kind in ["extract", "partial_mash", "all_grain"] {
        assert_eq!(kind_from(kind_to_xml(kind)), kind);
    }
}

#[test]
fn version_input_without_equipment_id_has_no_key() {
    let input = sample_recipe().version_input(None);
    assert!(input.get("equipment_id").is_none());
    assert_eq!(
        input.get("kind").and_then(|v| v.as_str()),
        Some("all_grain")
    );
}

#[test]
fn version_input_with_equipment_id_sets_key() {
    let input = sample_recipe().version_input(Some("eq-42"));
    assert_eq!(
        input.get("equipment_id").and_then(|v| v.as_str()),
        Some("eq-42")
    );
    assert_eq!(
        input.get("kind").and_then(|v| v.as_str()),
        Some("all_grain")
    );
}

#[test]
fn version_input_maps_source_values_to_targets() {
    let input = sample_recipe().version_input(None);
    let get = |key: &str| input.get(key).and_then(serde_json::Value::as_f64);
    assert_close(get("target_og_sg").expect("target_og_sg"), 1.050);
    assert_close(get("target_fg_sg").expect("target_fg_sg"), 1.010);
    assert_close(get("target_ibu").expect("target_ibu"), 35.0);
    assert_close(get("target_srm").expect("target_srm"), 8.0);
    assert_close(get("target_abv_pct").expect("target_abv_pct"), 5.2);
}

#[test]
fn version_input_maps_volumes_and_efficiency() {
    let input = sample_recipe().version_input(None);
    let get = |key: &str| input.get(key).and_then(serde_json::Value::as_f64);
    assert_close(get("batch_volume_l").expect("batch_volume_l"), 20.0);
    assert_close(get("boil_volume_l").expect("boil_volume_l"), 25.0);
    assert_close(get("boil_time_min").expect("boil_time_min"), 60.0);
    assert_close(get("efficiency_pct").expect("efficiency_pct"), 72.0);
}

#[test]
fn version_input_omits_absent_values() {
    let input = Recipe::default().version_input(None);
    for key in [
        "equipment_id",
        "batch_volume_l",
        "boil_volume_l",
        "boil_time_min",
        "efficiency_pct",
        "target_og_sg",
        "target_fg_sg",
        "target_ibu",
        "target_srm",
        "target_abv_pct",
        "mash_snapshot",
    ] {
        assert!(input.get(key).is_none(), "{key} must be absent");
    }
    for key in ["fermentables", "hops", "yeasts", "miscs"] {
        assert_eq!(
            input
                .get(key)
                .and_then(serde_json::Value::as_array)
                .map(Vec::len),
            Some(0),
            "{key} must be an empty array"
        );
    }
}

#[test]
fn version_input_includes_mash_snapshot_when_steps_exist() {
    let mut recipe = sample_recipe();
    recipe.mash_steps = vec![MashStep {
        name: Some("Saccharification".to_owned()),
        kind: "infusion".to_owned(),
        temp_c: 66.0,
        time_min: 60.0,
        infusion_l: Some(12.0),
    }];
    let input = recipe.version_input(None);
    let snapshot = input.get("mash_snapshot").expect("mash_snapshot");
    assert_eq!(
        snapshot.get("biab").and_then(serde_json::Value::as_bool),
        Some(false)
    );
    let steps = snapshot
        .get("steps")
        .and_then(serde_json::Value::as_array)
        .expect("steps");
    assert_eq!(steps.len(), 1);
    assert_eq!(
        steps[0].get("name").and_then(|v| v.as_str()),
        Some("Saccharification")
    );
    assert_eq!(
        steps[0].get("kind").and_then(|v| v.as_str()),
        Some("infusion")
    );
    assert_close(
        steps[0]
            .get("temp_c")
            .and_then(serde_json::Value::as_f64)
            .expect("temp_c"),
        66.0,
    );
    assert_close(
        steps[0]
            .get("infusion_l")
            .and_then(serde_json::Value::as_f64)
            .expect("infusion_l"),
        12.0,
    );
}

#[test]
fn version_input_maps_yeast_attenuation_to_both_bounds() {
    let mut recipe = sample_recipe();
    recipe.yeasts = vec![Yeast {
        name: "US-05".to_owned(),
        form: Some("dry".to_owned()),
        attenuation_pct: Some(78.0),
        amount: Some(11.5),
        amount_is_weight: Some(true),
        packs: Some(1.0),
    }];
    let input = recipe.version_input(None);
    let yeasts = input
        .get("yeasts")
        .and_then(serde_json::Value::as_array)
        .expect("yeasts");
    assert_eq!(yeasts.len(), 1);
    let yeast = &yeasts[0];
    assert_eq!(yeast.get("name").and_then(|v| v.as_str()), Some("US-05"));
    assert_eq!(yeast.get("form").and_then(|v| v.as_str()), Some("dry"));
    assert_close(
        yeast
            .get("min_attenuation_pct")
            .and_then(serde_json::Value::as_f64)
            .expect("min_attenuation_pct"),
        78.0,
    );
    assert_close(
        yeast
            .get("max_attenuation_pct")
            .and_then(serde_json::Value::as_f64)
            .expect("max_attenuation_pct"),
        78.0,
    );
    assert!(yeast.get("amount").is_none());
    assert!(yeast.get("amount_is_weight").is_none());
}

#[test]
fn version_input_drops_null_line_fields() {
    let mut recipe = sample_recipe();
    recipe.fermentables = vec![Fermentable {
        name: "Pale".to_owned(),
        amount_kg: 5.0,
        usage: None,
        grain_type: Some("grain".to_owned()),
        yield_pct: Some(80.0),
        color_srm: Some(3.0),
    }];
    recipe.hops = vec![Hop {
        name: "Citra".to_owned(),
        amount_kg: 0.05,
        alpha_pct: Some(12.0),
        form: Some("pellet".to_owned()),
        usage: Some("boil".to_owned()),
        time_min: Some(60.0),
        whirlpool_temp_c: None,
    }];
    let input = recipe.version_input(None);
    let fermentables = input
        .get("fermentables")
        .and_then(serde_json::Value::as_array)
        .expect("fermentables");
    assert_eq!(fermentables.len(), 1);
    assert!(fermentables[0].get("usage").is_none());
    assert_eq!(
        fermentables[0].get("grain_type").and_then(|v| v.as_str()),
        Some("grain")
    );
    let hops = input
        .get("hops")
        .and_then(serde_json::Value::as_array)
        .expect("hops");
    assert_eq!(hops.len(), 1);
    assert!(hops[0].get("whirlpool_temp_c").is_none());
    assert_eq!(hops[0].get("usage").and_then(|v| v.as_str()), Some("boil"));
}
