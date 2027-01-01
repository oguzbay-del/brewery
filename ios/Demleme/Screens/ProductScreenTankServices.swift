import Foundation

/// A vessel as the server sends it (`vessels_list`, `vessels_get`).
struct TankSummary: Identifiable, Equatable, Sendable, Decodable {
    let id: String
    let name: String?
    let code: String?
    let kind: String?
    let cleaningStatus: String?
    let capacityL: Double?
    let maxPressureBar: Double?
    let notes: String?
    /// The record version, for `If-Match`.
    var version: Int?
}

/// One change record of a vessel (`vessels_history`): which fields had another value before.
struct TankHistoryEntry: Identifiable, Equatable, Sendable {
    let id: String
    let recordVersion: Int
    let createdAt: Date
    let changedFields: [String]
}

struct TankDetail: Equatable, Sendable {
    let tank: TankSummary
    let history: [TankHistoryEntry]
}

/// E49 reads vessels only (owner decision K36). The batch list has no vessel link,
/// so the screen shows no batch, as the web does.
protocol TankDetailService: Sendable {
    func tanks() async throws -> [TankSummary]
    func detail(id: String) async throws -> TankDetail
}

private struct TankPage: Decodable {
    let items: [TankSummary]
}

/// Only the names of the previous values are used.
private struct IgnoredValue: Decodable {
    init(from _: any Decoder) throws {}
}

private struct TankHistoryItem: Decodable {
    let id: String
    let recordVersion: Int
    let createdAt: Date
    let previousValue: [String: IgnoredValue]?

    enum CodingKeys: String, CodingKey {
        case id
        case recordVersion = "record_version"
        case createdAt = "created_at"
        case previousValue = "previous_value"
    }
}

private struct TankHistoryPage: Decodable {
    let items: [TankHistoryItem]
}

struct LiveTankDetailService: TankDetailService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func tanks() async throws -> [TankSummary] {
        let workspaceID = try await requireWorkspace()
        var query = Operations.vessels_list.Input.Query()
        query.limit = 200
        let requestQuery = query
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.vessels_list(.init(path: .init(workspace_id: workspaceID), query: requestQuery))
        }
        guard case .ok = output, let data = capture.data else { throw ProductScreenServiceError.unreadableResponse }
        return try decode(TankPage.self, from: data).items
    }

    func detail(id: String) async throws -> TankDetail {
        let workspaceID = try await requireWorkspace()
        let tankCapture = APIResponseCapture()
        let tankOutput = try await APIClient.capturing(tankCapture) {
            try await api.client.vessels_get(.init(path: .init(workspace_id: workspaceID, id: id)))
        }
        guard case .ok = tankOutput, let tankData = tankCapture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        let historyCapture = APIResponseCapture()
        let historyOutput = try await APIClient.capturing(historyCapture) {
            try await api.client.vessels_history(.init(path: .init(workspace_id: workspaceID, id: id)))
        }
        guard case .ok = historyOutput, let historyData = historyCapture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        let tank = try decode(TankSummary.self, from: tankData)
        let entries = try history(historyData)
        return TankDetail(tank: tank, history: entries)
    }

    private func history(_ data: Data) throws -> [TankHistoryEntry] {
        // No key strategy: the dictionary keys are the field names of the contract.
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .rfc3339
        do {
            return try decoder.decode(TankHistoryPage.self, from: data).items.map {
                TankHistoryEntry(
                    id: $0.id,
                    recordVersion: $0.recordVersion,
                    createdAt: $0.createdAt,
                    changedFields: ($0.previousValue ?? [:]).keys.sorted()
                )
            }
        } catch {
            throw ProductScreenServiceError.unreadableResponse
        }
    }

    private func requireWorkspace() async throws -> String {
        guard let id = try await workspace.workspaceID() else { throw ProductScreenServiceError.noWorkspace }
        return id
    }
}
