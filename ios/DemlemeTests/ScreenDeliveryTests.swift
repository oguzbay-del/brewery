@testable import Demleme
import Foundation
import Testing

private actor FixtureScreenDeliveryService: ScreenDeliveryService {
    var pages: [String: ScreenDeliveryPage] = [:]
    var error: APIError?
    var delay: Duration?
    private(set) var cursors: [String?] = []

    init(
        pages: [String: ScreenDeliveryPage] = [:],
        error: APIError? = nil,
        delay: Duration? = nil
    ) {
        self.pages = pages
        self.error = error
        self.delay = delay
    }

    func configure(pages: [String: ScreenDeliveryPage]? = nil, error: APIError? = nil, delay: Duration? = nil) {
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

struct ScreenDeliveryReferenceTests {
    @Test func allScreenKeysUseTheAuthorizedPanels() {
        #expect(ScreenDeliveryKey.allCases.map(\.rawValue) == [
            "E21", "E22", "E23", "E24", "E25", "E26", "E27", "E28", "E29", "E30",
        ])
        #expect(ScreenDeliveryKey.allCases.map(\.panelID) == [
            "pane-qa", "pane-cip", "pane-kg", "pane-sh", "pane-ym",
            "pane-rp", "pane-fp", "pane-ru", "pane-eqw", "pane-dv",
        ])
        #expect(ScreenDeliveryKey.e24.accessibilityIdentifier == "ipad.e24.pane-sh")
    }
}

struct QualityDeliveryTests {
    @Test func releaseRequiresServerDecision() {
        let blocked = QualityReleaseSummary(
            checks: [],
            actionTitle: "Release",
            blockedMessage: "Blocked",
            canRelease: false
        )
        let ready = QualityReleaseSummary(
            checks: [],
            actionTitle: "Release",
            blockedMessage: "",
            canRelease: true
        )

        #expect(!QualityScreenPolicy.isReleaseEnabled(blocked))
        #expect(QualityScreenPolicy.isReleaseEnabled(ready))
    }
}

struct CipDeliveryTests {
    @Test func completionWaitsForEveryStep() {
        let steps = [
            CipStep(
                id: "rinse",
                name: "Rinse",
                concentration: "0",
                temperature: "20",
                duration: "5",
                completed: true
            ),
            CipStep(
                id: "caustic",
                name: "Caustic",
                concentration: "2",
                temperature: "70",
                duration: "20",
                completed: false
            ),
        ]
        var state = CipScreenState(steps: steps)

        #expect(state.isCompleted("rinse"))
        #expect(!state.canComplete(steps: steps))
        state.setCompleted(true, stepID: "caustic")
        #expect(state.canComplete(steps: steps))
        state.setCompleted(false, stepID: "rinse")
        #expect(!state.canComplete(steps: steps))
    }

    @Test func emptyChecklistCannotComplete() {
        #expect(!CipScreenState(steps: []).canComplete(steps: []))
    }
}

struct KegDeliveryTests {
    private let items = [
        KegListItem(
            id: "one",
            serial: "K30-0147",
            packageType: "Keg 30 L",
            status: "Filled",
            statusTone: .info,
            lot: "LOT-10",
            lastScan: "09:12",
            details: []
        ),
        KegListItem(
            id: "two",
            serial: "K30-0098",
            packageType: "Keg 30 L",
            status: "Dirty",
            statusTone: .error,
            lot: "LOT-11",
            lastScan: "08:05",
            details: []
        ),
    ]

    @Test func filterMatchesSerialPackageStatusAndLot() {
        var state = KegScreenState()
        state.query = "k30-0098"
        #expect(state.filtered(items).map(\.id) == ["two"])
        state.query = "lot-10"
        #expect(state.filtered(items).map(\.id) == ["one"])
    }

    @Test func statusFilterCombinesWithQuery() {
        var state = KegScreenState(statusFilter: "Dirty")
        state.query = "Keg 30"
        #expect(state.filtered(items).map(\.id) == ["two"])
        state.statusFilter = "Filled"
        #expect(state.filtered(items).map(\.id) == ["one"])
    }
}

