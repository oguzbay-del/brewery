//! Tests for the key and token parts of the fake OIDC provider (issue #675).
//!
//! The tests use the public API only. They format the base URL and the keys. No server starts.

use std::sync::{Arc, OnceLock};

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use fake_oidc::{FakeOidc, MintSpec, Provider};
use serde_json::Value;

/// The base URL of the tests. No server listens on this address.
const BASE: &str = "http://localhost:1";

/// One provider for the tests that do not change the keys. Key generation is slow.
static SHARED: OnceLock<Arc<FakeOidc>> = OnceLock::new();

/// Returns the shared provider.
fn shared() -> Arc<FakeOidc> {
    Arc::clone(SHARED.get_or_init(|| FakeOidc::new(BASE)))
}

#[test]
fn issuer_uses_the_base_url_and_the_provider_segment() {
    let oidc = shared();
    let apple = oidc.issuer(Provider::Apple);
    let google = oidc.issuer(Provider::Google);
    assert_eq!(apple, "http://localhost:1/apple");
    assert_eq!(google, "http://localhost:1/google");
    assert_ne!(apple, google);
}

#[test]
fn jwks_url_extends_the_issuer() {
    let oidc = shared();
    for provider in [Provider::Apple, Provider::Google] {
        let url = oidc.jwks_url(provider);
        assert!(url.starts_with(BASE));
        assert_eq!(url, format!("{}/jwks", oidc.issuer(provider)));
    }
    assert_ne!(
        oidc.jwks_url(Provider::Apple),
        oidc.jwks_url(Provider::Google)
    );
}

#[test]
fn kid_is_stable_between_two_calls() {
    let oidc = shared();
    assert_eq!(oidc.kid(Provider::Apple), oidc.kid(Provider::Apple));
    assert_eq!(oidc.kid(Provider::Google), oidc.kid(Provider::Google));
    assert_ne!(oidc.kid(Provider::Apple), oidc.kid(Provider::Google));
}

#[test]
fn jwks_holds_only_the_current_key() {
    let oidc = shared();
    for provider in [Provider::Apple, Provider::Google] {
        let document = oidc.jwks(provider);
        let keys = keys_of(&document);
        assert_eq!(keys.len(), 1);
        assert_eq!(kids_of(&document), [oidc.kid(provider)]);
    }
}

#[test]
fn rotate_replaces_the_published_key() {
    let oidc = FakeOidc::new(BASE);
    let published = oidc.kid(Provider::Apple);
    let rotated = oidc.rotate(Provider::Apple);
    assert_ne!(published, rotated);
    let document = oidc.jwks(Provider::Apple);
    let kids = kids_of(&document);
    assert_eq!(kids.len(), 1);
    assert_eq!(kids, [rotated]);
    assert!(!kids.contains(&published));
}

#[test]
fn rotate_keeps_the_other_provider_key() {
    let oidc = FakeOidc::new(BASE);
    let other = oidc.kid(Provider::Google);
    let published = oidc.kid(Provider::Apple);
    let rotated = oidc.rotate(Provider::Apple);
    assert_ne!(rotated, published);
    assert_eq!(oidc.kid(Provider::Apple), rotated);
    assert_eq!(oidc.kid(Provider::Google), other);
    assert_eq!(kids_of(&oidc.jwks(Provider::Google)), [other]);
}

#[test]
fn mint_writes_the_current_kid_into_the_header() {
    let oidc = shared();
    let spec = MintSpec {
        aud: "test-client".to_owned(),
        ..MintSpec::default()
    };
    let token = oidc.mint(Provider::Apple, &spec);
    assert_eq!(token.split('.').count(), 3);
    let header = token_header(&token);
    let expected = oidc.kid(Provider::Apple);
    assert_eq!(
        header.get("kid").and_then(Value::as_str),
        Some(expected.as_str())
    );
    assert_eq!(header.get("alg").and_then(Value::as_str), Some("RS256"));
}

#[test]
fn mint_sets_the_issuer_and_the_subject() {
    let oidc = shared();
    let spec = MintSpec {
        sub: "test-user".to_owned(),
        ..MintSpec::default()
    };
    let token = oidc.mint(Provider::Google, &spec);
    assert_eq!(token.split('.').count(), 3);
    let payload = token_payload(&token);
    let issuer = oidc.issuer(Provider::Google);
    assert_eq!(
        payload.get("iss").and_then(Value::as_str),
        Some(issuer.as_str())
    );
    assert_eq!(
        payload.get("sub").and_then(Value::as_str),
        Some("test-user")
    );
}

#[test]
fn providers_publish_different_keys() {
    let oidc = shared();
    let apple = oidc.jwks(Provider::Apple);
    let google = oidc.jwks(Provider::Google);
    assert_ne!(kids_of(&apple), kids_of(&google));
    assert_ne!(modulus_of(&apple), modulus_of(&google));
}

/// Returns the `keys` array of a `JWKS` document.
fn keys_of(document: &Value) -> &[Value] {
    match document.get("keys").and_then(Value::as_array) {
        Some(keys) => keys,
        None => panic!("the document has no keys array"),
    }
}

/// Returns the `kid` values of a `JWKS` document, in order.
fn kids_of(document: &Value) -> Vec<String> {
    let mut kids = Vec::new();
    for key in keys_of(document) {
        match key.get("kid").and_then(Value::as_str) {
            Some(kid) => kids.push(kid.to_owned()),
            None => panic!("the key has no kid"),
        }
    }
    kids
}

/// Returns the `n` value (the modulus) of the first key of a `JWKS` document.
fn modulus_of(document: &Value) -> String {
    let key = match keys_of(document).first() {
        Some(key) => key,
        None => panic!("the document has no key"),
    };
    match key.get("n").and_then(Value::as_str) {
        Some(modulus) => modulus.to_owned(),
        None => panic!("the key has no modulus"),
    }
}

/// Decodes one part of a token from base64url.
fn decode(part: &str) -> Vec<u8> {
    match URL_SAFE_NO_PAD.decode(part) {
        Ok(bytes) => bytes,
        Err(error) => panic!("the token part is not base64url: {error}"),
    }
}

/// Parses one part of a token from base64url JSON.
fn json_of(part: &str) -> Value {
    match serde_json::from_slice(&decode(part)) {
        Ok(value) => value,
        Err(error) => panic!("the token part is not JSON: {error}"),
    }
}

/// Returns the decoded header of a token.
fn token_header(token: &str) -> Value {
    match token.split('.').next() {
        Some(part) => json_of(part),
        None => panic!("the token has no header"),
    }
}

/// Returns the decoded payload of a token.
fn token_payload(token: &str) -> Value {
    match token.split_once('.') {
        Some((_header, rest)) => match rest.split_once('.') {
            Some((payload, _signature)) => json_of(payload),
            None => panic!("the token has no payload"),
        },
        None => panic!("the token has no header"),
    }
}
