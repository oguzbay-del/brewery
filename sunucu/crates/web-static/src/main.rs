//! Static file server for the built web app.
//! Environment: `WEB_ROOT` (default `/srv/web`), `WEB_PORT` (default `8080`).
//! `APPLE_TEAM_ID` and `IOS_BUNDLE_ID` turn on the Apple app site association file
//! (universal link for the e-mail sign-in link). Without them that path is `404`.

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
    let app = web_static::router_with_app_links(root, app_links);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(addr).await?;
    tracing::info!(%addr, "web-static listening");
    axum::serve(listener, app).await?;
    Ok(())
}
