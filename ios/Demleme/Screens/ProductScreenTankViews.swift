import SwiftUI

/// E49 (`pane-tk`): the vessels, and the detail of one vessel. The iPad also adds a vessel (E08).
/// The view needs a `NavigationStack` around it.
struct TankListView: View {
    let service: any TankDetailService
    /// Adds a vessel (E08). `nil` shows the list only.
    var creator: (any VesselCreateService)?
    /// Changes and deletes a vessel. `nil` shows the values only.
    var editor: RecordEditor?

    @State private var store = ProductScreenStore<[TankSummary]>()
    @State private var canCreate = false
    @State private var showsForm = false

    var body: some View {
        content
            .navigationTitle(UiText.text("tank_detail.title"))
            .background(DemlemeColor.bg)
            .task { await load() }
            .task { canCreate = await creator?.canCreate() ?? false }
            .toolbar {
                if canCreate {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            showsForm = true
                        } label: {
                            Label(UiText.text("e08.tank_add"), systemImage: "plus")
                        }
                        .accessibilityIdentifier("e08.tank.add")
                    }
                }
            }
            .sheet(isPresented: $showsForm) {
                if let creator {
                    IPadE08VesselCreateSheet(service: creator) {
                        Task { await load() }
                    }
                }
            }
            .accessibilityIdentifier("screen.e49")
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(tanks):
            if tanks.isEmpty {
                ContentUnavailableView(TankDisplay.text(.empty), systemImage: "tray")
                    .accessibilityIdentifier("screen.e49.empty")
            } else {
                List(tanks) { tank in
                    NavigationLink {
                        TankDetailView(tank: tank, service: service, editor: editor)
                    } label: {
                        LabeledContent(TankDisplay.name(tank), value: TankDisplay.status(tank.cleaningStatus))
                    }
                    .accessibilityIdentifier("screen.e49.tank.\(tank.id)")
                }
            }
        case .signInRequired, .permissionDenied, .notFound, .unavailable, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await load() }
            }
        }
    }

    private func load() async {
        await store.run { [service] in try await service.tanks() }
    }
}

struct TankDetailView: View {
    let tank: TankSummary
    let service: any TankDetailService
    var editor: RecordEditor?

    @Environment(\.dismiss) private var dismiss
    @State private var store = ProductScreenStore<TankDetail>()
    @State private var canEdit = false
    @State private var editing: RecordEditTarget?
    @State private var isDeleted = false

