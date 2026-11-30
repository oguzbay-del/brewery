//! Error and edge case tests for `beerjson::parse` and `beerjson::write`.
//!
//! These tests use small inline JSON strings and the public API only.
#![allow(clippy::float_cmp)]

use interchange::{Error, beerjson};

/// A minimal valid document with one recipe.
const MINIMAL: &[u8] = br#"{"beerjson":{"version":1.0,"recipes":[{"name":"Simple","type":"all grain","ingredients":{}}]}}"#;

#[test]
fn empty_input_is_rejected() {
    assert!(matches!(beerjson::parse(b""), Err(Error::Format(_))));
}

#[test]
fn invalid_json_is_rejected() {
    assert!(matches!(beerjson::parse(b"{not json"), Err(Error::Format(_))));
}

#[test]
fn json_array_without_root_key_is_rejected() {
    // The root value is an array, so there is no `beerjson` object.
    assert!(matches!(
        beerjson::parse(br#"[{"beerjson":{}}]"#),
        Err(Error::Format(_))
    ));
}

#[test]
fn missing_beerjson_key_is_rejected() {
    assert!(matches!(
        beerjson::parse(br#"{"recipes":[]}"#),
        Err(Error::Format(message)) if message.contains("beerjson")
    ));
}

#[test]
fn zero_recipes_and_no_equipment_is_rejected() {
    assert!(matches!(
        beerjson::parse(br#"{"beerjson":{"version":1.0,"recipes":[]}}"#),
        Err(Error::Format(message))
            if message.contains("no recipe") || message.contains("equipment")
    ));
}

#[test]
fn recipe_without_name_gets_default_name() {
    let doc = beerjson::parse(
        br#"{"beerjson":{"version":1.0,"recipes":[{"type":"all grain","ingredients":{}}]}}"#,
    )
    .unwrap();
    assert_eq!(doc.recipes.len(), 1);
    assert_eq!(doc.recipes[0].name, "Imported recipe");
}

#[test]
fn number_field_with_text_value_is_dropped() {
    // A string where a number is expected must not panic; the value becomes None.
    let doc = beerjson::parse(
        br#"{"beerjson":{"version":1.0,"recipes":[{"name":"Text Number","type":"all grain","batch_size":{"value":"ten","unit":"l"},"ingredients":{}}]}}"#,
    )
    .unwrap();
    assert_eq!(doc.recipes.len(), 1);
    assert_eq!(doc.recipes[0].batch_volume_l, None);
}

#[test]
fn unknown_extra_keys_are_ignored() {
    let doc = beerjson::parse(
        br#"{"beerjson":{"version":1.0,"recipes":[{"name":"Extra","type":"all grain","unknown":{"a":1},"ingredients":{}}]},"extra_root":true}"#,
    )
    .unwrap();
    assert_eq!(doc.recipes.len(), 1);
    assert_eq!(doc.recipes[0].name, "Extra");
}

#[test]
fn unknown_unit_adds_a_warning() {
    // An unknown mass unit is dropped and a warning is recorded on the recipe.
    let doc = beerjson::parse(
        br#"{"beerjson":{"version":1.0,"recipes":[{"name":"Units","type":"all grain","ingredients":{"fermentable_additions":[{"name":"Malt","type":"grain","amount":{"value":1,"unit":"stone"}}]}}]}}"#,
    )
    .unwrap();
    assert_eq!(doc.recipes[0].fermentables.len(), 1);
    assert_eq!(doc.recipes[0].fermentables[0].amount_kg, 0.0);
    assert!(
        doc.recipes[0]
            .warnings
            .iter()
            .any(|w| w.contains("stone"))
    );
}

#[test]
fn write_of_empty_list_has_empty_recipes() {
    let text = beerjson::write(&[]);
    assert!(text.contains("\"beerjson\""));
    assert!(text.contains("\"recipes\": []"));
}

#[test]
fn write_then_parse_keeps_recipe_name() {
    let doc = beerjson::parse(MINIMAL).unwrap();
    assert_eq!(doc.recipes.len(), 1);
    let text = beerjson::write(&doc.recipes);
    let back = beerjson::parse(text.as_bytes()).unwrap();
    assert_eq!(back.recipes.len(), 1);
    assert_eq!(back.recipes[0].name, "Simple");
}

#[test]
fn write_then_parse_keeps_recipe_kind_and_empty_ingredients() {
    let doc = beerjson::parse(MINIMAL).unwrap();
    let text = beerjson::write(&doc.recipes);
    let back = beerjson::parse(text.as_bytes()).unwrap();
    let recipe = &back.recipes[0];
    assert_eq!(recipe.kind, "all_grain");
    assert!(recipe.fermentables.is_empty());
    assert!(recipe.hops.is_empty());
    assert_eq!(text, beerjson::write(&back.recipes));
}
