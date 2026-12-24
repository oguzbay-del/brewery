//! Delivery of a notification: push (APNs) and e-mail, with the preferences of the recipient.
//!
//! Rules:
//! - Quiet hours defer priority 2 and 3 to the end of the quiet time. Priority 1 ignores them.
//! - Priority 3 with the daily summary on is not pushed. It stays in the inbox and in the summary.
//! - E-mail goes out only for the kinds in [`EMAIL_KINDS`] and for an escalation level with the
//!   channel `email`. Such a level sends no push; a `push` level sends no mail.
//! - A dead APNs token is deleted.
//! - A notification of an alert that was answered (its escalation chain has `stopped_at`), and one
//!   of a member who is no longer active, is not sent. It is marked as handled. A chain that ended
//!   because its last level ran has no `stopped_at`, so that level still goes out.
//!
//! Retry: `notification_events` holds each final answer (a push target, or the mail). A
//! notification with an open target stays due (`delivered_at` is null), and the next attempt
//! skips the targets that have an answer. A `snoozed` event starts a new round: after the
//! wake-up, each target gets the notification again.
//!
//! The provider answer and the database commit are not atomic. After a crash (or a database
//! error) between the two, the next attempt sends the pushes of the lost attempt again. The
//! collapse id (`apns::send`) makes the device replace the first alert. A mail has no such guard.

use std::{collections::HashSet, sync::Arc};

use chrono::{DateTime, Utc};
use events::consumer::{BoxFuture, Event, Handler, HandlerError};
use serde_json::Value;
use sqlx::PgConnection;
use uuid::Uuid;

use crate::{
    CREATED_TOPIC, Error, Result,
    apns::{self, ApnsConfig, Sent, Signer},
    enter_workspace,
    smtp::{self, Mail, SmtpConfig},
};

/// Notification kinds that also go out by e-mail. The mail has no content, only a pointer to the
/// app.
pub const EMAIL_KINDS: &[&str] = &["support.reply", "support.emergency_access"];

/// How long the open push targets are tried after the first recorded answer of the round. Then
/// the failure is recorded and the notification closes: one broken target must not stay in the
/// due list forever. When no channel gave an answer at all, the notification stays due.
pub const RETRY_WINDOW: chrono::TimeDelta = chrono::TimeDelta::hours(1);

/// What [`deliver_one`] did.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    /// The row is not open, already delivered, not due or locked by another worker; or it must
    /// not be sent any more (then it is marked as delivered).
    Skipped,
    /// Quiet hours: delivery moved to this time.
    Deferred(DateTime<Utc>),
    /// This attempt got at least one final answer, but a target or the mail is still open. Commit
    /// the transaction: the answers are the state of the retry, and the notification stays due.
    Partial {
        /// Pushes accepted by APNs in this attempt.
        pushes: usize,
        /// A mail was sent in this attempt.
        email: bool,
    },
    /// Done: the number of pushes accepted and whether a mail went out (in this attempt).
    Delivered {
        /// Pushes accepted by APNs.
        pushes: usize,
        /// A mail was sent.
        email: bool,
    },
}

/// Push and mail channels.
#[derive(Debug)]
pub struct Deliverer {
    http: reqwest::Client,
    apns: Option<ApnsConfig>,
    smtp: Option<SmtpConfig>,
}

impl Deliverer {
    /// A deliverer with the given channels. `None` switches a channel off.
    #[must_use]
    pub fn new(apns: Option<ApnsConfig>, smtp: Option<SmtpConfig>) -> Self {
        let _ = rustls::crypto::ring::default_provider().install_default();
        Self {
            http: reqwest::Client::builder()
                .timeout(std::time::Duration::from_secs(10))
                .build()
                .unwrap_or_default(),
            apns,
            smtp,
        }
    }

