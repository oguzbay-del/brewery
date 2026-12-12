import CoreFoundation
import Foundation

// MARK: - Model

/// One value of an ingredient, as the server sent it. The screen shows the
/// value. The screen does not calculate a value.
struct IPadE17IngredientField: Identifiable, Hashable, Sendable {
    /// JSON key of the value, for example `alpha_acid`.
    let key: String
    /// User text for the key. It comes from the text catalog.
    let label: String
    /// The value as text, in the device format.
    let value: String
    /// The unit of the value, when the server sent one.
    let unit: String?
    /// A number is a measure. The screen shows a measure in a summary card.
    let isMeasure: Bool

    var id: String { key }
}

/// One ingredient (screen E17).
struct IPadE17Ingredient: Identifiable, Hashable, Sendable {
    let id: String
    /// The name is the only value that the screen changes. The server validates it.
    let name: String
    /// The kind of the ingredient, from the server `kind` or `type` value.
    let subtitle: String?
    let fields: [IPadE17IngredientField]
    /// The server object, as the server sent it. The update sends this object
    /// back with the new name. Thus the screen does not make a value.
    let raw: Data

    /// An ingredient without a name and without a value is empty.
    var isEmpty: Bool {
        name.isEmpty && fields.isEmpty
    }
}

// MARK: - Service

/// The server operations of screen E17.
protocol IPadE17IngredientDetailService: Sendable {
    /// Reads one ingredient.
    func ingredient(id: String) async throws -> IPadE17Ingredient
    /// Sends the new name to the server. The server validates the name and
    /// returns the saved ingredient.
    func update(_ ingredient: IPadE17Ingredient, name: String) async throws -> IPadE17Ingredient
}

enum IPadE17IngredientDetailServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

// MARK: - Text

/// Text for screen E17.
///
/// The keys are the catalog keys of the iPad screens: `field.<key>`,
/// `section.<key>`, `state.<key>` and `action.<key>`. A key that the catalog
/// does not have yet shows the fallback text, so the screen never shows a raw
/// key. The binding of the new keys is task #849.
enum IPadE17Text {
    static func text(_ key: String, fallback: String, locale: KatalogLocale = .device) -> String {
        UiText.text(key, locale: locale, fallback: fallback)
    }

    /// Label of a server field key, for example `alpha_acid` gives "Alpha acid".
    static func fieldLabel(_ key: String) -> String {
        text("field." + key, fallback: humanReadable(key))
    }

    /// Yes or no text for a server boolean value.
    static func boolean(_ value: Bool) -> String {
        value
            ? text("state.yes", fallback: "Yes")
            : text("state.no", fallback: "No")
    }

    /// A key as readable text: `alpha_acid` gives "Alpha acid".
    static func humanReadable(_ key: String) -> String {
        let words = key.split(separator: "_").joined(separator: " ")
        guard let first = words.first else { return key }
        return first.uppercased() + String(words.dropFirst())
    }
}

// MARK: - Live service

struct LiveIPadE17IngredientDetailService: IPadE17IngredientDetailService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func ingredient(id: String) async throws -> IPadE17Ingredient {
        let workspaceID = try await requireWorkspace()
        let data = try await capture {
            let output = try await api.client.ingredient_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try IPadE17IngredientResponse.decode(data)
    }

    func update(_ ingredient: IPadE17Ingredient, name: String) async throws -> IPadE17Ingredient {
        let workspaceID = try await requireWorkspace()
        let body = try IPadE17IngredientResponse.updateBody(from: ingredient, name: name)
        let data = try await capture {
            let output = try await api.client.ingredient_update(
                .init(
                    path: .init(workspace_id: workspaceID, id: ingredient.id),
                    body: body
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try IPadE17IngredientResponse.decode(data)
    }
}

private extension LiveIPadE17IngredientDetailService {
    func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE17IngredientDetailServiceError.noWorkspace
        }
        return workspaceID
    }

    func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE17IngredientDetailServiceError.unreadableResponse
        }
        return data
    }
}

// MARK: - Server answer

