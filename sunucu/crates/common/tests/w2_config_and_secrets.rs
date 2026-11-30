#![allow(clippy::unwrap_used, clippy::expect_used)]
//! Integration tests for `ServiceConfig` and secret lookup edge cases (W2-RS-03).

use std::sync::atomic::{AtomicUsize, Ordering};

use common::Error;
use common::config::{ENV_PORT, ENV_SERVICE_NAME, ServiceConfig, secret_from_lookup};

static TEMP_COUNTER: AtomicUsize = AtomicUsize::new(0);

fn write_temp_file(contents: &str) -> std::path::PathBuf {
    let pid = std::process::id();
    let counter = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let name = format!("gristora-w2-config-{pid}-{counter}.txt");
    let path = std::env::temp_dir().join(name);
    std::fs::write(&path, contents).unwrap();
    path
}

#[test]
fn service_name_with_only_spaces_uses_default() {
    let lookup = |name: &str| (name == ENV_SERVICE_NAME).then(|| "   ".to_owned());
    let cfg = ServiceConfig::from_lookup(lookup, "api", 8080).unwrap();
    assert_eq!(cfg.service_name, "api");
    assert_eq!(cfg.port, 8080);
}

#[test]
fn port_is_trimmed() {
    let lookup = |name: &str| (name == ENV_PORT).then(|| " 8081 ".to_owned());
    let cfg = ServiceConfig::from_lookup(lookup, "api", 8080).unwrap();
    assert_eq!(cfg.port, 8081);
}

#[test]
fn whitespace_only_port_uses_default() {
    let lookup = |name: &str| (name == ENV_PORT).then(|| "   ".to_owned());
    let cfg = ServiceConfig::from_lookup(lookup, "api", 8080).unwrap();
    assert_eq!(cfg.port, 8080);
}

#[test]
fn invalid_port_values_are_errors() {
    for raw in ["65536", "-1", "80.5"] {
        let lookup = move |name: &str| (name == ENV_PORT).then(|| raw.to_owned());
        let err = ServiceConfig::from_lookup(lookup, "api", 8080).unwrap_err();
        let is_invalid = matches!(err, Error::InvalidEnv { name: ENV_PORT, .. });
        assert!(is_invalid, "port {raw:?} must give InvalidEnv");
    }
}

#[test]
fn zero_port_is_accepted() {
    let lookup = |name: &str| (name == ENV_PORT).then(|| "0".to_owned());
    let cfg = ServiceConfig::from_lookup(lookup, "api", 8080).unwrap();
    assert_eq!(cfg.port, 0);
}

#[test]
fn whitespace_only_secret_counts_as_unset() {
    let lookup = |name: &str| (name == "SECRET").then(|| "   ".to_owned());
    let value = secret_from_lookup(lookup, "SECRET", "SECRET_FILE").unwrap();
    assert!(value.is_none());
}

#[test]
fn secret_value_is_trimmed() {
    let lookup = |name: &str| (name == "SECRET").then(|| "  value \n".to_owned());
    let value = secret_from_lookup(lookup, "SECRET", "SECRET_FILE").unwrap();
    assert_eq!(value.as_deref(), Some("value"));
}

#[test]
fn secret_file_is_read_and_trimmed() {
    let path = write_temp_file("  file-secret \n");
    let path_string = path.to_string_lossy().into_owned();
    let lookup = move |name: &str| (name == "SECRET_FILE").then(|| path_string.clone());
    let value = secret_from_lookup(lookup, "SECRET", "SECRET_FILE").unwrap();
    assert_eq!(value.as_deref(), Some("file-secret"));
    std::fs::remove_file(&path).unwrap();
}

#[test]
fn whitespace_only_value_falls_back_to_file() {
    let path = write_temp_file("from-file");
    let path_string = path.to_string_lossy().into_owned();
    let lookup = move |name: &str| match name {
        "SECRET" => Some("   ".to_owned()),
        "SECRET_FILE" => Some(path_string.clone()),
        _ => None,
    };
    let value = secret_from_lookup(lookup, "SECRET", "SECRET_FILE").unwrap();
    assert_eq!(value.as_deref(), Some("from-file"));
    std::fs::remove_file(&path).unwrap();
}

#[test]
fn empty_secret_file_is_error() {
    let path = write_temp_file("");
    let path_string = path.to_string_lossy().into_owned();
    let lookup = move |name: &str| (name == "SECRET_FILE").then(|| path_string.clone());
    let err = secret_from_lookup(lookup, "SECRET", "SECRET_FILE").unwrap_err();
    assert!(matches!(
        err,
        Error::InvalidEnv {
            name: "SECRET_FILE",
            ..
        }
    ));
    std::fs::remove_file(&path).unwrap();
}

#[test]
fn whitespace_only_secret_file_is_error() {
    let path = write_temp_file("  \n\t ");
    let path_string = path.to_string_lossy().into_owned();
    let lookup = move |name: &str| (name == "SECRET_FILE").then(|| path_string.clone());
    let err = secret_from_lookup(lookup, "SECRET", "SECRET_FILE").unwrap_err();
    assert!(matches!(
        err,
        Error::InvalidEnv {
            name: "SECRET_FILE",
            ..
        }
    ));
    std::fs::remove_file(&path).unwrap();
}

#[test]
fn invalid_env_display_contains_variable_name() {
    let lookup = |name: &str| (name == ENV_PORT).then(|| "65536".to_owned());
    let err = ServiceConfig::from_lookup(lookup, "api", 8080).unwrap_err();
    let text = err.to_string();
    assert!(
        text.contains(ENV_PORT),
        "display text must name the variable: {text}"
    );
}
