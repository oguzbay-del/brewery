@testable import Demleme
import Testing

@MainActor
struct FieldNavigationTests {
    @Test func fieldViewRequiresExplicitPermission() async {
        let store = ScanStore(service: FixtureScanService(granted: ["field.view"]))
        #expect(!store.canViewField)
        await store.loadPermissions()
        #expect(store.canViewField)
        #expect(!store.canBatch)
    }

    @Test func containerPermissionsDoNotGrantFieldView() async {
        let store = ScanStore(service: FixtureScanService(granted: ["container.status", "container.manage"]))
        await store.loadPermissions()
        #expect(!store.canViewField)
        #expect(store.canBatch)
    }
}
