@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Answers both invitation operations with the JSON of the contract.
private struct InvitationTransport: ClientTransport {
    func send(
        _: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        let preview = """
        {"expires_at":"2026-12-30T10:00:00.5Z","role_name":"Brewer","status":"pending","workspace_name":"Brew Co"}
        """
        let accepted = """
        {"member_id":"0192f1c0-7a3b-7000-8000-000000000001",\
        "role_id":"0192f1c0-7a3b-7000-8000-000000000002","scope_id":null,"scope_kind":null,\
        "workspace_id":"0192f1c0-7a3b-7000-8000-000000000003"}
        """
        return (response, HTTPBody(operationID == "invitations_preview" ? preview : accepted))
    }
}

private actor StubInvitationService: InvitationService {
    var failure: (any Error)?
    private(set) var calls = 0
    let result = InvitationAcceptance(
        workspaceID: UUID(),
        memberID: UUID(),
        roleID: UUID(),
        scopeKind: nil,
        scopeID: nil
    )

    func setFailure(_ value: (any Error)?) {
        failure = value
    }

    var status = "pending"
    private(set) var previewCalls = 0

    func setStatus(_ value: String) {
        status = value
    }

    func preview(token _: String) async throws -> InvitationDetails {
        previewCalls += 1
        if let failure { throw failure }
        return InvitationDetails(
            workspaceName: "Brew Co",
            roleName: "Brewer",
            expiresAt: Date(timeIntervalSince1970: 0),
            status: status
        )
    }

    func accept(token _: String) async throws -> InvitationAcceptance {
        calls += 1
        if let failure { throw failure }
        return result
    }

    private(set) var pins: [String] = []

    func setPin(_ pin: String, workspaceID _: UUID) async throws {
        if let failure { throw failure }
        pins.append(pin)
    }
}

@MainActor
struct InvitationStoreTests {
    @Test func acceptsADeepLinkToken() async {
        let service = StubInvitationService()
        let store = InvitationStore(service: service)

        let accepted = await store.accept(token: " invitation-token ")

        #expect(accepted)
        #expect(store.acceptance != nil)
        #expect(await service.calls == 1)
    }

    @Test func blankTokenDoesNotCallTheService() async {
        let service = StubInvitationService()
        let store = InvitationStore(service: service)

        let accepted = await store.accept(token: "  ")

        #expect(!accepted)
        #expect(await service.calls == 0)
    }

    @Test func expiredOrMissingInvitationMapsToConflict() async {
        let service = StubInvitationService()
        await service.setFailure(APIError.problem(
            code: "not_found",
            status: 404,
            requestId: "req-invite",
            title: nil
        ))
        let store = InvitationStore(service: service)

        let accepted = await store.accept(token: "expired")

        #expect(!accepted)
        #expect(store.failure == .conflict(requestID: "req-invite"))
    }

    @Test func acceptSuccessSetsAcceptanceAndClearsFailure() async {
        let service = StubInvitationService()
        let store = InvitationStore(service: service)

        let accepted = await store.accept(token: "invitation-token")

        #expect(accepted)
        #expect(store.acceptance != nil)
        #expect(store.failure == nil)
        #expect(!store.isAccepting)
    }

    @Test func acceptFailureSetsFailureAndLeavesAcceptanceNil() async {
        let service = StubInvitationService()
        await service.setFailure(APIError.problem(
            code: "not_found",
            status: 404,
            requestId: "req-fail",
            title: nil
        ))
        let store = InvitationStore(service: service)

        let accepted = await store.accept(token: "invitation-token")

        #expect(!accepted)
        #expect(store.acceptance == nil)
        #expect(store.failure != nil)
        #expect(!store.isAccepting)
    }

    @Test func previewShowsTheServerStatusNotTheDeviceClock() async {
        let store = InvitationStore(service: StubInvitationService())

        await store.loadPreview(token: " token ")

        // The expiry time is in the past; the server status `pending` wins.
        #expect(store.details?.workspaceName == "Brew Co")
        #expect(!store.isExpired)
        #expect(!store.isLoadingPreview)
    }

    @Test func expiredStatusSetsTheExpiredState() async {
        let service = StubInvitationService()
        await service.setStatus("expired")
        let store = InvitationStore(service: service)

        await store.loadPreview(token: "token")

        #expect(store.isExpired)
        #expect(store.previewFailure == nil)
    }

    @Test func unknownTokenPreviewSetsTheExpiredState() async {
        let service = StubInvitationService()
        await service.setFailure(APIError.problem(code: "not_found", status: 404, requestId: nil, title: nil))
        let store = InvitationStore(service: service)

        await store.loadPreview(token: "token")

        #expect(store.isExpired)
        #expect(store.details == nil)
        #expect(store.previewFailure == nil)
    }

