import Foundation
import OpenAPIRuntime

enum OperatorBoardLiveError: Error, Equatable {
    case unreadableResponse
    case acknowledgementUnavailable
}

/// The production board endpoint is read-only and does not report alarms.
struct OperatorBoardLiveService: OperatorBoardService {
    let api: APIClient
    let workspaceID: String
    let operatorName: String

    func board() async throws -> OperatorScreenModel {
        let capture = APIResponseCapture()
        do {
            let output = try await APIClient.capturing(capture) {
                try await api.client.production_board_get(.init(path: .init(workspace_id: workspaceID)))
            }
            guard case .ok = output, let data = capture.data else {
                throw OperatorBoardLiveError.unreadableResponse
            }
            // Keep vessel data from the nullable object that the generated type can drop.
            let board = try JSONDecoder().decode(WireBoard.self, from: data)
            return board.model(operatorName: operatorName)
        } catch let error as ClientError {
            if let apiError = APIError.unwrap(error) { throw apiError }
            if error.underlyingError is DecodingError { throw OperatorBoardLiveError.unreadableResponse }
            throw error
        } catch is DecodingError {
            throw OperatorBoardLiveError.unreadableResponse
        }
    }

    func acknowledge(alertID _: String) async throws -> OperatorScreenModel {
        // No endpoint is defined for acknowledging the board's alerts.
        throw OperatorBoardLiveError.acknowledgementUnavailable
    }
}

private struct WireBoardBatch: Decodable {
    let id: String
    let name: String
    let vessel: WireBoard.Vessel?
    let day: Int
    let nextStep: String?
    let lastReadingAt: String?
    let readingStale: Bool?

    var rowID: String {
        if let vessel { return "batch:\(id):vessel:\(vessel.id)" }
        return "batch:\(id)"
    }

    /// The time of the last reading when the server marks the reading as old.
    /// A missing `reading_stale` field means "not stale". The server decides.
    var staleReadingAt: Date? {
        guard readingStale == true, let lastReadingAt else { return nil }
        return WireTimestamp.date(lastReadingAt)
    }

    enum CodingKeys: String, CodingKey {
        case id = "batch_id"
        case name = "recipe_name"
        case vessel, day
        case nextStep = "next_step"
        case lastReadingAt = "last_reading_at"
        case readingStale = "reading_stale"
    }
}

/// Server times are RFC 3339, with or without fractional seconds.
private enum WireTimestamp {
    static func date(_ text: String) -> Date? {
        let plain = ISO8601DateFormatter()
        if let date = plain.date(from: text) { return date }
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return fractional.date(from: text)
    }
}

private struct WireBoard: Decodable {
    let columns: [Column]
    let unassignedVessels: [Vessel]

    enum CodingKeys: String, CodingKey {
        case columns
        case unassignedVessels = "unassigned_vessels"
    }

    struct Column: Decodable {
        let stage: String
        let batches: [WireBoardBatch]
    }

    struct Vessel: Decodable {
        let id: String
        let name: String
    }

    func model(operatorName: String) -> OperatorScreenModel {
        let active = columns.flatMap { column in
            column.batches.map { batch in
                OperatorTank(
                    id: batch.rowID,
                    vessel: batch.vessel?.name ?? "",
                    batch: batch.name,
                    stage: DeliveryText(
                        key: "production_board.batch_stage_\(column.stage)",
                        fallback: UiText.text("production_board.unknown_status")
                    ).localized(),
                    values: [
                        DeliveryLabelValue(
                            id: "day",
                            label: DeliveryText(key: "operator.stage_day", fallback: "Day in stage"),
                            value: String(batch.day)
                        ),
                    ],
                    task: batch.nextStep,
                    alertPriority: nil,
                    staleReadingAt: batch.staleReadingAt
                )
            }
        }
        let unassigned = unassignedVessels.map { vessel in
            OperatorTank(
                id: "vessel:\(vessel.id)",
                vessel: vessel.name,
                batch: "",
                stage: "",
                values: [],
                task: nil,
                alertPriority: nil
            )
        }
        return OperatorScreenModel(
            operatorName: operatorName,
            alerts: [],
            tanks: active + unassigned,
            canWrite: false
        )
    }
}
