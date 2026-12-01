@testable import Demleme
import Foundation
import Testing

private actor FixtureScreenDeliveryService: ScreenDeliveryService {
    var pages: [String: ScreenDeliveryPage] = [:]
    var error: (any Error)?
    var delay: Duration?
    private(set) var cursors: [String?] = []

    init(
        pages: [String: ScreenDeliveryPage] = [:],
        error: (any Error)? = nil,
        delay: Duration? = nil
    ) {
        self.pages = pages
        self.error = error
        self.delay = delay
    }

    func configure(pages: [String: ScreenDeliveryPage]? = nil, error: (any Error)? = nil, delay: Duration? = nil) {
        if let pages { self.pages = pages }
        self.error = error
        self.delay = delay
    }

    func load(cursor: String?) async throws -> ScreenDeliveryPage {
        cursors.append(cursor)
        if let delay { try await Task.sleep(for: delay) }
        if let error { throw error }
        return pages[cursor ?? "first"] ?? ScreenDeliveryPage(records: [], nextCursor: nil)
    }
}

@MainActor
struct ScreenDeliveryStoreTests {
    private let first = ScreenDeliveryRecord(
        id: "first",
        title: "First",
        subtitle: nil,
        status: nil,
        fields: []
    )
    private let second = ScreenDeliveryRecord(
        id: "second",
        title: "Second",
        subtitle: nil,
        status: nil,
        fields: []
    )

    @Test func readyAndEmptyStatesUseServerRecords() async {
        let service = FixtureScreenDeliveryService(pages: [
            "first": ScreenDeliveryPage(records: [first], nextCursor: nil),
        ])
        let store = ScreenDeliveryStore(service: service)
        await store.load()
        #expect(store.phase == .ready)
        #expect(store.records == [first])

        await service.configure(pages: ["first": ScreenDeliveryPage(records: [], nextCursor: nil)])
        await store.load()
        #expect(store.phase == .empty)
        #expect(store.records.isEmpty)
    }

    @Test func permissionFailuresUseExplicitStates() async {
        let denied = FixtureScreenDeliveryService(
            error: APIError.problem(code: "forbidden", status: 403, requestId: "req-403", title: nil)
        )
        let deniedStore = ScreenDeliveryStore(service: denied)
        await deniedStore.load()
        #expect(deniedStore.phase == .denied)

        let signIn = FixtureScreenDeliveryService(
            error: APIError.problem(code: "unauthenticated", status: 401, requestId: "req-401", title: nil)
        )
        let signInStore = ScreenDeliveryStore(service: signIn)
        await signInStore.load()
        #expect(signInStore.phase == .signInRequired)
    }

    @Test func unexpectedFailureKeepsRequestID() async {
        let service = FixtureScreenDeliveryService(
            error: APIError.problem(code: "problem", status: 500, requestId: "req-500", title: nil)
        )
        let store = ScreenDeliveryStore(service: service)
        await store.load()
        #expect(store.phase == .failed(requestID: "req-500"))
    }

    @Test func paginationDeDuplicatesRecordsAndUsesCursor() async {
        let service = FixtureScreenDeliveryService(pages: [
            "first": ScreenDeliveryPage(records: [first], nextCursor: "next"),
            "next": ScreenDeliveryPage(records: [first, second], nextCursor: nil),
        ])
        let store = ScreenDeliveryStore(service: service)
        await store.load()
        await store.loadMore()
        #expect(store.records == [first, second])
        #expect(store.nextCursor == nil)
        #expect(await service.cursors == [nil, "next"])
    }

    @Test func repeatedCursorStopsPagination() async {
        let service = FixtureScreenDeliveryService(pages: [
            "first": ScreenDeliveryPage(records: [first], nextCursor: "next"),
            "next": ScreenDeliveryPage(records: [second], nextCursor: "next"),
        ])
        let store = ScreenDeliveryStore(service: service)
        await store.load()
        await store.loadMore()
        #expect(store.records == [first])
        #expect(store.pageFailed)
    }

    @Test func pageFailureKeepsCurrentRecords() async {
        let service = FixtureScreenDeliveryService(pages: [
            "first": ScreenDeliveryPage(records: [first], nextCursor: "next"),
        ])
        let store = ScreenDeliveryStore(service: service)
        await store.load()
        await service.configure(error: APIError.unexpected(status: 503))
        await store.loadMore()
        #expect(store.phase == .ready)
        #expect(store.records == [first])
        #expect(store.pageFailed)
    }

