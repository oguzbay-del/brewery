import SwiftUI

/// E40 (`pane-us`): "Who is using this iPad?". It is the only screen of a locked shared device.
/// `onSwitched` runs after the server opened the session of the member.
struct IPadE40SharedUserView: View {
    let mode: SharedDeviceMode
    let onSwitched: () -> Void

    @State private var store: IPadE40SharedUserStore
    @State private var showsPinHelp = false
    @State private var asksTurnOff = false
    @Environment(\.scenePhase) private var scenePhase
    @ScaledMetric(relativeTo: .title2) private var tileSize: CGFloat = 64
    @ScaledMetric(relativeTo: .title2) private var keySize: CGFloat = 64

    init(mode: SharedDeviceMode, onSwitched: @escaping () -> Void) {
        self.mode = mode
        self.onSwitched = onSwitched
        _store = State(initialValue: IPadE40SharedUserStore(mode: mode))
    }

    var body: some View {
        ScrollView {
            VStack(spacing: DemlemeMetric.space6) {
                header
                content
            }
            .frame(maxWidth: 640)
            .padding(DemlemeMetric.space6)
            .frame(maxWidth: .infinity)
        }
        .background(DemlemeColor.bg.ignoresSafeArea())
        .refreshable { await store.load() }
        // The first load, and one more each time the app comes to the front: a member can have
        // a new PIN, or the device can be revoked.
        .task(id: scenePhase == .background) {
            if scenePhase != .background { await store.load() }
        }
        .alert(UiText.text("shared_device.turn_off_here_title"), isPresented: $asksTurnOff) {
            Button(UiText.text("shared_device.turn_off"), role: .destructive) { store.turnOffHere() }
            Button(UiText.text("common.cancel"), role: .cancel) {}
        } message: {
            Text(UiText.text("shared_device.turn_off_here_body"))
        }
        .accessibilityIdentifier("screen.e40.users")
    }

