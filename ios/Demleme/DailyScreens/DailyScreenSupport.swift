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
enum DailyInput {
    static func number(_ text: String) -> Double? {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let value = Double(trimmed.replacingOccurrences(of: ",", with: ".")), value.isFinite else {
            return nil
        }
        return value
    }
}
