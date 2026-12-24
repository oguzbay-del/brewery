import SwiftUI
import UIKit

@main
struct DemlemeApp: App {
    @State private var store: ModulesStore
    @State private var scanStore: ScanStore
    @State private var batchStore: BatchScanStore
    private let live: AppLive?

    init() {
        let services = DemlemeApp.makeServices()
        _store = State(initialValue: ModulesStore(service: services.modules))
        _scanStore = State(initialValue: ScanStore(service: services.scan, live: services.live))
        _batchStore = State(initialValue: BatchScanStore(service: services.scan))
        live = services.live
    }

    var body: some Scene {
        WindowGroup {
            #if DEBUG
            if let screen = UITestScreen.current {
                UITestScreenHost(screen: screen)
            } else if ProcessInfo.processInfo.arguments.contains("-IPadE01E10") {
                IPadE01E10View(service: IPadE01E10UITestFixtureService())
            } else if ProcessInfo.processInfo.arguments.contains("-KitGallery") {
                KitGallery()
            } else if ProcessInfo.processInfo.arguments.contains("-PhoneDeliveryPreview") {
                PhoneDeliveryPreview()
            } else {
                ContentView(store: store, scanStore: scanStore, batchStore: batchStore, live: live)
            }
            #else
            ContentView(store: store, scanStore: scanStore, batchStore: batchStore, live: live)
            #endif
        }
    }

    #if DEBUG
    /// `GRISTORA_UITEST_LIVE=offline`: live objects for a server that does not answer. A UI
    /// test can then open the real links, sheets and pushed screens with fixture modules.
    private static func offlineLive(_ environment: [String: String]) -> AppLive? {
        guard environment["GRISTORA_UITEST_LIVE"] == "offline",
              let api = try? APIClient(infoDictionary: [APIConfiguration.baseURLKey: "http://127.0.0.1:9"])
        else { return nil }
        return AppLive(api: api, workspace: WorkspaceResolver(api: api))
    }
    #endif

    /// The modules and scan services, and the live API objects for the other screens.
    /// UI test fixtures and a missing API configuration give no live objects.
    @MainActor
    private static func makeServices() -> AppServices {
        #if DEBUG
        let environment = ProcessInfo.processInfo.environment
        if let spec = environment["GRISTORA_UITEST_MODULES"] {
            let granted = environment["GRISTORA_UITEST_PERMISSIONS"] ?? "container.status,container.manage,field.view"
            let permissions = Set(granted.split(separator: ",").map(String.init))
            return AppServices(
                modules: FixtureModulesService(spec: spec),
                scan: FixtureScanService(granted: permissions),
                live: offlineLive(environment)
            )
        }
        #endif
        do {
            let api = try APIClient()
            // A member of more than one workspace works in the workspace of the shared device.
            let workspace = WorkspaceResolver(api: api) {
                KeychainSharedDeviceIdentityStore.shared.identity()?.workspaceID
            }
            // Before the first request: a shared iPad starts locked, without a user session (E40).
            let isPad = UIDevice.current.userInterfaceIdiom == .pad
            let sharedDevice = isPad ? SharedDeviceMode.live(api: api) : nil
            let live = AppLive(api: api, workspace: workspace, sharedDevice: sharedDevice)
            // App Store transactions can arrive at any time, so the listener starts with the app.
            Task { await live.subscriptionSync.start() }
            return AppServices(
                modules: LiveModulesService(api: api, workspace: workspace),
                scan: LiveScanService(api: api, workspace: workspace),
                live: live
            )
        } catch {
            return AppServices(
                modules: UnavailableModulesService(error: error),
                scan: UnavailableScanService(error: error),
                live: nil
            )
        }
    }
}
