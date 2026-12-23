import SwiftUI

@main
struct DemlemeApp: App {
    @State private var store: ModulesStore
    @State private var scanStore: ScanStore
    @State private var batchStore: BatchScanStore
    private let live: AppLive?

    init() {
        let services = DemlemeApp.makeServices()
        _store = State(initialValue: ModulesStore(service: services.modules))
        _scanStore = State(initialValue: ScanStore(service: services.scan))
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

    /// The modules and scan services, and the live API objects for the other screens.
    /// UI test fixtures and a missing API configuration give no live objects.
    private static func makeServices() -> AppServices {
        #if DEBUG
        let environment = ProcessInfo.processInfo.environment
        if let spec = environment["GRISTORA_UITEST_MODULES"] {
            let granted = environment["GRISTORA_UITEST_PERMISSIONS"] ?? "container.status,container.manage,field.view"
            let permissions = Set(granted.split(separator: ",").map(String.init))
            return AppServices(
                modules: FixtureModulesService(spec: spec),
                scan: FixtureScanService(granted: permissions),
                live: nil
            )
        }
        #endif
        do {
            let api = try APIClient()
            let workspace = WorkspaceResolver(api: api)
            return AppServices(
                modules: LiveModulesService(api: api, workspace: workspace),
                scan: LiveScanService(api: api, workspace: workspace),
                live: AppLive(api: api, workspace: workspace)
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
