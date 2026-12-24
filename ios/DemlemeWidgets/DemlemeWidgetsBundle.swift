import SwiftUI
import WidgetKit

/// Widget extension of GRISTORA. It shows the brew-day Live Activity and the scan control.
@main
struct DemlemeWidgetsBundle: WidgetBundle {
    var body: some Widget {
        BrewDayLiveActivityWidget()
        ScanControlWidget()
    }
}
