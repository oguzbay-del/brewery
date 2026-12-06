@testable import Demleme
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
        let service = FakeNotificationRoutingService(model: homeModel(priorities: []))
        let store = NotificationRoutingStore(service: service, canWrite: true)
        await store.load()
        #expect(store.phase.isEmptyState)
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
    }
}
