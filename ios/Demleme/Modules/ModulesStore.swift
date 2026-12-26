import Foundation
import Observation

/// Loading state of the module list.
enum ModulesPhase: Sendable, Equatable {
    case idle
    case loading
    case ready([ModuleSnapshot])
    case noWorkspace
    case signInRequired
    case notMember
    case failed(requestID: String?)
}

/// Problem the API returned for a write (403 `module_disabled` or `entitlement_required`).
enum ModuleNotice: Sendable, Equatable {
    case disabled
    case readOnly
}

/// Holds the module state for the screens. It holds no business rule: the server decides.
@MainActor
@Observable
final class ModulesStore {
    private(set) var phase: ModulesPhase = .idle
    private(set) var notice: ModuleNotice?

    @ObservationIgnored private let service: any ModulesService
    /// Number of the latest load. A late answer of an older load is ignored.
    @ObservationIgnored private var latestLoad = 0

    init(service: any ModulesService) {
        self.service = service
    }

    func load() async {
        await load(retriesUnauthorized: true)
    }

    /// A 401 can be the answer to a token that was replaced while the request ran. One more
    /// read with the saved token decides; a closed session answers 401 again.
    private func load(retriesUnauthorized: Bool) async {
        latestLoad += 1
        let current = latestLoad
        phase = .loading
        do {
            let modules = try await service.loadModules()
            guard current == latestLoad else { return }
            if let modules {
                phase = .ready(modules)
            } else {
                phase = .noWorkspace
            }
        } catch {
            guard current == latestLoad else { return }
            guard let apiError = APIError.unwrap(error) else {
                phase = .failed(requestID: nil)
                return
            }
            switch apiError.status {
            case 401 where retriesUnauthorized: await load(retriesUnauthorized: false)
            case 401: phase = .signInRequired
            case 404: phase = .notMember
            default: phase = .failed(requestID: apiError.requestId)
            }
        }
    }

    /// Forgets the state of the user that signed out. A load that still runs is ignored.
    func signedOut() {
        latestLoad += 1
        phase = .signInRequired
        notice = nil
    }

    /// Access state of a module id. `nil` means the screen needs no module.
    func access(for moduleID: String?) -> ModuleAccess {
        guard let moduleID else { return .on }
        switch phase {
        case .idle, .loading: return .loading
        case let .ready(modules): return ModuleAccess.resolve(moduleID, in: modules)
        case .noWorkspace, .signInRequired, .notMember, .failed: return .unknown
        }
    }

    /// Call this with the error of a failed write; a module problem becomes a notice.
    func noteWriteError(_ error: any Error) {
        switch APIError.unwrap(error)?.code {
        case "module_disabled": notice = .disabled
        case "entitlement_required": notice = .readOnly
        default: break
        }
    }

    func dismissNotice() {
        notice = nil
    }
}
