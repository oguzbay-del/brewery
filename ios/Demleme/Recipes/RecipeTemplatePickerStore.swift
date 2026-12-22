import Foundation
import Observation

/// State of the template picker (E01 "start from template", T3.11). Same flow as the web
/// `TemplatePicker`: search by name, load more, copy one. A retry of a failed copy sends the
/// same idempotency key, so the server makes at most one recipe.
@MainActor
@Observable
final class RecipeTemplatePickerStore {
    enum ListPhase: Equatable {
        case loading
        case failed
        case ready
    }

    enum CopyPhase: Equatable {
        case idle
        case copying(templateID: String)
        case failed(templateID: String, forbidden: Bool)
    }

    private(set) var listPhase: ListPhase = .loading
    private(set) var items: [RecipeTemplateItem] = []
    private(set) var nextCursor: String?
    private(set) var isLoadingMore = false
    private(set) var copyPhase: CopyPhase = .idle
    private(set) var copied: CopiedRecipe?

    @ObservationIgnored private let service: any RecipeTemplateService
    @ObservationIgnored private let makeKey: @Sendable () -> String
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var query = ""
    @ObservationIgnored private var pending: (templateID: String, key: String)?

    init(
        service: any RecipeTemplateService,
        makeKey: @escaping @Sendable () -> String = { UUID().uuidString.lowercased() }
    ) {
        self.service = service
        self.makeKey = makeKey
    }

    /// Loads the first page for `query`. An older answer that comes late is dropped.
    func search(_ query: String) async {
        generation += 1
        let current = generation
        self.query = query
        listPhase = .loading
        do {
            let page = try await service.templates(query: query, cursor: nil)
            guard current == generation else { return }
            items = page.items
            nextCursor = page.nextCursor
            listPhase = .ready
        } catch {
            guard current == generation, !(error is CancellationError) else { return }
            items = []
            nextCursor = nil
            listPhase = .failed
        }
    }

    func retry() async {
        await search(query)
    }

    func loadMore() async {
        guard listPhase == .ready, let cursor = nextCursor, !isLoadingMore else { return }
        let current = generation
        isLoadingMore = true
        defer { isLoadingMore = false }
        do {
            let page = try await service.templates(query: query, cursor: cursor)
            guard current == generation else { return }
            items += page.items
            nextCursor = page.nextCursor
        } catch {
            guard current == generation else { return }
            listPhase = .failed
        }
    }

    var isCopying: Bool {
        if case .copying = copyPhase { return true }
        return false
    }

    /// Copies a template. The same template keeps its key until a copy succeeds.
    func copy(_ templateID: String) async {
        guard !isCopying else { return }
        if pending?.templateID != templateID {
            pending = (templateID, makeKey())
        }
        guard let intent = pending else { return }
        copyPhase = .copying(templateID: templateID)
        do {
            copied = try await service.copy(templateID: intent.templateID, idempotencyKey: intent.key)
            pending = nil
            copyPhase = .idle
        } catch {
            copyPhase = .failed(templateID: templateID, forbidden: APIError.unwrap(error)?.status == 403)
        }
    }

    /// Retries the failed copy with the same key. A `403` has no retry.
    func retryCopy() async {
        guard case let .failed(templateID, forbidden) = copyPhase, !forbidden else { return }
        await copy(templateID)
    }
}
