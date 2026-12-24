import SwiftUI

/// Load state of one live daily screen (E01, E03, E05, E06, E07).
enum DailyLoad<Value: Equatable & Sendable>: Equatable, Sendable {
    case loading
    case ready(Value)
    case denied
    case failed

    static func failure(_ error: any Error) -> Self {
        switch APIError.unwrap(error)?.status {
        case 401, 403: .denied
        default: .failed
        }
    }
}

/// The loading, permission and error states of a `DailyLoad`; `content` draws the ready state.
struct DailyLoadView<Value: Equatable & Sendable, Content: View>: View {
    let load: DailyLoad<Value>
    let retry: () -> Void
    @ViewBuilder let content: (Value) -> Content

    var body: some View {
        switch load {
        case .loading:
            StateView(kind: .loading, title: UiText.text("daily.loading"))
        case .denied:
            StateView(kind: .permission, title: UiText.text("daily.denied"))
        case .failed:
            StateView(
                kind: .error,
                title: UiText.text("daily.error"),
                actionTitle: UiText.text("daily.retry"),
                action: retry
            )
        case let .ready(value):
            content(value)
        }
    }
}

/// A number that the user typed, with a decimal point or comma. No conversion of units.
///
/// `number` is for gravity, pH and temperature: "1.050" and "1,050" are the same in each locale.
/// `amount` is for volumes, stock quantities and other amounts: there "1,000" of an English user
/// (and "1.000" of a Turkish user) is a thousand, not one, so it is refused.
enum DailyInput {
    static func amount(_ text: String, locale: Locale = .current) -> Double? {
        isGrouped(text, locale: locale) ? nil : number(text)
    }

    /// True when the text ends with the grouping separator of `locale` and exactly three digits.
    private static func isGrouped(_ text: String, locale: Locale) -> Bool {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let separator = locale.groupingSeparator, !separator.isEmpty,
              let last = trimmed.range(of: separator, options: .backwards)
        else { return false }
        let tail = trimmed[last.upperBound...]
        return tail.count == 3 && tail.allSatisfy(\.isNumber)
    }

    static func number(_ text: String) -> Double? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let value = Double(trimmed.replacingOccurrences(of: ",", with: ".")), value.isFinite else {
            return nil
        }
        return value
    }

    /// An amount above zero.
    static func positiveNumber(_ text: String, locale: Locale = .current) -> Double? {
        amount(text, locale: locale).flatMap { $0 > 0 ? $0 : nil }
    }

    /// True for an amount field that has text which is not an amount.
    static func isUnreadableAmount(_ text: String, locale: Locale = .current) -> Bool {
        !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && amount(text, locale: locale) == nil
    }

    /// True for a field that has text which is not a number. An empty field is not unreadable.
    static func isUnreadable(_ text: String) -> Bool {
        !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && number(text) == nil
    }

    /// The message of a field that does not hold a number.
    static func invalidMessage(_ label: String, locale: KatalogLocale = .device) -> String {
        "\(label): \(UiText.text("recipe_draft.number_invalid", locale: locale))"
    }
}

/// The message of a failed read. The server decides the permission.
enum LoadFailureText {
    static func message(
        _ error: any Error,
        errorKey: String = "daily.error",
        deniedKey: String = "daily.denied",
        locale: KatalogLocale = .device
    ) -> String {
        let status = APIError.unwrap(error)?.status
        return UiText.text(status == 401 || status == 403 ? deniedKey : errorKey, locale: locale)
    }
}

/// The catalog key of a write that the server did not accept or did not answer.
enum ShortWriteFailure {
    static func textKey(_ error: any Error) -> String {
        if APIError.unwrap(error)?.code == APIError.containerInUseCode { return "cip.container_in_use" }
        return switch APIError.unwrap(error)?.status {
        case 401, 403: "daily.denied"
        case 409, 412: "daily.stale"
        case nil where BrewDayConnection.isOffline(error): "daily.no_answer"
        default: "daily.save_failed"
        }
    }
}

/// Keeps the identity of a write (an idempotency key or record ids) while the draft is the same,
/// so that a retry after a lost answer does not write the data a second time.
struct DraftIdentity<Draft: Equatable & Sendable, Identity: Sendable>: Sendable {
    private var pending: (draft: Draft, identity: Identity)?

    mutating func identity(for draft: Draft, make: () -> Identity) -> Identity {
        if let pending, pending.draft == draft { return pending.identity }
        let identity = make()
        pending = (draft, identity)
        return identity
    }

    /// Call after a saved write or a discarded draft.
    mutating func clear() {
        pending = nil
    }
}
