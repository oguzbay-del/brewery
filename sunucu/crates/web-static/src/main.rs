//! Static file server for the built web app.
//! Environment: `WEB_ROOT` (default `/srv/web`), `WEB_PORT` (default `8080`).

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
    let app = web_static::router(root);
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(addr).await?;
    tracing::info!(%addr, "web-static listening");
    axum::serve(listener, app).await?;
    Ok(())
}
