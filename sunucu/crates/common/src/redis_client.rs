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

use redis::{
    ConnectionAddr, ErrorKind, IntoConnectionInfo as _, RedisError, TlsCertificates,
    aio::{ConnectionManager, ConnectionManagerConfig},
};

use crate::config::secret_from_lookup;

/// Longest wait for one Redis command or connection attempt.
pub const OP_TIMEOUT: Duration = Duration::from_millis(250);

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
    /// server is down. Must be called inside the Tokio runtime. `rediss://` uses TLS and trusts
    /// the system roots; see [`Self::connect_lazy_with_ca`] for a private CA.
    pub fn connect_lazy(url: &str) -> redis::RedisResult<Self> {
        Self::connect_lazy_with_ca(url, None)
    }

    /// Like [`Self::connect_lazy`], with the CA from `REDIS_CA_CERT` or `REDIS_CA_CERT_FILE`
    /// (PEM, one or more certificates) when one of them is set.
    ///
    /// # Errors
    /// A bad `REDIS_CA_CERT*` setting, or see [`Self::connect_lazy_with_ca`].
    pub fn connect_lazy_from_lookup<F>(url: &str, lookup: F) -> Result<Self, String>
    where
        F: Fn(&str) -> Option<String>,
    {
        let ca = secret_from_lookup(lookup, "REDIS_CA_CERT", "REDIS_CA_CERT_FILE")
            .map_err(|e| e.to_string())?;
        Self::connect_lazy_with_ca(url, ca.as_deref())
            .map_err(|e| format!("invalid REDIS_URL or REDIS_CA_CERT: {e}"))
    }

    /// Like [`Self::connect_lazy`]. With `ca_pem`, TLS trusts only these CA certificates (a
    /// Memorystore instance has its own CA, and two of them during a rotation). The chain and
    /// the server name (or IP address) are always verified.
    ///
    /// # Errors
    /// An unparsable URL, a CA with no certificate, or a CA with a URL that is not `rediss://`
    /// (the traffic would go in clear text).
    pub fn connect_lazy_with_ca(url: &str, ca_pem: Option<&str>) -> redis::RedisResult<Self> {
        let info = url.into_connection_info()?;
        if matches!(info.addr(), ConnectionAddr::TcpTls { .. }) {
            // The process has two rustls providers (reqwest brings aws-lc-rs); without a default
            // rustls panics. An error means that a default is set already.
            let _ = rustls::crypto::ring::default_provider().install_default();
        }
        let client = match ca_pem {
            Some(pem) if !pem.contains("-----BEGIN CERTIFICATE-----") => {
                return Err(RedisError::from((
                    ErrorKind::InvalidClientConfig,
                    "the Redis CA has no PEM certificate",
                )));
            }
            Some(pem) => redis::Client::build_with_tls(
                info,
                TlsCertificates {
                    client_tls: None,
                    root_cert: Some(pem.as_bytes().to_vec()),
                },
            )?,
            None => redis::Client::open(info)?,
        };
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
