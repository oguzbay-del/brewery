import SwiftUI
import UIKit

/// E64: the entry of `InvitationAcceptView` on the iPad and the iPhone.
///
/// The link waits while the app asks for a sign-in: the accept needs a session. The sheet
/// opens after the sign-in, also over the first workspace setup.
struct InvitationCover: ViewModifier {
    let api: APIClient?
    @Binding var link: InvitationLink?
    let isSignedOut: Bool
    let onAccepted: () -> Void

    func body(content: Content) -> some View {
        content.sheet(item: presented) { link in
            if let api {
                InvitationSheet(api: api, token: link.token, onAccepted: onAccepted)
            }
        }
    }

    private var presented: Binding<InvitationLink?> {
        Binding(
            get: { isSignedOut || api == nil ? nil : link },
            set: { value in
                if !isSignedOut { link = value }
            }
        )
    }
}

private struct InvitationSheet: View {
    @State private var store: InvitationStore
    private let token: String
    private let onAccepted: () -> Void
    @Environment(\.dismiss) private var dismiss

    init(api: APIClient, token: String, onAccepted: @escaping () -> Void) {
        _store = State(initialValue: InvitationStore(service: LiveInvitationService(api: api)))
        self.token = token
        self.onAccepted = onAccepted
    }

    var body: some View {
        NavigationStack {
            InvitationAcceptView(
                store: store,
                token: token,
                text: .catalog(showsPinStep: UIDevice.current.userInterfaceIdiom == .pad)
            )
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(UiText.text("invitation.accept_close")) { dismiss() }
                            .accessibilityIdentifier("invitation.close")
                    }
                }
        }
        .onChange(of: store.acceptance) { _, acceptance in
            if acceptance != nil { onAccepted() }
        }
    }
}
