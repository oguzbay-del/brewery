import SwiftUI

extension IPadRouteDestination {
    /// The record screens of the production section (E22, E43–E45, E49, E50, E56).
    @ViewBuilder
    func recordScreen(_ live: AppLive) -> some View {
        let api = live.api
        let workspace = live.workspace
        switch route {
        case .deviations:
            QualityDeviationListView(service: LiveQualityDeviationService(api: api, workspace: workspace))
        case .labelInfo:
            LabelInformationScreen(
                key: .e44,
                service: LiveScanResolveService(api: api, workspace: workspace)
            )
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    NavigationLink(RecordText.text("label_sheet.title")) {
                        LabelSheetView(service: LiveLabelSheetService(api: api, workspace: workspace))
                    }
                    .accessibilityIdentifier("e44.sheet.open")
                }
            }
        case .cipPackaging:
            IPadE22CipPackagingView(service: LiveIPadE22CipPackagingService(api: api, workspace: workspace))
        case .todayLayout:
            IPadE56Route(api: api, workspace: workspace)
        case .tankRound:
            DailyTankRoundScreen(service: LiveDailyTankRoundService(api: api, workspace: workspace))
        case .lotTrace:
            LotTraceabilityScreen(service: LiveLotTraceabilityService(api: api, workspace: workspace))
        default:
            TankListView(
                service: LiveTankDetailService(api: api, workspace: workspace),
                creator: LiveVesselCreateService(api: api, workspace: workspace),
                editor: .vessels(api: api, workspace: workspace)
            )
        }
    }
}