    var body: some View {
        content
            .navigationTitle(TankDisplay.name(tank))
            .task { await load() }
            .task { canEdit = await editor?.canEdit() ?? false }
            .toolbar {
                if canEdit, let target = editTarget {
                    ToolbarItem(placement: .primaryAction) {
                        Button(RecordText.text("record.edit")) { editing = target }
                            .accessibilityIdentifier("screen.e49.edit")
                    }
                }
            }
            .sheet(item: $editing, onDismiss: closeAfterDelete) { target in
                if let editor {
                    RecordEditSheet(
                        target: target,
                        editor: editor,
                        onChanged: { Task { await load() } },
                        onDeleted: { isDeleted = true }
                    )
                }
            }
            .accessibilityIdentifier("screen.e49.detail")
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(ProductScreenCopy.loading())
        case let .ready(detail):
            detailList(detail)
        case .signInRequired, .permissionDenied, .notFound, .unavailable, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await load() }
            }
        }
    }

    /// The form needs the version of the loaded record.
    private var editTarget: RecordEditTarget? {
        guard case let .ready(detail) = store.phase else { return nil }
        return TankEdit.target(detail.tank)
    }

    private func closeAfterDelete() {
        if isDeleted { dismiss() }
    }

    private func detailList(_ detail: TankDetail) -> some View {
        List {
            Section {
                ForEach(TankDisplay.rows(detail.tank), id: \.label) { row in
                    LabeledContent(row.label) {
                        Text(row.value)
                            .multilineTextAlignment(.trailing)
                    }
                }
            }
            Section(TankDisplay.text(.history)) {
                if detail.history.isEmpty {
                    Text(TankDisplay.text(.noHistory))
                        .foregroundStyle(DemlemeColor.label2)
                }
                ForEach(detail.history) { entry in
                    VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                        Text(entry.changedFields.map { TankDisplay.field($0) }.joined(separator: ", "))
                        Text(entry.createdAt.formatted(date: .abbreviated, time: .shortened))
                            .font(.footnote)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    private func load() async {
        let id = tank.id
        await store.run { [service] in try await service.detail(id: id) }
    }
}

/// Display text of a vessel. It formats the server values and calculates nothing.
enum TankDisplay {
    struct Row: Equatable {
        let label: String
        let value: String
    }

    enum Key: String {
        case empty, history, noHistory
    }

    /// Turkish and English names of the contract values, keyed by the value itself.
    private static let names: [String: (turkish: String, english: String)] = [
        "empty": ("Tank yok", "No vessels"),
        "history": ("Kayıt geçmişi", "Record history"),
        "noHistory": ("Kayıt yok", "No records"),
        "fermenter": ("Fermentör", "Fermenter"),
        "brite": ("Brite tank", "Brite tank"),
        "kettle": ("Kaynatma kazanı", "Kettle"),
        "mash_tun": ("Mash tankı", "Mash tun"),
        "hlt": ("Sıcak su tankı", "Hot liquor tank"),
        "yeast_brink": ("Maya tankı", "Yeast brink"),
        "keg_store": ("Fıçı deposu", "Keg store"),
        "other": ("Diğer", "Other"),
        "dirty": ("Kirli", "Dirty"),
        "cleaning": ("Temizleniyor", "Cleaning"),
        "clean": ("Temiz", "Clean"),
        "sanitized": ("Sanitize edildi", "Sanitized"),
        "name": ("Ad", "Name"),
        "code": ("Kod", "Code"),
        "kind": ("Tür", "Kind"),
        "capacity_l": ("Kapasite", "Capacity"),
        "max_pressure_bar": ("En yüksek basınç", "Maximum pressure"),
        "cleaning_status": ("Temizlik durumu", "Cleaning status"),
        "notes": ("Notlar", "Notes"),
    ]

    private static func named(_ value: String, locale: KatalogLocale) -> String {
        guard let name = names[value] else { return value }
        return ProductRecordText.text(
            "tank_detail.value_\(value)",
            turkish: name.turkish,
            english: name.english,
            locale: locale
        )
    }

    static func text(_ key: Key, locale: KatalogLocale = .device) -> String {
        named(key.rawValue, locale: locale)
    }

    static func field(_ field: String, locale: KatalogLocale = .device) -> String {
        named(field, locale: locale)
    }

    static func status(_ status: String?, locale: KatalogLocale = .device) -> String {
        status.map { named($0, locale: locale) } ?? "—"
    }

    static func name(_ tank: TankSummary) -> String {
        // The server sends an empty text for a vessel without a name.
        tank.name?.nonEmpty ?? tank.code?.nonEmpty ?? tank.id
    }

    static func rows(_ tank: TankSummary, locale: KatalogLocale = .device) -> [Row] {
        let values: [(String, String?)] = [
            ("code", tank.code),
            ("kind", tank.kind.map { named($0, locale: locale) }),
            ("cleaning_status", tank.cleaningStatus.map { named($0, locale: locale) }),
            ("capacity_l", tank.capacityL.map { "\(UiText.number($0, locale: locale)) L" }),
            ("max_pressure_bar", tank.maxPressureBar.map { "\(UiText.number($0, locale: locale)) bar" }),
            ("notes", tank.notes),
        ]
        return values.compactMap { key, value in
            value.map { Row(label: field(key, locale: locale), value: $0) }
        }
    }
}
