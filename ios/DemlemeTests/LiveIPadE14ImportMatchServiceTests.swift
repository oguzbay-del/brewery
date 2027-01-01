@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor ImportTransport: ClientTransport {
    private(set) var requests: [String] = []
    private var applied = false

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        let path = request.path ?? ""
        if path.hasPrefix("/v1/me/session") {
            return (response, HTTPBody(Self.session))
        }
        requests.append("\(request.method.rawValue) \(path)")
        if path.hasSuffix("/apply") {
            applied = true
            response.status = .created
            return (response, HTTPBody(Self.result))
        }
        if request.method == .post { response.status = .created }
        return (response, HTTPBody(Self.preview(status: applied ? "applied" : "parsed")))
    }

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brewery",
    "region":"us","status":"active","permissions":["recipe.edit"],"shares":[]}]}
    """

    private static func preview(status: String) -> String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-000000000001","format":"beerxml","status":"\(status)",
        "file_name":"pale.xml","equipment":[],"warnings":[],"recipes":[{"index":0,"name":"Pale Ale",
        "kind":"all_grain","source":{},"lines":[2,2,1,1],"warnings":[],"matches":[]}]}
        """
    }

    private static let result = """
    {"import_id":"0192f1c0-7a3b-7000-8000-000000000001","recipes":[],"equipment_ids":[],
    "mapping_decisions":{}}
    """
}

struct LiveIPadE14ImportMatchServiceTests {
    @Test("The upload sends the file name and apply reads the import again")
    func createAndApply() async throws {
        let transport = ImportTransport()
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        let service = LiveIPadE14ImportMatchService(api: api, workspace: WorkspaceResolver(api: api))
        let created = try await service.createImport(file: Data("<RECIPES/>".utf8), fileName: "pale.xml")
        #expect(created.job.sourceName == "pale.xml")
        #expect(created.matches.map(\.sourceName) == ["Pale Ale"])
        let applied = try await service.applyImport(id: created.job.id)
        #expect(applied.job.status == "applied")
        let requests = await transport.requests
        #expect(requests.count == 3)
        #expect(requests.first?.contains("file_name=pale.xml") == true)
        #expect(requests[1].hasSuffix("/apply"))
    }
}
