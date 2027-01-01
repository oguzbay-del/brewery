@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor VesselTransport: ClientTransport {
    private(set) var requests: [String] = []
    private(set) var bodies: [String] = []
    private(set) var keys: [String] = []
    private let status: HTTPResponse.Status

    init(status: HTTPResponse.Status = .created) {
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
        requests.append("\(request.method.rawValue) \(request.path ?? "")")
        if let name = HTTPField.Name("Idempotency-Key"), let key = request.headerFields[name] {
            keys.append(key)
        }
        if let body {
            bodies.append(try await String(collecting: body, upTo: 1 << 16))
        }
        response.status = status
        if status == .created { return (response, HTTPBody(vessel)) }
        response.headerFields[.contentType] = "application/problem+json"
        return (response, HTTPBody(problem))
    }

    private var problem: String {
        if status == .forbidden {
            return #"{"code":"forbidden","status":403,"title":"Forbidden"}"#
        }
        return """
        {"code":"conflict","status":409,"title":"Conflict","errors":[{"field":"/code","code":"taken"}]}
        """
    }

    private var session: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brew",\
        "region":"us","status":"active","permissions":["settings.equipment"],"shares":[]}]}
        """
    }

    private var vessel: String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-000000000001","version":1,"created_at":"2026-11-20T10:00:00Z",\
        "updated_at":"2026-11-20T10:00:00Z","deleted_at":null,"code":"FV-1","name":"","kind":"fermenter",\
        "capacity_l":30.0,"cleaning_status":"clean","max_pressure_bar":null,"notes":null}
        """
    }
}

@MainActor
struct IPadE08VesselCreateTests {
    private func makeStore(_ transport: VesselTransport) throws -> VesselCreateStore {
        let api = try APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport
        )
        let service = LiveVesselCreateService(
            api: api,
            workspace: WorkspaceResolver(api: api),
            retryKeys: RetryKeys()
        )
        let store = VesselCreateStore(service: service)
        store.code = " FV-1 "
        store.capacityText = "30"
        return store
    }

    @Test("A new vessel goes to the server with an idempotency key")
    func creates() async throws {
        let transport = VesselTransport()
        let store = try makeStore(transport)

        #expect(await store.save())

        let request = try #require(await transport.requests.first)
        #expect(request.hasPrefix("POST "))
        #expect(request.hasSuffix("/v1/workspaces/0192f1c0-7a3b-7000-8000-00000000000c/vessels"))
        let body = try #require(await transport.bodies.first)
        #expect(body.contains("\"FV-1\""))
        #expect(body.contains("\"capacity_l\""))
        #expect(body.contains("\"fermenter\""))
        #expect(!body.contains("\"name\""))
        let keys = await transport.keys
        #expect(keys.count == 1)
    }

    @Test("A form without a code or a capacity sends nothing")
    func incomplete() async throws {
        let transport = VesselTransport()
        let store = try makeStore(transport)
        store.capacityText = "0"

        #expect(store.draft == nil)
        #expect(store.hasInvalidCapacity)
        #expect(await store.save() == false)
        let requests = await transport.requests
        #expect(requests.isEmpty)
    }

    @Test("A 403 tells the user")
    func forbidden() async throws {
        let store = try makeStore(VesselTransport(status: .forbidden))

        #expect(await store.save() == false)
        #expect(store.notice == .forbidden)
    }

    @Test("A code in use is a conflict")
    func conflict() async throws {
        let store = try makeStore(VesselTransport(status: .conflict))

        #expect(await store.save() == false)
        #expect(store.notice == .codeTaken)
    }
}
