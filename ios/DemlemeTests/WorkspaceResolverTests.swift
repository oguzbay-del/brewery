@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Answers `GET /v1/me/session` with one workspace.
private struct SessionTransport: ClientTransport {
    let mode: String
    let landingScreen: String?

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        let landing = landingScreen.map { "\"\($0)\"" } ?? "null"
        let json = """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"\(mode)","name":"Brewery",\
        "region":"us","status":"active","permissions":["field.view"],"landing_screen":\(landing)}]}
        """
        return (response, HTTPBody(json))
    }
}

struct WorkspaceResolverTests {
    private static let serverURL = URL(string: "https://api.example.test")!

    private func context(mode: String, landingScreen: String?) async throws -> WorkspaceContext? {
        let transport = SessionTransport(mode: mode, landingScreen: landingScreen)
        let api = APIClient(serverURL: Self.serverURL, transport: transport)
        return try await WorkspaceResolver(api: api).context()
    }

    @Test("The context copies mode and landing screen from the session")
    func copiesModeAndLanding() async throws {
        let context = try #require(try await context(mode: "business", landingScreen: "field"))
        #expect(context.id == "0192f1c0-7a3b-7000-8000-00000000000c")
        #expect(context.mode == "business")
        #expect(context.landingScreen == "field")
        #expect(context.permissions == ["field.view"])
        #expect(context.opensFieldView)
    }

    @Test("A null landing screen gives no field view")
    func nullLanding() async throws {
        let context = try #require(try await context(mode: "business", landingScreen: nil))
        #expect(context.landingScreen == nil)
        #expect(!context.opensFieldView)
    }

    @Test("The field landing in a Home workspace gives no field view")
    func homeModeNoFieldView() async throws {
        let context = try #require(try await context(mode: "home", landingScreen: "field"))
        #expect(!context.opensFieldView)
    }

    @Test("field.view alone does not select the field view")
    func permissionIsNotTheRole() {
        let context = WorkspaceContext(id: "w", permissions: ["field.view"], mode: "business")
        #expect(!context.opensFieldView)
    }
}
