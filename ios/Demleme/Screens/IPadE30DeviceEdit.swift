import OpenAPIRuntime
import SwiftUI

/// The tank or the batch that a device measures. A device has one of them, not both.
enum DeviceLink: Hashable, Sendable {
    case unpaired
    case batch(String)
    case vessel(String)
}

extension DeviceSummary {
    var link: DeviceLink {
        if let batchID { return .batch(batchID) }
        if let vesselID { return .vessel(vesselID) }
        return .unpaired
    }
}

/// The batches and tanks that a device can pair with.
struct DeviceTargets: Equatable, Sendable {
    struct Target: Equatable, Identifiable, Sendable {
        let id: String
        let name: String
    }

    let batches: [Target]
    let vessels: [Target]

    /// The text of a link; a target that is not in the lists has a general text.
    func title(_ link: DeviceLink, locale: KatalogLocale = .device) -> String {
        switch link {
        case .unpaired:
            return RecordText.text("device_pairing.none", locale: locale)
        case let .batch(id):
            guard let name = batches.first(where: { $0.id == id })?.name else {
                return RecordText.text("device_pairing.unknown_batch", locale: locale)
            }
            return RecordText.text("device_pairing.batch", ["name": name], locale: locale)
        case let .vessel(id):
            guard let name = vessels.first(where: { $0.id == id })?.name else {
                return RecordText.text("device_pairing.unknown_tank", locale: locale)
            }
            return RecordText.text("device_pairing.tank", ["name": name], locale: locale)
        }
    }

    /// The links of the picker. The current link stays in the list also when its target is
    /// closed or deleted, so that it does not look like "Not paired".
    func links(current: DeviceLink) -> [DeviceLink] {
        var links: [DeviceLink] = [.unpaired]
        links += vessels.map { DeviceLink.vessel($0.id) }
        links += batches.map { DeviceLink.batch($0.id) }
        if !links.contains(current) { links.append(current) }
        return links
    }
}

/// The name and the link of an open device form.
struct DeviceDraft: Equatable, Sendable {
    var name: String
    var link: DeviceLink

    init(_ device: DeviceSummary) {
        name = device.name
        link = device.link
    }

    /// The changed fields. `nil` without a usable name. A changed link sends both ids: the server
    /// refuses a device with a batch and a tank.
    func changes(from device: DeviceSummary) -> [String: RecordValue]? {
        guard let name = name.nonEmpty, name.unicodeScalars.count <= 200 else { return nil }
        var fields: [String: RecordValue] = [:]
        if name != device.name { fields["name"] = .text(name) }
        if link != device.link {
            fields["batch_id"] = .null
            fields["vessel_id"] = .null
            switch link {
            case .unpaired: break
            case let .batch(id): fields["batch_id"] = .text(id)
            case let .vessel(id): fields["vessel_id"] = .text(id)
            }
        }
        return fields
    }
}

protocol DevicePairingService: Sendable {
    func canManage() async -> Bool
    func targets() async throws -> DeviceTargets
    /// The version of the device now. Each reading also changes it.
    func version(deviceID: String) async throws -> Int
    func update(deviceID: String, version: Int, fields: [String: RecordValue]) async throws
}

