import Foundation

/// Text of the brew-day screen. Catalog keys (`batches.brew_day_*`, `fermentation.*`) are used
/// where the catalog has the text. The other texts use `brew_day.<key>`, with the table below
/// as the fallback for a missing key.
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
        "\(Int(value.rounded()))\u{00A0}\(UiText.unitSymbol("min"))"
    }

    static var readings: String { local("readings") }
    static var nextStep: String { local("next_step") }
    static var savedCopy: String { local("saved_copy") }
    static var pendingMark: String { UiText.text("batches.brew_day_status_pending") }
    static var rejectedMark: String { UiText.text("brew_day.reading_rejected") }

    static var pause: String { local("pause") }
    static var resume: String { local("resume") }
    static var addMinute: String { "+1\u{00A0}\(UiText.unitSymbol("min"))" }
    static var remaining: String { local("remaining") }
    static var paused: String { local("paused") }
    static var nextAddition: String { local("next_addition") }
    static var addNow: String { local("add_now") }
    static var added: String { local("added") }
    static var openReading: String { local("open_reading") }

    /// The pitch-step handoff sheet (E04). The catalog has no key for these texts yet.
    static var handoff: String { local("handoff") }
    static var handoffTitle: String { local("handoff_title") }
    static var handoffHint: String { local("handoff_hint") }
    static var originalGravity: String { local("original_gravity") }
    static var fermenterVolume: String { local("fermenter_volume") }
    static var save: String { local("save") }
    static var cancel: String { local("cancel") }
    static var handoffError: String { local("handoff_error") }
    static var handoffOffline: String { local("handoff_offline") }
    static var handoffReadingsSaved: String { local("handoff_readings_saved") }

    static func invalidInput(_ error: FermentationHandoffInputError) -> String {
        switch error {
        case .invalidOriginalGravity: local("invalid_gravity")
        case .invalidVolume: local("invalid_volume")
        }
    }

    static func timeUp(_ stepName: String) -> String {
        local("time_up").replacingOccurrences(of: "{step}", with: stepName)
    }

    static func ofTotal(_ seconds: TimeInterval) -> String {
        local("of_total").replacingOccurrences(of: "{total}", with: minutes(seconds / 60))
    }

    static func dueIn(_ seconds: TimeInterval) -> String {
        local("due_in").replacingOccurrences(of: "{time}", with: BrewDayTimerMath.format(seconds))
    }

    static func pendingCount(_ count: Int) -> String {
        local("pending_count").replacingOccurrences(of: "{count}", with: String(count))
    }

    static func local(_ key: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return UiText.text("brew_day.\(key)", locale: locale, fallback: table[key] ?? key)
    }

    private static let english = [
        "invalid_value": "Enter a number.",
        "readings": "Readings",
        "next_step": "Next step",
        "saved_copy": "No connection. The screen shows the brew-day package on this device.",
        "pending_count": "{count} records wait for the connection.",
        "pause": "Pause",
        "resume": "Resume",
        "remaining": "left",
        "paused": "Paused",
        "next_addition": "Next addition",
        "add_now": "Add now",
        "added": "Added",
        "open_reading": "Add reading",
        "time_up": "{step}: the time is up.",
        "of_total": "of {total}",
        "due_in": "in {time}",
        "handoff": "Move to fermentation",
        "handoff_title": "Handoff readings",
        "handoff_hint": "The batch moves to fermentation after the readings are saved.",
        "original_gravity": "Original gravity (OG)",
        "fermenter_volume": "Volume into fermenter (L)",
        "save": "Save",
        "cancel": "Cancel",
        "handoff_error": "Could not move the batch to fermentation. Try again.",
        "handoff_offline": "No connection. The batch did not move. Try again later.",
        "handoff_readings_saved": "The readings are saved. The batch did not move to fermentation. Try again.",
        "invalid_gravity": "Enter the original gravity as a number, for example 1.048.",
        "invalid_volume": "Enter the volume in liters, for example 20.",
    ]

    private static let turkish = [
        "invalid_value": "Bir sayı yaz.",
        "readings": "Ölçümler",
        "next_step": "Sıradaki adım",
        "saved_copy": "Bağlantı yok. Ekranda bu cihazdaki demleme paketi var.",
        "pending_count": "{count} kayıt bağlantıyı bekliyor.",
        "pause": "Duraklat",
        "resume": "Sürdür",
        "remaining": "kalan",
        "paused": "Duraklatıldı",
        "next_addition": "Sıradaki ekleme",
        "add_now": "Şimdi ekle",
        "added": "Eklendi",
        "open_reading": "Ölçüm gir",
        "time_up": "{step}: süre doldu.",
        "of_total": "{total} içinden",
        "due_in": "{time} sonra",
        "handoff": "Fermantasyona al",
        "handoff_title": "Fermantasyon ölçümleri",
        "handoff_hint": "Ölçümler kaydedildikten sonra parti fermantasyona geçer.",
        "original_gravity": "Başlangıç yoğunluğu (OG)",
        "fermenter_volume": "Fermantöre hacim (L)",
        "save": "Kaydet",
        "cancel": "Vazgeç",
        "handoff_error": "Parti fermantasyona alınamadı. Tekrar dene.",
        "handoff_offline": "Bağlantı yok. Parti geçmedi. Sonra tekrar dene.",
        "handoff_readings_saved": "Ölçümler kaydedildi. Parti fermantasyona geçmedi. Tekrar dene.",
        "invalid_gravity": "Başlangıç yoğunluğunu sayı olarak yaz, örnek 1.048.",
        "invalid_volume": "Hacmi litre olarak yaz, örnek 20.",
    ]
}
