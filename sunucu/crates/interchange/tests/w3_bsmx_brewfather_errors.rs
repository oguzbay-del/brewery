//! Error and warning cases for the BSMX and Brewfather readers.
//!
//! The round-trip and happy-path tests are in `formats.rs`. This file tests the public error
//! paths of `bsmx::parse` and `brewfather::parse`: empty input, wrong format, truncated input, a
//! valid document with no data, non-UTF-8 bytes, and one warning path for each reader.

use interchange::{Error, brewfather, bsmx};

/// Calls `bsmx::parse` and returns the message of the `Error::Format` variant.
/// Panics when the result is `Ok` or another error variant.
fn bsmx_format_message(input: &[u8]) -> String {
    match bsmx::parse(input) {
        Err(Error::Format(message)) => message,
        Err(other) => panic!("expected Error::Format, got {other:?}"),
        Ok(_) => panic!("expected an error, got Ok"),
    }
}

/// Calls `brewfather::parse` and returns the message of the `Error::Format` variant.
/// Panics when the result is `Ok` or another error variant.
fn brewfather_format_message(input: &[u8]) -> String {
    match brewfather::parse(input) {
        Err(Error::Format(message)) => message,
        Err(other) => panic!("expected Error::Format, got {other:?}"),
        Ok(_) => panic!("expected an error, got Ok"),
    }
}

#[test]
fn bsmx_empty_input_is_format_error() {
    assert!(matches!(bsmx::parse(b""), Err(Error::Format(_))));
}

#[test]
fn bsmx_rejects_json_input() {
    assert!(matches!(
        bsmx::parse(br#"{"recipes": []}"#),
        Err(Error::Format(_))
    ));
}

#[test]
fn bsmx_rejects_truncated_document() {
    // If the HTML-dialect parser rejects the unclosed document, the error is a parse error. If
    // it accepts the document, the result is an empty document and the error is the empty-data
    // error. Both results are `Error::Format`.
    assert!(matches!(
        bsmx::parse(b"<Selections><Data>"),
        Err(Error::Format(_))
    ));
}

#[test]
fn bsmx_rejects_non_utf8_bytes() {
    assert!(matches!(bsmx::parse(b"\xff\xfe"), Err(Error::Format(_))));
}

#[test]
fn bsmx_rejects_wrong_root_element() {
    let message = bsmx_format_message(b"<NotSelections><Data/></NotSelections>");
    assert!(message.contains("unexpected root element"));
}

#[test]
fn bsmx_valid_document_without_recipes_is_error() {
    let message = bsmx_format_message(b"<Selections><Data></Data></Selections>");
    assert!(message.contains("no recipe or equipment found"));
}

#[test]
fn bsmx_warns_on_grain_type_one() {
    let xml = concat!(
        "<Selections><Data><Recipe>",
        "<Ingredients><Data>",
        "<Grain><F_G_TYPE>1</F_G_TYPE><F_G_NAME>Test Malt</F_G_NAME></Grain>",
        "</Data></Ingredients>",
        "</Recipe></Data></Selections>"
    );
    let doc = bsmx::parse(xml.as_bytes()).unwrap();
    let recipe = &doc.recipes[0];
    assert!(recipe.warnings.iter().any(|w| w.contains("grain type 1")));
}

#[test]
fn brewfather_empty_input_is_format_error() {
    assert!(matches!(brewfather::parse(b""), Err(Error::Format(_))));
}

#[test]
fn brewfather_rejects_xml_input() {
    assert!(matches!(
        brewfather::parse(b"<Selections><Data/></Selections>"),
        Err(Error::Format(_))
    ));
}

#[test]
fn brewfather_rejects_truncated_json() {
    assert!(matches!(
        brewfather::parse(br#"{"recipes": [{"name": "x""#),
        Err(Error::Format(_))
    ));
}

#[test]
fn brewfather_rejects_non_utf8_bytes() {
    assert!(matches!(
        brewfather::parse(b"\xff\xfe{"),
        Err(Error::Format(_))
    ));
}

#[test]
fn brewfather_unknown_object_shape_is_error() {
    let message = brewfather_format_message(br#"{"foo": 1}"#);
    assert!(message.contains("not a Brewfather recipe file"));
}

#[test]
fn brewfather_empty_array_is_error() {
    let message = brewfather_format_message(b"[]");
    assert!(message.contains("no recipe or equipment found"));
}

#[test]
fn brewfather_warns_on_unknown_misc_unit() {
    let json = br#"[{"name":"W","miscs":[{"name":"Whirlfloc","amount":1,"unit":"tsp"}]}]"#;
    let doc = brewfather::parse(json).unwrap();
    let recipe = &doc.recipes[0];
    assert!(recipe.warnings.iter().any(|w| w.contains("misc unit tsp")));
}
