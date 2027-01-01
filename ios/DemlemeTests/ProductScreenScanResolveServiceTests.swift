@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor ScanResolveTransport: ClientTransport {
    private(set) var paths: [String] = []

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let path = request.path ?? ""
        paths.append(path)
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if path.hasPrefix("/v1/me/session") {
            return (response, HTTPBody(sessionJSON))
        }
        if path.contains("/scan/resolve") {
            return (response, HTTPBody(scanJSON))
        }
        throw ProductScreenServiceError.unreadableResponse
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"home","name":"Home","region":"us",\
        "status":"active","permissions":["batch.plan","recipe.view"],"shares":[]}]}
        """
    }

    private var scanJSON: String {
        """
        {"kind":"container","id":"c1","scan_code_id":"s1","label":"B-0002","actions":[],\
        "container":{"package_type_name":"Pale Ale","status":"planned"}}
        """
    }
}

struct ProductScreenScanResolveServiceTests {
    @Test func scanResolveShowsTargetFieldsOnly() async throws {
        let transport = ScanResolveTransport()
        let service = LiveScanResolveService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        let target = try await service.resolve(code: "B-0002")

        #expect(target.kind == "container")
        #expect(target.code == "B-0002")
        #expect(target.name == "Pale Ale")
        #expect(target.stage == "planned")
        let paths = await transport.paths
        #expect(paths.last?.contains("/scan/resolve") == true)
        #expect(paths.allSatisfy { !$0.contains("/labels") })
    }
}
