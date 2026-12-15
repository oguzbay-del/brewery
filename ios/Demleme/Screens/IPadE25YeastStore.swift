import Foundation
import Observation

@MainActor
@Observable
final class IPadE25YeastStore {
    private(set) var state: DeliveryScreenState<[IPadE25YeastHarvest]> = .loading
    private(set) var authorizationDenied = false
    private(set) var isSubmitting = false
    private var hasLoaded = false

    private let service: YeastHarvestService

    init(service: YeastHarvestService) {
        self.service = service
    }

    func loadIfNeeded() async {
        guard !hasLoaded else {
            return
        }
        await load()
    }

    func load() async {
        hasLoaded = true
        authorizationDenied = false
        state = .loading
        do {
            let harvests = try await service.list()
            state = harvests.isEmpty ? .empty : .ready(harvests)
        } catch {
            apply(error)
        }
    }

    @discardableResult
    func create(_ request: YeastHarvestCreateRequest) async -> Bool {
        isSubmitting = true
        defer { isSubmitting = false }
        authorizationDenied = false
        do {
            _ = try await service.create(request)
            hasLoaded = false
            await load()
            return true
        } catch {
            apply(error)
            return false
        }
    }

    private func apply(_ error: any Error) {
        switch Self.classify(error) {
        case .authorizationDenied:
            authorizationDenied = true
        case .notFound:
            state = .empty
        case let .failed(requestID):
            state = .failed(requestID: requestID)
        }
    }

    private enum Classification {
        case authorizationDenied
        case notFound
        case failed(requestID: String?)
    }

    private static func classify(_ error: any Error) -> Classification {
        if let yeastError = error as? IPadE25YeastError {
            return classification(for: yeastError)
        }
        guard let apiError = APIError.unwrap(error) else {
            return .failed(requestID: nil)
        }
        switch apiError.status {
        case 401, 403:
            return .authorizationDenied
        case 404:
            return .notFound
        default:
            return .failed(requestID: apiError.requestId)
        }
    }

    private static func classification(for error: IPadE25YeastError) -> Classification {
        switch error {
        case .permissionDenied, .signInRequired, .noWorkspace:
            return .authorizationDenied
        case .notFound:
            return .notFound
        case .unreadableResponse:
            return .failed(requestID: nil)
        case let .failed(requestID):
            return .failed(requestID: requestID)
        }
    }
}
