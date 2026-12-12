@testable import Demleme
import Foundation
import SwiftUI
import Testing

struct DeliveryFoundationTests {
    @Test func allRequestedScreenReferencesAreStable() {
        #expect(DeliveryScreenCatalogue.references.map(\.key) == [
            "E52", "E53", "E54", "E55", "E56", "E57", "E58", "E59", "E60", "E61",
        ])
        #expect(DeliveryScreenCatalogue.references.map(\.conceptPanel) == [
            "pane-ci", "pane-wr", "pane-cl", "pane-op", "pane-dz",
            "pane-nt", "pane-md", "pane-kp", "pane-gz", "pane-bk",
        ])
        #expect(DeliveryScreenCatalogue.references.filter(\.isOwnedByThisPackage).map(\.key) == [
            "E52", "E53", "E54", "E55", "E56", "E57", "E58", "E59",
        ])
    }

    @Test func overlappingScreensRemainOutsideThePackage() {
        let blocked = DeliveryScreenCatalogue.references.filter { !$0.isOwnedByThisPackage }
        #expect(blocked.map(\.key) == ["E60", "E61"])
    }

    @Test func adaptiveColumnsCollapseOnlyForCompactWidth() {
        #expect(DeliveryViewport(horizontalSizeClass: .compact).columnCount == 1)
        #expect(DeliveryViewport(horizontalSizeClass: .regular).columnCount == 2)
        #expect(DeliveryViewport(horizontalSizeClass: nil).columnCount == 2)
    }

    @Test func catalogTextUsesBothLanguagesWhenAvailable() {
        let label = DeliveryText(key: "modules.title", fallback: "Modules")
        #expect(label.localized(.en) == "Modules")
        #expect(label.localized(.tr) == "Modüller")
    }

    @Test func missingCatalogTextReportsItsFallbackWithoutExposingTheKey() {
        let label = DeliveryText(key: "delivery.test.missing", fallback: "Visible fallback")
        #expect(label.localized(.en) == "Visible fallback")
        #expect(label.localized(.tr) == "Visible fallback")
    }
}

struct DeliveryFeatureModelTests {
    @Test func customIngredientRequiresANameAfterTrimming() {
        var draft = CustomIngredientDraft(
            kind: .fermentable,
            name: " \n ",
            manufacturer: "",
            origin: "",
            notes: "",
            detail: []
        )
        #expect(!draft.canSave)
        draft.name = "Local Pilsner"
        #expect(draft.canSave)
    }

    @Test func customIngredientKindsMatchTheDocumentedAPI() {
        #expect(IngredientKind.allCases.map(\.rawValue) == [
            "fermentable", "hop", "yeast", "misc",
        ])
    }

    @Test func waterReportRequiresAProfileNameAfterTrimming() {
        var draft = WaterReportDraft(
            profileName: " ",
            ions: [],
            reportDate: "2026-09",
            documentLabel: nil,
            serverAnalysis: nil,
            reminder: nil
        )
        #expect(!draft.canSave)
        draft.profileName = "Municipal water"
        #expect(draft.canSave)
    }

    @Test func homeModeDoesNotShowShiftOrEscalationControls() {
        let model = NotificationRoutingModel(
            mode: .home,
            priorities: [],
            combineEvents: true,
            quietHours: "23:00–07:00",
            dailySummary: "20:00",
            shifts: [NotificationShift(id: "night", name: "Night", hours: "22:00–06:00", operatorName: "A")],
            escalations: [NotificationEscalation(id: 1, label: "Urgent", summary: "10 minutes")]
        )
        #expect(!model.showsBusinessControls)
        #expect(model.shifts.count == 1)
        #expect(model.escalations.count == 1)
    }

    @Test func iPadOnlyEditorsAreNotMarkedAsIPhoneCommonModels() {
        let iPadOnly = DeliveryScreenCatalogue.references
            .filter { $0.isOwnedByThisPackage && !$0.hasCommonIPhoneModel }
            .map(\.key)
        #expect(iPadOnly == ["E55", "E56"])
    }
}

private extension DeliveryScreenState {
    var readyValue: Value? {
        if case let .ready(value) = self { return value }
        return nil
    }

    var failedRequestID: String? {
        if case let .failed(requestID) = self { return requestID }
        return nil
    }

    var isEmptyState: Bool {
        if case .empty = self { return true }
        return false
    }
}

