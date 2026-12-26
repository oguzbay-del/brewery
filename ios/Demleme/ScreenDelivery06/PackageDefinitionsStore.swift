import Foundation
import Observation
import SwiftUI

/// A failure returned by the package and container operations.
enum PackageDefinitionsError: Error, Equatable, Sendable {
    case request(status: Int, code: String, requestID: String?)

    var requestID: String? {
        if case let .request(_, _, requestID) = self {
            return requestID
        }
        return nil
    }
}

/// Input for `package_type_create`. The device sends text; the server does the work.
struct PackageTypeDraft: Sendable, Equatable {
    var kind: PackageKind = .bottle
    var name: String = ""
    var volume: String = ""
    var material: String = ""
    var returnable: Bool = false

    var canSave: Bool {
        !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !volume.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

/// Input for `container_create`.
struct ContainerCreateDraft: Sendable, Equatable {
    var packageTypeID: String = ""
    var label: String = ""

    var canSave: Bool {
        !packageTypeID.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !label.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

/// Input for `container_fill`. The server needs the packaging run line; the screen has no
/// picker for it, because the API has no list of packaging runs.
struct ContainerFillDraft: Sendable, Equatable {
    var containerID: String = ""
    var volume: String = ""
    var packagingRunLineID: String = ""

    var canSave: Bool {
        !containerID.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            && !volume.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

/// Server operations used by the E59 container screen.
protocol PackageDefinitionsServicing: Sendable {
    func packageTypes() async throws -> [PackageDefinition]
    /// The containers of the workspace that are not retired.
    func containers() async throws -> [ContainerRecord]
    func createPackageType(_ draft: PackageTypeDraft) async throws -> PackageDefinition
    func createContainer(_ draft: ContainerCreateDraft) async throws -> ContainerRecord
    func fillContainer(_ draft: ContainerFillDraft) async throws -> ContainerRecord
}

/// State for screen E59. The store maps server values to `DeliveryScreenState`.
@MainActor
@Observable
final class PackageDefinitionsStore {
    private(set) var state: DeliveryScreenState<PackageDefinitionsModel> = .loading
    private(set) var isSaving = false
    /// True when the last write failed. The lists stay on the screen.
    private(set) var saveFailed = false
    var selectedContainerID: String?

    @ObservationIgnored private let service: any PackageDefinitionsServicing
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var packageTypes: [PackageDefinition] = []
    @ObservationIgnored private var containers: [ContainerRecord] = []

    init(service: any PackageDefinitionsServicing) {
        self.service = service
    }

    /// Package types that the create form can select. Only server values are shown.
    var packageTypesForSelection: [PackageDefinition] {
        if case let .ready(model) = state {
            return model.definitions
        }
        return []
    }

    func load() async {
        generation += 1
        let current = generation
        state = .loading
        do {
            let types = try await service.packageTypes()
            let records = try await service.containers()
            try Task.checkCancellation()
            guard current == generation else { return }
            packageTypes = types
            containers = records
            publish()
        } catch {
            guard current == generation else { return }
            fail(error)
        }
    }

    func reload() async {
        await load()
    }

    @discardableResult
    func savePackageType(_ draft: PackageTypeDraft) async -> Bool {
        guard draft.canSave else { return false }
        isSaving = true
        saveFailed = false
        defer { isSaving = false }
        do {
            let created = try await service.createPackageType(draft)
            try Task.checkCancellation()
            packageTypes.append(created)
            publish()
            return true
        } catch {
            saveFailed = !(error is CancellationError)
            return false
        }
    }

    @discardableResult
    func createContainer(_ draft: ContainerCreateDraft) async -> Bool {
        guard draft.canSave else { return false }
        isSaving = true
        saveFailed = false
        defer { isSaving = false }
        do {
            let created = try await service.createContainer(draft)
            try Task.checkCancellation()
            containers.append(created)
            selectedContainerID = created.id
            publish()
            return true
        } catch {
            saveFailed = !(error is CancellationError)
            return false
        }
    }

    @discardableResult
    func fillContainer(_ draft: ContainerFillDraft) async -> Bool {
        guard draft.canSave else { return false }
        isSaving = true
        saveFailed = false
        defer { isSaving = false }
        do {
            let updated = try await service.fillContainer(draft)
            try Task.checkCancellation()
            if let index = containers.firstIndex(where: { $0.id == updated.id }) {
                containers[index] = updated
            } else {
                containers.append(updated)
            }
            publish()
            return true
        } catch {
            saveFailed = !(error is CancellationError)
            return false
        }
    }

    private func publish() {
        let model = PackageDefinitionsModel(
            definitions: packageTypes,
            containers: containers
        )
        state = model.definitions.isEmpty && model.containers.isEmpty ? .empty : .ready(model)
    }

    private func fail(_ error: any Error) {
        if error is CancellationError {
            state = .loading
            return
        }
        state = .failed(requestID: Self.requestID(from: error))
    }

    private static func requestID(from error: any Error) -> String? {
        if let apiError = APIError.unwrap(error) {
            return apiError.requestId
        }
        if let serviceError = error as? PackageDefinitionsError {
            return serviceError.requestID
        }
        return nil
    }
}

/// E59 container screen. The view binds the save action to the store.
struct PackageDefinitionsScreen: View {
    let store: PackageDefinitionsStore
    let canWrite: Bool

    @State private var draft = ContainerCreateDraft()

    init(store: PackageDefinitionsStore, canWrite: Bool) {
        self.store = store
        self.canWrite = canWrite
    }

    var body: some View {
        DeliveryScreen(
            title: DeliveryText(key: "packages.title", fallback: "Packages"),
            accessibilityID: "screen.e59"
        ) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                DeliveryStateView(
                    state: store.state,
                    loading: DeliveryText(key: "packages.loading", fallback: "Loading"),
                    empty: DeliveryText(key: "packages.empty", fallback: "No packages"),
                    failure: DeliveryText(
                        key: "packages.failed",
                        fallback: "Could not load packages"
                    )
                ) { model in
                    lists(model)
                }
                if store.saveFailed {
                    Callout(
                        tone: .error,
                        title: DeliveryText(key: "packages.save_failed", fallback: "Could not save").localized()
                    )
                }
                editor
            }
        }
        .newRetryDraft("package_type_create", "container_create", "container_fill")
    }

    @ViewBuilder
    private func lists(_ model: PackageDefinitionsModel) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            packageTypeList(model.definitions)
            containerList(model.containers)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder
    private func packageTypeList(_ definitions: [PackageDefinition]) -> some View {
        section(DeliveryText(key: "packages.types", fallback: "Package types"))
        if definitions.isEmpty {
            placeholder(DeliveryText(key: "packages.types.empty", fallback: "No package types"))
        } else {
            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                ForEach(definitions) { definition in
                    HStack {
                        Text(definition.name)
                            .font(.body.weight(.medium))
                        Spacer()
                        Text("\(definition.kind.name.localized()) · \(definition.volume)")
                            .font(.caption)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                    .accessibilityIdentifier("e59.type.\(definition.id)")
                }
            }
        }
    }

    @ViewBuilder
    private func containerList(_ containers: [ContainerRecord]) -> some View {
        section(DeliveryText(key: "packages.containers", fallback: "Containers"))
        if containers.isEmpty {
            placeholder(DeliveryText(key: "packages.containers.empty", fallback: "No containers"))
        } else {
            VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                ForEach(containers) { container in
                    HStack {
                        Text(container.label)
                            .font(.body.weight(.medium))
                        Spacer()
                        Text(container.fillState.text.localized())
                            .font(.caption)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                    .accessibilityIdentifier("e59.container.\(container.id)")
                }
            }
        }
    }

    @ViewBuilder
    private var editor: some View {
        section(DeliveryText(key: "packages.new_container", fallback: "New container"))
        if store.packageTypesForSelection.isEmpty {
            placeholder(
                DeliveryText(
                    key: "packages.new_container.no_types",
                    fallback: "Add a package type first"
                )
            )
        } else {
            containerInputs
        }
        Button {
            Task { await store.createContainer(draft) }
        } label: {
            Text(DeliveryText(key: "packages.save", fallback: "Save").localized())
        }
        .buttonStyle(.borderedProminent)
        .disabled(!canWrite || !draft.canSave || store.isSaving)
        .accessibilityIdentifier("e59.container.save")
    }

    @ViewBuilder
    private var containerInputs: some View {
        Picker(
            DeliveryText(key: "packages.type", fallback: "Package type").localized(),
            selection: $draft.packageTypeID
        ) {
            Text(DeliveryText(key: "packages.type.none", fallback: "Select").localized())
                .tag("")
            ForEach(store.packageTypesForSelection) { definition in
                Text(definition.name).tag(definition.id)
            }
        }
        .accessibilityIdentifier("e59.container.type")
        TextField(
            DeliveryText(key: "packages.label", fallback: "Label").localized(),
            text: $draft.label
        )
        .textFieldStyle(.roundedBorder)
        .accessibilityIdentifier("e59.container.label")
    }

    private func section(_ text: DeliveryText) -> some View {
        Text(text.localized())
            .font(.headline)
    }

    private func placeholder(_ text: DeliveryText) -> some View {
        Text(text.localized())
            .font(.footnote)
            .foregroundStyle(DemlemeColor.label2)
    }
}
