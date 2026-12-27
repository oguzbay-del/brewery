import Foundation

/// Rows of the iPad Today (E19) and Calendar (E32) screens. They show batch names, words and
/// dates in place of server codes and identifiers. The client calculates nothing.
enum IPadOperatorRows {
    static func word(tr: String, en: String, _ locale: KatalogLocale) -> String {
        locale == .tr ? tr : en
    }

    static func stage(_ code: String, locale: KatalogLocale = .device) -> String {
        UiText.text("batches.\(code)", locale: locale, fallback: PhoneLiveRead.words(code))
    }

    static func taskKind(_ code: String, locale: KatalogLocale = .device) -> String {
        let values: [String: (tr: String, en: String)] = [
            "prepare": ("Hazırlık", "Preparation"),
            "mash": ("Mash", "Mash"),
            "mash_step": ("Mash adımı", "Mash step"),
            "boil": ("Kaynatma", "Boil"),
            "cool": ("Soğutma", "Cooling"),
            "pitch": ("Maya ekleme", "Yeast pitch"),
            "ferment": ("Fermantasyon", "Fermentation"),
            "dry_hop": ("Kuru şerbetçiotu", "Dry hop"),
            "cold_crash": ("Soğuk dinlendirme", "Cold crash"),
            "transfer": ("Aktarma", "Transfer"),
            "package": ("Paketleme", "Packaging"),
            "clean": ("Temizlik", "Cleaning"),
        ]
        guard let value = values[code] else { return PhoneLiveRead.words(code) }
        return word(tr: value.tr, en: value.en, locale)
    }

    /// An RFC 3339 time as date and time. Text that is not a time stays.
    static func moment(_ value: Any?, locale: KatalogLocale = .device) -> String? {
        guard let text = value as? String, !text.isEmpty else { return nil }
        guard let date = PhoneLiveRead.date(text) else { return text }
        return formatter(locale, time: true, zone: .current).string(from: date)
    }

    /// A `yyyy-MM-dd` day. It keeps the same day in every time zone.
    static func day(_ value: Any?, locale: KatalogLocale = .device) -> String? {
        guard let text = value as? String, !text.isEmpty else { return nil }
        let parser = DateFormatter()
        parser.locale = Locale(identifier: "en_US_POSIX")
        parser.timeZone = TimeZone(identifier: "UTC")
        parser.dateFormat = "yyyy-MM-dd"
        guard let date = parser.date(from: text) else { return text }
        return formatter(locale, time: false, zone: parser.timeZone).string(from: date)
    }

    private static func formatter(_ locale: KatalogLocale, time: Bool, zone: TimeZone) -> DateFormatter {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: locale == .tr ? "tr_TR" : "en_US")
        formatter.timeZone = zone
        formatter.dateStyle = .medium
        formatter.timeStyle = time ? .short : .none
        return formatter
    }

    private static func field(_ label: String, _ value: String?) -> IPadRecordField? {
        value.map { IPadRecordField(label: label, value: $0) }
    }
}

// MARK: - Today (`OperatorToday`)

extension IPadOperatorRows {
    /// Batch names by identifier, from a `batch_list` page. An unreadable page gives no names.
    static func batchNames(_ data: Data) -> [String: String] {
        let page = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        let items = page?["items"] as? [[String: Any]] ?? []
        return items.reduce(into: [:]) { names, item in
            guard let id = item["id"] as? String, let name = item["name"] as? String else { return }
            names[id] = name
        }
    }

    /// The name of a batch, or the start of its identifier when no name is known.
    private static func batchName(_ id: String, names: [String: String], locale: KatalogLocale) -> String {
        names[id] ?? "\(word(tr: "Parti", en: "Batch", locale)) \(id.prefix(8))"
    }

    static func brewDays(_ rows: [[String: Any]], locale: KatalogLocale = .device) -> [IPadScreenRecord] {
        rows.compactMap { row in
            guard let id = row["batch_id"] as? String else { return nil }
            return IPadScreenRecord(
                id: id,
                title: batchName(id, names: (row["recipe_name"] as? String).map { [id: $0] } ?? [:], locale: locale),
                summary: moment(row["planned_at"], locale: locale),
                fields: [
                    field(word(tr: "Sonraki adım", en: "Next step", locale), row["next_step"] as? String),
                ].compactMap { $0 }
            )
        }
    }

    static func activeBatches(
        _ rows: [[String: Any]],
        names: [String: String],
        locale: KatalogLocale = .device
    ) -> [IPadScreenRecord] {
        rows.compactMap { row in
            guard let id = row["batch_id"] as? String else { return nil }
            return IPadScreenRecord(
                id: id,
                title: batchName(id, names: names, locale: locale),
                summary: (row["stage"] as? String).map { stage($0, locale: locale) },
                fields: [
                    field(
                        word(tr: "Sonraki adım zamanı", en: "Next step due", locale),
                        moment(row["next_step_due_at"], locale: locale)
                    ),
                ].compactMap { $0 }
            )
        }
    }

    static func dueTasks(
        _ rows: [[String: Any]],
        names: [String: String],
        locale: KatalogLocale = .device
    ) -> [IPadScreenRecord] {
        rows.compactMap { row in
            guard let batchID = row["batch_id"] as? String else { return nil }
            let kind = row["kind"] as? String ?? ""
            return IPadScreenRecord(
                id: row["step_id"] as? String ?? "\(batchID).\(kind)",
                title: taskKind(kind, locale: locale),
                summary: batchName(batchID, names: names, locale: locale),
                fields: [
                    field(word(tr: "Zamanı", en: "Due", locale), moment(row["due_at"], locale: locale)),
                ].compactMap { $0 }
            )
        }
    }
}

// MARK: - Calendar (`calendar_list` and `calendar_plan`)

extension IPadOperatorRows {
    static func calendarRecords(
        _ items: [[String: Any]],
        locale: KatalogLocale = .device
    ) -> [IPadScreenRecord] {
        items.compactMap { item in
            guard let id = item["batch_id"] as? String else { return nil }
            return IPadScreenRecord(
                id: id,
                title: item["name"] as? String ?? String(id.prefix(8)),
                summary: (item["stage"] as? String).map { stage($0, locale: locale) },
                fields: [
                    field(word(tr: "Kod", en: "Code", locale), item["code"] as? String),
                    field(word(tr: "Demleme günü", en: "Brew day", locale), day(item["planned_date"], locale: locale)),
                ].compactMap { $0 }
            )
        }
    }

    /// The answer of the backward plan: the brew day and the days of each stage.
    static func planRecord(_ plan: [String: Any], locale: KatalogLocale = .device) -> IPadScreenRecord {
        func days(_ key: String) -> String? {
            (plan[key] as? NSNumber).map { "\($0.intValue) \(word(tr: "gün", en: "days", locale))" }
        }
        return IPadScreenRecord(
            id: "plan",
            title: word(tr: "Geriye doğru plan", en: "Backward plan", locale),
            summary: nil,
            fields: [
                field(word(tr: "Demleme günü", en: "Brew day", locale), day(plan["brew_date"], locale: locale)),
                field(word(tr: "Fermantasyon", en: "Fermentation", locale), days("fermentation_days")),
                field(word(tr: "Olgunlaşma", en: "Conditioning", locale), days("conditioning_days")),
                field(word(tr: "Hazır olma", en: "Ready", locale), day(plan["ready_date"], locale: locale)),
            ].compactMap { $0 }
        )
    }
}