/// Reads the server answer of `ingredient_get` and `ingredient_update`.
/// The reader copies the values. It does not change a value.
enum IPadE17IngredientResponse {
    private static let nameKeys = ["name", "title", "ingredient_name"]
    private static let subtitleKeys = ["kind", "type", "category"]
    private static let unitKeys = ["unit", "unit_code"]
    private static let hiddenKeys: Set<String> = [
        "id", "workspace_id", "ingredient_id", "created_at", "updated_at",
    ]

    /// Field order in the screen. A key that is not in the list comes after the
    /// list, in alphabetical order.
    private static let preferredOrder = [
        "amount", "quantity", "origin", "supplier", "brand",
        "color", "color_ebc", "color_srm", "alpha_acid", "attenuation",
        "yield", "notes",
    ]

    static func decode(_ data: Data) throws -> IPadE17Ingredient {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw IPadE17IngredientDetailServiceError.unreadableResponse
        }
        let entity = (object["ingredient"] as? [String: Any]) ?? object
        let unit = firstText(entity, keys: unitKeys)
        let fields = entity.keys
            .filter { key in
                !hiddenKeys.contains(key)
                    && !nameKeys.contains(key)
                    && !subtitleKeys.contains(key)
                    && !unitKeys.contains(key)
            }
            .sorted(by: inDisplayOrder)
            .compactMap { key in field(key, raw: entity[key], unit: unit) }
        return IPadE17Ingredient(
            id: firstText(entity, keys: ["id"]) ?? "",
            name: firstText(entity, keys: nameKeys) ?? "",
            subtitle: firstText(entity, keys: subtitleKeys),
            fields: fields,
            raw: data
        )
    }

    /// The update sends the server object with the new name. The server
    /// validates the name and each other value.
    static func updateBody(
        from ingredient: IPadE17Ingredient,
        name: String
    ) throws -> Operations.ingredient_update.Input.Body {
        guard let object = try JSONSerialization.jsonObject(with: ingredient.raw) as? [String: Any] else {
            throw IPadE17IngredientDetailServiceError.unreadableResponse
        }
        let nested = object["ingredient"] as? [String: Any]
        var entity = nested ?? object
        entity[nameKey(in: entity)] = name
        var payload = object
        if nested == nil {
            payload = entity
        } else {
            payload["ingredient"] = entity
        }
        guard let data = try? JSONSerialization.data(withJSONObject: payload) else {
            throw IPadE17IngredientDetailServiceError.unreadableResponse
        }
        do {
            return try JSONDecoder().decode(Operations.ingredient_update.Input.Body.self, from: data)
        } catch {
            throw IPadE17IngredientDetailServiceError.unreadableResponse
        }
    }

    /// The key that holds the name in the server object.
    private static func nameKey(in entity: [String: Any]) -> String {
        for key in nameKeys where entity[key] is String {
            return key
        }
        return "name"
    }

    private static func field(
        _ key: String,
        raw: Any?,
        unit: String?
    ) -> IPadE17IngredientField? {
        let label = IPadE17Text.fieldLabel(key)
        switch raw {
        case let value as String:
            guard !value.isEmpty else { return nil }
            return IPadE17IngredientField(
                key: key,
                label: label,
                value: value,
                unit: nil,
                isMeasure: false
            )
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            return IPadE17IngredientField(
                key: key,
                label: label,
                value: IPadE17Text.boolean(value.boolValue),
                unit: nil,
                isMeasure: false
            )
        case let value as NSNumber:
            return IPadE17IngredientField(
                key: key,
                label: label,
                value: NumberFormatter.localizedString(from: value, number: .decimal),
                unit: unit,
                isMeasure: true
            )
        default:
            return nil
        }
    }

    private static func firstText(_ object: [String: Any], keys: [String]) -> String? {
        for key in keys {
            if let value = object[key] as? String, !value.isEmpty {
                return value
            }
        }
        return nil
    }

    private static func rank(_ key: String) -> Int {
        preferredOrder.firstIndex(of: key) ?? preferredOrder.count
    }

    private static func inDisplayOrder(_ lhs: String, _ rhs: String) -> Bool {
        let left = rank(lhs)
        let right = rank(rhs)
        if left == right {
            return lhs < rhs
        }
        return left < right
    }
}
