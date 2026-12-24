//! Paddle API client: reads one subscription of a web provider.
//!
//! The client does not trust the answer. It returns the `data` object of the asked
//! subscription only; the caller verifies it. No error text holds the key, the URL or the body.

use std::time::Duration;

use billing::{
    Source,
    apple_sync::{ReverifyRequest, StoreClient, StoreError, StoreFuture, StoreResult},
    paddle::PaddleProvider,
};

/// Base address of the production environment.
pub const PRODUCTION_BASE: &str = "https://api.paddle.com";
/// Base address of the sandbox environment.
pub const SANDBOX_BASE: &str = "https://sandbox-api.paddle.com";

const TIMEOUT: Duration = Duration::from_secs(10);
const MAX_BODY: usize = 1024 * 1024;

/// Reads a subscription from the Paddle API.
pub struct PaddleApi {
    http: reqwest::Client,
    base: String,
    key: String,
}

impl std::fmt::Debug for PaddleApi {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("PaddleApi")
            .field("base", &self.base)
            .finish_non_exhaustive()
    }
}

fn failed(text: impl Into<String>) -> StoreError {
    StoreError::Call(text.into())
}

/// Whether `id` is a subscription id that is safe in a path.
fn valid_id(id: &str) -> bool {
    id.starts_with("sub_")
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

impl PaddleApi {
    /// A client of the API at `base`, with a time limit and without redirects.
    ///
    /// # Errors
    /// A fixed message when the key is empty or the HTTP client cannot be built.
    pub fn new(base: &str, key: &str) -> Result<Self, String> {
        if key.trim().is_empty() {
            return Err("the Paddle API key is empty".to_owned());
        }
        let http = reqwest::Client::builder()
            .timeout(TIMEOUT)
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .map_err(|_| "Paddle HTTP client setup failed".to_owned())?;
        Ok(Self {
            http,
            base: base.trim_end_matches('/').to_owned(),
            key: key.to_owned(),
        })
    }

    /// The `data` object of the subscription with `external_id`.
    ///
    /// # Errors
    /// A fixed message when the id is not valid, the request fails or the answer is not valid.
    pub async fn subscription(&self, external_id: &str) -> Result<serde_json::Value, StoreError> {
        if !valid_id(external_id) {
            return Err(failed("the Paddle subscription id is not valid"));
        }
        let url = format!("{}/subscriptions/{external_id}", self.base);
        let mut response = self
            .http
            .get(url)
            .bearer_auth(&self.key)
            .header("Paddle-Version", "1")
            .send()
            .await
            .map_err(|_| failed("Paddle request failed"))?;
        let status = response.status();
        if status != reqwest::StatusCode::OK {
            return Err(failed(format!(
                "Paddle answered with status {}",
                status.as_u16()
            )));
        }
        let mut body = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| failed("Paddle answer could not be read"))?
        {
            if body.len() + chunk.len() > MAX_BODY {
                return Err(failed("Paddle answer is too large"));
            }
            body.extend_from_slice(&chunk);
        }
        let answer: serde_json::Value =
            serde_json::from_slice(&body).map_err(|_| failed("Paddle answer is not valid"))?;
        let data = answer
            .get("data")
            .filter(|data| data.is_object())
            .cloned()
            .ok_or_else(|| failed("the Paddle answer has no data object"))?;
        if data.get("id").and_then(serde_json::Value::as_str) != Some(external_id) {
            return Err(failed("the Paddle answer is for another subscription"));
        }
        Ok(data)
    }
}

/// The Paddle adapter of [`StoreClient`]: it reads the subscription, then it maps the answer in
/// the same way as a webhook. `billing::apply` compares the workspace of the answer.
#[derive(Debug)]
pub struct PaddleStoreClient {
    /// Reader of the Paddle API.
    pub api: PaddleApi,
    /// Mapper of a subscription object.
    pub provider: PaddleProvider,
}

