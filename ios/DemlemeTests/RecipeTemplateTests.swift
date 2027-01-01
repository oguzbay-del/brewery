@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor TemplateFake: RecipeTemplateService {
    var pages: [String?: RecipeTemplatePage] = [:]
    var queries: [String] = []
    var copyKeys: [String] = []
    var copyFailures: [any Error] = []
    var listFailure: (any Error)?

    func setPage(_ page: RecipeTemplatePage, cursor: String?) {
        pages[cursor] = page
    }

    func setCopyFailures(_ value: [any Error]) {
        copyFailures = value
    }

    func setListFailure(_ value: (any Error)?) {
        listFailure = value
    }

    func templates(query: String, cursor: String?) async throws -> RecipeTemplatePage {
        queries.append(query)
        if let listFailure { throw listFailure }
        return pages[cursor] ?? RecipeTemplatePage(items: [], nextCursor: nil)
    }

    func copy(templateID: String, idempotencyKey: String) async throws -> CopiedRecipe {
        copyKeys.append(idempotencyKey)
        if !copyFailures.isEmpty { throw copyFailures.removeFirst() }
        return CopiedRecipe(recipeID: "r-\(templateID)", draftVersionID: "v1", name: "Copy")
    }
}

private func item(_ id: String) -> RecipeTemplateItem {
    RecipeTemplateItem(id: id, name: "T \(id)", summary: nil, complete: true, sourceOG: 1.05, sourceIBU: 40)
}

/// Counts the keys it makes, so a test can see a new key.
private final class KeyMaker: @unchecked Sendable {
    private var count = 0
    func next() -> String {
        count += 1
        return "key-\(count)"
    }
}

/// Answers `recipe_template_list`, `recipe_template_copy` and the session. Records the requests.
private final class TemplateTransport: ClientTransport, @unchecked Sendable {
    struct Sent {
        let operationID: String
        let path: String
        let headers: HTTPFields
    }

    var sent: [Sent] = []

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        sent.append(Sent(operationID: operationID, path: request.path ?? "", headers: request.headerFields))
        let json: String
        var status = HTTPResponse.Status.ok
        switch operationID {
        case "me_session_get":
            json = """
            {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":null,\
            "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
            "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
            "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"home","name":"Brewery",\
            "region":"us","status":"active","permissions":["recipe.edit"],"shares":[],"landing_screen":null}]}
            """
        case "recipe_template_copy":
            status = .created
            json = """
            {"id":"0192f1c0-7a3b-7000-8000-0000000000aa","name":"5am Saint","kind":"all_grain",\
            "draft_version_id":"0192f1c0-7a3b-7000-8000-0000000000ab","approved_version_id":null,\
            "folder_id":null,"is_favorite":false,"is_locked":false,"notes":null,"tag_ids":[],\
            "created_at":"2026-12-22T10:00:00Z","updated_at":"2026-12-22T10:00:00Z","deleted_at":null,\
            "version":1}
            """
        default:
            json = """
            {"items":[{"id":"0192f1c0-7a3b-7000-8000-0000000000t1","name":"5am Saint","kind":"all_grain",\
            "batch_volume_l":20.0,"complete":false,"data_source":"diydog:5am_saint",\
            "data_license":"NOASSERTION","source_og_sg":1.05,"source_fg_sg":1.01,"source_ibu":35.0,\
            "source_srm":12.0,"summary":"Amber ale"}],"next_cursor":"c2"}
            """
        }
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = "application/json"
        return (response, HTTPBody(json))
    }
}

@MainActor
struct RecipeTemplatePickerStoreTests {
    @Test("A search loads the first page; load more adds the next page")
    func searchAndMore() async {
        let fake = TemplateFake()
        await fake.setPage(RecipeTemplatePage(items: [item("a")], nextCursor: "c2"), cursor: nil)
        await fake.setPage(RecipeTemplatePage(items: [item("b")], nextCursor: nil), cursor: "c2")
        let store = RecipeTemplatePickerStore(service: fake)

        await store.search("saint")
        #expect(store.listPhase == .ready)
        #expect(store.items.map(\.id) == ["a"])
        #expect(store.nextCursor == "c2")

        await store.loadMore()
        #expect(store.items.map(\.id) == ["a", "b"])
        #expect(store.nextCursor == nil)
        #expect(await fake.queries == ["saint", "saint"])
    }

    @Test("A failed list shows the error; retry runs the same search")
    func listFailure() async {
        let fake = TemplateFake()
        await fake.setListFailure(APIError.unexpected(status: 500))
        let store = RecipeTemplatePickerStore(service: fake)
        await store.search("ipa")
        #expect(store.listPhase == .failed)

        await fake.setListFailure(nil)
        await store.retry()
        #expect(store.listPhase == .ready)
        #expect(await fake.queries == ["ipa", "ipa"])
    }

