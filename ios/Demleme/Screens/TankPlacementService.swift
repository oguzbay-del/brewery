import Foundation

// The first placement of a batch in a tank (#1954), as in `web/src/batches/TankPlacement.tsx`.
// The server checks the tank, the batch and the volume.

/// One tank of the tank tour: the batch in it, or none.
struct TankPlacementTank: Decodable, Equatable, Identifiable, Sendable {
    let vesselID: String
    let vesselName: String
    let batchID: String?

    var id: String { vesselID }

    enum CodingKeys: String, CodingKey {
        case vesselID = "vessel_id"
        case vesselName = "vessel_name"
        case batchID = "batch_id"
    }
}

struct TankPlacementRequest: Equatable, Sendable {
    let vesselID: String
    let batchID: String
    let volumeL: Double
    let occurredAt: Date
}

protocol TankPlacementService: Sendable {
    /// True with `batch.record` and the production module.
    func canPlace() async -> Bool
    /// The tanks as they are now (`tank_tour_get`).
    func tanks() async throws -> [TankPlacementTank]
    /// `vessels_place`. A refusal is a `TankWriteFailure`.
    func place(_ request: TankPlacementRequest) async throws
}

struct LiveTankPlacementService: TankPlacementService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var retryKeys = RetryKeys.shared
    var now: @Sendable () -> Date = { Date() }

    func canPlace() async -> Bool {
        let context = try? await workspace.context()
        guard context?.permissions.contains("batch.record") == true else { return false }
        let modules = try? await LiveModulesService(api: api, workspace: workspace).loadModules()
        return ModuleAccess.resolve("production", in: modules ?? []) == .on
    }

    func tanks() async throws -> [TankPlacementTank] {
        let workspaceID = try await requireWorkspace()
        let date = Self.tourDate(now: now(), timeZone: .current)
        let response = APIResponseCapture()
        let client = api.client
        _ = try await APIClient.capturing(response) {
            try await client.tank_tour_get(
                .init(path: .init(workspace_id: workspaceID), query: .init(date: date))
            )
        }
        guard let data = response.data else { throw APIError.unexpected(status: 0) }
        return try JSONDecoder().decode(Tour.self, from: data).items
    }

    func place(_ request: TankPlacementRequest) async throws {
        let workspaceID = try await requireWorkspace()
        let signature = RetryKeys.Signature(
            operation: "vessels_place",
            workspaceID: workspaceID,
            values: [
                "vessel_id": request.vesselID,
                "batch_id": request.batchID,
                "volume_l": String(request.volumeL),
                "occurred_at": String(request.occurredAt.timeIntervalSince1970)
            ]
        )
        let api = api
        let retryKeys = retryKeys
        let response = APIResponseCapture()
        do {
            try await APIClient.capturing(response) {
                try await retryKeys.send(signature) { idempotencyKey in
                    let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                        try await api.client.vessels_place(
                            .init(
                                path: .init(workspace_id: workspaceID, id: request.vesselID),
                                headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                                body: .json(
                                    .init(
                                        batch_id: request.batchID,
                                        occurred_at: request.occurredAt,
                                        volume_l: request.volumeL
                                    )
                                )
                            )
                        )
                    }
                    guard case .created = output else { throw APIError.unexpected(status: 0) }
                }
            }
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            throw TankWriteFailure.from(error, body: response.errorBody)
        }
    }

    /// The next local day. The server gives the tanks at the end of the date in the time zone of
    /// the workspace; the end of the next day is never past, so the answer has the tanks of now.
    static func tourDate(now: Date, timeZone: TimeZone) -> String {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let next = calendar.date(byAdding: .day, value: 1, to: now) ?? now
        return next.formatted(Date.ISO8601FormatStyle(timeZone: timeZone).year().month().day())
    }

    private struct Tour: Decodable {
        let items: [TankPlacementTank]
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw APIError.unexpected(status: 0)
        }
        return workspaceID
    }
}
