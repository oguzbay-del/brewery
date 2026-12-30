//! Tests for the pure text helpers of the `support::sync` module (issue #1577).
//!
//! The tests use public functions only. They do not open a database connection.
//! The assertions record the behaviour of the code at this commit.

use std::time::Duration;

use support::sync::{backoff, comment_text, labels};
use support::{MARKER, WAITING_LABEL};
use uuid::Uuid;

#[test]
fn labels_follow_topic_mode_and_status() {
    let answered = labels("brewing", "question", "business", "answered");
    assert_eq!(answered.len(), 3);
    assert_eq!(answered[0], "konu:brewing");
    assert_eq!(answered[1], "mod:isletme");
    assert_eq!(answered[2].as_str(), WAITING_LABEL);

    let open = labels("brewing", "question", "home", "open");
    assert_eq!(open, vec!["konu:brewing".to_owned(), "mod:ev".to_owned()]);

    let unknown_mode = labels("brewing", "question", "", "open");
    assert_eq!(
        unknown_mode,
        vec!["konu:brewing".to_owned(), "mod:ev".to_owned()]
    );

    let other_status = labels("brewing", "question", "home", "resolved");
    assert_eq!(other_status.len(), 2);
    assert!(!other_status.iter().any(|l| l == WAITING_LABEL));
}

#[test]
fn comment_text_has_marker_header_body_and_attachments() {
    let id = Uuid::nil();

    let customer = comment_text(id, "customer", "public", "Hello", 0);
    assert_eq!(
        customer,
        format!("{MARKER}00000000-0000-0000-0000-000000000000 -->\n**Müşteri**\n\nHello")
    );

    let customer_internal = comment_text(id, "customer", "internal", "Hello", 0);
    assert!(customer_internal.contains("**Müşteri**"));
    assert!(!customer_internal.contains("**İç not (destek paneli)**"));

    let internal = comment_text(id, "staff", "internal", "Hello", 0);
    assert_eq!(
        internal,
        format!("{MARKER}{id} -->\n**İç not (destek paneli)**\n\nHello")
    );

    let public = comment_text(id, "staff", "public", "Hello", 0);
    assert_eq!(
        public,
        format!("{MARKER}{id} -->\n**Yanıt (destek paneli)**\n\nHello")
    );

    let with_files = comment_text(id, "customer", "public", "Hello", 2);
    assert!(
        with_files.ends_with("\n\nEkler: 2 (destek panelinde açılır)"),
        "text: {with_files:?}"
    );

    for count in [0, -1] {
        let text = comment_text(id, "customer", "public", "Hello", count);
        assert!(!text.contains("Ekler"), "attachments: {count}");
    }
}

#[test]
fn backoff_doubles_from_five_seconds_up_to_one_hour() {
    assert_eq!(backoff(0), Duration::from_secs(5));
    assert_eq!(backoff(1), Duration::from_secs(10));
    assert_eq!(backoff(2), Duration::from_secs(20));
    assert_eq!(backoff(9), Duration::from_secs(2560));
    assert_eq!(backoff(10), Duration::from_hours(1));
    assert_eq!(backoff(50), Duration::from_hours(1));
    assert_eq!(backoff(-3), Duration::from_secs(5));
}

#[test]
fn a_feedback_kind_adds_its_label() {
    assert_eq!(
        labels("brewing", "bug", "home", "open"),
        vec!["konu:brewing", "mod:ev", "tur:bug"]
    );
}
