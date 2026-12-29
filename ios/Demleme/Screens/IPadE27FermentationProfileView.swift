import SwiftUI

struct IPadE27FermentationProfileView: View {
    let service: FermentationProfileService

    @State private var listStore = FermentationProfileStore<[FermentationProfileSummary]>()

    var body: some View {
        DeliveryScreen(
            title: DeliveryText(key: "e27.title", fallback: "Fermentation Profiles"),
            accessibilityID: "screen.e27"
        ) {
            content
        }
        .task { await load() }
        .newRetryDraft("fermentation_profiles_create")
    }

    @ViewBuilder
    private var content: some View {
        if listStore.isPermissionDenied {
            permissionView
        } else {
            DeliveryStateView(
                state: listStore.state,
                loading: DeliveryText(key: "e27.loading", fallback: "Loading profiles"),
                empty: DeliveryText(key: "e27.empty", fallback: "No fermentation profiles"),
                failure: DeliveryText(
                    key: "e27.failed",
                    fallback: "Could not load fermentation profiles"
                )
            ) { profiles in
                profileList(profiles)
            }
        }
    }

    private var permissionView: some View {
        StateView(
            kind: .permission,
            title: DeliveryText(
                key: "e27.permission.title",
                fallback: "No access"
            ).localized(),
            message: DeliveryText(
                key: "e27.permission.message",
                fallback: "You do not have permission to view fermentation profiles."
            ).localized(),
            actionTitle: nil,
            action: nil
        )
    }

    private func profileList(_ profiles: [FermentationProfileSummary]) -> some View {
        List(profiles) { profile in
            NavigationLink {
                IPadE27FermentationProfileDetailView(service: service, profileID: profile.id)
            } label: {
                profileRow(profile)
            }
        }
        .listStyle(.insetGrouped)
        .accessibilityIdentifier("e27.list")
    }

    private func profileRow(_ profile: FermentationProfileSummary) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(profile.name)
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
            HStack(spacing: DemlemeMetric.space2) {
                Text(stepsText(profile.stepCount))
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
                if let updatedAt = profile.updatedAt {
                    Text(updatedAt)
                        .font(.caption)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
        }
        .padding(.vertical, DemlemeMetric.space1)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func stepsText(_ count: Int) -> String {
        let format = DeliveryText(key: "e27.steps.count", fallback: "%d steps").localized()
        return String(format: format, count)
    }

    @MainActor
    private func load() async {
        await listStore.run(isEmpty: { $0.isEmpty }, {
            try await service.list()
        })
    }
}

struct IPadE27FermentationProfileDetailView: View {
    let service: FermentationProfileService
    let profileID: String

    @State private var detailStore = FermentationProfileStore<FermentationProfileDetail>()
    @State private var name = ""
    @State private var saveError: String?
    @State private var showHistory = false

    var body: some View {
        DeliveryScreen(
            title: DeliveryText(key: "e27.detail.title", fallback: "Profile"),
            accessibilityID: "screen.e27.detail"
        ) {
            detailContent
        }
        .task { await load() }
        .sheet(isPresented: $showHistory) {
            NavigationStack {
                IPadE27FermentationProfileHistoryView(service: service, profileID: profileID)
            }
        }
        .onChange(of: showHistory) { _, isShowing in
            if !isShowing {
                Task { await load() }
            }
        }
    }

    @ViewBuilder
    private var detailContent: some View {
        if detailStore.isPermissionDenied {
            StateView(
                kind: .permission,
                title: DeliveryText(
                    key: "e27.permission.title",
                    fallback: "No access"
                ).localized(),
                message: DeliveryText(
                    key: "e27.permission.message",
                    fallback: "You do not have permission to view this profile."
                ).localized(),
                actionTitle: nil,
                action: nil
            )
        } else {
            DeliveryStateView(
                state: detailStore.state,
                loading: DeliveryText(key: "e27.detail.loading", fallback: "Loading profile"),
                empty: DeliveryText(key: "e27.detail.empty", fallback: "No profile"),
                failure: DeliveryText(
                    key: "e27.detail.failed",
                    fallback: "Could not load the profile"
                )
            ) { detail in
                detailForm(detail)
            }
        }
    }

    private func detailForm(_ detail: FermentationProfileDetail) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                nameField

                VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
                    Text(DeliveryText(key: "e27.steps.title", fallback: "Steps").localized())
                        .font(.headline)
                        .foregroundStyle(DemlemeColor.label)
                    ForEach(detail.steps) { step in
                        stepCard(step)
                    }
                }

                HStack(spacing: DemlemeMetric.space3) {
                    Button(DeliveryText(key: "e27.save", fallback: "Save").localized()) {
                        Task { await save(detail) }
                    }
                    .buttonStyle(.gristoraPrimary)
                    .accessibilityIdentifier("e27.action.save")

                    Button(DeliveryText(key: "e27.history", fallback: "History").localized()) {
                        showHistory = true
                    }
                    .buttonStyle(.gristoraSecondary)
                    .accessibilityIdentifier("e27.action.history")
                }

