import Foundation

/// The live E59 service over `package_type_list`, `package_type_create`, `container_list`,
/// `container_create` and `container_fill`. The server owns every value; the device does no
/// calculation.
///
/// `container_fill` needs a packaging run line. A draft without one sends no request.
struct LivePackageDefinitionsService: PackageDefinitionsServicing {
    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    func packageTypes() async throws -> [PackageDefinition] {
        try await mapped {
            let workspaceID = try await requireWorkspace()
            let output = try await api.client.package_type_list(.init(path: .init(workspace_id: workspaceID)))
            guard case let .ok(ok) = output else { throw Self.unreadable }
            return try ok.body.json.items.compactMap(Self.definition)
        }
    }

    /// Reads every page of `container_list`. A retired container is out of use and is not shown.
    func containers() async throws -> [ContainerRecord] {
        try await mapped {
            let workspaceID = try await requireWorkspace()
            var records: [ContainerRecord] = []
            var cursor: String?
            repeat {
                let output = try await api.client.container_list(
                    .init(path: .init(workspace_id: workspaceID), query: .init(limit: 200, cursor: cursor))
                )
                guard case let .ok(ok) = output else { throw Self.unreadable }
                let page = try ok.body.json
                records += page.items.filter { $0.status != "retired" }.map(Self.record)
                cursor = page.next_cursor
            } while cursor != nil
            return records
        }
    }

    func createPackageType(_ draft: PackageTypeDraft) async throws -> PackageDefinition {
        guard let litres = DailyInput.amount(draft.volume) else {
            throw PackageDefinitionsError.request(status: 422, code: "validation_failed", requestID: nil)
        }
        let material = draft.material.trimmingCharacters(in: .whitespacesAndNewlines)
        let body = Components.Schemas.CreatePackageType(
            kind: draft.kind.rawValue,
            material: material.isEmpty ? nil : material,
            name: draft.name.trimmingCharacters(in: .whitespacesAndNewlines),
            single_use: !draft.returnable,
            volume_l: litres
        )
        return try await mapped {
            let workspaceID = try await requireWorkspace()
            let signature = try RetryKeys.Signature(
                operation: "package_type_create",
                workspaceID: workspaceID,
                body: body
            )
            return try await retryKeys.perform(signature) { key in
                let output = try await APIClient.withHeaders(idempotencyKey: key) {
                    try await api.client.package_type_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: key),
                            body: .json(body)
                        )
                    )
                }
                guard case let .created(created) = output,
                      let definition = try Self.definition(created.body.json)
                else { throw Self.unreadable }
                return definition
            }
        }
    }

    /// The label of the draft is the serial number of the one new container.
    func createContainer(_ draft: ContainerCreateDraft) async throws -> ContainerRecord {
        let body = Components.Schemas.CreateContainers(
            package_type_id: draft.packageTypeID,
            serial_numbers: [draft.label.trimmingCharacters(in: .whitespacesAndNewlines)]
        )
        return try await mapped {
            let workspaceID = try await requireWorkspace()
            let signature = try RetryKeys.Signature(
                operation: "container_create",
                workspaceID: workspaceID,
                body: body
            )
            return try await retryKeys.perform(signature) { key in
                let output = try await APIClient.withHeaders(idempotencyKey: key) {
                    try await api.client.container_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: key),
                            body: .json(body)
                        )
                    )
                }
                guard case let .created(created) = output,
                      let container = try created.body.json.items.first?.container
                else { throw Self.unreadable }
                return Self.record(container)
            }
        }
    }

    func fillContainer(_ draft: ContainerFillDraft) async throws -> ContainerRecord {
        let line = draft.packagingRunLineID.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !line.isEmpty else {
            throw PackageDefinitionsError.request(status: 422, code: "packaging_run_line_required", requestID: nil)
        }
        let body = Components.Schemas.FillBody(container_ids: [draft.containerID], packaging_run_line_id: line)
        return try await mapped {
            let workspaceID = try await requireWorkspace()
            let signature = try RetryKeys.Signature(
                operation: "container_fill",
                workspaceID: workspaceID,
                body: body
            )
            return try await retryKeys.perform(signature) { key in
                let output = try await APIClient.withHeaders(idempotencyKey: key) {
                    try await api.client.container_fill(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: key),
                            body: .json(body)
                        )
                    )
                }
                guard case let .ok(ok) = output,
                      let container = try ok.body.json.items.first
                else { throw Self.unreadable }
                return Self.record(container)
            }
        }
    }
}

private extension LivePackageDefinitionsService {
    static var unreadable: PackageDefinitionsError {
        .request(status: 0, code: "unreadable_response", requestID: nil)
    }

    static func litres(_ value: Double) -> String {
        "\(UiText.number(value)) L"
    }

    /// A container that is filled, or out with a customer, holds product.
    static func record(_ container: Components.Schemas.Container) -> ContainerRecord {
        ContainerRecord(
            id: container.id,
            label: container.serial_number,
            packageTypeID: container.package_type_id,
            packageTypeName: container.package_type_name,
            volume: litres(container.volume_l),
            fillState: ["filled", "out"].contains(container.status) ? .filled : .empty
        )
    }

    /// `nil` for a package kind that this app does not know.
    static func definition(_ type: Components.Schemas.PackageType) -> PackageDefinition? {
        guard let kind = PackageKind(rawValue: type.kind) else { return nil }
        return PackageDefinition(
            id: type.id,
            kind: kind,
            name: type.name,
            volume: litres(type.volume_l),
            material: type.material ?? "",
            returnable: !type.single_use,
            usageSummary: nil
        )
    }

    func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw PackageDefinitionsError.request(status: 0, code: "no_workspace", requestID: nil)
        }
        return workspaceID
    }

    func mapped<Value: Sendable>(_ operation: () async throws -> Value) async throws -> Value {
        do {
            return try await operation()
        } catch {
            guard let apiError = APIError.unwrap(error) else { throw error }
            throw PackageDefinitionsError.request(
                status: apiError.status,
                code: apiError.code ?? "",
                requestID: apiError.requestId
            )
        }
    }
}
