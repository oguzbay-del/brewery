@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

struct OperatorBoardLiveServiceTests {
    private let workspace = "0192f1c0-7a3b-7000-8000-00000000000c"

    @Test func mapsServerBoardAndNeverWritesAlarmAcknowledgement() async throws {
        let transport = BoardReadTransport(json: """
        {"columns":[{"stage":"fermenting","batches":[
          {"batch_id":"0192f1c0-7a3b-7000-8000-000000000001","recipe_name":"Pale Ale",
           "day":0,"vessel":{"id":"0192f1c0-7a3b-7000-8000-000000000011","name":"FV-1"},"next_step":"Dry hop"},
          {"batch_id":"0192f1c0-7a3b-7000-8000-000000000001","recipe_name":"Pale Ale",
           "day":0,"vessel":{"id":"0192f1c0-7a3b-7000-8000-000000000013","name":"FV-3"},"next_step":"Dry hop"},
          {"batch_id":"0192f1c0-7a3b-7000-8000-000000000002","recipe_name":"Stout",
           "day":3,"vessel":null,"next_step":null}
        ]}],"unassigned_vessels":[{"id":"0192f1c0-7a3b-7000-8000-000000000012","name":"FV-2"}]}
        """)
        let service = makeService(transport)
        let board = try await service.board()

        #expect(await transport.requests == ["GET /v1/workspaces/\(workspace)/production/board"])
        #expect(board.operatorName == "Operator A")
        #expect(board.tanks.map(\.vessel) == ["FV-1", "FV-3", "", "FV-2"])
        #expect(board.tanks.map(\.batch) == ["Pale Ale", "Pale Ale", "Stout", ""])
        #expect(Set(board.tanks.map(\.id)).count == 4)
        #expect(board.tanks.first?.values.first?.value == "0")
        #expect(board.tanks.first?.task == "Dry hop")
        #expect(board.tanks.allSatisfy { $0.alertPriority == nil })
        #expect(board.alerts.isEmpty)
        #expect(!board.canWrite)
        await #expect(throws: OperatorBoardLiveError.acknowledgementUnavailable) {
            try await service.acknowledge(alertID: "test")
        }
        #expect(await transport.requests.count == 1)
    }

    @Test func emptyResponseProducesAnEmptyBoard() async throws {
        let transport = BoardReadTransport(json: #"{"columns":[],"unassigned_vessels":[]}"#)
        let board = try await makeService(transport).board()
        #expect(board.isEmpty)
    }

    @Test func permissionFailureKeepsServerRequestID() async {
        let json = #"{"code":"forbidden","status":403,"title":"Forbidden","request_id":"board-403"}"#
        let transport = BoardReadTransport(json: json, status: .forbidden)
        let error = APIError.problem(code: "forbidden", status: 403, requestId: "board-403", title: "Forbidden")
        await #expect(throws: error) {
            try await makeService(transport).board()
        }
    }

    private func makeService(_ transport: BoardReadTransport) -> OperatorBoardLiveService {
        OperatorBoardLiveService(
            api: APIClient(serverURL: URL(string: "https://example.invalid")!, transport: transport),
            workspaceID: workspace,
            operatorName: "Operator A"
        )
    }
}

private actor BoardReadTransport: ClientTransport {
    private(set) var requests: [String] = []
    let json: String
    let status: HTTPResponse.Status

    init(json: String, status: HTTPResponse.Status = .ok) {
        self.json = json
        self.status = status
    }

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        requests.append("\(request.method.rawValue) \(request.path ?? "")")
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = "application/json"
        return (response, HTTPBody(json))
    }
}
