import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

@testable import Demleme

private let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"
private let recordID = "0192f1c0-7a3b-7000-8000-0000000000d1"

private let itemJSON = """
{"kind":"recipe","id":"0192f1c0-7a3b-7000-8000-0000000000d1","name":"Citra Pale Ale",\
"deleted_at":"2026-12-20T10:00:00.123456Z","restorable_until":"2027-01-19T10:00:00Z"}
"""

private actor TrashTransport: ClientTransport {
    private(set) var requests: [(method: String, path: String)] = []

    private let sessionJSON = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b",\
    "step_up_at":null},"user":{"contact_email":"a@example.com","display_name":"A",\
    "id":"0192f1c0-7a3b-7000-8000-00000000000a"},"workspaces":[{"id":"\(workspaceID)",\
    "mode":"home","name":"Home","region":"us","status":"active","permissions":["recipe.view"],"shares":[]}]}
    """

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let path = request.path ?? ""
        requests.append((request.method.rawValue, path))
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if path.hasPrefix("/v1/me/session") { return (response, HTTPBody(sessionJSON)) }
        if request.method == .post { return (response, HTTPBody(itemJSON)) }
        return (response, HTTPBody("{\"items\":[\(itemJSON)],\"next_cursor\":\"c2\"}"))
    }
}

private actor FakeRecentlyDeletedService: RecentlyDeletedService {
    private var items: [RecentlyDeletedItem]
    private let restoreError: APIError?
    private(set) var pageCount = 0

    init(items: [RecentlyDeletedItem], restoreError: APIError? = nil) {
        self.items = items
        self.restoreError = restoreError
    }

    func page(cursor _: String?) async throws -> RecentlyDeletedPage {
        pageCount += 1
        return RecentlyDeletedPage(items: items, nextCursor: nil)
    }

    func restore(kind _: String, id: String) async throws {
        if let restoreError { throw restoreError }
        items.removeAll { $0.id == id }
    }
}

private let record = RecentlyDeletedItem(
    id: recordID,
    kind: "recipe",
    name: "Citra Pale Ale",
    deletedAt: Date(timeIntervalSince1970: 0),
    restorableUntil: Date(timeIntervalSince1970: 86_400)
)

@MainActor
struct RecentlyDeletedTests {
    private func makeService(_ transport: TrashTransport) -> LiveRecentlyDeletedService {
        LiveRecentlyDeletedService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
    }

    @Test("The list sends the limit and the cursor and reads the page")
    func list() async throws {
        let transport = TrashTransport()
        let page = try await makeService(transport).page(cursor: "c1")

        #expect(page.nextCursor == "c2")
        #expect(page.items.first?.name == "Citra Pale Ale")
        let requests = await transport.requests
        let request = try #require(requests.last)
        #expect(request.method == "GET")
        #expect(request.path.hasPrefix("/v1/workspaces/\(workspaceID)/trash?"))
        #expect(request.path.contains("limit=50"))
        #expect(request.path.contains("cursor=c1"))
    }

    @Test("A restore posts to the record path")
    func restorePath() async throws {
        let transport = TrashTransport()
        try await makeService(transport).restore(kind: "recipe", id: recordID)

        let requests = await transport.requests
        let request = try #require(requests.last)
        #expect(request.method == "POST")
        #expect(request.path == "/v1/workspaces/\(workspaceID)/trash/recipe/\(recordID)/restore")
    }

    @Test("A restore removes the row")
    func restoreRemovesRow() async {
        let store = RecentlyDeletedStore(service: FakeRecentlyDeletedService(items: [record]))
        await store.load()

        await store.restore(record)

        #expect(store.items.isEmpty)
        #expect(store.phase == .empty)
    }

    @Test("409 shows that the time is over and loads the list again")
    func expired() async {
        let service = FakeRecentlyDeletedService(items: [record], restoreError: .unexpected(status: 409))
        let store = RecentlyDeletedStore(service: service)
        await store.load()

        await store.restore(record)

        #expect(store.notice == .expired)
        #expect(await service.pageCount == 2)
        #expect(store.phase == .ready)
    }

    @Test("An empty list is the empty state")
    func empty() async {
        let store = RecentlyDeletedStore(service: FakeRecentlyDeletedService(items: []))
        await store.load()
        #expect(store.phase == .empty)
    }
}
