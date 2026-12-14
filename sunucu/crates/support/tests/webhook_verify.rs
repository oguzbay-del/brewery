//! Tests for `support::webhook::verify` (issue #1575).
//!
//! `verify` checks `X-Hub-Signature-256` (`sha256=<hex>`) of the raw body.
//! The HMAC-SHA256 vectors below are string constants. The test does not calculate them.

use support::webhook::verify;

/// Valid signature of the body `hello` with the secret `secret`.
const HELLO_SIG: &str = "88aab3ede8d3adf94d26ab90d3bafd4a2083070c3bcce9c014ee04a443847c0b";
/// Valid signature of the empty body with the secret `secret`.
const EMPTY_SIG: &str = "f9e66e179b6747ae54108f82f8ade8b3c25d76fd30afde6c395822c530196169";
const HELLO: &[u8] = b"hello";
const SECRET: &[u8] = b"secret";

#[test]
fn valid_signature_is_accepted() {
    let lower = format!("sha256={HELLO_SIG}");
    assert!(
        verify(SECRET, Some(lower.as_str()), HELLO),
        "lower case hex"
    );

    let upper = format!("sha256={}", HELLO_SIG.to_ascii_uppercase());
    assert!(
        verify(SECRET, Some(upper.as_str()), HELLO),
        "upper case hex"
    );

    let empty = format!("sha256={EMPTY_SIG}");
    assert!(
        verify(SECRET, Some(empty.as_str()), b""),
        "empty body"
    );
}

#[test]
fn missing_or_badly_formed_header_is_rejected() {
    let valid = format!("sha256={HELLO_SIG}");
    let no_prefix = HELLO_SIG.to_owned();
    let sha1 = format!("sha1={HELLO_SIG}");
    let not_hex = format!("sha256={}", "z".repeat(64));

    assert!(verify(SECRET, Some(valid.as_str()), HELLO), "control");

    let cases: [Option<&str>; 8] = [
        None,
        Some(""),
        Some(no_prefix.as_str()),
        Some(sha1.as_str()),
        Some("sha256="),
        Some("sha256=abc"),
        Some(not_hex.as_str()),
        Some("sha256=\u{e9}"),
    ];
    for header in cases {
        assert!(!verify(SECRET, header, HELLO), "header: {header:?}");
    }
}

#[test]
fn wrong_secret_body_or_signature_length_is_rejected() {
    let valid = format!("sha256={HELLO_SIG}");
    let short = format!("sha256={}", &HELLO_SIG[..62]);
    let changed = format!("sha256={}c", &HELLO_SIG[..63]);

    assert!(
        !verify(b"other", Some(valid.as_str()), HELLO),
        "wrong secret"
    );
    assert!(
        !verify(SECRET, Some(valid.as_str()), b"hellO"),
        "wrong body"
    );
    assert!(
        !verify(SECRET, Some(short.as_str()), HELLO),
        "signature cut to 31 bytes"
    );
    assert!(
        !verify(SECRET, Some(changed.as_str()), HELLO),
        "last hex character changed"
    );
}
