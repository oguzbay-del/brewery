import SwiftUI

/// E10 (`pane-ob`) workspace step: a signed-in user without a workspace creates one (T3.7).
///
/// The form sends `POST /v1/workspaces`. The server validates every value and seeds the roles.
struct WorkspaceSetupView: View {
    @State private var store: WorkspaceSetupStore
    /// Called once with the new workspace. The shell then loads the modules and opens the tabs.
    let onCreated: (WorkspaceContext) -> Void

    init(store: WorkspaceSetupStore, onCreated: @escaping (WorkspaceContext) -> Void) {
        _store = State(initialValue: store)
        self.onCreated = onCreated
    }

    var body: some View {
        NavigationStack {
            Form {
                nameSection
                modeSection
                placeSection
                submitSection
            }
            .navigationTitle(WorkspaceSetupText.text("title"))
            .onChange(of: store.phase) { _, phase in
                if case let .created(context) = phase { onCreated(context) }
            }
        }
        .accessibilityIdentifier("workspace_setup.screen")
    }

    private var nameSection: some View {
        @Bindable var store = store
        return Section {
            TextField(
                WorkspaceSetupText.text("name"),
                text: $store.name,
                prompt: Text(WorkspaceSetupText.text("name_placeholder"))
            )
            .textInputAutocapitalization(.words)
            .accessibilityIdentifier("workspace_setup.name")
        } header: {
            Text(WorkspaceSetupText.text("subtitle"))
        }
    }

    private var modeSection: some View {
        @Bindable var store = store
        return Section {
            Picker(WorkspaceSetupText.text("mode"), selection: $store.mode) {
                ForEach(WorkspaceCreateInput.Mode.allCases, id: \.self) { mode in
                    VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                        Text(WorkspaceSetupText.text("mode_\(mode.rawValue)"))
                        Text(WorkspaceSetupText.text("mode_\(mode.rawValue)_detail"))
                            .font(.footnote)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                    .tag(mode)
                }
            }
            .pickerStyle(.inline)
            .accessibilityIdentifier("workspace_setup.mode")
        } header: {
            Text(WorkspaceSetupText.text("mode"))
        } footer: {
            Text(WorkspaceSetupText.text("mode_note"))
        }
    }

    private var placeSection: some View {
        @Bindable var store = store
        return Section {
            Picker(WorkspaceSetupText.text("region"), selection: $store.region) {
                ForEach(WorkspaceCreateInput.Region.allCases, id: \.self) { region in
                    Text(WorkspaceSetupText.text("region_\(region.rawValue)")).tag(region)
                }
            }
            .accessibilityIdentifier("workspace_setup.region")
            Picker(WorkspaceSetupText.text("country"), selection: $store.country) {
                ForEach(Self.countryCodes(including: store.country), id: \.self) { code in
                    Text(WorkspaceSetupText.countryName(code)).tag(code)
                }
            }
            .pickerStyle(.navigationLink)
            .accessibilityIdentifier("workspace_setup.country")
            Picker(WorkspaceSetupText.text("time_zone"), selection: $store.timeZone) {
                ForEach(Self.timeZones(including: store.timeZone), id: \.self) { zone in
                    Text(zone).tag(zone)
                }
            }
            .pickerStyle(.navigationLink)
            .accessibilityIdentifier("workspace_setup.time_zone")
        }
    }

    private var submitSection: some View {
        Section {
            status
            Button {
                Task { await store.submit() }
            } label: {
                Text(WorkspaceSetupText.text(store.phase == .saving ? "creating" : "create"))
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(!store.canSubmit)
            .accessibilityIdentifier("workspace_setup.create")
        }
        .listRowBackground(Color.clear)
    }

    @ViewBuilder
    private var status: some View {
        switch store.phase {
        case .editing, .created:
            EmptyView()
        case .saving:
            ProgressView(WorkspaceSetupText.text("creating"))
                .accessibilityIdentifier("workspace_setup.saving")
        case .invalid:
            Callout(tone: .error, title: WorkspaceSetupText.text("invalid"))
                .accessibilityIdentifier("workspace_setup.invalid")
        case let .failed(code):
            Callout(
                tone: .error,
                title: WorkspaceSetupText.text(code == "conflict" ? "limit" : "failed"),
                action: CalloutAction(title: WorkspaceSetupText.text("retry")) {
                    Task { await store.submit() }
                }
            )
            .accessibilityIdentifier("workspace_setup.error")
        }
    }

    /// ISO country codes from the system, sorted by the display name.
    static func countryCodes(including current: String) -> [String] {
        var codes = Locale.Region.isoRegions
            .map(\.identifier)
            .filter { $0.count == 2 && $0.allSatisfy(\.isLetter) }
        if !codes.contains(current) { codes.append(current) }
        return codes.sorted { WorkspaceSetupText.countryName($0) < WorkspaceSetupText.countryName($1) }
    }

    /// IANA time zone names from the system.
    static func timeZones(including current: String) -> [String] {
        var zones = TimeZone.knownTimeZoneIdentifiers
        if !zones.contains(current) { zones.append(current) }
        return zones.sorted()
    }
}
