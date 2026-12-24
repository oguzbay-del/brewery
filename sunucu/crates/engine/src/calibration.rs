//! Equipment calibration rule (plan, calibration assistant; owner decision K41; K62): suggest a
//! new efficiency only when the last [`WINDOW`] batches agree and all differ from the profile in
//! the same direction.

/// The rule uses this many batches, the newest first.
pub const WINDOW: usize = 3;
/// The batches agree when their spread is at most this many percentage points (to be verified).
pub const MAX_SPREAD_PCT: f64 = 5.0;

/// Result of [`suggest`].
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Outcome {
    /// Mean of the window, percent, rounded to one decimal.
    Suggested(f64),
    /// Fewer than [`WINDOW`] values.
    NotEnoughBatches,
    /// Spread above [`MAX_SPREAD_PCT`], or a value outside `(0, 100]`.
    InconsistentBatches,
    /// The values are not all above, or all below, the current efficiency.
    NoConsistentDifference,
}

/// Suggestion from measured efficiencies (percent, newest first) against `current_pct`.
#[must_use]
pub fn suggest(current_pct: f64, measured_pct: &[f64]) -> Outcome {
    let Some(window) = measured_pct.first_chunk::<WINDOW>() else {
        return Outcome::NotEnoughBatches;
    };
    if window.iter().any(|v| !(*v > 0.0 && *v <= 100.0)) {
        return Outcome::InconsistentBatches;
    }
    let low = window.iter().copied().fold(f64::INFINITY, f64::min);
    let high = window.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    if high - low > MAX_SPREAD_PCT + 1e-9 {
        return Outcome::InconsistentBatches;
    }
    #[allow(clippy::cast_precision_loss)] // the window is 3
    let mean = window.iter().sum::<f64>() / WINDOW as f64;
    let rounded = (mean * 10.0).round() / 10.0;
    let same_side = low > current_pct + 1e-9 || high < current_pct - 1e-9;
    if same_side && (rounded - current_pct).abs() > 1e-9 {
        Outcome::Suggested(rounded)
    } else {
        Outcome::NoConsistentDifference
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn needs_three_batches_that_agree_on_one_side() {
        assert_eq!(suggest(72.0, &[65.0, 66.0]), Outcome::NotEnoughBatches);
        assert_eq!(suggest(72.0, &[65.0, 66.0, 67.0]), Outcome::Suggested(66.0));
        assert_eq!(suggest(72.0, &[75.0, 76.0, 75.5]), Outcome::Suggested(75.5));
        assert_eq!(
            suggest(72.0, &[71.0, 73.0, 74.0]),
            Outcome::NoConsistentDifference
        );
        assert_eq!(
            suggest(72.0, &[72.01, 72.02, 72.03]),
            Outcome::NoConsistentDifference
        );
        assert_eq!(
            suggest(72.0, &[60.0, 66.0, 61.0]),
            Outcome::InconsistentBatches
        );
        assert_eq!(
            suggest(72.0, &[0.0, 1.0, 2.0]),
            Outcome::InconsistentBatches
        );
        // Only the newest three count.
        assert_eq!(
            suggest(72.0, &[65.0, 66.0, 67.0, 90.0]),
            Outcome::Suggested(66.0)
        );
    }
}