    /// Reads `APNS_URL`, `APNS_TOPIC`, `APNS_KEY_FILE`, `APNS_KEY_ID`, `APNS_TEAM_ID` and
    /// `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`. A channel without settings is off.
    #[must_use]
    pub fn from_env() -> Self {
        let var = |n: &str| std::env::var(n).ok().filter(|v| !v.is_empty());
        let signer = match (
            var("APNS_KEY_FILE"),
            var("APNS_KEY_ID"),
            var("APNS_TEAM_ID"),
        ) {
            (Some(file), Some(kid), Some(team)) => std::fs::read_to_string(&file)
                .map_err(|e| e.to_string())
                .and_then(|pem| Signer::from_pem(&pem, &kid, &team))
                .map_err(|e| tracing::error!(error = %e, "APNs key unusable; push is off"))
                .ok(),
            _ => None,
        };
        let base_url = var("APNS_URL");
        let apns = (base_url.is_some() || signer.is_some()).then(|| ApnsConfig {
            base_url,
            topic: var("APNS_TOPIC").unwrap_or_else(|| "app.demleme".to_owned()),
            signer,
        });
        let smtp = var("SMTP_HOST").map(|host| SmtpConfig {
            host,
            port: var("SMTP_PORT")
                .and_then(|p| p.parse().ok())
                .unwrap_or(1025),
            from: var("SMTP_FROM").unwrap_or_else(|| "no-reply@gristora.local".to_owned()),
        });
        if apns.is_none() {
            tracing::warn!("no APNs settings; push is off");
        }
        if smtp.is_none() {
            tracing::warn!("no SMTP_HOST; e-mail is off");
        }
        Self::new(apns, smtp)
    }

    /// Whether mail can go out.
    #[must_use]
    pub const fn can_mail(&self) -> bool {
        self.smtp.is_some()
    }

    /// Sends a mail. `Ok(false)` when the channel is off.
    ///
    /// # Errors
    /// A text when the relay fails.
    pub async fn mail(
        &self,
        to: &str,
        subject: &str,
        text: &str,
    ) -> std::result::Result<bool, String> {
        let Some(cfg) = &self.smtp else {
            return Ok(false);
        };
        smtp::send(
            cfg,
            &Mail {
                to: to.to_owned(),
                subject: subject.to_owned(),
                text: text.to_owned(),
            },
        )
        .await?;
        Ok(true)
    }
}

type Row = (
    Uuid,
    i16,
    String,
    String,
    Value,
    Uuid,
    Option<String>,
    Option<String>,
);

async fn record(
    conn: &mut PgConnection,
    ws: Uuid,
    notification: Uuid,
    kind: &str,
    target: Option<Uuid>,
    result: Option<&str>,
    now: DateTime<Utc>,
) -> Result<()> {
    sqlx::query(
        "INSERT INTO notification_events
             (id, workspace_id, notification_id, kind, push_target_id, push_result, occurred_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)",
    )
    .bind(Uuid::now_v7())
    .bind(ws)
    .bind(notification)
    .bind(kind)
    .bind(target)
    .bind(result)
    .bind(now)
    .execute(&mut *conn)
    .await?;
    Ok(())
}

/// The answers of the current round (the events after the last `snoozed` event).
#[derive(Debug, Default)]
struct Round {
    /// Targets with a final answer.
    targets: HashSet<Uuid>,
    /// The mail went out.
    emailed: bool,
    /// Time of the first answer.
    since: Option<DateTime<Utc>>,
}

/// Reads the round. The ids are `UUIDv7` values made while the notification row is locked, so
/// their order is the order of the transactions; `occurred_at` can be the start of a transaction
/// that waited for the lock.
async fn read_round(conn: &mut PgConnection, ws: Uuid, notification: Uuid) -> Result<Round> {
    let events: Vec<(String, Option<Uuid>, DateTime<Utc>)> = sqlx::query_as(
        "SELECT e.kind, e.push_target_id, e.occurred_at
         FROM notification_events e
         WHERE e.workspace_id = $1 AND e.notification_id = $2 AND e.kind IN ('sent', 'email_sent')
           AND NOT EXISTS (
               SELECT 1 FROM notification_events z
               WHERE z.workspace_id = e.workspace_id AND z.notification_id = e.notification_id
                 AND z.kind = 'snoozed' AND z.id > e.id
           )",
    )
    .bind(ws)
    .bind(notification)
    .fetch_all(&mut *conn)
    .await?;
    let mut round = Round::default();
    for (kind, target, at) in events {
        round.emailed |= kind == "email_sent";
        round.targets.extend(target);
        round.since = Some(round.since.map_or(at, |s| s.min(at)));
    }
    Ok(round)
}

fn loc_args(params: &Value) -> Vec<String> {
    let mut args = Vec::new();
    for key in ["rule_name", "value", "request_number"] {
        match params.get(key) {
            Some(Value::String(s)) => args.push(s.clone()),
            Some(v @ Value::Number(_)) => args.push(v.to_string()),
            _ => {}
        }
    }
    args
}

