@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private let batchID = "0192f1c0-7a3b-7000-8000-00000000000e"
private let recipeID = "0192f1c0-7a3b-7000-8000-00000000000f"
private let specID = "0192f1c0-7a3b-7000-8000-00000000000a"

private actor SpecTransport: ClientTransport {
    struct Record: Sendable {
        let method: String
        let path: String
        let body: String
        let idempotencyKey: String?
        let ifMatch: String?
    }

    private(set) var records: [Record] = []
    private let permissions: String
    private let writeStatus: HTTPResponse.Status?
    private var failedReads: Int

    init(canApprove: Bool = true, writeStatus: HTTPResponse.Status? = nil, failedReads: Int = 0) {
        permissions = canApprove ? #""release.approve","batch.view""# : #""batch.view""#
        self.writeStatus = writeStatus
        self.failedReads = failedReads
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let bodyData = if let body {
            try await Data(collecting: body, upTo: 1 << 20)
        } else {
            Data()
        }
        let path = request.path ?? ""
        records.append(
            Record(
                method: request.method.rawValue,
                path: path,
                body: String(data: bodyData, encoding: .utf8) ?? "",
                idempotencyKey: request.headerFields[HTTPField.Name("Idempotency-Key")!],
                ifMatch: request.headerFields[HTTPField.Name("If-Match")!]
            )
        )

        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        if path.hasPrefix("/v1/me/session") {
            return (response, HTTPBody(sessionJSON))
        }
        if request.method != .get {
            if let writeStatus {
                return (HTTPResponse(status: writeStatus), HTTPBody(errorJSON))
            }
            if request.method == .delete {
                return (HTTPResponse(status: .noContent), nil)
            }
            if request.method == .post {
                response.status = .created
            }
            return (response, HTTPBody(specJSON))
        }
        if path.hasSuffix("/quality-specs"), failedReads > 0 {
            failedReads -= 1
            return (HTTPResponse(status: .internalServerError), HTTPBody(errorJSON))
        }
        if path.hasSuffix("/quality-specs") {
            return (response, HTTPBody(#"{"items":[\#(specJSON)],"next_cursor":null}"#))
        }
        return (response, HTTPBody(batchJSON))
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brewery",\
        "region":"us","status":"active","permissions":[\(permissions)]}]}
        """
    }

    private var batchJSON: String {
        """
        {"id":"\(batchID)","code":"B-0001","name":"House IPA",\
        "recipe_version_id":"0192f1c0-7a3b-7000-8000-00000000000d","recipe_id":"\(recipeID)",\
        "recipe_version_number":1,"stage":"packaged","created_at":"2026-12-01T09:00:00Z",\
        "updated_at":"2026-12-01T09:00:00Z","version":1}
        """
    }

    private var specJSON: String {
        """
        {"id":"\(specID)","recipe_id":"\(recipeID)","parameter":"og","min":1.048,"max":null,\
        "unit":"sg","notes":null,"updated_at":"2026-12-01T09:00:00Z","version":3}
        """
    }

    private var errorJSON: String {
        """
        {"code":"refused","request_id":"0192f1c0-7a3b-7000-8000-0000000000ff"}
        """
    }
}

private func makeService(_ transport: SpecTransport) -> LiveIPadE21SpecService {
    LiveIPadE21SpecService(
        api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport),
        retryKeys: RetryKeys()
    )
}

private func json(_ text: String) throws -> [String: Any] {
    let data = try #require(text.data(using: .utf8))
    return try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
}

private let storedSpec = QualitySpec(
    id: specID, recipeID: recipeID, parameter: "og", minimum: 1.048, maximum: nil, notes: nil, version: 3
)

struct IPadE21SpecServiceTests {
    @Test func loadReadsRangesOfTheBatchRecipe() async throws {
        let transport = SpecTransport()
        let loaded = try await makeService(transport).load(batchID: batchID)
        let ranges = try #require(loaded)

        #expect(ranges.recipeID == recipeID)
        #expect(ranges.specs == [storedSpec])
        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.path.hasSuffix("/recipes/\(recipeID)/quality-specs"))
    }

    @Test func loadWithoutApprovePermissionReadsNoRanges() async throws {
        let transport = SpecTransport(canApprove: false)
        let ranges = try await makeService(transport).load(batchID: batchID)

        #expect(ranges == nil)
        let records = await transport.records
        #expect(records.allSatisfy { $0.path.hasPrefix("/v1/me/session") })
    }

    @Test func createSendsBodyAndIdempotencyKey() async throws {
        let transport = SpecTransport()
        try await makeService(transport).create(
            recipeID: recipeID,
            parameter: "fg",
            values: QualitySpecValues(minimum: nil, maximum: 1.014, notes: "n")
        )

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "POST")
        #expect(record.idempotencyKey?.isEmpty == false)
        let body = try json(record.body)
        #expect(body["parameter"] as? String == "fg")
        #expect((body["max"] as? NSNumber)?.doubleValue == 1.014)
        #expect(body["notes"] as? String == "n")
    }

    @Test func updateSendsMergePatchWithNullAndVersion() async throws {
        let transport = SpecTransport()
        try await makeService(transport).update(
            storedSpec, values: QualitySpecValues(minimum: nil, maximum: 1.054, notes: nil)
        )

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "PATCH")
        #expect(record.path.hasSuffix("/quality-specs/\(specID)"))
        #expect(record.ifMatch == "\"3\"")
        let body = try json(record.body)
        #expect(body["min"] is NSNull)
        #expect(body["notes"] is NSNull)
        #expect((body["max"] as? NSNumber)?.doubleValue == 1.054)
    }

    @Test func deleteSendsVersion() async throws {
        let transport = SpecTransport()
        try await makeService(transport).delete(storedSpec)

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "DELETE")
        #expect(record.ifMatch == "\"3\"")
    }
}

@MainActor
struct IPadE21SpecStoreTests {
    private func loadedStore(writeStatus: HTTPResponse.Status?) async -> IPadE21SpecStore {
        let store = IPadE21SpecStore(
            batchID: batchID, service: makeService(SpecTransport(writeStatus: writeStatus))
        )
        await store.load()
        return store
    }

    private let values = QualitySpecValues(minimum: 1.05, maximum: nil, notes: nil)

    @Test func freeParametersLeaveOutTheDefinedOnes() async {
        let store = await loadedStore(writeStatus: nil)
        #expect(store.freeParameters == ["fg", "abv", "ibu", "color", "ph"])
    }

    @Test func forbiddenWriteRemovesTheControls() async {
        let store = await loadedStore(writeStatus: .forbidden)
        let close = await store.save(values, parameter: "og", editing: storedSpec)

        #expect(close)
        #expect(store.ranges == nil)
        #expect(store.noticeKey == "e21.quality.spec.save_forbidden")
        await store.load()
        #expect(store.ranges == nil)
    }

    @Test func staleWriteClosesTheFormAndReloads() async {
        let store = await loadedStore(writeStatus: .preconditionFailed)
        let close = await store.save(values, parameter: "og", editing: storedSpec)

        #expect(close)
        #expect(store.ranges != nil)
        #expect(store.noticeKey == "e21.quality.spec.stale")
    }

    @Test func savedFormSendsNothingUntilItCloses() async {
        let transport = SpecTransport()
        let store = IPadE21SpecStore(batchID: batchID, service: makeService(transport))
        await store.load()
        let first = await store.save(values, parameter: "og", editing: storedSpec)
        let sent = await transport.records.count

        #expect(first)
        #expect(store.isSaving)
        let second = await store.save(values, parameter: "og", editing: storedSpec)
        let sentAfter = await transport.records.count
        #expect(!second)
        #expect(sentAfter == sent)
        store.formClosed()
        #expect(!store.isSaving)
    }

    @Test func failedLoadCanBeRepeated() async {
        let store = IPadE21SpecStore(
            batchID: batchID, service: makeService(SpecTransport(failedReads: 1))
        )
        await store.load()
        #expect(store.loadFailed)
        await store.load()
        #expect(!store.loadFailed)
        #expect(store.ranges != nil)
    }

    @Test func failedWriteKeepsTheForm() async {
        let store = await loadedStore(writeStatus: .internalServerError)
        let close = await store.save(values, parameter: "fg", editing: nil)

        #expect(!close)
        #expect(!store.isSaving)
        #expect(store.noticeKey == "e21.quality.spec.save_failed")
        store.formOpened()
        #expect(store.noticeKey == nil)
    }
}

struct IPadE21SpecDraftTests {
    private let english = Locale(identifier: "en_US")
    private let turkish = Locale(identifier: "tr_TR")

    private func draft(_ parameter: String, min: String = "", max: String = "") -> IPadE21SpecDraft {
        var draft = IPadE21SpecDraft(parameter: parameter)
        draft.minimum = min
        draft.maximum = max
        return draft
    }

    @Test func oneLimitIsEnough() throws {
        let values = try draft("og", min: "1,048").values(locale: turkish)
        #expect(values == QualitySpecValues(minimum: 1.048, maximum: nil, notes: nil))
    }

    @Test func rulesOfTheWebForm() {
        #expect(throws: IPadE21SpecDraft.Problem.limitRequired) {
            try draft("abv").values(locale: english)
        }
        #expect(throws: IPadE21SpecDraft.Problem.orderInvalid) {
            try draft("abv", min: "6", max: "5").values(locale: english)
        }
        #expect(throws: IPadE21SpecDraft.Problem.unreadable(field: "max")) {
            try draft("ibu", max: "1,000").values(locale: english)
        }
    }

    @Test func longNoteIsRefused() throws {
        var long = draft("og", min: "1.05")
        long.notes = String(repeating: "a", count: 2000)
        #expect(try long.values(locale: english).notes?.count == 2000)
        long.notes += "a"
        #expect(throws: IPadE21SpecDraft.Problem.notesTooLong) {
            try long.values(locale: english)
        }
    }

    @Test func storedValueIsNotRounded() throws {
        let spec = QualitySpec(
            id: specID, recipeID: recipeID, parameter: "og",
            minimum: 1.0485, maximum: nil, notes: "n", version: 1
        )
        let draft = IPadE21SpecDraft(spec: spec, locale: turkish)
        #expect(draft.minimum == "1,0485")
        #expect(try draft.values(locale: turkish).minimum == 1.0485)
    }
}
