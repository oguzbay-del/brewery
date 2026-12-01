//! Tests of the conversions with the API version JSON.
#![allow(clippy::float_cmp)]

use interchange::{
    Recipe,
    model::{Fermentable, Hop, Yeast},
};

#[test]
fn defaults_and_version_json() {
    let mut r = Recipe {
        name: "D".into(),
        kind: "all_grain".into(),
        fermentables: vec![Fermentable {
            name: "S".into(),
            grain_type: Some("sugar".into()),
            ..Default::default()
        }],
        hops: vec![Hop {
            name: "H".into(),
            form: Some("weird".into()),
            ..Default::default()
        }],
        ..Default::default()
    };
    let notes = r.fill_defaults();
    assert!(notes.len() >= 4, "{notes:?}");
    assert_eq!(r.fermentables[0].yield_pct, Some(100.0));
    assert_eq!(r.hops[0].form.as_deref(), Some("pellet"));
    let v = serde_json::json!({"kind":"all_grain","batch_volume_l":20.0,"calc_summary":{"og_sg":1.05,"ibu":30.0},
        "target_og_sg":1.04,"fermentables":[{"name":"M","amount_kg":4.0,"grain_type":"grain","yield_pct":80.0}]});
    let back = Recipe::from_version_json("X", None, &v);
    assert_eq!(back.source.og_sg, Some(1.05));
    assert_eq!(back.fermentables[0].amount_kg, 4.0);
}

fn base_recipe(name: &str) -> Recipe {
    Recipe {
        name: name.into(),
        batch_volume_l: Some(20.0),
        efficiency_pct: Some(70.0),
        ..Default::default()
    }
}

#[test]
fn yield_defaults_per_grain_type() {
    let mut r = base_recipe("Y");
    r.fermentables = vec![
        Fermentable {
            name: "A".into(),
            grain_type: Some("sugar".into()),
            yield_pct: None,
            ..Default::default()
        },
        Fermentable {
            name: "B".into(),
            grain_type: Some("dry_extract".into()),
            yield_pct: None,
            ..Default::default()
        },
        Fermentable {
            name: "C".into(),
            grain_type: Some("extract".into()),
            yield_pct: None,
            ..Default::default()
        },
        Fermentable {
            name: "D".into(),
            grain_type: Some("grain".into()),
            yield_pct: None,
            ..Default::default()
        },
        Fermentable {
            name: "E".into(),
            grain_type: Some("adjunct".into()),
            yield_pct: None,
            ..Default::default()
        },
    ];
    r.fill_defaults();
    assert_eq!(r.fermentables[0].yield_pct, Some(100.0));
    assert_eq!(r.fermentables[1].yield_pct, Some(95.0));
    assert_eq!(r.fermentables[2].yield_pct, Some(80.0));
    assert_eq!(r.fermentables[3].yield_pct, Some(75.0));
    assert_eq!(r.fermentables[4].yield_pct, Some(75.0));
}

#[test]
fn missing_grain_type_defaults_to_grain() {
    let mut r = base_recipe("G");
    r.fermentables = vec![Fermentable {
        name: "M".into(),
        grain_type: None,
        yield_pct: None,
        ..Default::default()
    }];
    r.fill_defaults();
    assert_eq!(r.fermentables[0].grain_type.as_deref(), Some("grain"));
    assert_eq!(r.fermentables[0].yield_pct, Some(75.0));
}

#[test]
fn valid_hop_form_kept_without_note() {
    let mut r = base_recipe("H");
    r.hops = vec![Hop {
        name: "Amarillo".into(),
        form: Some("leaf".into()),
        alpha_pct: Some(9.0),
        ..Default::default()
    }];
    let notes = r.fill_defaults();
    assert_eq!(r.hops[0].form.as_deref(), Some("leaf"));
    assert!(
        !notes.iter().any(|n| n.contains("form changed")),
        "{notes:?}"
    );
}

#[test]
fn invalid_hop_form_changes_to_pellet() {
    let mut r = base_recipe("H");
    r.hops = vec![Hop {
        name: "Mystery".into(),
        form: Some("weird".into()),
        alpha_pct: Some(5.0),
        ..Default::default()
    }];
    let notes = r.fill_defaults();
    assert_eq!(r.hops[0].form.as_deref(), Some("pellet"));
    let form_notes = notes
        .iter()
        .filter(|n| n.contains("form changed to pellet"))
        .count();
    assert_eq!(form_notes, 1, "{notes:?}");
}

#[test]
fn missing_hop_form_defaults_to_pellet_without_note() {
    let mut r = base_recipe("H");
    r.hops = vec![Hop {
        name: "Blank".into(),
        form: None,
        alpha_pct: Some(4.0),
        ..Default::default()
    }];
    let notes = r.fill_defaults();
    assert_eq!(r.hops[0].form.as_deref(), Some("pellet"));
    assert!(
        !notes.iter().any(|n| n.contains("form changed")),
        "{notes:?}"
    );
}

#[test]
fn filled_values_give_no_notes() {
    let mut r = base_recipe("Full");
    r.efficiency_pct = Some(75.0);
    r.fermentables = vec![Fermentable {
        name: "Malt".into(),
        grain_type: Some("grain".into()),
        yield_pct: Some(80.0),
        ..Default::default()
    }];
    r.hops = vec![Hop {
        name: "Cascade".into(),
        form: Some("pellet".into()),
        alpha_pct: Some(5.5),
        ..Default::default()
    }];
    r.yeasts = vec![Yeast {
        name: "US-05".into(),
        form: None,
        attenuation_pct: Some(81.0),
        amount: None,
        amount_is_weight: None,
        packs: None,
    }];
    let notes = r.fill_defaults();
    assert!(notes.is_empty(), "{notes:?}");
}
