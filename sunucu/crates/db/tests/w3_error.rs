//! Error contract checks. These tests do not need a database connection.

use db::{Error, Result};

#[test]
fn missing_url_message() {
    assert_eq!(
        Error::MissingUrl.to_string(),
        "neither DATABASE_URL nor DATABASE_URL_FILE is set"
    );
}

#[test]
fn ambiguous_url_message() {
    assert_eq!(
        Error::AmbiguousUrl.to_string(),
        "DATABASE_URL and DATABASE_URL_FILE are both set; set exactly one"
    );
}

#[test]
fn url_file_message_includes_path_and_reason() {
    let error = Error::UrlFile {
        path: "/example/db-url".into(),
        reason: "empty file".into(),
    };
    assert_eq!(
        error.to_string(),
        "cannot read database URL from /example/db-url: empty file"
    );
}

#[test]
fn ambiguous_secret_names_both_variables() {
    let error = Error::AmbiguousSecret {
        variable: "TEST_SECRET".into(),
    };
    assert_eq!(
        error.to_string(),
        "TEST_SECRET and TEST_SECRET_FILE are both set; set exactly one"
    );
}

#[test]
fn secret_file_message_includes_path_and_reason() {
    let error = Error::SecretFile {
        path: "/example/secret".into(),
        reason: "not found".into(),
    };
    assert_eq!(
        error.to_string(),
        "cannot read secret from /example/secret: not found"
    );
}

#[test]
fn invalid_audit_entry_message() {
    assert_eq!(
        Error::InvalidAuditEntry("missing actor").to_string(),
        "invalid audit entry: missing actor"
    );
}

#[test]
fn audit_canonical_message() {
    assert_eq!(
        Error::AuditCanonical("invalid row".into()).to_string(),
        "unreadable audit row: invalid row"
    );
}

#[test]
fn invalid_account_deletion_grace_days_message() {
    assert_eq!(
        Error::InvalidAccountDeletionGraceDays("negative value".into()).to_string(),
        "invalid ACCOUNT_DELETION_GRACE_DAYS: negative value"
    );
}

#[test]
fn verify_needs_bypass_message() {
    assert_eq!(
        Error::VerifyNeedsBypass.to_string(),
        "verifying all workspaces needs a role that bypasses row level security"
    );
}

#[test]
fn invalid_outbox_event_message() {
    assert_eq!(
        Error::InvalidOutboxEvent("empty topic".into()).to_string(),
        "invalid outbox event: empty topic"
    );
}

#[test]
fn sqlx_error_conversion_preserves_variant_and_message() {
    let expected = sqlx::Error::RowNotFound.to_string();
    let error = Error::from(sqlx::Error::RowNotFound);
    assert_eq!(error.to_string(), expected);
    assert!(matches!(error, Error::Sqlx(sqlx::Error::RowNotFound)));
}

#[test]
fn result_alias_preserves_success_and_error() {
    let success: Result<u32> = Ok(42);
    let failure: Result<u32> = Err(Error::MissingUrl);
    assert!(matches!(success, Ok(42)));
    assert!(matches!(failure, Err(Error::MissingUrl)));
}
