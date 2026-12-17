//! Tests for the pure helper `reply_text` of the `support` crate (issue #1576).
//!
//! The tests use the public function only. They do not open a database connection.
//! The assertions record the behaviour of the code at this commit.

use support::webhook::reply_text;

#[test]
fn command_gives_the_trimmed_text() {
    assert_eq!(reply_text("/yanit hello"), Some("hello"));
    assert_eq!(
        reply_text("  /YaNiT   hello there \n"),
        Some("hello there")
    );
    assert_eq!(reply_text("/yanit\tx"), Some("x"));
    assert_eq!(reply_text("   /yanit  x  y  "), Some("x  y"));
}

#[test]
fn bare_command_gives_an_empty_text() {
    assert_eq!(reply_text("/yanit"), Some(""));
    assert_eq!(reply_text("/yanit "), Some(""));
    assert_eq!(reply_text("/yanit\n"), Some(""));
    assert_eq!(reply_text("/yanit\nline2"), Some("line2"));
}

#[test]
fn other_text_is_not_a_command() {
    assert_eq!(reply_text(""), None);
    assert_eq!(reply_text("/yan"), None);
    assert_eq!(reply_text("hello /yanit x"), None);
    assert_eq!(reply_text("yanit x"), None);
    assert_eq!(reply_text("/yanitx"), None);
    assert_eq!(reply_text("/yanit-x"), None);
    assert_eq!(reply_text("/yanıt x"), None);
    assert_eq!(reply_text("/yan🍺"), None);
}
