@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Answers the session and the stock receipt. The first receipts fail with 500.
private actor ReceiveTransport: ClientTransport {
    private(set) var keys: [String] = []
    private var failures: Int

    init(failures: Int) {
        self.failures = failures
    }

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var status = 200
        var json = Self.session
        if operationID == "stock_receive" {
            keys.append(request.headerFields[HTTPField.Name("Idempotency-Key")!] ?? "")
            status = failures > 0 ? 500 : 201
            json = failures > 0 ? "{}" : Self.movement
            failures -= 1
        }
        var response = HTTPResponse(status: .init(code: status))
        response.headerFields[.contentType] = "application/json"
        return (response, HTTPBody(json))
    }

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"home","name":"W",\
    "region":"us","status":"active","permissions":[],"shares":[],"landing_screen":null}]}
    """

    private static let movement = """
    {"movement":{"id":"0192f1c0-7a3b-7000-8000-000000000201","lot_id":"0192f1c0-7a3b-7000-8000-000000000202",\
    "kind":"receive","quantity":5,"occurred_at":"2026-12-24T10:00:00Z","created_at":"2026-12-24T10:00:00Z"},\
    "lot":{"id":"0192f1c0-7a3b-7000-8000-000000000202","ingredient_id":"0192f1c0-7a3b-7000-8000-000000000203",\
    "ingredient_name":"Citra","ingredient_kind":"hop","lot_code":"default","unit":"kg","quantity":5,\
    "created_at":"2026-12-24T10:00:00Z","updated_at":"2026-12-24T10:00:00Z","version":1},"warnings":[]}
    """
}

struct RetryKeysTests {
    private func signature(quantity: String = "5.0", workspaceID: String = "ws-1") -> RetryKeys.Signature {
        RetryKeys.Signature(
            operation: "stock_receive",
            workspaceID: workspaceID,
            values: ["ingredient_id": "i-1", "quantity": quantity]
        )
    }

    @Test("A failed write keeps its key; a successful write releases it")
    func keyLivesUntilSuccess() {
        let keys = RetryKeys()
        let first = keys.key(for: signature())
        #expect(keys.key(for: signature()) == first)

        keys.finish(signature())

        #expect(keys.key(for: signature()) != first)
    }

    @Test("Different content gets a different key")
    func contentChangesTheKey() {
        let keys = RetryKeys()
        let first = keys.key(for: signature())

        #expect(keys.key(for: signature(quantity: "6.0")) != first)
        #expect(keys.key(for: signature(workspaceID: "ws-2")) != first)
        #expect(keys.key(for: signature()) == first)
    }

    @Test("The end of the session removes all keys")
    func clearRemovesTheKeys() {
        let keys = RetryKeys()
        let first = keys.key(for: signature())

        keys.clear()

        #expect(keys.key(for: signature()) != first)
    }

    private func problem(_ status: Int, code: String = "x") -> APIError {
        .problem(code: code, status: status, requestId: nil, title: nil)
    }

    @Test("A final refusal releases the key; an error that a retry can repair keeps it")
    func refusalReleasesTheKey() async {
        for (error, released) in [
            (problem(422), true),
            (problem(409, code: "conflict"), true),
            (problem(409, code: "idempotency_in_progress"), false),
            (problem(401), false),
            (problem(408), false),
            (problem(429), false),
            (problem(503), false),
        ] {
            let keys = RetryKeys()
            let first = keys.key(for: signature())
            await #expect(throws: APIError.self) {
                try await keys.send(signature()) { _ in throw error }
            }
            #expect((keys.key(for: signature()) != first) == released, "status \(error.status)")
        }
    }

    @Test("A write that the server already committed counts as saved")
    func committedWorkIsSaved() async throws {
        let body = """
        {"type":"/errors/conflict","title":"Conflict","status":409,"code":"conflict","request_id":"r",\
        "errors":[{"field":"Idempotency-Key","code":"work_already_committed"}]}
        """
        let error = APIError.make(status: 409, body: Data(body.utf8), headerRequestId: nil)
        #expect(APIError.isAlreadySaved(error))
        let keys = RetryKeys()
        let first = keys.key(for: signature())

        try await keys.send(signature()) { _ in throw error }

        #expect(keys.key(for: signature()) != first)
    }

    @Test("A new form releases the keys of its operation only")
    func newFormReleasesTheKey() {
        let keys = RetryKeys()
        let receipt = keys.key(for: signature())
        let other = RetryKeys.Signature(operation: "recipe_create", workspaceID: "ws-1", values: ["name": "a"])
        let recipe = keys.key(for: other)

        keys.forget(operation: "stock_receive")

        #expect(keys.key(for: signature()) != receipt)
        #expect(keys.key(for: other) == recipe)
    }

    @Test("A retry of a failed stock receipt sends the same Idempotency-Key")
    func serviceRetrySendsTheSameHeader() async throws {
        let transport = ReceiveTransport(failures: 1)
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        let keys = RetryKeys()
        let values = ["ingredient_id": "0192f1c0-7a3b-7000-8000-000000000203", "quantity": "5"]
        // The views make the service again, so each attempt uses a new one.
        @Sendable func receive() async throws {
            let service = LivePhoneDeliveryService(api: api, workspace: WorkspaceResolver(api: api), retryKeys: keys)
            try await service.perform(
                route: PhoneDeliveryRoute(screen: .e31),
                operation: "stock_receive",
                values: values
            )
        }

        await #expect(throws: (any Error).self) { try await receive() }
        try await receive()
        try await receive()

        let sent = await transport.keys
        #expect(sent.count == 3)
        #expect(sent.first?.isEmpty == false)
        #expect(sent[0] == sent[1])
        #expect(sent[1] != sent[2])
    }
}
