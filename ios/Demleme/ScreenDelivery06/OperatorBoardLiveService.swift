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

private struct WireBoard: Decodable {
    let columns: [Column]
    let unassignedVessels: [Vessel]

    enum CodingKeys: String, CodingKey {
        case columns
        case unassignedVessels = "unassigned_vessels"
    }

    struct Column: Decodable {
        let stage: String
        let batches: [Batch]
    }

    struct Batch: Decodable {
        let id: String
        let name: String
        let vessel: Vessel?
        let day: Int
        let nextStep: String?

        var rowID: String {
            if let vessel { return "batch:\(id):vessel:\(vessel.id)" }
            return "batch:\(id)"
        }

        enum CodingKeys: String, CodingKey {
            case id = "batch_id"
            case name = "recipe_name"
            case vessel, day
            case nextStep = "next_step"
        }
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
                    stage: DeliveryText(key: "production_board.batch_stage_\(column.stage)", fallback: column.stage)
                        .localized(),
                    values: [
                        DeliveryLabelValue(
                            id: "day",
                            label: DeliveryText(key: "operator.stage_day", fallback: "Day in stage"),
                            value: String(batch.day)
                        ),
                    ],
                    task: batch.nextStep,
                    alertPriority: nil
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
