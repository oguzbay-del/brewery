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
        "region":"us","status":"active","permissions":["field.view"],"shares":[],"landing_screen":\(landing)}]}
        """
        return (response, HTTPBody(json))
    }
}

/// Answers `workspaces_create` with `201` and `me_session_get` with the new workspace. Records the create body.
private final class CreateTransport: ClientTransport, @unchecked Sendable {
    var createBody: [String: Any] = [:]

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let json: String
        let status: HTTPResponse.Status
        if operationID == "workspaces_create" {
            if let body {
                let data = try await Data(collecting: body, upTo: 1 << 16)
                createBody = try JSONSerialization.jsonObject(with: data) as? [String: Any] ?? [:]
            }
            status = .created
            json = """
            {"country":"US","created_at":"2026-11-13T10:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000d",\
            "mode":"home","name":"Garage","region":"us","time_zone":"America/New_York"}
            """
        } else {
            status = .ok
            json = """
            {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
            "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
            "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
            "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000d","mode":"home","name":"Garage",\
            "region":"us","status":"active","permissions":["recipe.edit"],"shares":[],"landing_screen":null}]}
            """
        }
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = "application/json"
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

    @Test("Create sends the form values and keeps the new workspace")
    func createKeepsNewWorkspace() async throws {
        let transport = CreateTransport()
        let api = APIClient(serverURL: Self.serverURL, transport: transport)
        let resolver = WorkspaceResolver(api: api)
        let input = WorkspaceCreateInput(
            name: "Garage",
            mode: .home,
            region: .us,
            country: "US",
            timeZone: "America/New_York"
        )
        let context = try await resolver.create(input)
        #expect(context.id == "0192f1c0-7a3b-7000-8000-00000000000d")
        #expect(context.permissions == ["recipe.edit"])
        #expect(transport.createBody["name"] as? String == "Garage")
        #expect(transport.createBody["mode"] as? String == "home")
        #expect(transport.createBody["region"] as? String == "us")
        #expect(transport.createBody["country"] as? String == "US")
        #expect(transport.createBody["time_zone"] as? String == "America/New_York")
        #expect(try await resolver.workspaceID() == "0192f1c0-7a3b-7000-8000-00000000000d")
    }
}
