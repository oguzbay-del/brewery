import SwiftUI
import UIKit

/// Settings › Shared device (E40, `pane-us`). iPad only.
struct SharedDeviceSettingsView: View {
    @State private var store: SharedDeviceSettingsStore
    @State private var ceremonies = SystemSignInCeremonies()
    @State private var pin = ""
    @State private var revoking: SharedDeviceRecord?

    init(store: SharedDeviceSettingsStore) {
        _store = State(initialValue: store)
    }

    init(api: APIClient, workspace: WorkspaceResolver, mode: SharedDeviceMode) {
        self.init(store: SharedDeviceSettingsStore(
            mode: mode,
            service: LiveSharedDeviceAdminService(api: api, workspace: workspace),
            access: .live(api: api),
            deviceName: UIDevice.current.name
        ))
    }

    var body: some View {
        Form {
            switch store.phase {
            case .loading:
                ProgressView(UiText.text("daily.loading"))
                    .accessibilityIdentifier("shared_device.settings.loading")
            case .failed:
                Callout(
                    tone: .error,
                    title: UiText.text("shared_device.settings_error"),
                    action: CalloutAction(title: UiText.text("shared_device.retry")) {
                        Task { await store.load() }
                    }
                )
                .accessibilityIdentifier("shared_device.settings.failed")
            case .ready:
                ready
            }
        }
        .navigationTitle(UiText.text("shared_device.mode_title"))
        .task { await store.load() }
        .alert(
            UiText.text("shared_device.turn_off_title"),
            isPresented: Binding(get: { revoking != nil }, set: { if !$0 { revoking = nil } }),
            presenting: revoking
        ) { device in
            Button(UiText.text("shared_device.turn_off"), role: .destructive) {
                Task { await store.revoke(device) }
            }
            Button(UiText.text("common.cancel"), role: .cancel) {}
        } message: { device in
            Text(UiText.text("shared_device.turn_off_body", ["name": device.name]))
        }
        .accessibilityIdentifier("screen.e40.settings")
    }

    @ViewBuilder
    private var ready: some View {
        if let identity = store.mode.identity {
            onSection(identity)
        } else {
            Section {
                Text(UiText.text("shared_device.intro"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            pinSection
            if store.canManage { turnOnSection }
        }
        if let message {
            Section {
                Callout(tone: .error, title: message)
                    .accessibilityIdentifier("shared_device.settings.message")
            }
        }
        if store.canManage {
            devicesSection
        } else {
            Section {
                Text(UiText.text("shared_device.manage_denied"))
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
    }

    private func onSection(_ identity: SharedDeviceIdentity) -> some View {
        Section(UiText.text("shared_device.this_device")) {
            Callout(tone: .info, title: UiText.text("shared_device.is_on"))
            LabeledContent(UiText.text("shared_device.device_name"), value: identity.name)
            LabeledContent(
                UiText.text("shared_device.idle_lock"),
                value: Self.minutes(identity.idleTimeoutMin)
            )
            Button(UiText.text("shared_device.switch_user")) { store.mode.lock() }
                .buttonStyle(.gristoraSecondary)
                .accessibilityIdentifier("shared_device.settings.lock")
        }
    }

    private var pinSection: some View {
        Section(UiText.text("invitation.pin_label")) {
            Text(UiText.text("invitation.pin_hint"))
                .foregroundStyle(DemlemeColor.label2)
            SecureField(UiText.text("invitation.pin_label"), text: $pin)
                .keyboardType(.numberPad)
                .frame(minHeight: DemlemeMetric.tapMin)
                .accessibilityIdentifier("shared_device.settings.pin")
            switch store.pinState {
            case .idle: EmptyView()
            case .saving: ProgressView(UiText.text("daily.loading"))
            case .saved: Callout(tone: .success, title: UiText.text("invitation.pin_saved"))
            case .invalid: Callout(tone: .error, title: UiText.text("invitation.pin_invalid"))
            case .failed: Callout(tone: .error, title: UiText.text("invitation.pin_error"))
            }
            Button(UiText.text("invitation.pin_save")) {
                Task {
                    if await store.savePin(pin) { pin = "" }
                }
            }
            .buttonStyle(.gristoraSecondary)
            .disabled(store.isBusy || pin.isEmpty)
            .accessibilityIdentifier("shared_device.settings.pin_save")
        }
    }

    private var turnOnSection: some View {
        Section(UiText.text("shared_device.this_device")) {
            TextField(UiText.text("shared_device.device_name"), text: $store.deviceName)
                .accessibilityIdentifier("shared_device.settings.name")
            Picker(UiText.text("shared_device.idle_lock"), selection: $store.idleTimeoutMin) {
                ForEach(SharedDeviceSettingsStore.idleChoices, id: \.self) { value in
                    Text(Self.minutes(value)).tag(value)
                }
            }
            .accessibilityIdentifier("shared_device.settings.idle")
            Text(UiText.text("shared_device.turn_on_hint"))
                .foregroundStyle(DemlemeColor.label2)
            Button(UiText.text("shared_device.turn_on")) {
                Task { await store.turnOn(ceremonies: ceremonies) }
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(!store.canTurnOn)
            .accessibilityIdentifier("shared_device.settings.turn_on")
        }
    }

    private var devicesSection: some View {
        Section(UiText.text("shared_device.devices")) {
            let active = store.devices.filter { !$0.isRevoked }
            if active.isEmpty {
                Text(UiText.text("shared_device.devices_empty"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(active) { device in
                HStack {
                    VStack(alignment: .leading) {
                        Text(device.name)
                            .foregroundStyle(DemlemeColor.label)
                        Text(Self.detail(device, isThisDevice: device.id == store.mode.identity?.deviceID))
                            .font(.footnote)
                            .foregroundStyle(DemlemeColor.label2)
                    }
                    .accessibilityElement(children: .combine)
                    Spacer(minLength: DemlemeMetric.space2)
                    Button(UiText.text("shared_device.turn_off")) { revoking = device }
                        .buttonStyle(.gristoraDestructive)
                        .disabled(store.isBusy)
                        .accessibilityIdentifier("shared_device.settings.turn_off.\(device.id)")
                }
            }
        }
    }

    private var message: String? {
        switch store.problem {
        case .passkeyNeeded: return UiText.text("shared_device.passkey_needed")
        case .keyNotSaved: return UiText.text("shared_device.key_not_saved")
        case .actionFailed: return UiText.text("shared_device.action_error")
        case nil: break
        }
        if store.access.needsRecentSignIn { return UiText.text("account.error_step_up") }
        if store.access.ceremonyFailed { return UiText.text("account.error_ceremony") }
        if store.access.failure != nil { return UiText.text("shared_device.action_error") }
        return nil
    }

    static func minutes(_ value: Int, locale: KatalogLocale = .device) -> String {
        UiText.text("shared_device.minutes", ["count": String(value)], locale: locale)
    }

    private static func detail(_ device: SharedDeviceRecord, isThisDevice: Bool) -> String {
        isThisDevice ? UiText.text("shared_device.this_device") : minutes(device.idleTimeoutMin)
    }
}
