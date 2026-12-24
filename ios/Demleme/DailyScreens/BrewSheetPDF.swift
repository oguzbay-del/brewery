import CoreImage.CIFilterBuiltins
import UIKit

/// Draws the brew sheet as a PDF: US Letter for US units, A4 for the others (plan › Yazıcı
/// çıktıları). Black on white in every theme.
struct BrewSheetPDF {
    static let letter = CGSize(width: 612, height: 792)
    static let a4 = CGSize(width: 595.2, height: 841.8)

    private static let margin: CGFloat = 28
    private static let rowHeight: CGFloat = 24
    private static let blankRows = 4
    private static let codeSide: CGFloat = 64
    /// Widths of the columns as parts of the table: done, step, plan, started, ended, actual.
    private static let columns: [CGFloat] = [0.07, 0.27, 0.22, 0.11, 0.11, 0.22]

    let content: BrewSheetContent
    let pageSize: CGSize

    static func pageSize(locale: Locale = .current) -> CGSize {
        locale.measurementSystem == .us ? letter : a4
    }

    private var width: CGFloat { pageSize.width - 2 * Self.margin }

    func data() -> Data {
        let renderer = UIGraphicsPDFRenderer(bounds: CGRect(origin: .zero, size: pageSize))
        return renderer.pdfData { context in
            context.beginPage()
            var top = header()
            top = table(from: top, context: context)
            top = measures(from: top, context: context)
            footer(from: top, context: context)
        }
    }

    private func font(_ size: CGFloat, bold: Bool = false) -> UIFont {
        bold ? .boldSystemFont(ofSize: size) : .systemFont(ofSize: size)
    }

    private func attributed(_ text: String, _ font: UIFont) -> NSAttributedString {
        NSAttributedString(string: text, attributes: [.font: font, .foregroundColor: UIColor.black])
    }

    private func height(_ text: String, _ font: UIFont, width: CGFloat) -> CGFloat {
        let size = CGSize(width: width, height: .greatestFiniteMagnitude)
        let box = attributed(text, font).boundingRect(with: size, options: .usesLineFragmentOrigin, context: nil)
        return box.height.rounded(.up)
    }

    /// Draws wrapped text and gives its height.
    @discardableResult
    private func draw(_ text: String, at origin: CGPoint, width: CGFloat, font: UIFont) -> CGFloat {
        let height = height(text, font, width: width)
        attributed(text, font).draw(
            with: CGRect(origin: origin, size: CGSize(width: width, height: height)),
            options: .usesLineFragmentOrigin,
            context: nil
        )
        return height
    }

    private func stroke(_ rect: CGRect) {
        UIColor.black.setStroke()
        let path = UIBezierPath(rect: rect)
        path.lineWidth = 0.75
        path.stroke()
    }

    /// A new page when the next block does not fit.
    private func fit(_ height: CGFloat, at top: CGFloat, context: UIGraphicsPDFRendererContext) -> CGFloat {
        guard top + height > pageSize.height - Self.margin else { return top }
        context.beginPage()
        return Self.margin
    }

    private func header() -> CGFloat {
        let textWidth = width - Self.codeSide - 12
        var top = Self.margin
        top += draw(content.title, at: CGPoint(x: Self.margin, y: top), width: textWidth, font: font(17, bold: true))
        top += 6
        let column = textWidth / 3
        for (index, fact) in content.facts.enumerated() {
            let origin = CGPoint(x: Self.margin + CGFloat(index % 3) * column, y: top + CGFloat(index / 3) * 32)
            draw(fact.label, at: origin, width: column - 8, font: font(8, bold: true))
            let valueTop = CGPoint(x: origin.x, y: origin.y + 11)
            if let value = fact.value {
                draw(value, at: valueTop, width: column - 8, font: font(10))
            } else {
                stroke(CGRect(x: origin.x, y: origin.y + 25, width: column - 16, height: 0))
            }
        }
        top += CGFloat((content.facts.count + 2) / 3) * 32
        code()
        return top + 8
    }

    private func code() {
        let origin = CGPoint(x: pageSize.width - Self.margin - Self.codeSide, y: Self.margin)
        guard let image = Self.code(content.link) else { return }
        UIGraphicsGetCurrentContext()?.interpolationQuality = .none
        image.draw(in: CGRect(origin: origin, size: CGSize(width: Self.codeSide, height: Self.codeSide)))
        let hint = CGPoint(x: origin.x, y: origin.y + Self.codeSide + 2)
        draw(UiText.text("brew_sheet.qr"), at: hint, width: Self.codeSide, font: font(6))
    }

    /// The QR code of a text, made by Core Image.
    static func code(_ text: String) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 8, y: 8)),
              let image = CIContext().createCGImage(output, from: output.extent)
        else { return nil }
        return UIImage(cgImage: image)
    }

    private func table(from start: CGFloat, context: UIGraphicsPDFRendererContext) -> CGFloat {
        let headings = ["done", "step", "plan", "started", "ended", "actual"].map {
            UiText.text("brew_sheet.\($0)")
        }
        var top = row(headings, top: start, bold: true, box: false)
        let lines: [[String]] = content.rows.map { line in
            let name = line.number.map { "\($0) · \(line.name)" } ?? "   \(line.name)"
            return ["", name, line.plan]
        }
        for cells in lines + Array(repeating: ["", "", ""], count: Self.blankRows) {
            let next = fit(rowHeight(cells), at: top, context: context)
            top = next < top ? row(headings, top: next, bold: true, box: false) : next
            top = row(cells, top: top, bold: false, box: true)
        }
        return top + 10
    }

    private func rowHeight(_ cells: [String]) -> CGFloat {
        let heights = zip(cells, Self.columns).map { text, part in
            height(text, font(9), width: width * part - 6) + 8
        }
        return max(Self.rowHeight, heights.max() ?? Self.rowHeight)
    }

    private func row(_ cells: [String], top: CGFloat, bold: Bool, box: Bool) -> CGFloat {
        let height = rowHeight(cells)
        var left = Self.margin
        for (index, part) in Self.columns.enumerated() {
            let cellWidth = width * part
            stroke(CGRect(x: left, y: top, width: cellWidth, height: height))
            if cells.indices.contains(index), !cells[index].isEmpty {
                let origin = CGPoint(x: left + 3, y: top + 4)
                draw(cells[index], at: origin, width: cellWidth - 6, font: font(bold ? 8 : 9, bold: bold))
            }
            if box, index == 0 {
                stroke(CGRect(x: left + (cellWidth - 11) / 2, y: top + 6, width: 11, height: 11))
            }
            left += cellWidth
        }
        return top + height
    }

    private func measures(from start: CGFloat, context: UIGraphicsPDFRendererContext) -> CGFloat {
        let height: CGFloat = 52
        let column = width / 3
        var top = start
        for (index, measure) in content.measures.enumerated() {
            if index % 3 == 0 {
                top = fit(height, at: index == 0 ? top : top + height, context: context)
            }
            let left = Self.margin + CGFloat(index % 3) * column
            let rect = CGRect(x: left, y: top, width: column - 4, height: height - 4)
            stroke(rect)
            draw(measure, at: CGPoint(x: rect.minX + 4, y: rect.minY + 3), width: rect.width - 8, font: font(8))
        }
        return content.measures.isEmpty ? top : top + height + 4
    }

    private func footer(from start: CGFloat, context: UIGraphicsPDFRendererContext) {
        var top = fit(CGFloat(content.footer.count) * 14, at: start, context: context)
        for line in content.footer {
            top += draw(line, at: CGPoint(x: Self.margin, y: top), width: width, font: font(8)) + 2
        }
    }
}
