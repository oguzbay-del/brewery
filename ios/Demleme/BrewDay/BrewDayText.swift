import Foundation

/// Text of the brew-day screen. Catalog keys (`batches.brew_day_*`, `fermentation.*`) are used
/// where the catalog has the text. The other texts are in the table below until the catalog has
/// keys for them.
enum BrewDayText {
    static var title: String { UiText.text("batches.brew_day_title") }
    static var open: String { UiText.text("batches.open_brew_day") }
    static var close: String { UiText.text("batches.close") }
    static var steps: String { UiText.text("batches.brew_day_steps") }
    static var activeStep: String { UiText.text("batches.brew_day_active_step") }
    static var loading: String { UiText.text("batches.brew_day_loading") }
    static var loadError: String { UiText.text("batches.brew_day_load_error") }
    static var retry: String { UiText.text("batches.brew_day_retry") }
    static var empty: String { UiText.text("batches.brew_day_empty") }
    static var start: String { UiText.text("batches.brew_day_start") }
    static var finish: String { UiText.text("batches.brew_day_finish") }
    static var actualStart: String { UiText.text("batches.brew_day_actual_start") }
    static var actualEnd: String { UiText.text("batches.brew_day_actual_end") }
    static var addReading: String { UiText.text("fermentation.submit") }
    static var readingKind: String { UiText.text("fermentation.type_label") }
    static var readingValue: String { UiText.text("fermentation.value_label") }

    static func packageVersion(_ version: Int) -> String {
        UiText.text("batches.brew_day_package_created", ["version": String(version)])
    }

    static func status(_ step: BrewDayStep) -> String {
        guard let status = step.stepStatus else { return UiText.text("batches.brew_day_unknown_status") }
        return UiText.text("batches.brew_day_status_\(status.rawValue)")
    }

    static func notice(_ notice: BrewDayStore.Notice) -> String {
        switch notice {
        case .stale: UiText.text("batches.brew_day_stale_action")
        case .readOnly: UiText.text("batches.brew_day_read_only")
        case .stepFailed: UiText.text("batches.brew_day_action_error")
        case .measurementFailed: UiText.text("fermentation.submit_error")
        case .invalidValue: local("invalid_value")
        }
    }

    static func kind(_ kind: BrewDayMeasurementKind) -> String {
        switch kind {
        case .temperature: UiText.text("fermentation.kind_temp_c")
        case .gravity: UiText.text("fermentation.kind_sg")
        case .volume: UiText.text("batches.volume")
        case .ph: UiText.text("fermentation.kind_ph")
        }
    }

    static func unit(_ kind: BrewDayMeasurementKind) -> String {
        UiText.unitSymbol(kind.unitCode)
    }

    static func minutes(_ value: Double) -> String {
        "\(Int(value.rounded())) \(UiText.unitSymbol("min"))"
    }

    static var readings: String { local("readings") }
    static var nextStep: String { local("next_step") }
    static var savedCopy: String { local("saved_copy") }
    static var pendingMark: String { UiText.text("batches.brew_day_status_pending") }

    static func pendingCount(_ count: Int) -> String {
        local("pending_count").replacingOccurrences(of: "{count}", with: String(count))
    }

    static func local(_ key: String, locale: KatalogLocale = .device) -> String {
        (locale == .tr ? turkish : english)[key] ?? key
    }

    private static let english = [
        "invalid_value": "Enter a number.",
        "readings": "Readings",
        "next_step": "Next step",
        "saved_copy": "No connection. The screen shows the brew-day package on this device.",
        "pending_count": "{count} records wait for the connection.",
    ]

    private static let turkish = [
        "invalid_value": "Bir sayı yaz.",
        "readings": "Ölçümler",
        "next_step": "Sıradaki adım",
        "saved_copy": "Bağlantı yok. Ekranda bu cihazdaki demleme paketi var.",
        "pending_count": "{count} kayıt bağlantıyı bekliyor.",
    ]
}
