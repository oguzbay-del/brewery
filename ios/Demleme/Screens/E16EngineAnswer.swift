import CoreFoundation
import Foundation

/// Reads a tool answer into lines, as the web tools screen does (`web/src/tools/ToolForm.tsx`).
/// It reads data. It does not calculate.
struct E16Answer {
    let tool: E16EngineTool
    var locale: KatalogLocale = .device

    func lines(_ object: [String: Any]) -> [E16AnswerLine] {
        var lines: [E16AnswerLine] = []
        // `source` describes the call, not the result.
        for key in Self.ordered(object.keys) where key != "source" {
            guard let raw = object[key] else { continue }
            add(Entry(path: key, label: label(for: key), key: key, raw: raw), to: &lines)
        }
        return lines
    }

    private struct Entry {
        let path: String
        let label: String
        let key: String
        let raw: Any
    }

    /// One line for a value; an object or a list of objects gives one line for each member.
    private func add(_ entry: Entry, to lines: inout [E16AnswerLine]) {
        if let list = entry.raw as? [Any], entry.key != "warnings", list.contains(where: { $0 is [String: Any] }) {
            for (index, item) in list.enumerated() {
                let child = Entry(
                    path: "\(entry.path).\(index)",
                    label: "\(entry.label) \(index + 1)",
                    key: entry.key,
                    raw: item
                )
                add(child, to: &lines)
            }
        } else if let object = entry.raw as? [String: Any] {
            for name in Self.ordered(object.keys) {
                guard let raw = object[name] else { continue }
                let child = Entry(
                    path: "\(entry.path).\(name)",
                    label: "\(entry.label) · \(label(for: name))",
                    key: name,
                    raw: raw
                )
                add(child, to: &lines)
            }
        } else if let text = value(entry.raw, key: entry.key) {
            let shown = unit(for: entry.key).map { "\(text)\u{00A0}\($0)" } ?? text
            lines.append(E16AnswerLine(id: entry.path, label: entry.label, value: shown))
        }
    }

    private func catalogLabel(for key: String) -> String? {
        E16EngineText.catalog("result.\(tool.textKey).\(key)", locale: locale)
            ?? E16EngineText.catalog("result.\(key)", locale: locale)
    }

    private func label(for key: String) -> String {
        if key == "engine_version" {
            return UiText.text("how_calculated.engine_version", locale: locale)
        }
        return catalogLabel(for: key)
            ?? IPadE16Text.known("result.\(key)", locale: locale)
            ?? key.replacingOccurrences(of: "_", with: " ")
    }

    /// A catalog label of `tools_calc` names its unit. A label of the first tools does not.
    private func unit(for key: String) -> String? {
        guard catalogLabel(for: key) == nil else { return nil }
        return LiveIPadE16ToolsService.unitCodes[key].map { UiText.unitSymbol($0, locale: locale) }
    }

    private func value(_ raw: Any, key: String) -> String? {
        switch raw {
        case let number as NSNumber:
            guard CFGetTypeID(number) != CFBooleanGetTypeID() else {
                return IPadE16Text.text(number.boolValue ? "yes" : "no", locale: locale)
            }
            return display(number.doubleValue, key: key)
        case let text as String:
            return E16EngineText.catalog("value.\(key).\(text)", locale: locale) ?? text
        case let list as [Any]:
            if key == "warnings" { return warnings(list) }
            return list.compactMap { value($0, key: key) }.joined(separator: "; ")
        default:
            return nil
        }
    }

    private func warnings(_ list: [Any]) -> String? {
        if list.isEmpty { return E16EngineText.catalog("warnings_none", locale: locale) }
        let codes = list.compactMap { item in
            (item as? String) ?? ((item as? [String: Any])?["code"] as? String)
        }
        return codes.map { code in
            E16EngineText.catalog("warning.\(code)", locale: locale)
                ?? IPadE16Text.known("warning.\(code)", locale: locale) ?? code
        }
        .joined(separator: " ")
    }

    /// Display format only: a coefficient keeps six significant digits, a gravity three decimals.
    private func display(_ value: Double, key: String) -> String {
        let style = FloatingPointFormatStyle<Double>(locale: Locale(identifier: locale.rawValue))
        if Self.preciseKeys.contains(key) {
            return value.formatted(style.precision(.significantDigits(1...6)))
        }
        if key == "sg" || key.hasSuffix("_sg") {
            return value.formatted(style.precision(.fractionLength(3)))
        }
        return value.formatted(style.precision(.fractionLength(0...4)))
    }

    private static let preciseKeys: Set<String> = ["coefficients", "slope", "offset_sg", "max_residual_sg"]

    /// The names of a list row come first, the notes come last, the others are in name order.
    private static let first = ["index", "step", "action", "salt"]
    private static let last = ["warnings", "engine_version"]

    private static func ordered(_ keys: Dictionary<String, Any>.Keys) -> [String] {
        func rank(_ key: String) -> Int {
            if let index = first.firstIndex(of: key) { return index }
            if let index = last.firstIndex(of: key) { return first.count + 1 + index }
            return first.count
        }
        return keys.sorted { lhs, rhs in
            let left = rank(lhs)
            let right = rank(rhs)
            return left == right ? lhs < rhs : left < right
        }
    }
}
