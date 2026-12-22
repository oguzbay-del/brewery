//! Tests for `common::sentry::scrub` (issue #674, W3-RS-12).
//!
//! Each test builds an event with fake private data and calls `scrub`.
//! The test checks that `scrub` removes the private data and keeps harmless data.
//! No test calls `init` and no test uses a DSN.
//!
//! The whole test crate is gated on the `sentry` feature. Without the feature the
//! optional `sentry` dependency and the `common::sentry` module do not exist, so the
//! default build must not compile this file.

#![cfg(feature = "sentry")]
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::BTreeMap;

use common::sentry::{FILTERED, scrub};
use sentry::protocol::{Breadcrumb, Context, Event, Exception, Level, Request, User, Value};

fn empty_event() -> Event<'static> {
    Event::default()
}

#[test]
fn keeps_harmless_fields() {
    let mut event = empty_event();
    event.level = Level::Error;
    event.message = Some("brew failed".into());
    event.tags.insert("batch".to_owned(), "12".to_owned());
    event.server_name = Some("api-1".into());

    let event = scrub(event).expect("scrub returns Some");

    assert_eq!(event.level, Level::Error);
    assert_eq!(event.tags.get("batch").map(String::as_str), Some("12"));
    assert_eq!(event.message.as_deref(), Some("brew failed"));
    // `scrub` does not touch the server name, so it must stay as set.
    assert_eq!(event.server_name.as_deref(), Some("api-1"));
}

#[test]
fn clears_user_personal_data() {
    let mut event = empty_event();
    event.user = Some(User {
        id: Some("user-1".into()),
        email: Some("fake@example.com".into()),
        username: Some("fake-user".into()),
        ip_address: Some(
            "203.0.113.7"
                .parse::<std::net::IpAddr>()
                .expect("valid IP")
                .into(),
        ),
        other: [("tenant".to_owned(), "12".into())].into_iter().collect(),
    });

    let event = scrub(event).expect("scrub returns Some");
    let user = event.user.expect("user stays");

    assert!(user.email.is_none());
    assert!(user.username.is_none());
    assert!(user.ip_address.is_none());
    assert_eq!(user.id.as_deref(), Some("user-1"));
    // `other` is free-form and holds harmless data, so it must survive.
    assert_eq!(
        user.other.get("tenant").and_then(|value| value.as_str()),
        Some("12")
    );
}

#[test]
fn clears_request_data_cookies_and_env() {
    let mut request = Request {
        method: Some("POST".into()),
        data: Some("password=hunter2".into()),
        cookies: Some("session=fake".into()),
        ..Default::default()
    };
    request.env.insert("SECRET".to_owned(), "1".to_owned());

    let mut event = empty_event();
    event.request = Some(request);

    let event = scrub(event).expect("scrub returns Some");
    let request = event.request.expect("request stays");

    assert!(request.data.is_none());
    assert!(request.cookies.is_none());
    assert!(request.env.is_empty());
    assert_eq!(request.method.as_deref(), Some("POST"));
}

#[test]
fn filters_secret_headers() {
    let mut request = Request::default();
    request
        .headers
        .insert("authorization".to_owned(), "Bearer fake".to_owned());
    request
        .headers
        .insert("cookie".to_owned(), "session=fake".to_owned());
    request
        .headers
        .insert("x-api-key".to_owned(), "fake-key".to_owned());
    request
        .headers
        .insert("x-custom-token".to_owned(), "fake-token".to_owned());
    request
        .headers
        .insert("accept".to_owned(), "application/json".to_owned());

    let mut event = empty_event();
    event.request = Some(request);

    let event = scrub(event).expect("scrub returns Some");
    let headers = event.request.expect("request stays").headers;

    for name in ["authorization", "cookie", "x-api-key", "x-custom-token"] {
        assert_eq!(
            headers.get(name).map(String::as_str),
            Some(FILTERED),
            "header {name} is filtered"
        );
    }
    assert_eq!(
        headers.get("accept").map(String::as_str),
        Some("application/json")
    );
}

#[test]
fn filters_sensitive_query_string() {
    let mut event = empty_event();
    event.request = Some(Request {
        query_string: Some("token=fake&page=2".into()),
        ..Default::default()
    });

    let event = scrub(event).expect("scrub returns Some");
    let request = event.request.expect("request stays");
    let expected = format!("token={FILTERED}&page=2");

    assert_eq!(request.query_string.as_deref(), Some(expected.as_str()));
}

#[test]
fn filters_sensitive_url_query() {
    let mut event = empty_event();
    event.request = Some(Request {
        url: Some(
            "https://example.com/cb?token=fake&page=2"
                .parse()
                .expect("valid URL"),
        ),
        ..Default::default()
    });

    let event = scrub(event).expect("scrub returns Some");
    let url = event
        .request
        .expect("request stays")
        .url
        .expect("URL stays");
    let url = url.as_str();

    assert!(!url.contains("fake"), "token value is removed: {url}");
    assert!(url.contains("Filtered"), "filter marker is present: {url}");
    assert!(url.contains("page=2"), "harmless parameter stays: {url}");
}

#[test]
fn removes_sensitive_extra_keys() {
    let mut event = empty_event();
    event.extra.insert("api_key".to_owned(), "fake".into());
    event.extra.insert("password".to_owned(), "fake".into());
    event.extra.insert("batch".to_owned(), "12".into());

    let event = scrub(event).expect("scrub returns Some");

    assert!(!event.extra.contains_key("api_key"));
    assert!(!event.extra.contains_key("password"));
    assert_eq!(
        event.extra.get("batch").and_then(|value| value.as_str()),
        Some("12")
    );
}

