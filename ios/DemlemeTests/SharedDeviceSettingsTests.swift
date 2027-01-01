@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private let stepUpRequired = APIError.problem(code: "step_up_required", status: 403, requestId: nil, title: nil)

private actor FakeAdminService: SharedDeviceAdminService {
    private(set) var calls: [String] = []
    private(set) var drafts: [SharedDeviceDraft] = []
    private var createErrors: [any Error]
    private let isManager: Bool

    init(isManager: Bool = true, createErrors: [any Error] = []) {
        self.isManager = isManager
        self.createErrors = createErrors
    }

    func canManage() async throws -> Bool { isManager }

    func devices() async throws -> [SharedDeviceRecord] {
        [SharedDeviceRecord(
            id: sharedDeviceIdentity.deviceID, name: "Brewhouse iPad", idleTimeoutMin: 5, isRevoked: false
        )]
    }

    /// The fake keeps no PIN, only that the call came.
    func setPin(_: String) async throws { calls.append("pin") }

    func create(_ draft: SharedDeviceDraft) async throws -> SharedDeviceIdentity {
        calls.append("create")
        drafts.append(draft)
        if !createErrors.isEmpty { throw createErrors.removeFirst() }
        return SharedDeviceIdentity(
            deviceID: sharedDeviceIdentity.deviceID,
            workspaceID: sharedDeviceIdentity.workspaceID,
            key: draft.key,
            name: draft.name,
            idleTimeoutMin: draft.idleTimeoutMin
        )
    }

    func revoke(id _: String) async throws { calls.append("revoke") }
    func endSession(token: String) async throws { calls.append("end \(token)") }
}

/// An account with one passkey.
private struct PasskeyAccount: AccountAccessService {
    func startEmailLink(email _: String) async throws -> EmailLinkResult {
        throw AccountAccessServiceError.unsupported
    }

    func verifyEmailLink(token _: String, deviceName _: String?) async throws -> EmailSignInResult {
        throw AccountAccessServiceError.unsupported
    }

    func listIdentities() async throws -> [AccountIdentity] { [] }
    func linkIdentity(
        provider _: String,
        idToken _: String?,
        nonce _: String?,
        emailToken _: String?,
        expectedEmail _: String?
    ) async throws -> AccountIdentity { throw AccountAccessServiceError.unsupported }
    func unlinkIdentity(id _: UUID) async throws {}
    func listPasskeys() async throws -> [AccountPasskey] {
        [AccountPasskey(id: UUID(), name: "iPad", createdAt: .now, lastUsedAt: nil)]
    }

    func deletePasskey(id _: UUID) async throws {}
    func startStepUp() async throws -> PasskeyCeremony {
        PasskeyCeremony(
            challengeID: "c", relyingPartyID: "app.gristora.test", challenge: Data([1]),
            userID: Data(), userName: "", allowedCredentialIDs: []
        )
    }

    func finishStepUp(challengeID _: String, answer _: PasskeyAssertionAnswer) async throws {}
}

@MainActor
private final class PasskeySheet: SignInCeremonies {
    private(set) var count = 0

    func appleCredential(rawNonce _: String) async throws -> AppleSignInCredential {
        throw SignInCeremonyError.failed
    }

    func createPasskey(_: PasskeyCeremony) async throws -> PasskeyRegistrationAnswer {
        throw SignInCeremonyError.failed
    }

    func assertPasskey(_: PasskeyCeremony) async throws -> PasskeyAssertionAnswer {
        count += 1
        return PasskeyAssertionAnswer(
            credentialID: Data([3]),
            authenticatorData: Data(),
            clientDataJSON: Data(),
            signature: Data(),
            userID: Data()
        )
    }
}

@MainActor
struct SharedDeviceSettingsStoreTests {
    private func makeStore(_ bench: SharedDeviceBench, _ service: FakeAdminService) -> SharedDeviceSettingsStore {
        SharedDeviceSettingsStore(
            mode: bench.mode,
            service: service,
            access: AccountAccessStore(
                service: PasskeyAccount(),
                tokenStore: bench.tokens,
                onSessionEnded: { _ in }
            ),
            deviceName: " Brewhouse iPad "
        )
    }

    @Test func theAdministratorSavesAPinFirst() async {
        let bench = SharedDeviceBench(identity: nil, token: "admin")
        let store = makeStore(bench, FakeAdminService())
        await store.load()
        #expect(store.phase == .ready)
        #expect(!store.canTurnOn)

        #expect(await !store.savePin("12a456"))
        #expect(store.pinState == .invalid)
        #expect(await store.savePin("123456"))
        #expect(store.canTurnOn)
        store.deviceName = "  "
        #expect(!store.canTurnOn)
    }

    @Test func turnOnDoesTheSecondStepAndSignsTheAdministratorOut() async throws {
        let bench = SharedDeviceBench(identity: nil, token: "admin")
        let service = FakeAdminService(createErrors: [stepUpRequired])
        let store = makeStore(bench, service)
        let sheet = PasskeySheet()
        await store.load()
        _ = await store.savePin("123456")

        #expect(await store.turnOn(ceremonies: sheet))

        #expect(sheet.count == 1)
        #expect(await service.calls == ["pin", "create", "create", "end admin"])
        let draft = try #require(await service.drafts.last)
        #expect(draft.name == "Brewhouse iPad")
        #expect(bench.identities.identity()?.key == draft.key)
        #expect(bench.tokens.token() == nil)
        #expect(bench.monitor.isSignedOut)
    }

