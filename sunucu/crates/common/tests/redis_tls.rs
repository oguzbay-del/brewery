#![cfg(feature = "redis")]
#![allow(clippy::unwrap_used, clippy::expect_used)]

//! TLS of the Redis wrapper (`rediss://`, Memorystore `SERVER_AUTHENTICATION`).
//!
//! A small in-process TLS server answers `PONG` to `PING` and `OK` to every other command, so
//! the tests need no Redis server.

use std::{net::Ipv4Addr, sync::Arc, time::Duration};

use common::redis_client::Redis;
use rcgen::{BasicConstraints, CertificateParams, CertifiedIssuer, IsCa, KeyPair, SanType};
use tokio::io::{AsyncReadExt as _, AsyncWriteExt as _};
use tokio_rustls::{TlsAcceptor, rustls};

type Ca = CertifiedIssuer<'static, KeyPair>;

fn ca() -> Ca {
    let mut params = CertificateParams::new(Vec::new()).unwrap();
    params.is_ca = IsCa::Ca(BasicConstraints::Unconstrained);
    CertifiedIssuer::self_signed(params, KeyPair::generate().unwrap()).unwrap()
}

/// Starts the server with a certificate for `san`, signed by `ca`, and gives its URL.
async fn serve(ca: &Ca, san: SanType) -> String {
    let key = KeyPair::generate().unwrap();
    let mut params = CertificateParams::new(Vec::new()).unwrap();
    params.subject_alt_names = vec![san];
    let cert = params.signed_by(&key, ca).unwrap();
    let config = rustls::ServerConfig::builder_with_provider(Arc::new(
        rustls::crypto::ring::default_provider(),
    ))
    .with_safe_default_protocol_versions()
    .unwrap()
    .with_no_client_auth()
    .with_single_cert(
        vec![cert.der().clone()],
        rustls::pki_types::PrivatePkcs8KeyDer::from(key.serialize_der()).into(),
    )
    .unwrap();
    let acceptor = TlsAcceptor::from(Arc::new(config));
    let listener = tokio::net::TcpListener::bind((Ipv4Addr::LOCALHOST, 0))
        .await
        .unwrap();
    let port = listener.local_addr().unwrap().port();
    tokio::spawn(async move {
        while let Ok((socket, _)) = listener.accept().await {
            let acceptor = acceptor.clone();
            tokio::spawn(async move {
                let Ok(mut tls) = acceptor.accept(socket).await else {
                    return;
                };
                let mut buffer = vec![0; 4096];
                while let Ok(n @ 1..) = tls.read(&mut buffer).await {
                    let text = String::from_utf8_lossy(&buffer[..n]).into_owned();
                    let mut reply = String::new();
                    // A command starts with `*<count>` and its name is on the third line.
                    for command in text.split('*').skip(1) {
                        let ping = command.lines().nth(2) == Some("PING");
                        reply.push_str(if ping { "+PONG\r\n" } else { "+OK\r\n" });
                    }
                    if tls.write_all(reply.as_bytes()).await.is_err() || tls.flush().await.is_err()
                    {
                        return;
                    }
                }
            });
        }
    });
    format!("rediss://:auth@127.0.0.1:{port}/0")
}

const LOCALHOST: SanType = SanType::IpAddress(std::net::IpAddr::V4(Ipv4Addr::LOCALHOST));

/// `ping` with retries: a busy CI machine can miss the short operation timeout.
async fn answers(redis: &Redis) -> bool {
    for _ in 0..20 {
        if redis.ping().await {
            return true;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    false
}

#[tokio::test]
async fn trusts_the_configured_ca() {
    let ca = ca();
    let url = serve(&ca, LOCALHOST).await;
    let redis = Redis::connect_lazy_with_ca(&url, Some(&ca.pem())).unwrap();
    assert!(answers(&redis).await);
}

#[tokio::test]
async fn accepts_two_cas_in_one_setting() {
    // A rotation gives two CAs; the order is not important.
    let (old, new) = (ca(), ca());
    let url = serve(&new, LOCALHOST).await;
    let bundle = format!("{}\n{}", old.pem(), new.pem());
    let redis = Redis::connect_lazy_from_lookup(&url, |name| {
        (name == "REDIS_CA_CERT").then(|| bundle.clone())
    })
    .unwrap();
    assert!(answers(&redis).await);
}

#[tokio::test]
async fn refuses_another_ca_and_another_address() {
    let (ours, other) = (ca(), ca());
    let url = serve(&ours, LOCALHOST).await;
    // Control: the server answers a client that trusts its CA.
    assert!(answers(&Redis::connect_lazy_with_ca(&url, Some(&ours.pem())).unwrap()).await);
    let wrong_ca = Redis::connect_lazy_with_ca(&url, Some(&other.pem())).unwrap();
    assert!(!wrong_ca.ping().await);
    let no_ca = Redis::connect_lazy(&url).unwrap();
    assert!(!no_ca.ping().await);

    let url = serve(&ours, SanType::IpAddress(Ipv4Addr::new(10, 0, 0, 9).into())).await;
    let wrong_address = Redis::connect_lazy_with_ca(&url, Some(&ours.pem())).unwrap();
    assert!(!wrong_address.ping().await);
}

#[tokio::test]
async fn bad_tls_settings_are_errors() {
    let pem = ca().pem();
    // A CA with a clear-text URL is a mistake, not a silent downgrade.
    assert!(Redis::connect_lazy_with_ca("redis://127.0.0.1:1", Some(&pem)).is_err());
    assert!(Redis::connect_lazy_with_ca("rediss://127.0.0.1:1", Some("not a PEM")).is_err());
    let missing = |name: &str| (name == "REDIS_CA_CERT_FILE").then(|| "/no/such/file".to_owned());
    assert!(Redis::connect_lazy_from_lookup("rediss://127.0.0.1:1", missing).is_err());
}
