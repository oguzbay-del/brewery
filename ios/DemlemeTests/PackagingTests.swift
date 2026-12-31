import Foundation
import Testing

@testable import Demleme

private func makeOrder(status: String = "open", version: Int = 1) -> PackagingOrder {
    PackagingOrder(
        id: "o1", version: version, code: "PK-1", finishedProductId: "p1", productName: "Ale",
        batchId: nil, sourceVesselId: nil, plannedQuantity: 4, plannedVolumeL: nil, plannedOn: nil,
        status: status, actualQuantity: nil, actualVolumeL: nil, lossL: nil, notes: nil,
        materials: [
            PackagingOrderMaterial(
                purchaseItemId: "i1", itemName: "Seal", quantity: 4, unit: "count", consumedQuantity: nil
            ),
        ]
    )
}

private final class FakePackagingService: PackagingService, @unchecked Sendable {
    var stepError: APIError?
    var versions: [Int] = []
    var current = makeOrder()

    func orders(status _: String?) async throws -> [PackagingOrder] { [current] }
    func order(id _: String) async throws -> PackagingOrder { current }
    func choices() async throws -> PackagingChoices { PackagingChoices() }
    func create(_: PackagingOrderDraft) async throws {}

    func step(
        id _: String,
        version: Int,
        action _: PackagingOrderAction,
        completion _: PackagingCompletion?
    ) async throws {
        versions.append(version)
        if let stepError { throw stepError }
    }
}

@MainActor
struct PackagingTests {
    @Test("A finished order has no step")
    func stepsFollowTheStatus() {
        #expect(makeOrder().actions == [.start, .complete, .cancel])
        #expect(makeOrder(status: "in_progress").actions == [.complete, .cancel])
        #expect(makeOrder(status: "done").actions.isEmpty)
    }

    @Test("Only the manage right gives the edit controls", arguments: [true, false])
    func permissionControlsEdits(manages: Bool) async {
        let granted: Set<String> = manages ? ["packaging.view", "packaging.manage"] : ["packaging.view"]
        let store = PackagingListStore(service: FakePackagingService()) { granted }
        await store.load()
        #expect(store.canEdit == manages)
    }

    @Test("A new order needs the manage right and the products")
    func createNeedsProducts() async {
        let store = PackagingListStore(service: FakePackagingService()) { ["packaging.manage"] }
        await store.load()
        #expect(store.canEdit)
        #expect(!store.canCreate)
    }

    @Test("A 412 reads the order again and keeps the typed values")
    func staleStepReadsAgain() async {
        let service = FakePackagingService()
        let store = PackagingStepStore(service: service, order: makeOrder(), action: .complete)
        store.completion.quantity = "3"
        service.current = makeOrder(status: "in_progress", version: 2)
        service.stepError = .unexpected(status: 412)
        #expect(await store.submit() == false)
        #expect(store.order.version == 2)
        #expect(store.completion.quantity == "3")
        service.stepError = nil
        #expect(await store.submit())
        #expect(service.versions == [1, 2])
    }

    @Test("A new order needs a code, a product and a quantity")
    func draftNeedsValues() {
        var draft = PackagingOrderDraft()
        #expect(!draft.isComplete)
        draft.code = "PK-2"
        draft.productID = "p1"
        draft.plannedQuantity = "10"
        #expect(draft.isComplete)
        draft.materials = [PackagingMaterialDraft()]
        #expect(!draft.isComplete)
    }
}
