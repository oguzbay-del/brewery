//! Static file service with SPA fallback, cache headers and security headers.
//! It also serves the Apple app site association file, so that the e-mail sign-in link
//! (`/auth/email?token=...`) opens the iOS app when it is installed (universal link).

use std::path::{Path, PathBuf};
use std::sync::Arc;

use axum::Router;
use axum::body::Body;
use axum::extract::State;
use axum::http::{HeaderValue, Method, Request, Response, StatusCode, header};
use axum::middleware::map_response;
use axum::routing::get;

const HSTS: &str = "max-age=31536000; includeSubDomains";
const CACHE_INDEX: &str = "no-cache";
const CACHE_ASSET: &str = "public, max-age=31536000, immutable";
const CACHE_OTHER: &str = "public, max-age=3600";
/// Path prefixes that never fall back to `index.html`. Requests for them get 404,
/// so API and internal paths are never answered with the SPA page.
const NO_FALLBACK_PREFIXES: [&str; 2] = ["/internal", "/v1"];

/// Path of the Apple app site association file (universal links).
pub const AASA_PATH: &str = "/.well-known/apple-app-site-association";

/// The iOS app that the web domain is associated with (universal links).
///
/// The app id is `<team id>.<bundle id>`. Both parts come from the environment
/// (`APPLE_TEAM_ID`, `IOS_BUNDLE_ID`). They are public values, not secrets.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppLinks {
    app_id: String,
}

impl AppLinks {
    /// Makes the value from a team id and a bundle id. Returns `None` when a value is
    /// empty or has characters that Apple does not allow.
    #[must_use]
    pub fn new(team_id: &str, bundle_id: &str) -> Option<Self> {
        let team_id = team_id.trim();
        let bundle_id = bundle_id.trim();
        let team_ok = team_id.len() == 10 && team_id.bytes().all(|b| b.is_ascii_alphanumeric());
        let bundle_ok = !bundle_id.is_empty()
            && bundle_id.len() <= 155
            && !bundle_id.starts_with('.')
            && !bundle_id.ends_with('.')
            && bundle_id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-');
        (team_ok && bundle_ok).then(|| Self {
            app_id: format!("{team_id}.{bundle_id}"),
        })
    }

    /// Reads `APPLE_TEAM_ID` and `IOS_BUNDLE_ID` with `lookup`. Missing values give `None`.
    pub fn from_lookup(lookup: impl Fn(&str) -> Option<String>) -> Option<Self> {
        Self::new(&lookup("APPLE_TEAM_ID")?, &lookup("IOS_BUNDLE_ID")?)
    }

    /// The JSON body. Only the e-mail sign-in and invitation links open the app; every other path
    /// stays on the web. `webcredentials` lets the app use the passkeys of this domain (E62). The id has only checked characters, so no JSON escaping is necessary.
    fn body(&self) -> String {
        format!(
            concat!(
                r#"{{"applinks":{{"details":[{{"appIDs":["{id}"],"components":["#,
                r#"{{"/":"/auth/email","?":{{"token":"?*"}},"comment":"E-mail sign-in link (E62)"}},"#,
                r#"{{"/":"/invite","?":{{"token":"?*"}},"comment":"Invitation link (E64)"}}"#,
                r#"]}}]}},"webcredentials":{{"apps":["{id}"]}}}}"#
            ),
            id = self.app_id
        )
    }
}

#[derive(Clone)]
struct Site {
    root: Arc<PathBuf>,
    app_links: Option<Arc<AppLinks>>,
}

/// The object store origin that the browser uploads files to (presigned `PUT`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ObjectStoreOrigin(String);

