import Foundation
import OpenAPIRuntime

/// The live E56 service over `dashboardview_list`, `dashboardview_create` and
/// `dashboardview_update`. It uses only the views of the page `today`.
@MainActor
final class LiveTodayLayoutService: TodayLayoutService {
    private let api: APIClient
    private let workspace: WorkspaceResolver
    private let locale: KatalogLocale
    private let retryKeys: RetryKeys
    /// The views of the last answers. They hold the id, the version and the card options.
    private var views: [Components.Schemas.DashboardView] = []

    init(
        api: APIClient,
        workspace: WorkspaceResolver? = nil,
        locale: KatalogLocale = .device,
        retryKeys: RetryKeys = .shared
    ) {
        self.retryKeys = retryKeys
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.locale = locale
    }

    func load() async throws -> TodayLayoutScreenModel {
        let workspaceID = try await requireWorkspace()
        let output = try await api.client.dashboardview_list(.init(path: .init(workspace_id: workspaceID)))
        guard case let .ok(ok) = output else { throw TodayLayoutStoreError.unavailable }
        views = try ok.body.json.views.filter { $0.page == .today }
        let selected = views.first(where: \.is_default) ?? views.first
        return screenModel(selected: selected)
    }

    func create(_ model: TodayLayoutScreenModel) async throws -> TodayLayoutScreenModel {
        let workspaceID = try await requireWorkspace()
        let body = try Components.Schemas.NewDashboardView(
            cards: cards(of: model, keeping: []),
            name: trimmedName(model) ?? text("today.layout.default_name", tr: "Bugün", en: "Today"),
            page: .today,
            scope: .user
        )
        let client = api.client
        let signature = try RetryKeys.Signature(
            operation: "dashboardview_create",
            workspaceID: workspaceID,
            body: body
        )
        let view: Components.Schemas.DashboardView = try await retryKeys.perform(signature) { key in
            let output = try await APIClient.withHeaders(idempotencyKey: key) {
                try await client.dashboardview_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: key),
                        body: .json(body)
                    )
                )
            }
            guard case let .created(created) = output else { throw TodayLayoutStoreError.unavailable }
            return try created.body.json
        }
        views.append(view)
        return screenModel(selected: view)
    }

    /// Writes the full card list of the selected view. Without a saved view it creates one.
    func update(_ model: TodayLayoutScreenModel) async throws -> TodayLayoutScreenModel {
        let selectedID = model.savedViews.first(where: \.selected)?.id
        guard let index = views.firstIndex(where: { $0.id == selectedID }) else {
            return try await create(model)
        }
        let current = views[index]
        let workspaceID = try await requireWorkspace()
        let etag = "\"\(current.version)\""
        let patch = try Components.Schemas.DashboardViewPatch(
            cards: cards(of: model, keeping: current.cards),
            name: trimmedName(model)
        )
        let client = api.client
        let output = try await APIClient.withHeaders(ifMatch: etag) {
            try await client.dashboardview_update(
                .init(
                    path: .init(workspace_id: workspaceID, view_id: current.id),
                    headers: .init(If_hyphen_Match: etag),
                    body: .application_merge_hyphen_patch_plus_json(patch)
                )
            )
        }
        guard case let .ok(ok) = output else { throw TodayLayoutStoreError.unavailable }
        let view = try ok.body.json
        views[index] = view
        return screenModel(selected: view)
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw TodayLayoutStoreError.noWorkspace
        }
        return workspaceID
    }

    private func trimmedName(_ model: TodayLayoutScreenModel) -> String? {
        let name = model.name.trimmingCharacters(in: .whitespacesAndNewlines)
        return name.isEmpty ? nil : name
    }

    /// Positions start at 0 with no gap. A card of the view keeps its options; a new card has none.
    private func cards(
        of model: TodayLayoutScreenModel,
        keeping existing: [Components.Schemas.DashboardCard]
    ) throws -> [Components.Schemas.DashboardCard] {
        let types = model.cards.filter(\.enabled).compactMap { Components.Schemas.CardType(rawValue: $0.id) }
        let empty = try OpenAPIValueContainer(unvalidatedValue: [String: (any Sendable)?]())
        return types.enumerated().map { position, type in
            Components.Schemas.DashboardCard(
                card_type: type,
                config: existing.first { $0.card_type == type }?.config ?? empty,
                position: Int32(clamping: position)
            )
        }
    }

    private func screenModel(selected: Components.Schemas.DashboardView?) -> TodayLayoutScreenModel {
        let ordered = (selected?.cards ?? []).sorted { $0.position < $1.position }
        let cards = ordered.map { card($0.card_type) }
        let used = Set(cards.map(\.id))
        let others = Components.Schemas.CardType.allCases.filter { !used.contains($0.rawValue) }
        var model = TodayLayoutScreenModel(
            cards: cards,
            availableCards: others.map { card($0) },
            savedViews: views.map { TodaySavedView(id: $0.id, title: $0.name, selected: $0.id == selected?.id) }
        )
        model.name = selected?.name ?? ""
        return model
    }

    private func card(_ type: Components.Schemas.CardType) -> TodayDashboardCard {
        let names = Self.cardText[type.rawValue]
        return TodayDashboardCard(
            id: type.rawValue,
            enabled: true,
            title: text("today.card.\(type.rawValue)", tr: names?.title.tr, en: names?.title.en),
            detail: text("today.card.\(type.rawValue).detail", tr: names?.detail.tr, en: names?.detail.en)
        )
    }

    private func text(_ key: String, tr: String?, en: String?) -> String {
        UiText.text(key, locale: locale, fallback: locale == .tr ? tr : en)
    }

    private struct Pair {
        let tr: String
        let en: String
    }

    private struct CardText {
        let title: Pair
        let detail: Pair

        init(_ titleTR: String, _ titleEN: String, _ detailTR: String, _ detailEN: String) {
            title = Pair(tr: titleTR, en: titleEN)
            detail = Pair(tr: detailTR, en: detailEN)
        }
    }

    private static let cardText: [String: CardText] = [
        "tasks": CardText("Görevler", "Tasks", "Tüm partiler, saate göre", "All batches, by time"),
        "overdue": CardText("Gecikenler", "Overdue", "Okuma ve adım gecikmeleri", "Reading and step delays"),
        "shift_handover": CardText("Vardiya devri", "Shift handover", "Devir notları", "Handover notes"),
        "vessels": CardText("Tanklar", "Vessels", "Tankların durumu", "State of the vessels"),
        "alerts": CardText("Uyarılar", "Alerts", "Öncelik sırasıyla", "Priority order"),
        "pending_approvals": CardText(
            "Onay bekleyenler", "Pending approvals", "Onayınızı bekleyenler", "Waiting for you"
        ),
        "fermentation_chart": CardText("Fermantasyon grafiği", "Fermentation chart", "Tank okumaları", "Tank readings"),
        "tank_calendar": CardText("Tank takvimi", "Tank calendar", "Doluluk planı", "Occupancy plan"),
        "low_stock": CardText("Az stok", "Low stock", "Eşiğin altındakiler", "Below threshold"),
        "tax_period": CardText("Vergi dönemi", "Tax period", "Açık dönem", "Open period")
    ]
}
