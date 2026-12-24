import SwiftUI

/// The rows of the iPhone "More" list for the stock and shopping screen (E07).
struct PhoneDailyScreensSection: View {
    let live: AppLive

    var body: some View {
        Section {
            NavigationLink {
                StockShoppingView(live: live)
            } label: {
                Label(UiText.text("daily.stock_title"), systemImage: "shippingbox")
            }
            .accessibilityIdentifier("phone.more.e07")
        }
    }
}
