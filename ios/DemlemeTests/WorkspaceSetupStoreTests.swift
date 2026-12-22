@testable import Demleme
import Foundation
import Testing

/// Records the create input and answers with a fixed result.
private final class FakeWorkspaceSetupService: WorkspaceSetupService, @unchecked Sendable {
    var received: [WorkspaceCreateInput] = []
    var error: (any Error)?

    func create(_ input: WorkspaceCreateInput) async throws -> WorkspaceContext {
        received.append(input)
        if let error { throw error }
        return WorkspaceContext(id: "ws-1", permissions: ["recipe.edit"], mode: input.mode.rawValue)
    }
}

@MainActor
struct WorkspaceSetupStoreTests {
    @Test("Device region and time zone give the defaults")
    func defaultsFromDevice() {
        let store = WorkspaceSetupStore(
            service: FakeWorkspaceSetupService(),
            deviceRegion: "gb",
            deviceTimeZone: "Europe/London"
        )
        #expect(store.country == "GB")
        #expect(store.region == .uk)
        #expect(store.timeZone == "Europe/London")
        #expect(store.mode == .home)
    }

    @Test("A device region that is not two letters gives US")
    func unknownRegion() {
        let store = WorkspaceSetupStore(service: FakeWorkspaceSetupService(), deviceRegion: "001")
        #expect(store.country == "US")
        #expect(store.region == .us)
    }

    @Test("An empty or too long name cannot be sent")
    func nameRequired() {
        let store = WorkspaceSetupStore(service: FakeWorkspaceSetupService(), deviceRegion: "US")
        #expect(!store.canSubmit)
        store.name = "   "
        #expect(!store.canSubmit)
        store.name = String(repeating: "a", count: WorkspaceSetupStore.maxNameLength + 1)
        #expect(!store.canSubmit)
        store.name = "Home brewery"
        #expect(store.canSubmit)
    }

    @Test("Submit sends the trimmed values and keeps the new workspace")
    func submitSendsInput() async {
        let service = FakeWorkspaceSetupService()
        let store = WorkspaceSetupStore(service: service, deviceRegion: "US", deviceTimeZone: "America/New_York")
        store.name = "  Garage Ales  "
        store.mode = .business
        await store.submit()
        #expect(
            service.received == [
                WorkspaceCreateInput(
                    name: "Garage Ales",
                    mode: .business,
                    region: .us,
                    country: "US",
                    timeZone: "America/New_York"
                ),
            ]
        )
        guard case let .created(context) = store.phase else {
            Issue.record("expected created, got \(store.phase)")
            return
        }
        #expect(context.id == "ws-1")
        #expect(context.mode == "business")
    }

    @Test("A 422 answer shows the invalid state")
    func validationError() async {
        let service = FakeWorkspaceSetupService()
        service.error = APIError.problem(code: "validation_failed", status: 422, requestId: nil, title: nil)
        let store = WorkspaceSetupStore(service: service, deviceRegion: "US")
        store.name = "Brewery"
        await store.submit()
        #expect(store.phase == .invalid)
        store.edit()
        #expect(store.phase == .editing)
    }

    @Test("Another error keeps its problem code")
    func otherError() async {
        let service = FakeWorkspaceSetupService()
        service.error = APIError.problem(code: "conflict", status: 409, requestId: nil, title: nil)
        let store = WorkspaceSetupStore(service: service, deviceRegion: "US")
        store.name = "Brewery"
        await store.submit()
        #expect(store.phase == .failed(code: "conflict"))
    }
}
