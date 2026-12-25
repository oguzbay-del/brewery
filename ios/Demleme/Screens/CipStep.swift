import SwiftUI

/// One step of a CIP run, for example `caustic`.
struct CipStep: Equatable, Sendable {
    /// The kinds that the app offers, in the usual order of a CIP.
    static let kinds = ["pre_rinse", "caustic", "rinse", "acid", "sanitizer"]
    /// The server accepts not more steps in one run.
    static let limit = 30

    let kind: String
    let startedAt: Date
    let endedAt: Date
    var concentration: Double?
    var temperature: Double?

    var body: Components.Schemas.CipStep {
        .init(
            concentration: concentration,
            ended_at: endedAt,
            kind: kind,
            started_at: startedAt,
            temperature: temperature
        )
    }

    /// The text of a kind. A kind that the app does not know shows its server name.
    static func name(_ kind: String) -> String {
        kinds.contains(kind) ? UiText.text("cip.step_\(kind)") : PhoneLiveRead.words(kind)
    }

    /// The name, the times and the values that the operator typed.
    var summary: String {
        let period = (startedAt ..< max(startedAt, endedAt)).formatted(date: .omitted, time: .shortened)
        let values = [
            concentration.map { "\(UiText.text("cip.concentration_short")) \(UiText.number($0))" },
            temperature.map { "\(UiText.number($0)) °C" },
        ]
        return ([Self.name(kind), period] + values.compactMap(\.self)).joined(separator: " · ")
    }
}

/// A step as the server sends it.
struct CipStepDTO: Decodable {
    let kind: String
    let startedAt: String
    let endedAt: String
    let concentration: Double?
    let temperature: Double?

    var model: CipStep? {
        guard let start = PhoneLiveRead.date(startedAt), let end = PhoneLiveRead.date(endedAt) else { return nil }
        return CipStep(
            kind: kind, startedAt: start, endedAt: end, concentration: concentration, temperature: temperature
        )
    }
}

/// A step that the operator does now. It has no end before `finish`.
struct CipStepDraft: Equatable, Identifiable, Sendable {
    let id: UUID
    let kind: String
    let startedAt: Date
    var endedAt: Date?
    var concentration = ""
    var temperature = ""

    /// `nil` while the step runs, or when a number field has text that is not a number.
    var step: CipStep? {
        guard let endedAt, !DailyInput.isUnreadableAmount(concentration), !DailyInput.isUnreadable(temperature)
        else { return nil }
        return CipStep(
            kind: kind,
            startedAt: startedAt,
            endedAt: endedAt,
            concentration: DailyInput.amount(concentration),
            temperature: DailyInput.number(temperature)
        )
    }
}
