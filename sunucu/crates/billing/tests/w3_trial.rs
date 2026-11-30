//! Tests for the pure trial helpers `trial_months` and `trial_end`.
//! These tests do not touch the database.

use billing::access::{trial_end, trial_months, TRIAL_MONTHS_BUSINESS, TRIAL_MONTHS_HOME};
use chrono::{Datelike, TimeZone, Utc};

#[test]
fn home_mode_uses_home_trial_length() {
    assert_eq!(trial_months("home"), TRIAL_MONTHS_HOME);
    assert_eq!(trial_months("home"), 3);
}

#[test]
fn business_mode_uses_business_trial_length() {
    assert_eq!(trial_months("business"), TRIAL_MONTHS_BUSINESS);
    assert_eq!(trial_months("business"), 1);
}

#[test]
fn unknown_mode_uses_business_trial_length() {
    assert_eq!(trial_months("unknown"), TRIAL_MONTHS_BUSINESS);
    assert_eq!(trial_months("unknown"), 1);
}

#[test]
fn empty_mode_uses_business_trial_length() {
    assert_eq!(trial_months(""), TRIAL_MONTHS_BUSINESS);
    assert_eq!(trial_months(""), 1);
}

#[test]
fn trial_end_adds_the_month_count_to_the_created_date() {
    let created = Utc.with_ymd_and_hms(2026, 3, 15, 9, 30, 0).unwrap();
    let business_end = Utc.with_ymd_and_hms(2026, 4, 15, 9, 30, 0).unwrap();
    let home_end = Utc.with_ymd_and_hms(2026, 6, 15, 9, 30, 0).unwrap();
    assert_eq!(trial_end(created, "business"), business_end);
    assert_eq!(trial_end(created, "home"), home_end);
}

#[test]
fn trial_end_clamps_at_the_end_of_a_short_month() {
    // 31 January plus one month: February 2026 has 28 days.
    let created = Utc.with_ymd_and_hms(2026, 1, 31, 12, 0, 0).unwrap();
    let end = trial_end(created, "business");
    assert_eq!(end, Utc.with_ymd_and_hms(2026, 2, 28, 12, 0, 0).unwrap());
    assert_eq!(end.day(), 28);
}

#[test]
fn trial_end_clamps_to_the_leap_day() {
    // 31 January plus one month: February 2028 has 29 days.
    let created = Utc.with_ymd_and_hms(2028, 1, 31, 6, 0, 0).unwrap();
    let end = trial_end(created, "business");
    assert_eq!(end, Utc.with_ymd_and_hms(2028, 2, 29, 6, 0, 0).unwrap());
}

#[test]
fn trial_end_handles_a_leap_day_start() {
    let created = Utc.with_ymd_and_hms(2028, 2, 29, 0, 0, 0).unwrap();
    let business_end = Utc.with_ymd_and_hms(2028, 3, 29, 0, 0, 0).unwrap();
    let home_end = Utc.with_ymd_and_hms(2028, 5, 29, 0, 0, 0).unwrap();
    assert_eq!(trial_end(created, "business"), business_end);
    assert_eq!(trial_end(created, "home"), home_end);
}

#[test]
fn trial_end_is_after_created_at() {
    let created = Utc.with_ymd_and_hms(2026, 7, 1, 0, 0, 0).unwrap();
    assert!(trial_end(created, "business") > created);
    assert!(trial_end(created, "home") > created);
}
