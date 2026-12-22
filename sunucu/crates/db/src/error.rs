//! Error type of the `db` crate.

/// Convenience result alias using [`Error`].
pub type Result<T> = std::result::Result<T, Error>;

/// Errors raised while configuring, connecting to or migrating the database.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// Neither `DATABASE_URL` nor `DATABASE_URL_FILE` is set.
    #[error("neither DATABASE_URL nor DATABASE_URL_FILE is set")]
    MissingUrl,
    /// Both `DATABASE_URL` and `DATABASE_URL_FILE` are set; the choice would be ambiguous.
    #[error("DATABASE_URL and DATABASE_URL_FILE are both set; set exactly one")]
    AmbiguousUrl,
    /// The file named by `DATABASE_URL_FILE` could not be read or is empty.
    #[error("cannot read database URL from {path}: {reason}")]
    UrlFile {
        /// Path taken from `DATABASE_URL_FILE`.
        path: String,
        /// Human-readable reason.
        reason: String,
    },
    /// A secret is set both directly and through its `_FILE` variable.
    #[error("{variable} and {variable}_FILE are both set; set exactly one")]
    AmbiguousSecret {
        /// Name of the direct variable.
        variable: String,
    },
    /// The file named by a `*_FILE` secret variable could not be read or is empty.
    #[error("cannot read secret from {path}: {reason}")]
    SecretFile {
        /// Path taken from the `*_FILE` variable.
        path: String,
        /// Human-readable reason.
        reason: String,
    },
    /// An audit entry was refused before it reached the database (ADR-0007 rule 5).
    #[error("invalid audit entry: {0}")]
    InvalidAuditEntry(&'static str),
    /// A stored audit row cannot be read back in the canonical form.
    #[error("unreadable audit row: {0}")]
    AuditCanonical(String),
    /// The account-deletion grace-period setting is missing or invalid.
    #[error("invalid ACCOUNT_DELETION_GRACE_DAYS: {0}")]
    InvalidAccountDeletionGraceDays(String),
    /// Audit verification was asked for with a role that cannot see every workspace.
    #[error("verifying all workspaces needs a role that bypasses row level security")]
    VerifyNeedsBypass,
    /// An outbox event with a malformed topic or entity kind.
    #[error("invalid outbox event: {0}")]
    InvalidOutboxEvent(String),
    /// The embedded ingredient library file breaks a rule (`data/kutuphane.json`).
    #[error("invalid library data: {0}")]
    InvalidLibraryData(String),
    /// Query, connection or pool failure.
    #[error(transparent)]
    Sqlx(#[from] sqlx::Error),
    /// A migration failed to apply (or the applied history does not match the files).
    #[error(transparent)]
    Migrate(#[from] sqlx::migrate::MigrateError),
}