impl ObjectStoreOrigin {
    /// Takes the origin of an `http` or `https` endpoint; a path is dropped. Returns `None`
    /// for another scheme or for characters that could change the policy.
    #[must_use]
    pub fn new(endpoint: &str) -> Option<Self> {
        let (scheme, rest) = endpoint.trim().split_once("://")?;
        let host = rest.split('/').next().unwrap_or_default();
        let host_ok = !host.is_empty()
            && host
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b".-:[]".contains(&b));
        (matches!(scheme, "http" | "https") && host_ok).then(|| Self(format!("{scheme}://{host}")))
    }

    /// Reads `S3_PUBLIC_ENDPOINT`, else `S3_ENDPOINT`, as the `storage` crate does. The
    /// presigned URLs use the path style (`S3_PATH_STYLE=true`), so the host is the same.
    pub fn from_lookup(lookup: impl Fn(&str) -> Option<String>) -> Option<Self> {
        let set = |key| lookup(key).filter(|v| !v.trim().is_empty());
        Self::new(&set("S3_PUBLIC_ENDPOINT").or_else(|| set("S3_ENDPOINT"))?)
    }
}

/// The Paddle environment of the web checkout. It selects the extra hosts of the policy.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PaddleCsp {
    Sandbox,
    Live,
}

impl PaddleCsp {
    /// Reads `PADDLE_CLIENT_TOKEN` with the same checks as the api service. Without a valid
    /// token the policy stays closed to other hosts.
    pub fn from_lookup(lookup: impl Fn(&str) -> Option<String>) -> Option<Self> {
        let token = lookup("PADDLE_CLIENT_TOKEN")?;
        let token = token.trim();
        let environment = if token.starts_with("test_") {
            Self::Sandbox
        } else if token.starts_with("live_") {
            Self::Live
        } else {
            return None;
        };
        let ok = token.len() >= 8
            && token.len() <= 200
            && token
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_');
        ok.then_some(environment)
    }
}

/// The content security policy. `blob:` pictures are the previews of uploaded files.
/// With `paddle`, Paddle.js loads from the Paddle CDN and opens checkout in a frame.
fn content_security_policy(
    object_store: Option<&ObjectStoreOrigin>,
    paddle: Option<PaddleCsp>,
) -> String {
    let store = object_store.map_or_else(String::new, |o| format!(" {}", o.0));
    let Some(paddle) = paddle else {
        return format!(
            "default-src 'self'; connect-src 'self'{store}; img-src 'self' blob:; \
             frame-ancestors 'none'; base-uri 'self'; object-src 'none'"
        );
    };
    let (cdn, api, service, buy) = match paddle {
        PaddleCsp::Sandbox => (
            "https://cdn.paddle.com https://sandbox-cdn.paddle.com",
            "https://sandbox-api.paddle.com",
            "https://sandbox-checkout-service.paddle.com",
            "https://sandbox-buy.paddle.com",
        ),
        PaddleCsp::Live => (
            "https://cdn.paddle.com",
            "https://api.paddle.com",
            "https://checkout-service.paddle.com",
            "https://buy.paddle.com",
        ),
    };
    format!(
        "default-src 'self'; script-src 'self' https://cdn.paddle.com; \
         style-src 'self' 'unsafe-inline' {cdn}; \
         connect-src 'self'{store} {cdn} {api} {service}; \
         img-src 'self' blob: {cdn}; frame-src {buy}; \
         frame-ancestors 'none'; base-uri 'self'; object-src 'none'"
    )
}

/// Builds the router that serves `root`, without an app association and an object store.
pub fn router(root: impl Into<PathBuf>) -> Router {
    router_with(root, None, None, None)
}

/// Builds the router that serves `root`. With `app_links`, it also serves the Apple app
/// site association file; without it, that path is `404`. With `object_store`, the content
/// security policy lets the page send files to that origin. With `paddle`, it lets the page
/// open the Paddle checkout.
pub fn router_with(
    root: impl Into<PathBuf>,
    app_links: Option<AppLinks>,
    object_store: Option<&ObjectStoreOrigin>,
    paddle: Option<PaddleCsp>,
) -> Router {
    let csp = HeaderValue::from_str(&content_security_policy(object_store, paddle))
        // Not reached: an `ObjectStoreOrigin` has only characters that a header value allows.
        .unwrap_or(HeaderValue::from_static("default-src 'self'"));
    let site = Site {
        root: Arc::new(root.into()),
        app_links: app_links.map(Arc::new),
    };
    Router::new()
        .route(AASA_PATH, get(app_site_association))
        .fallback(serve)
        .with_state(site)
        .layer(map_response(move |mut res: Response<Body>| {
            res.headers_mut()
                .insert(header::CONTENT_SECURITY_POLICY, csp.clone());
            std::future::ready(res)
        }))
}

