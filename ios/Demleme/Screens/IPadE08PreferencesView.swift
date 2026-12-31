import SwiftUI

/// E08 (`pane-st`) on the iPad: appearance, units and the personal notification preferences.
/// The appearance stays on the device. The server stores the other choices.
struct IPadE08PreferencesView: View {
    @State private var store: IPadE08SettingsStore
    @AppStorage("phone.appearance") private var appearanceValue = PhoneAppearance.system.rawValue

    private let loadNotificationPreferences: () async throws -> PhoneNotificationPreferences
    private let saveNotificationPreferences: (PhoneNotificationPreferencesBody) async throws -> Void
    /// `nil` hides the calculation values.
    @State private var calculation: CalculationSettingsStore?

    @MainActor
    init(
        service: any IPadE08SettingsService,
        loadNotificationPreferences: @escaping @Sendable () async throws -> PhoneNotificationPreferences,
        saveNotificationPreferences: @escaping @Sendable (PhoneNotificationPreferencesBody) async throws -> Void,
        calculation: (any CalculationSettingsService)? = nil
    ) {
        _store = State(initialValue: IPadE08SettingsStore(service: service))
        self.loadNotificationPreferences = loadNotificationPreferences
        self.saveNotificationPreferences = saveNotificationPreferences
        _calculation = State(initialValue: calculation.map { CalculationSettingsStore(service: $0) })
    }

    var body: some View {
        Form {
            appearanceSection
            unitSection
            if let calculation {
                IPadE08CalculationSection(store: calculation)
            }
            PhoneNotificationPreferencesEditor(
                text: .catalog,
                errorText: { LoadFailureText.message($0) },
                load: loadNotificationPreferences,
                save: saveNotificationPreferences
            )
        }
        .navigationTitle(UiText.text("e08.title"))
        .accessibilityIdentifier("screen.e08.preferences")
        .task { await store.load() }
        .task { await calculation?.load() }
    }

    private var appearanceSection: some View {
        Section(UiText.text("theme.label")) {
            Picker(UiText.text("theme.label"), selection: $appearanceValue) {
                ForEach(PhoneAppearance.allCases) { appearance in
                    Text(UiText.text("theme.\(appearance.rawValue)")).tag(appearance.rawValue)
                }
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("e08.appearance")
        }
    }

    private var unitSection: some View {
        Section(UiText.text("unit_settings.title")) {
            switch store.phase {
            case .loading:
                ProgressView(UiText.text("unit_settings.loading"))
            case .denied:
                Callout(tone: .error, title: UiText.text("unit_settings.denied"))
            case .failed:
                Callout(
                    tone: .error,
                    title: UiText.text("unit_settings.load_error"),
                    action: CalloutAction(title: UiText.text("unit_settings.retry")) {
                        Task { await store.load() }
                    }
                )
            case .ready:
                ForEach(IPadE08Unit.allCases, id: \.self) { unitPicker($0) }
                notice
            }
        }
    }

    private func unitPicker(_ unit: IPadE08Unit) -> some View {
        let selection = Binding(
            get: { store.value(of: unit) ?? "" },
            set: { value in
                let change = IPadE08Change(unit: unit, value: value.isEmpty ? nil : value)
                Task { await store.save(change) }
            }
        )
        return Picker(UiText.text("unit_settings.\(unit.rawValue)"), selection: selection) {
            Text(UiText.text("unit_settings.region_default")).tag("")
            ForEach(unit.options, id: \.self) { option in
                Text(UiText.text("unit_settings.\(option)")).tag(option)
            }
        }
        .disabled(store.notice == .saving)
        .accessibilityIdentifier("e08.unit.\(unit.rawValue)")
    }

    @ViewBuilder
    private var notice: some View {
        switch store.notice {
        case nil: EmptyView()
        case .saving?: ProgressView(UiText.text("unit_settings.saving"))
        case .saved?: Callout(tone: .success, title: UiText.text("unit_settings.saved"))
        case .changedElsewhere?:
            Callout(tone: .warning, title: UiText.text("unit_settings.changed_elsewhere"))
        case .denied?: Callout(tone: .error, title: UiText.text("unit_settings.denied"))
        case .failed?:
            Callout(
                tone: .error,
                title: UiText.text("unit_settings.save_failed"),
                action: CalloutAction(title: UiText.text("unit_settings.retry")) {
                    guard let change = store.unsaved else { return }
                    Task { await store.save(change) }
                }
            )
        }
    }
}
