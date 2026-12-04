//! Redis access that never takes the API down with it (plan: Redis loss only slows things).
//!
//! The connection manager connects lazily and reconnects by itself; every call has a short
//! timeout. Callers get `None`/`Err` when Redis is unavailable and decide whether to fail
//! open (rate limit) or fall back to PostgreSQL (caches).

use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use redis::aio::{ConnectionManager, ConnectionManagerConfig};

/// Longest wait for one Redis command or connection attempt.
pub const OP_TIMEOUT: Duration = Duration::from_millis(250);

/// Environment variable with the path of a PEM file of CA certificates for `rediss://`
/// (for example the server CA of Google Memorystore). Optional.
pub const CA_FILE_ENV: &str = "REDIS_CA_PEM_FILE";

/// Builds the Redis client for `url` without connecting.
///
/// - `redis://`: plain TCP; `ca_pem` must be `None`.
/// - `rediss://`: TLS with rustls (ring). Certificate verification is always on. Without
///   `ca_pem` the system roots are trusted; with `ca_pem` only the CA certificates in it are
///   trusted (redis 1.8 replaces the root store, it does not extend it).
pub fn client(url: &str, ca_pem: Option<&[u8]>) -> redis::RedisResult<redis::Client> {
    if url.trim_start().starts_with("rediss:") {
        install_crypto_provider();
    }
    match ca_pem {
        None => redis::Client::open(url),
        Some(pem) => redis::Client::build_with_tls(
            url,
            redis::TlsCertificates {
                client_tls: None,
                root_cert: Some(pem.to_vec()),
            },
        ),
    }
}

/// Installs the `ring` crypto provider for rustls once per process. Another provider that is
/// already installed is kept; either works.
fn install_crypto_provider() {
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| {
        let _ = rustls::crypto::ring::default_provider().install_default();
    });
}

/// Handle to Redis; cloneable. Without a URL every call reports "unavailable".
#[derive(Clone)]
pub struct Redis {
    manager: Option<ConnectionManager>,
    healthy: Arc<AtomicBool>,
}

impl std::fmt::Debug for Redis {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Redis")
            .field("configured", &self.manager.is_some())
            .finish_non_exhaustive()
    }
}

impl Redis {
    /// A handle with no Redis behind it.
    #[must_use]
    pub fn disabled() -> Self {
        Self {
            manager: None,
            healthy: Arc::new(AtomicBool::new(true)),
        }
    }

    /// Prepares a lazily connecting handle. Fails only on an unparsable URL, never because the
    /// server is down. Must be called inside the Tokio runtime.
    pub fn connect_lazy(url: &str) -> redis::RedisResult<Self> {
        Self::connect_lazy_with_ca(url, None)
    }

    /// Like [`Self::connect_lazy`]; with `ca_pem_file` (the value of [`CA_FILE_ENV`]) the
    /// client trusts the CA certificates in that PEM file. See [`client`].
    pub fn connect_lazy_with_ca(url: &str, ca_pem_file: Option<&str>) -> redis::RedisResult<Self> {
        let ca_pem = ca_pem_file
            .map(|path| {
                std::fs::read(path).map_err(|e| {
                    redis::RedisError::from((
                        redis::ErrorKind::InvalidClientConfig,
                        "cannot read the Redis CA file",
                        format!("{CA_FILE_ENV}={path}: {e}"),
                    ))
                })
            })
            .transpose()?;
        let client = client(url, ca_pem.as_deref())?;
        let config = ConnectionManagerConfig::new()
            .set_connection_timeout(Some(OP_TIMEOUT))
            .set_response_timeout(Some(OP_TIMEOUT))
            .set_number_of_retries(1);
        let manager = ConnectionManager::new_lazy_with_config(client, config)?;
        Ok(Self {
            manager: Some(manager),
            healthy: Arc::new(AtomicBool::new(true)),
        })
    }

    /// Whether a Redis URL is configured.
    #[must_use]
    pub const fn is_configured(&self) -> bool {
        self.manager.is_some()
    }

