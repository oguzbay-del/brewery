//! Sync of one `StoreKit` 2 transaction (B3): the client sends the signed transaction (JWS) after a
//! purchase or a restore, and the API turns it into a [`SubscriptionUpdate`] that goes through the
//! same path as an App Store notification (`apply::store`, then the worker).
//!
//! The JWS is verified like a notification: ES256, `x5c` chain to the Apple root, Apple marker
//! extensions. The bundle id, the environment and the product list come from the same settings as
//! the webhook (`APPLE_BUNDLE_ID`, `APPLE_ENVIRONMENT`, `APPLE_PRODUCT_IDS`). The product plan
//! comes from `APPLE_PRODUCT_PLANS`.
//!
//! The module also has the store client of a re-verification ([`StoreClient`]): the worker reads
//! the current state of a subscription, then it writes the state through the normal apply path.

use std::{collections::HashMap, future::Future, pin::Pin, sync::Arc};

use chrono::{DateTime, Utc};
use serde_json::Value;
use uuid::Uuid;

use crate::{
    PlanKey, Source, SubscriptionUpdate, UPDATE_SCHEMA_VERSION, UpdateKind,
    jws::{JwsError, JwsVerifier},
};

/// Settings of the transaction sync.
#[derive(Debug, Clone)]
pub struct AppleSyncSettings {
    /// JWS verifier ([`JwsVerifier::apple`] in production).
    pub verifier: JwsVerifier,
    /// Accepted bundle id.
    pub bundle_id: String,
    /// Accepted App Store environment (`Production` or `Sandbox`).
    pub environment: String,
    /// Accepted product ids. Empty accepts all.
    pub product_ids: Vec<String>,
    /// Plan of each product. A product that is not here gives no plan.
    pub plans: HashMap<String, PlanKey>,
}

impl AppleSyncSettings {
    /// Reads the settings. `None` without `APPLE_BUNDLE_ID` (the sync is off).
    ///
    /// # Errors
    /// A message for a bad `APPLE_ENVIRONMENT` or `APPLE_PRODUCT_PLANS`.
    pub fn from_lookup<F>(lookup: F) -> Result<Option<Self>, String>
    where
        F: Fn(&str) -> Option<String>,
    {
        let Some(bundle_id) = lookup("APPLE_BUNDLE_ID")
            .map(|v| v.trim().to_owned())
            .filter(|v| !v.is_empty())
        else {
            return Ok(None);
        };
        let environment = match lookup("APPLE_ENVIRONMENT").as_deref().map(str::trim) {
            None | Some("" | "Production") => "Production".to_owned(),
            Some("Sandbox") => "Sandbox".to_owned(),
            Some(other) => {
                return Err(format!(
                    "APPLE_ENVIRONMENT must be Production or Sandbox, got {other:?}"
                ));
            }
        };
        let product_ids = lookup("APPLE_PRODUCT_IDS")
            .unwrap_or_default()
            .split(',')
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_owned)
            .collect();
        let plans = crate::parse_product_plans(lookup("APPLE_PRODUCT_PLANS").as_deref())
            .map_err(|e| format!("APPLE_PRODUCT_PLANS: {e}"))?;
        Ok(Some(Self {
            verifier: JwsVerifier::apple(),
            bundle_id,
            environment,
            product_ids,
            plans,
        }))
    }
}

