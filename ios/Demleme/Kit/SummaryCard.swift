import Foundation
import SwiftUI

/// A card that shows one number. The value never truncates.
struct SummaryCard: View {
    let title: String
    let value: String
    let unit: String
    var footnote: String?
    var badge: StatusBadge?

    /// Non-breaking space between a number and its unit.
    nonisolated static let unitSeparator = "\u{00A0}"

    /// Joins a figure and a unit with a non-breaking space. Empty unit returns the figure.
    nonisolated static func figure(_ value: String, unit: String) -> String {
        guard !unit.isEmpty else { return value }
        guard !value.isEmpty else { return unit }
        return value + unitSeparator + unit
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
                Text(title)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(DemlemeColor.tint)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                if let badge {
                    badge
                }
            }
            HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space1) {
                Text(value)
                    .font(.system(.largeTitle, design: .rounded, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(DemlemeColor.label)
                    .minimumScaleFactor(0.6)
                    .fixedSize(horizontal: false, vertical: true)
                Text(unit)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
            if let footnote {
                Text(footnote)
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, minHeight: DemlemeMetric.controlHeight, alignment: .leading)
        .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg, style: .continuous))
        .accessibilityElement(children: .combine)
        .accessibilityLabel(Self.spokenLabel(title: title, value: value, unit: unit, footnote: footnote, badge: badge))
    }

    static func spokenLabel(
        title: String, value: String, unit: String, footnote: String?, badge: StatusBadge?
    ) -> String {
        var parts = ["\(title): \(value) \(unit)".trimmingCharacters(in: .whitespaces)]
        if let badge {
            parts.append(badge.label)
        }
        if let footnote, !footnote.isEmpty {
            parts.append(footnote)
        }
        return parts.joined(separator: ", ")
    }
}

/// Label leading, value trailing. Numeric text uses tabular digits.
struct SummaryRow: View {
    let label: String
    let value: String

    var body: some View {
        LabeledContent(label) {
            Text(TabularValue.display(value))
                .font(.body.monospacedDigit())
                .multilineTextAlignment(.trailing)
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
        }
        .font(.subheadline)
    }
}

/// Display helper for a number plus a unit. No calculation.
enum TabularValue {
    static let nbsp = SummaryCard.unitSeparator

    /// Puts a non-breaking space between a leading number and the unit.
    static func display(_ raw: String) -> String {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let split = splitNumberAndUnit(trimmed) else { return trimmed }
        return SummaryCard.figure(split.number, unit: split.unit)
    }

    /// True when the string starts with a number.
    static func looksNumeric(_ text: String) -> Bool {
        let allowed = CharacterSet(charactersIn: "0123456789+-,.")
        return !text.isEmpty && text.unicodeScalars.allSatisfy { allowed.contains($0) }
    }

    static func splitNumberAndUnit(_ raw: String) -> (number: String, unit: String)? {
        let separators = CharacterSet.whitespaces.union(CharacterSet(charactersIn: nbsp))
        guard let index = raw.unicodeScalars.firstIndex(where: { separators.contains($0) }) else {
            return nil
        }
        let number = String(raw[raw.startIndex ..< index])
        let unitStart = raw.index(after: index)
        let unit = String(raw[unitStart...]).trimmingCharacters(in: separators)
        guard looksNumeric(number), !unit.isEmpty else { return nil }
        return (number, unit)
    }
}

#Preview("SummaryCard") {
    VStack(spacing: DemlemeMetric.space3) {
        SummaryCard(title: "Gravity", value: "1.052", unit: "SG", footnote: "±0.002")
        SummaryCard(
            title: "Temperature",
            value: "18.5",
            unit: "°C",
            badge: StatusBadge(tone: .ok, label: "In range", systemImage: "checkmark.circle.fill")
        )
        SummaryRow(label: "Day", value: "14 gün")
    }
    .padding()
    .background(DemlemeColor.bg)
}
