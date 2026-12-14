import Foundation
import Observation

enum IPadE17IngredientPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case loaded(IPadE17Ingredient)
    case permission(IPadScreenFailure)
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE17IngredientDetailStore {
    private(set) var phase: IPadE17IngredientPhase = .idle
    private(set) var isSaving = false
    private(set) var saveFailure: IPadScreenFailure?

    @ObservationIgnored private let service: any IPadE17IngredientDetailService
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var loaded: IPadE17Ingredient?

    init(service: any IPadE17IngredientDetailService) {
        self.service = service
    }

    func load(id: String) async {
        generation += 1
        let current = generation
        loaded = nil
        saveFailure = nil
        isSaving = false
        phase = .loading
        do {
            let ingredient = try await service.ingredient(id: id)
            try Task.checkCancellation()
            guard current == generation else { return }
            apply(ingredient)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func reload(id: String) async {
        await load(id: id)
    }

    /// Sends the new name. The server validates the name and returns the saved
    /// ingredient. A failed save keeps the loaded data on the screen.
    func save(name: String) async {
        guard let current = loaded else { return }
        let newName = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !newName.isEmpty, newName != current.name else { return }

        generation += 1
        let currentGeneration = generation
        isSaving = true
        saveFailure = nil
        do {
            let saved = try await service.update(current, name: newName)
            try Task.checkCancellation()
            guard currentGeneration == generation else { return }
            isSaving = false
            apply(saved)
        } catch {
            guard currentGeneration == generation else { return }
            isSaving = false
            guard !(error is CancellationError) else { return }
            saveFailure = Self.failure(from: error)
        }
    }

    private func apply(_ ingredient: IPadE17Ingredient) {
        loaded = ingredient
        phase = ingredient.isEmpty ? .empty : .loaded(ingredient)
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            phase = .idle
            return
        }
        let failure = Self.failure(from: error)
        switch failure {
        case .signInRequired, .forbidden, .noWorkspace:
            phase = .permission(failure)
        case .unavailable, .request:
            phase = .failed(failure)
        }
    }

    private static func failure(from error: any Error) -> IPadScreenFailure {
        if let serviceError = error as? IPadE17IngredientDetailServiceError,
           serviceError == .noWorkspace {
            return .noWorkspace
        }
        return IPadScreenFailure.from(error)
    }
}
