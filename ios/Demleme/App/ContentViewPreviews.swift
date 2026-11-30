import SwiftUI

#if DEBUG
#Preview("App modules on") {
    ContentView(
        store: ModulesStore(service: FixtureModulesService(spec: "core:on,production:on,quality:on")),
        scanStore: ScanStore(service: FixtureScanService(granted: [])),
        batchStore: BatchScanStore(service: FixtureScanService(granted: []))
    )
    .background(DemlemeColor.bg)
    .padding(DemlemeMetric.space4)
}

#Preview("App production off") {
    ContentView(
        store: ModulesStore(service: FixtureModulesService(spec: "core:on,production:off,quality:on")),
        scanStore: ScanStore(service: FixtureScanService(granted: [])),
        batchStore: BatchScanStore(service: FixtureScanService(granted: []))
    )
    .background(DemlemeColor.bg)
}

#Preview("App core read only") {
    ContentView(
        store: ModulesStore(service: FixtureModulesService(spec: "core:ro,production:on,quality:on")),
        scanStore: ScanStore(service: FixtureScanService(granted: [])),
        batchStore: BatchScanStore(service: FixtureScanService(granted: []))
    )
    .background(DemlemeColor.bg)
}

#Preview("App modules off") {
    ContentView(
        store: ModulesStore(
            service: FixtureModulesService(
                spec: "core:off,production:off,quality:off,recipes:off,batches:off"
            )
        ),
        scanStore: ScanStore(service: FixtureScanService(granted: [])),
        batchStore: BatchScanStore(service: FixtureScanService(granted: []))
    )
    .background(DemlemeColor.bg)
}

#Preview("App dark mode") {
    ContentView(
        store: ModulesStore(service: FixtureModulesService(spec: "core:on,production:on,quality:on")),
        scanStore: ScanStore(service: FixtureScanService(granted: [])),
        batchStore: BatchScanStore(service: FixtureScanService(granted: []))
    )
    .preferredColorScheme(.dark)
    .background(DemlemeColor.bg)
}

#Preview("App accessibility 3") {
    ContentView(
        store: ModulesStore(service: FixtureModulesService(spec: "core:on,production:on,quality:on")),
        scanStore: ScanStore(service: FixtureScanService(granted: [])),
        batchStore: BatchScanStore(service: FixtureScanService(granted: []))
    )
    .environment(\.dynamicTypeSize, .accessibility3)
    .accessibilityLabel(UiText.text("shell.app_name"))
    .background(DemlemeColor.bg)
}
#endif