private actor FakeNotificationRoutingService: NotificationRoutingService {
    private let result: Result<NotificationRoutingModel, NotificationRoutingServiceError>
    private(set) var preferenceWrites: [NotificationPreferenceWrite] = []
    private(set) var shiftWrites: [NotificationShiftWrite] = []

    init(model: NotificationRoutingModel) {
        result = .success(model)
    }

    init(error: NotificationRoutingServiceError) {
        result = .failure(error)
    }

    func fetch() async throws -> NotificationRoutingModel {
        try result.get()
    }

    func putPreference(_ write: NotificationPreferenceWrite) async throws {
        preferenceWrites.append(write)
    }

    func putShift(_ write: NotificationShiftWrite) async throws {
        shiftWrites.append(write)
    }
}

struct NotificationRoutingStoreTests {
    private func homeModel(
        priorities: [NotificationPriorityRule] = [
            NotificationPriorityRule(id: 1, name: "Urgent", detail: "Time sensitive", delivery: "Now"),
        ],
        quietHours: String = "23:00–07:00"
    ) -> NotificationRoutingModel {
        NotificationRoutingModel(
            mode: .home,
            priorities: priorities,
            combineEvents: true,
            quietHours: quietHours,
            dailySummary: "20:00",
            shifts: [],
            escalations: []
        )
    }

    @MainActor
    @Test func loadMapsQuietHoursAndPriority() async {
        let service = FakeNotificationRoutingService(model: homeModel())
        let store = NotificationRoutingStore(service: service, canWrite: true)
        await store.load()
        #expect(store.phase.readyValue?.quietHours == "23:00–07:00")
        #expect(store.phase.readyValue?.priorities.map(\.id) == [1])
        #expect(store.model.quietHours == "23:00–07:00")
    }

    @MainActor
    @Test func loadOfEmptyRulesShowsEmptyState() async {
        let service = FakeNotificationRoutingService(model: homeModel(priorities: [], quietHours: ""))
        let store = NotificationRoutingStore(service: service, canWrite: true)
        await store.load()
        #expect(store.phase.isEmptyState)
    }

    @MainActor
    @Test func quietHoursStayVisibleWithoutPriorityRules() async {
        let service = FakeNotificationRoutingService(model: homeModel(priorities: []))
        let store = NotificationRoutingStore(service: service, canWrite: true)
        await store.load()
        #expect(!store.phase.isEmptyState)
        #expect(store.phase.readyValue?.quietHours == "23:00–07:00")
    }

    @MainActor
    @Test func failedLoadShowsRequestID() async {
        let service = FakeNotificationRoutingService(error: .request(requestID: "req-123"))
        let store = NotificationRoutingStore(service: service, canWrite: true)
        await store.load()
        #expect(store.phase.failedRequestID == "req-123")
    }

    @MainActor
    @Test func saveSendsQuietHoursAndPriority() async {
        let service = FakeNotificationRoutingService(model: homeModel())
        let store = NotificationRoutingStore(service: service, canWrite: true)
        await store.load()
        store.model.quietHours = "22:00–06:00"
        await store.save()
        let writes = await service.preferenceWrites
        #expect(writes.count == 1)
        #expect(writes.first?.quietHours == "22:00–06:00")
        #expect(writes.first?.priorities.map(\.id) == [1])
    }

    @MainActor
    @Test func saveIsDisabledWhenCanWriteIsFalse() async {
        let service = FakeNotificationRoutingService(model: homeModel())
        let store = NotificationRoutingStore(service: service, canWrite: false)
        await store.load()
        await store.save()
        let writes = await service.preferenceWrites
        #expect(writes.isEmpty)
    }