                if let saveError {
                    Text(saveError)
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.red)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityIdentifier("e27.detail.content")
    }

    private var nameField: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(DeliveryText(key: "e27.field.name", fallback: "Name").localized())
                .font(.caption)
                .foregroundStyle(DemlemeColor.label2)
            TextField(
                DeliveryText(key: "e27.field.name", fallback: "Name").localized(),
                text: $name
            )
            .textFieldStyle(.roundedBorder)
            .accessibilityIdentifier("e27.input.name")
        }
    }

    private func stepCard(_ step: FermentationProfileStep) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(step.name)
                .font(.body.weight(.medium))
                .foregroundStyle(DemlemeColor.label)
            HStack(spacing: DemlemeMetric.space3) {
                if let temperature = step.temperatureC {
                    valueText(temperature, unit: "°C")
                }
                if let duration = step.durationHours {
                    valueText(duration, unit: "h")
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(DemlemeMetric.space3)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
        .accessibilityElement(children: .combine)
    }

    private func valueText(_ value: Double, unit: String) -> some View {
        Text("\(String(format: "%.1f", value)) \(unit)")
            .font(.callout)
            .monospacedDigit()
            .foregroundStyle(DemlemeColor.label2)
    }

    @MainActor
    private func load() async {
        await detailStore.run(isEmpty: { _ in false }, {
            try await service.get(id: profileID)
        })
        if case .ready(let detail) = detailStore.state {
            name = detail.name
        }
    }

    @MainActor
    private func save(_ detail: FermentationProfileDetail) async {
        saveError = nil
        let input = FermentationProfileUpdateInput(
            name: name,
            notes: detail.notes,
            steps: detail.steps.map { FermentationProfileStepInput(step: $0) },
            version: detail.version
        )
        do {
            detailStore.apply(try await service.update(id: profileID, input))
        } catch {
            // The form and the typed name stay on the screen.
            saveError = DeliveryText(
                key: "e27.save.failed",
                fallback: "Could not save the profile"
            ).localized()
        }
    }
}

private struct IPadE27FermentationProfileHistoryView: View {
    let service: FermentationProfileService
    let profileID: String

    @Environment(\.dismiss) private var dismiss
    @State private var store = FermentationProfileStore<[FermentationProfileVersion]>()
    @State private var restoreError: String?

    var body: some View {
        DeliveryScreen(
            title: DeliveryText(key: "e27.history.title", fallback: "History"),
            accessibilityID: "screen.e27.history"
        ) {
            historyContent
        }
        .task { await load() }
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button(DeliveryText(key: "e27.close", fallback: "Close").localized()) {
                    dismiss()
                }
            }
        }
    }

    @ViewBuilder
    private var historyContent: some View {
        if store.isPermissionDenied {
            StateView(
                kind: .permission,
                title: DeliveryText(
                    key: "e27.permission.title",
                    fallback: "No access"
                ).localized(),
                message: DeliveryText(
                    key: "e27.permission.message",
                    fallback: "You do not have permission to view this history."
                ).localized(),
                actionTitle: nil,
                action: nil
            )
        } else {
            if let restoreError {
                Callout(tone: .error, title: restoreError)
            }
            DeliveryStateView(
                state: store.state,
                loading: DeliveryText(key: "e27.history.loading", fallback: "Loading history"),
                empty: DeliveryText(key: "e27.history.empty", fallback: "No history"),
                failure: DeliveryText(
                    key: "e27.history.failed",
                    fallback: "Could not load the history"
                )
            ) { versions in
                historyList(versions)
            }
        }
    }

    private func historyList(_ versions: [FermentationProfileVersion]) -> some View {
        List(versions) { version in
            HStack(spacing: DemlemeMetric.space3) {
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(versionLabel(version.version))
                        .font(.headline)
                        .foregroundStyle(DemlemeColor.label)
                    if let note = version.note {
                        Text(note)
                            .font(.caption)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                }
                Spacer()
                Button(DeliveryText(key: "e27.restore", fallback: "Restore").localized()) {
                    Task { await restore(version.id) }
                }
                .buttonStyle(.bordered)
                .accessibilityIdentifier("e27.action.restore.\(version.version)")
            }
        }
        .listStyle(.insetGrouped)
        .accessibilityIdentifier("e27.history.list")
    }

    private func versionLabel(_ value: Int) -> String {
        let format = DeliveryText(key: "e27.version", fallback: "Version %d").localized()
        return String(format: format, value)
    }

    @MainActor
    private func load() async {
        await store.run(isEmpty: { $0.isEmpty }, {
            try await service.history(id: profileID)
        })
    }

    @MainActor
    private func restore(_ historyID: String) async {
        restoreError = nil
        do {
            _ = try await service.restore(id: profileID, historyID: historyID)
            dismiss()
        } catch {
            restoreError = DeliveryText(
                key: "e27.restore.failed",
                fallback: "Could not restore the profile"
            ).localized()
        }
    }
}

#if DEBUG
#Preview("E27 · profiles") {
    NavigationStack {
        IPadE27FermentationProfileView(service: FixtureFermentationProfileService.sample)
    }
}
#endif
