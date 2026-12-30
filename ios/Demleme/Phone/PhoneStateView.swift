import SwiftUI

/// The state shapes that a compact iPhone screen can present without feature-specific layout.
enum PhoneStateKind: String, CaseIterable, Equatable, Sendable {
    case empty
    case offline
    case error
    case conflict

    var systemImage: String {
        switch self {
        case .empty: "tray"
        case .offline: "wifi.slash"
        case .error: "exclamationmark.triangle"
        case .conflict: "arrow.triangle.2.circlepath"
        }
    }

    var accessibilityIdentifier: String {
        "phone.state.\(rawValue)"
    }
}

/// Text supplied by the feature. Shared services stay responsible for the source data and catalog keys.
struct PhoneStateContent: Equatable, Sendable {
    let kind: PhoneStateKind
    let title: String
    let message: String?
    let actionTitle: String?

    var accessibilityIdentifier: String {
        kind.accessibilityIdentifier
    }

    init(
        kind: PhoneStateKind,
        title: String,
        message: String? = nil,
        actionTitle: String? = nil
    ) {
        self.kind = kind
        self.title = title
        self.message = Self.nonEmpty(message)
        self.actionTitle = Self.nonEmpty(actionTitle)
    }

    private static func nonEmpty(_ value: String?) -> String? {
        guard let value, !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            return nil
        }
        return value
    }
}

/// Compact state presentation for phone features. It uses no feature service or business rule.
/// `fillsHeight` keeps the full-height frame on a screen. A list row sets it to false so the row grows with the text.
struct PhoneStateView: View {
    let content: PhoneStateContent
    let action: (() -> Void)?
    var fillsHeight = true

    var body: some View {
        VStack(spacing: DemlemeMetric.space3) {
            Image(systemName: content.kind.systemImage)
                .font(.largeTitle)
                .foregroundStyle(DemlemeColor.label2)
                .accessibilityHidden(true)

            Text(content.title)
                .font(.title3.bold())
                .multilineTextAlignment(.center)
                .lineLimit(nil)
                .fixedSize(horizontal: false, vertical: true)

            if let message = content.message {
                Text(message)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
                    .multilineTextAlignment(.center)
                    .lineLimit(nil)
                    .fixedSize(horizontal: false, vertical: true)
            }

            if let actionTitle = content.actionTitle, let action {
                Button(actionTitle) {
                    action()
                }
                .buttonStyle(.gristoraSecondary)
                .accessibilityIdentifier("\(content.accessibilityIdentifier).action")
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, maxHeight: fillsHeight ? .infinity : nil)
        .fixedSize(horizontal: false, vertical: !fillsHeight)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier(content.accessibilityIdentifier)
    }
}

#if DEBUG
#Preview("Empty") {
    PhoneStateView(
        content: PhoneStateContent(
            kind: .empty,
            title: "Nothing here yet",
            message: "New items will appear here."
        ),
        action: nil
    )
}

#Preview("Offline") {
    PhoneStateView(
        content: PhoneStateContent(
            kind: .offline,
            title: "Connection unavailable",
            message: "Check the connection and try again.",
            actionTitle: "Retry"
        ),
        action: {}
    )
}
#endif
