//! App Store Server API client: the source of the signed transaction of a re-verification.
//!
//! The client does not trust the answer. It only selects the signed transaction of the asked
//! subscription; `billing::apple_sync::AppleStoreClient` verifies it (signature, bundle id,
//! environment, `appAccountToken`). No error text holds the token, the URL or the answer body.

use std::time::Duration;

use billing::apple_sync::{SignedTransactionSource, StoreError, StoreFuture};
use serde::Deserialize;

/// Base address of the production environment.
pub const PRODUCTION_BASE: &str = "https://api.storekit.apple.com";
/// Base address of the sandbox environment.
pub const SANDBOX_BASE: &str = "https://api.storekit-sandbox.apple.com";

const TIMEOUT: Duration = Duration::from_secs(10);
const MAX_BODY: usize = 1024 * 1024;

/// Gives a bearer token for the given Unix time.
type Signer = Box<dyn Fn(i64) -> Result<String, String> + Send + Sync>;

#[derive(Deserialize)]
struct Statuses {
    data: Vec<Group>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Group {
    last_transactions: Vec<Item>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Item {
    original_transaction_id: String,
    signed_transaction_info: String,
}

/// Reads the subscription statuses of the App Store Server API.
pub struct AppStoreSource {
    http: reqwest::Client,
    base: String,
    signer: Signer,
}

impl std::fmt::Debug for AppStoreSource {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("AppStoreSource")
            .field("base", &self.base)
            .finish_non_exhaustive()
    }
}

fn failed(text: impl Into<String>) -> StoreError {
    StoreError::Call(text.into())
}

impl AppStoreSource {
    /// A client of the API at `base`, with a time limit and without redirects.
    ///
    /// # Errors
    /// A fixed message when the HTTP client cannot be built.
    pub fn new(
        base: &str,
        signer: impl Fn(i64) -> Result<String, String> + Send + Sync + 'static,
    ) -> Result<Self, String> {
        let http = reqwest::Client::builder()
            .timeout(TIMEOUT)
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|_| "App Store HTTP client setup failed".to_owned())?;
        Ok(Self {
            http,
            base: base.trim_end_matches('/').to_owned(),
            signer: Box::new(signer),
        })
    }

    async fn read(&self, external_id: &str) -> Result<String, StoreError> {
        // The id goes into the path: accept a transaction id only.
        if !(1..=32).contains(&external_id.len())
            || !external_id.bytes().all(|b| b.is_ascii_digit())
        {
            return Err(failed("the original transaction id is not valid"));
        }
        let token = (self.signer)(chrono::Utc::now().timestamp())
            .map_err(|_| failed("App Store token signing failed"))?;
        let url = format!("{}/inApps/v1/subscriptions/{external_id}", self.base);
        let mut response = self
            .http
            .get(url)
            .bearer_auth(token)
            .send()
            .await
            .map_err(|_| failed("App Store request failed"))?;
        let status = response.status();
        if status != reqwest::StatusCode::OK {
            return Err(failed(format!(
                "App Store answered with status {}",
                status.as_u16()
            )));
        }
        let mut body = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| failed("App Store answer could not be read"))?
        {
            if body.len() + chunk.len() > MAX_BODY {
                return Err(failed("App Store answer is too large"));
            }
            body.extend_from_slice(&chunk);
        }
        let statuses: Statuses =
            serde_json::from_slice(&body).map_err(|_| failed("App Store answer is not valid"))?;
        statuses
            .data
            .into_iter()
            .flat_map(|group| group.last_transactions)
            .find(|item| item.original_transaction_id == external_id)
            .map(|item| item.signed_transaction_info)
            .ok_or_else(|| failed("App Store gave no transaction for the subscription"))
    }
}

impl SignedTransactionSource for AppStoreSource {
    fn signed_transaction<'a>(
        &'a self,
        external_id: &'a str,
    ) -> StoreFuture<'a, Result<String, StoreError>> {
        Box::pin(self.read(external_id))
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used, clippy::expect_used)]

    use std::sync::{Arc, Mutex};

    use axum::{
        Router,
        http::{HeaderMap, StatusCode, Uri, header},
    };

    use super::*;

    const TOKEN: &str = "secret-test-token";

    /// Path and `Authorization` header of each request.
    type Seen = Arc<Mutex<Vec<(String, String)>>>;

    async fn server(status: StatusCode, body: String) -> (AppStoreSource, Seen) {
        let seen = Seen::default();
        let log = Arc::clone(&seen);
        let app = Router::new().fallback(move |uri: Uri, headers: HeaderMap| {
            let auth = headers
                .get(header::AUTHORIZATION)
                .and_then(|v| v.to_str().ok())
                .unwrap_or_default();
            log.lock()
                .unwrap()
                .push((uri.path().to_owned(), auth.to_owned()));
            let body = body.clone();
            async move { (status, [(header::LOCATION, "/elsewhere")], body) }
        });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let source = AppStoreSource::new(&base, |_| Ok(TOKEN.to_owned())).unwrap();
        (source, seen)
    }

    fn answer() -> String {
        serde_json::json!({"data": [
            {"lastTransactions": [
                {"originalTransactionId": "111", "signedTransactionInfo": "jws-111"}
            ]},
            {"lastTransactions": [
                {"originalTransactionId": "222", "signedTransactionInfo": "jws-222"},
                {"originalTransactionId": "333", "signedTransactionInfo": "jws-333"}
            ]}
        ]})
        .to_string()
    }

    async fn error_text(source: &AppStoreSource, id: &str) -> String {
        let error = source.signed_transaction(id).await.unwrap_err();
        let text = format!("{error} {error:?}");
        for secret in [TOKEN, "jws-", "http://", "127.0.0.1"] {
            assert!(!text.contains(secret), "{text}");
        }
        text
    }

    #[tokio::test]
    async fn gives_the_transaction_of_the_asked_subscription() {
        let (source, seen) = server(StatusCode::OK, answer()).await;
        assert_eq!(source.signed_transaction("222").await.unwrap(), "jws-222");
        assert_eq!(
            *seen.lock().unwrap(),
            [(
                "/inApps/v1/subscriptions/222".to_owned(),
                format!("Bearer {TOKEN}")
            )]
        );
        assert!(error_text(&source, "444").await.contains("no transaction"));
    }

    #[tokio::test]
    async fn refuses_a_bad_answer() {
        for (status, body, expected) in [
            (StatusCode::NOT_FOUND, answer(), "status 404"),
            (StatusCode::FOUND, answer(), "status 302"),
            (StatusCode::OK, "{\"data\":1}".to_owned(), "not valid"),
            (StatusCode::OK, " ".repeat(MAX_BODY + 1), "too large"),
        ] {
            let (source, seen) = server(status, body).await;
            let text = error_text(&source, "222").await;
            assert!(text.contains(expected), "{text}");
            assert_eq!(seen.lock().unwrap().len(), 1);
        }
    }

    #[tokio::test]
    async fn a_bad_id_sends_no_request() {
        let (source, seen) = server(StatusCode::OK, answer()).await;
        let long = "1".repeat(33);
        for id in ["", "../2", "22?a=1", "2 2", "tx-1", long.as_str()] {
            assert!(error_text(&source, id).await.contains("not valid"));
        }
        assert!(seen.lock().unwrap().is_empty());
    }
}
