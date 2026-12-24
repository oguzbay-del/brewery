# worker

## What it does
- `GET /healthz` and clean shutdown.
- Background work (`background.rs`, T2.15): the relay from the outbox to NATS JetStream (`events::relay`) and the cleanup of `processed_events`. The consumer `subscription-notifications` (`billing::apply::NotificationHandler`, T2.28) applies verified subscription notifications. The consumers of later tasks (`events::consumer::run`) register here. If `DATABASE_URL` (`app_worker`) and `NATS_URL` are not set, only the health endpoint runs.
- The consumer `device-readings` (`devices::apply::ReadingHandler`, T2.25) writes `measurements` with source `device` for the batch that the device is paired with, and writes the event `batch.measurement_added`.
- The consumer `device-held-readings` (`devices::held::HeldReadingHandler`, #1924) applies held vessel readings after the event `vessel.occupancy_recorded`.
- Notification consumers (T2.24): `notifier-alerts` (`notifier::alert::AlertHandler`) and `notifier-delivery` (`notifier::deliver::DeliveryHandler`). The task `notifier::tick::run` delivers deferred notifications, wakes snoozed ones, fires reminders and sends the daily summary.
- Support consumers (T2.29): `support-sync` (`support::sync::SyncHandler`), `support-github` (`support::webhook::GithubHandler`) and the retry task `support::sync::run_jobs` (every 10 seconds). Settings: `GITHUB_REPO` and the credentials (see `support/CLAUDE.md`).
- Correction consumer (T2.30): `support-corrections` (`support::panel::CorrectionHandler`) applies the correction requests of the support panel (manual entitlement, ending an entitlement) and writes the audit row.
- Re-verification consumer (#1537): `subscription-reverify` (`billing::apply::ReverifyHandler`) reads the store for a `subscription_reverify` correction. The App Store client (`app_store.rs`) runs when `APPLE_IAP_KEY_PEM`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID` and `APPLE_BUNDLE_ID` are set. The Paddle client (`paddle_api.rs`) runs when `PADDLE_API_KEY` and a `PADDLE_PRICE_*` value are set. Without a client, a request ends as `failed` with the reason and an audit row. Test: `tests/support_panel.rs`.
- Export jobs (`export.rs`, T2.26): the loop claims queued rows of `export_jobs` with `claim_export_job()` (SECURITY DEFINER), builds the file in the workspace context, writes it to the object store (`<workspace>/exports/<job>.<ext>`) and sets `expires_at` (7 days). `expire_export_jobs()` marks old jobs `expired` and the worker deletes the files. The full export is a ZIP with one measurement CSV for each batch and year. It needs `S3_*`; without `S3_ENDPOINT` the jobs stay queued. Test: `tests/export.rs`.
- Apple token revoke (`apple_revoke.rs`, T2.31d): the purge job calls `account_deletion::purge_due_and_revoke`. After the purge, it revokes the stored Apple refresh tokens of deleted accounts with `apple_auth::AppleClient`. A successful revoke clears the ciphertext. A failed revoke adds one to `user_identities.apple_revoke_attempts` and the next hourly tick tries again. The third failed attempt clears the ciphertext. The worker reaches the data only through the functions `apple_revoke_pending`, `apple_revoke_clear` and `apple_revoke_failed` (migration 0222). Settings: `APPLE_CLIENT_IDS`, `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, `APPLE_REVOKE_URL`, `PROVIDER_TOKEN_KEY`. Without them, the ciphertext stays and the summary shows `skipped`. Test: `tests/apple_revoke.rs`.
- Support Issue anonymize (`support_anonymize.rs`, T2.31e): before the purge, `account_deletion_support_issues` saves the Issue numbers of the user on the deletion request (migration 0251). After the purge, `account_deletion::purge_due_and_clean` replaces the title, the body and the customer comments of each Issue with `support::REMOVED_TEXT` and closes the Issue. A failed Issue stays saved and the next hourly tick tries again (no limit). Without the GitHub settings, the summary shows `skipped`. Test: `tests/support_anonymize.rs`.
- Port `PORT` (default 8081).
- Maintenance jobs (`maintenance.rs`, T2.39). A tick runs each hour. `maintenance_runs` lets each job run once for each interval, also with many replicas.
  - Daily: `audit_anchor::write_daily_digest` writes the audit chain heads and the workspace deletion records to `audit-digests/YYYY-MM-DD.json` with an object lock.
  - Weekly: `audit_anchor::verify_against_digests` verifies each chain and compares it with the digests of the last 8 days. A mismatch is a finding (`last_status = 'findings'` and an error log).
  - Daily: `retention::run` clears the payload of unprocessed `external_events` (held device readings included, #1924) after 30 days and deletes the rows after 13 months.
  - Daily: `retention::purge_soft_deletes` deletes recipes, batches, equipment and user ingredients that were soft-deleted more than 30 days ago (T2.37, `db::maintenance::purge_expired_soft_deletes`). A record that is in use stays soft-deleted (F2.1 decision 9).
  - Settings: `S3_*`, `S3_DIGEST_BUCKET` (separate bucket), `S3_OBJECT_LOCK_MODE` (`governance` or `compliance`). Without `S3_ENDPOINT`, only the retention job runs.

## What it does not touch
- It does not touch calculation code. It accesses the database only with the `app_worker` role and only through `events` and `db`.
- `ingest` owns the intake of external events (webhooks).

## How to test
- In `sunucu/`, run: `cargo test -p worker`. The relay and consumer tests are in `crates/events/tests/` (they need PostgreSQL and NATS).
- Lint: `cargo clippy --workspace --all-targets -- -D warnings`

## Rules
- Code is in English. Notes for Claude (this file, task lists) use ASD-STE100. Other documents are in Turkish.
- Start the commit message with the task number: `T0.x: ...`.
