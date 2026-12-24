@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private let ceremony = PasskeyCeremony(
    challengeID: "challenge",
    relyingPartyID: "app.gristora.test",
    challenge: Data([1]),
    userID: Data([2]),
    userName: "brewer",
    allowedCredentialIDs: []
)

private let stepUpRequired = APIError.problem(code: "step_up_required", status: 403, requestId: nil, title: nil)

@MainActor
private final class StubCeremonies: SignInCeremonies {
    var error: SignInCeremonyError?
    private(set) var appleCount = 0
    private(set) var assertionCount = 0

    func appleCredential(rawNonce _: String) async throws -> AppleSignInCredential {
        appleCount += 1
        if let error { throw error }
        return AppleSignInCredential(identityToken: "id-token", authorizationCode: nil, displayName: nil)
    }

    func createPasskey(_: PasskeyCeremony) async throws -> PasskeyRegistrationAnswer {
        if let error { throw error }
        return PasskeyRegistrationAnswer(credentialID: Data([3]), attestationObject: Data(), clientDataJSON: Data())
    }

    func assertPasskey(_: PasskeyCeremony) async throws -> PasskeyAssertionAnswer {
        assertionCount += 1
        return PasskeyAssertionAnswer(
            credentialID: Data([3]),
            authenticatorData: Data(),
            clientDataJSON: Data(),
            signature: Data(),
            userID: Data()
        )
    }
}

private actor LinkingService: AccountAccessService {
    /// How many calls of a protected operation the server refuses before it accepts one.
    private var refusals: Int
    private let passkeys: [AccountPasskey]
    private(set) var stepUps = 0
    private(set) var linked: [String] = []

    init(refusals: Int = 0, hasPasskey: Bool = false) {
        self.refusals = refusals
        passkeys = hasPasskey ? [AccountPasskey(id: UUID(), name: "old", createdAt: .now, lastUsedAt: nil)] : []
    }

    private func guardStepUp() throws {
        guard refusals > 0 else { return }
        refusals -= 1
        throw stepUpRequired
    }

    func startEmailLink(email _: String) async throws -> EmailLinkResult { .init(expiresIn: 1) }
    func verifyEmailLink(token _: String, deviceName _: String?) async throws -> EmailSignInResult {
        throw AccountAccessServiceError.unsupported
    }

    func createSignInNonce() async throws -> String { "nonce" }
    func listIdentities() async throws -> [AccountIdentity] { [] }
    func unlinkIdentity(id _: UUID) async throws {}
    func listPasskeys() async throws -> [AccountPasskey] { passkeys }
    func deletePasskey(id _: UUID) async throws {}

    func linkIdentity(
        provider: String,
        idToken _: String?,
        nonce _: String?,
        emailToken _: String?
    ) async throws -> AccountIdentity {
        try guardStepUp()
        linked.append(provider)
        return AccountIdentity(id: UUID(), provider: provider, label: nil, linkedAt: .now)
    }

    func startPasskeyRegistration() async throws -> PasskeyCeremony {
        try guardStepUp()
        return ceremony
    }

    func finishPasskeyRegistration(
        challengeID _: String,
        answer _: PasskeyRegistrationAnswer,
        name: String?
    ) async throws -> AccountPasskey {
        AccountPasskey(id: UUID(), name: name ?? "", createdAt: .now, lastUsedAt: nil)
    }

    func startStepUp() async throws -> PasskeyCeremony { ceremony }

    func finishStepUp(challengeID _: String, answer _: PasskeyAssertionAnswer) async throws {
        stepUps += 1
    }
}

