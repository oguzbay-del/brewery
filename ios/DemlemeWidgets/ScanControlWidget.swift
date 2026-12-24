import AppIntents
import SwiftUI
import WidgetKit

/// Control Center, Lock Screen and Action button control that opens the scan screen (#391).
/// It shows no data of the user, so it needs no App Group and no new entitlement.
struct ScanControlWidget: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "app.demleme.Demleme.Widgets.scan") {
            ControlWidgetButton(action: OpenScanIntent()) {
                Label("shortcut.scan_title", systemImage: "qrcode.viewfinder")
            }
        }
        .displayName("shortcut.scan_title")
        .description("shortcut.scan_description")
    }
}
