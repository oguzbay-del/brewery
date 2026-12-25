//! Sign-in, sessions and the first workspace (ADR-0009 rules 1 to 4; T2.11).
//!
//! - [`oidc`]: Apple and Google ID token verification.
//! - [`session`]: opaque session tokens, cache, revocation.
//! - [`email`]: addresses and the sign-in mail.
//! - [`handlers`], [`setup`]: the endpoints.
//! - [`passkey`], [`step_up`] (ADR-0009 rule 5) and [`shared_device`], [`pin`] (rule 7; T2.12).
//!
//! [`AuthServices`] ties them together, implements [`Authenticator`] (bearer or cookie session,
//! CSRF, workspace membership and permissions) and builds the routes.

pub mod access;
pub mod apple_token;
pub mod config;
pub mod email;
pub mod handlers;
pub mod oidc;
pub mod passkey;
pub mod pin;
pub mod session;
pub mod setup;
pub mod shared_device;
pub mod step_up;
pub use apple_auth::token_cipher;
pub mod tokens;
pub mod workspace_mode;

use std::{
    collections::{BTreeMap, BTreeSet},
    sync::Arc,
    time::Duration,
};

use axum::http::{HeaderMap, Method, header};
use chrono::Utc;
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

pub use config::AuthConfig;
use email::Mailer;
use oidc::OidcVerifier;
use session::{ClientKind, SessionStore};

use crate::{
    authz::{ScopeKind, ScopedGrant},
    context::{BoxFuture, Identity, Membership},
    error::{ApiError, ApiResult, ErrorCode, FieldIssue},
    redis_client::Redis,
};
use db::ActorKind;

/// Name of the web session cookie (ADR-0009 rule 3.5).
pub const SESSION_COOKIE: &str = "__Host-session";
/// Header carrying the CSRF token.
pub const CSRF_HEADER: &str = "x-csrf-token";

/// Everything the sign-in endpoints and the authenticator need.
pub struct AuthServices {
    pub(crate) db: PgPool,
    pub(crate) config: AuthConfig,
    pub(crate) apple: Option<OidcVerifier>,
    pub(crate) apple_token_client: Option<apple_token::AppleTokenClient>,
    pub(crate) google: Option<OidcVerifier>,
    pub(crate) mailer: Arc<dyn Mailer>,
    pub(crate) sessions: SessionStore,
    pub(crate) redis: Redis,
    /// HTTP client of the web flow token exchange (no redirects, bounded time).
    pub(crate) web_http: reqwest::Client,
    pub(crate) webauthn: Option<webauthn_rs::prelude::Webauthn>,
}

impl std::fmt::Debug for AuthServices {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AuthServices").finish_non_exhaustive()
    }
}

/// How the request proves the session.
enum Credential<'a> {
    Bearer(&'a str),
    Cookie(&'a str),
}

fn credential(headers: &HeaderMap) -> ApiResult<Option<Credential<'_>>> {
    let bearer = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| {
            let (scheme, token) = v.split_once(' ')?;
            scheme
                .eq_ignore_ascii_case("bearer")
                .then_some(token.trim())
        })
        .filter(|t| !t.is_empty());
    let cookie = headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .find_map(|(name, value)| (name == SESSION_COOKIE).then_some(value))
        .filter(|t| !t.is_empty());
    match (bearer, cookie) {
        // Both at once is refused (ADR-0009 rule 3.6).
        (Some(_), Some(_)) => {
            Err(
                ApiError::new(ErrorCode::MalformedRequest).with_errors(vec![FieldIssue::new(
                    "authorization",
                    "ambiguous_credentials",
                )]),
            )
        }
        (Some(t), None) => Ok(Some(Credential::Bearer(t))),
        (None, Some(t)) => Ok(Some(Credential::Cookie(t))),
        (None, None) => Ok(None),
    }
}

impl AuthServices {
    /// Builds the services; the JWKS verifiers exist for the providers that have client ids.
    ///
    /// # Errors
    /// Returns an error if the Apple token client cannot be built.
    pub fn new(
        db: PgPool,
        redis: Redis,
        config: AuthConfig,
        mailer: Arc<dyn Mailer>,
    ) -> Result<Self, reqwest::Error> {
        let min_refresh = Duration::from_secs(config.jwks_min_refresh_secs);
        let verifier = |s: &Option<config::ProviderSettings>| {
            s.clone().map(|s| OidcVerifier::new(s, min_refresh))
        };
        let apple_token_client = config
            .apple_token
            .clone()
            .map(apple_token::AppleTokenClient::new)
            .transpose()?;
        oidc::install_crypto_provider();
        let web_http = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .redirect(reqwest::redirect::Policy::none())
            .build()?;
        Ok(Self {
            web_http,
            apple: verifier(&config.apple),
            apple_token_client,
            google: verifier(&config.google),
            sessions: SessionStore::new(db.clone(), redis.clone()),
            redis,
            webauthn: passkey::build_webauthn(&config),
            db,
            config,
            mailer,
        })
    }

