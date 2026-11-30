//! Negative tests for `billing::jws`.
//!
//! The tests use bad input only. They do not sign a token, and they do not use a key.

use billing::jws::{JwsError, JwsVerifier};

/// Test clock: 2026-01-01T00:00:00Z.
const NOW: i64 = 1_767_225_600;

/// The header `{"alg":"ES256"}`, encoded as base64url without padding.
const HEADER_ES256: &str = "eyJhbGciOiJFUzI1NiJ9";
/// The payload `{}`, encoded as base64url without padding.
const PAYLOAD: &str = "e30";

/// Verifies `jws` at [`NOW`] and returns the error.
fn reject(jws: &str) -> JwsError {
    match JwsVerifier::apple().verify(jws, NOW) {
        Ok(payload) => panic!("the verifier must reject the input, but it returned {payload}"),
        Err(error) => error,
    }
}

#[test]
fn rejects_the_empty_string() {
    assert_eq!(reject(""), JwsError::Malformed("expected three parts"));
}

#[test]
fn rejects_a_string_without_dots() {
    assert_eq!(
        reject("not-a-jws"),
        JwsError::Malformed("expected three parts")
    );
}

#[test]
fn rejects_a_string_with_two_parts() {
    assert_eq!(reject("a.b"), JwsError::Malformed("expected three parts"));
}

#[test]
fn rejects_a_string_with_four_parts() {
    assert_eq!(
        reject("a.b.c.d"),
        JwsError::Malformed("expected three parts")
    );
}

#[test]
fn rejects_three_parts_that_are_not_base64() {
    assert_eq!(
        reject("!!!.e30.AAAA"),
        JwsError::Malformed("bad base64url")
    );
}

#[test]
fn rejects_a_header_that_is_not_json() {
    // "bm90IGpzb24" is the base64url text of `not json`.
    assert_eq!(
        reject("bm90IGpzb24.e30.AAAA"),
        JwsError::Malformed("header is not JSON")
    );
}

#[test]
fn rejects_a_header_without_algorithm() {
    // The header "e30" is the JSON object `{}`.
    assert_eq!(reject("e30.e30.AAAA"), JwsError::Algorithm);
}

#[test]
fn rejects_a_header_without_certificate_chain() {
    let jws = format!("{HEADER_ES256}.{PAYLOAD}.AAAA");
    assert_eq!(reject(&jws), JwsError::Chain("no x5c"));
}
