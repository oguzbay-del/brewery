import Foundation

extension KatalogLocale {
    /// Catalog language for the device: Turkish for a Turkish device, English otherwise.
    static var device: KatalogLocale {
        Locale.preferredLanguages.first?.lowercased().hasPrefix("tr") == true ? .tr : .en
    }
}

/// User-visible text from the text catalog (`sozlesme/katalog/katalog.json`, group `ui`).
enum UiText {
    /// Text for `key` (for example `nav.home`). `{name}` placeholders are replaced from `values`.
    /// An unknown key returns the key, so a missing text is easy to see.
    static func text(
        _ key: String,
        _ values: [String: String] = [:],
        locale: KatalogLocale = .device,
        fallback: String? = nil
    ) -> String {
        let table = locale == .tr ? Katalog.trUi : Katalog.enUi
        var result = table[key] ?? fallback ?? key
        for (name, value) in values {
            result = result.replacingOccurrences(of: "{\(name)}", with: value)
        }
        return result
    }

    /// Display name of a module id (`module.<id>`); falls back to the id.
    static func moduleName(_ moduleID: String, locale: KatalogLocale = .device) -> String {
        let key = "module.\(moduleID)"
        let name = text(key, locale: locale)
        return name == key ? moduleID : name
    }

    /// Symbol of a catalog unit code (for example `l` gives `L`). Unknown codes return the code.
    static func unitSymbol(_ unitCode: String, locale: KatalogLocale = .device) -> String {
        knownUnitSymbol(unitCode, locale: locale) ?? unitCode
    }

    /// Symbol of a measuring unit, or the name of a counted unit (`unit.<code>`, for example `pack`).
    /// The server can also send a symbol (`SG`, `L`); it stays. `nil` when the catalog has no text.
    static func knownUnitSymbol(_ unitCode: String, locale: KatalogLocale = .device) -> String? {
        let symbols = locale == .tr ? Katalog.trUnitSymbols : Katalog.enUnitSymbols
        let texts = locale == .tr ? Katalog.trUi : Katalog.enUi
        if let symbol = symbols[unitCode] ?? texts["unit.\(unitCode)"] { return symbol }
        return symbols.values.contains(unitCode) ? unitCode : nil
    }

    /// Name of an input field of the catalog.
    static func fieldLabel(_ field: KatalogField, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? Katalog.trFieldLabels : Katalog.enFieldLabels
        return table[field.rawValue] ?? field.rawValue
    }

    /// A number as text in the device format. This is display only; no calculation.
    static func number(_ value: Double, locale: KatalogLocale = .device) -> String {
        value.formatted(.number.locale(Locale(identifier: locale.rawValue)))
    }

    /// A value with the symbol of its catalog unit, as the server sent it (no conversion).
    /// An unknown unit code is not shown: the reader gets the number only.
    static func quantity(_ value: Double, unitCode: String, locale: KatalogLocale = .device) -> String {
        let amount = number(value, locale: locale)
        guard let symbol = knownUnitSymbol(unitCode, locale: locale) else { return amount }
        return "\(amount)\u{00A0}\(symbol)"
    }
}

/// Display names of the server codes in an E01–E10 record. The record shows a word, never the code.
enum IPadServerCode {
    /// Catalog key prefixes of each coded field, in search order. One field name carries the codes
    /// of more than one record type (a vessel, a recipe and an ingredient all have a `kind`).
    private static let prefixes: [String: [String]] = [
        "stage": ["batches."],
        "status": ["batches.brew_day_status_", "recipe_reader.status_", "subscription.status_"],
        "kind": ["production_board.tank_kind_", "recipe_wizard.kind_", "inventory.kind_"],
        "mode": ["workspace_mode."],
    ]

    static func named(_ object: [String: Any], locale: KatalogLocale = .device) -> [String: Any] {
        var result = object
        for field in prefixes.keys {
            guard let code = object[field] as? String else { continue }
            result[field] = name(code, field: field, locale: locale)
        }
        if let unit = object["unit"] as? String {
            result["unit"] = UiText.knownUnitSymbol(unit, locale: locale)
        }
        return result
    }

    static func name(_ code: String, field: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? Katalog.trUi : Katalog.enUi
        for prefix in prefixes[field] ?? [] {
            if let text = table[prefix + code] { return text }
        }
        return field == "kind"
            ? IPadOperatorRows.taskKind(code, locale: locale)
            : PhoneLiveRead.words(code)
    }
}
