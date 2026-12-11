import Foundation
import Observation

/// The body that the server receives for `ingredient_create` / `ingredient_update`.
/// Values come from the draft only. The device does not calculate values.
struct CustomIngredientRequest: Sendable, Equatable {
    var kind: IngredientKind
    var name: String
    var manufacturer: String
    var origin: String
    var notes: String
    var detail: [DeliveryEditableField]

    init(draft: CustomIngredientDraft) {
        kind = draft.kind
        name = draft.name.trimmingCharacters(in: .whitespacesAndNewlines)
        manufacturer = draft.manufacturer
        origin = draft.origin
        notes = draft.notes
        detail = draft.detail
    }
}

/// The server value that a successful create or update returns.
struct CustomIngredientSaved: Sendable, Equatable {
    let id: String
    let name: String
}

/// The generated client operations `ingredient_create` and `ingredient_update`.
protocol CustomIngredientService: Sendable {
    func create(_ request: CustomIngredientRequest) async throws -> CustomIngredientSaved
    func update(_ id: String, _ request: CustomIngredientRequest) async throws -> CustomIngredientSaved
}

enum CustomIngredientServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case request(requestID: String?)
}

@MainActor
@Observable
final class CustomIngredientStore {
    var draft: CustomIngredientDraft
    var canWrite: Bool

    private(set) var phase: DeliveryScreenState<CustomIngredientSaved> = .empty
    private(set) var saved: CustomIngredientSaved?

    @ObservationIgnored private let service: any CustomIngredientService
    @ObservationIgnored private var generation = 0

    init(
        draft: CustomIngredientDraft,
        canWrite: Bool = true,
        service: any CustomIngredientService
    ) {
        self.draft = draft
        self.canWrite = canWrite
        self.service = service
    }

    var isSaving: Bool {
        if case .loading = phase { return true }
        return false
    }

    var canSave: Bool {
        canWrite && !isSaving && draft.canSave
    }

    func save() async {
        guard canSave else { return }
        generation += 1
        let current = generation
        phase = .loading
        let request = CustomIngredientRequest(draft: draft)
        do {
            let result: CustomIngredientSaved
            if let existing = saved {
                result = try await service.update(existing.id, request)
            } else {
                result = try await service.create(request)
            }
            try Task.checkCancellation()
            guard current == generation else { return }
            saved = result
            phase = .ready(result)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            if let saved {
                phase = .ready(saved)
            } else {
                phase = .empty
            }
            return
        }
        if let serviceError = error as? CustomIngredientServiceError,
           serviceError == .noWorkspace {
            phase = .failed(requestID: nil)
            return
        }
        phase = .failed(requestID: CustomIngredientStore.requestID(from: error))
    }

    private static func requestID(from error: any Error) -> String? {
        if let serviceError = error as? CustomIngredientServiceError,
           case let .request(requestID) = serviceError {
            return requestID
        }
        if case let APIError.problem(_, _, requestID, _) = error {
            return requestID
        }
        return nil
    }
}
