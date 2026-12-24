#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

use axum::body::Body;
use axum::extract::State;
use axum::http::{Request, StatusCode};
use axum::response::{IntoResponse, Response};
use serde_json::Value;
use support::github::{Auth, GitHub, GitHubError};
use tokio::net::TcpListener;

const TOKEN: &str = "test-token-never-in-an-error";
const BOT_LOGIN: &str = "demleme-support[bot]";
const REPOSITORY: &str = "owner/name";

/// One request that the fake server received.
#[derive(Clone)]
struct Recorded {
    method: String,
    path: String,
    body: Value,
}

/// A scripted answer of the fake server.
type Reply = (StatusCode, Value);

/// The state that the fake server shares with the test.
struct Capture {
    requests: Mutex<Vec<Recorded>>,
    replies: Mutex<VecDeque<Reply>>,
}

impl Capture {
    fn new(replies: Vec<Reply>) -> Self {
        Self {
            requests: Mutex::new(Vec::new()),
            replies: Mutex::new(replies.into()),
        }
    }

    fn next_reply(&self) -> Reply {
        let fallback = (StatusCode::OK, Value::Null);
        let queued = self.replies.lock().unwrap().pop_front();
        queued.unwrap_or(fallback)
    }

    fn recorded(&self) -> Vec<Recorded> {
        self.requests.lock().unwrap().clone()
    }
}

async fn handle(State(capture): State<Arc<Capture>>, request: Request<Body>) -> Response {
    let method = request.method().as_str().to_owned();
    let path = request.uri().path().to_owned();
    let body = request.into_body();
    let bytes = axum::body::to_bytes(body, usize::MAX)
        .await
        .unwrap_or_default();
    let payload = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    let record = Recorded {
        method,
        path,
        body: payload,
    };
    capture.requests.lock().unwrap().push(record);
    let (status, value) = capture.next_reply();
    (status, axum::Json(value)).into_response()
}

async fn start(replies: Vec<Reply>) -> (String, Arc<Capture>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let capture = Arc::new(Capture::new(replies));
    let router = axum::Router::new().fallback(handle);
    let app = router.with_state(Arc::clone(&capture));
    tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    (format!("http://{addr}"), capture)
}

fn client(url: &str) -> GitHub {
    GitHub::new(url, REPOSITORY, Auth::Token(TOKEN.to_owned()), BOT_LOGIN)
}

#[tokio::test]
async fn create_issue_sends_the_title_and_the_body() {
    let reply = (StatusCode::OK, serde_json::json!({"number": 42}));
    let (url, capture) = start(vec![reply]).await;
    let number = client(&url)
        .create_issue("Cannot save a recipe", "The save button does nothing", &[])
        .await
        .unwrap();
    assert_eq!(number, 42);
    let sent = capture.recorded();
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0].method, "POST");
    assert_eq!(sent[0].path, "/repos/owner/name/issues");
    assert_eq!(sent[0].body["title"], "Cannot save a recipe");
    assert_eq!(sent[0].body["body"], "The save button does nothing");
}

#[tokio::test]
async fn add_comment_returns_the_id() {
    let reply = (StatusCode::OK, serde_json::json!({"id": 7}));
    let (url, capture) = start(vec![reply]).await;
    let id = client(&url)
        .add_comment(42, "Thank you for the report")
        .await
        .unwrap();
    assert_eq!(id, 7);
    let sent = capture.recorded();
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0].method, "POST");
    assert_eq!(sent[0].path, "/repos/owner/name/issues/42/comments");
    assert_eq!(sent[0].body["body"], "Thank you for the report");
}

#[tokio::test]
async fn a_server_error_is_an_unavailable_error() {
    let reply = (
        StatusCode::INTERNAL_SERVER_ERROR,
        serde_json::json!({"message": "boom"}),
    );
    let (url, _capture) = start(vec![reply]).await;
    let error = client(&url)
        .create_issue("Cannot save a recipe", "The save button does nothing", &[])
        .await
        .unwrap_err();
    assert!(matches!(&error, GitHubError::Unavailable { .. }), "{error}");
    let text = error.to_string();
    assert!(!text.contains(TOKEN), "{text}");
}
