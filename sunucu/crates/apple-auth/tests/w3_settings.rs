//! Tests for the Apple token-endpoint settings lookup (W3-RS-10).
//!
//! The tests use a closure over a `HashMap` as the lookup. They do not read the
//! real environment. All values are fake.

use std::collections::HashMap;

use apple_auth::settings::{AppleTokenSettings, client_ids_from_lookup};

/// Fake PEM wrapper. The body decodes to `test`. This is not a real key.
const FAKE_PRIVATE_KEY_PEM: &str =
    "-----BEGIN PRIVATE KEY-----\ndGVzdA==\n-----END PRIVATE KEY-----\n";

/// Builds a lookup closure over a `HashMap` with the given pairs.
fn lookup_from(pairs: &[(&str, &str)]) -> impl Fn(&str) -> Option<String> {
    let map: HashMap<String, String> = pairs
        .iter()
        .map(|(name, value)| ((*name).to_owned(), (*value).to_owned()))
        .collect();
    move |name: &str| map.get(name).cloned()
}

#[test]
fn client_ids_is_empty_when_variable_is_unset() {
    let lookup = lookup_from(&[]);
    let client_ids = client_ids_from_lookup(&lookup);
    assert!(
        client_ids.is_empty(),
        "unset APPLE_CLIENT_IDS must give no ids"
    );
}

#[test]
fn one_client_id_is_returned() {
    let lookup = lookup_from(&[("APPLE_CLIENT_IDS", "com.example.app")]);
    let client_ids = client_ids_from_lookup(&lookup);
    assert_eq!(client_ids, vec!["com.example.app".to_owned()]);
}

#[test]
fn several_client_ids_keep_their_order() {
    let lookup = lookup_from(&[(
        "APPLE_CLIENT_IDS",
        "com.example.one,com.example.two,com.example.three",
    )]);
    let client_ids = client_ids_from_lookup(&lookup);
    assert_eq!(
        client_ids,
        vec![
            "com.example.one".to_owned(),
            "com.example.two".to_owned(),
            "com.example.three".to_owned(),
        ]
    );
}

#[test]
fn empty_values_give_no_client_ids() {
    for raw in ["", "   ", ",", " , , "] {
        let pairs = [("APPLE_CLIENT_IDS", raw)];
        let lookup = lookup_from(&pairs);
        let client_ids = client_ids_from_lookup(&lookup);
        assert!(
            client_ids.is_empty(),
            "value {raw:?} must give no client ids"
        );
    }
}

#[test]
fn spaces_around_a_client_id_are_trimmed() {
    let lookup = lookup_from(&[("APPLE_CLIENT_IDS", "  com.example.app ,  com.example.two  ")]);
    let client_ids = client_ids_from_lookup(&lookup);
    assert_eq!(
        client_ids,
        vec!["com.example.app".to_owned(), "com.example.two".to_owned()]
    );
}

#[test]
fn settings_is_none_when_no_apple_key_is_set() {
    let lookup = lookup_from(&[("APPLE_CLIENT_IDS", "com.example.app")]);
    let client_ids = client_ids_from_lookup(&lookup);
    let settings = AppleTokenSettings::from_lookup(&lookup, &client_ids)
        .expect("an empty Apple key set must not give an error");
    assert!(settings.is_none(), "an empty Apple key set must give None");
}

#[test]
fn partial_apple_keys_give_an_error() {
    let lookup = lookup_from(&[
        ("APPLE_TEAM_ID", "TEAM000000"),
        ("APPLE_KEY_ID", "KEY0000000"),
    ]);
    let client_ids = vec!["com.example.app".to_owned()];
    let error = AppleTokenSettings::from_lookup(&lookup, &client_ids)
        .expect_err("a partial Apple key set must give an error");
    let text = format!("{error:?}");
    assert!(
        text.contains("APPLE_TEAM_ID"),
        "the error must name the Apple key set: {text}"
    );
    assert!(
        text.contains("must be set together"),
        "the error must explain the partial set: {text}"
    );
}

#[test]
fn client_ids_are_required_when_apple_keys_are_set() {
    let lookup = lookup_from(&[
        ("APPLE_TEAM_ID", "TEAM000000"),
        ("APPLE_KEY_ID", "KEY0000000"),
        ("APPLE_PRIVATE_KEY", FAKE_PRIVATE_KEY_PEM),
    ]);
    let error = AppleTokenSettings::from_lookup(&lookup, &[])
        .expect_err("no client id must give an error when the key set is complete");
    let text = format!("{error:?}");
    assert!(
        text.contains("APPLE_CLIENT_IDS"),
        "the error must name APPLE_CLIENT_IDS: {text}"
    );
}

#[test]
fn full_apple_keys_give_settings() {
    let lookup = lookup_from(&[
        ("APPLE_TEAM_ID", "  TEAM000000  "),
        ("APPLE_KEY_ID", "KEY0000000"),
        ("APPLE_PRIVATE_KEY", FAKE_PRIVATE_KEY_PEM),
    ]);
    let client_ids = vec!["com.example.app".to_owned()];
    let settings = AppleTokenSettings::from_lookup(&lookup, &client_ids)
        .expect("a full Apple key set must not give an error")
        .expect("a full Apple key set must give Some");
    assert_eq!(settings.team_id, "TEAM000000");
    assert_eq!(settings.key_id, "KEY0000000");
    assert_eq!(settings.private_key, b"test".to_vec());
    assert_eq!(settings.client_ids, client_ids);
    assert_eq!(settings.token_url, "https://appleid.apple.com/auth/token");
    assert_eq!(settings.revoke_url, "https://appleid.apple.com/auth/revoke");
}
