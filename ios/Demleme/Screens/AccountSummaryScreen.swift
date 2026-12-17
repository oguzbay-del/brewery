import SwiftUI

/// E48 account summary. This view is display only. It has no account deletion
/// or identity-change control because account identity behavior is a protected
/// owner area.
struct AccountSummaryScreen: View {
    let key: ProductScreenKey
    let service: any AccountSummaryService

    @State private var store = ProductScreenStore<AccountSummary>()

    var body: some View {
        Form {
            phaseContent
        }
        .navigationTitle(ProductScreenCopy.title(key))
        .accessibilityIdentifier("screen.e48")
        .task { await load() }
    }

    private func load() async {
        let service = self.service
        await store.run { try await service.load() }
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(summary):
            summarySections(summary)
        case .signInRequired, .permissionDenied, .notFound, .unavailable, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await load() }
            }
        }
    }

    @ViewBuilder
    private func summarySections(_ summary: AccountSummary) -> some View {
        Section {
            LabeledContent("Name", value: summary.displayName)
            LabeledContent("Workspace", value: summary.workspaceName)
            LabeledContent("Mode", value: summary.mode)
            LabeledContent("Region", value: summary.region)
        }
        Section("Sign-in methods") {
            if summary.signInMethods.isEmpty {
                Text("—")
            } else {
                ForEach(summary.signInMethods, id: \.self) { method in
                    Text(method)
                }
            }
        }
        Section("Passkeys") {
            Text("\(summary.passkeyCount)")
        }
    }
}

extension AccountSummaryScreen {
    /// Display-only service. It uses a sample in Debug so previews and UI tests
    /// show a populated summary. It performs no account mutation.
    static var defaultService: any AccountSummaryService {
        #if DEBUG
        FixtureAccountSummaryService(summary: .sample)
        #else
        PlaceholderAccountSummaryService()
        #endif
    }
}

#if DEBUG
extension AccountSummary {
    static var sample: AccountSummary {
        AccountSummary(
            displayName: "Ada",
            workspaceName: "Home",
            mode: "home",
            region: "us",
            signInMethods: ["apple", "google"],
            passkeyCount: 1
        )
    }
}
#endif