#[test]
fn scrubs_breadcrumb_message_and_data() {
    let mut crumb = Breadcrumb {
        message: Some("GET /cb?token=fake".into()),
        ..Default::default()
    };
    crumb.data.insert("session_token".to_owned(), "fake".into());
    crumb
        .data
        .insert("url".to_owned(), "https://example.com/cb?token=fake".into());

    let mut event = empty_event();
    event.breadcrumbs.values.push(crumb);

    let event = scrub(event).expect("scrub returns Some");
    let crumb = &event.breadcrumbs.values[0];

    assert_eq!(crumb.message.as_deref(), Some("GET /cb?token=[Filtered]"));
    assert_eq!(
        crumb
            .data
            .get("session_token")
            .and_then(|value| value.as_str()),
        Some(FILTERED)
    );
    let url = crumb
        .data
        .get("url")
        .and_then(|value| value.as_str())
        .expect("URL stays");
    assert!(!url.contains("fake"), "token value is removed: {url}");
    assert!(url.contains("Filtered"), "filter marker is present: {url}");
}

#[test]
fn returns_some_for_empty_event() {
    let event = empty_event();
    // Capture the default level first. The exact default is an SDK detail, but `scrub`
    // must not change it, so compare before and after instead of hardcoding a value.
    let level = event.level;

    let event = scrub(event).expect("scrub returns Some");

    assert!(event.user.is_none());
    assert!(event.request.is_none());
    assert!(event.breadcrumbs.values.is_empty());
    assert_eq!(event.level, level);
}

#[test]
fn filters_tracing_fields_message_and_exception() {
    let fields: BTreeMap<String, Value> = [
        ("api_token".to_owned(), "tok999".into()),
        (
            "error".to_owned(),
            "550 <fake@example.com> refused, token=abc123".into(),
        ),
        ("batch".to_owned(), 12.into()),
    ]
    .into_iter()
    .collect();
    let mut event = empty_event();
    event
        .contexts
        .insert("Rust Tracing Fields".to_owned(), Context::Other(fields));
    event.message = Some("mail to fake@example.com failed".into());
    event.exception.values.push(Exception {
        ty: "Error".into(),
        value: Some("no user fake@example.com.".into()),
        ..Default::default()
    });

    let event = scrub(event).expect("scrub returns Some");

    let Some(Context::Other(fields)) = event.contexts.get("Rust Tracing Fields") else {
        panic!("the context stays");
    };
    assert_eq!(fields["api_token"], Value::from(FILTERED));
    assert_eq!(fields["batch"], Value::from(12));
    assert_eq!(
        fields["error"],
        Value::from(format!("550 <{FILTERED}> refused, token={FILTERED}"))
    );
    assert_eq!(event.message, Some(format!("mail to {FILTERED} failed")));
    assert_eq!(
        event.exception.values[0].value,
        Some(format!("no user {FILTERED}."))
    );
}

#[test]
fn keeps_text_with_an_at_sign_that_is_no_address() {
    let mut event = empty_event();
    event.message = Some("pinned @sha256 and a@b".into());

    let event = scrub(event).expect("scrub returns Some");

    assert_eq!(event.message.as_deref(), Some("pinned @sha256 and a@b"));
}

#[test]
fn cleans_text_with_other_alphabets_quotes_and_nested_urls() {
    for (text, want) in [
        ("değer=5", "değer=5".to_owned()),
        ("→token=abc", format!("→token={FILTERED}")),
        ("geçersiz (ş=1) ığ", "geçersiz (ş=1) ığ".to_owned()),
        ("token=\"a b\" x", format!("token=\"{FILTERED}\" x")),
        ("token= abc", format!("token= {FILTERED}")),
        (
            "url=https://h/cb?code=abc&x=1",
            format!("url=https://h/cb?code={FILTERED}&x=1"),
        ),
        ("oğuz@örnek.com.tr yok", format!("{FILTERED} yok")),
    ] {
        let mut event = empty_event();
        event.message = Some(text.into());

        let event = scrub(event).expect("scrub returns Some");

        assert_eq!(event.message.as_deref(), Some(want.as_str()), "{text}");
    }
}

#[test]
fn keeps_status_code_fields() {
    let fields: BTreeMap<String, Value> = [
        ("code".to_owned(), "abc".into()),
        ("auth_code".to_owned(), "abc".into()),
        ("status_code".to_owned(), 503.into()),
    ]
    .into_iter()
    .collect();
    let mut event = empty_event();
    event
        .contexts
        .insert("Rust Tracing Fields".to_owned(), Context::Other(fields));

    let event = scrub(event).expect("scrub returns Some");

    let Some(Context::Other(fields)) = event.contexts.get("Rust Tracing Fields") else {
        panic!("the context stays");
    };
    assert_eq!(fields["code"], Value::from(FILTERED));
    assert_eq!(fields["auth_code"], Value::from(FILTERED));
    assert_eq!(fields["status_code"], Value::from(503));
}

#[test]
fn never_keeps_the_raw_url() {
    let mut event = empty_event();
    event.request = Some(Request {
        url: "https://user@example.com/cb?token=abc".parse().ok(),
        ..Default::default()
    });

    let event = scrub(event).expect("scrub returns Some");

    let url = event.request.expect("request stays").url;
    assert!(url.is_none_or(|u| !u.as_str().contains("abc")));
}
