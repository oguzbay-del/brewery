import SwiftUI

/// E49 (`pane-tk`) on the iPhone: the vessels and the read-only detail of one vessel.
///
/// The reads are `vessels_list`, `vessels_get` and `vessels_history` through `TankDetailService`.
/// The batch list has no vessel link (owner decision K36), so the rows under the fields are the
/// record history of the vessel. The app calculates nothing.
struct LivePhoneE49Loader: Sendable {
    let service: any TankDetailService

    init(api: APIClient, workspace: WorkspaceResolver) {
        service = LiveTankDetailService(api: api, workspace: workspace)
    }

    func tanks() async throws -> [TankSummary] {
        try await service.tanks()
    }

    func presentation(id: String, locale: KatalogLocale = .device) async throws -> PhoneTankDetailPresentation {
        try await Self.presentation(service.detail(id: id), locale: locale)
    }

    static func presentation(_ detail: TankDetail, locale: KatalogLocale = .device) -> PhoneTankDetailPresentation {
        PhoneTankDetailPresentation(
            title: TankDisplay.name(detail.tank),
            fields: TankDisplay.rows(detail.tank, locale: locale).map {
                PhoneTankDetailField(id: $0.label, label: $0.label, value: $0.value)
            },
            batches: detail.history.map { row($0, locale: locale) },
            emptyBatchesMessage: TankDisplay.text(.noHistory, locale: locale)
        )
    }

    /// One history record: the changed fields, then the list name and the time of the record.
    private static func row(_ entry: TankHistoryEntry, locale: KatalogLocale) -> PhoneTankDetailRow {
        let fields = entry.changedFields.map { TankDisplay.field($0, locale: locale) }
        let time = entry.createdAt.formatted(
            Date.FormatStyle(date: .abbreviated, time: .shortened).locale(Locale(identifier: locale.rawValue))
        )
        return PhoneTankDetailRow(
            id: entry.id,
            title: fields.joined(separator: ", "),
            subtitle: "\(TankDisplay.text(.history, locale: locale)) · \(time)"
        )
    }
}

/// The vessel list of the iPhone. A row opens the detail. The view needs a `NavigationStack`.
struct LivePhoneE49Screen: View {
    let loader: LivePhoneE49Loader

    @State private var store = ProductScreenStore<[TankSummary]>()

    var body: some View {
        content
            .navigationTitle(UiText.text("tank_detail.title"))
            .task { await load() }
            .accessibilityIdentifier("phone.e49.list")
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(tanks):
            if tanks.isEmpty {
                ContentUnavailableView(TankDisplay.text(.empty), systemImage: "tray")
                    .accessibilityIdentifier("phone.e49.empty")
            } else {
                List(tanks) { tank in
                    NavigationLink {
                        LivePhoneE49DetailScreen(loader: loader, tankID: tank.id)
                    } label: {
                        LabeledContent(TankDisplay.name(tank), value: TankDisplay.status(tank.cleaningStatus))
                    }
                    .accessibilityIdentifier("phone.e49.tank.\(tank.id)")
                }
            }
        case .signInRequired, .permissionDenied, .notFound, .unavailable, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await load() }
            }
        }
    }

    private func load() async {
        await store.run { [loader] in try await loader.tanks() }
    }
}

/// Loads one vessel and shows it with `PhoneTankDetailView`.
private struct LivePhoneE49DetailScreen: View {
    let loader: LivePhoneE49Loader
    let tankID: String

    @State private var store = ProductScreenStore<PhoneTankDetailPresentation>()

    var body: some View {
        content
            .task { await load() }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(presentation):
            PhoneTankDetailView(presentation: presentation)
        case .signInRequired, .permissionDenied, .notFound, .unavailable, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await load() }
            }
        }
    }

    private func load() async {
        await store.run { [loader, tankID] in try await loader.presentation(id: tankID) }
    }
}
