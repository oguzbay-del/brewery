import SwiftUI

struct ModeFeature: Identifiable, Sendable, Equatable {
    let id: String
    let name: String
    let detail: String
    let access: ModuleAccess
}

struct ModeSeparationModel: Sendable, Equatable {
    let currentMode: KatalogMode
    let homeFeatures: [ModeFeature]
    let breweryFeatures: [ModeFeature]
}

struct ModeSeparationView: View {
    let store: ModeSeparationStore
    let copy: Copy

    struct Copy: Sendable {
        let title = DeliveryText(key: "mode.title", fallback: "Mode")
        let current = DeliveryText(key: "mode.current", fallback: "Current mode")
        let home = DeliveryText(key: "mode.home", fallback: "Home")
        let brewery = DeliveryText(key: "mode.brewery", fallback: "Business")
        let homeFeatures = DeliveryText(key: "mode.home_features", fallback: "Available in Home")
        let breweryOnly = DeliveryText(key: "mode.brewery_only", fallback: "Business only")
        let on = DeliveryText(key: "mode.on", fallback: "On")
        let off = DeliveryText(key: "mode.off", fallback: "Off")
        let readOnly = DeliveryText(key: "mode.read_only", fallback: "Read only")
        let loading = DeliveryText(key: "mode.loading", fallback: "Loading")
        let empty = DeliveryText(key: "mode.empty", fallback: "No features")
        let failure = DeliveryText(key: "mode.failure", fallback: "Could not load the mode")
        let save = DeliveryText(key: "mode.save", fallback: "Save")
        let saving = DeliveryText(key: "mode.saving", fallback: "Saving")
        let readOnlyNote = DeliveryText(
            key: "mode.read_only_note",
            fallback: "You cannot change this mode."
        )
        let retention = DeliveryText(
            key: "mode.retention",
            fallback: "Changing mode does not delete records. The server controls account and workspace rules."
        )
    }

    var body: some View {
        DeliveryScreen(title: copy.title, accessibilityID: "screen.e58") {
            DeliveryStateView(
                state: store.phase,
                loading: copy.loading,
                empty: copy.empty,
                failure: copy.failure
            ) { snapshot in
                content(snapshot)
            }
        }
        .task {
            if case .loading = store.phase {
                await store.load()
            }
        }
    }

    private func content(_ snapshot: ModeSeparationSnapshot) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space5) {
                LabeledContent(
                    copy.current.localized(),
                    value: snapshot.currentMode == .home ? copy.home.localized() : copy.brewery.localized()
                )
                .padding(DemlemeMetric.space3)
                .background(
                    DemlemeColor.card,
                    in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
                )
                featureSection(title: copy.homeFeatures, features: snapshot.homeFeatures)
                featureSection(title: copy.breweryOnly, features: snapshot.breweryFeatures)
                Callout(tone: .info, title: copy.retention.localized())
                saveSection(snapshot)
            }
        }
    }

    private func saveSection(_ snapshot: ModeSeparationSnapshot) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Button {
                Task { await store.save() }
            } label: {
                Text(store.isSaving ? copy.saving.localized() : copy.save.localized())
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .disabled(!snapshot.canWrite || store.isSaving)
            .accessibilityIdentifier("e58.save")

            if !snapshot.canWrite {
                Text(copy.readOnlyNote.localized())
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                    .accessibilityIdentifier("e58.read_only_note")
            }
            if let requestID = store.saveRequestID {
                Text(requestID)
                    .font(.caption)
                    .textSelection(.enabled)
                    .accessibilityIdentifier("e58.save.request_id")
            }
        }
    }

    private func featureSection(title: DeliveryText, features: [ModeFeature]) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(title.localized())
                .font(.headline)
            ForEach(features) { feature in
                HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space3) {
                    VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                        Text(feature.name)
                            .font(.body.weight(.medium))
                        Text(feature.detail)
                            .font(.caption)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                    Spacer(minLength: 0)
                    StatusBadge(
                        tone: badgeTone(feature.access),
                        label: accessText(feature.access),
                        systemImage: accessImage(feature.access)
                    )
                }
                .padding(.vertical, DemlemeMetric.space1)
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("e58.feature.\(feature.id)")
            }
        }
        .padding(DemlemeMetric.space3)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
    }

    private func badgeTone(_ access: ModuleAccess) -> GristoraTone {
        switch access {
        case .on: .ok
        case .readOnly, .loading, .unknown: .info
        case .off: .neutral
        }
    }

    private func accessText(_ access: ModuleAccess) -> String {
        switch access {
        case .on: copy.on.localized()
        case .readOnly: copy.readOnly.localized()
        case .off: copy.off.localized()
        case .loading, .unknown: UiText.text("modules.loading")
        }
    }

    private func accessImage(_ access: ModuleAccess) -> String {
        switch access {
        case .on: "checkmark.circle"
        case .readOnly: "lock.circle"
        case .off: "minus.circle"
        case .loading, .unknown: "questionmark.circle"
        }
    }
}

extension ModeSeparationView {
    /// Preview and snapshot initializer. It keeps the names used by the
    /// existing previews (`model:` and `copy:`).
    init(model: ModeSeparationModel, copy: Copy) {
        let snapshot = ModeSeparationSnapshot(model: model, canWrite: false)
        self.init(
            store: ModeSeparationStore(
                service: StaticModeSeparationService(snapshot: snapshot),
                initial: .ready(snapshot)
            ),
            copy: copy
        )
    }
}

#if DEBUG
#Preview("E58 · Home and modules") {
    NavigationStack {
        ModeSeparationView(
            model: ModeSeparationModel(
                currentMode: .home,
                homeFeatures: [
                    ModeFeature(id: "yeast", name: "Yeast management", detail: "Harvest and vitality", access: .on),
                    ModeFeature(id: "cost", name: "Batch cost", detail: "Batch and per-litre cost", access: .off),
                ],
                breweryFeatures: [
                    ModeFeature(id: "production", name: "Production", detail: "Today and operator view", access: .off),
                ]
            ),
            copy: .init()
        )
    }
}
#endif
