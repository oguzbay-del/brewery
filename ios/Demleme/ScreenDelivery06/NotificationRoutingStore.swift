import Foundation
import Observation

/// Write request for the notification preference operation.
struct NotificationPreferenceWrite: Sendable, Equatable {
    let quietHours: String
    let dailySummary: String
    let combineEvents: Bool
    let priorities: [NotificationPriorityRule]
}

/// Write request for the notification shift operation.
struct NotificationShiftWrite: Sendable, Equatable {
    let shift: NotificationShift
}

/// Service boundary for E57. The concrete type calls the generated operations
/// `notificationpreference_put` and `notificationshift_put`.
protocol NotificationRoutingService: Sendable {
    func fetch() async throws -> NotificationRoutingModel
    func putPreference(_ write: NotificationPreferenceWrite) async throws
    func putShift(_ write: NotificationShiftWrite) async throws
}

enum NotificationRoutingServiceError: Error, Equatable, Sendable {
    case request(requestID: String?)
}

@MainActor
@Observable
final class NotificationRoutingStore {
    private(set) var phase: DeliveryScreenState<NotificationRoutingModel>
    var model: NotificationRoutingModel
    private(set) var isSaving = false
    let canWrite: Bool

    @ObservationIgnored private let service: any NotificationRoutingService
    @ObservationIgnored private var generation = 0

    init(service: any NotificationRoutingService, canWrite: Bool) {
        self.service = service
        self.canWrite = canWrite
        self.model = .empty
        self.phase = .loading
    }

    var canSave: Bool {
        canWrite && !isSaving
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let snapshot = try await service.fetch()
            try Task.checkCancellation()
            guard current == generation else { return }
            model = snapshot
            phase = snapshot.isEmpty ? .empty : .ready(snapshot)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func retry() async {
        await load()
    }

    func save() async {
        guard canSave else { return }
        generation += 1
        let current = generation
        isSaving = true
        do {
            try await service.putPreference(
                NotificationPreferenceWrite(
                    quietHours: model.quietHours,
                    dailySummary: model.dailySummary,
                    combineEvents: model.combineEvents,
                    priorities: model.priorities
                )
            )
            if model.showsBusinessControls {
                for shift in model.shifts {
                    try await service.putShift(NotificationShiftWrite(shift: shift))
                }
            }
            try Task.checkCancellation()
            guard current == generation else { return }
            isSaving = false
            phase = .ready(model)
        } catch {
            guard current == generation else { return }
            isSaving = false
            apply(error)
        }
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            return
        }
        let requestID: String?
        if let serviceError = error as? NotificationRoutingServiceError,
           case let .request(id) = serviceError {
            requestID = id
        } else {
            requestID = nil
        }
        phase = .failed(requestID: requestID)
    }
}
