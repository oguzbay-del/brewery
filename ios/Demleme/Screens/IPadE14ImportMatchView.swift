import SwiftUI
import UniformTypeIdentifiers

/// E14 iPad import matching screen. The server makes the matches; this view shows them.
struct IPadE14ImportMatchView: View {
    @State private var store: IPadE14ImportMatchStore
    @State private var isConfirmingApply = false
    @State private var isChoosingFile = false

    init(service: any IPadE14ImportMatchService, importID: String?) {
        _store = State(
            initialValue: IPadE14ImportMatchStore(service: service, importID: importID)
        )
    }

    var body: some View {
        Group {
            switch store.phase {
            case .idle, .loading:
                StateView(kind: .loading, title: E14Text.loading)
            case .empty:
                StateView(
                    kind: .empty,
                    title: E14Text.emptyTitle,
                    message: E14Text.emptyMessage,
                    actionTitle: E14Text.chooseFile,
                    action: { isChoosingFile = true }
                )
            case .failed(let failure):
                StateView(
                    kind: .error,
                    title: E14Text.errorTitle,
                    message: E14Text.message(for: failure),
                    actionTitle: E14Text.reload,
                    action: reload
                )
            case .loaded(let snapshot):
                content(snapshot)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(DemlemeColor.bg)
        .task { await store.load() }
        // `.data` also covers the BeerSmith `.bsmx` files.
        .fileImporter(isPresented: $isChoosingFile, allowedContentTypes: [.data], onCompletion: upload)
    }

    private func upload(_ result: Result<URL, any Error>) {
        guard case let .success(url) = result else { return }
        let scoped = url.startAccessingSecurityScopedResource()
        defer {
            if scoped { url.stopAccessingSecurityScopedResource() }
        }
        guard let data = try? Data(contentsOf: url) else {
            store.fileUnreadable()
            return
        }
        Task { await store.start(file: data, fileName: url.lastPathComponent) }
    }

    private func content(_ snapshot: ImportMatchSnapshot) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                SummaryCard(
                    title: E14Text.matchesTitle,
                    value: UiText.number(Double(snapshot.matches.count)),
                    unit: E14Text.rowsUnit,
                    footnote: snapshot.job.sourceName
                )
                if snapshot.job.status == "applied" {
                    Callout(tone: .info, title: E14Text.applied)
                } else {
                    ScreenTipView(.importMatches)
                    applyArea
                }
                ForEach(snapshot.matches) { match in
                    ImportMatchListRow(match: match)
                }
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: 720, alignment: .leading)
            .frame(maxWidth: .infinity)
        }
    }

    private var applyArea: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Button {
                isConfirmingApply = true
            } label: {
                Label(E14Text.apply, systemImage: "checkmark.circle")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .disabled(store.isApplying)
            .accessibilityLabel(E14Text.apply)
            .accessibilityHint(E14Text.applyHint)
            .confirmationDialog(
                E14Text.confirmTitle,
                isPresented: $isConfirmingApply,
                titleVisibility: .visible
            ) {
                Button(E14Text.confirmApply) {
                    Task { await store.apply() }
                }
                Button(E14Text.cancel, role: .cancel) {}
            } message: {
                Text(E14Text.confirmMessage)
            }
            if store.isApplying {
                ProgressView(E14Text.applying)
            }
        }
    }

    private func reload() {
        Task { await store.reload() }
    }
}

private struct ImportMatchListRow: View {
    let match: ImportMatch

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
                Text(match.sourceName)
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                if let targetName = match.targetName {
                    Image(systemName: "arrow.right")
                        .accessibilityHidden(true)
                    Text(targetName)
                        .font(.subheadline)
                        .foregroundStyle(DemlemeColor.label2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            if let status = match.status {
                Text(status)
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.tint)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg, style: .continuous)
        )
        .accessibilityElement(children: .combine)
    }
}

/// Text keys of the E14 screen. The text comes from the text catalog.
/// A missing key shows the English fallback, never the raw key.
private enum E14Text {
    static var loading: String {
        text("import.loading", fallback: "Loading import")
    }

    static var emptyTitle: String {
        text("import.empty.title", fallback: "No import job")
    }

    static var emptyMessage: String {
        text("import.empty.message", fallback: "No match rows to show.")
    }

    static var errorTitle: String {
        text("import.error.title", fallback: "Import not available")
    }

    static var chooseFile: String {
        text("import.choose_file", fallback: "Choose file")
    }

    static var applied: String {
        text("import.applied", fallback: "The import is applied.")
    }

    static var reload: String {
        text("import.reload", fallback: "Try again")
    }

    static var matchesTitle: String {
        text("import.matches", fallback: "Matches")
    }

    static var rowsUnit: String {
        text("import.rows", fallback: "rows")
    }

    static var apply: String {
        text("import.apply", fallback: "Apply import")
    }

    static var applyHint: String {
        text("import.apply.hint", fallback: "Applies the matched rows on the server.")
    }

    static var applying: String {
        text("import.applying", fallback: "Applying")
    }

    static var confirmTitle: String {
        text("import.confirm.title", fallback: "Apply the import?")
    }

    static var confirmMessage: String {
        text("import.confirm.message", fallback: "The server writes the matched rows.")
    }

    static var confirmApply: String {
        text("import.confirm.apply", fallback: "Apply")
    }

    static var cancel: String {
        text("common.cancel", fallback: "Cancel")
    }

    static func message(for failure: IPadScreenFailure) -> String {
        switch failure {
        case .signInRequired:
            return text("import.sign_in", fallback: "Sign in to read the import.")
        case .forbidden:
            return text("import.forbidden", fallback: "You cannot read this import.")
        case .noWorkspace:
            return text("import.no_workspace", fallback: "Select a workspace first.")
        case .unavailable:
            return text("import.unavailable", fallback: "The server is not available.")
        case .request:
            return text("import.request", fallback: "The server rejected the request.")
        }
    }

    private static func text(_ key: String, fallback: String) -> String {
        UiText.text(key, fallback: fallback)
    }
}
