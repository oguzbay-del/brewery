//! Integration tests for `AppVersion::parse` and `MinVersions::check` (issue #584).
//!
//! The tests use only the public items of `src/app_version.rs`.

#![allow(clippy::unwrap_used, clippy::expect_used)]
use api::app_version::{AppVersion, Check, HEADER, MinVersions};
use axum::http::{HeaderMap, HeaderValue};

/// Builds a request header map with one `X-App-Version` value.
fn headers(value: &str) -> HeaderMap {
    let mut map = HeaderMap::new();
    map.insert(
        HEADER,
        value
            .parse::<HeaderValue>()
            .expect("the test value is a valid header value"),
    );
    map
}

/// Minimum versions with only the iOS entry set.
fn min_ios(minimum: &str) -> MinVersions {
    MinVersions {
        ios: Some(AppVersion::parse(minimum).expect("the test minimum is a valid version")),
        web: None,
    }
}

/// Minimum versions with only the web entry set.
fn min_web(minimum: &str) -> MinVersions {
    MinVersions {
        ios: None,
        web: Some(AppVersion::parse(minimum).expect("the test minimum is a valid version")),
    }
}

#[test]
fn header_name_is_x_app_version() {
    assert_eq!(HEADER, "x-app-version");
}

#[test]
fn parse_accepts_plain_and_build_versions() {
    assert!(AppVersion::parse("1").is_some());
    assert!(AppVersion::parse("1.4").is_some());
    assert!(AppVersion::parse("1.4.2").is_some());
    assert!(AppVersion::parse("1.4.2+87").is_some());
    assert!(AppVersion::parse("1.4.2+0").is_some());
    assert!(AppVersion::parse("20261113").is_some());
}

#[test]
fn parse_keeps_the_given_text() {
    let version = AppVersion::parse("1.4.2+87").expect("valid version");
    assert_eq!(version.as_str(), "1.4.2+87");

    let version = AppVersion::parse("01.04").expect("valid version");
    assert_eq!(version.as_str(), "01.04");
}

#[test]
fn parse_rejects_empty_text() {
    // The empty text gives one empty part, and that part fails to parse as a number.
    assert_eq!(AppVersion::parse(""), None);
}

#[test]
fn parse_rejects_empty_part() {
    assert_eq!(AppVersion::parse("."), None);
    assert_eq!(AppVersion::parse("1..2"), None);
    assert_eq!(AppVersion::parse(".1"), None);
    assert_eq!(AppVersion::parse("1."), None);
}

#[test]
fn parse_rejects_bad_build_suffix() {
    assert_eq!(AppVersion::parse("1.2+x"), None);
    assert_eq!(AppVersion::parse("1.2+"), None);
    // The version part is empty.
    assert_eq!(AppVersion::parse("+5"), None);
    // The split uses the first plus only; the build field is then `8+7`.
    assert_eq!(AppVersion::parse("1.2+8+7"), None);
}

#[test]
fn parse_rejects_surrounding_spaces() {
    // `parse` does not trim. `check` trims, and it calls `parse` after the trim.
    assert_eq!(AppVersion::parse(" 1.4 "), None);
    assert_eq!(AppVersion::parse("1.4 "), None);
}

#[test]
fn check_allows_missing_header() {
    let min = min_ios("1.4.2+87");
    assert_eq!(min.check(&HeaderMap::new()), Check::Allowed);
}

#[test]
fn check_trims_platform_and_version() {
    let min = min_ios("1.4");
    assert_eq!(min.check(&headers("ios/ 1.4 ")), Check::Allowed);
    assert_eq!(min.check(&headers(" ios/1.4")), Check::Allowed);
    assert_eq!(min.check(&headers("ios /1.4")), Check::Allowed);
    assert_eq!(min.check(&headers(" ios / 1.4 ")), Check::Allowed);
    assert_eq!(min.check(&headers("ios/1.4 ")), Check::Allowed);
}

#[test]
fn check_rejects_value_without_slash() {
    let min = min_ios("1.4");
    assert_eq!(min.check(&headers("1.4")), Check::Malformed);
    assert_eq!(min.check(&headers("")), Check::Malformed);
    assert_eq!(min.check(&headers("/")), Check::Malformed);
}

#[test]
fn check_rejects_invalid_version_text() {
    let min = min_ios("1.4");
    assert_eq!(min.check(&headers("ios/")), Check::Malformed);
    assert_eq!(min.check(&headers("ios/abc")), Check::Malformed);
    assert_eq!(min.check(&headers("ios/1..2")), Check::Malformed);
    assert_eq!(min.check(&headers("ios/1.4.2+x")), Check::Malformed);
    assert_eq!(min.check(&headers("ios/  ")), Check::Malformed);
}