/// Apple reads this file without redirects, as `application/json`.
async fn app_site_association(State(site): State<Site>, method: Method) -> Response<Body> {
    let Some(links) = site.app_links else {
        return error(StatusCode::NOT_FOUND);
    };
    let body = if method == Method::HEAD {
        Vec::new()
    } else {
        links.body().into_bytes()
    };
    finish(StatusCode::OK, Some(CACHE_OTHER), "application/json", body)
}

fn content_type(path: &str) -> &'static str {
    let ext = path.rsplit_once('.').map_or("", |(_, e)| e);
    match ext.to_ascii_lowercase().as_str() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "svg" => "image/svg+xml",
        "json" => "application/json",
        "webmanifest" => "application/manifest+json",
        "png" => "image/png",
        "woff2" => "font/woff2",
        "avif" => "image/avif",
        "webp" => "image/webp",
        "ico" => "image/x-icon",
        _ => "application/octet-stream",
    }
}

fn percent_decode(s: &str) -> Option<String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let hex = std::str::from_utf8(b.get(i + 1..i + 3)?).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).ok()
}

/// Returns the safe relative path segments, or `None` when the path is unsafe.
fn safe_segments(raw: &str) -> Option<Vec<String>> {
    let decoded = percent_decode(raw)?;
    if decoded.contains('\0') || decoded.contains('\\') {
        return None;
    }
    let mut segs = Vec::new();
    for s in decoded.split('/') {
        match s {
            "" | "." => {}
            ".." => return None,
            s => segs.push(s.to_owned()),
        }
    }
    Some(segs)
}

fn finish(
    status: StatusCode,
    cache: Option<&'static str>,
    ctype: &'static str,
    body: Vec<u8>,
) -> Response<Body> {
    let mut res = Response::new(Body::from(body));
    *res.status_mut() = status;
    let h = res.headers_mut();
    h.insert(header::CONTENT_TYPE, HeaderValue::from_static(ctype));
    if let Some(c) = cache {
        h.insert(header::CACHE_CONTROL, HeaderValue::from_static(c));
    }
    h.insert(
        header::STRICT_TRANSPORT_SECURITY,
        HeaderValue::from_static(HSTS),
    );
    h.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    h.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    res
}

fn error(status: StatusCode) -> Response<Body> {
    finish(
        status,
        Some("no-store"),
        "text/plain; charset=utf-8",
        Vec::new(),
    )
}

fn read_file(root: &Path, rel: &Path) -> Option<Vec<u8>> {
    let root = root.canonicalize().ok()?;
    let full = root.join(rel).canonicalize().ok()?;
    if !full.starts_with(&root) || !full.is_file() {
        return None;
    }
    std::fs::read(full).ok()
}

/// True when `path` equals a prefix or lies below it (`/` boundary).
fn is_no_fallback(path: &str) -> bool {
    NO_FALLBACK_PREFIXES.iter().any(|p| {
        path.strip_prefix(p)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
    })
}

