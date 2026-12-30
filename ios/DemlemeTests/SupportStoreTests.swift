@testable import Demleme
import Foundation
import Testing

actor StubSupportService: SupportService {
    var requests: [SupportRequestDetail]
    var listError: (any Error)?
    var detailError: (any Error)?
    var createError: (any Error)?
    var messageError: (any Error)?
    var resolveError: (any Error)?
    var createDelay: Duration?
    private(set) var createCalls = 0

    init(requests: [SupportRequestDetail] = []) {
        self.requests = requests
    }

    func setErrors(
        list: (any Error)? = nil,
        detail: (any Error)? = nil,
        create: (any Error)? = nil,
        message: (any Error)? = nil,
        resolve: (any Error)? = nil
    ) {
        listError = list
        detailError = detail
        createError = create
        messageError = message
        resolveError = resolve
    }

    func replaceAll(_ requests: [SupportRequestDetail]) {
        self.requests = requests
    }

    func setCreateDelay(_ delay: Duration?) {
        createDelay = delay
    }

    func listRequests() async throws -> [SupportRequest] {
        if let listError { throw listError }
        return requests.map(\.request)
    }

    func getRequest(id: UUID) async throws -> SupportRequestDetail {
        if let detailError { throw detailError }
        guard let detail = requests.first(where: { $0.request.id == id }) else {
            throw SupportServiceError.unreadableResponse
        }
        return detail
    }

    func createRequest(_ draft: NewSupportRequest) async throws -> SupportRequestDetail {
        createCalls += 1
        if let createDelay { try? await Task.sleep(for: createDelay) }
        if let createError { throw createError }
        let detail = SupportTestData.detail(
            title: draft.title,
            body: draft.body,
            status: "open",
            topic: draft.topic
        )
        requests.insert(detail, at: 0)
        return detail
    }

    func addMessage(to requestID: UUID, body: String) async throws -> SupportMessage {
        if let messageError { throw messageError }
        return SupportMessage(
            id: UUID(),
            author: .customer,
            body: body,
            retracted: false,
            editedAt: nil,
            attachmentCount: 0,
            createdAt: Date(),
            version: 1
        )
    }

    func resolveRequest(id: UUID) async throws -> SupportRequestDetail {
        if let resolveError { throw resolveError }
        guard let detail = requests.first(where: { $0.request.id == id }) else {
            throw SupportServiceError.unreadableResponse
        }
        return SupportTestData.detail(
            id: detail.request.id,
            title: detail.request.title,
            body: detail.messages.first?.body ?? "",
            status: "resolved",
            topic: detail.request.topic
        )
    }
}

private enum SupportTestData {
    static func detail(
        id: UUID = UUID(),
        title: String = "Hazy IPA missing",
        body: String = "The recipe is not in the list.",
        status: String = "answered",
        topic: String = "recipes"
    ) -> SupportRequestDetail {
        let now = Date()
        let request = SupportRequest(
            id: id,
            publicNumber: 4_182,
            topic: topic,
            title: title,
            status: status,
            relatedRecordKind: nil,
            relatedRecordID: nil,
            previousRequestID: nil,
            createdAt: now.addingTimeInterval(-3600),
            updatedAt: now,
            version: 1
        )
        let message = SupportMessage(
            id: UUID(),
            author: .customer,
            body: body,
            retracted: false,
            editedAt: nil,
            attachmentCount: 0,
            createdAt: now,
            version: 1
        )
        return SupportRequestDetail(request: request, messages: [message])
    }

    static var draft: NewSupportRequest {
        NewSupportRequest(
            topic: "recipes",
            title: "Recipe missing",
            body: "The recipe is not in the list.",
            relatedRecordKind: nil,
            relatedRecordID: nil
        )
    }
}

@MainActor
struct SupportStoreTests {
    @Test func loadSelectsTheFirstRequest() async {
        let first = SupportTestData.detail()
        let service = StubSupportService(requests: [first])
        let store = SupportStore(service: service)

        await store.load()

        #expect(store.phase == .ready([first.request]))
        #expect(store.selectedRequestID == first.request.id)
        #expect(store.detail == first)
    }

    @Test func loadWithoutRequestsIsTheEmptyState() async {
        let store = SupportStore(service: StubSupportService())

        await store.load()

        #expect(store.phase == .empty)
        #expect(store.selectedRequestID == nil)
        #expect(store.detail == nil)
    }

    @Test func loadMapsUnauthenticatedSecurityState() async {
        let service = StubSupportService()
        await service.setErrors(
            list: APIError.problem(
                code: "unauthenticated",
                status: 401,
                requestId: "req-auth",
                title: nil
            )
        )
        let store = SupportStore(service: service)

        await store.load()

        #expect(store.phase == .failed(.unauthenticated(requestID: "req-auth")))
    }