struct FermentationDeliveryTests {
    private let first = FermentationProfileStep(
        id: "primary",
        name: "Primary",
        temperature: "19",
        duration: "4",
        ramp: "0"
    )
    private let second = FermentationProfileStep(
        id: "rest",
        name: "Rest",
        temperature: "21",
        duration: "2",
        ramp: "60"
    )

    @Test func reorderKeepsStepIdentityAndValues() {
        var draft = FermentationProfileDraft(steps: [first, second])

        draft.moveStep(from: IndexSet(integer: 0), to: 2)

        #expect(draft.steps.map(\.id) == ["rest", "primary"])
        #expect(draft.steps.last == first)
    }

    @Test func unknownUpdateDoesNotCreateAStep() {
        var draft = FermentationProfileDraft(steps: [first])
        draft.update(second)
        #expect(draft.steps == [first])
    }
}

struct AlertRuleDeliveryTests {
    @Test func togglesPreserveRuleIDState() {
        let rules = [
            AlertRule(
                id: "gravity",
                title: "Gravity",
                detail: "",
                enabled: true,
                ifValues: [],
                thenValues: []
            ),
            AlertRule(
                id: "temperature",
                title: "Temperature",
                detail: "",
                enabled: false,
                ifValues: [],
                thenValues: []
            ),
        ]
        var state = AlertRuleScreenState(rules: rules)
        #expect(state.isEnabled("gravity"))
        #expect(!state.isEnabled("temperature"))

        state.setEnabled(false, ruleID: "gravity")
        state.setEnabled(true, ruleID: "temperature")

        #expect(!state.isEnabled("gravity"))
        #expect(state.isEnabled("temperature"))
    }
}

struct EquipmentWizardDeliveryTests {
    @Test func eachStepRequiresOnlyItsAuthorizedInput() {
        var draft = EquipmentWizardDraft.empty
        #expect(!draft.isComplete(at: 0))
        draft.systemType = "all_grain"
        #expect(draft.isComplete(at: 0))

        #expect(!draft.isComplete(at: 1))
        draft.kettleVolume = "35"
        draft.targetVolume = "23"
        #expect(draft.isComplete(at: 1))

        #expect(draft.isComplete(at: 2))
        draft.efficiency = "72"
        #expect(draft.isComplete(at: 2))
        #expect(draft.isComplete(at: 3))
    }

    @Test func unknownStepIsNeverComplete() {
        #expect(!EquipmentWizardDraft.empty.isComplete(at: 4))
    }

    @Test func unsupportedMethodCannotAdvance() {
        var draft = EquipmentWizardDraft.empty
        draft.systemType = "single"
        #expect(!draft.isComplete(at: 0))
    }
}

struct DeviceDeliveryTests {
    private let items = [
        DeviceListItem(
            id: "tilt",
            name: "Tilt Red",
            connection: "Bluetooth",
            assignment: "Batch 12",
            lastReading: "4 min",
            battery: "80%",
            isAvailable: true,
            needsAttention: false,
            details: []
        ),
        DeviceListItem(
            id: "pill",
            name: "RAPT Pill",
            connection: "Wi-Fi",
            assignment: "Batch 11",
            lastReading: "15 min",
            battery: "62%",
            isAvailable: false,
            needsAttention: false,
            details: []
        ),
        DeviceListItem(
            id: "ispindel",
            name: "iSpindel",
            connection: "HTTP",
            assignment: "Batch 9",
            lastReading: "7 h",
            battery: "",
            isAvailable: false,
            needsAttention: true,
            details: []
        ),
    ]

    @Test func searchAndAvailabilityPreserveAttention() {
        var state = DeviceScreenState(availableOnly: true)
        #expect(state.filtered(items).map(\.id) == ["tilt"])

        state.availableOnly = false
        state.query = "7 h"
        #expect(state.filtered(items).map(\.id) == [])
        state.query = "RAPT"
        #expect(state.filtered(items).map(\.id) == ["pill"])
        #expect(items.last?.needsAttention == true)
    }
}
