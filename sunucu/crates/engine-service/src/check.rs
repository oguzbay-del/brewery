//! Shared request and result checks for the service handlers.

use tonic::Status;

use crate::status::bad_request;

/// Requires a finite value.
pub(crate) fn finite(field: &str, v: f64) -> Result<f64, Status> {
    if v.is_finite() {
        Ok(v)
    } else {
        Err(bad_request(
            &format!("{field} must be finite"),
            field,
            "must be finite",
        ))
    }
}

/// Requires a finite, non-negative value.
pub(crate) fn non_negative(field: &str, v: f64) -> Result<f64, Status> {
    finite(field, v)?;
    if v < 0.0 {
        return Err(bad_request(
            &format!("{field} must not be negative"),
            field,
            "must not be negative",
        ));
    }
    Ok(v)
}

/// Fails when a computed output is not finite.
pub(crate) fn out(field: &str, v: f64) -> Result<f64, Status> {
    if v.is_finite() {
        Ok(v)
    } else {
        Err(bad_request(
            &format!("{field} result is not finite"),
            field,
            "result is not finite",
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tonic::Code;

    fn assert_value(result: &Result<f64, Status>, expected: f64) {
        assert!(matches!(result, Ok(value) if value.to_bits() == expected.to_bits()));
    }

    fn assert_invalid(result: Result<f64, Status>, field: &str) {
        let error = result.expect_err("non-valid value must be rejected");
        assert_eq!(error.code(), Code::InvalidArgument);
        assert!(error.message().contains(field));
    }

    #[test]
    fn finite_accepts_zero_negative_and_large_values() {
        for value in [0.0, -2.5, f64::MAX] {
            assert_value(&finite("gravity", value), value);
        }
    }

    #[test]
    fn finite_rejects_nan() {
        assert_invalid(finite("gravity", f64::NAN), "gravity");
    }

    #[test]
    fn finite_rejects_both_infinities() {
        for value in [f64::INFINITY, f64::NEG_INFINITY] {
            assert_invalid(finite("gravity", value), "gravity");
        }
    }

    #[test]
    fn non_negative_accepts_zero_and_positive_values() {
        for value in [0.0, 2.5] {
            assert_value(&non_negative("volume", value), value);
        }
    }

    #[test]
    fn non_negative_rejects_negative_values() {
        assert_invalid(non_negative("volume", -0.001), "volume");
    }

    #[test]
    fn non_negative_rejects_non_finite_values() {
        for value in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert_invalid(non_negative("volume", value), "volume");
        }
    }

    #[test]
    fn out_preserves_finite_values() {
        for value in [0.0, -2.5, 2.5] {
            assert_value(&out("result", value), value);
        }
    }

    #[test]
    fn out_rejects_nan_and_both_infinities() {
        for value in [f64::NAN, f64::INFINITY, f64::NEG_INFINITY] {
            assert_invalid(out("result", value), "result");
        }
    }
}
