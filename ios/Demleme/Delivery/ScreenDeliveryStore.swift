import Foundation
import Observation

@MainActor
@Observable
final class ScreenDeliveryStore {
    enum Phase: Equatable {
        case idle
        case loading
        case ready
        case empty
        case signInRequired
        case denied
        case failed(requestID: String?)
    }

    private let service: any ScreenDeliveryService
    private var generation = 0
    private var usedCursors: Set<String> = []

    private(set) var phase: Phase = .idle
    private(set) var records: [ScreenDeliveryRecord] = []
    private(set) var nextCursor: String?
    private(set) var isLoadingMore = false
    private(set) var pageFailed = false

    init(service: any ScreenDeliveryService) {
        self.service = service
    }

    func load() async {
        guard !Task.isCancelled else { return }
        generation += 1
        let current = generation
        records = []
        nextCursor = nil
        usedCursors = []
        isLoadingMore = false
        pageFailed = false
        phase = .loading

        do {
            let page = try await service.load(cursor: nil)
            try Task.checkCancellation()
            guard generation == current else { return }
            records = Self.uniqueRecords(in: page.records)
            nextCursor = page.nextCursor
            phase = records.isEmpty && nextCursor == nil ? .empty : .ready
        } catch {
            guard generation == current else { return }
            apply(error)
        }
    }

    func loadMore() async {
        guard !Task.isCancelled, !isLoadingMore, phase == .ready,
              let cursor = nextCursor, !usedCursors.contains(cursor) else { return }
        let current = generation
        isLoadingMore = true
        pageFailed = false

        do {
            let page = try await service.load(cursor: cursor)
            try Task.checkCancellation()
            guard generation == current else { return }
            if let next = page.nextCursor, next == cursor || usedCursors.contains(next) {
                isLoadingMore = false
                pageFailed = true
                return
            }
            usedCursors.insert(cursor)
            records = Self.uniqueRecords(in: records + page.records)
            nextCursor = page.nextCursor
            phase = records.isEmpty && nextCursor == nil ? .empty : .ready
            isLoadingMore = false
        } catch {
            guard generation == current else { return }
            isLoadingMore = false
            if Task.isCancelled || error is CancellationError {
                return
            }
            pageFailed = true
        }
    }

    private func apply(_ error: any Error) {
        guard let apiError = APIError.unwrap(error) else {
            phase = Task.isCancelled || error is CancellationError ? .idle : .failed(requestID: nil)
            return
        }
        switch apiError.status {
        case 401: phase = .signInRequired
        case 403: phase = .denied
        default: phase = .failed(requestID: apiError.requestId)
        }
    }

    private static func uniqueRecords(in records: [ScreenDeliveryRecord]) -> [ScreenDeliveryRecord] {
        var seen = Set<String>()
        return records.filter { seen.insert($0.id).inserted }
    }
}
