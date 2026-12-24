@testable import Demleme
import Foundation
import Synchronization
import Testing

/// Answers `401` one time, then the module list.
private actor ReplacedTokenModules: ModulesService {
    private(set) var reads = 0

    func loadModules() async throws -> [ModuleSnapshot]? {
        reads += 1
        if reads == 1 { throw APIError.unexpected(status: 401) }
        return []
    }
}

private final class Counter: Sendable {
    let value = Mutex(0)
}

@MainActor
struct SessionRotationTests {
    @Test func identityLinkSavesTheReplacementToken() async throws {
        let transport = DailyTransport(["me_identities_link": (200, """
        {"identity":{"id":"0192f1c0-7a3b-7000-8000-00000000001a","provider":"google","label":null,\
        "linked_at":"2026-12-24T10:00:00Z"},"session":{"id":"0192f1c0-7a3b-7000-8000-00000000001c",\
        "client":"ios","token":"rotated","csrf_token":null,"expires_at":"2027-02-12T10:00:00Z"}}
        """)])
        let tokens = InMemorySessionTokenStore(token: "old")
        let replaced = Counter()
        var service = LiveAccountAccessService(api: DailyTransport.services(transport).api, tokenStore: tokens)
        service.onSessionReplaced = { replaced.value.withLock { $0 += 1 } }

        let identity = try await service.linkIdentity(
            provider: "google",
            idToken: "id",
            nonce: "n",
            emailToken: nil,
            expectedEmail: nil
        )

        #expect(identity.provider == "google")
        #expect(tokens.token() == "rotated")
        #expect(replaced.value.withLock { $0 } == 1)
    }

    @Test func aTokenSavedAfterTheClearClosesTheSignInScreen() async {
        let monitor = SessionMonitor()
        monitor.sessionEnded()

        await SessionMonitor.tokenReplaced(monitor: monitor, store: InMemorySessionTokenStore(token: "new")).value

        #expect(!monitor.isSignedOut)
        #expect(monitor.restored == 1)
    }

    @Test func aReplacementWithAnOpenSessionChangesNothing() async {
        let monitor = SessionMonitor()

        await SessionMonitor.tokenReplaced(monitor: monitor, store: InMemorySessionTokenStore(token: "new")).value

        #expect(monitor.restored == 0)
        #expect(monitor.generation == 0)
    }

    @Test func aLate401ReadsTheModulesAgain() async {
        let service = ReplacedTokenModules()
        let store = ModulesStore(service: service)

        await store.load()

        #expect(store.phase == .ready([]))
        #expect(await service.reads == 2)
    }

    @Test func theSessionReadKeepsTheUserID() async throws {
        let users = MemorySignedInUser()
        let api = DailyTransport.services(DailyTransport()).api

        _ = try await WorkspaceResolver(api: api, users: users).context()

        #expect(users.userID() == "0192f1c0-7a3b-7000-8000-00000000000a")
    }
}
