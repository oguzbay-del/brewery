@testable import Demleme
import Foundation
import Testing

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
