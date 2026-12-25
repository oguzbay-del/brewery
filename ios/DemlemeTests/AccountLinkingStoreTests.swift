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
    var googleToken: String?
    private(set) var googleNonces: [String] = []

    func googleCredential(rawNonce: String) async throws -> GoogleSignInCredential {
        googleNonces.append(rawNonce)
        guard let googleToken else { throw SignInCeremonyError.failed }
        return GoogleSignInCredential(identityToken: googleToken)
    }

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

@MainActor
private final class Counter {
    var count = 0
}

private func memoryLinkRequest() -> KeychainEmailLinkRequestStore {
    KeychainEmailLinkRequestStore(item: InMemorySessionTokenStore())
}

private actor LinkingService: AccountAccessService {
    /// How many calls of a protected operation the server refuses before it accepts one.
    private var refusals: Int
    private let passkeys: [AccountPasskey]
    private(set) var stepUps = 0
    private(set) var linked: [String] = []
    private(set) var proofs: [String] = []
    private(set) var emailTokens: [String] = []
    private(set) var expectedEmails: [String] = []
    private var linkError: (any Error)?

    func setLinkError(_ error: any Error) {
        linkError = error
    }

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
        idToken: String?,
        nonce: String?,
        emailToken: String?,
        expectedEmail: String?
    ) async throws -> AccountIdentity {
        try guardStepUp()
        if let linkError { throw linkError }
        linked.append(provider)
        if let idToken, let nonce { proofs.append("\(idToken)/\(nonce)") }
        if let emailToken { emailTokens.append(emailToken) }
        if let expectedEmail { expectedEmails.append(expectedEmail) }
        let label = emailToken == nil ? nil : "emma@example.com"
        return AccountIdentity(id: UUID(), provider: provider, label: label, linkedAt: .now)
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

    @Test func linksGoogleWithTheIdentityTokenAndTheRawNonce() async {
        let service = LinkingService(refusals: 1, hasPasskey: true)
        let store = AccountAccessStore(service: service)
        await store.loadMethods()
        let ceremonies = StubCeremonies()
        ceremonies.googleToken = "google-token"

        let ok = await store.linkProvider(.google, ceremonies: ceremonies)

        #expect(ok)
        #expect(store.identities.map(\.provider) == ["google"])
        #expect(ceremonies.googleNonces == ["nonce"])
        #expect(await service.proofs == ["google-token/nonce"])
    }

    @Test func aFailedGoogleSheetLinksNothing() async {
        let service = LinkingService()
        let store = AccountAccessStore(service: service)

        let ok = await store.linkProvider(.google, ceremonies: StubCeremonies())

        #expect(!ok)
        #expect(store.ceremonyFailed)
        #expect(await service.linked.isEmpty)
    }

    @Test func googleIsOfferedOnlyWithAClientID() {
        let google = GoogleSignInConfiguration(clientID: "1-a.apps.googleusercontent.com")
        #expect(google != nil)
        #expect(AccountLinkingScreen.providers(google: nil) == [.apple])
        #expect(AccountLinkingScreen.providers(google: google) == [.apple, .google])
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

    private func signedInStore(
        _ service: LinkingService,
        request: KeychainEmailLinkRequestStore,
        onAdded: @escaping @MainActor () -> Void = {}
    ) -> AccountAccessStore {
        AccountAccessStore(
            service: service,
            tokenStore: InMemorySessionTokenStore(token: "session"),
            onSessionEnded: { _ in },
            linkRequest: request,
            now: { Date(timeIntervalSince1970: 1000) },
            onIdentityAdded: onAdded
        )
    }

    private func requested(_ email: String = "emma@example.com") -> KeychainEmailLinkRequestStore {
        let request = memoryLinkRequest()
        request.save(EmailLinkRequest(email: email, until: Date(timeIntervalSince1970: 2000)))
        return request
    }

    @Test func onlyARequestedLinkCanAddItsAddress() async {
        let request = memoryLinkRequest()
        let store = signedInStore(LinkingService(), request: request)

        _ = await store.receiveLink(token: "from-another-person")
        #expect(store.pendingAddEmail == nil)

        _ = await store.startEmailLink(email: "  Emma@Example.com ")
        let expected = EmailLinkRequest(email: "Emma@Example.com", until: Date(timeIntervalSince1970: 1001))
        #expect(request.request() == expected)
        #expect(store.pendingAddEmail == "Emma@Example.com")

        request.save(EmailLinkRequest(email: "emma@example.com", until: Date(timeIntervalSince1970: 999)))
        #expect(store.pendingAddEmail == nil)
    }

    @Test func signOutForgetsTheRequestedAddress() {
        let request = requested()
        let store = signedInStore(LinkingService(), request: request)

        store.endLocalSession()

        #expect(request.request() == nil)
    }

    @Test func addsTheAddressOfTheLinkToTheAccount() async {
        let service = LinkingService()
        let request = requested()
        let added = Counter()
        let store = signedInStore(service, request: request) { added.count += 1 }

        let ok = await store.addPendingEmail(token: "mail-token", ceremonies: StubCeremonies())

        #expect(ok)
        #expect(store.emailLinkOutcome == .added(email: "emma@example.com"))
        #expect(store.identities.map(\.provider) == ["email"])
        #expect(request.request() == nil)
        #expect(added.count == 1)
        #expect(await service.emailTokens == ["mail-token"])
        #expect(await service.expectedEmails == ["emma@example.com"])
    }

    @Test func withoutARequestedAddressNothingIsSent() async {
        let service = LinkingService()
        let store = signedInStore(service, request: memoryLinkRequest())

        let ok = await store.addPendingEmail(token: "mail-token", ceremonies: StubCeremonies())

        #expect(!ok)
        #expect(await service.linked.isEmpty)
    }

    @Test func refusalsHaveTheirOwnOutcome() async {
        let conflict = APIError.problem(code: "conflict", status: 409, requestId: nil, title: nil)
        let cases: [(any Error, EmailLinkOutcome)] = [
            (conflict, .inUse),
            (EmailLinkRefusal.mismatch, .mismatch),
            (EmailLinkRefusal.expiredLink, .expired),
            (APIError.problem(code: "unauthenticated", status: 401, requestId: nil, title: nil), .sessionEnded),
            (APIError.unexpected(status: 502), .unknown),
            (URLError(.networkConnectionLost), .unknown),
        ]
        for (error, outcome) in cases {
            let service = LinkingService()
            await service.setLinkError(error)
            let store = signedInStore(service, request: requested())

            let ok = await store.addPendingEmail(token: "mail-token", ceremonies: StubCeremonies())

            #expect(!ok)
            #expect(store.emailLinkOutcome == outcome)
            #expect(store.identities.isEmpty)
        }
    }

    @Test func fieldIssuesNameTheRefusal() {
        func refusal(_ code: String) -> EmailLinkRefusal? {
            EmailLinkRefusal(errorBody: Data(#"{"code":"x","errors":[{"code":"\#(code)"}]}"#.utf8))
        }
        #expect(refusal("email_mismatch") == .mismatch)
        #expect(refusal("invalid_or_expired") == .expiredLink)
        #expect(refusal("required") == nil)
        #expect(EmailLinkRefusal(errorBody: Data(#"{"code":"unauthenticated"}"#.utf8)) == nil)
    }

    @Test func addWithAnOldSessionAsksForANewSignIn() async {
        let store = signedInStore(LinkingService(refusals: 1), request: requested())

        let ok = await store.addPendingEmail(token: "mail-token", ceremonies: StubCeremonies())

        #expect(!ok)
        #expect(store.emailLinkOutcome == .signInAgain)
    }

    @Test func outcomeAndHintTextsAreFilled() {
        let added = SignInLinkConfirmation.message(of: .added(email: "a@b.co"), locale: .en)
        #expect(added.hasPrefix("a@b.co "))
        #expect(SignInLinkConfirmation.question(adding: "a@b.co", locale: .en).contains("a@b.co"))
        #expect(SignInLinkConfirmation.title(of: .inUse, locale: .en) == "Email not added")
        #expect(SignInLinkConfirmation.title(of: .unknown, locale: .en) == "Result unknown")
        #expect(SignInLinkConfirmation.hint(["apple", "google"], locale: .en).contains("Apple, Google"))
    }
}