impl StoreClient for PaddleStoreClient {
    fn reverify<'a>(&'a self, request: &'a ReverifyRequest) -> StoreFuture<'a, StoreResult> {
        Box::pin(async move {
            if request.source != Source::Web.subscription_source() {
                return Err(failed(format!(
                    "the Paddle client cannot read source {:?}",
                    request.source
                )));
            }
            // The time of the question, not of the answer: a cancel that arrives during the call
            // is newer than this state and must win.
            let asked_at = chrono::Utc::now();
            let data = self.api.subscription(&request.external_id).await?;
            self.provider
                .map_subscription(&data, asked_at)
                .map_err(|e| failed(format!("the Paddle subscription cannot be used: {e}")))
        })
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

    const KEY: &str = "secret-test-key";

    /// Path, `Authorization` and `Paddle-Version` of each request.
    type Request = (String, String, String);
    /// Every request that the server saw.
    type Seen = Arc<Mutex<Vec<Request>>>;

    async fn server(status: StatusCode, body: String) -> (PaddleApi, Seen) {
        let seen = Seen::default();
        let log = Arc::clone(&seen);
        let app = Router::new().fallback(move |uri: Uri, headers: HeaderMap| {
            let auth = headers
                .get(header::AUTHORIZATION)
                .and_then(|v| v.to_str().ok())
                .unwrap_or_default();
            let version = headers
                .get("paddle-version")
                .and_then(|v| v.to_str().ok())
                .unwrap_or_default();
            log.lock()
                .unwrap()
                .push((uri.path().to_owned(), auth.to_owned(), version.to_owned()));
            let body = body.clone();
            async move { (status, [(header::LOCATION, "/elsewhere")], body) }
        });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let api = PaddleApi::new(&base, KEY).unwrap();
        (api, seen)
    }

    fn answer(id: &str) -> String {
        serde_json::json!({
            "data": {"id": id, "status": "active", "customer_id": "ctm_1"}
        })
        .to_string()
    }

    async fn error_text(api: &PaddleApi, id: &str) -> String {
        let error = api.subscription(id).await.unwrap_err();
        let text = format!("{error} {error:?}");
        for secret in [KEY, "http://", "127.0.0.1", "/subscriptions/"] {
            assert!(!text.contains(secret), "{text}");
        }
        text
    }

    #[tokio::test]
    async fn gives_the_subscription_of_the_asked_id() {
        let (api, seen) = server(StatusCode::OK, answer("sub_222")).await;
        let data = api.subscription("sub_222").await.unwrap();
        assert_eq!(data["id"], "sub_222");
        assert_eq!(data["status"], "active");
        assert_eq!(
            *seen.lock().unwrap(),
            [(
                "/subscriptions/sub_222".to_owned(),
                format!("Bearer {KEY}"),
                "1".to_owned()
            )]
        );
    }

    #[tokio::test]
    async fn refuses_an_answer_for_another_subscription() {
        let (api, seen) = server(StatusCode::OK, answer("sub_333")).await;
        let text = error_text(&api, "sub_222").await;
        assert!(text.contains("another subscription"), "{text}");
        assert!(!text.contains("ctm_1"), "{text}");
        assert_eq!(seen.lock().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn refuses_a_bad_answer() {
        for (status, body, expected) in [
            (StatusCode::NOT_FOUND, answer("sub_222"), "status 404"),
            (StatusCode::FOUND, answer("sub_222"), "status 302"),
            (StatusCode::OK, "{\"data\":1}".to_owned(), "no data object"),
            (StatusCode::OK, "not json".to_owned(), "not valid"),
            (StatusCode::OK, " ".repeat(MAX_BODY + 1), "too large"),
        ] {
            let (api, seen) = server(status, body).await;
            let text = error_text(&api, "sub_222").await;
            assert!(text.contains(expected), "{text}");
            assert_eq!(seen.lock().unwrap().len(), 1);
        }
    }

    #[tokio::test]
    async fn a_bad_id_sends_no_request() {
        let (api, seen) = server(StatusCode::OK, answer("sub_222")).await;
        let long = format!("sub_{}", "1".repeat(61));
        for id in [
            "",
            "222",
            "sub_22?x=1",
            "sub_22/../1",
            "sub_ABC",
            "sub_22-1",
            "sub_22 1",
            "../sub_22",
            long.as_str(),
        ] {
            assert!(error_text(&api, id).await.contains("not valid"), "{id}");
        }
        assert!(seen.lock().unwrap().is_empty());
    }

    #[test]
    fn an_empty_key_is_an_error() {
        for key in ["", "   "] {
            let error = PaddleApi::new(PRODUCTION_BASE, key).unwrap_err();
            assert!(error.contains("key"), "{error}");
        }
    }

    #[test]
    fn the_base_has_no_slash_at_the_end() {
        let api = PaddleApi::new(&format!("{PRODUCTION_BASE}/"), KEY).unwrap();
        assert_eq!(api.base, PRODUCTION_BASE);
        let sandbox = PaddleApi::new(SANDBOX_BASE, KEY).unwrap();
        assert_eq!(sandbox.base, SANDBOX_BASE);
    }

    #[test]
    fn no_debug_text_has_the_key() {
        let api = PaddleApi::new(PRODUCTION_BASE, KEY).unwrap();
        let text = format!("{api:?}");
        assert!(!text.contains(KEY), "{text}");
        assert!(text.contains("api.paddle.com"), "{text}");
    }

    #[tokio::test]
    async fn the_store_client_maps_the_answer() {
        let workspace_id = uuid::Uuid::now_v7();
        let body = serde_json::json!({"data": {
            "id": "sub_222",
            "status": "active",
            "customer_id": "ctm_1",
            "custom_data": {"workspace_id": workspace_id},
            "items": [{"price": {"id": "pri_home"}, "quantity": 1}],
            "current_billing_period": {"ends_at": "2027-01-31T00:00:00Z"}
        }})
        .to_string();
        let answered_at = Arc::new(Mutex::new(None));
        let log = Arc::clone(&answered_at);
        let app = Router::new().fallback(move || {
            log.lock().unwrap().get_or_insert_with(chrono::Utc::now);
            let body = body.clone();
            async move { body }
        });
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
        let api = PaddleApi::new(&base, KEY).unwrap();
        let provider = |price: &'static str| {
            PaddleProvider::for_api(|name| (name == "PADDLE_PRICE_HOME").then(|| price.to_owned()))
                .unwrap()
                .unwrap()
        };
        let mut client = PaddleStoreClient {
            api,
            provider: provider("pri_home"),
        };
        let mut request = ReverifyRequest {
            workspace_id,
            source: "web".to_owned(),
            external_id: "sub_222".to_owned(),
        };
        let update = client.reverify(&request).await.unwrap();
        assert!(update.occurred_at <= answered_at.lock().unwrap().unwrap());
        assert_eq!(update.kind, billing::UpdateKind::Active);
        assert_eq!(update.workspace_id, Some(workspace_id));
        assert_eq!(update.external_id, "sub_222");

        client.provider = provider("pri_other");
        let error = client.reverify(&request).await.unwrap_err().to_string();
        assert!(error.contains("unknown Paddle price id"), "{error}");
        request.source = "app_store".to_owned();
        let error = client.reverify(&request).await.unwrap_err().to_string();
        assert!(error.contains("cannot read source"), "{error}");
    }
}
