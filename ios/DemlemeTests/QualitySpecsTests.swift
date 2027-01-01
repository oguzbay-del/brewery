@testable import Demleme
import Foundation
import Testing

private let phRange = """
{"id":"s-1","recipe_id":"r-1","parameter":"ph","min":null,"max":4.6,"unit":"pH","notes":null,\
"updated_at":"2026-12-01T09:00:00Z","version":3}
"""

private let reasonProblem = """
{"code":"validation_failed","status":422,"title":"Validation failed","request_id":"req-1",\
"errors":[{"field":"/reason","code":"required","params":{"batches":["B-042","B-050"]}}]}
"""

private func range(min: Double? = nil, max: Double? = 4.6) -> QualityTargetRange {
    QualityTargetRange(
        id: "s-1", recipeId: "r-1", parameter: "ph", min: min, max: max, unit: "pH", notes: nil, version: 3
    )
}

struct QualitySpecsServiceTests {
    private let path = "/v1/workspaces/ws-1/recipes/r-1/quality-specs"

    private func service(_ transport: QueuedTransport) -> LiveQualitySpecsService {
        LiveQualitySpecsService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api), retryKeys: RetryKeys()
        )
    }

    @Test("The ranges are the ranges of the recipe of the batch")
    func list() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(body: #"{"id":"b-1","recipe_id":"r-1"}"#),
            .init(body: #"{"items":[\#(phRange)],"next_cursor":null}"#),
        ])
        let list = try await service(transport).list(batchID: "b-1")
        #expect(list == QualitySpecList(recipeID: "r-1", ranges: [range()]))
        #expect(list.freeParameters == ["og", "fg", "abv", "ibu", "color"])
        let paths = await transport.requests.map(\.path)
        #expect(paths.last == path)
    }

    @Test("A new range sends its parameter and an idempotency key")
    func create() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(status: 201, body: phRange)])
        var draft = QualitySpecDraft(parameter: "ph")
        draft.maximum = "4,6"
        try await service(transport).create(recipeID: "r-1", draft: draft)

        let requests = await transport.requests
        let sent = try #require(requests.last)
        #expect(sent.method == "POST")
        #expect(sent.path == path)
        #expect(sent.idempotencyKey?.isEmpty == false)
        let json = try sent.json()
        #expect(json["parameter"] as? String == "ph")
        #expect((json["max"] as? NSNumber)?.doubleValue == 4.6)
        #expect(json["reason"] == nil)
    }

    @Test("A change and a deletion send the version, and the reason only when there is one")
    func writes() async throws {
        let deleted = QueuedTransport.Reply(status: 204, body: "")
        let transport = QueuedTransport([
            QueuedTransport.session(), .init(body: phRange), .init(body: phRange), deleted, deleted,
        ])
        let live = service(transport)
        var draft = QualitySpecDraft(range())
        draft.maximum = "5"
        try await live.update(range(), draft: draft, reason: nil)
        try await live.update(range(), draft: draft, reason: " New style ")
        try await live.delete(range(), reason: nil)
        try await live.delete(range(), reason: "Şu + bu")

        let sent = Array(await transport.requests.dropFirst())
        #expect(sent.map(\.method) == ["PATCH", "PATCH", "DELETE", "DELETE"])
        #expect(sent.map(\.ifMatch) == Array(repeating: #""3""#, count: 4))
        #expect(sent[0].body == #"{"max":5,"min":null,"notes":null}"#)
        #expect(sent[1].body == #"{"max":5,"min":null,"notes":null,"reason":"New style"}"#)
        #expect(sent[2].path == "\(path)/s-1")
        #expect(sent[3].path == "\(path)/s-1?reason=%C5%9Eu%20%2B%20bu")
    }
}

struct QualitySpecDraftTests {
    @Test("A range needs one limit, and the minimum is not above the maximum")
    func issues() {
        var draft = QualitySpecDraft(parameter: "og")
        #expect(draft.issue == .limitRequired)
        draft.minimum = "1,048"
        #expect(draft.issue == nil)
        #expect(draft.minimumValue == 1.048)
        draft.maximum = "1.040"
        #expect(draft.issue == .orderInvalid)
        draft.maximum = "high"
        #expect(draft.issue == .unreadableMaximum)
        draft.minimum = "low"
        #expect(draft.issue == .unreadableMinimum)
    }

