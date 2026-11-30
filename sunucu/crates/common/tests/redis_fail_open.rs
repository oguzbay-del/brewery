#![cfg(feature = "redis")]
#![allow(clippy::unwrap_used, clippy::expect_used)]

//! Fail-open behaviour of the Redis wrapper in `common::redis_client`.
//!
//! The tests do not need a Redis server. They show that a disabled or unreachable Redis
//! returns `None` or `false`, and not an error or a long wait.

use std::time::Duration;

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

/// Awaits `future` and fails when it needs more than [`call_limit`]. The bound uses the Tokio
/// timer, so a busy CI scheduler does not make the test flaky.
async fn within_budget<F: std::future::Future>(future: F) -> F::Output {
    tokio::time::timeout(call_limit(), future)
        .await
        .expect("the operation stayed within the fail-open budget")
}

#[test]
fn disabled_client_reports_unavailable() {
    let redis = Redis::disabled();
    assert!(
        !redis.is_configured(),
        "a disabled client is not configured"
    );

    block_on(async {
        assert!(
            redis
                .incr_expire("test:disabled".to_owned(), 60)
                .await
                .is_none()
        );
        assert!(redis.get_count("test:disabled".to_owned()).await.is_none());
        assert!(!redis.ping().await);
    });
}

#[test]
fn unreachable_server_fails_open_within_timeout() {
    block_on(async {
        let redis = Redis::connect_lazy("redis://127.0.0.1:1").expect("a parsable URL");
        assert!(
            redis.is_configured(),
            "a parsable URL configures the client"
        );

        let count = within_budget(redis.get_count("test:unreachable".to_owned())).await;
        assert!(count.is_none(), "get_count fails open within the budget");

        let hit = within_budget(redis.incr_expire("test:unreachable".to_owned(), 60)).await;
        assert!(hit.is_none(), "incr_expire fails open within the budget");

        let pong = within_budget(redis.ping()).await;
        assert!(!pong, "ping fails open within the budget");
    });
}

#[test]
fn unparsable_url_returns_error() {
    assert!(Redis::connect_lazy("this is not a URL").is_err());
}
