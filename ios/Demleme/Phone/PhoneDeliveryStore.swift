import Foundation
import Observation
import OpenAPIRuntime

protocol PhoneDeliveryService: Sendable {
    func load(
        route: PhoneDeliveryRoute,
        request: PhoneDeliveryRequest
    ) async throws -> PhoneDeliverySnapshot

    func perform(
        route: PhoneDeliveryRoute,
        operation: String,
        values: [String: String]
    ) async throws
}

@MainActor
@Observable
final class PhoneDeliveryStore {
    enum Phase: Equatable {
        case idle
        case loading
        case ready(PhoneDeliverySnapshot)
        case failed(String)
    }

    private(set) var phase = Phase.idle
    private let service: any PhoneDeliveryService

    init(service: any PhoneDeliveryService) {
        self.service = service
    }

    func load(
        route: PhoneDeliveryRoute,
        request: PhoneDeliveryRequest = PhoneDeliveryRequest()
    ) async {
        phase = .loading
        do {
            phase = .ready(try await service.load(route: route, request: request))
        } catch {
            phase = .failed(errorText(error))
        }
    }

    /// Returns `true` when the server accepted the write.
    @discardableResult
    func perform(
        route: PhoneDeliveryRoute,
        operation: String,
        values: [String: String]
    ) async -> Bool {
        guard PhoneDeliveryActionPolicy.permits(operation: operation, for: route.screen) else {
            phase = .failed(errorText(PhoneDeliveryServiceError.unsupportedAction))
            return false
        }
        do {
            try await service.perform(route: route, operation: operation, values: values)
            return true
        } catch {
            phase = .failed(errorText(error))
            return false
        }
    }

    func errorText(_ error: any Error) -> String {
        if let apiError = APIError.unwrap(error) {
            return apiError.code ?? "unexpected"
        }
        // The full description of a `ClientError` holds the request headers, with the bearer token.
        if let clientError = error as? ClientError {
            return clientError.underlyingError.localizedDescription
        }
        return String(describing: error)
    }
}

#if DEBUG
struct FixturePhoneDeliveryService: PhoneDeliveryService {
    let snapshot: PhoneDeliverySnapshot

    func load(
        route: PhoneDeliveryRoute,
        request _: PhoneDeliveryRequest
    ) async throws -> PhoneDeliverySnapshot {
        PhoneDeliverySnapshot(route: route, rows: snapshot.rows)
    }

    func perform(
        route _: PhoneDeliveryRoute,
        operation _: String,
        values _: [String: String]
    ) async throws {}
}
#endif
