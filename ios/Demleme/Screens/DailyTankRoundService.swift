import Foundation

/// One vessel of the daily tank round, as the server sends it. The server decides the alerts.
struct TankRoundRow: Decodable, Equatable, Identifiable, Sendable {
    struct Alert: Decodable, Equatable, Sendable {
        let code: String
        let severity: String
    }

    struct Measurement: Decodable, Equatable, Sendable {
        let value: Double
        let unit: String
        let at: Date
    }

    struct NextTask: Decodable, Equatable, Sendable {
        let name: String
        let plannedEndAt: Date
    }

    let vesselId: String
    let vesselName: String
    let status: String
    let alerts: [Alert]
    let batchName: String?
    let daysInVessel: Int?
    let lastMeasurement: Measurement?
    let nextTask: NextTask?

    var id: String { vesselId }
}

enum DailyTankRoundServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

/// The API boundary of E45 (`tank_tour_get`).
protocol DailyTankRoundService: Sendable {
    /// The vessels of the tour on `date` (`YYYY-MM-DD`).
    func tour(date: String) async throws -> [TankRoundRow]
}

struct LiveDailyTankRoundService: DailyTankRoundService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func tour(date: String) async throws -> [TankRoundRow] {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw DailyTankRoundServiceError.noWorkspace
        }
        // Raw capture: the generated types drop the nullable `oneOf` objects of a row.
        let capture = APIResponseCapture()
        let client = api.client
        _ = try await APIClient.capturing(capture) {
            try await client.tank_tour_get(
                .init(path: .init(workspace_id: workspaceID), query: .init(date: date))
            )
        }
        guard let data = capture.data else { throw DailyTankRoundServiceError.unreadableResponse }
        return try Self.decode(data)
    }

    private struct Tour: Decodable {
        let items: [TankRoundRow]
    }

    static func decode(_ data: Data) throws -> [TankRoundRow] {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .rfc3339
        do {
            return try decoder.decode(Tour.self, from: data).items
        } catch {
            throw DailyTankRoundServiceError.unreadableResponse
        }
    }
}
