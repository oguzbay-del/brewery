//! W2-RS-02: tests for `common::catalog::validate` and `Catalog::limits`.
//!
//! The tests use the embedded catalog (`common::catalog::catalog()`). They take real keys
//! from `Catalog::fields` and assert the limits that `Catalog::limits` reports. They do not
//! hardcode the limits of a field.
//!
//! A per-mode limit (`modes.home` / `modes.brewery`) sets only the parts it overrides. The
//! mode limit is `(override.min.unwrap_or(base.min), override.max.unwrap_or(base.max))`. A
//! mode limit can widen the base range, so the mode test does not assume narrowing. See
//! `a_key_with_a_mode_override_accepts_the_effective_range`.

#![allow(clippy::unwrap_used, clippy::expect_used, clippy::float_cmp)]

/// The module name is also the test filter of the acceptance command
/// (`cargo test -p common w2_catalog_validate`).
mod w2_catalog_validate {
    use common::catalog;

    /// Two field keys whose `None`-mode limits form a finite range that `± 1.0` can leave.
    /// The boundary tests subtract and add `1.0`, so a usable key must keep both results finite
    /// and outside the range. `Catalog::fields` is a `BTreeMap`, so the scan order is stable.
    fn two_keys() -> (String, String) {
        let c = catalog::catalog();
        let mut chosen: Vec<String> = Vec::new();
        for key in c.fields.keys() {
            let Some((min, max)) = c.limits(key, None) else {
                continue;
            };
            let below = min - 1.0;
            let above = max + 1.0;
            if min < max && below.is_finite() && below < min && above.is_finite() && above > max {
                chosen.push(key.clone());
                if chosen.len() == 2 {
                    break;
                }
            }
        }
        assert_eq!(
            chosen.len(),
            2,
            "the catalog has at least two fields with a finite range"
        );
        let second = chosen.pop().expect("two keys");
        let first = chosen.pop().expect("two keys");
        (first, second)
    }

    /// The first field key whose `modes` set a limit, if any.
    fn key_with_mode_override() -> Option<String> {
        catalog::catalog()
            .fields
            .iter()
            .find(|(_, def)| def.modes.home.is_some() || def.modes.brewery.is_some())
            .map(|(key, _)| key.clone())
    }

    #[test]
    fn an_unknown_key_gives_unknown_field() {
        let c = catalog::catalog();
        for mode in [
            None,
            Some(catalog::Mode::Home),
            Some(catalog::Mode::Brewery),
        ] {
            assert!(c.limits("w2.rs02.no_such_field", mode).is_none());
        }
        assert_eq!(
            c.validate("w2.rs02.no_such_field", 1.0, None),
            Err(catalog::FieldError::UnknownField)
        );
        assert_eq!(
            catalog::validate("w2.rs02.no_such_field", 1.0, None),
            Err(catalog::FieldError::UnknownField)
        );
        assert_eq!(catalog::FieldError::UnknownField.code(), "unknown_field");
    }

    #[test]
    fn a_non_finite_value_gives_not_finite() {
        let c = catalog::catalog();
        let (first, second) = two_keys();
        for key in [first, second] {
            for bad in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
                assert_eq!(
                    c.validate(&key, bad, None),
                    Err(catalog::FieldError::NotFinite),
                    "{key}"
                );
            }
        }
        assert_eq!(catalog::FieldError::NotFinite.code(), "invalid_number");
    }

    #[test]
    fn the_limits_are_inclusive_and_the_reported_range_is_exact() {
        let c = catalog::catalog();
        let (first, second) = two_keys();
        for key in [first, second] {
            let (min, max) = c.limits(&key, None).expect("a known key has limits");
            assert!(min < max, "{key}");
            let middle = f64::midpoint(min, max);
            for value in [min, middle, max] {
                assert_eq!(c.validate(&key, value, None), Ok(()), "{key} at {value}");
            }
            let below = min - 1.0;
            let above = max + 1.0;
            assert!(below.is_finite() && below < min, "{key}");
            assert!(above.is_finite() && above > max, "{key}");
            let want = catalog::FieldError::OutOfRange { min, max };
            assert_eq!(c.validate(&key, below, None), Err(want), "{key} below min");
            assert_eq!(c.validate(&key, above, None), Err(want), "{key} above max");
        }
    }

    #[test]
    fn mode_limits_differ_from_base_only_where_the_catalog_sets_them() {
        let c = catalog::catalog();
        for (key, def) in &c.fields {
            let base = c.limits(key, None).expect("a known key has limits");
            for mode in [catalog::Mode::Home, catalog::Mode::Brewery] {
                let override_lim = match mode {
                    catalog::Mode::Home => def.modes.home.as_ref(),
                    catalog::Mode::Brewery => def.modes.brewery.as_ref(),
                };
                let want = match override_lim {
                    Some(m) => (m.min.unwrap_or(base.0), m.max.unwrap_or(base.1)),
                    None => base,
                };
                let got = c.limits(key, Some(mode)).expect("a known key has limits");
                assert_eq!(got, want, "{key} {mode:?}");
            }
        }
    }

    #[test]
    fn a_key_with_a_mode_override_accepts_the_effective_range() {
        let Some(key) = key_with_mode_override() else {
            // No field has a per-mode limit. Then `the_limits_are_inclusive_...` and
            // `mode_limits_differ_...` cover the `None` mode only.
            return;
        };
        let c = catalog::catalog();
        for mode in [catalog::Mode::Home, catalog::Mode::Brewery] {
            let (lo, hi) = c.limits(&key, Some(mode)).expect("a known key has limits");
            // A per-mode limit can widen or narrow the base range. Do not assume narrowing.
            // Assert that the effective boundaries are accepted and that the values just
            // outside them are rejected with the effective limits.
            assert!(lo < hi, "{key} {mode:?}");
            assert_eq!(
                c.validate(&key, lo, Some(mode)),
                Ok(()),
                "{key} {mode:?} at min"
            );
            assert_eq!(
                c.validate(&key, hi, Some(mode)),
                Ok(()),
                "{key} {mode:?} at max"
            );
            let below = lo - 1.0;
            if below.is_finite() && below < lo {
                let want = catalog::FieldError::OutOfRange { min: lo, max: hi };
                assert_eq!(
                    c.validate(&key, below, Some(mode)),
                    Err(want),
                    "{key} {mode:?} below min"
                );
            }
            let above = hi + 1.0;
            if above.is_finite() && above > hi {
                let want = catalog::FieldError::OutOfRange { min: lo, max: hi };
                assert_eq!(
                    c.validate(&key, above, Some(mode)),
                    Err(want),
                    "{key} {mode:?} above max"
                );
            }
        }
    }

    #[test]
    fn the_free_function_matches_the_catalog_method() {
        let c = catalog::catalog();
        let (first, second) = two_keys();
        for key in [first, second] {
            let (min, max) = c.limits(&key, None).expect("a known key has limits");
            let middle = f64::midpoint(min, max);
            for value in [
                min,
                middle,
                max,
                min - 1.0,
                max + 1.0,
                f64::NAN,
                f64::INFINITY,
            ] {
                for mode in [
                    None,
                    Some(catalog::Mode::Home),
                    Some(catalog::Mode::Brewery),
                ] {
                    assert_eq!(
                        catalog::validate(&key, value, mode),
                        c.validate(&key, value, mode),
                        "{key} at {value} in {mode:?}"
                    );
                }
            }
        }
    }
}