#[test]
fn check_allows_unknown_platform() {
    let min = MinVersions {
        ios: AppVersion::parse("1.4"),
        web: AppVersion::parse("120"),
    };
    // An unknown platform has no minimum, so any version is allowed.
    assert_eq!(min.check(&headers("android/1")), Check::Allowed);
    assert_eq!(min.check(&headers("nonsense/1")), Check::Allowed);
    // A version below both minimums is still allowed on an unknown platform.
    assert_eq!(min.check(&headers("android/0.0.1")), Check::Allowed);
}

#[test]
fn check_is_case_sensitive_for_platform() {
    let min = min_ios("1.4");
    // `iOS` does not match `ios`; the platform is unknown and therefore allowed.
    assert_eq!(min.check(&headers("iOS/0.1")), Check::Allowed);
    assert_eq!(min.check(&headers("IOS/0.1")), Check::Allowed);
    assert_eq!(min.check(&headers("ios/0.1")), Check::TooOld);
}

#[test]
fn check_allows_platform_without_minimum() {
    let min = min_ios("1.4");
    // The web entry is `None`.
    assert_eq!(min.check(&headers("web/1")), Check::Allowed);

    let min = min_web("120");
    // The iOS entry is `None`.
    assert_eq!(min.check(&headers("ios/0.0.1")), Check::Allowed);

    let min = MinVersions::default();
    assert_eq!(min.check(&headers("ios/0.0.1")), Check::Allowed);
    assert_eq!(min.check(&headers("web/1")), Check::Allowed);
}

#[test]
fn check_compares_parts_as_numbers() {
    let min = min_ios("1.4.2");
    assert_eq!(min.check(&headers("ios/1.4.2")), Check::Allowed);
    assert_eq!(min.check(&headers("ios/1.4.1")), Check::TooOld);
    // `10` is greater than `2`; a text compare would give the other result.
    assert_eq!(min.check(&headers("ios/1.4.10")), Check::Allowed);
    // `10` is greater than `4`.
    assert_eq!(min.check(&headers("ios/1.10")), Check::Allowed);
    assert_eq!(min.check(&headers("ios/1.3.9")), Check::TooOld);
    assert_eq!(min.check(&headers("ios/0.99")), Check::TooOld);
}

#[test]
fn check_compares_build_number() {
    let min = min_ios("1.4.2+87");
    assert_eq!(min.check(&headers("ios/1.4.2+87")), Check::Allowed);
    assert_eq!(min.check(&headers("ios/1.4.2+88")), Check::Allowed);
    assert_eq!(min.check(&headers("ios/1.4.2+86")), Check::TooOld);
    // No build suffix gives build `0`.
    assert_eq!(min.check(&headers("ios/1.4.2")), Check::TooOld);
    // The parts differ, so the build number is not compared.
    assert_eq!(min.check(&headers("ios/1.4.3+1")), Check::Allowed);
}

#[test]
fn check_compares_leading_zeros_as_numbers() {
    let min = min_ios("1.4");
    assert_eq!(min.check(&headers("ios/01.04")), Check::Allowed);
    assert_eq!(min.check(&headers("ios/1.05")), Check::Allowed);

    let min = min_ios("01.04");
    assert_eq!(min.check(&headers("ios/1.4")), Check::Allowed);
}

#[test]
fn check_pads_the_shorter_version_with_zeros() {
    let min = min_ios("1.4");
    assert_eq!(min.check(&headers("ios/1.4.0")), Check::Allowed);
    assert_eq!(min.check(&headers("ios/1.4.0+1")), Check::Allowed);

    let min = min_ios("1.4.0");
    assert_eq!(min.check(&headers("ios/1.4")), Check::Allowed);
    assert_eq!(min.check(&headers("ios/1.3.99")), Check::TooOld);
}

#[test]
fn check_uses_the_web_minimum() {
    let min = min_web("120");
    assert_eq!(min.check(&headers("web/120")), Check::Allowed);
    assert_eq!(min.check(&headers("web/121")), Check::Allowed);
    assert_eq!(min.check(&headers("web/119")), Check::TooOld);
    // A build suffix on a single-number minimum is still compared.
    assert_eq!(min.check(&headers("web/120+1")), Check::Allowed);
}