    /// The token the request carries, if any.
    fn token_of(headers: &HeaderMap) -> ApiResult<Option<(String, bool)>> {
        Ok(credential(headers)?.map(|c| match c {
            Credential::Bearer(t) => (t.to_owned(), false),
            Credential::Cookie(t) => (t.to_owned(), true),
        }))
    }

    /// The CSRF token of a session.
    #[must_use]
    pub fn csrf_token(&self, session_id: Uuid) -> String {
        tokens::csrf_token(&self.config.csrf_key, session_id)
    }

    /// `Set-Cookie` value that stores the session token (`max_age_secs` `None`: browser session).
    #[must_use]
    pub fn session_cookie(token: &str, max_age_secs: Option<i64>) -> String {
        let max_age = max_age_secs.map_or_else(String::new, |s| format!("; Max-Age={s}"));
        format!("{SESSION_COOKIE}={token}; HttpOnly; Secure; SameSite=Lax; Path=/{max_age}")
    }

    /// `Set-Cookie` value that removes the session cookie.
    #[must_use]
    pub fn clear_cookie() -> String {
        format!("{SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0")
    }
}

fn unauthenticated() -> ApiError {
    ApiError::new(ErrorCode::Unauthenticated)
}

/// Whether the open session of a shared device belongs to `workspace_id`: a Business workspace
/// that owns the device, and the device is not revoked. `false` without a session id.
///
/// The mode is part of the rule, so a PIN switch that races with the change to Home gives a
/// session that opens nothing.
async fn device_workspace(
    tx: &mut PgConnection,
    identity: &Identity,
    workspace_id: Uuid,
) -> ApiResult<bool> {
    let Some(session_id) = identity.session_id else {
        return Ok(false);
    };
    Ok(sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM sessions s \
         JOIN shared_devices d ON d.id = s.shared_device_id AND d.workspace_id = $3 \
              AND d.revoked_at IS NULL AND d.deleted_at IS NULL \
         JOIN workspaces w ON w.id = d.workspace_id AND w.mode = 'business' \
              AND w.deleted_at IS NULL \
         WHERE s.id = $1 AND s.user_id = $2 AND s.revoked_at IS NULL)",
    )
    .bind(session_id)
    .bind(identity.user_id)
    .bind(workspace_id)
    .fetch_one(tx)
    .await?)
}

impl crate::Authenticator for AuthServices {
    fn authenticate<'a>(&'a self, headers: &'a HeaderMap) -> BoxFuture<'a, ApiResult<Identity>> {
        Box::pin(async move {
            let (token, _) = Self::token_of(headers)?.ok_or_else(unauthenticated)?;
            if token.len() > 256 {
                return Err(unauthenticated());
            }
            if matches!(Self::token_of(headers)?, Some((_, false)))
                && (crate::oauth::verify::is_access_token(&token)
                    || token.starts_with(crate::oauth::REFRESH_PREFIX))
            {
                return crate::oauth::verify::authenticate(&self.db, &token).await;
            }
            let hash = tokens::token_hash(&token);
            let record = self
                .sessions
                .lookup(&hash)
                .await?
                .ok_or_else(unauthenticated)?;
            let now = Utc::now();
            if !record.is_active(now) {
                return Err(unauthenticated());
            }
            let record = self.sessions.touch(&record, &hash, now).await;
            if record.revoked_at.is_some() {
                return Err(unauthenticated());
            }
            Ok(Identity {
                user_id: record.user_id,
                session_id: Some(record.id),
                actor_kind: if record.client_kind == ClientKind::SharedDevice {
                    ActorKind::Device
                } else {
                    ActorKind::User
                },
                oauth: None,
            })
        })
    }