    @Test func aLostAnswerRepeatsTheSameRequest() async {
        let bench = SharedDeviceBench(identity: nil, token: "admin")
        let service = FakeAdminService(createErrors: [URLError(.networkConnectionLost)])
        let store = makeStore(bench, service)
        await store.load()
        _ = await store.savePin("123456")

        #expect(await !store.turnOn(ceremonies: PasskeySheet()))
        #expect(!bench.mode.isOn)
        #expect(bench.tokens.token() == "admin")
        #expect(await store.turnOn(ceremonies: PasskeySheet()))

        let drafts = await service.drafts
        #expect(drafts.count == 2)
        #expect(drafts.first == drafts.last)
    }

    @Test func anAdministratorWithoutAPasskeyGetsTheReason() async {
        let bench = SharedDeviceBench(identity: nil, token: "admin")
        let store = makeStore(bench, FakeAdminService(createErrors: [SharedDevicePasskeyNeeded()]))
        await store.load()
        _ = await store.savePin("123456")
        #expect(await !store.turnOn(ceremonies: PasskeySheet()))
        #expect(store.problem == .passkeyNeeded)
        #expect(bench.tokens.token() == "admin")
    }

    @Test func aMemberWithoutThePermissionCannotTurnItOn() async {
        let bench = SharedDeviceBench(identity: nil, token: "member")
        let store = makeStore(bench, FakeAdminService(isManager: false))
        await store.load()
        #expect(await store.savePin("123456"))
        #expect(!store.canTurnOn)
        #expect(store.devices.isEmpty)
    }

    @Test func revokeOfThisDeviceEndsTheMode() async throws {
        let bench = SharedDeviceBench()
        try await bench.signIn()
        let service = FakeAdminService()
        let store = makeStore(bench, service)
        await store.load()
        try await store.revoke(#require(store.devices.first))
        #expect(await service.calls == ["revoke"])
        #expect(!bench.mode.isOn)
        #expect(bench.tokens.token() == nil)
        #expect(bench.identities.identity() == nil)
    }
}

/// Answers the session read with two workspaces, and the device calls with fixed data.
private actor AdminTransport: ClientTransport {
    private(set) var requests: [String] = []
    private(set) var keys: [String?] = []
    private(set) var tokens: [String?] = []

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        requests.append("\(operationID) \(request.path ?? "")")
        keys.append(request.headerFields[HTTPField.Name("Idempotency-Key")!])
        tokens.append(request.headerFields[.authorization])
        var response = HTTPResponse(status: operationID == "shareddevices_create" ? .created : .ok)
        response.headerFields[.contentType] = "application/json"
        guard operationID == "me_session_get" else {
            return (response, HTTPBody("""
            {"id":"\(sharedDeviceIdentity.deviceID)","name":"Brewhouse iPad","idle_timeout_min":5,\
            "opened_by":"0192f1c0-7a3b-7000-8000-00000000000a","created_at":"2026-11-14T10:00:00Z","revoked_at":null}
            """))
        }
        let workspaces = ["0192f1c0-7a3b-7000-8000-00000000000b", sharedDeviceIdentity.workspaceID].map {
            """
            {"id":"\($0)","mode":"business","name":"B","region":"us","status":"active","permissions":[],"shares":[],\
            "landing_screen":null}
            """
        }
        return (response, HTTPBody("""
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000e","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[\(workspaces.joined(separator: ","))]}
        """))
    }
}

struct LiveSharedDeviceAdminServiceTests {
    @Test func createUsesTheWorkspaceOfTheDeviceAndTheIdempotencyKey() async throws {
        let transport = AdminTransport()
        let api = try APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport,
            middleware: APIHeadersMiddleware(tokenProvider: { "admin" }, clearToken: { _ in })
        )
        let workspace = WorkspaceResolver(api: api, users: InMemorySignedInUser()) { sharedDeviceIdentity.workspaceID }
        let draft = SharedDeviceDraft(name: "Brewhouse iPad", idleTimeoutMin: 5, key: "key", idempotencyKey: "once")

        let identity = try await LiveSharedDeviceAdminService(api: api, workspace: workspace).create(draft)

        #expect(identity.deviceID == sharedDeviceIdentity.deviceID)
        #expect(identity.workspaceID == sharedDeviceIdentity.workspaceID)
        #expect(identity.key == "key")
        #expect(await transport.requests.last
            == "shareddevices_create /v1/workspaces/\(sharedDeviceIdentity.workspaceID)/shared-devices")
        #expect(await transport.keys.last == "once")
    }

    /// The lock removes the saved token before this call, so the call brings its own.
    @Test func endSessionSendsTheGivenToken() async throws {
        let transport = AdminTransport()
        let api = try APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport,
            middleware: APIHeadersMiddleware(tokenProvider: { nil }, clearToken: { _ in })
        )
        let workspace = WorkspaceResolver(api: api, users: InMemorySignedInUser())
        try await LiveSharedDeviceAdminService(api: api, workspace: workspace).endSession(token: "admin")
        #expect(await transport.requests == ["me_session_delete /v1/me/session"])
        #expect(await transport.tokens == ["Bearer admin"])
    }
}
