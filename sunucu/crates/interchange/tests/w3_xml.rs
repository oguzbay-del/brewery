use interchange::xml::{Dialect, Element, Limits, escape, parse, parse_with};

fn parse_ok(input: &str) -> Element {
    match parse(input.as_bytes(), Limits::default()) {
        Ok(root) => root,
        Err(error) => panic!("parse of a valid document failed: {error}"),
    }
}

#[test]
fn parses_valid_document_with_nested_children() {
    let root = parse_ok(
        r"<recipe><name>Citra Pale Ale</name><batch><number>12</number><og>1.052</og></batch><hops><hop><alpha>12.5</alpha></hop><hop><alpha>8</alpha></hop></hops></recipe>",
    );

    assert_eq!(root.name, "recipe");
    assert_eq!(root.text_of("name"), Some("Citra Pale Ale"));

    let batch = root.child("batch").expect("batch child");
    assert_eq!(batch.name, "batch");
    assert_eq!(batch.text_of("number"), Some("12"));
    assert_eq!(batch.text_of("og"), Some("1.052"));

    let hops = root.child("hops").expect("hops child");
    assert_eq!(hops.children_named("hop").count(), 2);
}

#[test]
fn finds_child_and_children_by_name() {
    let root = parse_ok("<a><b><c>text</c></b><b>second</b></a>");

    assert_eq!(root.children_named("b").count(), 2);
    assert!(root.child("c").is_none());

    let first_b = root.child("b").expect("first b");
    assert_eq!(first_b.child("c").expect("c").text, "text");

    let second_b = root.children_named("b").nth(1).expect("second b");
    assert_eq!(second_b.text, "second");
}

#[test]
fn text_of_returns_none_for_missing_child() {
    let root = parse_ok("<a><empty></empty></a>");

    assert_eq!(root.text_of("missing"), None);
    assert_eq!(root.text_of("empty"), None);
}

#[test]
fn text_of_returns_trimmed_text() {
    let root = parse_ok("<a><name>  Citra  </name></a>");

    assert_eq!(root.text_of("name"), Some("Citra"));
}

#[test]
fn number_of_parses_valid_number() {
    let root = parse_ok("<a><n> 12.5 kg </n><m>8</m></a>");

    assert_eq!(root.number_of("n"), Some(12.5));
    assert_eq!(root.number_of("m"), Some(8.0));
}

#[test]
fn number_of_returns_none_for_invalid_number() {
    let root = parse_ok("<a><n>not-a-number</n><m>1,5</m></a>");

    assert_eq!(root.number_of("n"), None);
    assert_eq!(root.number_of("m"), None);
}

#[test]
fn number_of_returns_none_for_missing_child() {
    let root = parse_ok("<a><n>12.5</n></a>");

    assert_eq!(root.number_of("missing"), None);
}

#[test]
fn bool_of_accepts_true_and_false_forms() {
    let root = parse_ok("<a><t1>TRUE</t1><t2>true</t2><f1>FALSE</f1><f2>false</f2></a>");

    assert_eq!(root.bool_of("t1"), Some(true));
    assert_eq!(root.bool_of("t2"), Some(true));
    assert_eq!(root.bool_of("f1"), Some(false));
    assert_eq!(root.bool_of("f2"), Some(false));

    let other = parse_ok("<a><f3>0</f3></a>");

    assert_eq!(other.bool_of("f3"), Some(false));
}

#[test]
fn bool_of_returns_none_for_missing_child() {
    let root = parse_ok("<a><t>TRUE</t></a>");

    assert_eq!(root.bool_of("missing"), None);
}

#[test]
fn input_above_max_bytes_returns_error() {
    let limits = Limits {
        max_bytes: 3,
        ..Limits::default()
    };

    assert!(parse(b"<a/>", limits).is_err());
}

#[test]
fn input_above_max_depth_returns_error() {
    let limits = Limits {
        max_depth: 1,
        ..Limits::default()
    };

    assert!(parse(b"<a><b></b></a>", limits).is_err());
}

#[test]
fn input_above_max_elements_returns_error() {
    let limits = Limits {
        max_elements: 2,
        ..Limits::default()
    };

    assert!(parse(b"<a><b/><c/></a>", limits).is_err());
}

#[test]
fn malformed_xml_returns_error() {
    assert!(parse(b"<a><b></a>", Limits::default()).is_err());
    assert!(parse(b"<a>", Limits::default()).is_err());
}

#[test]
fn empty_input_returns_error() {
    assert!(parse(b"", Limits::default()).is_err());
    assert!(parse(b"   ", Limits::default()).is_err());
}

#[test]
fn doctype_is_rejected() {
    assert!(parse(b"<!DOCTYPE a><a/>", Limits::default()).is_err());
}

#[test]
fn strict_rejects_unknown_entity() {
    assert!(parse(b"<a>&nbsp;</a>", Limits::default()).is_err());
}

#[test]
fn strict_accepts_predefined_entities() {
    let root = parse_ok("<a>&amp;&lt;&gt;&quot;&apos;</a>");

    assert_eq!(root.text, "&<>\"'");
}

#[test]
fn html_dialect_accepts_html_entity() {
    let root = parse_with(b"<a>&auml;</a>", Limits::default(), Dialect::Html)
        .expect("valid HTML-dialect XML");

    assert_eq!(root.name, "a");
    assert_eq!(root.text, "ä");
}

#[test]
fn escape_escapes_markup_characters() {
    let input = r#"a & b < c > d "e" 'f'"#;
    let expected = r"a &amp; b &lt; c &gt; d &quot;e&quot; &apos;f&apos;";

    assert_eq!(escape(input), expected);
}

#[test]
fn escape_drops_control_characters_that_xml_does_not_allow() {
    assert_eq!(escape("a\u{1}b\tc\n"), "ab\tc\n");
    assert_eq!(escape(""), "");
}
