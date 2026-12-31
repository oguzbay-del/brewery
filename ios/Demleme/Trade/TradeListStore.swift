import Foundation
import Observation

/// State of one card list: search, filter, keyset pages and writes.
@MainActor
@Observable
final class TradeListStore<Record: TradeRecord> {
    enum Phase: Equatable {
        case loading
        case ready
        case empty
        case failed(PurchasingFailure)
    }

    typealias Loader = @MainActor (TradeQuery) async throws -> TradePage<Record>

    private let loader: Loader
    private(set) var phase: Phase = .loading
    private(set) var records: [Record] = []
    private(set) var nextCursor: String?
    private(set) var isLoadingMore = false
    private(set) var isWriting = false
    private(set) var notice: String?
    var search = ""
    var activeOnly = true

    /// Only the answer of the newest read reaches the state.
    private var generation = 0

    init(loader: @escaping Loader) {
        self.loader = loader
    }

    private var query: TradeQuery {
        let needle = search.trimmingCharacters(in: .whitespacesAndNewlines)
        return TradeQuery(search: needle.isEmpty ? nil : needle, active: activeOnly ? true : nil)
    }

    func load() async {
        generation += 1
        let current = generation
        notice = nil
        isLoadingMore = false
        phase = .loading
        do {
            let page = try await loader(query)
            guard current == generation else { return }
            records = page.items
            nextCursor = page.nextCursor
            phase = records.isEmpty ? .empty : .ready
        } catch {
            // A new search key cancels this read. The next read sets the state.
            guard current == generation, !Task.isCancelled else { return }
            records = []
            nextCursor = nil
            phase = .failed(PurchasingFailure(error))
        }
    }

    func loadMore() async {
        guard phase == .ready, let cursor = nextCursor, !isLoadingMore else { return }
        let current = generation
        isLoadingMore = true
        notice = nil
        var next = query
        next.cursor = cursor
        do {
            let page = try await loader(next)
            guard current == generation else { return }
            records += page.items
            nextCursor = page.nextCursor
        } catch {
            guard current == generation else { return }
            notice = PurchasingFailure(error).message
        }
        isLoadingMore = false
    }

    /// Runs one write and reads the list again. `false` keeps the form open and sets `notice`.
    func write(_ operation: @MainActor () async throws -> Void) async -> Bool {
        guard !isWriting else { return false }
        isWriting = true
        defer { isWriting = false }
        notice = nil
        do {
            try await operation()
        } catch {
            let message = Self.writeMessage(error)
            // The record changed on the server: read it again, so the next try has the new version.
            if APIError.unwrap(error)?.status == 412 {
                await load()
            }
            notice = message
            return false
        }
        await load()
        return true
    }

    func clearNotice() {
        notice = nil
    }

    /// A 409 of a card write is a code, barcode or link that another card has, except for a retry
    /// of a create that still runs.
    private static func writeMessage(_ error: any Error) -> String {
        let apiError = APIError.unwrap(error)
        return apiError?.status == 409 && apiError?.code != "idempotency_in_progress"
            ? TradeText.duplicate : PurchasingFailure(error).message
    }
}
