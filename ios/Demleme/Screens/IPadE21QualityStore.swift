import Foundation
import Observation

@MainActor
@Observable
final class IPadE21QualityStore {
    private(set) var state: DeliveryScreenState<QualityOverview> = .loading
    private(set) var permissionDenied = false
    /// The answer behind the `empty` state.
    private(set) var emptyOverview: QualityOverview?

    private let batchID: String
    private let service: any IPadE21QualityService

    init(batchID: String, service: any IPadE21QualityService) {
        self.batchID = batchID
        self.service = service
    }

    func load() async {
        permissionDenied = false
        state = .loading
        do {
            apply(try await service.load(batchID: batchID))
        } catch {
            mapError(error)
        }
    }

    /// Reads the record again and keeps the screen: no loading state.
    func refresh() async {
        do {
            apply(try await service.load(batchID: batchID))
        } catch {
            mapError(error)
        }
    }

    func saveResults(_ results: [QualityResultInput]) async {
        do {
            try await service.saveResults(batchID: batchID, results: results)
            await load()
        } catch {
            mapError(error)
        }
    }

    func release() async {
        do {
            try await service.release(batchID: batchID)
            await load()
        } catch {
            mapError(error)
        }
    }

    private func apply(_ overview: QualityOverview) {
        permissionDenied = false
        emptyOverview = overview.isEmpty ? overview : nil
        state = overview.isEmpty ? .empty : .ready(overview)
    }

    private func mapError(_ error: any Error) {
        if let apiError = APIError.unwrap(error), apiError.status == 403 {
            permissionDenied = true
            return
        }
        state = .failed(requestID: APIError.unwrap(error)?.requestId)
    }
}
