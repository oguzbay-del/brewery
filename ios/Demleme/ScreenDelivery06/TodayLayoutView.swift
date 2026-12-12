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
    let availableCards: [TodayDashboardCard]
    let savedViews: [TodaySavedView]

    static let empty = TodayLayoutScreenModel(cards: [], availableCards: [], savedViews: [])

    var isEmpty: Bool {
        cards.isEmpty && savedViews.isEmpty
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
            Section(copy.cards.localized()) {
                ForEach($model.cards) { $card in
                    Toggle(isOn: $card.enabled) {
                        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                            Text(card.title)
                                .font(.body)
                            Text(card.detail)
                                .font(.caption)
                                .foregroundStyle(DemlemeColor.label2)
                        }
                    }
                    .accessibilityIdentifier("e56.card.\(card.id)")
                }
                .onMove { source, destination in
                    model.cards.move(fromOffsets: source, toOffset: destination)
                }
            }
            Section(copy.add.localized()) {
                ForEach(model.availableCards.filter { available in
                    !model.cards.contains(where: { $0.id == available.id })
                }) { card in
                    Button {
                        model.cards.append(card)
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
