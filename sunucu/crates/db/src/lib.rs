//! PostgreSQL access for the server crates (sqlx).
//!
//! - [`database_url`] / [`connect`] / [`connect_from_env`]: connection pool setup.
//! - [`migrate`]: applies `sunucu/migrations/` (embedded at compile time).
//! - [`provision_role`]: login and password for the application roles (after migrating).
//! - [`library::seed_library`]: shared ingredient library from open data (after migrating).
//! - [`templates::seed_templates`]: built-in recipe templates (after the library).
//! - [`append_audit`], [`verify_chain`], [`verify_all_chains`]: tamper-evident audit log
//!   (hash chain per workspace, ADR-0007 rule 5).
//! - [`outbox::enqueue`]: transactional outbox writes (events for SSE and consumers).
//! - [`DbContext`], [`begin`], [`set_context`]: request context for row level security
//!   (ADR-0007).

mod account_deletion;
mod audit;
pub mod containers;
mod context;
mod error;
pub mod library;
pub mod maintenance;
mod measurement;
pub mod outbox;
mod pool;
mod roles;
pub mod seed;
mod support_issues;
pub mod templates;

pub use support_issues::{
    SupportIssuePending, account_deletion_support_issues, support_issue_anonymize_done,
    support_issue_anonymize_failed, support_issue_anonymize_pending,
};

pub use account_deletion::{
    AccountDeletionMembership, AccountDeletionRequest, AppleRevokeCandidate,
    DEFAULT_ACCOUNT_DELETION_GRACE_DAYS, DueAccountDeletion, account_deletion_from_support,
    account_deletion_grace_days, account_deletion_leave_business, account_deletion_memberships,
    account_deletion_object_keys, account_deletion_soft_delete_home, anonymize_user,
    apple_revoke_clear, apple_revoke_failed, apple_revoke_pending, cancel_account_deletion,
    due_account_deletions, request_account_deletion,
};
pub use audit::{
    AuditChannel, AuditEvent, AuditRecord, CanonicalFields, ChainBreak, ChainReport, GENESIS_HASH,
    NewAuditEntry, append_audit, canonical_row, canonical_row_v2, chain_hash, changed_field,
    verify_all_chains, verify_chain,
};
pub use context::{
    ActorKind, DbContext, IDEMPOTENCY_KEY, begin, begin_staff, set_actor_kind, set_audit_channel,
    set_context, set_staff_id, set_user_id, set_workspace_id,
};
pub use error::{Error, Result};
pub use measurement::{
    MAX_FUTURE as MAX_MEASURED_AT_FUTURE, MeasuredAtError, earliest_measured_at,
    validate_measured_at,
};
pub use pool::{
    DEFAULT_MAX_CONNECTIONS, ENV_DATABASE_URL, ENV_DATABASE_URL_FILE, ENV_MIGRATE_DATABASE_URL,
    ENV_MIGRATE_DATABASE_URL_FILE, connect, connect_from_env, connect_lazy, database_url,
    database_url_from_lookup, migrate_database_url, migrate_database_url_from_lookup,
};
pub use roles::{
    AppRole, password_from_env, password_from_lookup, password_variable, provision_role,
};
pub use sqlx::PgPool;

/// The migrations embedded from `sunucu/migrations/`.
pub static MIGRATOR: sqlx::migrate::Migrator = sqlx::migrate!("../../migrations");

/// Applies all pending migrations. Safe to run concurrently: sqlx takes an advisory lock.
pub async fn migrate(pool: &PgPool) -> Result<()> {
    MIGRATOR.run(pool).await?;
    Ok(())
}
