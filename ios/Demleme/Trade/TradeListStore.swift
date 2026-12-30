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
        case denied
        case failed(requestID: String?)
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
            guard current == generation else { return }
            records = []
            nextCursor = nil
            phase = Self.isDenied(error)
                ? .denied
                : .failed(requestID: (error as? APIError)?.requestId)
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
            notice = TradeText.loadError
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
            notice = Self.writeMessage(error)
            return false
        }
        await load()
        return true
    }

    func clearNotice() {
        notice = nil
    }

    private static func isDenied(_ error: any Error) -> Bool {
        (error as? APIError)?.status == 403
    }

    private static func writeMessage(_ error: any Error) -> String {
        switch (error as? APIError)?.status {
        case 403: TradeText.writeDenied
        case 409, 412: TradeText.conflict
        case 422: TradeText.rejected
        default: TradeText.writeError
        }
    }
}
