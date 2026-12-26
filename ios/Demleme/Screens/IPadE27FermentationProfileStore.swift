import Foundation
import Observation

@MainActor
@Observable
final class FermentationProfileStore<Value: Sendable & Equatable> {
    private(set) var state: DeliveryScreenState<Value> = .loading
    private(set) var isPermissionDenied = false

    /// Shows a value that a write returned. A failed write keeps the screen as it is.
    func apply(_ value: Value) {
        state = .ready(value)
    }

    func run(
        isEmpty: @Sendable (Value) -> Bool,
        _ operation: @Sendable () async throws -> Value
    ) async {
        isPermissionDenied = false
        state = .loading
        do {
            let value = try await operation()
            state = isEmpty(value) ? .empty : .ready(value)
        } catch {
            if let apiError = APIError.unwrap(error), apiError.status == 403 {
                isPermissionDenied = true
            } else {
                state = .failed(requestID: APIError.unwrap(error)?.requestId)
            }
        }
    }
}
