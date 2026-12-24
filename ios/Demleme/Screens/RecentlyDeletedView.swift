import Observation
import SwiftUI

/// Settings > Data: records that were deleted and can still come back (`trash_list`,
/// `trash_restore`). The server checks the permission and the restore time.
@MainActor
@Observable
final class RecentlyDeletedStore {
    enum Phase: Equatable {
        case loading
        case empty
        case ready
        case denied
        case failed
    }

    enum Notice: Equatable {
        /// `409`: the restore time is over.
        case expired
        case restoreFailed
        case moreFailed
    }

    private(set) var phase = Phase.loading
    private(set) var items: [RecentlyDeletedItem] = []
    private(set) var nextCursor: String?
    private(set) var notice: Notice?
    /// The ids of the rows with a restore in progress.
    private(set) var restoring: Set<String> = []
    private(set) var isLoadingMore = false

    @ObservationIgnored private let service: any RecentlyDeletedService
    /// A new first page makes the answer of an older page request out of date.
    @ObservationIgnored private var generation = 0

    init(service: any RecentlyDeletedService) {
        self.service = service
    }

    func load() async {
        notice = nil
        if phase != .ready { phase = .loading }
        await loadFirstPage()
    }

    func loadMore() async {
        guard let cursor = nextCursor, !isLoadingMore else { return }
        isLoadingMore = true
        defer { isLoadingMore = false }
        let current = generation
        notice = nil
        do {
            let page = try await service.page(cursor: cursor)
            guard current == generation else { return }
            items += page.items
            nextCursor = page.nextCursor
        } catch {
            guard current == generation else { return }
            notice = .moreFailed
        }
    }

    func restore(_ item: RecentlyDeletedItem) async {
        guard !restoring.contains(item.id) else { return }
        restoring.insert(item.id)
        defer { restoring.remove(item.id) }
        notice = nil
        do {
            try await service.restore(kind: item.kind, id: item.id)
            items.removeAll { $0.id == item.id }
            showItems()
        } catch {
            guard APIError.unwrap(error)?.status == 409 else {
                notice = .restoreFailed
                return
            }
            notice = .expired
            await loadFirstPage()
        }
    }

    private func loadFirstPage() async {
        generation += 1
        let current = generation
        do {
            let page = try await service.page(cursor: nil)
            guard current == generation else { return }
            items = page.items
            nextCursor = page.nextCursor
            showItems()
        } catch {
            guard current == generation else { return }
            phase = APIError.unwrap(error)?.status == 403 ? .denied : .failed
        }
    }

    private func showItems() {
        phase = items.isEmpty && nextCursor == nil ? .empty : .ready
    }
}

struct RecentlyDeletedView: View {
    @State private var store: RecentlyDeletedStore

    init(service: any RecentlyDeletedService) {
        _store = State(initialValue: RecentlyDeletedStore(service: service))
    }

    var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(DemlemeColor.bg)
            .navigationTitle(RecentlyDeletedText.text("title"))
            .accessibilityIdentifier("recently_deleted.screen")
            .task { await store.load() }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .loading:
            StateView(kind: .loading, title: RecentlyDeletedText.text("loading"))
        case .empty:
            StateView(
                kind: .empty,
                title: RecentlyDeletedText.text("empty_title"),
                message: RecentlyDeletedText.text("empty_message")
            )
        case .denied:
            StateView(
                kind: .permission,
                title: RecentlyDeletedText.text("permission_title"),
                message: RecentlyDeletedText.text("permission_message")
            )
        case .failed:
            StateView(
                kind: .error,
                title: RecentlyDeletedText.text("error_title"),
                message: RecentlyDeletedText.text("error_message"),
                actionTitle: RecentlyDeletedText.text("retry"),
                action: { Task { await store.load() } }
            )
        case .ready:
            list
        }
    }

    private var list: some View {
        List {
            if let notice = store.notice {
                Text(RecentlyDeletedText.notice(notice))
                    .foregroundStyle(DemlemeColor.label)
                    .accessibilityIdentifier("recently_deleted.notice")
            }
            ForEach(store.items) { item in
                RecentlyDeletedRow(item: item, isRestoring: store.restoring.contains(item.id)) {
                    Task { await store.restore(item) }
                }
            }
            if store.nextCursor != nil {
                Button(UiText.text("batches.load_more")) {
                    Task { await store.loadMore() }
                }
                .frame(minHeight: 44)
                .disabled(store.isLoadingMore)
                .accessibilityIdentifier("recently_deleted.more")
            }
        }
    }
}

