import SwiftUI

/// The tank section of the batch summary. It shows only for an open batch without a tank.
struct TankPlacementView: View {
    @State private var store: TankPlacementStore
    @State private var isOpen = false

    init(service: any TankPlacementService, batchID: String) {
        _store = State(initialValue: TankPlacementStore(service: service, batchID: batchID))
    }

    /// A completed or cancelled batch gets no tank.
    static func isOffered(stage: String?) -> Bool {
        stage != nil && stage != "completed" && stage != "cancelled"
    }

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task { await store.load() }
        .sheet(
            isPresented: $isOpen,
            onDismiss: { Task { await store.load() } },
            content: { TankPlacementForm(store: store) }
        )
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .hidden:
            EmptyView()
        case .loading:
            ProgressView(UiText.text("tank_place.loading"))
        case .failed:
            Callout(
                tone: .error,
                title: UiText.text("tank_place.load_error"),
                action: CalloutAction(title: UiText.text("tank_place.retry")) { Task { await store.load() } }
            )
        case .ready(let tanks):
            if tanks.isEmpty {
                Text(UiText.text("tank_place.no_empty_tank"))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
            } else {
                Button {
                    isOpen = true
                } label: {
                    Text(UiText.text("tank_place.open"))
                        .frame(minHeight: 44)
                }
                .buttonStyle(.gristoraSecondary)
                .accessibilityIdentifier("e15.place_tank")
            }
        case .placed(let name):
            Callout(tone: .success, title: UiText.text("tank_place.placed", ["tank": name]))
                .accessibilityIdentifier("e15.placed_tank")
        }
    }
}

private struct TankPlacementForm: View {
    let store: TankPlacementStore
    @Environment(\.dismiss) private var dismiss
    @State private var chosen: String?
    @State private var volumeText = ""
    @State private var time = Date()

    var body: some View {
        NavigationStack {
            Form {
                fields
                if let notice = store.notice {
                    Text(noticeText(notice))
                        .foregroundStyle(DemlemeColor.label)
                        .accessibilityIdentifier("tank_place.error")
                }
                Button(action: submit) {
                    Text(UiText.text(store.isSaving ? "tank_place.submitting" : "tank_place.submit"))
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
                .disabled(tankID == nil || volume == nil || store.isSaving)
                .accessibilityIdentifier("tank_place.submit")
            }
            .navigationTitle(UiText.text("tank_place.open"))
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(UiText.text("tank_place.cancel")) { dismiss() }
                }
            }
        }
        .newRetryDraft("vessels_place")
        .onChange(of: store.phase) { _, phase in
            switch phase {
            case .placed, .hidden: dismiss()
            case .loading, .failed, .ready: break
            }
        }
    }

    @ViewBuilder
    private var fields: some View {
        Picker(UiText.text("tank_place.tank"), selection: $chosen) {
            Text(UiText.text("tank_place.choose")).tag(String?.none)
            ForEach(tanks) { tank in
                Text(tank.vesselName).tag(Optional(tank.id))
            }
        }
        TextField(UiText.text("tank_place.volume"), text: $volumeText)
            .keyboardType(.decimalPad)
            .accessibilityIdentifier("tank_place.volume")
        if !volumeText.isEmpty, volume == nil {
            Text(UiText.text("tank_place.volume_error"))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
        }
        DatePicker(UiText.text("tank_place.time"), selection: $time)
        Text(UiText.text("tank_place.past_note"))
            .font(.footnote)
            .foregroundStyle(DemlemeColor.label2)
    }

    private var tanks: [TankPlacementTank] {
        guard case .ready(let tanks) = store.phase else { return [] }
        return tanks
    }

    /// A tank that is no longer empty leaves the list.
    private var tankID: String? {
        tanks.contains { $0.id == chosen } ? chosen : nil
    }

    private var volume: Double? {
        DailyInput.positiveNumber(volumeText)
    }

    private func noticeText(_ failure: TankWriteFailure) -> String {
        if failure.status == 403 { return UiText.text("tank_place.forbidden") }
        return failure.message(prefix: "tank_place.error_code.", fallback: UiText.text("tank_place.error"))
    }

    private func submit() {
        guard let tankID, let volume else { return }
        Task { await store.place(vesselID: tankID, volumeL: volume, occurredAt: time) }
    }
}
