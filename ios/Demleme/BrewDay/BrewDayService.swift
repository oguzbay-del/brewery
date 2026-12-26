import Foundation
import OpenAPIRuntime

/// Brew-day operations of the server: steps, package, step write and measurement create.
/// The service does no calculation. The server calculates the package.
protocol BrewDayService: Sendable {
    func steps(batchID: String) async throws -> [BrewDayStep]
    /// The newest package, or `nil` when the batch has none.
    func latestPackage(batchID: String) async throws -> BrewDayPackage?
    func createPackage(batchID: String) async throws -> BrewDayPackage
    /// Writes a step status. `version` becomes `If-Match`; `nil` sends no `If-Match`
    /// (the server then keeps the newest write for each field).
    func updateStep(batchID: String, change: BrewDayStepChange, version: Int?) async throws -> BrewDayStep
    func send(batchID: String, measurements: [BrewDayMeasurement]) async throws
    /// Saves the handoff readings and then moves the batch to fermentation. The two calls run in
    /// order: the transition does not run when the reading save fails. When the save passes and
    /// the transition fails, the error is `FermentationHandoffTransitionError`.
    func handoff(batchID: String, readings: FermentationHandoffReadings, stamp: FermentationHandoffStamp) async throws
    /// Moves a batch whose handoff readings are already saved. Used for a retry after a failed
    /// transition.
    func moveToFermentation(batchID: String) async throws
}

enum BrewDayServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

/// Ids and time of the two handoff readings. A retry sends the same stamp, so the server
/// stores each reading once.
struct FermentationHandoffStamp: Equatable, Sendable {
    let gravityID: String
    let volumeID: String
    let measuredAt: Date
}

/// The handoff readings are saved, but the batch did not move to fermentation.
struct FermentationHandoffTransitionError: Error, Equatable, Sendable {}

/// The batch stage that the handoff moves the batch to.
enum BrewDayTransition {
    static let fermenting = "fermenting"
}

/// True when the error is a lost or missing connection, not an answer of the server.
enum BrewDayConnection {
    static func isOffline(_ error: any Error) -> Bool {
        if APIError.unwrap(error) != nil { return false }
        if error is URLError { return true }
        if let clientError = error as? ClientError { return isOffline(clientError.underlyingError) }
        return false
    }
}