/// Answers the passkey operations and keeps the sent body of the finish call.
private actor PasskeyTransport: ClientTransport {
    private(set) var finishBody = ""

    func send(
        _: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let isStart = operationID == "me_passkeys_registration_start"
        if !isStart, let body {
            finishBody = try await String(collecting: body, upTo: 1 << 16)
        }
        var response = HTTPResponse(status: isStart ? .ok : .created)
        response.headerFields[.contentType] = "application/json"
        let start = """
        {"challenge_id":"0192f1c0-7a3b-7000-8000-00000000001b","expires_at":"2026-11-14T10:05:00Z",\
        "options":{"publicKey":{"challenge":"AQID","rp":{"id":"app.gristora.test","name":"G"},\
        "user":{"id":"BAU","name":"brewer","displayName":"Brewer"}}}}
        """
        let done = """
        {"passkey":{"id":"0192f1c0-7a3b-7000-8000-00000000001a","name":"iPad","last_used_at":null,\
        "created_at":"2026-11-14T10:00:00Z"},"session":{"id":"0192f1c0-7a3b-7000-8000-00000000001c",\
        "client":"ios","token":"opaque","csrf_token":null,"expires_at":"2027-02-12T10:00:00Z"}}
        """
        return (response, HTTPBody(isStart ? start : done))
    }
}

@MainActor
struct AccountLinkingStoreTests {
    @Test func linksAppleWithTheSheetCredential() async {
        let service = LinkingService()
        let store = AccountAccessStore(service: service)

        let ok = await store.linkProvider(.apple, ceremonies: StubCeremonies())

        #expect(ok)
        #expect(store.identities.map(\.provider) == ["apple"])
    }

    @Test func googleHasNoCeremony() async {
        let service = LinkingService()
        let store = AccountAccessStore(service: service)

        let ok = await store.linkProvider(.google, ceremonies: StubCeremonies())

        #expect(!ok)
        #expect(await service.linked.isEmpty)
    }

    @Test func secondStepWithAPasskeyRetriesOnceWithTheSameAppleSheet() async {
        let service = LinkingService(refusals: 1, hasPasskey: true)
        let store = AccountAccessStore(service: service)
        await store.loadMethods()
        let ceremonies = StubCeremonies()

        let ok = await store.linkProvider(.apple, ceremonies: ceremonies)

        #expect(ok)
        #expect(ceremonies.appleCount == 1)
        #expect(ceremonies.assertionCount == 1)
        #expect(await service.stepUps == 1)
    }

    @Test func secondStepWithoutAPasskeyAsksForANewSignIn() async {
        let store = AccountAccessStore(service: LinkingService(refusals: 1))

        let ok = await store.addPasskey(ceremonies: StubCeremonies(), name: "iPad")

        #expect(!ok)
        #expect(store.needsRecentSignIn)
        #expect(store.failure == nil)
        #expect(!store.isSaving)
    }

    @Test func addsAPasskey() async {
        let store = AccountAccessStore(service: LinkingService())

        let ok = await store.addPasskey(ceremonies: StubCeremonies(), name: "iPad")

        #expect(ok)
        #expect(store.passkeys.map(\.name) == ["iPad"])
    }

    @Test func cancelShowsNothingAndAFailureShowsTheCeremonyError() async {
        let store = AccountAccessStore(service: LinkingService())
        let ceremonies = StubCeremonies()

        ceremonies.error = .canceled
        _ = await store.addPasskey(ceremonies: ceremonies, name: nil)
        #expect(!store.ceremonyFailed)
        #expect(store.failure == nil)

        ceremonies.error = .failed
        _ = await store.addPasskey(ceremonies: ceremonies, name: nil)
        #expect(store.ceremonyFailed)
    }

    @Test func liveServiceReadsTheOptionsAndSendsTheWebAuthnCredential() async throws {
        let transport = PasskeyTransport()
        let api = try APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: transport
        )
        let tokens = InMemorySessionTokenStore(token: "old")
        let service = LiveAccountAccessService(api: api, tokenStore: tokens)

        let options = try await service.startPasskeyRegistration()
        let passkey = try await service.finishPasskeyRegistration(
            challengeID: options.challengeID,
            answer: .init(credentialID: Data([251, 255]), attestationObject: Data([1]), clientDataJSON: Data([2])),
            name: "iPad"
        )

        #expect(options.relyingPartyID == "app.gristora.test")
        #expect(options.challenge == Data([1, 2, 3]))
        #expect(options.userID == Data([4, 5]))
        #expect(passkey.name == "iPad")
        // The answer has a replacement session; the old token does not work any more.
        #expect(tokens.token() == "opaque")
        let body = await transport.finishBody
        #expect(body.contains("-_8"))
        #expect(body.contains("attestationObject"))
        #expect(body.contains("public-key"))
    }
}
