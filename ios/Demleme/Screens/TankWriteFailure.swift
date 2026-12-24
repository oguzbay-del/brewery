import Foundation

/// A refused or unanswered tank write (placement or movement). The server decides; the client
/// only shows the text of each field issue code.
struct TankWriteFailure: Error, Equatable, Sendable {
    /// HTTP status. `nil`: no answer from the server.
    let status: Int?
    /// Field issue codes of the problem body.
    let codes: [String]
    /// True when a repeat of the same write cannot succeed.
    let isFinal: Bool

    static func from(_ error: any Error, body: Data?) -> TankWriteFailure {
        let apiError = APIError.unwrap(error)
        let problem = body.flatMap { try? JSONDecoder().decode(TankProblem.self, from: $0) }
        return TankWriteFailure(
            status: apiError?.status,
            codes: problem?.errors?.compactMap(\.code) ?? [],
            isFinal: APIError.isFinalRefusal(error)
        )
    }

    /// The catalog texts `<prefix><code>` of the known codes, or else `fallback`.
    func message(prefix: String, fallback: String, locale: KatalogLocale = .device) -> String {
        let known = codes.compactMap { code -> String? in
            let key = prefix + code
            let text = UiText.text(key, locale: locale)
            return text == key ? nil : text
        }
        return known.isEmpty ? fallback : known.joined(separator: " ")
    }
}

private struct TankProblem: Decodable {
    struct Issue: Decodable {
        let code: String?
    }

    let errors: [Issue]?
}
