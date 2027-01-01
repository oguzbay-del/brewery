@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime

/// Answers each operation with a fixed status and body, and records the requests.
actor DailyTransport: ClientTransport {
    struct Sent {
        let operationID: String
        let path: String
        let headers: HTTPFields
        let body: String
    }

    private(set) var sent: [Sent] = []
    private var answers: [String: (status: Int, json: String)]

    init(_ answers: [String: (status: Int, json: String)] = [:]) {
        self.answers = answers
    }

    func answer(_ operationID: String, status: Int = 200, json: String) {
        answers[operationID] = (status, json)
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var text = ""
        if let body {
            // The generated client writes pretty JSON (`"key" : value`). The tests compare `"key":value`.
            text = try await String(collecting: body, upTo: 1 << 20)
                .replacingOccurrences(of: "\" : ", with: "\":")
        }
        sent.append(Sent(operationID: operationID, path: request.path ?? "", headers: request.headerFields, body: text))
        let fallback: (status: Int, json: String) = operationID == "me_session_get"
            ? (200, Self.session)
            : (500, "{}")
        let answer = answers[operationID] ?? fallback
        // Status 0: no answer arrives (no connection).
        if answer.status == 0 { throw URLError(.notConnectedToInternet) }
        var response = HTTPResponse(status: .init(code: answer.status))
        response.headerFields[.contentType] = "application/json"
        return (response, HTTPBody(answer.json))
    }

    func requests(_ operationID: String) -> [Sent] {
        sent.filter { $0.operationID == operationID }
    }

    static let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"home","name":"Brewery",\
    "region":"us","status":"active","permissions":["recipe.edit"],"shares":[],"landing_screen":null}]}
    """

    static func services(_ transport: DailyTransport) -> (api: APIClient, workspace: WorkspaceResolver) {
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        return (api, WorkspaceResolver(api: api))
    }
}
