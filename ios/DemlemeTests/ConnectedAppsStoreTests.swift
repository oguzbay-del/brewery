@testable import Demleme
import Foundation
import Testing

/// Stub for `ConnectedAppsService`: holds the apps, throws the configured errors, and can
/// hold `revoke` open for a time so tests can observe the double-tap guard.
@MainActor
final class StubConnectedAppsService: ConnectedAppsService {
    var apps: [ConnectedApp]
    var listError: (any Error)?
    var revokeError: (any Error)?
    var clearError: (any Error)?
    var revokeDelay: Duration?

    private(set) var listCalls = 0
    private(set) var revokeCalls = 0
    private(set) var clearCalls = 0

    init(apps: [ConnectedApp] = [], revokeDelay: Duration? = nil) {
        self.apps = apps
        self.revokeDelay = revokeDelay
    }

    func list() async throws -> [ConnectedApp] {
        listCalls += 1
        if let listError { throw listError }
        return apps
    }

    func revoke(grantID: UUID) async throws {
        revokeCalls += 1
        if let revokeDelay {
            try? await Task.sleep(for: revokeDelay)
        }
        if let revokeError { throw revokeError }
        apps.removeAll { $0.id == grantID }
    }

    func clearAll() async throws {
        clearCalls += 1
        if let clearError { throw clearError }
        apps = []
    }
}

@MainActor
struct ConnectedAppsStoreTests {
    private func sample(name: String = "Example Agent") -> ConnectedApp {
        ConnectedApp(
            id: UUID(),
            clientId: "https://agent.example/oauth/client.json",
            clientName: name,
            workspaceId: UUID(),
            workspaceName: "Home brewery",
            scopes: ["recipes:read"],
            resource: "https://api.gristora.com/mcp",
            lastUsedAt: nil,
            createdAt: Date()
        )
    }

    @Test func loadProvidesReady() async {
        let app = sample()
        let stub = StubConnectedAppsService(apps: [app])
        let store = ConnectedAppsStore(service: stub)
        await store.load()
        #expect(store.phase == .ready([app]))
        #expect(store.notice == nil)
        #expect(store.revokingIDs.isEmpty)
    }

    @Test func loadProvidesEmpty() async {
        let stub = StubConnectedAppsService(apps: [])
        let store = ConnectedAppsStore(service: stub)
        await store.load()
        #expect(store.phase == .empty)
    }

    @Test func loadFailureMapsToFailedWithoutRequestID() async {
        let stub = StubConnectedAppsService(apps: [sample()])
        stub.listError = APIError.unexpected(status: 503)
        let store = ConnectedAppsStore(service: stub)
        await store.load()
        #expect(store.phase == .failed(requestID: nil))
    }

    @Test func load401MapsToFailedWithRequestID() async {
        let stub = StubConnectedAppsService(apps: [])
        stub.listError = APIError.problem(
            code: "unauthenticated",
            status: 401,
            requestId: "req-401",
            title: nil
        )
        let store = ConnectedAppsStore(service: stub)
        await store.load()
        #expect(store.phase == .failed(requestID: "req-401"))
    }

    @Test func load403MapsToFailedWithRequestID() async {
        let stub = StubConnectedAppsService(apps: [])
        stub.listError = APIError.problem(
            code: "forbidden",
            status: 403,
            requestId: "req-403",
            title: nil
        )
        let store = ConnectedAppsStore(service: stub)
        await store.load()
        #expect(store.phase == .failed(requestID: "req-403"))
    }

    @Test func revokeRemovesRow() async {
        let app1 = sample(name: "A")
        let app2 = sample(name: "B")
        let stub = StubConnectedAppsService(apps: [app1, app2])
        let store = ConnectedAppsStore(service: stub)
        await store.load()
        #expect(store.phase == .ready([app1, app2]))
        await store.revoke(grantID: app1.id)
        #expect(store.phase == .ready([app2]))
        #expect(store.notice == nil)
        #expect(store.revokingIDs.isEmpty)
    }

    @Test func revokeLastRowBecomesEmpty() async {
        let app = sample()
        let stub = StubConnectedAppsService(apps: [app])
        let store = ConnectedAppsStore(service: stub)
        await store.load()
        await store.revoke(grantID: app.id)
        #expect(store.phase == .empty)
    }

    @Test func revokeFailureKeepsRowAndSetsNotice() async {
        let app1 = sample(name: "A")
        let app2 = sample(name: "B")
        let stub = StubConnectedAppsService(apps: [app1, app2])
        stub.revokeError = APIError.unexpected(status: 500)
        let store = ConnectedAppsStore(service: stub)
        await store.load()
        await store.revoke(grantID: app1.id)
        #expect(store.phase == .ready([app1, app2]))
        #expect(store.notice != nil)
        #expect(store.revokingIDs.isEmpty)
    }

    @Test func doubleRevokeIsIgnored() async throws {
        let app = sample()
        let stub = StubConnectedAppsService(apps: [app], revokeDelay: .milliseconds(150))
        let store = ConnectedAppsStore(service: stub)
        await store.load()
        let task = Task { await store.revoke(grantID: app.id) }
        for _ in 0..<100 {
            if !store.revokingIDs.isEmpty { break }
            try await Task.sleep(for: .milliseconds(2))
        }
        #expect(store.revokingIDs.contains(app.id))
        await store.revoke(grantID: app.id)
        #expect(stub.revokeCalls == 1)
        await task.value
        #expect(store.revokingIDs.isEmpty)
        #expect(store.phase == .empty)
    }

    @Test func clearAllEmptiesTheList() async {
        let app1 = sample(name: "A")
        let app2 = sample(name: "B")
        let stub = StubConnectedAppsService(apps: [app1, app2])
        let store = ConnectedAppsStore(service: stub)
        await store.load()
        await store.clearAll()
        #expect(store.phase == .empty)
        #expect(stub.apps.isEmpty)
        #expect(stub.clearCalls == 1)
        #expect(store.notice == nil)
    }

    @Test func clearAllFailureKeepsPhaseAndSetsNotice() async {
        let app = sample()
        let stub = StubConnectedAppsService(apps: [app])
        stub.clearError = APIError.unexpected(status: 500)
        let store = ConnectedAppsStore(service: stub)
        await store.load()
        await store.clearAll()
        #expect(store.phase == .ready([app]))
        #expect(store.notice != nil)
    }

    @Test func revokeIgnoredWhenPhaseIsNotReady() async {
        let app = sample()
        let stub = StubConnectedAppsService(apps: [])
        let store = ConnectedAppsStore(service: stub)
        // Phase is .idle; no list has been loaded.
        await store.revoke(grantID: app.id)
        #expect(stub.revokeCalls == 0)
        #expect(store.phase == .idle)
    }
}
