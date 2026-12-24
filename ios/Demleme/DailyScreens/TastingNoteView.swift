import SwiftUI

/// E15 (`pane-bs`) on the iPhone: the tasting note of a batch. The write is the one of the iPad
/// summary (`batch_update`, merge patch with `If-Match`).
struct TastingNoteView: View {
    /// The server limit of a tasting note, as on the web (`TASTING_NOTE_MAX`).
    static let maxLength = 4000

    @State private var store: IPadE15BatchSummaryStore
    @State private var note = ""
    @State private var saved = false

    init(live: AppLive, batchID: String) {
        let service = LiveIPadE15BatchSummaryService(api: live.api, workspace: live.workspace)
        _store = State(initialValue: IPadE15BatchSummaryStore(service: service, batchID: batchID))
    }

    static func canSave(_ note: String, stored: String) -> Bool {
        note != stored && note.unicodeScalars.count <= maxLength
    }

    var body: some View {
        content
            .navigationTitle(UiText.text("daily.tasting_title"))
            .task {
                await store.load()
                note = storedNote
            }
            .accessibilityIdentifier("phone.e15.tasting")
    }

    private var storedNote: String {
        guard case let .ready(summary) = store.phase else { return "" }
        return summary.tastingNote ?? ""
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            StateView(kind: .loading, title: UiText.text("daily.loading"))
        case .ready:
            form
        case .empty, .failed:
            StateView(
                kind: .error,
                title: UiText.text("daily.error"),
                actionTitle: UiText.text("daily.retry")
            ) {
                Task {
                    await store.load()
                    note = storedNote
                }
            }
        }
    }

    private var form: some View {
        Form {
            if let message = Self.message(store.notice) {
                Callout(tone: .error, title: message)
            } else if saved {
                Callout(tone: .info, title: UiText.text("daily.tasting_saved"))
            }
            Section {
                TextEditor(text: $note)
                    .frame(minHeight: 200)
                    .accessibilityLabel(UiText.text("daily.tasting_title"))
                    .onChange(of: note) { saved = false }
            } footer: {
                Text(UiText.text("daily.tasting_limit", ["count": String(Self.maxLength)]))
            }
            Button(UiText.text("daily.save")) {
                Task { await save() }
            }
            .disabled(store.isSaving || !Self.canSave(note, stored: storedNote))
            .accessibilityIdentifier("phone.e15.tasting.save")
        }
    }

    /// A failed write keeps the typed note; only a good write shows the saved message.
    private func save() async {
        await store.saveTastingNote(note)
        saved = store.notice == nil
    }

    static func message(_ notice: IPadE15Notice?) -> String? {
        switch notice {
        case nil: nil
        case .stale: UiText.text("daily.stale")
        case .forbidden: UiText.text("daily.denied")
        case .conflict, .failed: UiText.text("daily.save_failed")
        }
    }
}
