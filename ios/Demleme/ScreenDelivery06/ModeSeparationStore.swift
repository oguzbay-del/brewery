import Foundation
import Observation

enum ModeSeparationServiceError: Error, Equatable, Sendable {
    case request(requestID: String?)
    case unavailable
}

struct ModeSeparationSnapshot: Sendable, Equatable {
    let currentMode: KatalogMode
    let homeFeatures: [ModeFeature]
    let breweryFeatures: [ModeFeature]
    let canWrite: Bool

    init(
        currentMode: KatalogMode,
        homeFeatures: [ModeFeature],
        breweryFeatures: [ModeFeature],
        canWrite: Bool
    ) {
        self.currentMode = currentMode
        self.homeFeatures = homeFeatures
        self.breweryFeatures = breweryFeatures
        self.canWrite = canWrite
    }

    init(model: ModeSeparationModel, canWrite: Bool) {
        self.init(
            currentMode: model.currentMode,
            homeFeatures: model.homeFeatures,
            breweryFeatures: model.breweryFeatures,
            canWrite: canWrite
        )
    }

    var isEmpty: Bool {
        homeFeatures.isEmpty && breweryFeatures.isEmpty
    }
}

struct ModeSeparationUpdate: Sendable, Equatable {
    let mode: KatalogMode
    let enabledFeatureIDs: [String]
}

/// Server seam for E58. The concrete adapter maps these calls to the generated
/// client operations `meta_modules_get` and `settings_update`.
protocol ModeSeparationService: Sendable {
    /// `meta_modules_get`
    func modules() async throws -> ModeSeparationSnapshot

    /// `settings_update`
    func update(_ request: ModeSeparationUpdate) async throws -> ModeSeparationSnapshot
}

/// Fixed service used by previews and snapshots. It returns the same value for
/// every call and does no calculation.
struct StaticModeSeparationService: ModeSeparationService {
    let snapshot: ModeSeparationSnapshot

    func modules() async throws -> ModeSeparationSnapshot {
        snapshot
    }

    func update(_ request: ModeSeparationUpdate) async throws -> ModeSeparationSnapshot {
        snapshot
    }
}

@MainActor
@Observable
final class ModeSeparationStore {
    private(set) var phase: DeliveryScreenState<ModeSeparationSnapshot>
    private(set) var isSaving = false
    private(set) var saveRequestID: String?

    @ObservationIgnored private let service: any ModeSeparationService
    @ObservationIgnored private var generation = 0

    init(
        service: any ModeSeparationService,
        initial: DeliveryScreenState<ModeSeparationSnapshot> = .loading
    ) {
        self.service = service
        self.phase = initial
    }

    var snapshot: ModeSeparationSnapshot? {
        if case let .ready(value) = phase {
            return value
        }
        return nil
    }

    var canWrite: Bool {
        snapshot?.canWrite ?? false
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let loaded = try await service.modules()
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = loaded.isEmpty ? .empty : .ready(loaded)
        } catch {
            guard current == generation else { return }
            if error is CancellationError {
                phase = .loading
                return
            }
            phase = .failed(requestID: Self.requestID(from: error))
        }
    }

    func save() async {
        guard let snapshot, snapshot.canWrite, !isSaving else { return }
        isSaving = true
        saveRequestID = nil
        let enabledFeatureIDs = snapshot.homeFeatures.compactMap { feature -> String? in
            if case .on = feature.access {
                return feature.id
            }
            return nil
        }
        do {
            let updated = try await service.update(
                ModeSeparationUpdate(
                    mode: snapshot.currentMode,
                    enabledFeatureIDs: enabledFeatureIDs
                )
            )
            phase = updated.isEmpty ? .empty : .ready(updated)
        } catch {
            saveRequestID = Self.requestID(from: error)
        }
        isSaving = false
    }

    private static func requestID(from error: any Error) -> String? {
        if let serviceError = error as? ModeSeparationServiceError,
           case let .request(requestID) = serviceError {
            return requestID
        }
        if case let APIError.problem(_, _, requestID, _) = error {
            return requestID
        }
        return nil
    }
}
