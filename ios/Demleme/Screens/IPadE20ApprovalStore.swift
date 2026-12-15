import Foundation
import Observation

enum IPadE20ApprovalPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case loaded([IPadE20PendingVersion])
    case failed(IPadE20ApprovalFailure)
}

/// A reason to show an error or a permission state. This store adds no navigation state.
enum IPadE20ApprovalFailure: Equatable, Sendable {
    case signInRequired
    case forbidden
    case noWorkspace
    case routeNotReady
    case request

    static func from(_ error: any Error) -> IPadE20ApprovalFailure {
        if let serviceError = error as? IPadE20ApprovalServiceError {
            switch serviceError {
            case .noWorkspace:
                return .noWorkspace
            case .routeNotReady:
                return .routeNotReady
            case .unreadableResponse:
                return .request
            }
        }
        if let apiError = APIError.unwrap(error) {
            switch apiError.status {
            case 401:
                return .signInRequired
            case 403:
                return .forbidden
            case 501, 503:
                return .routeNotReady
            default:
                return .request
            }
        }
        return .request
    }
}

@MainActor
@Observable
final class IPadE20ApprovalStore {
    private(set) var phase: IPadE20ApprovalPhase = .idle
    private(set) var busyAction: IPadE20Action?
    private(set) var busyVersionID: String?
    private(set) var actionFailure: IPadE20ApprovalFailure?

    @ObservationIgnored private let service: any IPadE20ApprovalService
    @ObservationIgnored private var generation = 0

    init(service: any IPadE20ApprovalService) {
        self.service = service
    }

    var isBusy: Bool {
        busyAction != nil
    }

    func isBusy(action: IPadE20Action, version: IPadE20PendingVersion) -> Bool {
        busyAction == action && busyVersionID == version.id
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        actionFailure = nil
        do {
            let versions = try await service.pendingVersions()
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = versions.isEmpty ? .empty : .loaded(versions)
        } catch {
            guard current == generation else { return }
            if error is CancellationError {
                phase = .idle
                return
            }
            phase = .failed(IPadE20ApprovalFailure.from(error))
        }
    }

    func reload() async {
        await load()
    }

    func submitReview(_ version: IPadE20PendingVersion) async {
        await perform(.submitReview, on: version)
    }

    func approve(_ version: IPadE20PendingVersion) async {
        await perform(.approve, on: version)
    }

    func reject(_ version: IPadE20PendingVersion, reason: String) async {
        await perform(.reject, on: version, reason: reason)
    }

    func release(_ version: IPadE20PendingVersion) async {
        await perform(.release, on: version)
    }

    /// Runs one review action. A failure keeps the list and shows a message.
    /// Reject needs a reason. The server requires it, so an empty reason sends no request.
    func perform(_ action: IPadE20Action, on version: IPadE20PendingVersion, reason: String = "") async {
        guard !isBusy else { return }
        let reason = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        if action == .reject, reason.isEmpty { return }
        busyAction = action
        busyVersionID = version.id
        actionFailure = nil
        do {
            try await call(action, versionID: version.id, reason: reason)
        } catch {
            busyAction = nil
            busyVersionID = nil
            if error is CancellationError { return }
            actionFailure = IPadE20ApprovalFailure.from(error)
            return
        }
        busyAction = nil
        busyVersionID = nil
        await load()
    }

    private func call(_ action: IPadE20Action, versionID: String, reason: String) async throws {
        switch action {
        case .submitReview:
            try await service.submitReview(versionID: versionID)
        case .approve:
            try await service.approve(versionID: versionID)
        case .reject:
            try await service.reject(versionID: versionID, reason: reason)
        case .release:
            try await service.release(versionID: versionID)
        }
    }
}
