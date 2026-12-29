import SwiftUI

/// E34 (`pane-es`): the offline state of an iPad screen. It shows one next action.
///
/// The app does not work offline (plan › Geliştirme düzeni): this state only says that the
/// server cannot be reached. It makes no network call; the caller gives the text from the
/// catalog and the action.
struct OfflineStateView: View {
    static let systemImage = "wifi.slash"
    static let identifier = "state.offline"

    let title: String
    var message: String?
    let actionTitle: String
    let action: () -> Void

    var body: some View {
        ContentUnavailableView {
            Label(title, systemImage: Self.systemImage)
        } description: {
            if let message {
                Text(message)
            }
        } actions: {
            Button(actionTitle, action: action)
                .buttonStyle(.gristoraSecondary)
                .accessibilityHint(actionTitle)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier(Self.identifier)
    }
}

#Preview("Offline") {
    OfflineStateView(
        title: "No connection",
        message: "The server cannot be reached.",
        actionTitle: "Try again",
        action: {}
    )
    .background(DemlemeColor.bg)
}

#Preview("Offline · largest type · dark") {
    OfflineStateView(title: "Bağlantı yok", actionTitle: "Yeniden dene", action: {})
        .background(DemlemeColor.bg)
        .preferredColorScheme(.dark)
        .dynamicTypeSize(.accessibility5)
}
