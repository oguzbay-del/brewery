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

// MARK: - E54 calibration state mapping

private let lossSuggestion = CalibrationSuggestion(
    id: "loss",
    title: DeliveryText(key: "calibration.loss", fallback: "Trub and dead-volume loss"),
    summary: "The server found a consistent difference in the last three batches.",
    currentValue: "1.0 L",
    suggestedValue: "1.4 L",
    effects: []
)

private let lossMetric = CalibrationMetric(
    id: "loss",
    title: DeliveryText(key: "calibration.loss", fallback: "Trub and dead-volume loss"),
    currentValue: "1.0 L",
    observations: ["1.1", "1.4", "1.3"],
    status: DeliveryText(key: "calibration.suggested", fallback: "Suggestion ready"),
    included: true
)

private func calibrationSnapshot(
    metrics: [CalibrationMetric] = [lossMetric],
    suggestions: [CalibrationSuggestion] = [lossSuggestion],
    access: CalibrationAccess = .readWrite
) -> CalibrationSnapshot {
    CalibrationSnapshot(
        equipmentName: "30 L all-in-one",
        metrics: metrics,
        suggestions: suggestions,
        access: access
    )
}

private actor CalibrationStubService: CalibrationServicing {
    private let result: Result<CalibrationSnapshot, CalibrationServiceError>
    private let applyResult: Result<CalibrationSnapshot, CalibrationServiceError>?
    private(set) var appliedIDs: [String] = []
    private(set) var loadedEquipmentIDs: [String] = []

    init(
        result: Result<CalibrationSnapshot, CalibrationServiceError>,
        applyResult: Result<CalibrationSnapshot, CalibrationServiceError>? = nil
    ) {
        self.result = result
        self.applyResult = applyResult
    }

    func snapshot(equipmentID: String) async throws -> CalibrationSnapshot {
        loadedEquipmentIDs.append(equipmentID)
        return try result.get()
    }

    func apply(
        suggestion: CalibrationSuggestion,
        equipmentID: String
    ) async throws -> CalibrationSnapshot {
        appliedIDs.append(suggestion.id)
        if let applyResult {
            return try applyResult.get()
        }
        return try result.get()
    }
}

@MainActor
struct CalibrationStoreTests {
    @Test func readyPhaseShowsTheServerSuggestions() async {
        let service = CalibrationStubService(result: .success(calibrationSnapshot()))
        let store = CalibrationStore(equipmentID: "eq-1", service: service)
        await store.load()
        guard case let .ready(snapshot) = store.phase else {
            Issue.record("the store must show the ready phase")
            return
        }
        #expect(snapshot.suggestions.map(\.id) == ["loss"])
        #expect(snapshot.model.equipmentName == "30 L all-in-one")
        #expect(store.canWrite)
        let loaded = await service.loadedEquipmentIDs
        #expect(loaded == ["eq-1"])
    }

    @Test func emptySnapshotShowsTheEmptyPhase() async {
        let service = CalibrationStubService(
            result: .success(calibrationSnapshot(metrics: [], suggestions: []))
        )
        let store = CalibrationStore(equipmentID: "eq-1", service: service)
        await store.load()
        guard case .empty = store.phase else {
            Issue.record("an empty snapshot must show the empty phase")
            return
        }
    }

    @Test func failedPhaseKeepsTheServerRequestID() async {
        let service = CalibrationStubService(result: .failure(.request(requestID: "req-42")))
        let store = CalibrationStore(equipmentID: "eq-1", service: service)
        await store.load()
        guard case let .failed(requestID) = store.phase else {
            Issue.record("a server problem must show the failed phase")
            return
        }
        #expect(requestID == "req-42")
        #expect(!store.canWrite)
    }

    @Test func permissionProblemShowsTheFailedPhaseWithoutRequestID() async {
        let service = CalibrationStubService(result: .failure(.forbidden))
        let store = CalibrationStore(equipmentID: "eq-1", service: service)
        await store.load()
        guard case let .failed(requestID) = store.phase else {
            Issue.record("a forbidden request must show the failed phase")
            return
        }
        #expect(requestID == nil)
        #expect(!store.canWrite)
    }

    @Test func applySendsTheSuggestionToTheServer() async {
        let service = CalibrationStubService(
            result: .success(calibrationSnapshot()),
            applyResult: .success(calibrationSnapshot(metrics: [], suggestions: []))
        )
        let store = CalibrationStore(equipmentID: "eq-1", service: service)
        await store.load()
        await store.apply(lossSuggestion)
        let applied = await service.appliedIDs
        #expect(applied == ["loss"])
        guard case .empty = store.phase else {
            Issue.record("the applied suggestion must disappear")
            return
        }
    }

    @Test func applyIsBlockedWhenTheServerGivesReadOnlyAccess() async {
        let service = CalibrationStubService(
            result: .success(calibrationSnapshot(access: .readOnly)),
            applyResult: .success(calibrationSnapshot(suggestions: []))
        )
        let store = CalibrationStore(equipmentID: "eq-1", service: service)
        await store.load()
        #expect(!store.canWrite)
        await store.apply(lossSuggestion)
        let applied = await service.appliedIDs
        #expect(applied.isEmpty)
    }

    @Test func ignoreRemovesTheSuggestionWithoutAServerCall() async {
        let service = CalibrationStubService(
            result: .success(calibrationSnapshot(metrics: [], suggestions: [lossSuggestion]))
        )
        let store = CalibrationStore(equipmentID: "eq-1", service: service)
        await store.load()
        store.ignore(lossSuggestion)
        guard case .empty = store.phase else {
            Issue.record("the ignored suggestion must disappear")
            return
        }
        let applied = await service.appliedIDs
        #expect(applied.isEmpty)
    }
}
