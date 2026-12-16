//! Tests of [`AppleSyncSettings::from_lookup`]: the App Store settings from a lookup function.
#![allow(clippy::unwrap_used)]

use std::collections::HashMap;

use billing::PlanKey;
use billing::apple_sync::AppleSyncSettings;

/// Builds a lookup closure over a fixed map. The process environment is not read.
fn lookup_from<'a>(vars: &'a HashMap<&'a str, &'a str>) -> impl Fn(&str) -> Option<String> + 'a {
    move |name| vars.get(name).copied().map(str::to_owned)
}

#[test]
fn missing_or_blank_bundle_id_means_no_settings() {
    let empty: HashMap<&str, &str> = HashMap::new();
    let settings = AppleSyncSettings::from_lookup(lookup_from(&empty)).unwrap();
    assert!(settings.is_none(), "no variables gives Ok(None)");

    for value in ["", "   "] {
        let mut vars: HashMap<&str, &str> = HashMap::new();
        vars.insert("APPLE_BUNDLE_ID", value);
        vars.insert("APPLE_ENVIRONMENT", "Sandbox");
        vars.insert("APPLE_PRODUCT_IDS", "a.home");
        vars.insert("APPLE_PRODUCT_PLANS", "a.home=home");
        let settings = AppleSyncSettings::from_lookup(lookup_from(&vars)).unwrap();
        assert!(
            settings.is_none(),
            "APPLE_BUNDLE_ID={value:?} gives Ok(None)"
        );
    }
}

#[test]
fn defaults_and_lists_are_read() {
    let mut vars: HashMap<&str, &str> = HashMap::new();
    vars.insert("APPLE_BUNDLE_ID", "app.demleme");
    let settings = AppleSyncSettings::from_lookup(lookup_from(&vars))
        .unwrap()
        .unwrap();
    assert_eq!(settings.bundle_id, "app.demleme");
    assert_eq!(settings.environment, "Production");
    assert!(settings.product_ids.is_empty());
    assert!(settings.plans.is_empty());

    for environment in ["", "Production"] {
        let mut vars: HashMap<&str, &str> = HashMap::new();
        vars.insert("APPLE_BUNDLE_ID", "app.demleme");
        vars.insert("APPLE_ENVIRONMENT", environment);
        let settings = AppleSyncSettings::from_lookup(lookup_from(&vars))
            .unwrap()
            .unwrap();
        assert_eq!(
            settings.environment, "Production",
            "APPLE_ENVIRONMENT={environment:?} gives Production"
        );
    }

    let mut vars: HashMap<&str, &str> = HashMap::new();
    vars.insert("APPLE_BUNDLE_ID", "app.demleme");
    vars.insert("APPLE_PRODUCT_IDS", " a.home , b.biz,, ");
    vars.insert("APPLE_PRODUCT_PLANS", "a.home=home,b.biz=business");
    let settings = AppleSyncSettings::from_lookup(lookup_from(&vars))
        .unwrap()
        .unwrap();
    assert_eq!(
        settings.product_ids,
        vec!["a.home".to_owned(), "b.biz".to_owned()]
    );
    assert_eq!(settings.plans.len(), 2);
    assert_eq!(settings.plans.get("a.home"), Some(&PlanKey::Home));
    assert_eq!(settings.plans.get("b.biz"), Some(&PlanKey::Business));
}

#[test]
fn bad_environment_or_plan_list_is_an_error() {
    let mut vars: HashMap<&str, &str> = HashMap::new();
    vars.insert("APPLE_BUNDLE_ID", "app.demleme");
    vars.insert("APPLE_ENVIRONMENT", "sandbox");
    let error = AppleSyncSettings::from_lookup(lookup_from(&vars))
        .err()
        .unwrap();
    assert!(error.contains("APPLE_ENVIRONMENT"), "{error}");

    for plans in ["a.home=gold", "a.home"] {
        let mut vars: HashMap<&str, &str> = HashMap::new();
        vars.insert("APPLE_BUNDLE_ID", "app.demleme");
        vars.insert("APPLE_PRODUCT_PLANS", plans);
        let error = AppleSyncSettings::from_lookup(lookup_from(&vars))
            .err()
            .unwrap();
        assert!(
            error.starts_with("APPLE_PRODUCT_PLANS:"),
            "APPLE_PRODUCT_PLANS={plans:?}: {error}"
        );
    }
}
