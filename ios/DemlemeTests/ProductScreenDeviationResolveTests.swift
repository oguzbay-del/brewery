@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor ResolveTransport: ClientTransport {
    private(set) var requests: [String] = []
    private(set) var bodies: [String] = []
    private let status: HTTPResponse.Status

    init(status: HTTPResponse.Status = .ok) {
        self.status = status
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if operationID == "me_session_get" { return (response, HTTPBody(session)) }
        if operationID == "batchdeviation_list" {
            return (response, HTTPBody(#"{"items":[\#(record("resolved"))]}"#))
        }
        requests.append("\(request.method.rawValue) \(request.path ?? "")")
        if let body {
            bodies.append(try await String(collecting: body, upTo: 1 << 16))
        }
        if status == .ok { return (response, HTTPBody(record("resolved"))) }
        response.status = status
        response.headerFields[.contentType] = "application/problem+json"
        let code = status == .forbidden ? "forbidden" : "conflict"
        return (response, HTTPBody(#"{"code":"\#(code)","status":\#(status.code),"title":"Refused"}"#))
    }

    private var session: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brew",\
        "region":"us","status":"active","permissions":["batch.record"],"shares":[]}]}
        """
    }

    private func record(_ status: String) -> String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-000000000001","kind":"gravity_miss","line_ref":null,\
        "planned":1.052,"actual":1.046,"percent":null,"status":"\(status)","note":"Checked",\
        "opened_at":"2026-11-28T12:00:00Z","resolved_at":"2026-11-29T09:00:00Z",\
        "resolved_by":"0192f1c0-7a3b-7000-8000-00000000000a"}
        """
    }
}

@MainActor
struct ProductScreenDeviationResolveTests {
    private let open = QualityDeviation(
        id: "0192f1c0-7a3b-7000-8000-000000000001",
        kind: "gravity_miss",
        lineRef: nil,
        planned: 1.052,
        actual: 1.046,
        percent: nil,
        status: "open",
        note: nil,
        openedAt: Date(timeIntervalSince1970: 0),
        resolvedAt: nil
    )

    private func makeStore(_ transport: ResolveTransport) throws -> QualityDeviationResolveStore {
        let api = try APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport
        )
        let service = LiveQualityDeviationService(api: api, workspace: WorkspaceResolver(api: api))
        return QualityDeviationResolveStore(
            deviation: open,
            batchID: "0192f1c0-7a3b-7000-8000-00000000000e",
            service: service
        )
    }

    @Test("Resolve patches the record with the status and the note")
    func resolves() async throws {
        let transport = ResolveTransport()
        let store = try makeStore(transport)
        await store.start()
        store.note = " Checked "
        await store.resolve()

        let request = try #require(await transport.requests.first)
        #expect(request.hasPrefix("PATCH "))
        #expect(request.hasSuffix(
            "/batches/0192f1c0-7a3b-7000-8000-00000000000e/deviations/0192f1c0-7a3b-7000-8000-000000000001"
        ))
        let body = try #require(await transport.bodies.first)
        #expect(body.contains("\"resolved\""))
        #expect(body.contains("\"Checked\""))
        #expect(store.deviation.status == "resolved")
        #expect(store.notice == nil)
    }

    @Test("A record cannot be resolved without a note")
    func needsNote() async throws {
        let transport = ResolveTransport()
        let store = try makeStore(transport)
        await store.start()
        await store.resolve()

        #expect(!store.canSubmit)
        let requests = await transport.requests
        #expect(requests.isEmpty)
    }

    @Test("A 403 keeps the record open and tells the user")
    func forbidden() async throws {
        let store = try makeStore(ResolveTransport(status: .forbidden))
        await store.start()
        store.note = "Checked"
        await store.resolve()

        #expect(store.notice == .forbidden)
        #expect(store.isOpen)
    }

    @Test("A conflict reads the record again")
    func conflict() async throws {
        let store = try makeStore(ResolveTransport(status: .conflict))
        await store.start()
        store.note = "Checked"
        await store.resolve()

        #expect(store.notice == .changed)
        #expect(store.deviation.status == "resolved")
    }
}
