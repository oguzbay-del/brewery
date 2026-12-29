import CoreBluetooth
import SwiftUI

/// Text for the E30 device-pairing screen. The parent view supplies the
/// strings from the text catalog, as `PhoneEquipmentWizardView` does.
struct PhoneDevicePairingText: Equatable, Sendable {
    let title: String
    let pairedTitle: String
    let nearbyTitle: String
    let scanTitle: String
    let stopScanTitle: String
    let pairTitle: String
    let emptyTitle: String
    let emptyMessage: String
    let retryTitle: String
    let errorTitle: String
    let otherTitle: String
    let cancelTitle: String
}

/// Discovers nearby devices with CoreBluetooth only. It does not store pairing
/// data; the server stores the paired device list.
final class PhoneBluetoothScanner: NSObject, ObservableObject {
    struct Discovery: Identifiable, Equatable {
        let id: UUID
        let name: String
    }

    @Published private(set) var discoveries: [Discovery] = []
    @Published private(set) var isScanning = false

    private var central: CBCentralManager?
    private var found: [UUID: Discovery] = [:]

    func toggle() {
        if isScanning {
            stop()
        } else {
            start()
        }
    }

    func start() {
        if central == nil {
            central = CBCentralManager(delegate: self, queue: .main)
        } else if central?.state == .poweredOn {
            beginScan()
        }
    }

    func stop() {
        guard isScanning else { return }
        isScanning = false
        central?.stopScan()
    }

    private func beginScan() {
        guard let central, !isScanning else { return }
        isScanning = true
        central.scanForPeripherals(withServices: nil, options: nil)
    }

    private func apply(state: CBManagerState) {
        if state == .poweredOn {
            beginScan()
        } else {
            stop()
        }
    }

    private func add(id: UUID, name: String) {
        found[id] = Discovery(id: id, name: name)
        discoveries = found.values.sorted { $0.name < $1.name }
    }
}

extension PhoneBluetoothScanner: CBCentralManagerDelegate {
    func centralManagerDidUpdateState(_ central: CBCentralManager) {
        apply(state: central.state)
    }

    func centralManager(
        _ central: CBCentralManager,
        didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any],
        rssi _: NSNumber
    ) {
        let name = peripheral.name
            ?? (advertisementData[CBAdvertisementDataLocalNameKey] as? String)
        guard let name, !name.isEmpty else { return }
        add(id: peripheral.identifier, name: name)
    }
}

struct PhoneDevicePairingView: View {
    let route: PhoneDeliveryRoute
    let text: PhoneDevicePairingText
    let store: PhoneDeliveryStore
    let request: PhoneDeliveryRequest

    @StateObject private var scanner = PhoneBluetoothScanner()
    /// The discovery that waits for the confirmation. No request is sent before it.
    @State private var selected: PhoneBluetoothScanner.Discovery?
    @State private var isPairing = false

    init(
        route: PhoneDeliveryRoute,
        text: PhoneDevicePairingText,
        store: PhoneDeliveryStore,
        request: PhoneDeliveryRequest = PhoneDeliveryRequest()
    ) {
        self.route = route
        self.text = text
        self.store = store
        self.request = request
    }

    var body: some View {
        content
            .navigationTitle(text.title)
            .background(DemlemeColor.bg.ignoresSafeArea())
            .dynamicTypeSize(...DynamicTypeSize.accessibility5)
            .accessibilityIdentifier(route.screen.accessibilityIdentifier)
            .task { await reload() }
            .onDisappear { scanner.stop() }
            .confirmationDialog(
                selected?.name ?? text.title,
                isPresented: isConfirming,
                titleVisibility: .visible,
                presenting: selected
            ) { discovery in
                Button("Tilt") { confirm(discovery, kind: "tilt") }
                Button(text.otherTitle) { confirm(discovery, kind: "other") }
                Button(text.cancelTitle, role: .cancel) {}
            }
    }

    private var isConfirming: Binding<Bool> {
        Binding(
            get: { selected != nil },
            set: { if !$0 { selected = nil } }
        )
    }

    /// The body of `device_create`. The server checks the name and the permission.
    nonisolated static func pairingValues(name: String, kind: String) -> [String: String] {
        ["name": name.trimmingCharacters(in: .whitespacesAndNewlines), "kind": kind]
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(UiText.text("daily.loading"))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("phone.e30.loading")
        case let .ready(snapshot):
            readyList(snapshot)
        case let .failed(message):
            PhoneStateView(
                content: PhoneStateContent(
                    kind: .error,
                    title: text.errorTitle,
                    message: message,
                    actionTitle: text.retryTitle
                ),
                action: { Task { await reload() } }
            )
        }
    }

    private func readyList(_ snapshot: PhoneDeliverySnapshot) -> some View {
        List {
            Section(text.pairedTitle) {
                if snapshot.isEmpty {
                    Text(text.emptyMessage)
                        .font(.subheadline)
                        .foregroundStyle(DemlemeColor.label2)
                        .accessibilityIdentifier("phone.e30.empty")
                } else {
                    ForEach(snapshot.rows) { row in
                        rowView(row)
                    }
                }
            }

            Section(text.nearbyTitle) {
                ForEach(scanner.discoveries) { discovery in
                    discoveryRow(discovery)
                }
                Button(scanner.isScanning ? text.stopScanTitle : text.scanTitle) {
                    scanner.toggle()
                }
                .accessibilityIdentifier("phone.e30.scan")
            }
        }
        .listStyle(.insetGrouped)
        .refreshable { await reload() }
    }

    private func rowView(_ row: PhoneDeliveryRow) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
            Text(row.title)
                .font(.headline)
            Spacer(minLength: 0)
            if let value = row.value {
                Text(value)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("phone.e30.row.\(row.id)")
    }

    private func discoveryRow(_ discovery: PhoneBluetoothScanner.Discovery) -> some View {
        HStack(spacing: DemlemeMetric.space2) {
            Text(discovery.name)
                .font(.headline)
            Spacer(minLength: 0)
            Button(text.pairTitle) {
                selected = discovery
            }
            .buttonStyle(.gristoraPrimary)
            .disabled(isPairing)
            .accessibilityIdentifier("phone.e30.pair.\(discovery.id)")
        }
    }

    private func confirm(_ discovery: PhoneBluetoothScanner.Discovery, kind: String) {
        let values = Self.pairingValues(name: discovery.name, kind: kind)
        guard !isPairing, values["name"]?.isEmpty == false else { return }
        isPairing = true
        Task {
            await store.perform(route: route, operation: "device_create", values: values)
            isPairing = false
            // A reload hides the error of a failed request.
            if case .failed = store.phase { return }
            await reload()
        }
    }

    private func reload() async {
        await store.load(route: route, request: request)
    }
}
