import SwiftUI

struct IPadE25YeastView: View {
    @State private var store: IPadE25YeastStore
    @State private var showingCreate = false

    init(store: IPadE25YeastStore) {
        _store = State(initialValue: store)
    }

    var body: some View {
        DeliveryScreen(
            title: DeliveryText(key: "e25.yeast.title", fallback: "Yeast"),
            accessibilityID: "screen.e25"
        ) {
            content
        }
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button {
                    showingCreate = true
                } label: {
                    Label(
                        DeliveryText(key: "e25.yeast.add", fallback: "Add harvest").localized(),
                        systemImage: "plus"
                    )
                }
                .accessibilityIdentifier("e25.yeast.add")
            }
        }
        .sheet(isPresented: $showingCreate) {
            IPadE25YeastCreateSheet(store: store)
        }
        .task {
            await store.loadIfNeeded()
        }
    }

    @ViewBuilder
    private var content: some View {
        if store.authorizationDenied {
            StateView(
                kind: .permission,
                title: DeliveryText(
                    key: "e25.yeast.permission.title",
                    fallback: "Permission needed"
                ).localized(),
                message: DeliveryText(
                    key: "e25.yeast.permission.message",
                    fallback: "You do not have permission to view yeast harvests."
                ).localized()
            )
        } else {
            DeliveryStateView(
                state: store.state,
                loading: DeliveryText(key: "e25.yeast.loading", fallback: "Loading harvests"),
                empty: DeliveryText(key: "e25.yeast.empty", fallback: "No harvests"),
                failure: DeliveryText(key: "e25.yeast.failure", fallback: "Could not load harvests")
            ) { harvests in
                harvestList(harvests)
            }
        }
    }

    private func harvestList(_ harvests: [IPadE25YeastHarvest]) -> some View {
        List(harvests) { harvest in
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(harvest.name)
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.label)
                if let harvestedAt = harvest.harvestedAt {
                    Text(harvestedAt)
                        .font(.caption)
                        .foregroundStyle(DemlemeColor.label2)
                }
                if let volumeL = harvest.volumeL {
                    Text("\(volumeL.formatted()) L")
                        .font(.subheadline)
                        .monospacedDigit()
                        .foregroundStyle(DemlemeColor.label)
                }
                if let notes = harvest.notes {
                    Text(notes)
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
            .padding(.vertical, DemlemeMetric.space1)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .accessibilityIdentifier("e25.yeast.list")
    }
}

private struct IPadE25YeastCreateSheet: View {
    let store: IPadE25YeastStore
    @Environment(\.dismiss) private var dismiss

    @State private var name = ""
    @State private var volume = ""
    @State private var notes = ""
    @State private var isSaving = false

    init(store: IPadE25YeastStore) {
        self.store = store
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField(
                        DeliveryText(key: "e25.yeast.field.name", fallback: "Name").localized(),
                        text: $name
                    )
                    .accessibilityIdentifier("e25.yeast.field.name")

                    TextField(
                        DeliveryText(key: "e25.yeast.field.volume", fallback: "Volume (L)").localized(),
                        text: $volume
                    )
                    .keyboardType(.decimalPad)
                    .accessibilityIdentifier("e25.yeast.field.volume")

                    TextField(
                        DeliveryText(key: "e25.yeast.field.notes", fallback: "Notes").localized(),
                        text: $notes
                    )
                    .accessibilityIdentifier("e25.yeast.field.notes")
                }
            }
            .navigationTitle(
                DeliveryText(key: "e25.yeast.new", fallback: "New harvest").localized()
            )
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(DeliveryText(key: "e25.yeast.cancel", fallback: "Cancel").localized()) {
                        dismiss()
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(DeliveryText(key: "e25.yeast.save", fallback: "Save").localized()) {
                        Task { await save() }
                    }
                    .disabled(isSaveDisabled)
                }
            }
        }
    }

    private var isSaveDisabled: Bool {
        isSaving || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    @MainActor
    private func save() async {
        isSaving = true
        defer { isSaving = false }
        let request = YeastHarvestCreateRequest(
            name: name.trimmingCharacters(in: .whitespacesAndNewlines),
            volumeL: Double(volume.replacingOccurrences(of: ",", with: ".")),
            notes: notes.isEmpty ? nil : notes
        )
        let success = await store.create(request)
        if success {
            dismiss()
        }
    }
}

#if DEBUG
#Preview("E25 yeast · ready") {
    NavigationStack {
        IPadE25YeastView(
            store: IPadE25YeastStore(
                service: FixtureYeastHarvestService(harvests: [
                    IPadE25YeastHarvest(
                        id: "1",
                        name: "House IPA",
                        harvestedAt: "2026-11-20",
                        volumeL: 0.5,
                        notes: "Second pull"
                    ),
                ])
            )
        )
    }
}

#Preview("E25 yeast · empty") {
    NavigationStack {
        IPadE25YeastView(
            store: IPadE25YeastStore(service: FixtureYeastHarvestService(harvests: []))
        )
    }
}
#endif
