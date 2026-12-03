import Foundation
import Observation

/// State of the "Connected apps" screen (ADR-0015 §3.6, §7).
@MainActor
@Observable
final class ConnectedAppsStore {
    /// Phases the screen moves through. `failed` carries the API request id when the server
    /// sent one (see ADR-0008 §3 for the `ProblemDetails` body).
    enum Phase: Equatable {
        case idle
        case loading
        case ready([ConnectedApp])
        case empty
        case failed(requestID: String?)
    }

    private let service: ConnectedAppsService
    private(set) var phase: Phase
    private(set) var revokingIDs: Set<UUID> = []
    private(set) var notice: String?

    init(service: ConnectedAppsService, initialPhase: Phase = .idle) {
        self.service = service
        self.phase = initialPhase
    }

    func load() async {
        notice = nil
        phase = .loading
        do {
            let apps = try await service.list()
            if apps.isEmpty {
                phase = .empty
            } else {
                phase = .ready(apps)
            }
        } catch {
            phase = .failed(requestID: Self.requestID(from: error))
        }
    }

    /// Removes one app. The row stays in the list until the server returns success; a failure
    /// keeps the row and sets `notice`. A second tap for the same grant is ignored while the
    /// first call is in flight.
    func revoke(grantID: UUID) async {
        guard !revokingIDs.contains(grantID) else { return }
        guard case let .ready(snapshot) = phase else { return }
        revokingIDs.insert(grantID)
        notice = nil
        do {
            try await service.revoke(grantID: grantID)
            let remaining = snapshot.filter { $0.id != grantID }
            if remaining.isEmpty {
                phase = .empty
            } else {
                phase = .ready(remaining)
            }
        } catch {
            notice = UiText.text(
                "connected_apps.error_revoke",
                fallback: "Could not remove the app. Try again."
            )
        }
        revokingIDs.remove(grantID)
    }

    /// Removes every connection. Callers are expected to have asked for the second
    /// confirmation before invoking this.
    func clearAll() async {
        guard case .ready = phase else { return }
        notice = nil
        do {
            try await service.clearAll()
            phase = .empty
        } catch {
            notice = UiText.text(
                "connected_apps.error_clear",
                fallback: "Could not remove all connections. Try again."
            )
        }
    }

    private static func requestID(from error: any Error) -> String? {
        if case let APIError.problem(_, _, requestID, _) = error {
            return requestID
        }
        return nil
    }
}
