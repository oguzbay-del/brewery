import CoreFoundation
import Foundation

protocol IPadE39VesselMoveService: Sendable {
    func load() async throws -> IPadE39VesselMoveSnapshot
    func transfer(_ request: IPadE39VesselMoveRequest) async throws -> IPadE39VesselMoveSnapshot
}

struct IPadE39VesselMoveRequest: Equatable, Sendable {
    let fromVesselID: String
    let toVesselID: String
    let amountL: Double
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

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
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
        let workspaceID = try await requireWorkspace()
        let idempotencyKey = UUID().uuidString
        let data = try await capture {
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.vessels_transfer(
                    .init(
                        path: .init(workspace_id: workspaceID, id: request.fromVesselID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(
                            .init(
                                kind: .transfer,
                                occurred_at: Date(),
                                target_vessel_id: request.toVesselID,
                                volume_l: request.amountL
                            )
                        )
                    )
                )
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
        return try decodeSnapshot(data)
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
        let raw = try JSONSerialization.jsonObject(with: data)
        var object = raw as? [String: Any] ?? [:]

        if let transfer = object["transfer"] as? [String: Any] {
            object = transfer
        }

        var records: [[String: Any]] = []
        if let array = raw as? [[String: Any]] {
            records = array
        } else if let array = Self.firstArray(
            in: object,
            keys: ["occupancies", "vessels", "items"]
        ) {
            records = array
        }

        for key in ["from_vessel", "to_vessel", "source_vessel", "target_vessel", "source", "target"] {
            if let vessel = object[key] as? [String: Any] {
                records.append(vessel)
            }
        }

        let vessels = records.map(IPadE39VesselOccupancy.init)
        return IPadE39VesselMoveSnapshot(vessels: vessels)
    }

    private static func firstArray(
        in object: [String: Any],
        keys: [String]
    ) -> [[String: Any]]? {
        for key in keys {
            if let records = object[key] as? [[String: Any]] {
                return records
            }
        }
        return nil
    }
}

private extension IPadE39VesselOccupancy {
    init(_ object: [String: Any]) {
        let id = Self.scalar(object["id"])
            ?? Self.scalar(object["vessel_id"])
            ?? UUID().uuidString
        let name = Self.scalar(object["name"])
            ?? Self.scalar(object["title"])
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
