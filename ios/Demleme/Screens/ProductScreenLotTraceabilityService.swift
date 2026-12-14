import Foundation

struct LotMovement: Equatable, Identifiable, Sendable {
    let id: String
    let kind: String
    let quantity: Double
    let unit: String
    let occurredAt: String?
    let note: String?
}

struct LotContainer: Equatable, Identifiable, Sendable {
    let id: String
    let code: String
    let status: String
    let location: String?
}

struct LotTraceabilityResult: Equatable, Sendable {
    let movements: [LotMovement]
    let containers: [LotContainer]
}

protocol LotTraceabilityService: Sendable {
    func trace(lotID: String) async throws -> LotTraceabilityResult
}

struct LiveLotTraceabilityService: LotTraceabilityService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func trace(lotID: String) async throws -> LotTraceabilityResult {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.lot_trace_get(
                .init(path: .init(workspace_id: workspaceID, lot_id: lotID))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        let trace = try decode(LotTraceDTO.self, from: data)
        return LotTraceabilityResult(
            movements: trace.movements.map { $0.result(unit: trace.lot.unit) },
            containers: trace.containers.items.map(\.result)
        )
    }
}

private struct LotTraceDTO: Decodable {
    struct Movement: Decodable {
        let id: String
        let kind: String
        let quantity: Double
        let occurredAt: String
        let reason: String?

        func result(unit: String) -> LotMovement {
            .init(
                id: id,
                kind: kind,
                quantity: quantity,
                unit: unit,
                occurredAt: occurredAt,
                note: reason
            )
        }
    }

    struct Container: Decodable {
        let id: String
        let serialNumber: String
        let status: String

        var result: LotContainer {
            .init(id: id, code: serialNumber, status: status, location: nil)
        }
    }

    struct ContainerPage: Decodable {
        let items: [Container]
    }

    struct Lot: Decodable {
        let unit: String
    }

    let lot: Lot
    let movements: [Movement]
    let containers: ContainerPage
}

#if DEBUG
struct FixtureLotTraceabilityService: LotTraceabilityService {
    let result: LotTraceabilityResult

    func trace(lotID _: String) async throws -> LotTraceabilityResult {
        result
    }
}
#endif
