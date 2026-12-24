import Foundation

/// The live E52 service over `ingredient_create` and `ingredient_update`. It keeps the record
/// version of each saved ingredient for the `If-Match` of the next update. The server checks
/// every value; the device does no calculation.
actor LiveCustomIngredientService: CustomIngredientService {
    private let api: APIClient
    private let workspace: WorkspaceResolver
    private let retryKeys: RetryKeys
    private var versions: [String: String] = [:]

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    func create(_ request: CustomIngredientRequest) async throws -> CustomIngredientSaved {
        var fields: [String: Any] = ["kind": request.kind.rawValue, "name": request.name]
        for (key, value) in Self.texts(of: request) where !value.isEmpty {
            fields[key] = value
        }
        fields["detail"] = Self.detail(of: request)
        let body: Components.Schemas.NewIngredient = try Self.body(fields)
        let api = self.api
        do {
            let workspaceID = try await requireWorkspace()
            let signature = try RetryKeys.Signature(
                operation: "ingredient_create",
                workspaceID: workspaceID,
                body: body
            )
            let ingredient: Components.Schemas.Ingredient = try await retryKeys.perform(signature) { key in
                let output = try await APIClient.withHeaders(idempotencyKey: key) {
                    try await api.client.ingredient_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: key),
                            body: .json(body)
                        )
                    )
                }
                guard case let .created(created) = output else {
                    throw CustomIngredientServiceError.request(requestID: nil)
                }
                return try created.body.json
            }
            return saved(id: ingredient.id, name: ingredient.name, version: "\"\(ingredient.version)\"")
        } catch {
            throw Self.storeError(error)
        }
    }

    /// An empty text field is sent as empty text, so the user can remove a value.
    func update(_ id: String, _ request: CustomIngredientRequest) async throws -> CustomIngredientSaved {
        guard let etag = versions[id] else { throw Self.unreadable }
        var fields: [String: Any] = ["name": request.name]
        for (key, value) in Self.texts(of: request) {
            fields[key] = value
        }
        fields["detail"] = Self.detail(of: request)
        let body: Components.Schemas.IngredientPatch = try Self.body(fields)
        let api = self.api
        do {
            let workspaceID = try await requireWorkspace()
            let output = try await APIClient.withHeaders(ifMatch: etag) {
                try await api.client.ingredient_update(
                    .init(
                        path: .init(workspace_id: workspaceID, id: id),
                        headers: .init(If_hyphen_Match: etag),
                        body: .application_merge_hyphen_patch_plus_json(body)
                    )
                )
            }
            guard case let .ok(ok) = output else { throw Self.unreadable }
            let ingredient = try ok.body.json
            return saved(id: ingredient.id, name: ingredient.name, version: "\"\(ingredient.version)\"")
        } catch {
            throw Self.storeError(error)
        }
    }

    /// The analysis fields of a new ingredient of `kind`. The server requires some of them.
    static func detailFields(for kind: IngredientKind) -> [DeliveryEditableField] {
        switch kind {
        case .fermentable:
            [
                detailField("grain_type", "Grain type", value: "grain"),
                detailField("yield_pct", "Yield (%)"),
                detailField("color_srm", "Color (SRM)"),
            ]
        case .hop:
            [detailField("alpha_pct", "Alpha acid (%)"), detailField("form", "Form", value: "pellet")]
        case .yeast:
            [
                detailField("form", "Form", value: "dry"),
                detailField("min_attenuation_pct", "Minimum attenuation (%)"),
                detailField("max_attenuation_pct", "Maximum attenuation (%)"),
            ]
        case .misc:
            []
        }
    }

    private static func detailField(_ key: String, _ fallback: String, value: String = "") -> DeliveryEditableField {
        DeliveryEditableField(
            id: key,
            label: DeliveryText(key: "inventory.detail_\(key)", fallback: fallback),
            value: value
        )
    }

    private static var unreadable: CustomIngredientServiceError {
        .request(requestID: nil)
    }

    private static func texts(of request: CustomIngredientRequest) -> [(String, String)] {
        [("manufacturer", request.manufacturer), ("notes", request.notes), ("origin", request.origin)]
    }

    /// Text fields stay text. Every other field is a number; a text that is not a number goes to
    /// the server unchanged, and the server rejects it. An empty field is not sent.
    private static func detail(of request: CustomIngredientRequest) -> [String: Any] {
        var detail: [String: Any] = [:]
        for field in request.detail {
            let text = field.value.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !text.isEmpty else { continue }
            if field.id != "grain_type", field.id != "form",
               let number = DailyInput.amount(text) {
                detail[field.id] = number
            } else {
                detail[field.id] = text
            }
        }
        return detail
    }

    private static func body<Body: Decodable>(_ fields: [String: Any]) throws -> Body {
        let data = try JSONSerialization.data(withJSONObject: fields)
        return try JSONDecoder().decode(Body.self, from: data)
    }

    private func saved(id: String, name: String, version: String) -> CustomIngredientSaved {
        versions[id] = version
        return CustomIngredientSaved(id: id, name: name)
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw CustomIngredientServiceError.noWorkspace
        }
        return workspaceID
    }

    private static func storeError(_ error: any Error) -> any Error {
        guard let apiError = APIError.unwrap(error) else { return error }
        return CustomIngredientServiceError.request(requestID: apiError.requestId)
    }
}
