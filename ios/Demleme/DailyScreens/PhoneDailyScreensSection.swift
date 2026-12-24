import SwiftUI

/// The rows of the iPhone "More" list for the stock and shopping screen (E07) and the production
/// board (E09). The board is in İşletme mode only; the server checks the permission.
struct PhoneDailyScreensSection: View {
    let live: AppLive

    @State private var showsBoard = false

    init(live: AppLive) {
        self.live = live
    }

    var body: some View {
        Section {
            NavigationLink {
                StockShoppingView(live: live)
            } label: {
                Label(UiText.text("daily.stock_title"), systemImage: "shippingbox")
            }
            .accessibilityIdentifier("phone.more.e07")
            if showsBoard {
                NavigationLink {
                    IPadE55Route(api: live.api, workspace: live.workspace)
                        .navigationTitle(UiText.text("production_board.title"))
                } label: {
                    Label(UiText.text("production_board.title"), systemImage: "chart.bar")
                }
                .accessibilityIdentifier("phone.more.e09")
            }
        }
        .task {
            let mode = (try? await live.workspace.context())?.mode
            showsBoard = Self.showsBoard(mode: mode)
        }
    }

    nonisolated static func showsBoard(mode: String?) -> Bool {
        PhoneE01E11Key.e09.scope(in: mode == "business" ? .business : .home) != .unavailable
    }
}