    /// Runs `f` with the connection under [`OP_TIMEOUT`]. `None` when Redis is not configured,
    /// down or too slow; outages are logged once per change of state.
    pub async fn run<T, F, Fut>(&self, f: F) -> Option<T>
    where
        F: FnOnce(ConnectionManager) -> Fut,
        Fut: Future<Output = redis::RedisResult<T>>,
    {
        let manager = self.manager.clone()?;
        match tokio::time::timeout(OP_TIMEOUT, f(manager)).await {
            Ok(Ok(value)) => {
                if !self.healthy.swap(true, Ordering::Relaxed) {
                    tracing::info!("redis available again");
                }
                Some(value)
            }
            Ok(Err(e)) => {
                self.note_down(&e.to_string());
                None
            }
            Err(_) => {
                self.note_down("timeout");
                None
            }
        }
    }

    fn note_down(&self, reason: &str) {
        if self.healthy.swap(false, Ordering::Relaxed) {
            tracing::warn!(reason, "redis unavailable; continuing without it");
        }
    }

    /// Adds one to the counter `key` and sets its expiry to `ttl_secs` on the first add.
    /// `None` when Redis is unavailable.
    pub async fn incr_expire(&self, key: String, ttl_secs: u64) -> Option<i64> {
        const SCRIPT: &str = "local c = redis.call('INCR', KEYS[1]) \
            if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end \
            return c";
        self.run(|mut c| async move {
            redis::Script::new(SCRIPT)
                .key(key)
                .arg(ttl_secs)
                .invoke_async::<i64>(&mut c)
                .await
        })
        .await
    }

    /// Value of the counter `key` (0 when it does not exist). `None` when Redis is unavailable.
    pub async fn get_count(&self, key: String) -> Option<i64> {
        self.run(|mut c| async move {
            redis::cmd("GET")
                .arg(key)
                .query_async::<Option<i64>>(&mut c)
                .await
        })
        .await
        .map(Option::unwrap_or_default)
    }

    /// `PING`; `false` when unavailable or not configured.
    pub async fn ping(&self) -> bool {
        self.run(|mut c| async move { redis::cmd("PING").query_async::<String>(&mut c).await })
            .await
            .is_some()
    }
}

#[cfg(test)]
mod tests {
    use redis::ConnectionAddr;

    use super::client;

    /// Self-signed test CA; its private key was not kept.
    const TEST_CA: &[u8] = include_bytes!("../tests/fixtures/redis-test-ca.pem");

    #[test]
    fn rediss_with_ca_file_builds_a_verifying_tls_client() {
        let c = client("rediss://10.0.0.3:6378", Some(TEST_CA)).expect("a TLS client");
        match c.get_connection_info().addr() {
            ConnectionAddr::TcpTls {
                host,
                port,
                insecure,
                tls_params,
            } => {
                assert_eq!((host.as_str(), *port), ("10.0.0.3", 6378));
                assert!(!insecure, "certificate verification must stay on");
                assert!(tls_params.is_some(), "the CA must reach the client");
            }
            other => panic!("expected TcpTls, got {other:?}"),
        }
    }

    #[test]
    fn rediss_without_ca_uses_tls_with_system_roots() {
        let c = client("rediss://redis.example:6378", None).expect("a TLS client");
        assert!(matches!(
            c.get_connection_info().addr(),
            ConnectionAddr::TcpTls {
                insecure: false,
                tls_params: None,
                ..
            }
        ));
    }

    #[test]
    fn plain_url_is_unchanged() {
        let c = client("redis://127.0.0.1:6379", None).expect("a plain client");
        assert!(matches!(
            c.get_connection_info().addr(),
            ConnectionAddr::Tcp(..)
        ));
    }

    #[test]
    fn ca_with_plain_url_or_bad_pem_is_refused() {
        assert!(client("redis://127.0.0.1:6379", Some(TEST_CA)).is_err());
        assert!(client("rediss://10.0.0.3:6378", Some(b"not a pem")).is_err());
    }
}
