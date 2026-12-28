@testable import Demleme
import SwiftUI
import UIKit
import XCTest

/// Opens each iPad sidebar screen against a server that does not answer. A screen that cannot
/// build its body, for example after a force unwrap of a missing text, stops the test run here.
/// It runs with the unit tests on each pull request, because the iPad UI tests start by hand.
@MainActor
final class IPadRouteSmokeTests: XCTestCase {
    func testEverySidebarScreenOpens() async throws {
        let api = try APIClient(infoDictionary: [APIConfiguration.baseURLKey: "http://127.0.0.1:9"])
        let live = AppLive(api: api, workspace: WorkspaceResolver(api: api))
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 1024, height: 1366))
        defer { window.isHidden = true }

        for route in IPadRoute.allCases {
            XCTContext.runActivity(named: route.rawValue) { _ in
                XCTAssertFalse(route.title(locale: .tr).isEmpty, route.rawValue)
                XCTAssertFalse(route.title(locale: .en).isEmpty, route.rawValue)
                window.rootViewController = UIHostingController(
                    rootView: IPadRouteDestination(route: route, live: live)
                )
                window.makeKeyAndVisible()
                window.layoutIfNeeded()
            }
            // The load task of the screen runs and the screen shows its error state.
            try await Task.sleep(for: .milliseconds(300))
            window.layoutIfNeeded()
        }
    }
}