    @Test func loadMapsForbiddenSecurityState() async {
        let service = StubSupportService()
        await service.setErrors(
            list: APIError.problem(
                code: "forbidden",
                status: 403,
                requestId: "req-denied",
                title: nil
            )
        )
        let store = SupportStore(service: service)

        await store.load()

        #expect(store.phase == .failed(.forbidden(requestID: "req-denied")))
    }

    @Test func createAddsTheNewRequestAtTheTop() async {
        let service = StubSupportService()
        let store = SupportStore(service: service)

        let saved = await store.create(SupportTestData.draft)

        #expect(saved)
        #expect(store.detail?.request.title == "Recipe missing")
        if case let .ready(requests) = store.phase {
            #expect(requests.count == 1)
            #expect(requests.first?.title == "Recipe missing")
        } else {
            Issue.record("The phase must be ready after create.")
        }
    }

    @Test func createKeepsTheFeedbackKindAndOnlyFeedbackShowsIt() async throws {
        var draft = SupportTestData.draft
        draft.kind = "bug"
        let created = try await FixtureSupportService(requests: []).createRequest(draft)
        let text = SupportScreenText.app(locale: .tr)

        #expect(created.request.kind == "bug")
        #expect(text.subject(kind: "bug", topic: "recipes") == "Hata · Tarif")
        #expect(text.subject(kind: "question", topic: "recipes") == "Tarif")
    }

    @Test func createRejectsInvalidDraftWithoutCallingTheAPI() async {
        let service = StubSupportService()
        let store = SupportStore(service: service)
        let invalid = NewSupportRequest(
            topic: "invented",
            title: " ",
            body: "",
            relatedRecordKind: nil,
            relatedRecordID: nil
        )

        let saved = await store.create(invalid)
        let calls = await service.createCalls
        #expect(!saved)
        #expect(calls == 0)
    }

    @Test func createFailureKeepsTheSelectedRequestAndReportsTheFailure() async {
        let detail = SupportTestData.detail()
        let service = StubSupportService(requests: [detail])
        await service.setErrors(
            create: APIError.problem(
                code: "forbidden",
                status: 403,
                requestId: "req-create",
                title: nil
            )
        )
        let store = SupportStore(service: service)
        await store.load()

        let saved = await store.create(SupportTestData.draft)

        #expect(!saved)
        #expect(store.actionFailure == .forbidden(requestID: "req-create"))
        #expect(store.phase == .ready([detail.request]))
        #expect(store.detail == detail)
        #expect(!store.isSaving)
    }

    @Test func titleAndBodyLimitsMatchTheContract() {
        let valid = NewSupportRequest(
            topic: "other",
            title: String(repeating: "a", count: 200),
            body: String(repeating: "b", count: 20_000),
            relatedRecordKind: nil,
            relatedRecordID: nil
        )
        let longTitle = NewSupportRequest(
            topic: valid.topic,
            title: valid.title + "a",
            body: valid.body,
            relatedRecordKind: nil,
            relatedRecordID: nil
        )
        let longBody = NewSupportRequest(
            topic: valid.topic,
            title: valid.title,
            body: valid.body + "b",
            relatedRecordKind: nil,
            relatedRecordID: nil
        )

        #expect(SupportStore.validates(draft: valid))
        #expect(!SupportStore.validates(draft: longTitle))
        #expect(!SupportStore.validates(draft: longBody))
    }

    @Test func leadingWhitespaceCountsForTheBodyLimitButNotTheTitleLimit() {
        let title = NewSupportRequest(
            topic: "other",
            title: String(repeating: " ", count: 20) + String(repeating: "a", count: 200),
            body: "Message",
            relatedRecordKind: nil,
            relatedRecordID: nil
        )
        let body = NewSupportRequest(
            topic: "other",
            title: "Title",
            body: " " + String(repeating: "b", count: 20_000),
            relatedRecordKind: nil,
            relatedRecordID: nil
        )

        #expect(SupportStore.validates(draft: title))
        #expect(!SupportStore.validates(draft: body))
    }

    @Test func secondCreateIsIgnoredWhileTheFirstIsPending() async throws {
        let service = StubSupportService()
        await service.setCreateDelay(.milliseconds(150))
        let store = SupportStore(service: service)

        let first = Task { await store.create(SupportTestData.draft) }
        for _ in 0..<100 {
            if store.isSaving { break }
            try await Task.sleep(for: .milliseconds(2))
        }
        let second = await store.create(SupportTestData.draft)
        let calls = await service.createCalls
        let created = await first.value

        #expect(!second)
        #expect(calls == 1)
        #expect(created)
    }

