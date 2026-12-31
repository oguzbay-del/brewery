import SwiftUI

enum E30DeviceKind: String, CaseIterable, Identifiable, Sendable {
    case ispindel
    case rapt
    case tilt
    case other

    var id: String { rawValue }

    var catalogKey: String { "e30.kind.\(rawValue)" }

    var fallback: String {
        switch self {
        case .ispindel: "iSpindel"
        case .rapt: "RAPT"
        case .tilt: "Tilt"
        case .other: "Other"
        }
    }
}

@MainActor
struct IPadE30DevicesView: View {
    let listService: DeviceListService
    let createService: DeviceCreateService
    let deleteService: DeviceDeleteService
    /// Changes the name and the pairing. `nil` shows no edit action.
    var pairing: (any DevicePairingService)?

    @State private var canManage = false
    @State private var editing: DeviceSummary?
    @State private var removing: DeviceSummary?
    /// The key of the device that the user added now. Only the open sheet has it.
    @State private var newAccess: DeviceAccess?
    @State private var isSubmitting = false
    @State private var store = IPadE30DevicesStore()
    @State private var isAdding = false
    @State private var newKind = E30DeviceKind.ispindel
    @State private var newName = ""

    var body: some View {
        DeliveryScreen(
            title: DeliveryText(key: "e30.title", fallback: "Paired devices"),
            accessibilityID: "screen.e30"
        ) {
            if isAdding {
                addForm
            } else {
                stateContent
            }
        }
        .task {
            await store.load(using: listService)
        }
        .task { canManage = await pairing?.canManage() ?? false }
        .sheet(item: $editing) { device in
            if let pairing {
                IPadE30DeviceEditSheet(device: device, service: pairing) {
                    Task { await store.load(using: listService) }
                }
            }
        }
        .sheet(item: $newAccess) { IPadE30DeviceKeySheet(access: $0) }
        .alert(
            RecordText.text("record.delete_title", ["name": removing?.name ?? ""]),
            isPresented: isRemoving,
            presenting: removing
        ) { device in
            Button(text("e30.remove", "Remove"), role: .destructive) { remove(device) }
            Button(text("e30.add.cancel", "Cancel"), role: .cancel) {}
        } message: { _ in
            Text(RecordText.text("device_edit.remove_message"))
        }
    }

    @ViewBuilder
    private var stateContent: some View {
        switch store.phase {
        case .permission:
            StateView(
                kind: .permission,
                title: text("e30.permission.title", "Permission required"),
                message: text(
                    "e30.permission.message",
                    "You do not have permission to manage devices."
                )
            )
            .accessibilityIdentifier("screen.e30.permission")

        case .content(.loading):
            StateView(
                kind: .loading,
                title: text("e30.loading", "Loading devices")
            )
            .accessibilityIdentifier("screen.e30.loading")

        case .content(.empty):
            StateView(
                kind: .empty,
                title: text("e30.empty.title", "No devices"),
                message: text(
                    "e30.empty.message",
                    "Add a device to pair it with this workspace."
                ),
                actionTitle: text("e30.add.title", "Add device"),
                action: { isAdding = true }
            )
            .accessibilityIdentifier("screen.e30.empty")

        case .content(.failed(let requestID)):
            StateView(
                kind: .error,
                title: text("e30.error.title", "Could not load devices"),
                message: failureMessage(requestID: requestID),
                actionTitle: text("e30.retry", "Try again"),
                action: { Task { await store.load(using: listService) } }
            )
            .accessibilityIdentifier("screen.e30.failed")

        case .content(.ready(let devices)):
            deviceList(devices)
        }
    }

    private func deviceList(_ devices: [DeviceSummary]) -> some View {
        List {
            if !devices.isEmpty {
                Section {
                    ForEach(devices) { device in
                        deviceRow(device)
                    }
                } header: {
                    Text(text("e30.list.header", "Devices"))
                }
            }
            Section {
                Button {
                    isAdding = true
                } label: {
                    Label(text("e30.add.title", "Add device"), systemImage: "plus")
                }
                .accessibilityIdentifier("screen.e30.add.button")
            }
        }
        .listStyle(.insetGrouped)
        .accessibilityIdentifier("screen.e30.list")
    }

