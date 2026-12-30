//! Authorization tests for the v2 permission matrix (`tools/module-gen/spec/roles.md`).
//! The endpoint-level matrix tests live in the API suite; these checks keep the preset roles
//! and the cost rule in step with the matrix.

#![allow(clippy::unwrap_used, clippy::expect_used)]

use api::authz::{Permission, is_cost_field, preset};

#[test]
fn driver_warehouse_and_operator_cannot_read_cost_or_purchase_prices() {
    for key in ["driver", "warehouse", "operator"] {
        let role = preset(key).expect("preset role");
        assert!(
            !role.permissions.contains(&Permission::CostView),
            "{key} must not hold cost.view"
        );
    }
    for field in [
        "unit_cost",
        "cost_currency",
        "purchase_price",
        "price",
        "batch_cost_total",
    ] {
        assert!(is_cost_field(field), "{field} is a cost field");
    }
}

#[test]
fn v2_preset_roles_and_new_permissions_exist() {
    for key in [
        "sales_office",
        "field_sales",
        "driver",
        "purchasing_manager",
        "technical_service",
    ] {
        assert!(preset(key).is_some(), "{key} preset must exist");
    }
    for code in [
        "purchasing.request",
        "packaging.view",
        "packaging.manage",
        "planning.view",
        "planning.manage",
        "service.view",
        "service.manage",
        "complaints.view",
        "complaints.create",
        "complaints.manage",
        "complaints.return",
        "checklists.view",
        "checklists.manage",
    ] {
        assert!(Permission::parse(code).is_some(), "{code} must exist");
    }
    assert_eq!(
        preset("admin").unwrap().permissions.len(),
        Permission::ALL.len()
    );
    assert!(preset("technical_service").unwrap().business);
}
