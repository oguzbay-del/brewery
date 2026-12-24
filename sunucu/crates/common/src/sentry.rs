//! Sentry error reporting (feature `sentry`, ADR-0010).
//!
//! Sentry is off when `SENTRY_DSN` is not set. Every event passes through [`scrub`], which
//! removes tokens and personal data before the event leaves the process.

use sentry::protocol::{Context, Event, Request, Value};
use sentry::{ClientInitGuard, ClientOptions};
use sentry_tracing::{BreadcrumbLayer, ErrorLayer};
use tracing::Subscriber;
use tracing_subscriber::filter::{LevelFilter, filter_fn};
use tracing_subscriber::layer::Layer;
use tracing_subscriber::registry::LookupSpan;

use crate::config::secret_from_lookup;

/// Environment variable with the Sentry DSN.
pub const ENV_DSN: &str = "SENTRY_DSN";
/// Environment variable with the path of a file that holds the Sentry DSN.
pub const ENV_DSN_FILE: &str = "SENTRY_DSN_FILE";
/// Environment variable with the deployment environment name.
pub const ENV_ENVIRONMENT: &str = "SENTRY_ENVIRONMENT";

/// Replacement for each removed value.
pub const FILTERED: &str = "[Filtered]";

const SECRET_HEADERS: &[&str] = &[
    "authorization",
    "cookie",
    "set-cookie",
    "proxy-authorization",
    "x-api-key",
    "idempotency-key",
    "paddle-signature",
    "x-hub-signature-256",
];
const HEADER_FRAGMENTS: &[&str] = &["token", "secret", "key"];
const QUERY_FRAGMENTS: &[&str] = &["token", "secret", "key", "code", "password", "signature"];

/// Starts Sentry. Returns `None` when no DSN is set or when the DSN is not valid.
///
/// Keep the returned guard alive for the life of the process. It flushes events on drop.
#[must_use]
pub fn init(service_name: &str, release: &str) -> Option<ClientInitGuard> {
    init_with(
        |name| std::env::var(name).ok(),
        service_name,
        release,
        ClientOptions::default(),
    )
}

/// Like [`init`], with an explicit environment lookup and base options (a test replaces the
/// transport with them).
pub fn init_with<F>(
    lookup: F,
    service_name: &str,
    release: &str,
    base: ClientOptions,
) -> Option<ClientInitGuard>
where
    F: Fn(&str) -> Option<String>,
{
    let dsn = match secret_from_lookup(&lookup, ENV_DSN, ENV_DSN_FILE) {
        Ok(Some(dsn)) => dsn,
        Ok(None) => {
            tracing::info!("sentry disabled: {ENV_DSN} is not set");
            return None;
        }
        Err(e) => {
            tracing::error!(error = %e, "sentry disabled: cannot read the DSN");
            return None;
        }
    };
    let Ok(dsn) = dsn.parse::<sentry::types::Dsn>() else {
        tracing::error!("sentry disabled: {ENV_DSN} is not a valid DSN");
        return None;
    };
    let environment = lookup(ENV_ENVIRONMENT)
        .map(|v| v.trim().to_owned())
        .filter(|v| !v.is_empty())
        .unwrap_or_else(|| "local".to_owned());
    let mut options = base
        .sample_rate(1.0)
        .traces_sample_rate(0.0)
        .attach_stacktrace(true)
        .send_default_pii(false)
        .server_name("")
        .release(release.to_owned())
        .environment(environment)
        .before_send(scrub);
    options.dsn = Some(dsn);
    let guard = sentry::init(options);
    let service = service_name.to_owned();
    sentry::configure_scope(|scope| scope.set_tag("service", service));
    Some(guard)
}

/// Tracing layer: only `ERROR` events create Sentry events; `WARN` becomes a breadcrumb;
/// `INFO` and lower are not sent.
#[must_use]
pub fn layer<S>() -> impl Layer<S> + Send + Sync
where
    S: Subscriber + for<'a> LookupSpan<'a>,
{
    let errors = ErrorLayer::new().with_filter(LevelFilter::ERROR);
    let crumbs = BreadcrumbLayer::new().with_filter(filter_fn(|metadata| {
        *metadata.level() == tracing::Level::WARN
    }));
    errors.and_then(crumbs)
}

fn contains_any(name: &str, fragments: &[&str]) -> bool {
    let lower = name.to_ascii_lowercase();
    fragments.iter().any(|f| lower.contains(f))
}

fn is_secret_header(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    SECRET_HEADERS.contains(&lower.as_str()) || contains_any(&lower, HEADER_FRAGMENTS)
}

/// Replaces the value of each sensitive query parameter in `text`. Works on a full URL, on a
/// bare query string and on a message. Text without `=` stays as it is.
fn scrub_text(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(eq) = rest.find('=') {
        let (head, tail) = rest.split_at(eq);
        // The parameter name is the run of name characters just before `=`.
        let name_start = head
            .trim_end_matches(|c: char| c.is_ascii_alphanumeric() || "_-.".contains(c))
            .len();
        let name = &head[name_start..];
        out.push_str(head);
        out.push('=');
        // For another name, go on just after `=`: the value can hold a URL with a secret.
        rest = &tail[1..];
        if !name.is_empty() && contains_any(name, QUERY_FRAGMENTS) {
            // Spaces and a quote can stand before the value.
            let value = rest.trim_start_matches([' ', '"', '\'']);
            let before = &rest[..rest.len() - value.len()];
            let end = match before.chars().last() {
                Some(quote @ ('"' | '\'')) => value.find(quote),
                _ => value.find(['&', '#', ' ', '"', '\'', '\n']),
            };
            out.push_str(before);
            out.push_str(FILTERED);
            rest = &value[end.unwrap_or(value.len())..];
        }
    }
    out.push_str(rest);
    out
}

