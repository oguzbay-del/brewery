import Foundation
import Observation

@MainActor
@Observable
final class IPadE22CipPackagingStore {
    private(set) var state: DeliveryScreenState<[CipLog]> = .loading
    private(set) var permissionDenied = false

    func load(_ service: any IPadE22CipPackagingService) async {
        state = .loading
        permissionDenied = false
        do {
            let logs = try await service.listCipLogs()
            state = logs.isEmpty ? .empty : .ready(logs)
        } catch {
            handle(error)
        }
    }

    private func handle(_ error: any Error) {
        guard let apiError = APIError.unwrap(error) else {
            state = .failed(requestID: nil)
            return
        }
        switch apiError.status {
        case 401, 403:
            permissionDenied = true
        default:
            state = .failed(requestID: apiError.requestId)
        }
    }
}
