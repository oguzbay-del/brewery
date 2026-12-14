import Foundation
import Observation

enum ProductScreenPhase<Value: Equatable>: Equatable {
    case idle
    case loading
    case ready(Value)
    case signInRequired
    case permissionDenied
    case notFound
    case unavailable
    case failed(requestID: String?)
}

@MainActor
@Observable
final class ProductScreenStore<Value: Equatable & Sendable> {
    private(set) var phase: ProductScreenPhase<Value>

    /// Create a store. E45 (daily tank round) starts in `.unavailable` because
    /// the tank-tour route is not bound. The store makes no request in that case.
    init(phase: ProductScreenPhase<Value> = .idle) {
        self.phase = phase
    }

    func run(_ operation: @Sendable () async throws -> Value) async {
        phase = .loading
        do {
            phase = .ready(try await operation())
        } catch {
            phase = Self.phase(for: error)
        }
    }

    /// Mark the screen as unavailable because the server endpoint is missing.
    func markUnavailable() {
        phase = .unavailable
    }

    private static func phase(for error: any Error) -> ProductScreenPhase<Value> {
        guard let apiError = APIError.unwrap(error) else {
            return .failed(requestID: nil)
        }
        switch apiError.status {
        case 401: return .signInRequired
        case 403: return .permissionDenied
        case 404: return .notFound
        default: return .failed(requestID: apiError.requestId)
        }
    }
}

extension ProductScreenStore where Value == LotTraceabilityResult {
    /// Compose the two existing reads: lot movements and recall containers.
    /// Do not add a single traceability report request. None exists in the API.
    func runTraceability(service: any LotTraceabilityService, lotID: String) async {
        await run { try await service.trace(lotID: lotID) }
    }
}
