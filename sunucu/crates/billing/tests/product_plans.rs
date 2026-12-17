//! Edge-case tests for `billing::PlanKey` and `billing::parse_product_plans`.

use billing::{PlanKey, parse_product_plans};
use std::collections::HashMap;

#[test]
fn plan_key_parses_only_its_two_names() {
    assert_eq!(PlanKey::parse("home"), Some(PlanKey::Home));
    assert_eq!(PlanKey::parse("business"), Some(PlanKey::Business));
    assert_eq!(PlanKey::parse("Home"), None);
    assert_eq!(PlanKey::parse(""), None);
    assert_eq!(PlanKey::parse("pro"), None);

    assert_eq!(PlanKey::Home.as_str(), "home");
    assert_eq!(PlanKey::Business.as_str(), "business");

    assert_eq!(
        serde_json::to_string(&PlanKey::Business).unwrap(),
        "\"business\""
    );
}

#[test]
fn empty_and_spaced_lists_are_accepted() {
    assert_eq!(parse_product_plans(None).unwrap(), HashMap::new());
    assert_eq!(parse_product_plans(Some("")).unwrap(), HashMap::new());
    assert_eq!(parse_product_plans(Some(" , ,")).unwrap(), HashMap::new());

    let mut expected = HashMap::new();
    expected.insert("a".to_owned(), PlanKey::Home);
    expected.insert("b".to_owned(), PlanKey::Business);
    assert_eq!(
        parse_product_plans(Some(" a = home , b=business ,")).unwrap(),
        expected
    );
}

#[test]
fn bad_entries_give_exact_error_texts() {
    assert_eq!(
        parse_product_plans(Some("a")),
        Err("expected <product id>=home|business, got \"a\"".to_owned())
    );
    assert_eq!(
        parse_product_plans(Some("a=gold")),
        Err("unknown plan \"gold\"".to_owned())
    );
    assert_eq!(
        parse_product_plans(Some("=home")),
        Err("empty or repeated product id in \"=home\"".to_owned())
    );
    assert_eq!(
        parse_product_plans(Some("a=home,a=business")),
        Err("empty or repeated product id in \"a=business\"".to_owned())
    );
}