async fn serve(State(site): State<Site>, req: Request<Body>) -> Response<Body> {
    let root = site.root;
    let head = req.method() == Method::HEAD;
    if req.method() != Method::GET && !head {
        return error(StatusCode::METHOD_NOT_ALLOWED);
    }
    let Some(segs) = safe_segments(req.uri().path()) else {
        return error(StatusCode::BAD_REQUEST);
    };
    if is_no_fallback(req.uri().path()) {
        return error(StatusCode::NOT_FOUND);
    }
    let rel: PathBuf = segs.iter().collect();
    let root2 = Arc::clone(&root);
    let rel2 = rel.clone();
    let direct = tokio::task::spawn_blocking(move || read_file(&root2, &rel2))
        .await
        .ok()
        .flatten();

    let (name, body) = if let (Some(body), false) = (direct, segs.is_empty()) {
        (segs.join("/"), body)
    } else {
        let has_ext = segs.last().is_some_and(|l| l.contains('.'));
        if !segs.is_empty() && has_ext {
            return error(StatusCode::NOT_FOUND);
        }
        let root3 = Arc::clone(&root);
        let index = tokio::task::spawn_blocking(move || read_file(&root3, Path::new("index.html")))
            .await
            .ok()
            .flatten();
        match index {
            Some(b) => ("index.html".to_owned(), b),
            None => return error(StatusCode::NOT_FOUND),
        }
    };

    let cache = if name == "index.html" {
        CACHE_INDEX
    } else if name.starts_with("assets/") {
        CACHE_ASSET
    } else {
        CACHE_OTHER
    };
    let mut res = finish(
        StatusCode::OK,
        Some(cache),
        content_type(&name),
        if head { Vec::new() } else { body },
    );
    if head {
        res.headers_mut().remove(header::CONTENT_LENGTH);
    }
    res
}

#[cfg(test)]
mod tests {
    use super::*;
    use tower::ServiceExt;

    struct Fixture(PathBuf);