    @Test func staleLoadCannotReplaceCurrentRecords() async {
        let service = FixtureScreenDeliveryService(
            pages: ["first": ScreenDeliveryPage(records: [first], nextCursor: nil)],
            delay: .seconds(10)
        )
        let store = ScreenDeliveryStore(service: service)
        let stale = Task { await store.load() }
        await Task.yield()
        await service.configure(
            pages: ["first": ScreenDeliveryPage(records: [second], nextCursor: nil)],
            delay: nil
        )
        await store.load()
        stale.cancel()
        await stale.value
        #expect(store.records == [second])
    }
}

struct ScreenDeliveryContractTests {
    @Test func screenKeysMatchConceptPanels() {
        #expect(ScreenDeliveryPresentation.allCases.map(\.rawValue) == [
            "E12", "E13", "E14", "E15", "E16", "E17", "E18", "E19", "E20",
        ])
        #expect(ScreenDeliveryPresentation.allCases.map(\.conceptPanel) == [
            "pane-wa", "pane-mm", "pane-im", "pane-bs", "pane-tools",
            "pane-ing", "pane-cmp", "pane-td", "pane-ap",
        ])
    }

    @Test func adaptivePolicySupportsIPadWidthsAndReflow() {
        let spacing = DemlemeMetric.space3
        #expect(ScreenDeliveryLayout.columnCount(for: 802, spacing: spacing) >= 2)
        #expect(ScreenDeliveryLayout.columnCount(for: 992, spacing: spacing) >= 3)
        #expect(ScreenDeliveryLayout.columnCount(for: 1162, spacing: spacing) >= 4)
        #expect(ScreenDeliveryLayout.columnCount(for: 1334, spacing: spacing) >= 4)
        #expect(ScreenDeliveryLayout.columnCount(for: 390, spacing: spacing) == 1)
        #expect(ScreenDeliveryLayout.columnCount(for: 320, spacing: spacing) == 1)
    }

    @Test func accessibilityIdentifiersIncludeScreenAndRecord() {
        #expect(ScreenDeliveryPresentation.water.accessibilityPrefix == "screen_delivery.E12")
        #expect(ScreenDeliveryPresentation.approvals.accessibilityPrefix == "screen_delivery.E20")
    }

    @Test func parserReadsPagesAndNestedContractValues() throws {
        let data = Data(
            """
            {
              "items": [{
                "id": "profile",
                "name": "Pale",
                "kind": "target",
                "calcium_mg_l": 50,
                "steps": [{"name": "Mash in", "temp_c": 66}]
              }],
              "next_cursor": "next"
            }
            """.utf8
        )
        let page = try ScreenDeliveryJSONParser.parse(data, source: .waterProfiles)
        #expect(page.nextCursor == "next")
        #expect(page.records.count == 1)
        #expect(page.records[0].title == "Pale")
        #expect(page.records[0].fields.first(where: { $0.id == "calcium_mg_l" })?.value == "50")
        #expect(page.records[0].fields.contains(where: {
            $0.id == "steps" && $0.value.contains("Mash in")
        }))
    }

    @Test func parserUsesImportRecipeCollection() throws {
        let data = Data(
            """
            {
              "id": "import",
              "format": "beerjson",
              "recipes": [{"index": 0, "name": "Import", "kind": "all_grain", "warnings": []}]
            }
            """.utf8
        )
        let page = try ScreenDeliveryJSONParser.parse(data, source: .importPreview(id: "import"))
        #expect(page.records.map(\.title) == ["Import"])
        #expect(page.records[0].id == "item-0")
    }

    @Test func labelsSupportTurkishAndEnglishHosts() {
        let turkish = ScreenDeliveryLabels(
            title: "Su ve pH",
            loading: "Yükleniyor",
            empty: "Kayıt yok",
            error: "Yüklenemedi",
            retry: "Yeniden dene",
            loadMore: "Daha fazla",
            signIn: "Giriş yapın",
            permissionDenied: "Yetki yok",
            selectItem: "Bir profil seçin",
            requestID: "İstek kimliği",
            fieldNames: ["calcium_mg_l": "Kalsiyum"],
            fallbackItem: "Kayıt"
        )
        let english = ScreenDeliveryLabels(
            title: "Water and pH",
            loading: "Loading",
            empty: "No records",
            error: "Could not load",
            retry: "Retry",
            loadMore: "Load more",
            signIn: "Sign in",
            permissionDenied: "No permission",
            selectItem: "Select a profile",
            requestID: "Request ID",
            fieldNames: ["calcium_mg_l": "Calcium"],
            fallbackItem: "Record"
        )
        #expect(turkish != english)
        #expect(turkish.fieldNames["calcium_mg_l"] == "Kalsiyum")
        #expect(english.fieldNames["calcium_mg_l"] == "Calcium")
    }
}
