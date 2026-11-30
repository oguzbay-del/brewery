//! Tests of the public functions of `interchange::csv`.
//!
//! These tests protect the escaping against formula injection: a cell that starts with `=`,
//! `+`, `-`, `@`, tab or carriage return gets a leading single quote.

use interchange::csv::{cell, line, number, text_line};

#[test]
fn cell_escapes_equals_prefix() {
    assert_eq!(cell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
}

#[test]
fn cell_escapes_plus_prefix() {
    assert_eq!(cell("+1"), "'+1");
}

#[test]
fn cell_escapes_minus_prefix() {
    assert_eq!(cell("-1"), "'-1");
}

#[test]
fn cell_escapes_at_prefix() {
    assert_eq!(cell("@SUM"), "'@SUM");
}

#[test]
fn cell_escapes_tab_prefix() {
    assert_eq!(cell("\tx"), "'\tx");
}

#[test]
fn cell_escapes_carriage_return_prefix() {
    // The single quote goes first. The cell has a CR, so it is quoted too.
    assert_eq!(cell("\rx"), "\"'\rx\"");
}

#[test]
fn cell_keeps_plain_text() {
    assert_eq!(cell("Mash pH 5.38"), "Mash pH 5.38");
}

#[test]
fn cell_keeps_empty_string() {
    assert_eq!(cell(""), "");
}

#[test]
fn cell_quotes_comma() {
    assert_eq!(cell("a,b"), "\"a,b\"");
}

#[test]
fn cell_quotes_line_break() {
    assert_eq!(cell("a\nb"), "\"a\nb\"");
}

#[test]
fn cell_doubles_a_quote() {
    assert_eq!(cell("say \"hi\""), "\"say \"\"hi\"\"\"");
}

#[test]
fn cell_keeps_tab_inside_text() {
    // A tab in the middle of a cell is not a formula prefix and not a delimiter.
    assert_eq!(cell("a\tb"), "a\tb");
}

#[test]
fn number_writes_integers() {
    assert_eq!(number(4.0), "4");
}

#[test]
fn number_writes_fractions() {
    assert_eq!(number(1.5), "1.5");
}

#[test]
fn number_writes_negative_values() {
    assert_eq!(number(-2.25), "-2.25");
}

#[test]
fn line_ends_with_crlf() {
    let cells = ["a".to_owned(), "b".to_owned()];
    assert_eq!(line(&cells), "a,b\r\n");
}

#[test]
fn line_of_one_cell_ends_with_crlf() {
    let cells = ["only".to_owned()];
    assert_eq!(line(&cells), "only\r\n");
}

#[test]
fn text_line_escapes_every_cell() {
    assert_eq!(text_line(&["=1", "a,b", "p"]), "'=1,\"a,b\",p\r\n");
}

#[test]
fn text_line_keeps_plain_cells() {
    assert_eq!(text_line(&["name", "amount"]), "name,amount\r\n");
}
