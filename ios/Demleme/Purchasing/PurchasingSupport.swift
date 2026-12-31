import Foundation

/// Text of the Purchasing screens, from the catalog group `purchasing`.
enum PurchasingText {
    static func text(_ key: String) -> String {
        UiText.text("purchasing.\(key)")
    }

    /// Name of a status, step or document kind code; an unknown code shows as it is.
    static func code(_ prefix: String, _ value: String) -> String {
        UiText.text("purchasing.\(prefix)_\(value)", fallback: value)
    }
}

enum PurchasingFormat {
    private static func formatter() -> DateFormatter {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }

    /// The contract form of a date (`yyyy-MM-dd`).
    static func string(from date: Date) -> String {
        formatter().string(from: date)
    }

    static func date(from text: String) -> Date? {
        formatter().date(from: text)
    }

    static func day(_ text: String?) -> String {
        guard let text else { return "-" }
        return date(from: text)?.formatted(date: .abbreviated, time: .omitted) ?? text
    }

    /// A server number for display.
    static func number(_ value: Double) -> String {
        UiText.number(value)
    }

    /// A server number as the start value of an input field.
    static func input(_ value: Double) -> String {
        value.formatted(.number.grouping(.never).precision(.fractionLength(0...6)))
    }

    static func money(_ value: Double, _ currency: String) -> String {
        "\(value.formatted(.number.precision(.fractionLength(2))))\u{00A0}\(currency)"
    }
}

/// Why a Purchasing call failed. The server decides; the app only shows the reason.
enum PurchasingFailure: Equatable, Sendable {
    case noWorkspace
    case permission
    case conflict
    case invalid
    case other(requestID: String?)

    init(_ error: any Error) {
        if let failure = error as? PurchasingServiceError, failure == .noWorkspace {
            self = .noWorkspace
            return
        }
        guard let apiError = APIError.unwrap(error) else {
            self = .other(requestID: nil)
            return
        }
        switch apiError.status {
        case 401, 403: self = .permission
        case 409, 412: self = .conflict
        case 400, 422: self = .invalid
        default: self = .other(requestID: apiError.requestId)
        }
    }

    var message: String {
        switch self {
        case .noWorkspace: PurchasingText.text("error_no_workspace")
        case .permission: PurchasingText.text("error_permission")
        case .conflict: PurchasingText.text("error_conflict")
        case .invalid: PurchasingText.text("error_invalid")
        case let .other(requestID):
            [PurchasingText.text("error_other"), requestID].compactMap { $0 }.joined(separator: " ")
        }
    }
}