    @Test func previewFailureIsNotTheExpiredState() async {
        let service = StubInvitationService()
        await service.setFailure(APIError.unexpected(status: 500))
        let store = InvitationStore(service: service)

        await store.loadPreview(token: "token")

        #expect(!store.isExpired)
        #expect(store.previewFailure != nil)
    }

    @Test func blankTokenDoesNotReadThePreview() async {
        let service = StubInvitationService()
        let store = InvitationStore(service: service)

        await store.loadPreview(token: "  ")

        #expect(await service.previewCalls == 0)
    }

    @Test func liveServiceReadsTheContractFields() async throws {
        let api = try APIClient(
            serverURL: #require(URL(string: "https://api.example.test")),
            transport: InvitationTransport()
        )
        let service = LiveInvitationService(api: api)

        let details = try await service.preview(token: "token")
        let accepted = try await service.accept(token: "token")

        #expect(details.workspaceName == "Brew Co")
        #expect(details.roleName == "Brewer")
        #expect(accepted.workspaceID.uuidString.hasSuffix("000000000003"))
    }
}

@MainActor
struct InvitationPinTests {
    private func acceptedStore(_ service: StubInvitationService) async -> InvitationStore {
        let store = InvitationStore(service: service)
        _ = await store.accept(token: "token")
        return store
    }

    @Test(arguments: ["", "12345", "1234567", "12345a", "١٢٣٤٥٦"])
    func wrongPinIsNotSent(pin: String) async {
        let service = StubInvitationService()
        let store = await acceptedStore(service)

        await store.savePin(pin)

        #expect(store.pinState == .invalid)
        #expect(await service.pins.isEmpty)
    }

    @Test func sixDigitsAreSaved() async {
        let service = StubInvitationService()
        let store = await acceptedStore(service)

        await store.savePin("123456")

        #expect(store.pinState == .saved)
        #expect(await service.pins == ["123456"])
    }

    @Test(arguments: [(403, InvitationPinState.denied), (500, .failed), (412, .failed)])
    func pinFailureSetsTheState(status: Int, state: InvitationPinState) async {
        let service = StubInvitationService()
        let store = await acceptedStore(service)
        await service.setFailure(APIError.unexpected(status: status))

        await store.savePin("123456")

        #expect(store.pinState == state)
    }

    @Test func thePinLeavesTheFieldAfterSaveAndRefusal() {
        #expect(InvitationPinState.saved.clearsPin)
        #expect(InvitationPinState.denied.clearsPin)
        #expect(!InvitationPinState.failed.clearsPin)
        #expect(!InvitationPinState.invalid.clearsPin)
    }

    @Test func lostAnswerIsAFailure() async {
        let service = StubInvitationService()
        let store = await acceptedStore(service)
        await service.setFailure(URLError(.timedOut))

        await store.savePin("123456")

        #expect(store.pinState == .failed)
    }

    @Test func pinSetSendsThePathAndTheBody() async throws {
        let transport = QueuedTransport([.init(status: 204, body: "")])
        let service = LiveInvitationService(api: transport.api)
        let workspaceID = try #require(UUID(uuidString: "0192f1c0-7a3b-7000-8000-000000000003"))

        try await service.setPin("123456", workspaceID: workspaceID)

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "PUT")
        #expect(sent.path == "/v1/workspaces/0192f1c0-7a3b-7000-8000-000000000003/me/pin")
        #expect(try sent.json()["pin"] as? String == "123456")
    }
}

struct InvitationLinkTests {
    private let domain = "app.gristora.test"

    @Test func readsTheTokenOfAnInviteLink() throws {
        let url = try #require(URL(string: "https://App.Gristora.test/invite?token=abc_DEF-123"))

        let link = InvitationLink(url: url, domain: domain)

        #expect(link?.token == "abc_DEF-123")
        #expect(!String(describing: link).contains("abc_DEF-123"))
        #expect(!String(reflecting: link).contains("abc_DEF-123"))
    }

    @Test func ignoresOtherLinks() throws {
        for raw in [
            "http://app.gristora.test/invite?token=t",
            "https://evil.example/invite?token=t",
            "https://app.gristora.test/auth/email?token=t",
            "https://app.gristora.test/invite?token=",
            "https://app.gristora.test/invite",
            "https://app.gristora.test/invite?token=\(String(repeating: "a", count: 257))"
        ] {
            let url = try #require(URL(string: raw))
            #expect(InvitationLink(url: url, domain: domain) == nil, "\(raw)")
        }
    }

    @Test func catalogTextHasBothLanguages() {
        for locale in [KatalogLocale.tr, .en] {
            let text = InvitationAcceptText.catalog(locale: locale)
            for value in [text.title, text.accept, text.role, text.expiredTitle, text.loading] {
                #expect(!value.isEmpty && !value.hasPrefix("invitation."))
            }
        }
    }
}