private struct RecentlyDeletedRow: View {
    let item: RecentlyDeletedItem
    let isRestoring: Bool
    let restore: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(item.name)
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.label)
                Text(RecentlyDeletedText.kind(item.kind))
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
                date("deleted_at", item.deletedAt)
                date("restorable_until", item.restorableUntil)
            }
            .accessibilityElement(children: .combine)
            Spacer(minLength: DemlemeMetric.space2)
            Button(action: restore) {
                Text(RecentlyDeletedText.text("restore"))
                    .frame(minHeight: 44)
            }
            .buttonStyle(.borderless)
            .disabled(isRestoring)
            .accessibilityLabel("\(RecentlyDeletedText.text("restore")): \(item.name)")
            .accessibilityIdentifier("recently_deleted.restore.\(item.id)")
        }
    }

    private func date(_ key: String, _ value: Date) -> some View {
        Text("\(RecentlyDeletedText.text(key)): \(value.formatted(date: .abbreviated, time: .shortened))")
            .font(.footnote)
            .foregroundStyle(DemlemeColor.label2)
    }
}

/// Text of the view. The catalog has no key for these texts yet.
enum RecentlyDeletedText {
    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return UiText.text("trash.\(key)", locale: locale, fallback: table[key] ?? key)
    }

    /// An unknown kind shows as the server sent it.
    static func kind(_ kind: String, locale: KatalogLocale = .device) -> String {
        let key = "kind_\(kind)"
        return english[key] == nil ? kind : text(key, locale: locale)
    }

    static func notice(_ notice: RecentlyDeletedStore.Notice, locale: KatalogLocale = .device) -> String {
        switch notice {
        case .expired: text("expired", locale: locale)
        case .restoreFailed: text("restore_failed", locale: locale)
        case .moreFailed: text("error_title", locale: locale)
        }
    }

    static let english: [String: String] = [
        "title": "Recently deleted",
        "loading": "Loading deleted records",
        "empty_title": "Nothing deleted recently",
        "empty_message": "Deleted records that can still be restored show here.",
        "permission_title": "No access to deleted records",
        "permission_message": "Ask a workspace owner for access.",
        "error_title": "Could not load deleted records",
        "error_message": "Check the connection and try again.",
        "retry": "Try again",
        "restore": "Restore",
        "deleted_at": "Deleted",
        "restorable_until": "Restore until",
        "expired": "The restore time is over.",
        "restore_failed": "The record was not restored. Try again.",
        "kind_recipe": "Recipe",
        "kind_batch": "Batch",
        "kind_ingredient": "Ingredient",
        "kind_equipment": "Equipment",
    ]

    static let turkish: [String: String] = [
        "title": "Son silinenler",
        "loading": "Silinen kayıtlar yükleniyor",
        "empty_title": "Yakın zamanda silinen yok",
        "empty_message": "Silinen ve hâlâ geri alınabilen kayıtlar burada görünür.",
        "permission_title": "Silinen kayıtlara erişim yok",
        "permission_message": "Çalışma alanı sahibinden erişim iste.",
        "error_title": "Silinen kayıtlar yüklenemedi",
        "error_message": "Bağlantıyı denetle ve tekrar dene.",
        "retry": "Tekrar dene",
        "restore": "Geri al",
        "deleted_at": "Silindi",
        "restorable_until": "Son geri alma",
        "expired": "Geri alma süresi doldu.",
        "restore_failed": "Kayıt geri alınamadı. Tekrar dene.",
        "kind_recipe": "Tarif",
        "kind_batch": "Parti",
        "kind_ingredient": "Malzeme",
        "kind_equipment": "Ekipman",
    ]
}
