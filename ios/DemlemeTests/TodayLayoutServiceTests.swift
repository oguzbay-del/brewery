@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor LayoutTransport: ClientTransport {
    struct Record: Sendable {
        let method: String
        let body: String
        let ifMatch: String?
        let idempotencyKey: String?
    }

    private(set) var writes: [Record] = []
    private let hasView: Bool
    private let failsWrites: Bool

    init(hasView: Bool = true, failsWrites: Bool = false) {
        self.hasView = hasView
        self.failsWrites = failsWrites
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if (request.path ?? "").hasPrefix("/v1/me/session") {
            return (response, HTTPBody(Self.session))
        }
        if request.method == .get {
            let views = hasView ? Self.view : ""
            return (response, HTTPBody(#"{"views":[\#(views)]}"#))
        }
        var text = ""
        if let body {
            text = try await String(collecting: body, upTo: 1 << 20)
        }
        writes.append(
            Record(
                method: request.method.rawValue,
                body: text,
                ifMatch: request.headerFields[HTTPField.Name("If-Match")!],
                idempotencyKey: request.headerFields[HTTPField.Name("Idempotency-Key")!]
            )
        )
        if failsWrites {
            response.status = .init(code: 412)
            response.headerFields[.contentType] = "application/problem+json"
            return (response, HTTPBody(#"{"code":"precondition_failed","status":412,"request_id":"req-1"}"#))
        }
        response.status = .init(code: request.method == .post ? 201 : 200)
        return (response, HTTPBody(Self.view))
    }

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brewery",
    "region":"us","status":"active","permissions":[],"shares":[]}]}
    """

    private static let view = """
    {"id":"0192f1c0-7a3b-7000-8000-000000000020","name":"Brew day","page":"today","scope":"user",
    "version":3,"is_default":true,"cards":[
    {"card_type":"tasks","position":0,"config":{}},
    {"card_type":"fermentation_chart","position":1,"config":{"vessel_ids":["v-1"]}}]}
    """
}

@MainActor
struct TodayLayoutServiceTests {
    private func makeService(_ transport: LayoutTransport) -> LiveTodayLayoutService {
        LiveTodayLayoutService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport),
            locale: .en
        )
    }

    @Test func loadGivesTheCardsAndTheOtherCardTypes() async throws {
        let model = try await makeService(LayoutTransport()).load()

        #expect(model.cards.map(\.id) == ["tasks", "fermentation_chart"])
        #expect(model.availableCards.count == 8)
        #expect(model.savedViews.map(\.title) == ["Brew day"])
        #expect(model.name == "Brew day")
    }

    @Test func layoutActionsAddRemoveAndSortCards() async throws {
        var model = try await makeService(LayoutTransport()).load()
        let alerts = try #require(model.availableCards.first { $0.id == "alerts" })

        model.add(alerts)
        #expect(model.cards.map(\.id) == ["tasks", "fermentation_chart", "alerts"])

        model.move(fromOffsets: IndexSet(integer: 2), toOffset: 0)
        #expect(model.cards.map(\.id) == ["alerts", "tasks", "fermentation_chart"])

        model.remove(atOffsets: IndexSet(integer: 1))
        #expect(model.cards.map(\.id) == ["alerts", "fermentation_chart"])
        #expect(model.availableCards.contains { $0.id == "tasks" })
    }

    @Test func updateSendsAllCardsWithTheRawIfMatch() async throws {
        let transport = LayoutTransport()
        let service = makeService(transport)
        var model = try await service.load()
        model.move(fromOffsets: IndexSet(integer: 1), toOffset: 0)

        _ = try await service.update(model)

        let writes = await transport.writes
        #expect(writes.map(\.method) == ["PATCH"])
        #expect(writes.map(\.ifMatch) == ["\"3\""])
        let body = try #require(writes.first?.body)
        let patch = try JSONDecoder().decode(Components.Schemas.DashboardViewPatch.self, from: Data(body.utf8))
        #expect(patch.cards?.map(\.card_type) == [.fermentation_chart, .tasks])
        #expect(patch.cards?.map(\.position) == [0, 1])
        #expect(body.contains("vessel_ids"))
    }

    @Test func updateWithoutASavedViewCreatesOne() async throws {
        let transport = LayoutTransport(hasView: false)
        let service = makeService(transport)
        var model = try await service.load()
        #expect(!model.isEmpty)
        model.name = "Mine"

        _ = try await service.update(model)

        let writes = await transport.writes
        #expect(writes.map(\.method) == ["POST"])
        #expect(writes.first?.idempotencyKey != nil)
        let body = try #require(writes.first?.body)
        let created = try JSONDecoder().decode(Components.Schemas.NewDashboardView.self, from: Data(body.utf8))
        #expect(created.name == "Mine")
        #expect(created.page == .today)
        #expect(created.scope == .user)
    }

    @Test func failedSaveShowsTheRequestID() async throws {
        let service = makeService(LayoutTransport(failsWrites: true))
        let store = TodayLayoutStore(service: service)
        await store.load()
        let model = try #require(store.model)

        await store.save(model)

        guard case let .failed(requestID) = store.state else {
            Issue.record("Expected a failed state, got \(store.state)")
            return
        }
        #expect(requestID == "req-1")
    }
}