/// Why a transaction was not accepted.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum SyncError {
    /// The JWS failed verification.
    #[error(transparent)]
    Jws(#[from] JwsError),
    /// A required field is missing or has a wrong type.
    #[error("missing or bad field: {0}")]
    Field(&'static str),
    /// The transaction is for another app.
    #[error("bundle id mismatch")]
    Bundle,
    /// The transaction is from another App Store environment.
    #[error("environment mismatch")]
    Environment,
    /// The product is not in the allowed list.
    #[error("product not allowed")]
    Product,
    /// `appAccountToken` is not the workspace id.
    #[error("appAccountToken does not match the workspace")]
    Workspace,
    /// The customer upgraded from this transaction: it is not the current one.
    #[error("the transaction was replaced by an upgrade")]
    Upgraded,
}

fn millis(v: &Value, key: &str) -> Option<DateTime<Utc>> {
    v.get(key)
        .and_then(Value::as_i64)
        .and_then(DateTime::from_timestamp_millis)
}

fn text<'a>(v: &'a Value, key: &'static str) -> Result<&'a str, SyncError> {
    v.get(key)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .ok_or(SyncError::Field(key))
}

/// Verifies `signed_transaction` and builds the update for `workspace_id`. `now_unix` is the
/// current time in Unix seconds.
///
/// # Errors
/// [`SyncError`] for a bad signature or chain, a missing field, another app or environment, a
/// product that is not allowed, or an `appAccountToken` that is not `workspace_id`.
pub fn parse_transaction(
    settings: &AppleSyncSettings,
    signed_transaction: &str,
    now_unix: i64,
    workspace_id: Uuid,
) -> Result<SubscriptionUpdate, SyncError> {
    let tx = settings.verifier.verify(signed_transaction, now_unix)?;
    if tx.get("bundleId").and_then(Value::as_str) != Some(settings.bundle_id.as_str()) {
        return Err(SyncError::Bundle);
    }
    if tx.get("environment").and_then(Value::as_str) != Some(settings.environment.as_str()) {
        return Err(SyncError::Environment);
    }
    let token = tx
        .get("appAccountToken")
        .and_then(Value::as_str)
        .and_then(|s| Uuid::parse_str(s).ok());
    if token != Some(workspace_id) {
        return Err(SyncError::Workspace);
    }
    let product = text(&tx, "productId")?;
    if !settings.product_ids.is_empty() && !settings.product_ids.iter().any(|p| p == product) {
        return Err(SyncError::Product);
    }
    let external_id = text(&tx, "originalTransactionId")?;
    let transaction_id = text(&tx, "transactionId")?;
    let now = DateTime::from_timestamp(now_unix, 0).ok_or(SyncError::Field("clock"))?;
    let occurred_at = millis(&tx, "signedDate").unwrap_or(now);
    let expires = millis(&tx, "expiresDate");
    let revoked = millis(&tx, "revocationDate");
    // StoreKit still gives the replaced transaction. It must not take the place of the new plan,
    // and it must not give access again after a refund of the new one.
    if revoked.is_none() && tx.get("isUpgraded").and_then(Value::as_bool) == Some(true) {
        return Err(SyncError::Upgraded);
    }
    let kind = if revoked.is_some() {
        UpdateKind::Refunded
    } else if expires.is_some_and(|e| e > now) {
        UpdateKind::Active
    } else {
        UpdateKind::Expired
    };
    let plan_key = settings.plans.get(product).copied();
    if plan_key.is_none() {
        tracing::warn!(
            product,
            "App Store product has no plan in APPLE_PRODUCT_PLANS"
        );
    }
    Ok(SubscriptionUpdate {
        schema_version: UPDATE_SCHEMA_VERSION,
        source: Source::AppStore,
        // One id for each state of a transaction: a repeated sync is stored once, and the
        // revocation of a synced transaction is not a duplicate.
        notification_id: match revoked {
            Some(at) => format!("sync:{transaction_id}:revoked:{}", at.timestamp_millis()),
            None => format!("sync:{transaction_id}"),
        },
        kind,
        workspace_id: Some(workspace_id),
        external_id: external_id.to_owned(),
        product_key: product.to_owned(),
        period_ends_at: expires,
        plan_key,
        seats: None,
        customer_id: None,
        occurred_at,
        purchased_at: millis(&tx, "purchaseDate"),
    })
}

/// What a store client must read: the current state of one subscription.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ReverifyRequest {
    /// `subscriptions.workspace_id` (the `appAccountToken` of an App Store transaction).
    pub workspace_id: Uuid,
    /// `subscriptions.source` (`app_store` or `web`).
    pub source: String,
    /// `subscriptions.external_id` (the original transaction id at the store).
    pub external_id: String,
}

/// Why a store client did not give the state of the subscription.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum StoreError {
    /// The transaction did not verify.
    #[error(transparent)]
    Sync(#[from] SyncError),
    /// The store answered with an error, or the call failed.
    #[error("store call failed: {0}")]
    Call(String),
    /// This server has no client for the store.
    #[error("no store client is configured for {0:?}")]
    NotConfigured(String),
}

/// The answer of a store client: the current state of the subscription, or a store error.
pub type StoreResult = Result<SubscriptionUpdate, StoreError>;

/// A boxed future of a store client call.
pub type StoreFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

/// A client of a store protocol. The App Store adapter is [`AppleStoreClient`]; a test gives a
/// fake client. A store error is a value, not a panic: the worker records it in the correction.
pub trait StoreClient: Send + Sync {
    /// Reads the current state of the subscription from the store.
    fn reverify<'a>(&'a self, request: &'a ReverifyRequest) -> StoreFuture<'a, StoreResult>;
}