struct LiveDevicePairingService: DevicePairingService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func canManage() async -> Bool {
        await RecordEditor.allows("devices.manage", in: workspace)
    }

    /// The tanks belong to the production module. A workspace without it pairs with batches only.
    func targets() async throws -> DeviceTargets {
        let batches = try await BatchOption.loader(api: api, workspace: workspace)()
        let tanks = (try? await LiveTankDetailService(api: api, workspace: workspace).tanks()) ?? []
        return DeviceTargets(
            batches: batches.filter(\.isOpen).map { .init(id: $0.id, name: $0.title) },
            vessels: tanks.map { .init(id: $0.id, name: TankDisplay.name($0)) }
        )
    }

    func version(deviceID: String) async throws -> Int {
        let device = try await LiveDeviceGetService(api: api, workspace: workspace).get(deviceID: deviceID)
        guard let version = device.version else { throw ProductScreenServiceError.unreadableResponse }
        return version
    }

    /// `device_update`. The contract body has no named type, so the raw patch replaces it.
    func update(deviceID: String, version: Int, fields: [String: RecordValue]) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let body = try RecordPatch.data(fields)
        let empty = try OpenAPIValueContainer(unvalidatedValue: [String: (any Sendable)?]())
        let api = api
        try await APIClient.withBody(body, ifMatch: RecordPatch.etag(version)) {
            let output = try await api.client.device_update(
                .init(
                    path: .init(workspace_id: workspaceID, id: deviceID),
                    body: .application_merge_hyphen_patch_plus_json(empty)
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }
}

/// E30: changes the name of a device and pairs it with a tank or a batch.
struct IPadE30DeviceEditSheet: View {
    let device: DeviceSummary
    let service: any DevicePairingService
    let onSaved: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var draft: DeviceDraft
    @State private var version: Int?
    @State private var loader = RecordLoader<DeviceTargets>()
    @State private var writer = RecordWriter()

    init(device: DeviceSummary, service: any DevicePairingService, onSaved: @escaping () -> Void) {
        self.device = device
        self.service = service
        self.onSaved = onSaved
        _draft = State(initialValue: DeviceDraft(device))
        _version = State(initialValue: device.version)
    }

    var body: some View {
        NavigationStack {
            Form {
                if let failure = writer.failure {
                    Callout(tone: .error, title: Self.message(failure))
                        .accessibilityIdentifier("e30.edit.error")
                }
                Section {
                    TextField(UiText.text("e30.add.name"), text: $draft.name)
                        .accessibilityIdentifier("e30.edit.name")
                }
                Section(RecordText.text("device_pairing.target")) {
                    targetPicker
                }
            }
            .disabled(writer.isSaving)
            .navigationTitle(device.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(RecordText.text("record.cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(RecordText.text("record.save")) {
                        Task { await save() }
                    }
                    .disabled(!canSave)
                    .accessibilityIdentifier("e30.edit.save")
                }
            }
        }
        .task { await loadTargets() }
        .accessibilityIdentifier("screen.e30.edit")
    }

    private var canSave: Bool {
        !writer.isSaving && draft.changes(from: device)?.isEmpty == false
    }

    @ViewBuilder
    private var targetPicker: some View {
        switch loader.load {
        case .loading:
            ProgressView(RecordText.text("device_pairing.loading"))
        case .denied, .failed:
            Callout(
                tone: .error,
                title: RecordText.text("device_pairing.load_error"),
                action: CalloutAction(title: UiText.text("daily.retry")) {
                    Task { await loadTargets() }
                }
            )
        case let .ready(targets):
            Picker(RecordText.text("device_pairing.target"), selection: $draft.link) {
                ForEach(targets.links(current: device.link), id: \.self) { link in
                    Text(targets.title(link)).tag(link)
                }
            }
            .accessibilityIdentifier("e30.edit.target")
        }
    }

    /// The pairing has its own texts for a closed or deleted target.
    nonisolated static func message(_ failure: TankWriteFailure, locale: KatalogLocale = .device) -> String {
        if failure.codes.contains("batch_closed") {
            return RecordText.text("device_pairing.closed", locale: locale)
        }
        if failure.codes.contains("reference_not_found") {
            return RecordText.text("device_pairing.gone", locale: locale)
        }
        if failure.status == 412 {
            return RecordText.text("device_pairing.stale", locale: locale)
        }
        return RecordFailureText.saving(failure, locale: locale)
    }

    private func loadTargets() async {
        let service = service
        await loader.run { try await service.targets() }
    }

    private func save() async {
        guard let fields = draft.changes(from: device), !fields.isEmpty, let version else { return }
        let service = service
        let id = device.id
        let saved = await writer.run {
            try await service.update(deviceID: id, version: version, fields: fields)
        }
        guard saved else {
            // A new reading changed the version. The next try of the user sends the new one.
            if writer.failure?.status == 412, let current = try? await service.version(deviceID: id) {
                self.version = current
            }
            return
        }
        onSaved()
        dismiss()
    }
}
