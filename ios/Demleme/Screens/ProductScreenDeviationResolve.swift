import Observation
import SwiftUI

/// Why a resolve did not succeed.
enum QualityDeviationResolveNotice: Equatable, Sendable {
    case forbidden
    /// Another user changed the record: it is read again.
    case changed
    case failed

    var key: String {
        switch self {
        case .forbidden: "e43.resolve_forbidden"
        case .changed: "e43.resolve_changed"
        case .failed: "e43.save_error"
        }
    }
}

/// E43: resolves one deviation record. A resolved record cannot be opened again. The server
/// needs a note to resolve a record, as the web does.
@MainActor
@Observable
final class QualityDeviationResolveStore {
    private(set) var deviation: QualityDeviation
    private(set) var canResolve = false
    private(set) var isSaving = false
    private(set) var notice: QualityDeviationResolveNotice?
    var note: String

    @ObservationIgnored private let batchID: String
    @ObservationIgnored private let service: any QualityDeviationService

    init(deviation: QualityDeviation, batchID: String, service: any QualityDeviationService) {
        self.deviation = deviation
        self.batchID = batchID
        self.service = service
        note = deviation.note ?? ""
    }

    var isOpen: Bool { deviation.status == "open" }

    var canSubmit: Bool { canResolve && isOpen && !isSaving && !trimmedNote.isEmpty }

    var trimmedNote: String { note.trimmingCharacters(in: .whitespacesAndNewlines) }

    func start() async {
        canResolve = await service.canResolve()
    }

    func resolve() async {
        guard canSubmit else { return }
        isSaving = true
        notice = nil
        defer { isSaving = false }
        do {
            deviation = try await service.resolve(batchID: batchID, deviationID: deviation.id, note: trimmedNote)
        } catch let failure as TankWriteFailure {
            await show(failure)
        } catch is CancellationError {
            return
        } catch {
            notice = .failed
        }
    }

    private func show(_ failure: TankWriteFailure) async {
        if failure.status == 403 {
            notice = .forbidden
            return
        }
        // `resolved_read_only`: the record is already resolved with another note.
        let isConflict = failure.status == 409 || failure.status == 412
            || failure.codes.contains("resolved_read_only")
        guard isConflict else {
            notice = .failed
            return
        }
        notice = .changed
        let id = deviation.id
        let records = (try? await service.deviations(batchID: batchID)) ?? []
        if let fresh = records.first(where: { $0.id == id }) { deviation = fresh }
    }
}

/// The note field and the resolve button of an open record.
struct QualityDeviationResolveSection: View {
    @Bindable var store: QualityDeviationResolveStore

    var body: some View {
        if let notice = store.notice {
            Callout(tone: .error, title: UiText.text(notice.key))
                .accessibilityIdentifier("screen.e43.resolve.notice")
        }
        if store.isOpen, store.canResolve {
            Section(UiText.text("e43.resolve")) {
                TextField(noteLabel, text: $store.note, axis: .vertical)
                    .frame(minHeight: DemlemeMetric.controlHeight)
                    .accessibilityLabel(Text(noteLabel))
                    .accessibilityIdentifier("screen.e43.resolve.note")
                if store.trimmedNote.isEmpty {
                    Text(UiText.text("e43.note_required"))
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
                Button(UiText.text("e43.save")) {
                    Task { await store.resolve() }
                }
                .disabled(!store.canSubmit)
                .accessibilityIdentifier("screen.e43.resolve.save")
            }
        }
    }

    private var noteLabel: String {
        UiText.text("e43.note_label", ["record": QualityDeviationDisplay.kind(store.deviation.kind)])
    }
}