/// Delivers one notification in the context of its workspace (call [`enter_workspace`] first).
///
/// # Errors
/// Database errors, or [`Error::Delivery`] when a retry can help and this attempt got no final
/// answer (nothing to commit).
#[allow(clippy::too_many_lines)]
pub async fn deliver_one(
    conn: &mut PgConnection,
    d: &Deliverer,
    workspace_id: Uuid,
    id: Uuid,
    now: DateTime<Utc>,
) -> Result<Outcome> {
    let row: Option<Row> = sqlx::query_as(
        "SELECT n.id, n.priority, n.kind, n.text_key, n.params, m.user_id, n.channel,
                CASE WHEN m.status <> 'active' OR m.deleted_at IS NOT NULL THEN 'member_inactive'
                     WHEN EXISTS (SELECT 1 FROM alert_escalations e
                                  WHERE e.workspace_id = n.workspace_id
                                    AND e.id = n.alert_escalation_id
                                    AND e.stopped_at IS NOT NULL) THEN 'alert_answered'
                END
         FROM notifications n
         JOIN workspace_members m ON m.workspace_id = n.workspace_id AND m.id = n.recipient_member_id
         WHERE n.id = $1 AND n.status = 'open' AND n.delivered_at IS NULL AND n.deleted_at IS NULL
           AND n.deliver_after <= $2
         FOR UPDATE OF n SKIP LOCKED",
    )
    .bind(id)
    .bind(now)
    .fetch_optional(&mut *conn)
    .await?;
    let Some((id, priority, kind, text_key, params, user_id, channel, obsolete)) = row else {
        return Ok(Outcome::Skipped);
    };
    if let Some(reason) = obsolete {
        record(
            conn,
            workspace_id,
            id,
            "suppressed",
            None,
            Some(&reason),
            now,
        )
        .await?;
        sqlx::query("UPDATE notifications SET delivered_at = now() WHERE id = $1")
            .bind(id)
            .execute(&mut *conn)
            .await?;
        return Ok(Outcome::Skipped);
    }
    db::set_user_id(conn, user_id).await?;
    let (push_enabled, email_enabled, summary, quiet_until): (
        bool,
        bool,
        bool,
        Option<DateTime<Utc>>,
    ) = sqlx::query_as(
        "SELECT COALESCE(p.push_enabled, true), COALESCE(p.email_enabled, true),
                    COALESCE(p.daily_summary, false),
                    notify_quiet_until($2, COALESCE(p.timezone, w.time_zone),
                                       p.quiet_start, p.quiet_end)
             FROM workspaces w
             LEFT JOIN notification_preferences p ON p.workspace_id = w.id AND p.user_id = $3
                  AND p.deleted_at IS NULL
             WHERE w.id = $1",
    )
    .bind(workspace_id)
    .bind(now)
    .bind(user_id)
    .fetch_one(&mut *conn)
    .await?;

    if priority > 1
        && let Some(until) = quiet_until
    {
        sqlx::query("UPDATE notifications SET deliver_after = $2 WHERE id = $1")
            .bind(id)
            .bind(until)
            .execute(&mut *conn)
            .await?;
        return Ok(Outcome::Deferred(until));
    }

    let round = read_round(conn, workspace_id, id).await?;
    let mut pushes = 0;
    let mut progress = false;
    // Why the notification stays due: the last failure that a retry can fix.
    let mut open: Option<String> = None;
    let by_mail = channel.as_deref() == Some("email");
    let summary_only = priority == 3 && summary;
    if summary_only {
        record(
            conn,
            workspace_id,
            id,
            "suppressed",
            None,
            Some("daily_summary"),
            now,
        )
        .await?;
    } else if let (true, Some(cfg)) = (push_enabled && !by_mail, &d.apns) {
        let last_attempt = round.since.is_some_and(|since| now >= since + RETRY_WINDOW);
        let targets: Vec<(Uuid, String, String)> =
            sqlx::query_as("SELECT id, environment, token FROM push_targets WHERE user_id = $1")
                .bind(user_id)
                .fetch_all(&mut *conn)
                .await?;
        let collapse_id = id.to_string();
        let body = apns::payload(priority, &text_key, &loc_args(&params), &collapse_id);
        for (target, env, token) in targets {
            if round.targets.contains(&target) {
                continue;
            }
            let sent = apns::send(&d.http, cfg, &env, &token, priority, &collapse_id, &body).await;
            let (result, error) = match sent {
                Sent::Accepted => {
                    pushes += 1;
                    ("accepted".to_owned(), None)
                }
                Sent::Unregistered => {
                    record(
                        conn,
                        workspace_id,
                        id,
                        "sent",
                        None,
                        Some("unregistered"),
                        now,
                    )
                    .await?;
                    sqlx::query("DELETE FROM push_targets WHERE id = $1")
                        .bind(target)
                        .execute(&mut *conn)
                        .await?;
                    progress = true;
                    continue;
                }
                Sent::Rejected(reason) => (reason.clone(), Some(reason)),
                Sent::Transient(reason) if last_attempt => {
                    tracing::warn!(notification = %id, %target, %reason, "push gave up");
                    (format!("gave up: {reason}"), Some(reason))
                }
                Sent::Transient(reason) => {
                    open = Some(reason);
                    continue;
                }
            };
            progress = true;
            let result: String = result.chars().take(190).collect();
            record(
                conn,
                workspace_id,
                id,
                "sent",
                Some(target),
                Some(&result),
                now,
            )
            .await?;
            sqlx::query(
                "UPDATE push_targets
                 SET last_success_at = CASE WHEN $2::text IS NULL THEN now()
                                            ELSE last_success_at END,
                     last_error = $2,
                     last_error_at = CASE WHEN $2::text IS NULL THEN last_error_at
                                          ELSE now() END
                 WHERE id = $1",
            )
            .bind(target)
            .bind(error.map(|e| e.chars().take(200).collect::<String>()))
            .execute(&mut *conn)
            .await?;
        }
    }

    let mut emailed = false;
    if email_enabled
        && !summary_only
        && !round.emailed
        && (by_mail || EMAIL_KINDS.contains(&kind.as_str()))
        && d.can_mail()
    {
        let to: Option<Option<String>> = sqlx::query_scalar(
            "SELECT contact_email FROM users
             WHERE id = $1 AND contact_email_verified_at IS NOT NULL",
        )
        .bind(user_id)
        .fetch_optional(&mut *conn)
        .await?;
        if let Some(Some(to)) = to {
            let (subject, text) = mail_text(&kind, &params);
            match d.mail(&to, &subject, &text).await {
                Ok(sent) => {
                    emailed = sent;
                    if sent {
                        progress = true;
                        record(conn, workspace_id, id, "email_sent", None, None, now).await?;
                    }
                }
                Err(e) => open = Some(e),
            }
        }
    }
    if let Some(reason) = open {
        if !progress {
            return Err(Error::Delivery(reason));
        }
        tracing::info!(notification = %id, %reason, "delivery is partial; the tick tries again");
        return Ok(Outcome::Partial {
            pushes,
            email: emailed,
        });
    }
    sqlx::query("UPDATE notifications SET delivered_at = now() WHERE id = $1")
        .bind(id)
        .execute(&mut *conn)
        .await?;
    Ok(Outcome::Delivered {
        pushes,
        email: emailed,
    })
}

