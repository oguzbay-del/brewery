//! Tests for the pure helpers of the `support` crate (issue #673, W3-RS-11).
//!
//! The tests use public functions only. They do not open a database connection.
//! The assertions record the behaviour of the code at this commit.

use support::{github_filter, is_customer_comment, sync_filter};
use support::{CUSTOMER_HEADER, EVENT_ENTITY, MARKER, REQUEST_ENTITY};

/// Returns a comment that the application writes for a customer message.
fn customer_comment(text: &str) -> String {
    format!("{MARKER}0192f1c0-7a3b-7000-8000-00000000000c -->\n{CUSTOMER_HEADER}\n{text}")
}

#[test]
fn customer_comment_is_detected() {
    let body = customer_comment("Mash pH 5.38.");
    assert!(is_customer_comment(&body));
}

#[test]
fn customer_comment_without_text_is_detected() {
    let body = format!("{MARKER}1 -->\n{CUSTOMER_HEADER}");
    assert!(is_customer_comment(&body));
}

#[test]
fn customer_comment_with_trailing_newline_is_detected() {
    let body = format!("{MARKER}1 -->\n{CUSTOMER_HEADER}\nSelam\n\n");
    assert!(is_customer_comment(&body));
}

#[test]
fn customer_comment_with_crlf_line_ending_is_detected() {
    let body = format!("{MARKER}1 -->\r\n{CUSTOMER_HEADER}\r\nSelam");
    assert!(is_customer_comment(&body));
}

#[test]
fn staff_comment_is_not_a_customer_comment() {
    assert!(!is_customer_comment("**Destek**\nSorun çözüldü."));
    assert!(!is_customer_comment("Sorun çözüldü."));
    assert!(!is_customer_comment(CUSTOMER_HEADER));
}

#[test]
fn empty_body_is_not_a_customer_comment() {
    assert!(!is_customer_comment(""));
}

#[test]
fn body_with_only_spaces_is_not_a_customer_comment() {
    for body in [" ", "   ", "\t", "\n", "\n\n", "  \t \n "] {
        assert!(!is_customer_comment(body), "body: {body:?}");
    }
}

#[test]
fn marker_in_the_middle_is_not_a_customer_comment() {
    let body = format!("Merhaba\n{MARKER}1 -->\n{CUSTOMER_HEADER}\nSelam");
    assert!(!is_customer_comment(&body));
}

#[test]
fn marker_without_the_header_line_is_not_a_customer_comment() {
    let body = format!("{MARKER}1 -->");
    assert!(!is_customer_comment(&body));

    let body = format!("{MARKER}1 -->\nMusteri yazdi");
    assert!(!is_customer_comment(&body));
}

#[test]
fn leading_space_before_the_marker_is_not_a_customer_comment() {
    let body = format!(" {MARKER}1 -->\n{CUSTOMER_HEADER}\nSelam");
    assert!(!is_customer_comment(&body));
}

#[test]
fn trailing_space_after_the_header_is_not_a_customer_comment() {
    let body = format!("{MARKER}1 -->\n{CUSTOMER_HEADER} \nSelam");
    assert!(!is_customer_comment(&body));
}

#[test]
fn sync_filter_is_stable_and_not_empty() {
    let filter = sync_filter();
    assert!(!filter.is_empty());
    assert_eq!(filter, sync_filter());
    assert!(filter.contains(REQUEST_ENTITY));
    assert!(filter.ends_with(".>"));
}

#[test]
fn github_filter_is_stable_and_not_empty() {
    let filter = github_filter();
    assert!(!filter.is_empty());
    assert_eq!(filter, github_filter());
    assert!(filter.contains(EVENT_ENTITY));
    assert!(filter.ends_with(".>"));
}

#[test]
fn sync_filter_and_github_filter_are_different() {
    assert_ne!(sync_filter(), github_filter());
}

#[test]
fn filters_use_the_same_subject_prefix() {
    let sync = sync_filter();
    let suffix = format!(".*.{REQUEST_ENTITY}.>");
    let prefix = sync
        .strip_suffix(suffix.as_str())
        .expect("the sync filter ends with the request entity");
    assert!(!prefix.is_empty());
    assert_eq!(github_filter(), format!("{prefix}._.{EVENT_ENTITY}.>"));
}
