import SwiftUI

/// E42 (`pane-au`): the audit log, read only. Without a service the screen is unavailable.
struct AuditRecordScreen: View {
    private let service: (any AuditLogService)?

    @State private var store: ProductScreenStore<AuditLogPage>
    /// Cursor of the page on the screen. `nil` is the first page.
    @State private var cursor: String?

    @MainActor
    init(service: (any AuditLogService)? = nil) {
        self.service = service
        _store = State(initialValue: ProductScreenStore(phase: service == nil ? .unavailable : .idle))
    }

    var body: some View {
        phaseContent
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .navigationTitle(ProductScreenCopy.title(.e42))
            .background(DemlemeColor.bg)
            .task { await load() }
            .accessibilityIdentifier("screen.e42")
    }

    @ViewBuilder
    private var phaseContent: some View {
        switch store.phase {
        case .unavailable:
            ContentUnavailableView(
                ProductScreenCopy.blockedTitle(),
                systemImage: "clock.badge.questionmark",
                description: Text(ProductScreenCopy.notFound())
            )
            .accessibilityIdentifier("screen.e42.unavailable")
        case .idle, .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(page):
            entries(page)
        case .signInRequired, .permissionDenied, .notFound, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await load() }
            }
        }
    }

    private func entries(_ page: AuditLogPage) -> some View {
        List {
            Section {
                if page.rows.isEmpty {
                    Text(UiText.text("search.empty"))
                        .foregroundStyle(DemlemeColor.label2)
                        .accessibilityIdentifier("screen.e42.empty")
                }
                ForEach(page.rows) { row in
                    AuditRecordRow(row: row)
                }
                if let next = page.nextCursor {
                    Button(UiText.text("batches.load_more")) {
                        cursor = next
                        Task { await load() }
                    }
                    .accessibilityIdentifier("screen.e42.next")
                }
            } footer: {
                Text(UiText.text("audit_log.immutable_note"))
            }
        }
    }

    private func load() async {
        guard let service else { return }
        await store.run { [service, cursor] in try await service.page(cursor: cursor) }
    }
}

/// One audit entry: time, user, record type, action and summary.
private struct AuditRecordRow: View {
    let row: AuditLogRow

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            field("audit_log.col_time", Self.time(row.occurredAt))
            // The server does not send names (owner rule), so the field can be empty.
            field("audit_log.col_user", row.actorName.isEmpty ? UiText.text("audit_log.unknown_user") : row.actorName)
            field("audit_log.col_record", "\(row.resourceType) · \(row.action)")
            field("audit_log.col_change", row.summary)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("screen.e42.row.\(row.id)")
    }

    private func field(_ titleKey: String, _ value: String) -> some View {
        LabeledContent(UiText.text(titleKey)) {
            Text(value)
                .multilineTextAlignment(.trailing)
        }
    }

    /// The time in the device format. Text that is not RFC 3339 stays as the server sent it.
    private static func time(_ value: String) -> String {
        let date = try? RFC3339DateTranscoder().decode(value)
        return date?.formatted(date: .abbreviated, time: .shortened) ?? value
    }
}

#if DEBUG
#Preview("E42 · audit record unavailable · light") {
    NavigationStack {
        AuditRecordScreen()
    }
    .preferredColorScheme(.light)
}

#Preview("E42 · audit record unavailable · dark") {
    NavigationStack {
        AuditRecordScreen()
    }
    .preferredColorScheme(.dark)
}
#endif
