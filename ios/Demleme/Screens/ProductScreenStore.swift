import Foundation
import Observation
import OpenAPIRuntime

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

/// The cause of a `.failed` phase. The phase stays the same for every failure
/// because the shared screen views switch on it. This value lets a screen show
/// a specific message for a validation error or an offline error.
enum ProductScreenFailureKind: Equatable, Sendable {
    case validation
    case offline
    case other
}

@MainActor
@Observable
final class ProductScreenStore<Value: Equatable & Sendable> {
    private(set) var phase: ProductScreenPhase<Value>
    private(set) var failureKind: ProductScreenFailureKind?

    /// Create a store. E45 (daily tank round) starts in `.unavailable` because
    /// the tank-tour route is not bound. The store makes no request in that case.
    init(phase: ProductScreenPhase<Value> = .idle) {
        self.phase = phase
    }

    func run(_ operation: @Sendable () async throws -> Value) async {
        phase = .loading
        failureKind = nil
        do {
            phase = .ready(try await operation())
        } catch {
            let outcome = Self.failure(for: error)
            phase = outcome.phase
            failureKind = outcome.kind
        }
    }

    /// Mark the screen as unavailable because the server endpoint is missing.
    func markUnavailable() {
        phase = .unavailable
        failureKind = nil
    }

    private static func failure(
        for error: any Error
    ) -> (phase: ProductScreenPhase<Value>, kind: ProductScreenFailureKind?) {
        if isOffline(error) {
            return (.failed(requestID: nil), .offline)
        }
        guard let apiError = APIError.unwrap(error) else {
            return (.failed(requestID: nil), .other)
        }
        switch apiError.status {
        case 401:
            return (.signInRequired, nil)
        case 403:
            return (.permissionDenied, nil)
        case 404:
            return (.notFound, nil)
        case 400, 422:
            return (.failed(requestID: apiError.requestId), .validation)
        default:
            return (.failed(requestID: apiError.requestId), .other)
        }
    }

    private static func isOffline(_ error: any Error) -> Bool {
        // The generated client wraps a transport error in a `ClientError`.
        if let clientError = error as? ClientError {
            return isOffline(clientError.underlyingError)
        }
        let code: URLError.Code?
        if let urlError = error as? URLError {
            code = urlError.code
        } else {
            let nsError = error as NSError
            code = nsError.domain == NSURLErrorDomain
                ? URLError.Code(rawValue: nsError.code)
                : nil
        }
        guard let code else { return false }
        switch code {
        case .notConnectedToInternet, .networkConnectionLost, .timedOut, .dataNotAllowed,
             .internationalRoamingOff, .callIsActive, .cannotFindHost, .cannotConnectToHost,
             .dnsLookupFailed:
            return true
        default:
            return false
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