    @Test func forbiddenReplyKeepsTheSelectedRequest() async {
        let detail = SupportTestData.detail()
        let service = StubSupportService(requests: [detail])
        await service.setErrors(
            message: APIError.problem(
                code: "forbidden",
                status: 403,
                requestId: "req-reply",
                title: nil
            )
        )
        let store = SupportStore(service: service)
        await store.load()

        let sent = await store.reply(body: "Another message")

        #expect(!sent)
        #expect(store.detail == detail)
        #expect(store.actionFailure == .forbidden(requestID: "req-reply"))
    }

    @Test func resolveKeepsTheDetailAndUpdatesTheStatus() async {
        let detail = SupportTestData.detail(status: "answered")
        let service = StubSupportService(requests: [detail])
        let store = SupportStore(service: service)
        await store.load()

        await store.resolve()

        #expect(store.detail?.request.status == "resolved")
        #expect(store.requests(matching: "").first?.status == "resolved")
    }

    @Test func resolveFailureKeepsTheSelectedRequestAndReportsTheFailure() async {
        let detail = SupportTestData.detail(status: "answered")
        let service = StubSupportService(requests: [detail])
        await service.setErrors(
            resolve: APIError.problem(
                code: "forbidden",
                status: 403,
                requestId: "req-resolve",
                title: nil
            )
        )
        let store = SupportStore(service: service)
        await store.load()

        await store.resolve()

        #expect(store.actionFailure == .forbidden(requestID: "req-resolve"))
        #expect(store.detail == detail)
        #expect(store.requests(matching: "").first?.status == "answered")
        #expect(!store.isSaving)
    }

    @Test func searchMatchesLongLocalizedTitlesAndRequestNumbers() async {
        let title = "iPad'deki çok uzun Türkçe tarif başlığı " + String(repeating: "A", count: 80)
        let detail = SupportTestData.detail(title: title)
        let store = SupportStore(service: StubSupportService(requests: [detail]))
        await store.load()

        #expect(store.requests(matching: "TÜRKÇE") == [detail.request])
        #expect(store.requests(matching: "#4182") == [detail.request])
        #expect(store.requests(matching: "missing").isEmpty)
    }

}

/// The detail, reply and limit cases.
extension SupportStoreTests {
    @Test func detailFailureKeepsTheListAndASecondSelectRepairsIt() async {
        let detail = SupportTestData.detail()
        let service = StubSupportService(requests: [detail])
        await service.setErrors(detail: APIError.unexpected(status: 503))
        let store = SupportStore(service: service)

        await store.load()

        #expect(store.phase == .ready([detail.request]))
        #expect(store.detail == nil)
        #expect(store.detailFailure == .unavailable(requestID: nil))
        #expect(store.actionFailure == nil)

        await service.setErrors()
        await store.select(detail.request.id)

        #expect(store.detail == detail)
        #expect(store.detailFailure == nil)
    }

    @Test func replyInAResolvedRequestOpensItAgain() async {
        let detail = SupportTestData.detail(status: "resolved")
        let store = SupportStore(service: StubSupportService(requests: [detail]))
        await store.load()

        let sent = await store.reply(body: "It is back")

        #expect(sent)
        #expect(store.detail?.request.status == "open")
        #expect(store.detail?.messages.map(\.body).last == "It is back")
        #expect(store.requests(matching: "").first?.status == "open")
    }

    @Test func replyConflictReadsTheNewStatus() async {
        let detail = SupportTestData.detail(status: "answered")
        let service = StubSupportService(requests: [detail])
        let store = SupportStore(service: service)
        await store.load()
        await service.replaceAll([
            SupportTestData.detail(id: detail.request.id, status: "closed")
        ])
        await service.setErrors(
            message: APIError.problem(code: "conflict", status: 409, requestId: "req-c", title: nil)
        )

        let sent = await store.reply(body: "Hello")

        #expect(!sent)
        #expect(store.actionFailure == .conflict(requestID: "req-c"))
        #expect(store.detail?.request.status == "closed")
        #expect(store.requests(matching: "").first?.status == "closed")
    }

    @Test func rateLimitHasItsOwnText() async {
        let detail = SupportTestData.detail()
        let service = StubSupportService(requests: [detail])
        await service.setErrors(
            message: APIError.problem(code: "rate_limited", status: 429, requestId: nil, title: nil)
        )
        let store = SupportStore(service: service)
        await store.load()

        _ = await store.reply(body: "Hello")

        #expect(store.actionFailure == .rateLimited(requestID: nil))
        store.clearActionFailure()
        #expect(store.actionFailure == nil)
    }
}