    impl Fixture {
        fn new(tag: &str) -> Self {
            let dir = std::env::temp_dir().join(format!("web-static-{tag}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&dir);
            std::fs::create_dir_all(dir.join("assets")).unwrap();
            std::fs::write(dir.join("index.html"), "<html>app</html>").unwrap();
            std::fs::write(dir.join("assets/app-abc123.js"), "x").unwrap();
            for ext in [
                "css",
                "svg",
                "json",
                "webmanifest",
                "png",
                "woff2",
                "avif",
                "webp",
                "ico",
            ] {
                std::fs::write(dir.join(format!("f.{ext}")), "x").unwrap();
            }
            Self(dir)
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    async fn get(fx: &Fixture, uri: &str) -> Response<Body> {
        router(&fx.0)
            .oneshot(Request::builder().uri(uri).body(Body::empty()).unwrap())
            .await
            .unwrap()
    }

    fn hdr<'a>(r: &'a Response<Body>, name: &str) -> &'a str {
        r.headers().get(name).map_or("", |v| v.to_str().unwrap())
    }

    #[tokio::test]
    async fn spa_fallback_serves_index() {
        let fx = Fixture::new("spa");
        for uri in ["/recipes/42", "/"] {
            let r = get(&fx, uri).await;
            assert_eq!(r.status(), StatusCode::OK);
            assert_eq!(hdr(&r, "content-type"), "text/html; charset=utf-8");
            let body = http_body_util::BodyExt::collect(r.into_body())
                .await
                .unwrap()
                .to_bytes();
            assert_eq!(&body[..], b"<html>app</html>");
        }
    }

    #[tokio::test]
    async fn api_prefixes_are_404_without_fallback() {
        let fx = Fixture::new("prefix");
        for uri in [
            "/internal/v1/workspaces/x/summary",
            "/v1/version",
            "/internal",
        ] {
            let r = get(&fx, uri).await;
            assert_eq!(r.status(), StatusCode::NOT_FOUND, "{uri}");
            assert_eq!(hdr(&r, "x-content-type-options"), "nosniff", "{uri}");
        }
    }

    #[tokio::test]
    async fn prefix_match_respects_slash_boundary() {
        let fx = Fixture::new("boundary");
        for uri in ["/internalx", "/v1x", "/recipes/42"] {
            let r = get(&fx, uri).await;
            assert_eq!(r.status(), StatusCode::OK, "{uri}");
            assert_eq!(hdr(&r, "content-type"), "text/html; charset=utf-8", "{uri}");
        }
    }

    #[tokio::test]
    async fn missing_asset_is_404() {
        let fx = Fixture::new("miss");
        assert_eq!(
            get(&fx, "/assets/missing.js").await.status(),
            StatusCode::NOT_FOUND
        );
        assert_eq!(get(&fx, "/nope.css").await.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn cache_headers() {
        let fx = Fixture::new("cache");
        assert_eq!(
            hdr(&get(&fx, "/index.html").await, "cache-control"),
            "no-cache"
        );
        assert_eq!(
            hdr(&get(&fx, "/recipes/1").await, "cache-control"),
            "no-cache"
        );
        assert_eq!(
            hdr(&get(&fx, "/assets/app-abc123.js").await, "cache-control"),
            "public, max-age=31536000, immutable"
        );
        assert_eq!(
            hdr(&get(&fx, "/f.png").await, "cache-control"),
            "public, max-age=3600"
        );
    }

    #[tokio::test]
    async fn security_headers_on_every_response() {
        let fx = Fixture::new("sec");
        for uri in [
            "/",
            "/assets/missing.js",
            "/a/../b",
            "/assets/app-abc123.js",
        ] {
            let r = get(&fx, uri).await;
            assert_eq!(
                hdr(&r, "content-security-policy"),
                "default-src 'self'; connect-src 'self'; img-src 'self' blob:; \
                 frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
                "{uri}"
            );
            assert_eq!(hdr(&r, "strict-transport-security"), HSTS, "{uri}");
            assert_eq!(hdr(&r, "x-content-type-options"), "nosniff", "{uri}");
            assert_eq!(
                hdr(&r, "referrer-policy"),
                "strict-origin-when-cross-origin",
                "{uri}"
            );
        }
    }

    #[tokio::test]
    async fn csp_lets_the_page_upload_to_the_object_store() {
        let fx = Fixture::new("csp");
        let store = ObjectStoreOrigin::new("https://files.example.com/base").unwrap();
        let r = get_with(router_with(&fx.0, None, Some(&store), None), "/").await;
        let csp = hdr(&r, "content-security-policy");
        assert!(
            csp.contains("; connect-src 'self' https://files.example.com; img-src 'self' blob:;"),
            "{csp}"
        );
    }

    #[test]
    fn object_store_origin_comes_from_the_storage_settings() {
        let origin = |public: &str, endpoint: &str| {
            ObjectStoreOrigin::from_lookup(|k| match k {
                "S3_PUBLIC_ENDPOINT" => Some(public.to_owned()),
                "S3_ENDPOINT" => Some(endpoint.to_owned()),
                _ => None,
            })
            .map(|o| o.0)
        };
        assert_eq!(
            origin("http://127.0.0.1:8333", "http://objectstore:8333").as_deref(),
            Some("http://127.0.0.1:8333")
        );
        assert_eq!(
            origin("", "https://storage.googleapis.com").as_deref(),
            Some("https://storage.googleapis.com")
        );
        for bad in [
            "",
            "files.example.com",
            "ftp://x",
            "https://",
            "https://a; script-src *",
        ] {
            assert_eq!(origin(bad, ""), None, "{bad}");
        }
    }

    #[tokio::test]
    async fn unsafe_paths_are_400() {
        let fx = Fixture::new("unsafe");
        for uri in ["/../etc/passwd", "/a/../b", "/%2e%2e/x", "/a%00b", "/a%5Cb"] {
            assert_eq!(
                get(&fx, uri).await.status(),
                StatusCode::BAD_REQUEST,
                "{uri}"
            );
        }
    }

    #[tokio::test]
    async fn content_types() {
        let fx = Fixture::new("ctype");
        let cases = [
            ("/index.html", "text/html; charset=utf-8"),
            ("/assets/app-abc123.js", "text/javascript; charset=utf-8"),
            ("/f.css", "text/css; charset=utf-8"),
            ("/f.svg", "image/svg+xml"),
            ("/f.json", "application/json"),
            ("/f.webmanifest", "application/manifest+json"),
            ("/f.png", "image/png"),
            ("/f.woff2", "font/woff2"),
            ("/f.avif", "image/avif"),
            ("/f.webp", "image/webp"),
            ("/f.ico", "image/x-icon"),
        ];
        for (uri, ct) in cases {
            let r = get(&fx, uri).await;
            assert_eq!(r.status(), StatusCode::OK, "{uri}");
            assert_eq!(hdr(&r, "content-type"), ct, "{uri}");
        }
    }

    async fn get_with(app: Router, uri: &str) -> Response<Body> {
        app.oneshot(Request::builder().uri(uri).body(Body::empty()).unwrap())
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn app_site_association_is_served_when_configured() {
        let fx = Fixture::new("aasa");
        let links = AppLinks::new("ABCDE12345", "app.demleme.Demleme").unwrap();
        let r = get_with(router_with(&fx.0, Some(links), None, None), AASA_PATH).await;
        assert_eq!(r.status(), StatusCode::OK);
        assert_eq!(hdr(&r, "content-type"), "application/json");
        assert_eq!(hdr(&r, "x-content-type-options"), "nosniff");
        let body = http_body_util::BodyExt::collect(r.into_body())
            .await
            .unwrap()
            .to_bytes();
        let text = std::str::from_utf8(&body).unwrap();
        assert_eq!(
            text,
            r#"{"applinks":{"details":[{"appIDs":["ABCDE12345.app.demleme.Demleme"],"components":[{"/":"/auth/email","?":{"token":"?*"},"comment":"E-mail sign-in link (E62)"},{"/":"/invite","?":{"token":"?*"},"comment":"Invitation link (E64)"}]}]},"webcredentials":{"apps":["ABCDE12345.app.demleme.Demleme"]}}"#
        );
    }

    #[tokio::test]
    async fn app_site_association_is_404_without_config() {
        let fx = Fixture::new("aasa-off");
        let r = get(&fx, AASA_PATH).await;
        assert_eq!(r.status(), StatusCode::NOT_FOUND);
        assert_eq!(hdr(&r, "x-content-type-options"), "nosniff");
    }

    #[test]
    fn app_links_reject_bad_values() {
        assert!(AppLinks::new("", "app.demleme.Demleme").is_none());
        assert!(AppLinks::new("ABCDE1234", "app.demleme.Demleme").is_none());
        assert!(AppLinks::new("ABCDE1234\"", "app.demleme.Demleme").is_none());
        assert!(AppLinks::new("ABCDE12345", "").is_none());
        assert!(AppLinks::new("ABCDE12345", "app\"x").is_none());
        assert!(AppLinks::new("ABCDE12345", ".app").is_none());
        assert!(AppLinks::new(" ABCDE12345 ", " app.demleme-x.Demleme ").is_some());
    }

    #[test]
    fn app_links_from_lookup_needs_both_values() {
        let only_team = |k: &str| (k == "APPLE_TEAM_ID").then(|| "ABCDE12345".to_owned());
        assert!(AppLinks::from_lookup(only_team).is_none());
        let both = |k: &str| match k {
            "APPLE_TEAM_ID" => Some("ABCDE12345".to_owned()),
            "IOS_BUNDLE_ID" => Some("app.demleme.Demleme".to_owned()),
            _ => None,
        };
        assert_eq!(
            AppLinks::from_lookup(both),
            AppLinks::new("ABCDE12345", "app.demleme.Demleme")
        );
    }

    #[tokio::test]
    async fn paddle_hosts_follow_the_client_token() {
        let csp_of = |token: &str| {
            let token = token.to_owned();
            content_security_policy(None, PaddleCsp::from_lookup(move |_| Some(token.clone())))
        };
        let closed = content_security_policy(None, None);
        assert!(!closed.contains("paddle"), "{closed}");
        assert_eq!(csp_of("pdl_sdbx_apikey_example"), closed);
        let sandbox = csp_of("test_exampletoken");
        assert!(
            sandbox.contains("frame-src https://sandbox-buy.paddle.com;"),
            "{sandbox}"
        );
        assert!(!sandbox.contains("https://buy.paddle.com"), "{sandbox}");
        let live = csp_of("live_exampletoken");
        assert!(live.contains("frame-src https://buy.paddle.com;"), "{live}");
        assert!(!live.contains("sandbox"), "{live}");
    }
}