    @MainActor
    @Test func businessModeSavesShifts() async {
        let shift = NotificationShift(id: "night", name: "Night", hours: "22:00–06:00", operatorName: "A")
        let model = NotificationRoutingModel(
            mode: .brewery,
            priorities: [NotificationPriorityRule(id: 1, name: "Urgent", detail: "Now", delivery: "Now")],
            combineEvents: false,
            quietHours: "23:00–07:00",
            dailySummary: "20:00",
            shifts: [shift],
            escalations: []
        )
        let service = FakeNotificationRoutingService(model: model)
        let store = NotificationRoutingStore(service: service, canWrite: true)
        await store.load()
        await store.save()
        let shiftWrites = await service.shiftWrites
        #expect(shiftWrites.map(\.shift.id) == ["night"])
@MainActor
private final class StubTodayLayoutService: TodayLayoutService {
    private let loadResult: Result<TodayLayoutScreenModel, any Error>
    private let updateResult: Result<TodayLayoutScreenModel, any Error>
    private(set) var updateCalls = 0

    init(
        model: TodayLayoutScreenModel = .empty,
        loadResult: Result<TodayLayoutScreenModel, any Error>? = nil,
        updateResult: Result<TodayLayoutScreenModel, any Error>? = nil
    ) {
        let success = Result<TodayLayoutScreenModel, any Error>.success(model)
        self.loadResult = loadResult ?? success
        self.updateResult = updateResult ?? success
    }

    func load() async throws -> TodayLayoutScreenModel {
        try loadResult.get()
    }

    func create(_ model: TodayLayoutScreenModel) async throws -> TodayLayoutScreenModel {
        try loadResult.get()
    }

    func update(_ model: TodayLayoutScreenModel) async throws -> TodayLayoutScreenModel {
        updateCalls += 1
        return try updateResult.get()
    }
}

@MainActor
struct TodayLayoutStoreTests {
    @Test func loadingKeepsServerCardOrderAndSavedViews() async {
        let model = TodayLayoutScreenModel(
            cards: [
                TodayDashboardCard(id: "mash", enabled: true, title: "Mash", detail: "Step 1"),
                TodayDashboardCard(id: "boil", enabled: false, title: "Boil", detail: "Step 2"),
                TodayDashboardCard(id: "ferment", enabled: true, title: "Ferment", detail: "Step 3"),
            ],
            availableCards: [],
            savedViews: [
                TodaySavedView(id: "all", title: "All", selected: false),
                TodaySavedView(id: "mine", title: "Mine", selected: true),
            ]
        )
        let store = TodayLayoutStore(service: StubTodayLayoutService(model: model))

        await store.load()

        guard case let .ready(loaded) = store.state else {
            Issue.record("Expected a ready state, got \(store.state)")
            return
        }
        #expect(loaded.cards.map(\.id) == ["mash", "boil", "ferment"])
        #expect(loaded.savedViews.map(\.id) == ["all", "mine"])
        #expect(loaded.savedViews.first(where: \.selected)?.id == "mine")
    }

    @Test func emptyServerModelMapsToEmptyState() async {
        let store = TodayLayoutStore(service: StubTodayLayoutService(model: .empty))

        await store.load()

        guard case .empty = store.state else {
            Issue.record("Expected an empty state, got \(store.state)")
            return
        }
    }

    @Test func failedStateCarriesRequestID() async {
        let error = TodayLayoutStoreError.request(requestID: "req-42")
        let store = TodayLayoutStore(
            service: StubTodayLayoutService(loadResult: .failure(error))
        )

        await store.load()

        guard case let .failed(requestID) = store.state else {
            Issue.record("Expected a failed state, got \(store.state)")
            return
        }
        #expect(requestID == "req-42")
    }

    @Test func saveMapsTheServerResponseAndSavedView() async {
        let response = TodayLayoutScreenModel(
            cards: [TodayDashboardCard(id: "cold", enabled: true, title: "Cold", detail: "")],
            availableCards: [],
            savedViews: [TodaySavedView(id: "mine", title: "Mine", selected: true)]
        )
        let stub = StubTodayLayoutService(model: .empty, updateResult: .success(response))
        let store = TodayLayoutStore(service: stub)

        await store.save(.empty)

        #expect(stub.updateCalls == 1)
        #expect(store.savedViewID == "mine")
        guard case let .ready(saved) = store.state else {
            Issue.record("Expected a ready state, got \(store.state)")
            return
        }
        #expect(saved.cards.map(\.id) == ["cold"])
    }

    @Test func saveDoesNothingWhenTheUserCannotWrite() async {
        let stub = StubTodayLayoutService(model: .empty)
        let store = TodayLayoutStore(service: stub, canWrite: false)

        await store.save(.empty)

        #expect(stub.updateCalls == 0)
        #expect(store.savedViewID == nil)
    }
}

// MARK: - E53 water report save

actor WaterReportMockService: WaterReportServing {
    private(set) var createCount = 0
    private(set) var updateCount = 0
    private let snapshot: WaterProfileSnapshot
    private let failure: (any Error)?

    init(snapshot: WaterProfileSnapshot, failure: (any Error)? = nil) {
        self.snapshot = snapshot
        self.failure = failure
    }

    func create(_ input: WaterProfileInput) async throws -> WaterProfileSnapshot {
        createCount += 1
        if let failure { throw failure }
        return snapshot
    }

    func update(id: String, input: WaterProfileInput) async throws -> WaterProfileSnapshot {
        updateCount += 1
        if let failure { throw failure }
        return snapshot
    }

    func counts() -> (create: Int, update: Int) {
        (createCount, updateCount)
    }
}

@MainActor
struct WaterReportStoreTests {
    private let snapshot = WaterProfileSnapshot(
        id: "profile-1",
        name: "Istanbul supply",
        reportDate: "2026-09",
        ions: [WaterIonValue(id: "ca", amount: 38, unit: "mg/L")],
        serverAnalysis: "Server ion-balance result: consistent",
        reminder: "6 months",
        documentLabel: "report.pdf"
    )

    private func makeDraft() -> WaterReportDraft {
        WaterReportDraft(
            profileName: "Istanbul supply",
            ions: [
                DeliveryEditableField(
                    id: "ca",
                    label: DeliveryText(key: "water.calcium_ppm", fallback: "Calcium"),
                    value: "38",
                    unit: "mg/L"
                )
            ],
            reportDate: "2026-09",
            documentLabel: "report.pdf",
            serverAnalysis: nil,
            reminder: nil
        )
    }

    private func isReady(
        _ state: DeliveryScreenState<WaterProfileSnapshot>,
        equals expected: WaterProfileSnapshot
    ) -> Bool {
        if case let .ready(value) = state { return value == expected }
        return false
    }

    private func isEmpty(_ state: DeliveryScreenState<WaterProfileSnapshot>) -> Bool {
        if case .empty = state { return true }
        return false
    }

    private func didFail(_ state: DeliveryScreenState<WaterProfileSnapshot>) -> Bool {
        if case .failed = state { return true }
        return false
    }

    private func failedRequestID(_ state: DeliveryScreenState<WaterProfileSnapshot>) -> String? {
        if case let .failed(requestID) = state { return requestID }
        return nil
    }

    @Test func saveCreatesWhenNoProfileExists() async {
        let service = WaterReportMockService(snapshot: snapshot)
        let store = WaterReportStore(draft: makeDraft(), canWrite: true, service: service)
        await store.save()
        #expect(isReady(store.state, equals: snapshot))
        let counts = await service.counts()
        #expect(counts.create == 1)
        #expect(counts.update == 0)
    }

    @Test func secondSaveUpdatesTheCreatedProfile() async {
        let service = WaterReportMockService(snapshot: snapshot)
        let store = WaterReportStore(draft: makeDraft(), canWrite: true, service: service)
        await store.save()
        await store.save()
        #expect(isReady(store.state, equals: snapshot))
        let counts = await service.counts()
        #expect(counts.create == 1)
        #expect(counts.update == 1)
    }

    @Test func failureWithoutRequestIDMapsToFailed() async {
        let service = WaterReportMockService(
            snapshot: snapshot,
            failure: URLError(.notConnectedToInternet)
        )
        let store = WaterReportStore(draft: makeDraft(), canWrite: true, service: service)
        await store.save()
        #expect(didFail(store.state))
        #expect(failedRequestID(store.state) == nil)
    }

    @Test func readOnlyStoreDoesNotSave() async {
        let service = WaterReportMockService(snapshot: snapshot)
        let store = WaterReportStore(draft: makeDraft(), canWrite: false, service: service)
        await store.save()
        #expect(isEmpty(store.state))
        let counts = await service.counts()
        #expect(counts.create == 0)
        #expect(counts.update == 0)
    }

    @Test func invalidIonValueFailsWithoutCallingTheService() async {
        var draft = makeDraft()
        draft.ions = [
            DeliveryEditableField(
                id: "ca",
                label: DeliveryText(key: "water.calcium_ppm", fallback: "Calcium"),
                value: "not a number"
            )
        ]
        let service = WaterReportMockService(snapshot: snapshot)
        let store = WaterReportStore(draft: draft, canWrite: true, service: service)
        await store.save()
        #expect(didFail(store.state))
        #expect(failedRequestID(store.state) == nil)
        let counts = await service.counts()
        #expect(counts.create == 0)
    }

    @Test func requestIDIsNilForANonAPIError() {
        #expect(WaterReportStore.requestID(from: URLError(.badServerResponse)) == nil)
    }
}
