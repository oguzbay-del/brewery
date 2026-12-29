import SwiftUI

/// A status tone. It maps to a token color.
enum GristoraTone: CaseIterable, Equatable {
    case ok, warning, error, info, neutral

    var color: Color {
        switch self {
        case .ok: DemlemeColor.green
        case .warning: DemlemeColor.yellow
        case .error: DemlemeColor.red
        case .info: DemlemeColor.blue
        case .neutral: DemlemeColor.label2
        }
    }
}

/// A status with an icon and a word. Color is never the only signal.
struct StatusBadge: View {
    let tone: GristoraTone
    let label: String
    let systemImage: String

    /// Color for a tone. Internal so tests can check it.
    static func color(for tone: GristoraTone) -> Color { tone.color }

    /// ISA-101 tone for an alarm priority. Color is never the only signal.
    static func tone(forPriority priority: Int) -> GristoraTone {
        switch AlarmMark.clamped(priority) {
        case 1: .error
        case 2: .warning
        default: .info
        }
    }

    static func systemImage(forPriority priority: Int) -> String {
        switch AlarmMark.clamped(priority) {
        case 1: "xmark.octagon.fill"
        case 2: "exclamationmark.triangle.fill"
        default: "info.circle.fill"
        }
    }

    var body: some View {
        HStack(spacing: DemlemeMetric.space1) {
            Image(systemName: systemImage)
                .imageScale(.small)
                .foregroundStyle(Self.color(for: tone))
                .accessibilityHidden(true)
            Text(label)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, DemlemeMetric.space2)
        .padding(.vertical, DemlemeMetric.space1)
        .background(DemlemeColor.fill, in: Capsule())
        .accessibilityElement(children: .combine)
        .accessibilityLabel(label)
        .accessibilityAddTraits(.isStaticText)
    }
}

#Preview("StatusBadge") {
    VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
        StatusBadge(tone: .ok, label: "OK", systemImage: "checkmark.circle.fill")
        StatusBadge(tone: .warning, label: "Warning", systemImage: "exclamationmark.triangle.fill")
        StatusBadge(tone: .error, label: "Error", systemImage: "xmark.octagon.fill")
        StatusBadge(tone: .info, label: "Info", systemImage: "info.circle.fill")
        StatusBadge(tone: .neutral, label: "Neutral", systemImage: "circle")
    }
    .padding()
    .background(DemlemeColor.bg)
}