struct LiveBrewDayService: BrewDayService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func steps(batchID: String) async throws -> [BrewDayStep] {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.batchstep_list(
                .init(path: .init(workspace_id: workspaceID, id: batchID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try BrewDayDecoding.steps(data)
    }

    func latestPackage(batchID: String) async throws -> BrewDayPackage? {
        let workspaceID = try await requireWorkspace()
        do {
            let data = try await capture {
                let output = try await api.client.brewdaypackage_latest(
                    .init(path: .init(workspace_id: workspaceID, id: batchID))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
            return try BrewDayDecoding.dayPackage(data)
        } catch {
            if APIError.unwrap(error)?.status == 404 { return nil }
            throw error
        }
    }

    func createPackage(batchID: String) async throws -> BrewDayPackage {
        let workspaceID = try await requireWorkspace()
        let idempotencyKey = UUID().uuidString.lowercased()
        let data = try await capture {
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.brewdaypackage_create(
                    .init(
                        path: .init(workspace_id: workspaceID, id: batchID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(.init())
                    )
                )
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
        return try BrewDayDecoding.dayPackage(data)
    }

    func updateStep(batchID: String, change: BrewDayStepChange, version: Int?) async throws -> BrewDayStep {
        let workspaceID = try await requireWorkspace()
        let patch = Components.Schemas.StepPatch(
            actual_end_at: change.status == .done ? change.at : nil,
            actual_start_at: change.status == .running ? change.at : nil,
            input_source: "manual",
            reason: change.reason,
            status: change.status.rawValue
        )
        // The generated header parameter percent-encodes the quotes of the entity tag, so the
        // middleware sets `If-Match` as it is.
        let ifMatch = version.map { "\"\($0)\"" }
        let data = try await capture {
            let output = try await APIClient.withHeaders(ifMatch: ifMatch) {
                try await api.client.batchstep_update(
                    .init(
                        path: .init(workspace_id: workspaceID, id: batchID, step_id: change.stepID),
                        body: .application_merge_hyphen_patch_plus_json(patch)
                    )
                )
            }
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try BrewDayDecoding.step(data: data)
    }

    func send(batchID: String, measurements: [BrewDayMeasurement]) async throws {
        guard !measurements.isEmpty else { return }
        let workspaceID = try await requireWorkspace()
        let items = measurements.map { item in
            Components.Schemas.NewMeasurement(
                id: item.id,
                kind: item.kind.rawValue,
                measured_at: item.measuredAt,
                package_id: item.packageID,
                source: "manual",
                value: item.value
            )
        }
        let output = try await api.client.measurement_create(
            .init(
                path: .init(workspace_id: workspaceID, id: batchID),
                body: .json(.init(items: items))
            )
        )
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
    }

    func handoff(
        batchID: String,
        readings: FermentationHandoffReadings,
        stamp: FermentationHandoffStamp
    ) async throws {
        let workspaceID = try await requireWorkspace()
        let items = [
            Components.Schemas.NewMeasurement(
                id: stamp.gravityID,
                kind: BrewDayMeasurementKind.gravity.rawValue,
                measured_at: stamp.measuredAt,
                package_id: nil,
                source: "manual",
                value: readings.originalGravity
            ),
            Components.Schemas.NewMeasurement(
                id: stamp.volumeID,
                kind: BrewDayMeasurementKind.volume.rawValue,
                measured_at: stamp.measuredAt,
                package_id: nil,
                source: "manual",
                value: readings.volumeL
            ),
        ]
        // 1. Save the readings. 2. Move the batch. The transition runs only when the save passes.
        let saved = try await api.client.measurement_create(
            .init(
                path: .init(workspace_id: workspaceID, id: batchID),
                body: .json(.init(items: items))
            )
        )
        guard case .ok = saved else { throw APIError.unexpected(status: 0) }
        do {
            try await move(batchID: batchID, workspaceID: workspaceID)
        } catch {
            throw FermentationHandoffTransitionError()
        }
    }

    func moveToFermentation(batchID: String) async throws {
        let workspaceID = try await requireWorkspace()
        try await move(batchID: batchID, workspaceID: workspaceID)
    }
}

private extension LiveBrewDayService {
    func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw BrewDayServiceError.noWorkspace
        }
        return workspaceID
    }

    /// Reads the batch ETag after the readings are saved and moves the batch with `If-Match`.
    func move(batchID: String, workspaceID: String) async throws {
        let batchResponse = APIResponseCapture()
        do {
            try await APIClient.capturing(batchResponse) {
                let output = try await api.client.batch_get(
                    .init(path: .init(workspace_id: workspaceID, id: batchID))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        } catch {
            // The ETag is in the response headers even when the typed body decode fails.
            guard APIError.unwrap(error) == nil, !BrewDayConnection.isOffline(error) else { throw error }
        }
        guard let etag = batchResponse.etag else { throw BrewDayServiceError.unreadableResponse }
        _ = try await capture {
            let moved = try await APIClient.withHeaders(ifMatch: etag) {
                try await api.client.batch_transition(
                    .init(
                        path: .init(workspace_id: workspaceID, id: batchID),
                        headers: .init(If_hyphen_Match: etag),
                        body: .json(.init(to_stage: BrewDayTransition.fermenting))
                    )
                )
            }
            guard case .ok = moved else { throw APIError.unexpected(status: 0) }
        }
    }

    /// Runs `operation` and returns the raw body of its success response. The generated types
    /// read dates without fraction digits, but the server can send them; when only the typed
    /// decode fails, the raw body is still read here.
    func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        do {
            try await APIClient.capturing(response) {
                try await operation()
            }
        } catch {
            guard APIError.unwrap(error) == nil, !BrewDayConnection.isOffline(error), let data = response.data else {
                throw error
            }
            return data
        }
        guard let data = response.data else { throw BrewDayServiceError.unreadableResponse }
        return data
    }
}
