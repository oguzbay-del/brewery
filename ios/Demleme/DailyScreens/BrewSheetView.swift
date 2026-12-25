import PDFKit
import SwiftUI
import UIKit

/// The finished PDF and its file for the share sheet.
struct BrewSheetDocument: Equatable, Sendable {
    let data: Data
    let file: URL

    static func make(_ content: BrewSheetContent, batchID: String) throws -> BrewSheetDocument {
        let data = BrewSheetPDF(content: content, pageSize: BrewSheetPDF.pageSize()).data()
        let file = FileManager.default.temporaryDirectory.appendingPathComponent("brew-sheet-\(batchID).pdf")
        try data.write(to: file, options: .atomic)
        return BrewSheetDocument(data: data, file: file)
    }
}

/// E05: the brew sheet of a batch. It prints with AirPrint and shares as a PDF.
struct BrewSheetView: View {
    let service: LiveBrewSheetService
    let batchID: String

    @Environment(\.dismiss) private var dismiss
    @State private var load: DailyLoad<BrewSheetDocument> = .loading
    @State private var anchor = UIView()

    var body: some View {
        DailyLoadView(load: load, retry: { Task { await reload() } }, content: { PDFPreview(data: $0.data) })
            .background(PrintAnchor(view: anchor))
            .navigationTitle(UiText.text("brew_sheet.title"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { toolbar }
            .task { await reload() }
            .accessibilityIdentifier("e05.sheet")
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItem(placement: .cancellationAction) {
            Button(UiText.text("brew_sheet.close")) { dismiss() }
        }
        if case let .ready(document) = load {
            ToolbarItem(placement: .topBarTrailing) {
                ShareLink(item: document.file) {
                    Label(UiText.text("brew_sheet.share"), systemImage: "square.and.arrow.up")
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    printSheet(document)
                } label: {
                    Label(UiText.text("brew_sheet.print_ios"), systemImage: "printer")
                }
                .accessibilityIdentifier("e05.sheet.print")
            }
        }
    }

    private func printSheet(_ document: BrewSheetDocument) {
        let controller = UIPrintInteractionController.shared
        controller.printingItem = document.data
        // The iPad shows the print panel as a popover below the toolbar button.
        let corner = CGRect(x: anchor.bounds.maxX - 44, y: anchor.bounds.minY, width: 44, height: 1)
        controller.present(from: corner, in: anchor, animated: true, completionHandler: nil)
    }

    private func reload() async {
        load = .loading
        do {
            let content = try await service.content(batchID: batchID)
            load = .ready(try BrewSheetDocument.make(content, batchID: batchID))
        } catch is CancellationError {
            return
        } catch {
            load = .failure(error)
        }
    }
}

private struct PrintAnchor: UIViewRepresentable {
    let view: UIView

    func makeUIView(context _: Context) -> UIView { view }

    func updateUIView(_: UIView, context _: Context) {}
}

private struct PDFPreview: UIViewRepresentable {
    let data: Data

    func makeUIView(context _: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.document = PDFDocument(data: data)
        return view
    }

    func updateUIView(_: PDFView, context _: Context) {}
}
