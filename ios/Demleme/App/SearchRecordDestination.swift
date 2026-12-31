import SwiftUI

/// The record behind one search result (E36). The search screen pushes it in its own stack,
/// on the iPad and on the iPhone, so no destination here makes a `NavigationStack`.
struct SearchRecordDestination: View {
    let target: SearchRecordTarget
    let live: AppLive
    let isPad: Bool

    var body: some View {
        switch target {
        case .recipe(let id):
            RecipeDetailView(
                service: LiveRecipeEditorService(api: live.api, workspace: live.workspace),
                recipeID: id,
                isPad: isPad,
                live: live
            )
        case .batch(let id):
            BrewDayEntry(live: live, batchID: id) { batchSummary(id) }
                .modifier(BatchDailyLinks(live: live, batchID: id, isPad: isPad))
        case .inventory:
            StockShoppingView(live: live)
        }
    }

    /// The same batch summary as a row of the batch list (`RecipeBatchRoute`).
    @ViewBuilder
    private func batchSummary(_ batchID: String) -> some View {
        let service = LiveIPadE15BatchSummaryService(api: live.api, workspace: live.workspace)
        if isPad {
            IPadE15BatchSummaryView(
                service: service,
                batchID: batchID,
                placement: LiveTankPlacementService(api: live.api, workspace: live.workspace),
                followUp: IPadE15FollowUp(
                    service: LiveIPadE15FollowUpService(api: live.api, workspace: live.workspace),
                    batchStart: LiveBatchStartService(api: live.api, workspace: live.workspace)
                )
            )
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { qualityLink(batchID) }
            }
        } else {
            PhoneLiveCompactDestination(
                screen: .e15,
                loader: LivePhoneE15Loader(service: service, batchID: batchID),
                calibration: PhoneCalibrationSource(
                    batchID: batchID,
                    service: LiveCalibrationSuggestionService(api: live.api, workspace: live.workspace)
                )
            )
        }
    }

    /// E21. The server checks the permission, so the role does not hide the link.
    private func qualityLink(_ batchID: String) -> some View {
        NavigationLink {
            IPadE21QualityView(
                batchID: batchID,
                service: LiveIPadE21QualityService(api: live.api, workspace: live.workspace),
                specService: LiveIPadE21SpecService(api: live.api, workspace: live.workspace)
            )
        } label: {
            Label(RecipeBatchRouteText.quality(), systemImage: "checkmark.seal")
        }
        .accessibilityIdentifier(RecipeBatchRoute.qualityLinkID)
    }
}