/// Subject and body of a notification mail: a pointer to the app, never the content.
fn mail_text(kind: &str, params: &Value) -> (String, String) {
    match kind {
        "support.reply" => {
            let number = params.get("request_number").map(ToString::to_string).unwrap_or_default();
            (
                format!("You have a reply to your support request #{number}"),
                "Our support team replied to your request.\nOpen the app and go to Help and support to read the reply.\n".to_owned(),
            )
        }
        "alert.threshold" => (
            "An alert waits for an answer".to_owned(),
            "Nobody acknowledged an alert in your workspace.\nOpen the app and go to Notifications to see it.\n".to_owned(),
        ),
        _ => (
            "Support access to your workspace".to_owned(),
            "Support staff opened emergency access to your workspace.\nOpen the app and go to Help and support, then Support access history, for details.\n".to_owned(),
        ),
    }
}

/// Consumer of `notification.created`.
#[derive(Debug, Clone)]
pub struct DeliveryHandler {
    deliverer: Arc<Deliverer>,
}

impl DeliveryHandler {
    /// A handler that delivers with `deliverer`.
    #[must_use]
    pub const fn new(deliverer: Arc<Deliverer>) -> Self {
        Self { deliverer }
    }
}

impl Handler for DeliveryHandler {
    fn handle<'a>(
        &'a self,
        event: &'a Event,
        tx: &'a mut PgConnection,
    ) -> BoxFuture<'a, std::result::Result<(), HandlerError>> {
        Box::pin(async move {
            if event.topic != CREATED_TOPIC {
                return Ok(());
            }
            let (Some(ws), Some(id)) = (
                event.workspace_id,
                event
                    .body
                    .pointer("/entity/id")
                    .and_then(Value::as_str)
                    .and_then(|s| Uuid::parse_str(s).ok()),
            ) else {
                return Err(HandlerError::Permanent(
                    "event has no notification".to_owned(),
                ));
            };
            enter_workspace(tx, ws).await?;
            deliver_one(tx, &self.deliverer, ws, id, Utc::now()).await?;
            Ok(())
        })
    }
}
