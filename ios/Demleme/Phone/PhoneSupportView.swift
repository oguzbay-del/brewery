import SwiftUI

struct PhoneSupportRequest: Identifiable, Sendable {
    let id: String
    let title: String
    let subtitle: String
    let systemImage: String
}

struct PhoneSupportText: Sendable {
    let title: String
    let searchPlaceholder: String
    let requestsTitle: String
    let createTitle: String
    let emptyMessage: String
}

/// Compact E63 adapter. Search and request records come from the shared support
/// feature. Destructive support data access remains a server concern.
struct PhoneSupportView: View {
    @Binding var search: String
    let text: PhoneSupportText
    let requests: [PhoneSupportRequest]
    let coordinator: PhoneActionCoordinator
    let openArticle: (String) async throws -> Void
    let openRequest: (String) async throws -> Void
    let createRequest: () async throws -> Void
    let errorText: (any Error) -> String

    var body: some View {
        List {
            Section {
                TextField(text.searchPlaceholder, text: $search)
                    .textInputAutocapitalization(.never)
                    .submitLabel(.search)
                    .onSubmit {
                        guard PhoneInputPolicy.hasText(search) else { return }
                        run(id: "search") {
                            try await openArticle(search)
                        }
                    }
            }

            Section {
                Button {
                    run(id: "create") {
                        try await createRequest()
                    }
                } label: {
                    Label(text.createTitle, systemImage: "plus.message")
                }
                .disabled(coordinator.pendingActionID != nil)
            }

            Section(text.requestsTitle) {
                if requests.isEmpty {
                    ContentUnavailableView(text.emptyMessage, systemImage: "questionmark.bubble")
                } else {
                    ForEach(requests) { request in
                        Button {
                            run(id: "request:\(request.id)") {
                                try await openRequest(request.id)
                            }
                        } label: {
                            HStack(spacing: 12) {
                                Image(systemName: request.systemImage)
                                    .foregroundStyle(DemlemeColor.tint)
                                    .accessibilityHidden(true)
                                VStack(alignment: .leading, spacing: 3) {
                                    Text(request.title)
                                    Text(request.subtitle)
                                        .font(.caption)
                                        .foregroundStyle(DemlemeColor.label2)
                                }
                                Spacer()
                                if coordinator.pendingActionID == "request:\(request.id)" {
                                    ProgressView().controlSize(.small)
                                } else {
                                    Image(systemName: "chevron.forward")
                                        .font(.footnote.weight(.semibold))
                                        .foregroundStyle(DemlemeColor.label3)
                                        .accessibilityHidden(true)
                                }
                            }
                        }
                    }
                }
            }

            if let error = coordinator.errorMessage {
                Section {
                    Text(error)
                        .foregroundStyle(DemlemeColor.red)
                }
            }
        }
        .navigationTitle(text.title)
        .dynamicTypeSize(...DynamicTypeSize.accessibility5)
        .accessibilityIdentifier("phone.support")
    }

    private func run(id: String, operation: @escaping () async throws -> Void) {
        Task {
            await coordinator.run(id: id, errorText: errorText, operation: operation)
        }
    }
}
