@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Answers `me_session_get` with the next workspace. An answer can wait until the test opens it.
private actor WorkspaceTransport: ClientTransport {
    private var workspaceIDs: [String]
    private var holdsFirst: Bool
    private var held: CheckedContinuation<Void, Never>?

    init(_ workspaceIDs: [String], holdsFirst: Bool = false) {
        self.workspaceIDs = workspaceIDs
        self.holdsFirst = holdsFirst
    }

    func waitUntilHeld() async {
        while held == nil { await Task.yield() }
    }

    func release() {
        held?.resume()
        held = nil
    }

    func send(
        _: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let workspaceID = workspaceIDs.removeFirst()
        if holdsFirst {
            holdsFirst = false
            await withCheckedContinuation { held = $0 }
        }
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        let json = """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"\(workspaceID)","mode":"home","name":"Brewery",\
        "region":"us","status":"active","permissions":[],"shares":[],"landing_screen":null}]}
        """
        return (response, HTTPBody(json))
    }
}

private actor HeldModulesService: ModulesService {
    private var held: CheckedContinuation<Void, Never>?

    func loadModules() async throws -> [ModuleSnapshot]? {
        await withCheckedContinuation { held = $0 }
        return []
    }

    func waitUntilHeld() async {
        while held == nil { await Task.yield() }
    }

    func release() {
        held?.resume()
        held = nil
    }
}

/// The data of one user must not reach the next user of the same app launch.
@MainActor
struct UserChangeStateTests {
    private func resolver(_ transport: WorkspaceTransport) throws -> WorkspaceResolver {
        try WorkspaceResolver(api: APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport
        ))
    }

    @Test func resetReadsTheWorkspaceOfTheNextUser() async throws {
        let resolver = try resolver(WorkspaceTransport(["user-a", "user-b"]))
        #expect(try await resolver.workspaceID() == "user-a")
        #expect(try await resolver.workspaceID() == "user-a")

        await resolver.reset()

        #expect(try await resolver.workspaceID() == "user-b")
    }

    @Test func aLateAnswerForThePreviousUserIsNotKept() async throws {
        let transport = WorkspaceTransport(["user-a", "user-b"], holdsFirst: true)
        let resolver = try resolver(transport)
        let late = Task { try await resolver.workspaceID() }
        await transport.waitUntilHeld()

        await resolver.reset()
        await transport.release()
        _ = try await late.value

        #expect(try await resolver.workspaceID() == "user-b")
    }

    @Test func signedOutModulesIgnoreALoadThatStillRuns() async {
        let service = HeldModulesService()
        let store = ModulesStore(service: service)
        let load = Task { await store.load() }
        await service.waitUntilHeld()

        store.signedOut()
        await service.release()
        await load.value

        #expect(store.phase == .signInRequired)
    }

    @Test func signedOutBatchScanKeepsNoCode() {
        let store = BatchScanStore(service: UnavailableScanService(error: APIError.unexpected(status: 0)))
        store.add("KEG-1")
        store.note = "note"
        store.manualCode = "KEG-2"

        store.signedOut()

        #expect(store.codes.isEmpty)
        #expect(store.note.isEmpty)
        #expect(store.manualCode.isEmpty)
    }
}
