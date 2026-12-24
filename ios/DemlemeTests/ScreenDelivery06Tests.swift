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

// MARK: - E61 notification inbox state

struct NotificationInboxStateTests {
    private func item(id: String, isUnread: Bool) -> PhoneNotificationItem {
        PhoneNotificationItem(
            id: id,
            title: "Mash is ready",
            subtitle: "Batch #12",
            systemImage: "bell",
            isUnread: isUnread,
            actions: []
        )
    }

    @Test func emptyInboxShowsTheEmptyState() {
        let state = NotificationInboxState(items: [], errorMessage: nil, pendingActionID: nil)
        #expect(state.showsEmpty)
        #expect(!state.showsError)
    }

    @Test func coordinatorErrorShowsTheErrorCallout() {
        let state = NotificationInboxState(
            items: [],
            errorMessage: "HTTP 503 (unavailable)",
            pendingActionID: nil
        )
        #expect(state.showsError)
        #expect(state.errorMessage == "HTTP 503 (unavailable)")
    }

    @Test func onlyAnUnreadRowCanSendAMarkReadCall() {
        let unread = item(id: "n-1", isUnread: true)
        let read = item(id: "n-2", isUnread: false)
        let state = NotificationInboxState(
            items: [unread, read],
            errorMessage: nil,
            pendingActionID: nil
        )
        #expect(!state.showsEmpty)
        #expect(state.canMarkRead(unread))
        #expect(!state.canMarkRead(read))
        #expect(NotificationInboxState.markReadAction == "approve")
        #expect(NotificationInboxState.markReadCallID(for: "n-1") == "n-1:approve")
    }

    @Test func pendingActionBlocksASecondMarkReadCall() {
        let unread = item(id: "n-1", isUnread: true)
        let state = NotificationInboxState(
            items: [unread],
            errorMessage: nil,
            pendingActionID: NotificationInboxState.markReadCallID(for: "n-1")
        )
        #expect(!state.canMarkRead(unread))
    }

    @Test func markReadButtonHasACatalogName() {
        #expect(NotificationInboxState.markReadLabel(locale: .en) == "Mark as read")
        #expect(NotificationInboxState.markReadLabel(locale: .tr) == "Okundu olarak işaretle")
    }

    @MainActor
    @Test func aFailedMarkReadShowsTheErrorAndKeepsTheRowUnread() async {
        let unread = item(id: "n-1", isUnread: true)
        let coordinator = PhoneActionCoordinator()

        await coordinator.run(
            id: NotificationInboxState.markReadCallID(for: unread.id),
            errorText: { _ in "failed" },
            operation: { throw URLError(.notConnectedToInternet) }
        )
        let state = NotificationInboxState(
            items: [unread],
            errorMessage: coordinator.errorMessage,
            pendingActionID: coordinator.pendingActionID
        )

        #expect(state.showsError)
        #expect(state.errorMessage == "failed")
        #expect(state.canMarkRead(unread))
    }
}
