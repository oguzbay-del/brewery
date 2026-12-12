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

    init(model: ModeSeparationModel) {
        currentMode = model.currentMode
        homeFeatures = model.homeFeatures
        breweryFeatures = model.breweryFeatures
    }

    init(currentMode: KatalogMode, homeFeatures: [ModeFeature], breweryFeatures: [ModeFeature]) {
        self.currentMode = currentMode
        self.homeFeatures = homeFeatures
        self.breweryFeatures = breweryFeatures
    }

    var isEmpty: Bool {
        homeFeatures.isEmpty && breweryFeatures.isEmpty
    }
}

/// Server seam for E58. The concrete adapter maps this call to the generated
/// client operation `meta_modules_get` (`GET /v1/meta?workspace_id=`). The API has
/// no operation that changes the mode, so the screen is read-only.
protocol ModeSeparationService: Sendable {
    /// `meta_modules_get`
    func modules() async throws -> ModeSeparationSnapshot
}

/// Fixed service used by previews and snapshots. It returns the same value for
/// every call and does no calculation.
struct StaticModeSeparationService: ModeSeparationService {
    let snapshot: ModeSeparationSnapshot

    func modules() async throws -> ModeSeparationSnapshot {
        snapshot
    }
}

@MainActor
@Observable
final class ModeSeparationStore {
    private(set) var phase: DeliveryScreenState<ModeSeparationSnapshot>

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
