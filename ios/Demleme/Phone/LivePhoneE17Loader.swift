import Foundation

/// E17 on the iPhone: `ingredient_list` and `ingredient_get` for the read-only library.
/// The fields are the server values. The loader does no calculation.
struct LivePhoneE17Loader: PhoneE17IngredientLoading {
    let api: APIClient
    let workspace: WorkspaceResolver

    /// The ingredient fields that the detail page shows, in this order, with their catalog labels.
    static let detailFields: [(key: String, label: String)] = [
        ("kind", "inventory.kind"),
        ("source", "inventory.source"),
        ("manufacturer", "inventory.manufacturer"),
        ("origin", "inventory.origin"),
        ("notes", "inventory.notes"),
    ]

    func listIngredients() async throws -> [PhoneE17Ingredient] {
        let workspaceID = try await requireWorkspace()
        var query = Operations.ingredient_list.Input.Query()
        query.limit = 200
        let requestQuery = query
        let data = try await capture {
            let output = try await api.client.ingredient_list(
                .init(path: .init(workspace_id: workspaceID), query: requestQuery)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        guard let page = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let items = page["items"] as? [[String: Any]]
        else {
            throw PhoneDeliveryServiceError.unreadableResponse
        }
        return items.compactMap { item in
            guard let id = item["id"] as? String, let name = item["name"] as? String else { return nil }
            return PhoneE17Ingredient(id: id, name: name)
        }
    }

    func ingredient(id: String) async throws -> PhoneE17Detail {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.ingredient_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw PhoneDeliveryServiceError.unreadableResponse
        }
        return Self.detail(object, id: id)
    }

    /// Builds the detail from the ingredient JSON. Empty values are skipped.
    static func detail(_ object: [String: Any], id: String) -> PhoneE17Detail {
        let fields = detailFields.compactMap { field -> PhoneE17Field? in
            guard let value = object[field.key] as? String, !value.isEmpty else { return nil }
            let shown = field.key == "kind" || field.key == "source"
                ? UiText.text("inventory.\(field.key)_\(value)", fallback: value)
                : value
            return PhoneE17Field(id: field.key, label: UiText.text(field.label, fallback: field.key), value: shown)
        }
        return PhoneE17Detail(id: id, name: object["name"] as? String ?? "", fields: fields)
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw PhoneDeliveryServiceError.noWorkspace
        }
        return workspaceID
    }

    private func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else { throw PhoneDeliveryServiceError.unreadableResponse }
        return data
    }
}
