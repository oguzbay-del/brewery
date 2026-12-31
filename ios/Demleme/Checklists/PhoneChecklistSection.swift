import SwiftUI

/// Checklist filling on the iPhone (E89). Templates stay on the iPad and the web.
struct PhoneChecklistSection: View {
    let live: AppLive

    var body: some View {
        Section(ChecklistText.text("section")) {
            NavigationLink {
                ChecklistFillView(service: LiveChecklistFillService(api: live.api, workspace: live.workspace)) {
                    (try? await live.workspace.context())?.permissions ?? []
                }
            } label: {
                Label(ChecklistText.text("title_fill"), systemImage: "checklist.checked")
            }
            .accessibilityIdentifier("phone.more.e89")
        }
    }
}
