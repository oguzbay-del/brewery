@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor AuditTransport: ClientTransport {
    private(set) var paths: [String] = []
    private let hasWorkspace: Bool
    private let nextCursor: String

    init(hasWorkspace: Bool = true, nextCursor: String = "\"c2\"") {
        self.hasWorkspace = hasWorkspace
        self.nextCursor = nextCursor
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
        return (response, HTTPBody(page))
    }

    private var session: String {
        let workspace = """
        {"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brew","region":"us",\
        "status":"active","permissions":["workspace.manage"],"shares":[],"landing_screen":null}
        """
        return """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A",\
        "id":"0192f1c0-7a3b-7000-8000-00000000000a"},"workspaces":[\(hasWorkspace ? workspace : "")]}
        """
    }

    private var page: String {
        """
        {"items":[{"id":"0192f1c0-7a3b-7000-8000-000000000001","occurred_at":"2026-12-20T09:30:00.25Z",\
        "actor":{"id":"0192f1c0-7a3b-7000-8000-00000000000a","display_name":"Ada"},"action":"update",\
        "resource_type":"recipe","resource_id":"0192f1c0-7a3b-7000-8000-000000000002",\
        "summary":"Name changed","request_id":"r1","via":"app"}],"next_cursor":\(nextCursor)}
        """
    }
}

struct AuditLogServiceTests {
    private func service(_ transport: AuditTransport) throws -> LiveAuditLogService {
        let api = try APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport
        )
        return LiveAuditLogService(api: api)
    }

    @Test("The page sends the cursor and the limit and decodes the entries")
    func readsPage() async throws {
        let transport = AuditTransport()
        let page = try await service(transport).page(cursor: "c1")

        let path = try #require(await transport.paths.first)
        #expect(path.hasPrefix("/v1/workspaces/0192f1c0-7a3b-7000-8000-00000000000c/audit-entries?"))
        #expect(path.contains("cursor=c1"))
        #expect(path.contains("limit=50"))
        #expect(page.nextCursor == "c2")
        #expect(page.rows == [
            AuditLogRow(
                id: "0192f1c0-7a3b-7000-8000-000000000001",
                occurredAt: "2026-12-20T09:30:00.25Z",
                actorName: "Ada",
                action: "update",
                resourceType: "recipe",
                summary: "Name changed"
            ),
        ])
    }

    @Test("The last page has no next cursor and the first page sends none")
    func lastPage() async throws {
        let transport = AuditTransport(nextCursor: "null")
        let page = try await service(transport).page(cursor: nil)

        #expect(page.nextCursor == nil)
        let paths = await transport.paths
        #expect(paths.first?.contains("cursor=") == false)
    }

    @Test("No workspace gives an error and sends no audit request")
    func missingWorkspace() async throws {
        let transport = AuditTransport(hasWorkspace: false)
        let live = try service(transport)

        await #expect(throws: ProductScreenServiceError.noWorkspace) {
            _ = try await live.page(cursor: nil)
        }
        let paths = await transport.paths
        #expect(paths.isEmpty)
    }
}