    @Test("A retry of a failed copy sends the same idempotency key")
    func copyRetryKeepsKey() async {
        let fake = TemplateFake()
        await fake.setCopyFailures([APIError.unexpected(status: 503)])
        let keys = KeyMaker()
        let store = RecipeTemplatePickerStore(service: fake, makeKey: { keys.next() })

        await store.copy("t1")
        #expect(store.copyPhase == .failed(templateID: "t1", forbidden: false))
        #expect(store.copied == nil)

        await store.retryCopy()
        #expect(store.copyPhase == .idle)
        #expect(store.copied?.recipeID == "r-t1")
        #expect(await fake.copyKeys == ["key-1", "key-1"])
    }

    @Test("Another template gets a new key")
    func newTemplateNewKey() async {
        let fake = TemplateFake()
        await fake.setCopyFailures([APIError.unexpected(status: 503)])
        let keys = KeyMaker()
        let store = RecipeTemplatePickerStore(service: fake, makeKey: { keys.next() })
        await store.copy("t1")
        await store.copy("t2")
        #expect(await fake.copyKeys == ["key-1", "key-2"])
        #expect(store.copied?.recipeID == "r-t2")
    }

    @Test("A 403 copy shows the permission error without a retry")
    func forbiddenCopy() async {
        let fake = TemplateFake()
        await fake.setCopyFailures([
            APIError.problem(code: "forbidden", status: 403, requestId: "r1", title: nil),
        ])
        let store = RecipeTemplatePickerStore(service: fake)
        await store.copy("t1")
        #expect(store.copyPhase == .failed(templateID: "t1", forbidden: true))
        await store.retryCopy()
        #expect(await fake.copyKeys.count == 1)
    }

    @Test("The source values line uses the catalog text")
    func figures() {
        let line = RecipeTemplatePickerView.figures(item("a"), locale: .en)
        #expect(line == "Source values: OG 1.050, 40 IBU")
        let none = RecipeTemplateItem(
            id: "x", name: "X", summary: nil, complete: true, sourceOG: nil, sourceIBU: 30
        )
        #expect(RecipeTemplatePickerView.figures(none, locale: .en) == nil)
    }

    @Test("The iPad always offers templates; the iPhone only in Home mode")
    func deviceRule() {
        #expect(RecipeBatchRoute.offersTemplates(isPad: true, mode: "business"))
        #expect(RecipeBatchRoute.offersTemplates(isPad: false, mode: "home"))
        #expect(!RecipeBatchRoute.offersTemplates(isPad: false, mode: "business"))
        #expect(!RecipeBatchRoute.offersTemplates(isPad: false, mode: nil))
    }
}

struct LiveRecipeTemplateServiceTests {
    private static let serverURL = URL(string: "https://api.example.test")!

    private func service(_ transport: TemplateTransport) -> LiveRecipeTemplateService {
        let api = APIClient(serverURL: Self.serverURL, transport: transport)
        return LiveRecipeTemplateService(api: api, workspace: WorkspaceResolver(api: api))
    }

    @Test("The list sends the search, the page size and the name sort")
    func list() async throws {
        let transport = TemplateTransport()
        let page = try await service(transport).templates(query: " saint ", cursor: "c1")

        #expect(page.items.first?.name == "5am Saint")
        #expect(page.items.first?.complete == false)
        #expect(page.items.first?.sourceOG == 1.05)
        #expect(page.items.first?.summary == "Amber ale")
        #expect(page.nextCursor == "c2")
        let request = try #require(transport.sent.last)
        #expect(request.operationID == "recipe_template_list")
        #expect(request.path.contains("/recipe-templates?"))
        #expect(request.path.contains("q=saint"))
        #expect(request.path.contains("limit=50"))
        #expect(request.path.contains("sort=name"))
        #expect(request.path.contains("cursor=c1"))
    }

    @Test("The copy sends the Idempotency-Key and returns the new draft")
    func copy() async throws {
        let transport = TemplateTransport()
        let copied = try await service(transport).copy(templateID: "tid", idempotencyKey: "key-9")

        #expect(copied.recipeID == "0192f1c0-7a3b-7000-8000-0000000000aa")
        #expect(copied.draftVersionID == "0192f1c0-7a3b-7000-8000-0000000000ab")
        let request = try #require(transport.sent.last)
        #expect(request.operationID == "recipe_template_copy")
        #expect(request.path.hasSuffix("/recipe-templates/tid/copy"))
        #expect(request.headers[HTTPField.Name("Idempotency-Key")!] == "key-9")
    }
}
