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

// MARK: - E52 custom ingredient store

private struct StubCustomIngredientService: CustomIngredientService {
    enum Behavior: Sendable {
        case success(CustomIngredientSaved)
        case failure(CustomIngredientServiceError)
    }

    let behavior: Behavior

    static func createSucceeds(id: String) -> StubCustomIngredientService {
        StubCustomIngredientService(behavior: .success(CustomIngredientSaved(id: id, name: "Saved")))
    }

    static func failing(_ error: CustomIngredientServiceError) -> StubCustomIngredientService {
        StubCustomIngredientService(behavior: .failure(error))
    }

    func create(_ request: CustomIngredientRequest) async throws -> CustomIngredientSaved {
        try result()
    }

    func update(_ id: String, _ request: CustomIngredientRequest) async throws -> CustomIngredientSaved {
        try result()
    }

    private func result() throws -> CustomIngredientSaved {
        switch behavior {
        case let .success(saved):
            return saved
        case let .failure(error):
            throw error
        }
    }
}

@MainActor
struct CustomIngredientStoreTests {
    private func draft(name: String = "Local Pilsner") -> CustomIngredientDraft {
        CustomIngredientDraft(
            kind: .fermentable,
            name: name,
            manufacturer: "",
            origin: "",
            notes: "",
            detail: []
        )
    }

    @Test func blankNameCannotSave() {
        let store = CustomIngredientStore(
            draft: draft(name: " \n "),
            service: StubCustomIngredientService.createSucceeds(id: "ing-1")
        )
        #expect(!store.canSave)
    }

    @Test func saveCreatesReadyStateFromServerValue() async {
        let store = CustomIngredientStore(
            draft: draft(),
            service: StubCustomIngredientService.createSucceeds(id: "ing-1")
        )
        #expect(store.canSave)
        await store.save()
        guard case let .ready(saved) = store.phase else {
            Issue.record("expected ready state after a successful save")
            return
        }
        #expect(saved.id == "ing-1")
        #expect(store.saved?.id == "ing-1")
    }

    @Test func saveFailureShowsRequestID() async {
        let store = CustomIngredientStore(
            draft: draft(),
            service: StubCustomIngredientService.failing(.request(requestID: "req-42"))
        )
        await store.save()
        guard case let .failed(requestID) = store.phase else {
            Issue.record("expected failed state after a rejected save")
            return
        }
        #expect(requestID == "req-42")
    }

    @Test func readOnlyStoreDoesNotStartSave() async {
        let store = CustomIngredientStore(
            draft: draft(),
            canWrite: false,
            service: StubCustomIngredientService.createSucceeds(id: "ing-1")
        )
        #expect(!store.canSave)
        await store.save()
        guard case .empty = store.phase else {
            Issue.record("a read-only store must not start a save")
            return
        }
    }
}
