//! Background work: the outbox relay and the event consumers (T2.15).
//!
//! Needs `DATABASE_URL` (role `app_worker`) and `NATS_URL`; without them the worker only serves
//! its health endpoint and says so in the log.

use std::time::Duration;

use billing::{
    Source,
    app_store_token::TokenSigner,
    apple_sync::{AppleStoreClient, AppleSyncSettings, StoreClient, StoreClients},
    paddle::PaddleProvider,
};
use events::{consumer, relay};
use tokio::sync::watch;

use crate::{
    app_store::{self, AppStoreSource},
    paddle_api::{self, PaddleApi, PaddleStoreClient},
};

/// How long handled-event markers are kept (far beyond the stream retention).
const PROCESSED_KEEP: Duration = Duration::from_hours(7 * 24);

async fn stopped(mut rx: watch::Receiver<bool>) {
    while !*rx.borrow() {
        if rx.changed().await.is_err() {
            return;
        }
    }
}

/// The object store of the export files, from `S3_*`. `None` without `S3_ENDPOINT`.
fn export_store_from_env() -> Option<std::sync::Arc<dyn storage::ObjectStore>> {
    match storage::S3Config::from_env() {
        Ok(Some(config)) => match storage::S3Store::new(config) {
            Ok(store) => Some(std::sync::Arc::new(store)),
            Err(e) => {
                tracing::error!(error = %e, "object store setup failed; export jobs are off");
                None
            }
        },
        Ok(None) => {
            tracing::warn!("S3_ENDPOINT is not set; export jobs are off");
            None
        }
        Err(e) => {
            tracing::error!(error = %e, "object store settings are invalid; export jobs are off");
            None
        }
    }
}

/// The App Store client, from `APPLE_IAP_KEY_PEM`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID` and
/// the settings of the transaction sync. `None` when a setting is missing.
///
/// # Errors
/// A message without the key for a bad setting or a bad key.
fn app_store_client<F>(lookup: F) -> Result<Option<AppleStoreClient<AppStoreSource>>, String>
where
    F: Fn(&str) -> Option<String>,
{
    let set = |name: &str| {
        lookup(name)
            .map(|v| v.trim().to_owned())
            .filter(|v| !v.is_empty())
    };
    let (Some(pem), Some(key_id), Some(issuer_id)) = (
        set("APPLE_IAP_KEY_PEM"),
        set("APPLE_IAP_KEY_ID"),
        set("APPLE_IAP_ISSUER_ID"),
    ) else {
        return Ok(None);
    };
    let Some(settings) = AppleSyncSettings::from_lookup(&lookup)? else {
        return Ok(None);
    };
    let signer = TokenSigner::from_pem(&pem, &key_id, &issuer_id, &settings.bundle_id)?;
    let base = if settings.environment == "Sandbox" {
        app_store::SANDBOX_BASE
    } else {
        app_store::PRODUCTION_BASE
    };
    let source = AppStoreSource::new(base, move |now| signer.token(now))?;
    Ok(Some(AppleStoreClient::new(settings, source)))
}

/// The Paddle client, from the Paddle settings of the API service (`PADDLE_API_KEY`,
/// `PADDLE_API_BASE`, `PADDLE_PRICE_*`). `None` when the key or each price is missing.
///
/// # Errors
/// A message without the key for a bad setting.
fn paddle_client<F>(lookup: F) -> Result<Option<PaddleStoreClient>, String>
where
    F: Fn(&str) -> Option<String>,
{
    let key = common::config::secret_from_lookup(&lookup, "PADDLE_API_KEY", "PADDLE_API_KEY_FILE")
        .map_err(|e| e.to_string())?;
    let Some(key) = key else {
        return Ok(None);
    };
    let Some(provider) = PaddleProvider::for_api(&lookup).map_err(|e| e.to_string())? else {
        return Ok(None);
    };
    let base = lookup("PADDLE_API_BASE")
        .map(|v| v.trim().to_owned())
        .filter(|v| !v.is_empty());
    let api = PaddleApi::new(base.as_deref().unwrap_or(paddle_api::PRODUCTION_BASE), &key)?;
    Ok(Some(PaddleStoreClient { api, provider }))
}

/// The store clients for the re-verification of a subscription. A store without its settings has
/// no client: its request ends as `failed`, with the reason.
fn store_clients<F>(lookup: F) -> StoreClients
where
    F: Fn(&str) -> Option<String>,
{
    let mut clients = StoreClients::default();
    match app_store_client(&lookup) {
        Ok(Some(client)) => {
            clients = clients.with(Source::AppStore, std::sync::Arc::new(client));
        }
        Ok(None) => {}
        Err(e) => tracing::error!(error = %e, "App Store client setup failed"),
    }
    match paddle_client(&lookup) {
        Ok(Some(client)) => {
            clients = clients.with(Source::Web, std::sync::Arc::new(client));
        }
        Ok(None) => {}
        Err(e) => tracing::error!(error = %e, "Paddle client setup failed"),
    }
    if clients.is_empty() {
        tracing::warn!("no store client; each subscription re-verification ends as failed");
    }
    clients
}

