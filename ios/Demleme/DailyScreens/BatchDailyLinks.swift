import SwiftUI

/// The daily screens that open from a batch detail.
enum BatchDailyLink: String, Identifiable, CaseIterable, Sendable {
    case paper
    case fermentation

    var id: String { rawValue }

    var title: String {
        switch self {
        case .paper: UiText.text("paper_transfer.title")
        case .fermentation: UiText.text("fermentation.title")
        }
    }

    var systemImage: String {
        switch self {
        case .paper: "doc.text.viewfinder"
        case .fermentation: "chart.xyaxis.line"
        }
    }
}

/// A toolbar menu of the batch detail (iPad and iPhone). Without `AppLive` it adds nothing.
struct BatchDailyLinks: ViewModifier {
    let live: AppLive?
    let batchID: String
    let isPad: Bool

    @State private var selected: BatchDailyLink?

    static func links(isPad _: Bool) -> [BatchDailyLink] {
        [.paper, .fermentation]
    }

    func body(content: Content) -> some View {
        content
            .toolbar {
                if live != nil {
                    ToolbarItem(placement: .topBarTrailing) { menu }
                }
            }
            .navigationDestination(item: $selected) { link in
                if let live {
                    destination(link, live: live)
                }
            }
    }

    private var menu: some View {
        Menu {
            ForEach(Self.links(isPad: isPad)) { link in
                Button {
                    selected = link
                } label: {
                    Label(link.title, systemImage: link.systemImage)
                }
                .accessibilityIdentifier("batch.daily.\(link.rawValue)")
            }
        } label: {
            Label(UiText.text("daily.batch_actions"), systemImage: "ellipsis.circle")
        }
        .accessibilityIdentifier("batch.daily.menu")
    }

    @ViewBuilder
    private func destination(_ link: BatchDailyLink, live: AppLive) -> some View {
        switch link {
        case .paper:
            PaperTransferView(live: live, batchID: batchID, allowsTransfer: isPad)
        case .fermentation:
            FermentationReadingsView(live: live, batchID: batchID, allowsEntry: isPad)
        }
    }
}
