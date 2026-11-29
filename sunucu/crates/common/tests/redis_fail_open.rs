#![cfg(feature = "redis")]

//! Fail-open behaviour of the Redis wrapper in `common::redis_client`.
//!
//! The tests do not need a Redis server. They show that a disabled or unreachable Redis
//! returns `None` or `false`, and not an error or a long wait.

use std::time::{Duration, Instant};

use common::redis_client::{OP_TIMEOUT, Redis};

/// Upper bound for one call: the operation timeout plus a grace for the scheduler.
fn call_limit() -> Duration {
    OP_TIMEOUT + Duration::from_millis(750)
}

/// Runs `future` on a current-thread runtime. The wrapper timeout needs the time driver and the
/// connection manager needs the IO driver, so the runtime enables all drivers.
fn block_on<F: std::future::Future>(future: F) -> F::Output {
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("build the current-thread runtime");
    runtime.block_on(future)
}

#[test]
fn disabled_client_reports_unavailable() {
    let redis = Redis::disabled();
    assert!(!redis.is_configured(), "a disabled client is not configured");

    block_on(async {
        assert!(redis.incr_expire("test:disabled".to_owned(), 60).await.is_none());
        assert!(redis.get_count("test:disabled".to_owned()).await.is_none());
        assert!(!redis.ping().await);
    });
}

#[test]
fn unreachable_server_fails_open_within_timeout() {
    block_on(async {
        let redis = Redis::connect_lazy("redis://127.0.0.1:1").expect("a parsable URL");
        assert!(redis.is_configured(), "a parsable URL configures the client");

        let start = Instant::now();
        assert!(redis.get_count("test:unreachable".to_owned()).await.is_none());
        assert!(start.elapsed() < call_limit(), "get_count waited too long");

        let start = Instant::now();
        assert!(redis.incr_expire("test:unreachable".to_owned(), 60).await.is_none());
        assert!(start.elapsed() < call_limit(), "incr_expire waited too long");

        let start = Instant::now();
        assert!(!redis.ping().await);
        assert!(start.elapsed() < call_limit(), "ping waited too long");
    });
}

#[test]
fn unparsable_url_returns_error() {
    assert!(Redis::connect_lazy("this is not a URL").is_err());
}
