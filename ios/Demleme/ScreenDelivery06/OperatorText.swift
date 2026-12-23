import Foundation

/// Text of the iPad operator board. The catalog key `operator.<key>` wins when it exists;
/// the table below gives the Turkish and English text until then.
enum OperatorText {
    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        text(key, [:], locale: locale)
    }

    /// Text with `{name}` placeholders replaced from `values`.
    static func text(
        _ key: String,
        _ values: [String: String],
        locale: KatalogLocale = .device
    ) -> String {
        let table = locale == .tr ? turkish : english
        return UiText.text("operator.\(key)", values, locale: locale, fallback: table[key] ?? key)
    }

    /// The old-data line of a tank card: the text of `data_stale` with the time of the last
    /// reading. The time uses the device time zone and the hour format of the device locale.
    static func dataStale(_ readingAt: Date, locale: KatalogLocale = .device) -> String {
        let time = readingAt.formatted(.dateTime.hour().minute())
        return text("data_stale", ["time": time], locale: locale)
    }

    static let english: [String: String] = [
        "data_stale": "Data is old · {time}",
    ]

    static let turkish: [String: String] = [
        "data_stale": "Veri eski · {time}",
    ]
}
