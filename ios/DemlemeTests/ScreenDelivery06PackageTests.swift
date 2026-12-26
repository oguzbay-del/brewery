@testable import Demleme
import Foundation
import Testing

/// A fake server for screen E59. Tests supply results per operation.
private actor FakePackageDefinitionsService: PackageDefinitionsServicing {
    private let types: Result<[PackageDefinition], PackageDefinitionsError>
    private let createdType: Result<PackageDefinition, PackageDefinitionsError>
    private let createdContainer: Result<ContainerRecord, PackageDefinitionsError>
    private let filled: Result<ContainerRecord, PackageDefinitionsError>
    private let existing: [ContainerRecord]

    init(
        types: Result<[PackageDefinition], PackageDefinitionsError> = .success([]),
        createdType: Result<PackageDefinition, PackageDefinitionsError> = .failure(
            .request(status: 500, code: "unused", requestID: nil)
        ),
        createdContainer: Result<ContainerRecord, PackageDefinitionsError> = .failure(
            .request(status: 500, code: "unused", requestID: nil)
        ),
        filled: Result<ContainerRecord, PackageDefinitionsError> = .failure(
            .request(status: 500, code: "unused", requestID: nil)
        ),
        existing: [ContainerRecord] = []
    ) {
        self.types = types
        self.createdType = createdType
        self.createdContainer = createdContainer
        self.filled = filled
        self.existing = existing
    }

    func packageTypes() async throws -> [PackageDefinition] {
        try types.get()
    }

    func containers() async throws -> [ContainerRecord] {
        existing
    }

    func createPackageType(_ draft: PackageTypeDraft) async throws -> PackageDefinition {
        try createdType.get()
    }

    func createContainer(_ draft: ContainerCreateDraft) async throws -> ContainerRecord {
        try createdContainer.get()
    }

    func fillContainer(_ draft: ContainerFillDraft) async throws -> ContainerRecord {
        try filled.get()
    }
}

private func samplePackageType(id: String, kind: PackageKind) -> PackageDefinition {
    PackageDefinition(
        id: id,
        kind: kind,
        name: id.capitalized,
        volume: "0.33 L",
        material: "Glass",
        returnable: false,
        usageSummary: nil
    )
}

private func sampleContainer(id: String, state: PackageFillState) -> ContainerRecord {
    ContainerRecord(
        id: id,
        label: "Container \(id)",
        packageTypeID: "bottle",
        packageTypeName: "Bottle",
        volume: "0.33 L",
        fillState: state
    )
}

@MainActor
struct PackageDefinitionsStoreTests {
    @Test func e59PackageTypesFillTheReadyState() async {
        let type = samplePackageType(id: "keg-30", kind: .keg)
        let store = PackageDefinitionsStore(
            service: FakePackageDefinitionsService(types: .success([type]))
        )
        await store.load()
        guard case let .ready(model) = store.state else {
            Issue.record("expected a ready state")
            return
        }
        #expect(model.definitions.map(\.id) == ["keg-30"])
        #expect(model.containers.isEmpty)
    }

    @Test func e59EmptyPackageTypesFillTheEmptyState() async {
        let store = PackageDefinitionsStore(
            service: FakePackageDefinitionsService(types: .success([]))
        )
        await store.load()
        guard case .empty = store.state else {
            Issue.record("expected an empty state")
            return
        }
    }

    @Test func e59LoadFailureShowsTheRequestID() async {
        let error = PackageDefinitionsError.request(
            status: 500,
            code: "internal",
            requestID: "req-42"
        )
        let store = PackageDefinitionsStore(
            service: FakePackageDefinitionsService(types: .failure(error))
        )
        await store.load()
        guard case let .failed(requestID) = store.state else {
            Issue.record("expected a failed state")
            return
        }
        #expect(requestID == "req-42")
    }

    @Test func e59SaveFailureKeepsTheList() async {
        let type = samplePackageType(id: "keg-30", kind: .keg)
        let store = PackageDefinitionsStore(
            service: FakePackageDefinitionsService(types: .success([type]))
        )
        await store.load()

        let saved = await store.createContainer(ContainerCreateDraft(packageTypeID: "keg-30", label: "KEG-1"))

        #expect(!saved)
        #expect(store.saveFailed)
        guard case .ready = store.state else {
            Issue.record("expected a ready state")
            return
        }
    }

    @Test func e59LoadShowsTheContainersOfTheServer() async {
        let service = FakePackageDefinitionsService(existing: [sampleContainer(id: "c1", state: .filled)])
        let store = PackageDefinitionsStore(service: service)
        await store.load()
        guard case let .ready(model) = store.state else {
            Issue.record("expected a ready state")
            return
        }
        #expect(model.containers.map(\.id) == ["c1"])
    }

    @Test func e59CreateContainerAppendsToTheContainerList() async {
        let type = samplePackageType(id: "bottle", kind: .bottle)
        let container = sampleContainer(id: "c1", state: .empty)
        let service = FakePackageDefinitionsService(
            types: .success([type]),
            createdContainer: .success(container)
        )
        let store = PackageDefinitionsStore(service: service)
        await store.load()
        let saved = await store.createContainer(
            ContainerCreateDraft(packageTypeID: "bottle", label: "Bottle 001")
        )
        #expect(saved)
        guard case let .ready(model) = store.state else {
            Issue.record("expected a ready state")
            return
        }
        #expect(model.containers.map(\.id) == ["c1"])
        #expect(store.selectedContainerID == "c1")
    }

    @Test func e59FillContainerUpdatesTheContainerList() async {
        let type = samplePackageType(id: "bottle", kind: .bottle)
        let service = FakePackageDefinitionsService(
            types: .success([type]),
            createdContainer: .success(sampleContainer(id: "c1", state: .empty)),
            filled: .success(sampleContainer(id: "c1", state: .filled))
        )
        let store = PackageDefinitionsStore(service: service)
        await store.load()
        _ = await store.createContainer(
            ContainerCreateDraft(packageTypeID: "bottle", label: "Bottle 001")
        )
        let filled = await store.fillContainer(
            ContainerFillDraft(containerID: "c1", volume: "0.33")
        )
        #expect(filled)
        guard case let .ready(model) = store.state else {
            Issue.record("expected a ready state")
            return
        }
        #expect(model.containers.first?.fillState == .filled)
    }
}

struct PackageDefinitionsDraftTests {
    @Test func e59ContainerCreateDraftRequiresATypeAndLabel() {
        #expect(!ContainerCreateDraft().canSave)
        #expect(!ContainerCreateDraft(packageTypeID: "bottle").canSave)
        #expect(!ContainerCreateDraft(label: "Bottle 001").canSave)
        #expect(ContainerCreateDraft(packageTypeID: "bottle", label: "Bottle 001").canSave)
    }

    @Test func e59FillDraftRequiresAContainerAndVolume() {
        #expect(!ContainerFillDraft().canSave)
        #expect(!ContainerFillDraft(containerID: "c1", volume: "  ").canSave)
        #expect(ContainerFillDraft(containerID: "c1", volume: "0.33").canSave)
    }

    @Test func e59PackageTypeDraftRequiresNameAndVolume() {
        #expect(!PackageTypeDraft(name: " ", volume: "30 L").canSave)
        #expect(!PackageTypeDraft(name: "Keg 30 L", volume: "").canSave)
        #expect(PackageTypeDraft(name: "Keg 30 L", volume: "30 L").canSave)
    }
}
