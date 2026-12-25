@testable import Demleme
import Foundation
import Testing

@MainActor
struct ModeSeparationStoreTests {
    @Test func loadPublishesTheServerValues() async {
        let store = ModeSeparationStore(service: ModeStubService())
        await store.load()
        #expect(store.snapshot == ModeTestData.snapshot(.business, version: 7))
    }

    @Test func loadErrorKeepsTheRequestID() async {
        let store = ModeSeparationStore(service: ModeStubService(loadError: ModeTestData.problem("internal", 500)))
        await store.load()
        guard case let .failed(requestID) = store.phase else {
            Issue.record("expected a failed state")
            return
        }
        #expect(requestID == "req-1")
    }

    @Test func aChangeSendsTheVersionAndPublishesTheAnswer() async {
        let service = ModeStubService()
        let store = ModeSeparationStore(service: service)
        await store.load()
        #expect(await store.change(to: .home))
        #expect(await service.versions == [7])
        #expect(store.snapshot == ModeTestData.snapshot(.home, version: 8))
        #expect(store.changedTo == .home)
        #expect(store.failure == nil)
    }

    @Test func theSecondStepRunsOnceAndTheChangeIsTriedAgain() async {
        let service = ModeStubService(needsStepUp: true)
        let store = ModeSeparationStore(service: service)
        await store.load()
        let changed = await store.change(to: .home) { _ in ModeTestData.answer }
        #expect(changed)
        #expect(await service.versions == [7, 7])
        #expect(store.changedTo == .home)
    }

    @Test func aClosedPasskeySheetChangesNothing() async {
        let service = ModeStubService(needsStepUp: true)
        let store = ModeSeparationStore(service: service)
        await store.load()
        let changed = await store.change(to: .home) { _ in throw CancellationError() }
        #expect(!changed)
        #expect(await service.versions == [7])
        #expect(store.failure == .stepUpRequired)
        #expect(store.snapshot?.mode == .business)
    }

    @Test func aStaleVersionLoadsAgain() async {
        let service = ModeStubService(changeError: ModeTestData.problem("version_mismatch", 412))
        let store = ModeSeparationStore(service: service)
        await store.load()
        #expect(await store.change(to: .home) == false)
        #expect(store.failure == .stale)
        #expect(await service.loads == 2)
        #expect(store.snapshot?.mode == .business)
    }

    @Test func aMemberWithoutThePermissionSendsNothing() async {
        let service = ModeStubService(canChange: false)
        let store = ModeSeparationStore(service: service)
        await store.load()
        #expect(await store.change(to: .home) == false)
        #expect(await service.versions.isEmpty)
    }

    @Test func theRouteIsInSettingsWithoutAModule() {
        let route = IPadRoute.workspaceMode
        #expect(route.screenKeys == "E58")
        #expect(route.section == .workspace)
        #expect(route.moduleID == nil)
    }
}

private enum ModeTestData {
    static let answer = PasskeyAssertionAnswer(
        credentialID: Data(),
        authenticatorData: Data(),
        clientDataJSON: Data(),
        signature: Data(),
        userID: Data()
    )

    static func snapshot(_ mode: WorkspaceMode, version: Int64, canChange: Bool = true) -> WorkspaceModeSnapshot {
        WorkspaceModeSnapshot(mode: mode, otherMembers: 2, sharedDevices: 1, version: version, canChange: canChange)
    }

    static func problem(_ code: String, _ status: Int) -> APIError {
        .problem(code: code, status: status, requestId: "req-1", title: nil)
    }
}

private actor ModeStubService: ModeSeparationService {
    private let loadError: APIError?
    private let changeError: APIError?
    private let canChange: Bool
    private var needsStepUp: Bool
    private(set) var loads = 0
    private(set) var versions: [Int64] = []

    init(
        loadError: APIError? = nil,
        changeError: APIError? = nil,
        needsStepUp: Bool = false,
        canChange: Bool = true
    ) {
        self.loadError = loadError
        self.changeError = changeError
        self.needsStepUp = needsStepUp
        self.canChange = canChange
    }

    func load() async throws -> WorkspaceModeSnapshot {
        loads += 1
        if let loadError { throw loadError }
        return ModeTestData.snapshot(.business, version: 7, canChange: canChange)
    }

    func change(to mode: WorkspaceMode, version: Int64) async throws -> WorkspaceModeSnapshot {
        versions.append(version)
        if let changeError { throw changeError }
        if needsStepUp { throw ModeTestData.problem("step_up_required", 403) }
        return ModeTestData.snapshot(mode, version: version + 1)
    }

    func startStepUp() async throws -> PasskeyCeremony {
        PasskeyCeremony(
            challengeID: "c1",
            relyingPartyID: "app.gristora.test",
            challenge: Data([1]),
            userID: Data(),
            userName: "",
            allowedCredentialIDs: []
        )
    }

    func finishStepUp(challengeID _: String, answer _: PasskeyAssertionAnswer) async throws {
        needsStepUp = false
    }
}