    private var header: some View {
        VStack(spacing: DemlemeMetric.space2) {
            if mode.lockedForIdle, let identity = mode.identity {
                Text(UiText.text("shared_device.idle_locked", ["minutes": String(identity.idleTimeoutMin)]))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
            }
            Text(UiText.text("shared_device.who"))
                .font(.title.bold())
                .foregroundStyle(DemlemeColor.label)
                .accessibilityAddTraits(.isHeader)
        }
        .multilineTextAlignment(.center)
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .loading:
            ProgressView(UiText.text("shared_device.loading"))
        case .empty:
            Callout(
                tone: .info,
                title: UiText.text("shared_device.empty"),
                message: UiText.text("shared_device.empty_help"),
                action: reload
            )
        case .moduleOff:
            Callout(
                tone: .warning,
                title: UiText.text("shared_device.module_off"),
                message: UiText.text("shared_device.module_off_help"),
                action: reload
            )
            .accessibilityIdentifier("shared_device.module_off")
            Button(UiText.text("shared_device.turn_off_here")) { asksTurnOff = true }
                .buttonStyle(.gristoraSecondary)
                .accessibilityIdentifier("shared_device.turn_off_here")
        case .failed:
            Callout(tone: .error, title: UiText.text("shared_device.load_error"), action: reload)
                .accessibilityIdentifier("shared_device.load_error")
        case let .ready(members):
            tiles(members)
            if let member = store.selected { pinEntry(member) }
            help
        }
    }

    private var reload: CalloutAction {
        CalloutAction(title: UiText.text("shared_device.retry")) {
            Task { await store.load() }
        }
    }

    private func tiles(_ members: [SharedDeviceMember]) -> some View {
        LazyVGrid(
            columns: [GridItem(.adaptive(minimum: tileSize + DemlemeMetric.space8), spacing: DemlemeMetric.space4)],
            spacing: DemlemeMetric.space4
        ) {
            ForEach(members) { member in
                Button {
                    store.select(member)
                } label: {
                    tile(member, isSelected: member == store.selected)
                }
                .buttonStyle(.plain)
                .disabled(store.entry == .checking)
                .accessibilityLabel(member.displayName)
                .accessibilityAddTraits(member == store.selected ? .isSelected : [])
                .accessibilityIdentifier("shared_device.member.\(member.id)")
            }
        }
    }

    private func tile(_ member: SharedDeviceMember, isSelected: Bool) -> some View {
        VStack(spacing: DemlemeMetric.space2) {
            Text(member.initials)
                .font(.title2.bold())
                .foregroundStyle(isSelected ? DemlemeColor.tintInk : DemlemeColor.label)
                .frame(width: tileSize, height: tileSize)
                .background(isSelected ? DemlemeColor.tintFill : DemlemeColor.fill, in: Circle())
            Text(member.displayName)
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .contentShape(Rectangle())
    }

    private func pinEntry(_ member: SharedDeviceMember) -> some View {
        let pinLabel = UiText.text("shared_device.pin")
        return VStack(spacing: DemlemeMetric.space4) {
            HStack(spacing: DemlemeMetric.space3) {
                ForEach(0 ..< IPadE40SharedUserStore.pinLength, id: \.self) { index in
                    Image(systemName: index < store.pin.count ? "circle.fill" : "circle")
                        .foregroundStyle(DemlemeColor.label)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(member.displayName), \(pinLabel)")
            .accessibilityValue("\(store.pin.count) / \(IPadE40SharedUserStore.pinLength)")
            .accessibilityIdentifier("shared_device.pin")

            if store.entry == .checking {
                ProgressView(UiText.text("shared_device.unlocking"))
            }
            if let entryMessage {
                Callout(tone: .error, title: entryMessage)
                    .accessibilityIdentifier("shared_device.entry_error")
            }
            keypad
        }
    }

    private var keypad: some View {
        Grid(horizontalSpacing: DemlemeMetric.space3, verticalSpacing: DemlemeMetric.space3) {
            ForEach([1, 4, 7], id: \.self) { first in
                GridRow {
                    ForEach(first ..< first + 3, id: \.self) { digit in key(digit) }
                }
            }
            GridRow {
                Color.clear
                    .frame(width: keySize, height: keySize)
                    .accessibilityHidden(true)
                key(0)
                Button {
                    store.deleteDigit()
                } label: {
                    Image(systemName: "delete.left")
                        .font(.title2)
                        .frame(width: keySize, height: keySize)
                        .contentShape(Circle())
                }
                .buttonStyle(.plain)
                .foregroundStyle(DemlemeColor.tint)
                .accessibilityLabel(UiText.text("shared_device.delete_digit"))
                .accessibilityIdentifier("shared_device.key.delete")
            }
        }
        .disabled(!store.canType)
    }

    private func key(_ digit: Int) -> some View {
        Button {
            store.enter(digit)
            guard store.isPinComplete else { return }
            Task {
                if await store.unlock() { onSwitched() }
            }
        } label: {
            Text(String(digit))
                .font(.title2)
                .foregroundStyle(DemlemeColor.label)
                .frame(width: keySize, height: keySize)
                .background(DemlemeColor.fill, in: Circle())
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("shared_device.key.\(digit)")
    }

    private var help: some View {
        VStack(spacing: DemlemeMetric.space2) {
            Button(UiText.text("shared_device.forgot_pin")) { showsPinHelp.toggle() }
                .frame(minHeight: DemlemeMetric.tapMin)
                .foregroundStyle(DemlemeColor.tint)
                .accessibilityIdentifier("shared_device.forgot_pin")
            if showsPinHelp {
                Text(UiText.text("shared_device.forgot_pin_help"))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                    .multilineTextAlignment(.center)
            }
        }
    }

    private var entryMessage: String? {
        switch store.entry {
        case .idle, .checking: nil
        case .wrongPin: UiText.text("shared_device.wrong_pin")
        case .pinLocked: UiText.text("shared_device.pin_locked")
        case .tooManyAttempts: UiText.text("shared_device.locked")
        case .failed: UiText.text("shared_device.error")
        }
    }
}