    private func deviceRow(_ device: DeviceSummary) -> some View {
        HStack(alignment: .top, spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(device.name)
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.label)
                metadata(device)
            }
            Spacer(minLength: 0)
            if canManage {
                Button(RecordText.text("record.edit")) { editing = device }
                    .buttonStyle(.bordered)
                    .accessibilityIdentifier("screen.e30.edit.\(device.id)")
            }
            if canManage || pairing == nil {
                Button(role: .destructive) {
                    removing = device
                } label: {
                    Text(text("e30.remove", "Remove"))
                }
                .buttonStyle(.bordered)
            }
        }
        .padding(.vertical, DemlemeMetric.space1)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("screen.e30.device.\(device.id)")
    }

    private var isRemoving: Binding<Bool> {
        Binding(
            get: { removing != nil },
            set: { if !$0 { removing = nil } }
        )
    }

    private func remove(_ device: DeviceSummary) {
        Task {
            await store.remove(deviceID: device.id, delete: deleteService, list: listService)
        }
    }

    @ViewBuilder
    private func metadata(_ device: DeviceSummary) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text("\(text("e30.field.kind", "Kind")): \(device.kind)")
            if device.batchID != nil {
                Text(RecordText.text("device_pairing.unknown_batch"))
            } else if device.vesselID != nil {
                Text(RecordText.text("device_pairing.unknown_tank"))
            }
            if let lastData = device.lastDataAt {
                Text("\(text("e30.field.lastData", "Last data")): \(lastData)")
            }
        }
        .font(.caption)
        .foregroundStyle(DemlemeColor.label2)
    }

    private var addForm: some View {
        Form {
            Section {
                Picker(text("e30.add.kind", "Kind"), selection: $newKind) {
                    ForEach(E30DeviceKind.allCases) { kind in
                        Text(text(kind.catalogKey, kind.fallback))
                            .tag(kind)
                    }
                }
                .accessibilityIdentifier("screen.e30.add.kind")
                TextField(text("e30.add.name", "Device name"), text: $newName)
                    .accessibilityIdentifier("screen.e30.add.name")
                    .textInputAutocapitalization(.words)
                    .autocorrectionDisabled()
            }

            if store.phase.isFailed {
                Section {
                    Text(failureMessage(requestID: store.phase.failedRequestID))
                        .font(.caption)
                        .foregroundStyle(.red)
                }
            } else if store.phase.isPermission {
                Section {
                    Text(
                        text(
                            "e30.permission.message",
                            "You do not have permission to manage devices."
                        )
                    )
                    .font(.caption)
                    .foregroundStyle(.red)
                }
            }

            Section {
                Button {
                    submitAdd()
                } label: {
                    Text(text("e30.add.submit", "Add"))
                }
                .disabled(isSubmitting || newName.nonEmpty == nil)

                Button(role: .cancel) {
                    newName = ""
                    newKind = .ispindel
                    isAdding = false
                } label: {
                    Text(text("e30.add.cancel", "Cancel"))
                }
            }
        }
        .accessibilityIdentifier("screen.e30.add.form")
    }

    private func submitAdd() {
        // A second tap must not add a second device.
        guard !isSubmitting else { return }
        isSubmitting = true
        let request = DevicePairingRequest(kind: newKind.rawValue, name: newName)
        Task {
            defer { isSubmitting = false }
            guard let access = await store.add(request, create: createService, list: listService) else { return }
            newName = ""
            newKind = .ispindel
            isAdding = false
            newAccess = access
        }
    }

    private func failureMessage(requestID: String?) -> String {
        let base = text("e30.error.message", "Try again.")
        guard let requestID, !requestID.isEmpty else { return base }
        return "\(base)\n\(text("e30.error.requestID", "Request ID")): \(requestID)"
    }

    private func text(_ key: String, _ fallback: String) -> String {
        DeliveryText(key: key, fallback: fallback).localized()
    }
}

#if DEBUG
private let sampleE30Devices: [DeviceSummary] = [
    DeviceSummary(
        id: "0192f1c0-7a3b-7000-8000-00000000000f",
        kind: "ispindel",
        name: "Bar A iSpindel",
        createdAt: "2026-11-20T10:00:00Z",
        lastDataAt: "2026-11-21T09:00:00Z"
    ),
    DeviceSummary(
        id: "0192f1c0-7a3b-7000-8000-000000000010",
        kind: "tilt",
        name: "Brewhouse Tilt",
        createdAt: "2026-11-18T08:00:00Z",
        lastDataAt: nil
    ),
]

#Preview("E30 devices · ready") {
    NavigationStack {
        IPadE30DevicesView(
            listService: FixtureDeviceListService(devices: sampleE30Devices),
            createService: FixtureDeviceCreateService(device: sampleE30Devices[0]),
            deleteService: FixtureDeviceDeleteService()
        )
    }
}

#Preview("E30 devices · empty") {
    NavigationStack {
        IPadE30DevicesView(
            listService: FixtureDeviceListService(devices: []),
            createService: FixtureDeviceCreateService(device: sampleE30Devices[0]),
            deleteService: FixtureDeviceDeleteService()
        )
    }
    .preferredColorScheme(.dark)
    .environment(\.sizeCategory, .accessibilityExtraExtraExtraLarge)
}

#Preview("E30 devices · failed") {
    NavigationStack {
        IPadE30DevicesView(
            listService: FixtureFailingDeviceListService(),
            createService: FixtureDeviceCreateService(device: sampleE30Devices[0]),
            deleteService: FixtureDeviceDeleteService()
        )
    }
}
#endif