/// The App Store client of the hourly job that applies waiting subscriptions. `None` without
/// the settings; a bad setting is reported by [`store_clients`].
fn waiting_subscription_client<F>(lookup: F) -> Option<std::sync::Arc<dyn StoreClient>>
where
    F: Fn(&str) -> Option<String>,
{
    let client = app_store_client(lookup).ok().flatten()?;
    Some(std::sync::Arc::new(client))
}

/// The consumer of `subscription.reverify_requested`. It always runs: a request must end in a
/// final state, also when no store client is configured.
#[must_use]
pub fn reverify_consumer() -> (
    consumer::ConsumerConfig,
    std::sync::Arc<dyn consumer::Handler>,
) {
    (
        consumer::ConsumerConfig::new(
            billing::apply::REVERIFY_CONSUMER,
            &billing::apply::reverify_filter(),
        ),
        std::sync::Arc::new(billing::apply::ReverifyHandler::new(std::sync::Arc::new(
            store_clients(|name| std::env::var(name).ok()),
        ))),
    )
}

/// Runs until `stop` turns `true`.
#[allow(clippy::too_many_lines)]
pub async fn run(stop: watch::Receiver<bool>) {
    let (Ok(database_url), Ok(nats_url)) = (db::database_url(), std::env::var("NATS_URL")) else {
        tracing::warn!("DATABASE_URL or NATS_URL missing; outbox relay and consumers are off");
        return;
    };
    let pool = match db::connect_lazy(&database_url, 8) {
        Ok(p) => p,
        Err(e) => {
            tracing::error!(error = %e, "database setup failed; background work is off");
            return;
        }
    };
    // Maintenance (audit digests, retention) needs the database only, not NATS.
    let file_store = export_store_from_env();
    let maintenance_task = tokio::spawn(crate::maintenance::run(
        pool.clone(),
        crate::maintenance::digest_store_from_env(),
        file_store.clone(),
        waiting_subscription_client(|name| std::env::var(name).ok()),
        stop.clone(),
    ));
    // Export jobs (T2.26) and account deletion use the normal workspace object store.
    let export_task =
        file_store.map(|store| tokio::spawn(crate::export::run(pool.clone(), store, stop.clone())));
    let client = match events::connect(&nats_url).await {
        Ok(c) => c,
        Err(e) => {
            tracing::error!(error = %e, "NATS setup failed; background work is off");
            return;
        }
    };
    let js = async_nats::jetstream::new(client);
    // The streams may not exist yet (first start, or NATS data lost): create them, retrying
    // while NATS is down.
    loop {
        match events::ensure_streams(&js, 1).await {
            Ok(()) => break,
            Err(e) => {
                tracing::warn!(error = %e, "waiting for NATS JetStream");
                tokio::select! {
                    () = stopped(stop.clone()) => return,
                    () = tokio::time::sleep(Duration::from_secs(2)) => {}
                }
            }
        }
    }

    let relay_task = tokio::spawn(relay::run(
        pool.clone(),
        js.clone(),
        relay::RelayConfig::default(),
        stopped(stop.clone()),
    ));
    // Consumers of later jobs register here: `consumer::run(pool, js, config, handler, stop)`.
    let subscription_task = tokio::spawn(consumer::run(
        pool.clone(),
        js.clone(),
        consumer::ConsumerConfig::new(billing::CONSUMER_NAME, &billing::notification_filter()),
        std::sync::Arc::new(billing::apply::NotificationHandler),
        stopped(stop.clone()),
    ));
    let billing_notify_task = tokio::spawn(consumer::run(
        pool.clone(),
        js.clone(),
        consumer::ConsumerConfig::new(
            billing::notify::CONSUMER_NAME,
            &billing::notify::changed_filter(),
        ),
        std::sync::Arc::new(billing::notify::BillingNotificationHandler),
        stopped(stop.clone()),
    ));
    let device_task = tokio::spawn(consumer::run(
        pool.clone(),
        js.clone(),
        consumer::ConsumerConfig::new(devices::CONSUMER_NAME, &devices::reading_filter()),
        std::sync::Arc::new(devices::apply::ReadingHandler),
        stopped(stop.clone()),
    ));
    let held_task = tokio::spawn(consumer::run(
        pool.clone(),
        js.clone(),
        consumer::ConsumerConfig::new(
            devices::held::CONSUMER_NAME,
            &devices::held::occupancy_filter(),
        ),
        std::sync::Arc::new(devices::held::HeldReadingHandler),
        stopped(stop.clone()),
    ));
    let deliverer = std::sync::Arc::new(notifier::deliver::Deliverer::from_env());
    let alert_task = tokio::spawn(consumer::run(
        pool.clone(),
        js.clone(),
        consumer::ConsumerConfig::new(notifier::ALERT_CONSUMER, &notifier::alert_filter()),
        std::sync::Arc::new(notifier::alert::AlertHandler),
        stopped(stop.clone()),
    ));
    let delivery_task = tokio::spawn(consumer::run(
        pool.clone(),
        js.clone(),
        consumer::ConsumerConfig::new(notifier::DELIVERY_CONSUMER, &notifier::delivery_filter()),
        std::sync::Arc::new(notifier::deliver::DeliveryHandler::new(deliverer.clone())),
        stopped(stop.clone()),
    ));
    let notify_tick = tokio::spawn(notifier::tick::run(
        pool.clone(),
        deliverer.clone(),
        stop.clone(),
    ));
    let business_alerts = tokio::spawn(notifier::business::run(pool.clone(), stop.clone()));
    let issue_client = support::github::GitHub::from_env().map(std::sync::Arc::new);
    let bot = issue_client.as_ref().map_or_else(
        || "demleme-support[bot]".to_owned(),
        |g| g.bot_login().to_owned(),
    );
    let support_sync = tokio::spawn(consumer::run(
        pool.clone(),
        js.clone(),
        consumer::ConsumerConfig::new(support::SYNC_CONSUMER, &support::sync_filter()),
        std::sync::Arc::new(support::sync::SyncHandler::new(issue_client.clone())),
        stopped(stop.clone()),
    ));
    let support_hook = tokio::spawn(consumer::run(
        pool.clone(),
        js.clone(),
        consumer::ConsumerConfig::new(support::GITHUB_CONSUMER, &support::github_filter()),
        std::sync::Arc::new(support::webhook::GithubHandler::new(&bot)),
        stopped(stop.clone()),
    ));
    let support_corrections = tokio::spawn(consumer::run(
        pool.clone(),
        js.clone(),
        consumer::ConsumerConfig::new(
            support::panel::CORRECTION_CONSUMER,
            &support::panel::correction_filter(),
        ),
        std::sync::Arc::new(support::panel::CorrectionHandler),
        stopped(stop.clone()),
    ));
    let (reverify_config, reverify_handler) = reverify_consumer();
    let reverify_task = tokio::spawn(consumer::run(
        pool.clone(),
        js.clone(),
        reverify_config,
        reverify_handler,
        stopped(stop.clone()),
    ));
    let support_jobs = tokio::spawn(support::sync::run_jobs(
        pool.clone(),
        issue_client.clone(),
        stop.clone(),
    ));
    let janitor = {
        let pool = pool.clone();
        let stop = stop.clone();
        tokio::spawn(async move {
            loop {
                if let Err(e) = consumer::cleanup(&pool, PROCESSED_KEEP).await {
                    tracing::warn!(error = %e, "processed_events cleanup failed");
                }
                tokio::select! {
                    () = stopped(stop.clone()) => return,
                    () = tokio::time::sleep(Duration::from_hours(1)) => {}
                }
            }
        })
    };
    let _ = tokio::join!(
        relay_task,
        subscription_task,
        billing_notify_task,
        device_task,
        held_task,
        alert_task,
        delivery_task,
        notify_tick,
        business_alerts,
        support_sync,
        support_hook,
        support_corrections,
        reverify_task,
        support_jobs,
        janitor,
        maintenance_task
    );
    if let Some(task) = export_task {
        let _ = task.await;
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    const BAD_KEY: &str = "not-a-key!";

    fn lookup(missing: &'static str) -> impl Fn(&str) -> Option<String> {
        move |name| {
            let value = match name {
                "APPLE_IAP_KEY_PEM" => BAD_KEY,
                "APPLE_IAP_KEY_ID" => "kid",
                "APPLE_IAP_ISSUER_ID" => "issuer",
                "APPLE_BUNDLE_ID" => "app.demleme",
                _ => return None,
            };
            (name != missing).then(|| value.to_owned())
        }
    }

    #[test]
    fn a_missing_setting_gives_no_client() {
        for missing in [
            "APPLE_IAP_KEY_PEM",
            "APPLE_IAP_KEY_ID",
            "APPLE_IAP_ISSUER_ID",
            "APPLE_BUNDLE_ID",
        ] {
            assert!(app_store_client(lookup(missing)).unwrap().is_none());
            assert!(store_clients(lookup(missing)).is_empty());
        }
    }

    #[test]
    fn a_wrong_key_gives_an_error_without_the_key_and_no_client() {
        let error = app_store_client(lookup("")).unwrap_err();
        assert!(!error.contains(BAD_KEY), "{error}");
        assert!(store_clients(lookup("")).is_empty());
    }

    #[test]
    fn the_paddle_client_needs_the_key_and_a_price() {
        let all = |name: &str| match name {
            "PADDLE_API_KEY" => Some("secret-test-key".to_owned()),
            "PADDLE_PRICE_HOME" => Some("pri_home".to_owned()),
            _ => None,
        };
        assert!(paddle_client(all).unwrap().is_some());
        assert!(!store_clients(all).is_empty());
        for missing in ["PADDLE_API_KEY", "PADDLE_PRICE_HOME"] {
            let lookup = |name: &str| all(name).filter(|_| name != missing);
            assert!(paddle_client(lookup).unwrap().is_none(), "{missing}");
        }
    }
}
