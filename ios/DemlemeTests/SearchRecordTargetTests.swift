@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor SearchTransport: ClientTransport {
    private(set) var paths: [String] = []
    private let status: HTTPResponse.Status

    init(status: HTTPResponse.Status = .ok) {
        self.status = status
    }

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if operationID == "me_session_get" { return (response, HTTPBody(session)) }
        paths.append(request.path ?? "")
        if status == .ok { return (response, HTTPBody(results)) }
        response.status = status
        response.headerFields[.contentType] = "application/problem+json"
        return (response, HTTPBody(#"{"code":"forbidden","status":403,"title":"Forbidden"}"#))
    }

    private var session: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brew",\
        "region":"us","status":"active","permissions":["recipe.view"],"shares":[]}]}
        """
    }

    private var results: String {
        """
        {"items":[{"type":"recipe","id":"0192f1c0-7a3b-7000-8000-000000000001","title":"House IPA",\
        "subtitle":null,"rank":0.5}]}
        """
    }
}

struct SearchRecordTargetTests {
    private func makeService(_ transport: SearchTransport) throws -> LiveIPadE36SearchService {
        let api = try APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport
        )
        return LiveIPadE36SearchService(api: api)
    }

    @Test("Each kind opens the screen that the web opens")
    func targets() {
        #expect(SearchRecordTarget(kind: "recipe", id: "r") == .recipe("r"))
        #expect(SearchRecordTarget(kind: "batch", id: "b") == .batch("b"))
        #expect(SearchRecordTarget(kind: "ingredient", id: "i") == .inventory)
        #expect(SearchRecordTarget(kind: "stock", id: "s") == .inventory)
    }

    @Test("A kind without a screen is not a button")
    func unknownKind() {
        #expect(SearchRecordTarget(kind: "vessel", id: "v") == nil)
        #expect(SearchRecordTarget(kind: nil, id: "v") == nil)
    }

    @Test("The iPhone row id gives the same target")
    func rowID() {
        #expect(SearchRecordTarget(rowID: "recipe:r") == .recipe("r"))
        #expect(SearchRecordTarget(rowID: "r") == nil)
    }

    @Test("The live search sends the query and keeps the kind of a hit")
    func liveSearch() async throws {
        let transport = SearchTransport()
        let snapshot = try await makeService(transport).search("ipa")

        let path = try #require(await transport.paths.first)
        #expect(path.hasPrefix("/v1/workspaces/0192f1c0-7a3b-7000-8000-00000000000c/search?"))
        #expect(path.contains("q=ipa"))
        #expect(snapshot.records.first?.kind == "recipe")
    }

    @Test("A refused search throws a 403")
    func forbidden() async throws {
        let transport = SearchTransport(status: .forbidden)
        let service = try makeService(transport)

        await #expect {
            try await service.search("ipa")
        } throws: { error in
            APIError.unwrap(error)?.status == 403
        }
    }
}