/// The store clients of this server, by `subscriptions.source`. A source without a client gives
/// [`StoreError::NotConfigured`]: the correction ends as `failed` with that text, and a staff
/// member can ask again after the setup.
#[derive(Default)]
pub struct StoreClients(HashMap<&'static str, Arc<dyn StoreClient>>);

impl StoreClients {
    /// Adds the client of `source`.
    #[must_use]
    pub fn with(mut self, source: Source, client: Arc<dyn StoreClient>) -> Self {
        self.0.insert(source.subscription_source(), client);
        self
    }

    /// Whether no store has a client.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

impl std::fmt::Debug for StoreClients {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_set().entries(self.0.keys()).finish()
    }
}

impl StoreClient for StoreClients {
    fn reverify<'a>(&'a self, request: &'a ReverifyRequest) -> StoreFuture<'a, StoreResult> {
        match self.0.get(request.source.as_str()) {
            Some(client) => client.reverify(request),
            None => Box::pin(async { Err(StoreError::NotConfigured(request.source.clone())) }),
        }
    }
}

/// Reads a signed `StoreKit` 2 transaction for a subscription (the App Store Server API).
pub trait SignedTransactionSource: Send + Sync {
    /// Returns the signed transaction of the subscription with `external_id`.
    fn signed_transaction<'a>(
        &'a self,
        external_id: &'a str,
    ) -> StoreFuture<'a, Result<String, StoreError>>;
}

/// The App Store adapter of [`StoreClient`]. It reads the signed transaction from the source, then
/// it verifies the transaction with [`parse_transaction`].
#[derive(Debug)]
pub struct AppleStoreClient<S> {
    /// Settings of the transaction sync.
    pub settings: AppleSyncSettings,
    /// Source of the signed transaction.
    pub source: S,
}

impl<S> AppleStoreClient<S> {
    /// The adapter with the settings and the source.
    #[must_use]
    pub fn new(settings: AppleSyncSettings, source: S) -> Self {
        Self { settings, source }
    }
}

impl<S: SignedTransactionSource> StoreClient for AppleStoreClient<S> {
    fn reverify<'a>(&'a self, request: &'a ReverifyRequest) -> StoreFuture<'a, StoreResult> {
        Box::pin(async move {
            if request.source != Source::AppStore.subscription_source() {
                return Err(StoreError::Call(format!(
                    "the App Store client cannot read source {:?}",
                    request.source
                )));
            }
            let signed = self.source.signed_transaction(&request.external_id).await?;
            let now_unix = Utc::now().timestamp();
            let update =
                parse_transaction(&self.settings, &signed, now_unix, request.workspace_id)?;
            // The answer chose the transaction. Only the signed id proves which subscription it is.
            if update.external_id != request.external_id {
                return Err(StoreError::Call(
                    "the store gave the transaction of another subscription".to_owned(),
                ));
            }
            Ok(update)
        })
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn settings_need_a_bundle_id_and_a_known_environment() {
        let none = |_: &str| None;
        assert!(AppleSyncSettings::from_lookup(none).unwrap().is_none());
        let with = |env: &'static str| {
            move |name: &str| match name {
                "APPLE_BUNDLE_ID" => Some("app.demleme".to_owned()),
                "APPLE_ENVIRONMENT" => Some(env.to_owned()),
                "APPLE_PRODUCT_PLANS" => Some("a.home=home".to_owned()),
                _ => None,
            }
        };
        let s = AppleSyncSettings::from_lookup(with("Sandbox"))
            .unwrap()
            .unwrap();
        assert_eq!(s.environment, "Sandbox");
        assert_eq!(s.plans.get("a.home"), Some(&PlanKey::Home));
        assert!(AppleSyncSettings::from_lookup(with("sandbox")).is_err());
    }

    #[test]
    fn a_bad_jws_is_rejected() {
        let s = AppleSyncSettings {
            verifier: JwsVerifier::apple(),
            bundle_id: "app.demleme".to_owned(),
            environment: "Production".to_owned(),
            product_ids: Vec::new(),
            plans: HashMap::new(),
        };
        let r = parse_transaction(&s, "not.a.jws", 1_800_000_000, Uuid::nil());
        assert!(matches!(r, Err(SyncError::Jws(_))));
    }
}
