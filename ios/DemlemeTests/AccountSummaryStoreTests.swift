@testable import Demleme
import Foundation
import Testing

@MainActor
struct AccountSummaryStoreTests {
    @Test func accountSummaryRunProvidesReadySummary() async {
        let store = ProductScreenStore<AccountSummary>()
        let summary = AccountSummary(
            displayName: "Ada",
            workspaceName: "Home",
            mode: "home",
            region: "us",
            signInMethods: ["apple"],
            passkeyCount: 1
        )
        await store.run { summary }
        #expect(store.phase == .ready(summary))
    }
}
