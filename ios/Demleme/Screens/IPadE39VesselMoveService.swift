import CoreFoundation
import Foundation

protocol IPadE39VesselMoveService: Sendable {
    func load() async throws -> IPadE39VesselMoveSnapshot
    func transfer(_ request: IPadE39VesselMoveRequest) async throws -> IPadE39VesselMoveSnapshot
    /// `occurredAt` stays the same for a retry: the server compares the body of a repeated key.
    func transfer(
        _ request: IPadE39VesselMoveRequest,
        occurredAt: Date
    ) async throws -> IPadE39VesselMoveSnapshot
    /// True when the member has `batch.record`.
    func canRecord() async -> Bool
}

extension IPadE39VesselMoveService {
    func transfer(
        _ request: IPadE39VesselMoveRequest,
        occurredAt _: Date
    ) async throws -> IPadE39VesselMoveSnapshot {
        try await transfer(request)
    }

    func canRecord() async -> Bool { true }
}

/// The movement kinds of this screen (`VesselTransferKind`).
enum IPadE39VesselMoveKind: String, CaseIterable, Sendable {
    case transfer
    /// Into an occupied tank that holds a batch of the same recipe version.
    case merge
}

struct IPadE39VesselMoveRequest: Hashable, Sendable {
    let fromVesselID: String
    let toVesselID: String
    let amountL: Double
    var kind = IPadE39VesselMoveKind.transfer
    /// Volume lost in the movement (`loss_l`), from 0 to `amountL`. `nil` sends nothing.
    var lossL: Double?
}

/// The text of the optional loss field. The server does the volume arithmetic.
enum IPadE39VesselLoss: Equatable, Sendable {
    case empty
    case value(Double)
    case invalid

    /// - Parameter amountL: the moved volume, or `nil` while the amount field has no number.
    init(_ text: String, amountL: Double?, locale: Locale = .current) {
        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            self = .empty
            return
        }
        guard let loss = DailyInput.amount(text, locale: locale), loss >= 0, loss <= amountL ?? .infinity else {
            self = .invalid
            return
        }
        self = .value(loss)
    }

    var litres: Double? {
        if case let .value(loss) = self { return loss }
        return nil
    }
}

struct IPadE39VesselOccupancy: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let occupied: String?
    let capacity: String?
    let fillPercent: String?
    let status: String?
}

struct IPadE39VesselMoveSnapshot: Equatable, Sendable {
    let vessels: [IPadE39VesselOccupancy]
}

enum IPadE39VesselMoveServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveIPadE39VesselMoveService: IPadE39VesselMoveService {
    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    func canRecord() async -> Bool {
        let context = try? await workspace.context()
        return context?.permissions.contains("batch.record") ?? false
    }

    func load() async throws -> IPadE39VesselMoveSnapshot {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            var query = Operations.vessels_list.Input.Query()
            query.limit = 100
            let output = try await api.client.vessels_list(
                .init(path: .init(workspace_id: workspaceID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try decodeSnapshot(data)
    }

    func transfer(_ request: IPadE39VesselMoveRequest) async throws -> IPadE39VesselMoveSnapshot {
        try await transfer(request, occurredAt: Date())
    }

    func transfer(
        _ request: IPadE39VesselMoveRequest,
        occurredAt: Date
    ) async throws -> IPadE39VesselMoveSnapshot {
        let workspaceID = try await requireWorkspace()
        try await write(request, occurredAt: occurredAt, workspaceID: workspaceID)
        // The write is done. A failed read must not show it as failed.
        return (try? await load()) ?? IPadE39VesselMoveSnapshot(vessels: [])
    }
}

private extension LiveIPadE39VesselMoveService {
    func write(_ request: IPadE39VesselMoveRequest, occurredAt: Date, workspaceID: String) async throws {
        var values = [
            "kind": request.kind.rawValue,
            "from": request.fromVesselID,
            "to": request.toVesselID,
            "volume_l": String(request.amountL),
            "occurred_at": String(occurredAt.timeIntervalSince1970)
        ]
        values["loss_l"] = request.lossL.map { String($0) }
        let signature = RetryKeys.Signature(operation: "vessels_transfer", workspaceID: workspaceID, values: values)
        let api = api
        let retryKeys = retryKeys
        let response = APIResponseCapture()
        do {
            try await APIClient.capturing(response) {
                try await retryKeys.send(signature) { idempotencyKey in
                    let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                        try await api.client.vessels_transfer(
                            .init(
                                path: .init(workspace_id: workspaceID, id: request.fromVesselID),
                                headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                                body: .json(
                                    .init(
                                        kind: request.kind == .merge ? .merge : .transfer,
                                        loss_l: request.lossL,
                                        occurred_at: occurredAt,
                                        target_vessel_id: request.toVesselID,
                                        volume_l: request.amountL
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
}

private extension LiveIPadE39VesselMoveService {
    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE39VesselMoveServiceError.noWorkspace
        }
        return workspaceID
    }

    private func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE39VesselMoveServiceError.unreadableResponse
        }
        return data
    }

    private func decodeSnapshot(_ data: Data) throws -> IPadE39VesselMoveSnapshot {
        let object = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        let records = object?["items"] as? [[String: Any]] ?? []
        let live = records.filter { !($0["deleted_at"] is String) }
        return IPadE39VesselMoveSnapshot(vessels: live.map(IPadE39VesselOccupancy.init))
    }
}

private extension IPadE39VesselOccupancy {
    init(_ object: [String: Any]) {
        let id = Self.scalar(object["id"])
            ?? Self.scalar(object["vessel_id"])
            ?? UUID().uuidString
        let name = Self.scalar(object["name"])
            ?? Self.scalar(object["title"])
            ?? Self.scalar(object["code"])
            ?? id

        self.init(
            id: id,
            name: name,
            occupied: Self.first(
                object,
                keys: ["occupied_l", "volume_l", "current_volume_l", "occupancy_l"]
            ),
            capacity: Self.first(
                object,
                keys: ["capacity_l", "volume_capacity_l"]
            ),
            fillPercent: Self.first(
                object,
                keys: ["fill_percent", "occupancy_percent", "percent"]
            ),
            status: Self.first(object, keys: ["status", "state"])
        )
    }

    private static func first(_ object: [String: Any], keys: [String]) -> String? {
        for key in keys {
            if let value = scalar(object[key]) {
                return value
            }
        }
        return nil
    }

    private static func scalar(_ value: Any?) -> String? {
        switch value {
        case let value as String:
            value
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            value.boolValue ? "true" : "false"
        case let value as NSNumber:
            NumberFormatter.localizedString(from: value, number: .decimal)
        default:
            nil
        }
    }
}