    fn membership<'a>(
        &'a self,
        identity: &'a Identity,
        workspace_id: Uuid,
    ) -> BoxFuture<'a, ApiResult<Option<Membership>>> {
        Box::pin(async move {
            let ctx = db::DbContext {
                user_id: Some(identity.user_id),
                workspace_id: Some(workspace_id),
                actor_kind: identity.actor_kind,
            };
            let mut tx = db::begin(&self.db, &ctx).await?;
            // Before the permission cache: the cache key knows the member, not the device.
            if identity.actor_kind == ActorKind::Device
                && !device_workspace(&mut tx, identity, workspace_id).await?
            {
                tx.commit().await?;
                return Ok(None);
            }
            let member: Option<(Uuid, i64)> = sqlx::query_as(
                "SELECT m.id, w.authz_version FROM workspace_members m \
                 JOIN workspaces w ON w.id = m.workspace_id AND w.deleted_at IS NULL \
                 WHERE m.workspace_id = $1 AND m.user_id = $2 \
                   AND m.status = 'active' AND m.deleted_at IS NULL",
            )
            .bind(workspace_id)
            .bind(identity.user_id)
            .fetch_optional(&mut *tx)
            .await?;
            let Some((member_id, version)) = member else {
                tx.commit().await?;
                return Ok(None);
            };
            // Effective permissions are cached under (member, authz_version): every role,
            // assignment or membership change bumps the version, so old entries die on their
            // own (ADR-0009 rule 8.4).
            let key = format!("authz:{workspace_id}:{member_id}:{version}");
            let cached = self
                .redis
                .run(|mut c| {
                    let key = key.clone();
                    async move {
                        redis::cmd("GET")
                            .arg(key)
                            .query_async::<Option<String>>(&mut c)
                            .await
                    }
                })
                .await
                .flatten()
                .and_then(|s| serde_json::from_str::<Membership>(&s).ok());
            if let Some(m) = cached {
                tx.commit().await?;
                return Ok(Some(m));
            }
            let rows: Vec<(Option<String>, Option<Uuid>, String)> = sqlx::query_as(
                "SELECT a.scope_kind, a.scope_id, p.permission FROM role_assignments a \
                 JOIN roles r ON r.workspace_id = a.workspace_id AND r.id = a.role_id \
                              AND r.deleted_at IS NULL \
                 JOIN role_permissions p ON p.workspace_id = r.workspace_id AND p.role_id = r.id \
                 WHERE a.workspace_id = $1 AND a.member_id = $2 AND a.deleted_at IS NULL",
            )
            .bind(workspace_id)
            .bind(member_id)
            .fetch_all(&mut *tx)
            .await?;
            tx.commit().await?;
            let mut membership = Membership::default();
            let mut scoped: BTreeMap<(ScopeKind, Uuid), BTreeSet<String>> = BTreeMap::new();
            for (kind, id, permission) in rows {
                match (kind.as_deref().and_then(ScopeKind::parse), id) {
                    (None, _) => {
                        membership.permissions.insert(permission);
                    }
                    (Some(kind), Some(id)) => {
                        scoped.entry((kind, id)).or_default().insert(permission);
                    }
                    (Some(_), None) => {}
                }
            }
            membership.scoped = scoped
                .into_iter()
                .map(|((kind, id), permissions)| ScopedGrant {
                    kind,
                    id,
                    permissions,
                })
                .collect();
            if let Ok(json) = serde_json::to_string(&membership) {
                self.redis
                    .run(|mut c| async move {
                        redis::cmd("SET")
                            .arg(key)
                            .arg(json)
                            .arg("EX")
                            .arg(300)
                            .query_async::<()>(&mut c)
                            .await
                    })
                    .await;
            }
            Ok(Some(membership))
        })
    }

    fn check_csrf<'a>(
        &'a self,
        method: &'a Method,
        headers: &'a HeaderMap,
        identity: &'a Identity,
    ) -> BoxFuture<'a, ApiResult<()>> {
        Box::pin(async move {
            let safe = matches!(*method, Method::GET | Method::HEAD | Method::OPTIONS);
            let cookie_session = matches!(Self::token_of(headers)?, Some((_, true)));
            if safe || !cookie_session {
                return Ok(());
            }
            let forbidden = |field: &str, code: &str| {
                ApiError::new(ErrorCode::Forbidden).with_errors(vec![FieldIssue::new(field, code)])
            };
            let origin_ok = headers
                .get(header::ORIGIN)
                .and_then(|v| v.to_str().ok())
                .is_some_and(|o| self.config.web_origins.iter().any(|w| w == o));
            if !origin_ok {
                return Err(forbidden("origin", "origin_not_allowed"));
            }
            let valid = identity.session_id.is_some_and(|sid| {
                headers
                    .get(CSRF_HEADER)
                    .and_then(|v| v.to_str().ok())
                    .is_some_and(|t| tokens::csrf_valid(&self.config.csrf_key, sid, t))
            });
            if valid {
                Ok(())
            } else {
                Err(forbidden(CSRF_HEADER, "csrf_invalid"))
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    #[test]
    fn credential_without_headers_is_none() {
        assert!(matches!(credential(&HeaderMap::new()), Ok(None)));
    }

    #[test]
    fn credential_accepts_bearer_and_trims_token() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::AUTHORIZATION,
            HeaderValue::from_static("bEaReR  fake-token  "),
        );
        assert!(matches!(
            credential(&headers),
            Ok(Some(Credential::Bearer("fake-token")))
        ));
    }

    #[test]
    fn credential_ignores_wrong_scheme() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::AUTHORIZATION,
            HeaderValue::from_static("Basic fake-token"),
        );
        assert!(matches!(credential(&headers), Ok(None)));
    }

    #[test]
    fn credential_ignores_empty_bearer() {
        let mut headers = HeaderMap::new();
        headers.insert(header::AUTHORIZATION, HeaderValue::from_static("Bearer   "));
        assert!(matches!(credential(&headers), Ok(None)));
    }

    #[test]
    fn credential_ignores_non_text_authorization() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::AUTHORIZATION,
            HeaderValue::from_bytes(&[255]).expect("valid header bytes"),
        );
        assert!(matches!(credential(&headers), Ok(None)));
    }

    #[test]
    fn credential_finds_cookie_in_multiple_headers() {
        let mut headers = HeaderMap::new();
        headers.append(header::COOKIE, HeaderValue::from_static("other=value"));
        headers.append(
            header::COOKIE,
            HeaderValue::from_static("another=value; __Host-session=fake-cookie"),
        );
        assert!(matches!(
            credential(&headers),
            Ok(Some(Credential::Cookie("fake-cookie")))
        ));
    }

    #[test]
    fn credential_ignores_empty_cookie() {
        let mut headers = HeaderMap::new();
        headers.insert(header::COOKIE, HeaderValue::from_static("__Host-session="));
        assert!(matches!(credential(&headers), Ok(None)));
    }

    #[test]
    fn credential_ignores_non_text_cookie() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::COOKIE,
            HeaderValue::from_bytes(b"__Host-session=\xff").expect("valid header bytes"),
        );
        assert!(matches!(credential(&headers), Ok(None)));
    }

    #[test]
    fn credential_rejects_bearer_and_cookie() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::AUTHORIZATION,
            HeaderValue::from_static(concat!("Bearer", " ", "fake-token")),
        );
        headers.insert(
            header::COOKIE,
            HeaderValue::from_static("__Host-session=fake-cookie"),
        );
        let Err(error) = credential(&headers) else {
            panic!("expected ambiguous credentials error");
        };
        assert_eq!(error.code(), ErrorCode::MalformedRequest);
        assert_eq!(
            error.errors(),
            &[FieldIssue::new("authorization", "ambiguous_credentials")]
        );
    }

    #[test]
    fn session_cookie_without_age_is_a_browser_session() {
        assert_eq!(
            AuthServices::session_cookie("fake-token", None),
            "__Host-session=fake-token; HttpOnly; Secure; SameSite=Lax; Path=/"
        );
    }

    #[test]
    fn session_cookie_with_age_has_max_age() {
        assert_eq!(
            AuthServices::session_cookie("fake-token", Some(3600)),
            "__Host-session=fake-token; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=3600"
        );
    }

    #[test]
    fn clear_cookie_expires_the_session() {
        assert_eq!(
            AuthServices::clear_cookie(),
            "__Host-session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0"
        );
    }

    #[test]
    fn token_of_marks_bearer_as_not_cookie() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::AUTHORIZATION,
            HeaderValue::from_static(concat!("Bearer", " ", "fake-token")),
        );
        assert_eq!(
            AuthServices::token_of(&headers).expect("valid credentials"),
            Some(("fake-token".to_owned(), false))
        );
    }

    #[test]
    fn token_of_marks_cookie_as_cookie() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::COOKIE,
            HeaderValue::from_static("__Host-session=fake-cookie"),
        );
        assert_eq!(
            AuthServices::token_of(&headers).expect("valid credentials"),
            Some(("fake-cookie".to_owned(), true))
        );
    }

    #[test]
    fn token_of_propagates_ambiguous_credentials_error() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::AUTHORIZATION,
            HeaderValue::from_static(concat!("Bearer", " ", "fake-token")),
        );
        headers.insert(
            header::COOKIE,
            HeaderValue::from_static("__Host-session=fake-cookie"),
        );
        let error = AuthServices::token_of(&headers).expect_err("ambiguous credentials");
        assert_eq!(error.code(), ErrorCode::MalformedRequest);
        assert_eq!(
            error.errors(),
            &[FieldIssue::new("authorization", "ambiguous_credentials")]
        );
    }
}
