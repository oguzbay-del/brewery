import SwiftUI

/// The daily screens that open from a batch detail.
enum BatchDailyLink: String, Identifiable, CaseIterable, Sendable {
    case paper
    case fermentation
    case tasting
    case files

    var id: String { rawValue }

    var title: String {
        switch self {
        case .paper: UiText.text("paper_transfer.title")
        case .fermentation: UiText.text("fermentation.title")
        case .tasting: UiText.text("daily.tasting_title")
        case .files: RecordText.text("batch_files.photos_title")
        }
    }

    var systemImage: String {
        switch self {
        case .paper: "doc.text.viewfinder"
        case .fermentation: "chart.xyaxis.line"
        case .tasting: "text.bubble"
        case .files: "photo.on.rectangle"
        }
    }
}

/// A toolbar menu of the batch detail (iPad and iPhone). Without `AppLive` it adds nothing.
struct BatchDailyLinks: ViewModifier {
    let live: AppLive?
    let batchID: String
    let isPad: Bool

    @State private var selected: BatchDailyLink?

    init(live: AppLive?, batchID: String, isPad: Bool) {
        self.live = live
        self.batchID = batchID
        self.isPad = isPad
    }

    /// The iPad summary (E15) has the tasting note on its own screen.
    static func links(isPad: Bool) -> [BatchDailyLink] {
        isPad ? [.paper, .fermentation, .files] : [.paper, .fermentation, .tasting, .files]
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
        case .tasting:
            TastingNoteView(live: live, batchID: batchID)
        case .files:
            BatchFilesView(
                service: LiveBatchFilesService(api: live.api, workspace: live.workspace),
                batchID: batchID
            )
        }
    }
}
