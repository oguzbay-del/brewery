import Foundation

/// The live E59 service over `package_type_list`, `package_type_create` and `container_create`.
/// The server owns every value; the device does no calculation.
///
/// `container_fill` needs a packaging run line. `ContainerFillDraft` has no such field, so
/// `fillContainer` sends no request.
struct LivePackageDefinitionsService: PackageDefinitionsServicing {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func packageTypes() async throws -> [PackageDefinition] {
        try await mapped {
            let workspaceID = try await requireWorkspace()
            let output = try await api.client.package_type_list(.init(path: .init(workspace_id: workspaceID)))
            guard case let .ok(ok) = output else { throw Self.unreadable }
            return try ok.body.json.items.compactMap(Self.definition)
        }
    }

    func createPackageType(_ draft: PackageTypeDraft) async throws -> PackageDefinition {
        let text = draft.volume.trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: ",", with: ".")
        guard let litres = Double(text) else {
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
            let key = UUID().uuidString.lowercased()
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

    /// The label of the draft is the serial number of the one new container.
    func createContainer(_ draft: ContainerCreateDraft) async throws -> ContainerRecord {
        let body = Components.Schemas.CreateContainers(
            package_type_id: draft.packageTypeID,
            serial_numbers: [draft.label.trimmingCharacters(in: .whitespacesAndNewlines)]
        )
        return try await mapped {
            let workspaceID = try await requireWorkspace()
            let key = UUID().uuidString.lowercased()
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
            return ContainerRecord(
                id: container.id,
                label: container.serial_number,
                packageTypeID: container.package_type_id,
                packageTypeName: container.package_type_name,
                volume: Self.litres(container.volume_l),
                fillState: container.status == "filled" ? .filled : .empty
            )
        }
    }

    func fillContainer(_: ContainerFillDraft) async throws -> ContainerRecord {
        throw PackageDefinitionsError.request(status: 422, code: "packaging_run_line_required", requestID: nil)
    }
}

private extension LivePackageDefinitionsService {
    static var unreadable: PackageDefinitionsError {
        .request(status: 0, code: "unreadable_response", requestID: nil)
    }

    static func litres(_ value: Double) -> String {
        "\(UiText.number(value)) L"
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
