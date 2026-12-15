//! Tests for the trial reminder windows of `billing::notify::reminder_days`.
//! These tests do not touch the database.

use billing::notify::reminder_days;
use chrono::{DateTime, Duration, TimeZone, Utc};

fn trial_end() -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2027, 1, 31, 12, 0, 0).unwrap()
}

#[test]
fn seven_day_window_starts_exactly_seven_days_before_the_end() {
    let end = trial_end();
    assert_eq!(reminder_days(end, end - Duration::days(7)), Some(7));
    assert_eq!(
        reminder_days(end, end - Duration::days(7) - Duration::seconds(1)),
        None
    );
    assert_eq!(
        reminder_days(end, end - Duration::days(1) - Duration::seconds(1)),
        Some(7)
    );
}

#[test]
fn one_day_window_runs_to_the_end() {
    let end = trial_end();
    assert_eq!(reminder_days(end, end - Duration::days(1)), Some(1));
    assert_eq!(reminder_days(end, end - Duration::seconds(1)), Some(1));
    assert_eq!(reminder_days(end, end), None);
    assert_eq!(reminder_days(end, end + Duration::seconds(1)), None);
}

#[test]
fn far_before_and_long_after_give_none() {
    let end = trial_end();
    assert_eq!(reminder_days(end, end - Duration::days(30)), None);
    assert_eq!(reminder_days(end, end + Duration::days(365)), None);
}
