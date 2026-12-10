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

@MainActor
struct ModeSeparationStoreTests {
    @Test func loadPublishesReadySnapshot() async {
        let snapshot = ModeSeparationSnapshot(
            currentMode: .home,
            homeFeatures: [ModeFeature(id: "yeast", name: "Yeast", detail: "", access: .on)],
            breweryFeatures: [ModeFeature(id: "production", name: "Production", detail: "", access: .off)],
            canWrite: true
        )
        let store = ModeSeparationStore(
            service: ModeStubService(modulesBehavior: .success(snapshot), updateBehavior: .success(snapshot))
        )

        await store.load()

        #expect(store.readySnapshot == snapshot)
        #expect(store.canWrite)
    }

    @Test func loadMapsEmptyModulesToEmptyState() async {
        let snapshot = ModeSeparationSnapshot(
            currentMode: .home,
            homeFeatures: [],
            breweryFeatures: [],
            canWrite: false
        )
        let store = ModeSeparationStore(
            service: ModeStubService(modulesBehavior: .success(snapshot), updateBehavior: .success(snapshot))
        )

        await store.load()

        #expect(store.isEmptyState)
    }

    @Test func loadMapsServiceErrorToFailedWithRequestID() async {
        let store = ModeSeparationStore(
            service: ModeStubService(
                modulesBehavior: .failure(.request(requestID: "req-1")),
                updateBehavior: .failure(.request(requestID: "req-1"))
            )
        )

        await store.load()

        #expect(store.isFailedState)
        #expect(store.failedRequestID == "req-1")
    }

    @Test func saveIsIgnoredWhenReadOnly() async {
        let snapshot = ModeSeparationSnapshot(
            currentMode: .home,
            homeFeatures: [ModeFeature(id: "yeast", name: "Yeast", detail: "", access: .on)],
            breweryFeatures: [],
            canWrite: false
        )
        let store = ModeSeparationStore(
            service: ModeStubService(
                modulesBehavior: .success(snapshot),
                updateBehavior: .failure(.request(requestID: "should-not-happen"))
            )
        )

        await store.load()
        await store.save()

        #expect(store.readySnapshot == snapshot)
        #expect(store.saveRequestID == nil)
    }

    @Test func saveSendsUpdateWhenWritable() async {
        let loaded = ModeSeparationSnapshot(
            currentMode: .home,
            homeFeatures: [ModeFeature(id: "yeast", name: "Yeast", detail: "", access: .on)],
            breweryFeatures: [],
            canWrite: true
        )
        let updated = ModeSeparationSnapshot(
            currentMode: .home,
            homeFeatures: loaded.homeFeatures,
            breweryFeatures: [],
            canWrite: true
        )
        let store = ModeSeparationStore(
            service: ModeStubService(modulesBehavior: .success(loaded), updateBehavior: .success(updated))
        )

        await store.load()
        await store.save()

        #expect(store.readySnapshot == updated)
        #expect(store.saveRequestID == nil)
    }
}

@MainActor
private extension ModeSeparationStore {
    var readySnapshot: ModeSeparationSnapshot? {
        if case let .ready(value) = phase {
            return value
        }
        return nil
    }

    var isEmptyState: Bool {
        if case .empty = phase {
            return true
        }
        return false
    }

    var isFailedState: Bool {
        if case .failed = phase {
            return true
        }
        return false
    }

    var failedRequestID: String? {
        if case let .failed(requestID) = phase {
            return requestID
        }
        return nil
    }
}

private enum ModeStubBehavior: Sendable {
    case success(ModeSeparationSnapshot)
    case failure(ModeSeparationServiceError)
}

private struct ModeStubService: ModeSeparationService {
    let modulesBehavior: ModeStubBehavior
    let updateBehavior: ModeStubBehavior

    func modules() async throws -> ModeSeparationSnapshot {
        switch modulesBehavior {
        case let .success(snapshot): return snapshot
        case let .failure(error): throw error
        }
    }

    func update(_ request: ModeSeparationUpdate) async throws -> ModeSeparationSnapshot {
        switch updateBehavior {
        case let .success(snapshot): return snapshot
        case let .failure(error): throw error
        }
    }
}