    @Test("The form opens with the values of the range")
    func openValues() {
        let draft = QualitySpecDraft(range(min: 4.125))
        #expect(draft.minimumValue == 4.125)
        #expect(draft.maximumValue == 4.6)
        #expect(draft.issue == nil)
    }

    @Test("Each text is there in Turkish and English")
    func texts() {
        #expect(QualitySpecText.text("title", locale: .en) == "Target ranges")
        #expect(QualitySpecText.text("title", locale: .tr) == "Hedef aralıklar")
        #expect(QualitySpecText.notice(.forbidden, locale: .en) == "You cannot change target ranges.")
        #expect(
            QualitySpecText.text("edit_title", ["parameter": "OG"], locale: .en) == "Change the target range: OG"
        )
        #expect(QualitySpecText.table.values.allSatisfy { !$0.turkish.isEmpty && !$0.english.isEmpty })
    }
}

/// Answers each write with the next error, then with a success.
private actor StubSpecsService: QualitySpecsService {
    private var errors: [Int: String]
    private(set) var reasons: [String?] = []
    private(set) var reads = 0

    /// `errors`: problem body by status. The first write takes them.
    init(errors: [Int: String] = [:]) {
        self.errors = errors
    }

    func canManage() async -> Bool { true }

    func list(batchID _: String) async throws -> QualitySpecList {
        reads += 1
        return QualitySpecList(recipeID: "r-1", ranges: [range()])
    }

    func create(recipeID _: String, draft _: QualitySpecDraft) async throws {
        try answer(nil)
    }

    func update(_: QualityTargetRange, draft _: QualitySpecDraft, reason: String?) async throws {
        try answer(reason)
    }

    func delete(_: QualityTargetRange, reason: String?) async throws {
        try answer(reason)
    }

    private func answer(_ reason: String?) throws {
        reasons.append(reason)
        guard let (status, body) = errors.first else { return }
        errors = [:]
        APIResponseCapture.current?.store(errorBody: Data(body.utf8))
        throw APIError.make(status: status, body: Data(body.utf8), headerRequestId: nil)
    }
}

@MainActor
struct QualitySpecsStoreTests {
    private func problem(_ status: Int) -> [Int: String] {
        [status: #"{"code":"refused","status":\#(status),"title":"No"}"#]
    }

    @Test("The server asks for a reason with the batches; the second write sends it")
    func reason() async {
        let service = StubSpecsService(errors: [422: reasonProblem])
        let store = QualitySpecsStore(batchID: "b-1", service: service)
        await store.read()
        let draft = QualitySpecDraft(range(max: 5.2))
        let first = await store.save(draft, range: range(), reason: nil)
        #expect(first == .needsReason(batches: ["B-042", "B-050"]))
        #expect(store.notice == nil)
        #expect(!store.hasChanged)

        let second = await store.save(draft, range: range(), reason: "New style")
        #expect(second == .saved)
        #expect(store.hasChanged)
        let sent = await service.reasons
        #expect(sent == [nil, "New style"])
    }

    @Test("A 403 hides the controls")
    func forbidden() async {
        let store = QualitySpecsStore(batchID: "b-1", service: StubSpecsService(errors: problem(403)))
        await store.read()
        let outcome = await store.delete(range(), reason: nil)
        #expect(outcome == .closed)
        #expect(store.isRefused)
        #expect(store.notice == .forbidden)
    }

    @Test("A range that changed in the meantime is read again", arguments: [404, 409, 412])
    func stale(status: Int) async {
        let service = StubSpecsService(errors: problem(status))
        let store = QualitySpecsStore(batchID: "b-1", service: service)
        await store.read()
        let outcome = await store.save(QualitySpecDraft(range()), range: range(), reason: nil)
        #expect(outcome == .closed)
        #expect(store.notice == .stale)
        #expect(!store.isSaving)
        let reads = await service.reads
        #expect(reads == 2)
    }

    @Test("Another error keeps the form open")
    func failed() async {
        let store = QualitySpecsStore(batchID: "b-1", service: StubSpecsService(errors: problem(422)))
        await store.read()
        let outcome = await store.save(QualitySpecDraft(parameter: "og"), range: nil, reason: nil)
        #expect(outcome == .failed)
        #expect(store.notice == .failed)
        #expect(!store.isRefused)
    }
}
