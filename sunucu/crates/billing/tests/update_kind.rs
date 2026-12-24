//! Tests for the mapping rules of `Source`, `UpdateKind` and
//! `SubscriptionUpdate::entitlement_until`.
//! These tests do not touch the database.

use billing::{Source, SubscriptionUpdate, UPDATE_SCHEMA_VERSION, UpdateKind};
use chrono::{DateTime, TimeZone, Utc};

fn update(
    kind: UpdateKind,
    period_ends_at: Option<DateTime<Utc>>,
    occurred_at: DateTime<Utc>,
) -> SubscriptionUpdate {
    SubscriptionUpdate {
        schema_version: UPDATE_SCHEMA_VERSION,
        source: Source::Web,
        notification_id: "n1".to_owned(),
        kind,
        workspace_id: None,
        external_id: "e1".to_owned(),
        product_key: "p1".to_owned(),
        period_ends_at,
        plan_key: None,
        seats: None,
        customer_id: None,
        occurred_at,
        purchased_at: None,
    }
}

#[test]
fn kinds_and_sources_map_to_stored_names() {
    assert_eq!(UpdateKind::Active.status(), "active");
    assert_eq!(UpdateKind::Grace.status(), "grace");
    assert_eq!(UpdateKind::Expired.status(), "expired");
    assert_eq!(UpdateKind::Refunded.status(), "cancelled");
    assert_eq!(Source::AppStore.subscription_source(), "app_store");
    assert_eq!(Source::AppStore.event_source(), "app_store");
    assert_eq!(Source::Web.subscription_source(), "web");
    assert_eq!(Source::Web.event_source(), "web_payment");
}

#[test]
fn active_and_grace_keep_the_period_end() {
    let period = Utc.with_ymd_and_hms(2026, 5, 1, 12, 0, 0).unwrap();
    let occurred = Utc.with_ymd_and_hms(2026, 4, 1, 12, 0, 0).unwrap();

    let active = update(UpdateKind::Active, Some(period), occurred);
    assert_eq!(active.entitlement_until(), Some(period));

    let grace = update(UpdateKind::Grace, Some(period), occurred);
    assert_eq!(grace.entitlement_until(), Some(period));

    let active_without_period = update(UpdateKind::Active, None, occurred);
    assert_eq!(active_without_period.entitlement_until(), None);
}

#[test]
fn expired_and_refunded_end_at_the_earlier_time() {
    let occurred = Utc.with_ymd_and_hms(2026, 4, 1, 12, 0, 0).unwrap();
    let after = Utc.with_ymd_and_hms(2026, 5, 1, 12, 0, 0).unwrap();
    let before = Utc.with_ymd_and_hms(2026, 3, 1, 12, 0, 0).unwrap();
    let far_future = Utc.with_ymd_and_hms(2030, 1, 1, 0, 0, 0).unwrap();

    let expired_with_later_period = update(UpdateKind::Expired, Some(after), occurred);
    assert_eq!(
        expired_with_later_period.entitlement_until(),
        Some(occurred)
    );

    let expired_with_earlier_period = update(UpdateKind::Expired, Some(before), occurred);
    assert_eq!(
        expired_with_earlier_period.entitlement_until(),
        Some(before)
    );

    let expired_without_period = update(UpdateKind::Expired, None, occurred);
    assert_eq!(expired_without_period.entitlement_until(), Some(occurred));

    let refunded_with_later_period = update(UpdateKind::Refunded, Some(far_future), occurred);
    assert_eq!(
        refunded_with_later_period.entitlement_until(),
        Some(occurred)
    );
}
