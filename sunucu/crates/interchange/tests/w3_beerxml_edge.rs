//! Error and edge case tests for the `BeerXML` reader and writer.
//!
//! These tests use the public API only. The inline documents are small and
//! self-contained. The tests in `formats.rs` cover the happy paths, so they
//! are not repeated here.

use interchange::{Error, beerxml, xml};

/// Returns a small but complete `BeerXML` document with one extract recipe.
///
/// The recipe type is `Extract`, so the reader does not require `EFFICIENCY`
/// or `MASH`. This keeps the document short and makes it a good base for the
/// round-trip tests.
fn recipe_xml(name: &str) -> String {
    format!(
        r#"<RECIPES><RECIPE>
    <NAME>{name}</NAME>
    <VERSION>1</VERSION>
    <TYPE>Extract</TYPE>
    <BREWER>Test Brewer</BREWER>
    <BATCH_SIZE>20</BATCH_SIZE>
    <BOIL_SIZE>25</BOIL_SIZE>
    <BOIL_TIME>60</BOIL_TIME>
    <STYLE>
      <NAME>Test Style</NAME>
      <CATEGORY>Test</CATEGORY>
      <CATEGORY_NUMBER>1</CATEGORY_NUMBER>
      <STYLE_LETTER>A</STYLE_LETTER>
      <STYLE_GUIDE>BJCP</STYLE_GUIDE>
      <TYPE>Ale</TYPE>
      <OG_MIN>1.040</OG_MIN>
      <OG_MAX>1.060</OG_MAX>
      <FG_MIN>1.010</FG_MIN>
      <FG_MAX>1.020</FG_MAX>
      <IBU_MIN>20</IBU_MIN>
      <IBU_MAX>40</IBU_MAX>
      <COLOR_MIN>5</COLOR_MIN>
      <COLOR_MAX>15</COLOR_MAX>
    </STYLE>
    <FERMENTABLES>
      <FERMENTABLE>
        <NAME>Pale Extract</NAME>
        <VERSION>1</VERSION>
        <TYPE>Extract</TYPE>
        <AMOUNT>3</AMOUNT>
        <YIELD>80</YIELD>
        <COLOR>5</COLOR>
      </FERMENTABLE>
    </FERMENTABLES>
    <HOPS></HOPS>
    <YEASTS></YEASTS>
    <MISCS></MISCS>
    <WATERS></WATERS>
  </RECIPE></RECIPES>"#
    )
}

#[test]
fn empty_input_is_error() {
    // An empty document has no root element.
    assert!(beerxml::parse(b"").is_err());
}

#[test]
fn non_xml_input_is_error() {
    // The input is text and it has no XML element.
    assert!(beerxml::parse(b"this is not xml").is_err());
}

#[test]
fn wrong_root_element_is_rejected() {
    assert!(matches!(
        beerxml::parse(b"<FOO></FOO>"),
        Err(Error::Format(message)) if message.contains("unexpected root element")
    ));
}

#[test]
fn recipes_root_without_recipes_is_rejected() {
    // A `RECIPES` root with zero `RECIPE` children has no content.
    assert!(matches!(
        beerxml::parse(b"<RECIPES></RECIPES>"),
        Err(Error::Format(message)) if message.contains("no recipe")
    ));
}

#[test]
fn recipe_missing_name_is_rejected() {
    let source = "<RECIPES><RECIPE><VERSION>1</VERSION></RECIPE></RECIPES>";
    assert!(matches!(
        beerxml::parse(source.as_bytes()),
        Err(Error::Format(message)) if message.contains("NAME")
    ));
}

#[test]
fn numeric_field_with_text_is_rejected() {
    // `BATCH_SIZE` must be a number. The reader reports the field name.
    let source = concat!(
        "<RECIPES><RECIPE>",
        "<NAME>N</NAME>",
        "<VERSION>1</VERSION>",
        "<TYPE>Extract</TYPE>",
        "<BREWER>B</BREWER>",
        "<BATCH_SIZE>not-a-number</BATCH_SIZE>",
        "</RECIPE></RECIPES>",
    );
    assert!(matches!(
        beerxml::parse(source.as_bytes()),
        Err(Error::Format(message)) if message.contains("BATCH_SIZE")
    ));
}

#[test]
fn very_long_text_value_is_accepted() {
    let long_name = "a".repeat(10_000);
    let doc = beerxml::parse(recipe_xml(&long_name).as_bytes()).unwrap();
    assert_eq!(doc.recipes.len(), 1);
    assert_eq!(doc.recipes[0].name.len(), 10_000);
}

#[test]
fn write_empty_list_produces_valid_recipes_document() {
    let text = beerxml::write(&[]);
    assert!(text.contains("<RECIPES>"));
    assert!(text.contains("</RECIPES>"));
    // The result is valid XML with a `RECIPES` root.
    assert!(xml::parse(text.as_bytes(), xml::Limits::default()).is_ok());
}

#[test]
fn write_equipment_file_empty_list_is_valid_xml() {
    let text = beerxml::write_equipment_file(&[]);
    assert!(text.contains("<EQUIPMENTS>"));
    assert!(text.contains("</EQUIPMENTS>"));
    // The result is valid XML with an `EQUIPMENTS` root.
    assert!(xml::parse(text.as_bytes(), xml::Limits::default()).is_ok());
}

#[test]
fn write_then_parse_keeps_name() {
    let doc = beerxml::parse(recipe_xml("Round Trip Name").as_bytes()).unwrap();
    let text = beerxml::write(&doc.recipes);
    let again = beerxml::parse(text.as_bytes()).unwrap();
    assert_eq!(again.recipes.len(), 1);
    assert_eq!(again.recipes[0].name, "Round Trip Name");
}