/// Replaces each e-mail address in `text`.
fn mask_emails(text: &str) -> String {
    let local = |c: char| c.is_alphanumeric() || "._%+-".contains(c);
    let domain = |c: char| c.is_alphanumeric() || c == '.' || c == '-';
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(at) = rest.find('@') {
        let head = &rest[..at];
        let start = head.trim_end_matches(local).len();
        let tail = &rest[at + 1..];
        let run = tail.find(|c: char| !domain(c)).unwrap_or(tail.len());
        // A full stop after the address ends the sentence.
        let end = tail[..run].trim_end_matches('.').len();
        if start < head.len() && tail[..end].contains('.') {
            out.push_str(&head[..start]);
            out.push_str(FILTERED);
        } else {
            out.push_str(head);
            out.push('@');
            out.push_str(&tail[..end]);
        }
        rest = &tail[end..];
    }
    out.push_str(rest);
    out
}

/// Removes sensitive query parameters and e-mail addresses from free text.
fn clean_text(text: &str) -> String {
    mask_emails(&scrub_text(text))
}

/// Field names that hold `code` but no secret.
const PLAIN_CODE_FIELDS: &[&str] = &["status_code", "error_code"];

/// Whether a field with this name holds a secret.
fn is_secret_field(name: &str) -> bool {
    contains_any(name, QUERY_FRAGMENTS)
        && !PLAIN_CODE_FIELDS
            .iter()
            .any(|f| name.eq_ignore_ascii_case(f))
}

/// Cleans one named value, also inside lists and objects.
fn scrub_value(key: &str, value: &mut Value) {
    if is_secret_field(key) {
        *value = FILTERED.into();
        return;
    }
    match value {
        Value::String(text) => *text = clean_text(text),
        Value::Array(items) => {
            for item in items {
                scrub_value(key, item);
            }
        }
        Value::Object(map) => {
            for (name, item) in map {
                scrub_value(name, item);
            }
        }
        _ => {}
    }
}

fn scrub_request(request: &mut Request) {
    request.data = None;
    request.cookies = None;
    request.env.clear();
    if let Some(query) = request.query_string.take() {
        request.query_string = Some(clean_text(&query));
    }
    for (name, value) in &mut request.headers {
        if is_secret_header(name) {
            FILTERED.clone_into(value);
        }
    }
    if let Some(url) = request.url.take() {
        // Never fall back to the raw URL: a URL that does not parse after cleaning is dropped.
        request.url = clean_text(url.as_str()).parse().ok();
    }
}

/// The `before_send` filter: removes tokens and personal data from an event.
///
/// It keeps the message, the exception, the stack trace, the tags and the trace id, with
/// secrets and e-mail addresses cut out of free text. The fields of a `tracing` event arrive in
/// `contexts`. It never drops an event; the return type fits the Sentry `before_send` hook.
#[must_use]
pub fn scrub(mut event: Event<'static>) -> Option<Event<'static>> {
    if let Some(request) = event.request.as_mut() {
        scrub_request(request);
    }
    if let Some(user) = event.user.as_mut() {
        user.email = None;
        user.username = None;
        user.ip_address = None;
    }
    if let Some(message) = event.message.take() {
        event.message = Some(clean_text(&message));
    }
    if let Some(entry) = event.logentry.as_mut() {
        entry.message = clean_text(&entry.message);
        for param in &mut entry.params {
            scrub_value("", param);
        }
    }
    for exception in &mut event.exception.values {
        if let Some(value) = exception.value.take() {
            exception.value = Some(clean_text(&value));
        }
    }
    for value in event.tags.values_mut() {
        *value = clean_text(value);
    }
    for context in event.contexts.values_mut() {
        if let Context::Other(map) = context {
            for (key, value) in map {
                scrub_value(key, value);
            }
        }
    }
    event
        .extra
        .retain(|key, _| !contains_any(key, QUERY_FRAGMENTS));
    for (key, value) in &mut event.extra {
        scrub_value(key, value);
    }
    for crumb in &mut event.breadcrumbs.values {
        if let Some(message) = crumb.message.take() {
            crumb.message = Some(clean_text(&message));
        }
        for (key, value) in &mut crumb.data {
            scrub_value(key, value);
        }
    }
    Some(event)
}
#[cfg(test)]
mod tests {
    use super::{FILTERED, is_secret_field, is_secret_header, mask_emails};

    #[allow(clippy::unwrap_used)]
    #[test]
    fn mask_emails_single_address() {
        let result = mask_emails("user@example.com logged in");
        assert_eq!(result, format!("{FILTERED} logged in"));
    }

    #[allow(clippy::unwrap_used)]
    #[test]
    fn mask_emails_two_addresses() {
        let result = mask_emails("a@alpha.example.com and b@beta.example.com done");
        assert_eq!(result, format!("{FILTERED} and {FILTERED} done"));
    }

    #[allow(clippy::unwrap_used)]
    #[test]
    fn mask_emails_at_without_address() {
        let result = mask_emails("hello @ world");
        assert_eq!(result, "hello @ world");
    }

    #[allow(clippy::unwrap_used)]
    #[test]
    fn is_secret_header_upper_case() {
        assert!(is_secret_header("AUTHORIZATION"));
    }

    #[allow(clippy::unwrap_used)]
    #[test]
    fn is_secret_header_not_secret() {
        assert!(!is_secret_header("content-type"));
    }

    #[allow(clippy::unwrap_used)]
    #[test]
    fn is_secret_field_secret() {
        assert!(is_secret_field("password"));
    }

    #[allow(clippy::unwrap_used)]
    #[test]
    fn is_secret_field_normal() {
        assert!(!is_secret_field("username"));
    }
}
