import SwiftUI

/// The working views of the E01-E10 panes. Without `AppLive` the panes show the read summary only.
enum IPadE01E10Features {
    /// Panes that the working views complete, so the gap note does not apply.
    static let handledScreens: Set<IPadScreenKey> = [.e01, .e03, .e05, .e06, .e07, .e09]
    /// Panes where the working view replaces the record summary.
    static let replacedOverviews: Set<IPadScreenKey> = [.e05, .e07, .e09]
    /// Panes where the working view replaces the record detail.
    static let replacedDetails: Set<IPadScreenKey> = [.e03, .e06]
}

/// The working view of one pane. `recordID` is the open record of a detail.
struct IPadE01E10FeaturePane: View {
    let live: AppLive
    let screen: IPadScreenKey
    var recordID: String?

    var body: some View {
        if screen == .e05 {
            PaperBatchPickerView(live: live)
        } else if screen == .e07 {
            NavigationStack { StockShoppingView(live: live) }
        } else if screen == .e09 {
            IPadE55Route(api: live.api, workspace: live.workspace, copy: .productionBoard)
        } else if screen == .e03, let recordID {
            BoilProgramView(
                service: LiveBoilProgramService(api: live.api, workspace: live.workspace),
                source: .recipe(recordID)
            )
            .id(recordID)
        } else if screen == .e06, let recordID {
            FermentationReadingsView(live: live, batchID: recordID, allowsEntry: true)
                .id(recordID)
        }
    }
}
