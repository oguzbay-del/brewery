import Foundation
import Observation

/// Loading, empty, failed and ready states of the E56 board editor.
typealias TodayLayoutState = DeliveryScreenState<TodayLayoutScreenModel>

/// The server seam of the E56 board and Today layout editor.
///
/// `LiveTodayLayoutService` maps these methods to the generated client
/// operations `dashboardview_list`, `dashboardview_create` and
/// `dashboardview_update`. The device does not calculate; it shows the values
/// that the server returns.
@MainActor
protocol TodayLayoutService {
    func load() async throws -> TodayLayoutScreenModel
    func create(_ model: TodayLayoutScreenModel) async throws -> TodayLayoutScreenModel
    func update(_ model: TodayLayoutScreenModel) async throws -> TodayLayoutScreenModel
}

/// Failures that the E56 editor shows to the user.
enum TodayLayoutStoreError: Error, Equatable, Sendable {
    case signInRequired
    case forbidden
    case noWorkspace
    case unavailable
    case request(requestID: String?)

    /// Map an error to a known failure. Return nil for a cancellation.
    static func map(_ error: any Error) -> TodayLayoutStoreError? {
        if error is CancellationError {
            return nil
        }
        if let known = error as? TodayLayoutStoreError {
            return known
        }
        let apiError = APIError.unwrap(error)
        switch apiError?.status {
        case 401: return .signInRequired
        case 403: return .forbidden
        default: return .request(requestID: apiError?.requestId)
        }
    }
}

/// State holder of the E56 board and Today layout editor.
@MainActor
@Observable
final class TodayLayoutStore {
    private(set) var state: TodayLayoutState = .loading
    private(set) var canWrite: Bool
    private(set) var isSaving = false
    private(set) var savedViewID: String?

    @ObservationIgnored private let service: any TodayLayoutService
    @ObservationIgnored private var generation = 0

    init(service: any TodayLayoutService, canWrite: Bool = true) {
        self.service = service
        self.canWrite = canWrite
    }

    var model: TodayLayoutScreenModel? {
        if case let .ready(model) = state {
            return model
        }
        return nil
    }

    func load() async {
        generation += 1
        let current = generation
        state = .loading
        do {
            let loaded = try await service.load()
            try Task.checkCancellation()
            guard current == generation else { return }
            state = loaded.isEmpty ? .empty : .ready(loaded)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func save(_ draft: TodayLayoutScreenModel) async {
        guard canWrite else { return }
        generation += 1
        let current = generation
        isSaving = true
        defer { isSaving = false }
        do {
            let saved = try await service.update(draft)
            try Task.checkCancellation()
            guard current == generation else { return }
            savedViewID = saved.savedViews.first(where: \.selected)?.id
            state = saved.isEmpty ? .empty : .ready(saved)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    private func apply(_ error: any Error) {
        guard let failure = TodayLayoutStoreError.map(error) else { return }
        switch failure {
        case .signInRequired, .forbidden, .noWorkspace:
            canWrite = false
            state = .failed(requestID: nil)
        case .unavailable:
            state = .failed(requestID: nil)
        case let .request(requestID):
            state = .failed(requestID: requestID)
        }
    }
}
