import CoreFoundation
import Foundation

extension IPadScreenRecord {
    static let titleKeys = ["name", "client_name", "title", "code", "label", "ingredient_name"]
    static let summaryKeys = ["stage", "status", "kind", "type", "method", "mode"]
    static let visibleFieldKeys = [
        "id", "stage", "status", "kind", "type", "method", "mode", "region", "code",
        "recipe_id", "batch_id", "ingredient_name", "lot_code", "quantity", "unit",
        "measured_at", "value", "source", "version", "content_version", "updated_at",
        "created_at", "checked", "read_only", "enabled", "color_unit", "gravity_unit",
        "form_type", "content_type", "size_bytes", "sha256", "legal_hold",
    ]

    init?(
        _ object: [String: Any],
        recordID: String? = nil,
        displayTitle: String? = nil
    ) {
        let id = recordID ?? Self.scalar(object["id"]) ?? Self.uuid()
        let title = displayTitle ?? Self.first(object, keys: Self.titleKeys) ?? id
        let summary = Self.first(object, keys: Self.summaryKeys)
        let fields = Self.visibleFieldKeys.compactMap { key -> IPadRecordField? in
            guard let raw = object[key] else { return nil }
            guard let value = Self.scalar(raw) else { return nil }
            return IPadRecordField(label: IPadText.fieldLabel(key), value: value)
        }
        self.init(id: id, title: title, summary: summary, fields: fields)
    }

    private static func first(_ object: [String: Any], keys: [String]) -> String? {
        for key in keys {
            if let value = scalar(object[key]) { return value }
        }
        return nil
    }

    private static func scalar(_ value: Any?) -> String? {
        switch value {
        case let value as String: value
        case let value as NSNumber where CFGetTypeID(value) == CFBooleanGetTypeID():
            IPadText.boolean(value.boolValue)
        case let value as NSNumber:
            NumberFormatter.localizedString(from: value, number: .decimal)
        default: nil
        }
    }

    private static func uuid() -> String {
        UUID().uuidString
    }
}
