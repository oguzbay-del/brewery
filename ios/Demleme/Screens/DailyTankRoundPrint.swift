import UIKit

/// The printed page of E45. It shows the values that the server gave; there is no calculation.
enum TankRoundPrint {
    struct Detail: Equatable {
        let label: String
        let value: String
    }

    /// The labelled values of one vessel, the same on the screen and on the page.
    static func details(_ row: TankRoundRow, locale: KatalogLocale = .device) -> [Detail] {
        var details: [Detail] = []
        if let days = row.daysInVessel {
            details.append(detail("tank_round.days", UiText.number(Double(days), locale: locale), locale))
        }
        if let measurement = row.lastMeasurement {
            let number = UiText.number(measurement.value, locale: locale)
            let value = "\(number) \(measurement.unit) · \(time(measurement.at))"
            details.append(detail("tank_round.last_measurement", value, locale))
        }
        if let task = row.nextTask {
            let value = "\(task.name) · \(time(task.plannedEndAt))"
            details.append(detail("tank_round.next_task", value, locale))
        }
        return details
    }

    /// The text of one vessel: name, status, batch, values and alerts.
    static func block(_ row: TankRoundRow, locale: KatalogLocale = .device) -> [String] {
        var lines = ["\(row.vesselName) · \(TankRoundText.status(row.status, locale: locale))"]
        if let batchName = row.batchName {
            lines.append(batchName)
        }
        lines += details(row, locale: locale).map { "\($0.label): \($0.value)" }
        lines += row.alerts.map { "! " + TankRoundText.alert($0.code, locale: locale) }
        return lines
    }

    static func title(date: String, locale: KatalogLocale = .device) -> String {
        "\(UiText.text("tank_round.title", locale: locale)) · \(date)"
    }

    /// Writes the round as an A4 PDF. A vessel is not split between two pages.
    static func file(_ rows: [TankRoundRow], date: String) throws -> ExportFile {
        let data = pdf(title: title(date: date), blocks: rows.map { block($0) })
        return try ExportFile.write(data, name: "tank-round-\(date).pdf")
    }

    private static func pdf(title: String, blocks: [[String]]) -> Data {
        let page = CGRect(x: 0, y: 0, width: 595, height: 842)
        let margin: CGFloat = 40
        let width = page.width - 2 * margin
        let body: [NSAttributedString.Key: Any] = [.font: UIFont.systemFont(ofSize: 11)]
        let heading: [NSAttributedString.Key: Any] = [.font: UIFont.boldSystemFont(ofSize: 16)]
        return UIGraphicsPDFRenderer(bounds: page).pdfData { context in
            var top = margin
            func draw(_ text: NSAttributedString) {
                let height = measure(text, width: width)
                text.draw(in: CGRect(x: margin, y: top, width: width, height: height))
                top += height + 14
            }
            context.beginPage()
            draw(NSAttributedString(string: title, attributes: heading))
            for block in blocks {
                let text = NSAttributedString(string: block.joined(separator: "\n"), attributes: body)
                if top + measure(text, width: width) > page.height - margin {
                    context.beginPage()
                    top = margin
                }
                draw(text)
            }
        }
    }

    private static func measure(_ text: NSAttributedString, width: CGFloat) -> CGFloat {
        let size = CGSize(width: width, height: .greatestFiniteMagnitude)
        return ceil(text.boundingRect(with: size, options: .usesLineFragmentOrigin, context: nil).height)
    }

    private static func detail(_ key: String, _ value: String, _ locale: KatalogLocale) -> Detail {
        Detail(label: UiText.text(key, locale: locale), value: value)
    }

    private static func time(_ date: Date) -> String {
        date.formatted(date: .abbreviated, time: .shortened)
    }
}
