@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Answers the session read and the approval box read (`recipe_review_queue`).
private struct QueueTransport: ClientTransport {
    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        switch operationID {
        case "me_session_get":
            return (response, HTTPBody(Self.session))
        case "recipe_review_queue":
            return (response, HTTPBody(Self.queue))
        default:
            return (HTTPResponse(status: .notFound), nil)
        }
    }

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brewery",\
    "region":"us","status":"active","permissions":["recipe.approve"],"shares":[],"landing_screen":null}]}
    """

    private static let queue = """
    {"items":[{"version_id":"0192f1c0-7a3b-7000-8000-00000000000e",\
    "recipe_id":"0192f1c0-7a3b-7000-8000-00000000000f","recipe_name":"Pale Ale","number":3,\
    "review_state":"in_review","requested_by":null,"requested_at":"2026-12-01T09:00:00Z","version":4},\
    {"version_id":"0192f1c0-7a3b-7000-8000-000000000010",\
    "recipe_id":"0192f1c0-7a3b-7000-8000-000000000011","recipe_name":"Stout","number":1,\
    "review_state":"approved","requested_by":null,"requested_at":"2026-12-02T09:00:00Z","version":2}]}
    """
}

struct IPadE20ApprovalServiceTests {
    @Test("The approval box reads recipe_review_queue")
    func readsTheQueue() async throws {
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: QueueTransport())
        let versions = try await LiveIPadE20ApprovalService(api: api).pendingVersions()
        #expect(versions.map(\.id) == [
            "0192f1c0-7a3b-7000-8000-00000000000e",
            "0192f1c0-7a3b-7000-8000-000000000010",
        ])
        #expect(versions.map(\.recipeName) == ["Pale Ale", "Stout"])
        #expect(versions.map(\.status) == ["in_review", "approved"])
        #expect(versions.first?.version == "3")
        #expect(versions.first?.updatedAt == "2026-12-01T09:00:00Z")
    }
}
