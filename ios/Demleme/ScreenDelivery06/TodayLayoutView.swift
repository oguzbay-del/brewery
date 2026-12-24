import SwiftUI

struct TodayDashboardCard: Identifiable, Sendable, Equatable {
    let id: String
    var enabled: Bool
    let title: String
    let detail: String
}

struct TodaySavedView: Identifiable, Sendable, Equatable {
    let id: String
    let title: String
    let selected: Bool
}

struct TodayLayoutScreenModel: Sendable, Equatable {
    var cards: [TodayDashboardCard]
    var availableCards: [TodayDashboardCard]
    let savedViews: [TodaySavedView]
    /// Name of the view that the save writes.
    var name = ""

    static let empty = TodayLayoutScreenModel(cards: [], availableCards: [], savedViews: [])

    var isEmpty: Bool {
        cards.isEmpty && savedViews.isEmpty && availableCards.isEmpty
    }

    mutating func add(_ card: TodayDashboardCard) {
        guard !cards.contains(where: { $0.id == card.id }) else { return }
        cards.append(card)
        availableCards.removeAll { $0.id == card.id }
    }

    /// A removed card goes back to the cards that the user can add.
    mutating func remove(atOffsets offsets: IndexSet) {
        availableCards.append(contentsOf: offsets.map { cards[$0] })
        cards.remove(atOffsets: offsets)
    }

    mutating func move(fromOffsets source: IndexSet, toOffset destination: Int) {
        cards.move(fromOffsets: source, toOffset: destination)
    }
}

struct TodayLayoutView: View {
    @Binding var model: TodayLayoutScreenModel
    let copy: Copy
    var canWrite: Bool = true
    let save: () -> Void

    struct Copy: Sendable {
        let title = DeliveryText(key: "today.layout.title", fallback: "Edit Today")
        let saved = DeliveryText(key: "today.layout.saved", fallback: "Saved views")
        let cards = DeliveryText(key: "today.layout.cards", fallback: "Cards on Today")
        let add = DeliveryText(key: "today.layout.add", fallback: "Add card")
        let name = DeliveryText(key: "today.layout.name", fallback: "View name")
        let save = DeliveryText(key: "today.layout.save", fallback: "Save view")
        let personal = DeliveryText(
            key: "today.layout.personal",
            fallback: "This order belongs to this user. The initial order comes from the role."
        )
    }

    var body: some View {
        Form {
            Section(copy.saved.localized()) {
                ForEach(model.savedViews) { savedView in
                    HStack {
                        Text(savedView.title)
                        Spacer()
                        if savedView.selected {
                            Image(systemName: "checkmark")
                                .accessibilityHidden(true)
                        }
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            Section(copy.name.localized()) {
                TextField(copy.name.localized(), text: $model.name)
                    .frame(minHeight: 44)
                    .accessibilityIdentifier("e56.name")
            }
            Section(copy.cards.localized()) {
                ForEach(model.cards) { card in
                    VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                        Text(card.title)
                            .font(.body)
                        Text(card.detail)
                            .font(.caption)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("e56.card.\(card.id)")
                }
                .onMove { source, destination in
                    model.move(fromOffsets: source, toOffset: destination)
                }
                .onDelete { offsets in
                    model.remove(atOffsets: offsets)
                }
            }
            Section(copy.add.localized()) {
                ForEach(model.availableCards.filter { available in
                    !model.cards.contains(where: { $0.id == available.id })
                }) { card in
                    Button {
                        model.add(card)
                    } label: {
                        Label(card.title, systemImage: "plus.circle")
                    }
                    .accessibilityIdentifier("e56.add.\(card.id)")
                }
            }
            Section {
                Callout(tone: .info, title: copy.personal.localized())
                Button(copy.save.localized(), action: save)
                    .buttonStyle(.gristoraPrimary)
                    .disabled(!canWrite)
                    .accessibilityIdentifier("e56.save")
            }
        }
        .environment(\.editMode, .constant(.active))
        .scrollContentBackground(.hidden)
    }
}

/// Store-driven E56 host. The server returns the layout; the device only edits
/// the draft and sends it back. The failed state shows the request ID.
struct TodayLayoutScreen: View {
    let store: TodayLayoutStore
    var copy: TodayLayoutView.Copy = .init()
    @State private var draft = TodayLayoutScreenModel.empty

    var body: some View {
        DeliveryScreen(title: copy.title, accessibilityID: "screen.e56") {
            DeliveryStateView(
                state: store.state,
                loading: DeliveryText(key: "today.layout.loading", fallback: "Loading Today"),
                empty: DeliveryText(key: "today.layout.empty", fallback: "No layout yet"),
                failure: DeliveryText(key: "today.layout.failed", fallback: "Could not load the layout")
            ) { ready in
                TodayLayoutView(model: $draft, copy: copy, canWrite: store.canWrite) {
                    Task { await store.save(draft) }
                }
                .task(id: ready) {
                    draft = ready
                }
            }
        }
        .task {
            if case .loading = store.state {
                await store.load()
            }
        }
        .newRetryDraft("dashboardview_create")
    }
}

#if DEBUG
#Preview("E56 · edit, light") {
    @Previewable @State var model = TodayLayoutScreenModel(
        cards: [
            TodayDashboardCard(id: "tasks", enabled: true, title: "Tasks", detail: "All batches, by time"),
            TodayDashboardCard(id: "late", enabled: true, title: "Overdue", detail: "Reading and step delays"),
            TodayDashboardCard(id: "tanks", enabled: true, title: "Tanks", detail: "Temperature and gravity"),
        ],
        availableCards: [
            TodayDashboardCard(id: "alerts", enabled: true, title: "Alerts", detail: "Priority order"),
            TodayDashboardCard(id: "stock", enabled: true, title: "Low stock", detail: "Below threshold"),
        ],
        savedViews: [
            TodaySavedView(id: "all", title: "All tasks", selected: true),
            TodaySavedView(id: "mine", title: "My tanks", selected: false),
        ]
    )
    NavigationStack {
        DeliveryScreen(
            title: TodayLayoutView.Copy().title,
            accessibilityID: "screen.e56"
        ) {
            TodayLayoutView(model: $model, copy: .init()) {}
        }
    }
}
#endif
