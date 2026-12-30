//! Static file server for the built web app.
//! Environment: `WEB_ROOT` (default `/srv/web`), `WEB_PORT` (default `8080`).
//! `APPLE_TEAM_ID` and `IOS_BUNDLE_ID` turn on the Apple app site association file
//! (universal link for the e-mail sign-in link). Without them that path is `404`.
//! `S3_PUBLIC_ENDPOINT` (else `S3_ENDPOINT`) is the object store that the content security
//! policy lets the page upload files to. Without them the page cannot upload files.
//! A valid `PADDLE_CLIENT_TOKEN` adds the Paddle checkout hosts to the policy.

use std::net::SocketAddr;
use std::path::PathBuf;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt().init();
    let root = PathBuf::from(std::env::var("WEB_ROOT").unwrap_or_else(|_| "/srv/web".into()));
    let port: u16 = std::env::var("WEB_PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8080);
    let app_links = web_static::AppLinks::from_lookup(|k| std::env::var(k).ok());
    if app_links.is_none() {
        tracing::info!(
            "apple-app-site-association off: APPLE_TEAM_ID or IOS_BUNDLE_ID unset or invalid"
        );
    }
    let object_store = web_static::ObjectStoreOrigin::from_lookup(|k| std::env::var(k).ok());
    if object_store.is_none() {
        tracing::info!("file uploads off: S3_PUBLIC_ENDPOINT and S3_ENDPOINT unset or invalid");
    }
    let paddle = web_static::PaddleCsp::from_lookup(|k| std::env::var(k).ok());
    let app = web_static::router_with(root, app_links, object_store.as_ref(), paddle);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(addr).await?;
    tracing::info!(%addr, "web-static listening");
    axum::serve(listener, app).await?;
    Ok(())
}
