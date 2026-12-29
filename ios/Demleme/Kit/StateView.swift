import SwiftUI

enum StateViewKind: Hashable, Sendable {
    case loading
    case empty
    case error
    case permission
}

struct StateView: View {
    let kind: StateViewKind
    let title: String
    var message: String?
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        Group {
            if kind == .loading {
                ProgressView {
                    Text(title)
                        .foregroundStyle(DemlemeColor.label2)
                }
                .controlSize(.large)
                .accessibilityLabel(title)
            } else {
                ContentUnavailableView {
                    Label {
                        Text(title)
                            .foregroundStyle(DemlemeColor.label)
                    } icon: {
                        Image(systemName: systemImage)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                } description: {
                    if let message {
                        // The system description grey is below 4.5:1 on `bg`.
                        Text(message)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                } actions: {
                    if let actionTitle, let action {
                        Button(actionTitle, action: action)
                            .buttonStyle(.gristoraSecondary)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("state.\(kindIdentifier)")
    }

    private var systemImage: String {
        switch kind {
        case .loading: "arrow.clockwise"
        case .empty: "tray"
        case .error: "exclamationmark.triangle"
        case .permission: "lock"
        }
    }

    private var kindIdentifier: String {
        switch kind {
        case .loading: "loading"
        case .empty: "empty"
        case .error: "error"
        case .permission: "permission"
        }
    }
}

#Preview("States") {
    VStack {
        ForEach([StateViewKind.empty, .error, .permission], id: \.self) { kind in
            StateView(
                kind: kind,
                title: "No records",
                message: "The current workspace returned no records.",
                actionTitle: "Try again",
                action: {}
            )
        }
    }
    .background(DemlemeColor.bg)
}
