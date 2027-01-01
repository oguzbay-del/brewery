import Foundation

/// One value of a merge patch.
enum RecordValue: Equatable, Sendable {
    case text(String)
    case number(Double)
    case flag(Bool)
    /// An explicit `null`: it clears the field.
    case null
}

enum RecordPatch {
    /// The JSON body of a merge patch.
    static func data(_ fields: [String: RecordValue]) throws -> Data {
        let object = fields.mapValues { value -> Any in
            switch value {
            case let .text(text): return text
            case let .number(number): return number
            case let .flag(flag): return flag
            case .null: return NSNull()
            }
        }
        return try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
    }

    /// The `If-Match` value of a record version.
    static func etag(_ version: Int) -> String { "\"\(version)\"" }
}

/// One field of a record form. `id` is the name of the field in the contract.
struct RecordField: Identifiable, Equatable, Sendable {
    /// What an empty field sends.
    enum Empty: Equatable, Sendable {
        /// The field needs a value.
        case refused
        case null
        case emptyText
    }

    enum Kind: Equatable, Sendable {
        case text(limit: Int, empty: Empty)
        /// `isPositive`: only a value above zero. The server checks the other limits.
        case number(isPositive: Bool, empty: Empty)
        case choice([RecordChoice])
        case flag
    }

    let id: String
    let label: String
    let kind: Kind
    var text = ""
    var isOn = false

    static func text(
        _ id: String, _ label: String, _ value: String?, limit: Int, empty: Empty = .refused
    ) -> RecordField {
        RecordField(id: id, label: label, kind: .text(limit: limit, empty: empty), text: value ?? "")
    }

    static func number(
        _ id: String, _ label: String, _ value: Double?, isPositive: Bool = false, empty: Empty = .refused
    ) -> RecordField {
        RecordField(
            id: id,
            label: label,
            kind: .number(isPositive: isPositive, empty: empty),
            text: value.map { input($0) } ?? ""
        )
    }

    static func choice(_ id: String, _ label: String, _ value: String?, _ choices: [RecordChoice]) -> RecordField {
        RecordField(id: id, label: label, kind: .choice(choices), text: value ?? "")
    }

    static func flag(_ id: String, _ label: String, _ value: Bool) -> RecordField {
        RecordField(id: id, label: label, kind: .flag, isOn: value)
    }

    /// A server number as the start value of an input field, without a grouping separator.
    static func input(_ value: Double) -> String {
        value.formatted(.number.grouping(.never).precision(.fractionLength(0...6)))
    }

    /// The value for the patch, or `nil` while the input is not usable.
    var value: RecordValue? {
        switch kind {
        case let .text(limit, empty):
            guard let trimmed = text.nonEmpty else { return Self.emptyValue(empty) }
            return trimmed.unicodeScalars.count <= limit ? .text(trimmed) : nil
        case let .number(isPositive, empty):
            guard text.nonEmpty != nil else { return Self.emptyValue(empty) }
            guard let number = DailyInput.amount(text), !isPositive || number > 0 else { return nil }
            return .number(number)
        case .choice:
            return text.isEmpty ? .null : .text(text)
        case .flag:
            return .flag(isOn)
        }
    }

    private static func emptyValue(_ empty: Empty) -> RecordValue? {
        switch empty {
        case .refused: nil
        case .null: .null
        case .emptyText: .text("")
        }
    }
}

/// An option of a choice field. An empty `id` sends `null`.
struct RecordChoice: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
}

/// The fields of an open record form.
struct RecordDraft: Equatable, Sendable {
    private let original: [RecordField]
    var fields: [RecordField]

    init(_ fields: [RecordField]) {
        original = fields
        self.fields = fields
    }

    /// The changed fields only: another writer keeps its change of the other fields. `nil` while
    /// a changed field has no usable value.
    var changes: [String: RecordValue]? {
        var result: [String: RecordValue] = [:]
        for (old, new) in zip(original, fields) where old != new {
            guard let value = new.value else { return nil }
            result[new.id] = value
        }
        return result
    }

    var canSave: Bool { changes?.isEmpty == false }
}
