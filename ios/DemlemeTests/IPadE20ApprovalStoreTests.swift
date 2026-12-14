import XCTest

@testable import Demleme

final class IPadE20ApprovalStoreTests: XCTestCase {
    private static let paleAle = IPadE20PendingVersion(
        id: "version-1",
        recipeName: "Pale Ale",
        version: "3",
        status: "in_review",
        updatedAt: "2026-12-06T10:00:00Z"
    )

    private static let stout = IPadE20PendingVersion(
        id: "version-2",
        recipeName: "Stout",
        version: "7",
        status: "approved",
        updatedAt: nil
    )

    @MainActor
    func testLoadShowsThePendingVersions() async {
        let service = FakeApprovalService(versions: [Self.paleAle, Self.stout])
        let store = IPadE20ApprovalStore(service: service)
        await store.load()
        XCTAssertEqual(store.phase, .loaded([Self.paleAle, Self.stout]))
        XCTAssertEqual(service.loadCount, 1)
        XCTAssertNil(store.actionFailure)
    }

    @MainActor
    func testLoadWithoutVersionsIsEmpty() async {
        let store = IPadE20ApprovalStore(service: FakeApprovalService())
        await store.load()
        XCTAssertEqual(store.phase, .empty)
    }

    @MainActor
    func testRouteNotReadyIsAnError() async {
        let service = FakeApprovalService(loadFailure: .routeNotReady)
        let store = IPadE20ApprovalStore(service: service)
        await store.load()
        XCTAssertEqual(store.phase, .failed(.routeNotReady))
    }

    @MainActor
    func testNoWorkspaceIsAnError() async {
        let service = FakeApprovalService(loadFailure: .noWorkspace)
        let store = IPadE20ApprovalStore(service: service)
        await store.load()
        XCTAssertEqual(store.phase, .failed(.noWorkspace))
    }

    @MainActor
    func testApproveReloadsTheBox() async {
        let service = FakeApprovalService(versions: [Self.paleAle])
        let store = IPadE20ApprovalStore(service: service)
        await store.load()
        service.versions = []
        await store.perform(.approve, on: Self.paleAle)
        XCTAssertEqual(service.approved, ["version-1"])
        XCTAssertEqual(service.loadCount, 2)
        XCTAssertEqual(store.phase, .empty)
        XCTAssertNil(store.actionFailure)
        XCTAssertNil(store.busyAction)
        XCTAssertNil(store.busyVersionID)
    }

    @MainActor
    func testActionFailureKeepsTheList() async {
        let service = FakeApprovalService(versions: [Self.paleAle])
        service.actionFailure = .routeNotReady
        let store = IPadE20ApprovalStore(service: service)
        await store.load()
        await store.perform(.release, on: Self.paleAle)
        XCTAssertEqual(store.phase, .loaded([Self.paleAle]))
        XCTAssertEqual(store.actionFailure, .routeNotReady)
        XCTAssertEqual(service.released, [])
        XCTAssertEqual(service.loadCount, 1)
    }

    @MainActor
    func testRejectSendsTheReason() async {
        let service = FakeApprovalService(versions: [Self.paleAle])
        let store = IPadE20ApprovalStore(service: service)
        await store.load()
        await store.reject(Self.paleAle, reason: "  Too bitter ")
        XCTAssertEqual(service.rejected, ["version-1"])
        XCTAssertEqual(service.rejectReasons, ["Too bitter"])
    }

    @MainActor
    func testRejectWithoutReasonSendsNothing() async {
        let service = FakeApprovalService(versions: [Self.paleAle])
        let store = IPadE20ApprovalStore(service: service)
        await store.load()
        await store.reject(Self.paleAle, reason: "   ")
        XCTAssertEqual(service.rejected, [])
        XCTAssertEqual(service.loadCount, 1)
        XCTAssertNil(store.busyAction)
    }

    @MainActor
    func testAllActionsCallTheService() async {
        for action in IPadE20Action.allCases {
            let service = FakeApprovalService(versions: [Self.paleAle])
            let store = IPadE20ApprovalStore(service: service)
            await store.load()
            await store.perform(action, on: Self.paleAle, reason: "Too bitter")
            XCTAssertEqual(service.calls(for: action), ["version-1"], "\(action)")
            XCTAssertNil(store.actionFailure, "\(action)")
        }
    }
}

private final class FakeApprovalService: @unchecked Sendable {
    var versions: [IPadE20PendingVersion]
    var loadFailure: IPadE20ApprovalServiceError?
    var actionFailure: IPadE20ApprovalServiceError?
    private(set) var loadCount = 0
    private(set) var submitted: [String] = []
    private(set) var approved: [String] = []
    private(set) var rejected: [String] = []
    private(set) var rejectReasons: [String] = []
    private(set) var released: [String] = []

    init(
        versions: [IPadE20PendingVersion] = [],
        loadFailure: IPadE20ApprovalServiceError? = nil,
        actionFailure: IPadE20ApprovalServiceError? = nil
    ) {
        self.versions = versions
        self.loadFailure = loadFailure
        self.actionFailure = actionFailure
    }

    func calls(for action: IPadE20Action) -> [String] {
        switch action {
        case .submitReview:
            submitted
        case .approve:
            approved
        case .reject:
            rejected
        case .release:
            released
        }
    }
}

extension FakeApprovalService: IPadE20ApprovalService {
    func pendingVersions() async throws -> [IPadE20PendingVersion] {
        loadCount += 1
        if let loadFailure {
            throw loadFailure
        }
        return versions
    }

    func submitReview(versionID: String) async throws {
        if let actionFailure {
            throw actionFailure
        }
        submitted.append(versionID)
    }

    func approve(versionID: String) async throws {
        if let actionFailure {
            throw actionFailure
        }
        approved.append(versionID)
    }

    func reject(versionID: String, reason: String) async throws {
        if let actionFailure {
            throw actionFailure
        }
        rejected.append(versionID)
        rejectReasons.append(reason)
    }

    func release(versionID: String) async throws {
        if let actionFailure {
            throw actionFailure
        }
        released.append(versionID)
    }
}
