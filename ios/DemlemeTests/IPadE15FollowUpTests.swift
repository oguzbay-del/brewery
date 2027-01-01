@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor FollowUpTransport: ClientTransport {
    struct Record: Sendable {
        let method: String
        let path: String
        let body: Data
        let idempotencyKey: String?
    }

    static let batchID = "0192f1c0-7a3b-7000-8000-00000000000d"
    static let recipeID = "0192f1c0-7a3b-7000-8000-00000000000e"
    static let versionID = "0192f1c0-7a3b-7000-8000-00000000000f"
    static let attachmentID = "0192f1c0-7a3b-7000-8000-0000000000a1"

    private(set) var records: [Record] = []
    private let failure: Int?

    init(failure: Int? = nil) {
        self.failure = failure
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        let path = request.path ?? ""
        if path.hasPrefix("/v1/me/session") {
            return (response, HTTPBody(Self.session))
        }
        let data = if let body {
            try await Data(collecting: body, upTo: 1 << 20)
        } else {
            Data()
        }
        records.append(
            Record(
                method: request.method.rawValue,
                path: path,
                body: data,
                idempotencyKey: request.headerFields[HTTPField.Name("Idempotency-Key")!]
            )
        )
        if let failure {
            response.status = .init(code: failure)
            response.headerFields[.contentType] = "application/problem+json"
            return (response, HTTPBody(#"{"code":"conflict","status":\#(failure),"request_id":"req-1"}"#))
        }
        switch operationID {
        case "attachment_create":
            response.status = .created
            return (response, HTTPBody(Self.created))
        case "attachment_complete":
            return (response, HTTPBody(Self.attachment))
        default:
            response.status = .created
            return (response, HTTPBody(Self.draft))
        }
    }

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brewery",
    "region":"us","status":"active","permissions":[],"shares":[]}]}
    """

    private static let attachment = """
    {"id":"\(attachmentID)","kind":"photo","record_kind":"batch","record_id":"\(batchID)",
    "content_type":"image/jpeg","size_bytes":3,"sha256":"00","caption":null,"version":1,
    "created_at":"2026-11-13T10:00:00Z","updated_at":"2026-11-13T10:00:00Z","uploaded_at":null,"deleted_at":null}
    """

    private static let created = """
    {"attachment":\(attachment),"upload":{"method":"PUT","url":"https://files.example.test/a?sig=1",
    "headers":{"content-type":"image/jpeg"},"expires_at":"2026-11-13T10:10:00Z"}}
    """

    private static let draft = """
    {"id":"0192f1c0-7a3b-7000-8000-0000000000d1","recipe_id":"\(recipeID)","number":3,"status":"draft","version":1}
    """
}

private actor FollowUpUploader: DocumentUploading {
    struct Put: Sendable {
        let data: Data
        let url: URL
        let headers: [String: String]
    }

    private(set) var puts: [Put] = []

    func put(_ data: Data, to url: URL, headers: [String: String]) async throws {
        puts.append(Put(data: data, url: url, headers: headers))
    }
}

@MainActor
struct IPadE15FollowUpTests {
    private let jpeg = Data([0xFF, 0xD8, 0xFF])

    private func makeStore(
        _ transport: FollowUpTransport, uploader: FollowUpUploader = FollowUpUploader()
    ) -> IPadE15FollowUpStore {
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        let service = LiveIPadE15FollowUpService(
            api: api,
            workspace: WorkspaceResolver(api: api),
            uploader: uploader,
            retryKeys: RetryKeys()
        )
        return IPadE15FollowUpStore(service: service)
    }

    @Test func addPhotoCreatesUploadsAndCompletes() async throws {
        let transport = FollowUpTransport()
        let uploader = FollowUpUploader()
        let store = makeStore(transport, uploader: uploader)

        await store.addPhoto(jpeg, batchID: FollowUpTransport.batchID)

        #expect(store.notice == .photoSaved)
        let records = await transport.records
        #expect(records.map(\.method) == ["POST", "POST"])
        #expect(records[0].path.hasSuffix("/attachments"))
        #expect(records[0].idempotencyKey != nil)
        #expect(records[1].path.hasSuffix("/attachments/\(FollowUpTransport.attachmentID)/complete"))
        let body = try Self.object(records[0].body)
        #expect(body["kind"] as? String == "photo")
        #expect(body["record_kind"] as? String == "batch")
        #expect(body["record_id"] as? String == FollowUpTransport.batchID)
        #expect(body["content_type"] as? String == "image/jpeg")
        #expect((body["size_bytes"] as? NSNumber)?.intValue == 3)
        #expect((body["sha256"] as? String)?.count == 64)
        let puts = await uploader.puts
        #expect(puts.map(\.data) == [jpeg])
        #expect(puts.first?.headers == ["content-type": "image/jpeg"])
    }

    @Test(arguments: [(403, IPadE15FollowUpNotice.forbidden), (500, .failed)])
    func refusedPhotoUploadsNothing(status: Int, notice: IPadE15FollowUpNotice) async {
        let uploader = FollowUpUploader()
        let store = makeStore(FollowUpTransport(failure: status), uploader: uploader)

        await store.addPhoto(jpeg, batchID: FollowUpTransport.batchID)

        #expect(store.notice == notice)
        #expect(await uploader.puts.isEmpty)
    }

    @Test func unreadablePhotoSendsNothing() async {
        let transport = FollowUpTransport()
        let store = makeStore(transport)

        await store.addPhoto(nil, batchID: FollowUpTransport.batchID)

        #expect(store.notice == .failed)
        #expect(await transport.records.isEmpty)
    }

    @Test func draftStartsFromTheVersionOfTheBatch() async throws {
        let transport = FollowUpTransport()
        let store = makeStore(transport)

        await store.makeDraft(recipeID: FollowUpTransport.recipeID, fromVersionID: FollowUpTransport.versionID)

        #expect(store.notice == .draftCreated(number: 3))
        let record = try #require(await transport.records.last)
        #expect(record.method == "POST")
        #expect(record.path.hasSuffix("/recipes/\(FollowUpTransport.recipeID)/versions"))
        #expect(record.idempotencyKey != nil)
        let body = try Self.object(record.body)
        #expect(body["from_version_id"] as? String == FollowUpTransport.versionID)
    }

    @Test(arguments: [
        (403, IPadE15FollowUpNotice.forbidden), (409, .draftRefused), (500, .failed)
    ])
    func refusedDraftShowsWhy(status: Int, notice: IPadE15FollowUpNotice) async {
        let store = makeStore(FollowUpTransport(failure: status))

        await store.makeDraft(recipeID: FollowUpTransport.recipeID, fromVersionID: FollowUpTransport.versionID)

        #expect(store.notice == notice)
    }

    @Test func summaryReadsTheRecipeOfTheBatch() throws {
        let json = #"{"batch":{"recipe_id":"r-1","recipe_version_id":"v-1","stage":"completed"}}"#

        let summary = try IPadE15BatchSummaryResponse.decode(Data(json.utf8), batchID: "b-1")

        #expect(summary.recipeID == "r-1")
        #expect(summary.recipeVersionID == "v-1")
    }

    @Test(arguments: KatalogLocale.allCases) func textsExist(locale: KatalogLocale) {
        let keys = ["brew_again", "add_photo", "draft_change", "close"]
        for key in keys.map({ "ipad.e15.\($0)" }) {
            #expect(UiText.text(key, locale: locale) != key)
        }
        let notices: [IPadE15FollowUpNotice] = [
            .photoSaved, .draftCreated(number: 3), .draftRefused, .forbidden, .failed
        ]
        for notice in notices {
            #expect(!notice.text(locale: locale).hasPrefix("ipad.e15."))
        }
        #expect(IPadE15FollowUpNotice.draftCreated(number: 3).text(locale: locale).contains("3"))
    }

    private static func object(_ data: Data) throws -> [String: Any] {
        try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }
}
