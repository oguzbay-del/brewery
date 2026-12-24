import Foundation
import Observation

// MARK: - Transport shapes
//
// These shapes carry data to and from the server. The device does not
// calculate water chemistry. The server calculates the ion balance and
// returns the analysis text. The device shows the server values only.

struct WaterIonInput: Sendable, Equatable {
    let ion: String
    let amount: Double
}

struct WaterProfileInput: Sendable, Equatable {
    let name: String
    let reportDate: String
    let ions: [WaterIonInput]
    let documentLabel: String?

    init?(draft: WaterReportDraft) {
        let name = draft.profileName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return nil }
        var ions: [WaterIonInput] = []
        for field in draft.ions {
            // A Turkish keyboard writes a decimal comma.
            let text = field.value.trimmingCharacters(in: .whitespacesAndNewlines)
                .replacingOccurrences(of: ",", with: ".")
            if text.isEmpty { continue }
            guard let amount = Double(text), amount.isFinite else { return nil }
            ions.append(WaterIonInput(ion: field.id, amount: amount))
        }
        self.name = name
        self.reportDate = draft.reportDate
        self.ions = ions
        self.documentLabel = draft.documentLabel
    }
}

struct WaterIonValue: Sendable, Equatable, Identifiable {
    let id: String
    let amount: Double
    let unit: String
}

struct WaterProfileSnapshot: Sendable, Equatable {
    let id: String
    let name: String
    let reportDate: String
    let ions: [WaterIonValue]
    let serverAnalysis: String?
    let reminder: String?
    let documentLabel: String?
}

// MARK: - Service seam

/// The transport seam for E53. The concrete implementation calls the
/// generated client operations `water_profiles_create` and
/// `water_profiles_update`. The store depends on this protocol so the state
/// mapping is testable without a live network.
protocol WaterReportServing: Sendable {
    func create(_ input: WaterProfileInput) async throws -> WaterProfileSnapshot
    func update(id: String, input: WaterProfileInput) async throws -> WaterProfileSnapshot
}

// MARK: - Store

@MainActor
@Observable
final class WaterReportStore {
    var draft: WaterReportDraft
    private(set) var canWrite: Bool
    private(set) var state: DeliveryScreenState<WaterProfileSnapshot> = .empty

    @ObservationIgnored private let service: any WaterReportServing
    @ObservationIgnored private var savedID: String?
    @ObservationIgnored private var generation = 0

    init(
        draft: WaterReportDraft = .empty,
        canWrite: Bool = true,
        service: any WaterReportServing
    ) {
        self.draft = draft
        self.canWrite = canWrite
        self.service = service
    }

    var isSaving: Bool {
        if case .loading = state { return true }
        return false
    }

    var canSave: Bool {
        canWrite && !isSaving && draft.canSave
    }

    nonisolated func requestSave() {
        Task { @MainActor in
            await self.save()
        }
    }

    func save() async {
        guard canWrite, !isSaving else { return }
        guard let input = WaterProfileInput(draft: draft) else {
            state = .failed(requestID: nil)
            return
        }
        generation += 1
        let current = generation
        let existingID = savedID
        state = .loading
        do {
            let snapshot: WaterProfileSnapshot
            if let existingID {
                snapshot = try await service.update(id: existingID, input: input)
            } else {
                snapshot = try await service.create(input)
            }
            try Task.checkCancellation()
            guard current == generation else { return }
            savedID = snapshot.id
            state = .ready(snapshot)
        } catch {
            guard current == generation else { return }
            if error is CancellationError {
                state = .empty
                return
            }
            state = .failed(requestID: Self.requestID(from: error))
        }
    }

    static func requestID(from error: any Error) -> String? {
        APIError.unwrap(error)?.requestId
    }
}
