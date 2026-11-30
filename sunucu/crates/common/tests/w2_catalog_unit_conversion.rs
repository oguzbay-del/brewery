//! W2-RS-01: conversion tests for `common::catalog::Unit`.
//!
//! The tests build hand-made `Unit` values with a struct literal. All fields
//! are public, so the tests do not depend on the catalog data.

#[allow(clippy::unwrap_used, clippy::expect_used)]
mod w2_catalog_unit_conversion {
    use common::catalog::Unit;

    /// Input values for the round-trip checks.
    const SAMPLES: [f64; 4] = [-40.0, 0.0, 1.5, 100.0];

    /// Absolute tolerance for a float comparison.
    const TOL: f64 = 1e-9;

    /// Compare two `f64` values within [`TOL`].
    fn assert_close(actual: f64, expected: f64, label: &str) {
        let diff = (actual - expected).abs();
        assert!(
            diff <= TOL,
            "{label}: expected {expected}, got {actual} (diff {diff})"
        );
    }

    /// Build a linear unit from its conversion fields.
    fn linear(mul: f64, div: f64, pre: f64, post: f64) -> Unit {
        Unit {
            quantity: "temperature".to_owned(),
            mul,
            div,
            pre,
            post,
            nonlinear: None,
        }
    }

    /// Convert a value to SI and back to the source unit.
    fn round_trip(unit: &Unit, value: f64) -> (f64, f64) {
        let si = unit.to_si(value).unwrap();
        let back = unit.from_si(si).unwrap();
        (si, back)
    }

    #[test]
    fn identity_is_passthrough() {
        let unit = linear(1.0, 1.0, 0.0, 0.0);
        for &x in &SAMPLES {
            let (si, back) = round_trip(&unit, x);
            assert_close(si, x, "identity to_si");
            assert_close(back, x, "identity from_si");
        }
    }

    #[test]
    fn celsius_to_kelvin() {
        let unit = linear(1.0, 1.0, 0.0, 273.15);
        assert_close(unit.to_si(0.0).unwrap(), 273.15, "0 C to K");
        assert_close(unit.to_si(100.0).unwrap(), 373.15, "100 C to K");
        for &x in &SAMPLES {
            let (_, back) = round_trip(&unit, x);
            assert_close(back, x, "celsius round trip");
        }
    }

    #[test]
    fn fahrenheit_to_kelvin() {
        let unit = linear(5.0, 9.0, -32.0, 273.15);
        assert_close(unit.to_si(32.0).unwrap(), 273.15, "32 F to K");
        assert_close(unit.to_si(212.0).unwrap(), 373.15, "212 F to K");
        for &x in &SAMPLES {
            let (_, back) = round_trip(&unit, x);
            assert_close(back, x, "fahrenheit round trip");
        }
    }

    #[test]
    fn scaled_unit_round_trip() {
        // A unit that is 1000 times larger than its SI base.
        let unit = linear(1000.0, 1.0, 0.0, 0.0);
        for &x in &SAMPLES {
            let (_, back) = round_trip(&unit, x);
            assert_close(back, x, "scaled round trip");
        }
    }

    #[test]
    fn nonlinear_unit_returns_none() {
        let unit = Unit {
            quantity: "sugar".to_owned(),
            mul: 1.0,
            div: 1.0,
            pre: 0.0,
            post: 0.0,
            nonlinear: Some("plato".to_owned()),
        };
        assert!(unit.to_si(12.0).is_none(), "nonlinear to_si returns None");
        assert!(
            unit.from_si(12.0).is_none(),
            "nonlinear from_si returns None"
        );
    }
}
