import Foundation

/// The fields of a supplier barcode that a receipt and a count use. It reads the text of the
/// GS1 elements (01 and 02 product, 10 lot, 15 and 17 best before). It does not convert a quantity.
struct SupplierBarcode: Equatable, Sendable {
    let lotCode: String?
    /// Best-before day, `YYYY-MM-DD`.
    let expiresOn: String?
    /// The product number (GTIN) as scanned. The server checks it.
    var gtin: String?

    /// A barcode without GS1 elements is a lot code, unless it is a retail product number.
    static func read(_ raw: String, currentYear: Int = SupplierBarcode.currentYear) -> SupplierBarcode {
        let code = raw.trimmingCharacters(in: .whitespacesAndNewlines.union(CharacterSet(charactersIn: "\u{1D}")))
        guard let elements = GS1.elements(raw.trimmingCharacters(in: .whitespacesAndNewlines)) else {
            let isProductNumber = [8, 12, 13, 14].contains(code.count) && GS1.isDigits(code[...])
            return SupplierBarcode(
                lotCode: code.isEmpty || isProductNumber ? nil : code,
                expiresOn: nil,
                gtin: isProductNumber ? code : nil
            )
        }
        let day = elements["17"] ?? elements["15"]
        let expiresOn = day.flatMap { GS1.day($0, currentYear: currentYear) }
        return SupplierBarcode(lotCode: elements["10"], expiresOn: expiresOn, gtin: elements["01"] ?? elements["02"])
    }

    static var currentYear: Int {
        Calendar(identifier: .gregorian).component(.year, from: Date())
    }
}

/// GS1 element strings: GS1-128, GS1 DataMatrix, GS1 QR, and the text with parentheses.
private enum GS1 {
    static let separator: Character = "\u{1D}"
    static let symbologies = ["]C1", "]d2", "]Q3", "]e0"]
    static let fixedLengths = [
        "00": 18, "01": 14, "02": 14, "11": 6, "12": 6, "13": 6, "15": 6, "16": 6, "17": 6, "20": 2,
    ]
    static let variableIdentifiers: Set<String> = ["10", "21", "22", "30", "37"]

    /// `nil` when the text is not a GS1 element string.
    static func elements(_ text: String) -> [String: String]? {
        if text.hasPrefix("(") { return bracketed(text) }
        var rest = Substring(text)
        var marked = rest.contains(separator)
        if let prefix = symbologies.first(where: { rest.hasPrefix($0) }) {
            rest = rest.dropFirst(prefix.count)
            marked = true
        }
        rest = rest.drop { $0 == separator }
        guard marked || looksLikeGS1(rest) else { return nil }
        return parse(rest)
    }

    /// Without a marker: a product number (01, 02), or a date followed by a lot (10).
    private static func looksLikeGS1(_ text: Substring) -> Bool {
        let identifier = text.prefix(2)
        let value = text.dropFirst(2)
        if identifier == "01" || identifier == "02" {
            return value.count >= 14 && isDigits(value.prefix(14))
        }
        guard ["11", "15", "17"].contains(identifier), value.count > 8 else { return false }
        return day(String(value.prefix(6)), currentYear: 2000) != nil && value.dropFirst(6).hasPrefix("10")
    }

    /// Reads the elements in order and stops at the first identifier that it does not know.
    private static func parse(_ text: Substring) -> [String: String] {
        var rest = text
        var found: [String: String] = [:]
        while rest.count > 2 {
            let short = String(rest.prefix(2))
            if variableIdentifiers.contains(short) {
                let value = rest.dropFirst(2).prefix { $0 != separator }
                found[short] = String(value)
                rest = rest.dropFirst(2 + value.count)
            } else if let next = fixed(rest), rest.count >= next.identifier.count + next.length {
                found[next.identifier] = String(rest.dropFirst(next.identifier.count).prefix(next.length))
                rest = rest.dropFirst(next.identifier.count + next.length)
            } else {
                break
            }
            rest = rest.drop { $0 == separator }
        }
        return found
    }

    /// Measures (31nn to 36nn) have a four digit identifier and six digits.
    private static func fixed(_ text: Substring) -> (identifier: String, length: Int)? {
        let short = String(text.prefix(2))
        if let length = fixedLengths[short] { return (short, length) }
        guard let group = Int(short), (31 ... 36).contains(group) else { return nil }
        return (String(text.prefix(4)), 6)
    }

    private static func bracketed(_ text: String) -> [String: String] {
        var found: [String: String] = [:]
        for part in text.split(separator: "(") {
            let pieces = part.split(separator: ")", maxSplits: 1)
            guard pieces.count == 2 else { continue }
            found[String(pieces[0])] = pieces[1].trimmingCharacters(in: .whitespaces)
        }
        return found
    }

    static func isDigits(_ text: Substring) -> Bool {
        !text.isEmpty && text.allSatisfy { $0.isASCII && $0.isNumber }
    }

    /// `YYMMDD` as `YYYY-MM-DD`. Day `00` is the last day of the month (GS1 rule).
    static func day(_ text: String, currentYear: Int) -> String? {
        guard text.count == 6, isDigits(text[...]), let number = Int(text) else { return nil }
        let (month, day) = (number / 100 % 100, number % 100)
        let year = fullYear(number / 10000, currentYear: currentYear)
        guard (1 ... 12).contains(month) else { return nil }
        let isLeap = year.isMultiple(of: 4) && (!year.isMultiple(of: 100) || year.isMultiple(of: 400))
        let last = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] + (month == 2 && isLeap ? 1 : 0)
        guard day <= last else { return nil }
        return String(format: "%04d-%02d-%02d", year, month, day == 0 ? last : day)
    }

    /// The GS1 century window: a difference of 51 to 99 years means the previous century,
    /// of -50 to -99 the next one.
    private static func fullYear(_ short: Int, currentYear: Int) -> Int {
        let century = currentYear - currentYear % 100
        let difference = short - currentYear % 100
        if difference >= 51 { return century - 100 + short }
        if difference <= -50 { return century + 100 + short }
        return century + short
    }
}
