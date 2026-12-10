import Foundation
import Observation

/// What the current user can do with the equipment profile.
enum CalibrationAccess: Sendable, Equatable {
    /// The user can apply a suggestion.
    case readWrite
    /// The user can read the profile and the suggestions.
    case readOnly
    /// The server denied the request.
    case denied(reason: String)
}

/// The calibration result that the server returns.
struct CalibrationSnapshot: Sendable, Equatable {
    let equipmentName: String
    let metrics: [CalibrationMetric]
    let suggestions: [CalibrationSuggestion]
    let access: CalibrationAccess

    init(
        equipmentName: String,
        metrics: [CalibrationMetric],
        suggestions: [CalibrationSuggestion],
        access: CalibrationAccess = .readWrite
    ) {
        self.equipmentName = equipmentName
        self.metrics = metrics
        self.suggestions = suggestions
        self.access = access
    }

    /// The view model of the screen.
    var model: CalibrationScreenModel {
        CalibrationScreenModel(
            equipmentName: equipmentName,
            metrics: metrics,
            suggestions: suggestions
        )
    }

    /// True when the server returns no metric and no suggestion.
    var isEmpty: Bool {
        metrics.isEmpty && suggestions.isEmpty
    }

    /// True when the user can apply a suggestion.
    var canWrite: Bool {
        access == .readWrite
    }

    /// Return a copy without the ignored suggestion.
    func removing(suggestionID: String) -> CalibrationSnapshot {
        CalibrationSnapshot(
            equipmentName: equipmentName,
            metrics: metrics,
            suggestions: suggestions.filter { $0.id != suggestionID },
            access: access
        )
    }
}

/// The server operations that the calibration screen uses.
///
/// A live implementation calls the `equipment_calibrate` operation to read the
/// profile and the suggestions. It calls the `measurement_create` operation
/// when the user applies a suggestion. The server does all calculations.
protocol CalibrationServicing: Sendable {
    func snapshot(equipmentID: String) async throws -> CalibrationSnapshot
    func apply(
        suggestion: CalibrationSuggestion,
        equipmentID: String
    ) async throws -> CalibrationSnapshot
}

/// The known failures of the calibration service.
enum CalibrationServiceError: Error, Equatable, Sendable {
    case signInRequired
    case forbidden
    case noWorkspace
    case unavailable(requestID: String?)
    case request(requestID: String?)
}

@MainActor
@Observable
final class CalibrationStore {
    private(set) var phase: DeliveryScreenState<CalibrationSnapshot> = .loading
    private(set) var canWrite = false

    @ObservationIgnored private let equipmentID: String
    @ObservationIgnored private let service: any CalibrationServicing
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var snapshot: CalibrationSnapshot?

    init(equipmentID: String, service: any CalibrationServicing) {
        self.equipmentID = equipmentID
        self.service = service
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        canWrite = false
        do {
            let next = try await service.snapshot(equipmentID: equipmentID)
            try Task.checkCancellation()
            guard current == generation else { return }
            present(next)
        } catch {
            guard current == generation else { return }
            fail(error)
        }
    }

    func reload() async {
        await load()
    }

    func apply(_ suggestion: CalibrationSuggestion) async {
        guard canWrite else { return }
        generation += 1
        let current = generation
        do {
            let next = try await service.apply(
                suggestion: suggestion,
                equipmentID: equipmentID
            )
            try Task.checkCancellation()
            guard current == generation else { return }
            present(next)
        } catch {
            guard current == generation else { return }
            fail(error)
        }
    }

    func ignore(_ suggestion: CalibrationSuggestion) {
        guard let snapshot else { return }
        present(snapshot.removing(suggestionID: suggestion.id))
    }

    private func present(_ next: CalibrationSnapshot) {
        snapshot = next
        canWrite = next.canWrite
        phase = next.isEmpty ? .empty : .ready(next)
    }

    private func fail(_ error: any Error) {
        if error is CancellationError {
            if let snapshot {
                present(snapshot)
            }
            return
        }
        canWrite = false
        phase = .failed(requestID: Self.requestID(from: error))
    }

    /// Return the request ID of a server problem. Return nil for a local error.
    private static func requestID(from error: any Error) -> String? {
        guard let serviceError = error as? CalibrationServiceError else {
            return APIError.unwrap(error)?.requestId
        }
        switch serviceError {
        case .signInRequired, .forbidden, .noWorkspace:
            return nil
        case let .unavailable(requestID), let .request(requestID):
            return requestID
        }
    }
}
