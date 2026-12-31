import SwiftUI

struct IPadE25YeastView: View {
    @State private var store: IPadE25YeastStore
    @State private var showingCreate = false
    /// The batches of the harvest form. `nil` shows a field for the batch id (previews).
    private let loadBatches: BatchOptionsLoad?

    init(store: IPadE25YeastStore, loadBatches: BatchOptionsLoad? = nil) {
        _store = State(initialValue: store)
        self.loadBatches = loadBatches
    }

    var body: some View {
        DeliveryScreen(
            title: DeliveryText(key: "e25.title", fallback: "Yeast"),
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
                        DeliveryText(key: "e25.add", fallback: "Add harvest").localized(),
                        systemImage: "plus"
                    )
                }
                .accessibilityIdentifier("e25.add")
            }
        }
        .sheet(isPresented: $showingCreate) {
            IPadE25YeastCreateSheet(store: store, loadBatches: loadBatches)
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
                    key: "e25.permission.title",
                    fallback: "Permission needed"
                ).localized(),
                message: DeliveryText(
                    key: "e25.permission.message",
                    fallback: "You do not have permission to view yeast harvests."
                ).localized()
            )
        } else {
            DeliveryStateView(
                state: store.state,
                loading: DeliveryText(key: "e25.loading", fallback: "Loading harvests"),
                empty: DeliveryText(key: "e25.empty", fallback: "No harvests"),
                failure: DeliveryText(key: "e25.failure", fallback: "Could not load harvests")
            ) { harvests in
                harvestList(harvests)
            }
        }
    }

    private func harvestList(_ harvests: [IPadE25YeastHarvest]) -> some View {
        List(harvests) { harvest in
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(
                    harvest.harvestedAt.formatted(date: .abbreviated, time: .shortened)
                )
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
                Text("\(harvest.amountMl.formatted()) ml · G\(harvest.generation)")
                    .font(.subheadline)
                    .monospacedDigit()
                    .foregroundStyle(DemlemeColor.label)
                if let viability = harvest.viabilityPct {
                    Text("\(viability.formatted())%")
                        .font(.caption)
                        .monospacedDigit()
                        .foregroundStyle(DemlemeColor.label2)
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
        .accessibilityIdentifier("e25.list")
    }
}

private struct IPadE25YeastCreateSheet: View {
    let store: IPadE25YeastStore
    let loadBatches: BatchOptionsLoad?
    @Environment(\.dismiss) private var dismiss
    @State private var batches = RecordLoader<[BatchOption]>()

    @State private var batchID = ""
    @State private var amount = ""
    @State private var generation = "0"
    @State private var viability = ""
    @State private var notes = ""
    @State private var isSaving = false
    // One time for each form: a repeat after a lost answer must send the same body.
    @State private var harvestedAt = Date()

    init(store: IPadE25YeastStore, loadBatches: BatchOptionsLoad?) {
        self.store = store
        self.loadBatches = loadBatches
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    batchInput
                    field("e25.amount", "Amount (ml)", text: $amount, id: "e25.field.amount")
                        .keyboardType(.decimalPad)
                    field("e25.generation", "Source generation", text: $generation, id: "e25.field.generation")
                        .keyboardType(.numberPad)
                    field("e25.viability", "Viability (%)", text: $viability, id: "e25.field.viability")
                        .keyboardType(.decimalPad)
                    field("e25.notes", "Notes", text: $notes, id: "e25.field.notes")
                }
            }
            .navigationTitle(DeliveryText(key: "e25.new", fallback: "New harvest").localized())
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(DeliveryText(key: "e25.cancel", fallback: "Cancel").localized()) {
                        dismiss()
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(DeliveryText(key: "e25.save", fallback: "Save").localized()) {
                        Task { await save() }
                    }
                    .disabled(isSaving || draft == nil)
                }
            }
        }
        .newRetryDraft("yeast_harvest_create")
        .task { await readBatches() }
    }

    @ViewBuilder
    private var batchInput: some View {
        if loadBatches == nil {
            field("e25.batch", "Batch ID", text: $batchID, id: "e25.field.batch")
                .autocorrectionDisabled()
                .textInputAutocapitalization(.never)
        } else {
            batchPicker
        }
    }

    @ViewBuilder
    private var batchPicker: some View {
        switch batches.load {
        case .loading:
            ProgressView(UiText.text("daily.loading"))
        case .denied, .failed:
            Callout(
                tone: .error,
                title: UiText.text("daily.error"),
                action: CalloutAction(title: UiText.text("daily.retry")) {
                    Task { await readBatches() }
                }
            )
        case let .ready(options):
            Picker(RecordText.text("yeast.batch"), selection: $batchID) {
                Text(RecordText.text("yeast.batch_placeholder")).tag("")
                ForEach(options) { batch in
                    Text(batch.title).tag(batch.id)
                }
            }
            .accessibilityIdentifier("e25.field.batch")
        }
    }

    /// A planned or cancelled batch has no yeast to harvest.
    private func readBatches() async {
        guard let loadBatches else { return }
        await batches.run { try await loadBatches().filter(\.canHarvest) }
    }

    private func field(
        _ key: String,
        _ fallback: String,
        text: Binding<String>,
        id: String
    ) -> some View {
        TextField(DeliveryText(key: key, fallback: fallback).localized(), text: text)
            .accessibilityIdentifier(id)
    }

    private static func number(_ text: String) -> Double? {
        DailyInput.amount(text)
    }

    private var draft: YeastHarvestCreateRequest? {
        let batch = batchID.trimmingCharacters(in: .whitespacesAndNewlines)
        guard UUID(uuidString: batch) != nil,
              let amountMl = Self.number(amount), amountMl > 0,
              let source = Int(generation.trimmingCharacters(in: .whitespaces)), source >= 0,
              viabilityIsValid
        else {
            return nil
        }
        return YeastHarvestCreateRequest(
            batchID: batch.lowercased(),
            harvestedAt: harvestedAt,
            amountMl: amountMl,
            sourceGeneration: source,
            viabilityPct: viabilityPct,
            notes: notes.isEmpty ? nil : notes
        )
    }

    private var viabilityPct: Double? {
        Self.number(viability)
    }

    // Empty viability is valid (no value); unreadable input is not.
    private var viabilityIsValid: Bool {
        viability.trimmingCharacters(in: .whitespaces).isEmpty || viabilityPct != nil
    }

    @MainActor
    private func save() async {
        guard let request = draft else {
            return
        }
        isSaving = true
        defer { isSaving = false }
        if await store.create(request) {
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
                        batchID: "0192f1c0-7a3b-7000-8000-00000000000c",
                        generation: 2,
                        amountMl: 250,
                        harvestedAt: Date(timeIntervalSince1970: 1_795_000_000),
                        viabilityPct: 92,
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
