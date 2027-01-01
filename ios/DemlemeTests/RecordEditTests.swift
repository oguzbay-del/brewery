@testable import Demleme
import Foundation
import HTTPTypes
import Testing

struct RecordDraftTests {
    private let fields: [RecordField] = [
        .text("name", "Name", "Kettle", limit: 10),
        .number("volume_l", "Volume", 20, isPositive: true),
        .text("notes", "Notes", "Old", limit: 100, empty: .null),
        .flag("is_default", "Default", false),
    ]

    @Test("Only the changed fields go to the server")
    func changedFields() {
        var draft = RecordDraft(fields)
        #expect(draft.changes?.isEmpty == true)
        #expect(!draft.canSave)
        draft.fields[1].text = "22,5"
        draft.fields[2].text = " "
        draft.fields[3].isOn = true
        let changed: [String: RecordValue] = ["volume_l": .number(22.5), "notes": .null, "is_default": .flag(true)]
        #expect(draft.changes == changed)
        #expect(draft.canSave)
    }

    @Test("A value that is not usable stops the save")
    func invalidFields() {
        var draft = RecordDraft(fields)
        draft.fields[0].text = ""
        #expect(draft.changes == nil)
        draft.fields[0].text = "Name with more than ten"
        #expect(draft.changes == nil)
        draft.fields[0].text = "Kettle"
        draft.fields[1].text = "0"
        #expect(draft.changes == nil)
        #expect(!draft.canSave)
    }

    @Test("A cleared field sends an explicit null")
    func patchData() throws {
        let data = try RecordPatch.data(["notes": .null, "name": .text("A"), "is_default": .flag(true)])
        #expect(String(data: data, encoding: .utf8) == #"{"is_default":true,"name":"A","notes":null}"#)
        #expect(RecordPatch.etag(4) == #""4""#)
    }
}

struct RecordEditorTests {
    private let vessel = """
    {"id":"v-1","version":4,"created_at":"2026-11-20T10:00:00Z","updated_at":"2026-11-20T10:00:00Z",\
    "code":"FV-1","name":"","kind":"fermenter","capacity_l":30.0,"cleaning_status":"clean"}
    """

    @Test("A vessel change is a merge patch with If-Match")
    func updateVessel() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: vessel)])
        let editor = RecordEditor.vessels(api: transport.api, workspace: WorkspaceResolver(api: transport.api))
        try await editor.update("v-1", 3, ["capacity_l": .number(32), "max_pressure_bar": .null])

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "PATCH")
        #expect(sent.path == "/v1/workspaces/ws-1/vessels/v-1")
        #expect(sent.ifMatch == #""3""#)
        #expect(sent.headers[.contentType]?.hasPrefix("application/merge-patch+json") == true)
        #expect(sent.body == #"{"capacity_l":32,"max_pressure_bar":null}"#)
    }

    @Test("A vessel and an equipment deletion send the version")
    func deletions() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(status: 204, body: ""),
            .init(status: 204, body: ""),
        ])
        let workspace = WorkspaceResolver(api: transport.api)
        try await RecordEditor.vessels(api: transport.api, workspace: workspace).delete("v-1", 3)
        try await RecordEditor.equipment(api: transport.api, workspace: workspace).delete("e-1", 7)

        let sent = await transport.requests.dropFirst()
        #expect(sent.map(\.method) == ["DELETE", "DELETE"])
        #expect(sent.map(\.path) == ["/v1/workspaces/ws-1/vessels/v-1", "/v1/workspaces/ws-1/equipment/e-1"])
        #expect(sent.map(\.ifMatch) == [#""3""#, #""7""#])
    }

    @Test("A tank without a version cannot be changed")
    func tankTarget() throws {
        var tank = TankSummary(
            id: "v-1", name: nil, code: "FV-1", kind: "fermenter", cleaningStatus: nil,
            capacityL: 30, maxPressureBar: nil, notes: nil
        )
        #expect(TankEdit.target(tank) == nil)
        tank.version = 2
        let target = try #require(TankEdit.target(tank))
        #expect(target.version == 2)
        #expect(target.fields.map(\.id) == ["code", "name", "kind", "capacity_l", "max_pressure_bar", "notes"])
        #expect(target.fields.allSatisfy { $0.value != nil })
    }

    @Test("The equipment list reads all pages")
    func equipmentPages() async throws {
        let first = #"{"items":[{"id":"e-1","version":1,"name":"Kettle","batch_volume_l":20,"boil_off_l_per_h":3}],"#
            + #""next_cursor":"c2"}"#
        let second = #"{"items":[{"id":"e-2","version":5,"is_default":true}],"next_cursor":null}"#
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: first), .init(body: second)])
        let service = LiveEquipmentProfilesService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api)
        )
        let profiles = try await service.profiles()

        #expect(profiles.map(\.id) == ["e-1", "e-2"])
        #expect(profiles.first?.boilOffLPerH == 3)
        #expect(profiles.last?.isDefault == true)
        #expect(await transport.requests.last?.path.contains("cursor=c2") == true)
        let target = try #require(profiles.first?.editTarget)
        #expect(target.fields.map(\.id).contains("mash_tun_volume_l"))
    }
}

struct DeviceEditTests {
    private func makeDevice(batchID: String? = nil, vesselID: String? = nil) -> DeviceSummary {
        DeviceSummary(
            id: "d-1", kind: "tilt", name: "Tilt", createdAt: "2026-11-20T10:00:00Z", lastDataAt: nil,
            batchID: batchID, vesselID: vesselID, version: 3
        )
    }

    @Test("A new link clears the other one")
    func changedLink() {
        let device = makeDevice(batchID: "b-1")
        var draft = DeviceDraft(device)
        #expect(draft.changes(from: device)?.isEmpty == true)
        draft.link = .vessel("v-1")
        let moved: [String: RecordValue] = ["batch_id": .null, "vessel_id": .text("v-1")]
        #expect(draft.changes(from: device) == moved)
        draft.link = .unpaired
        draft.name = " Tilt red "
        let cleared: [String: RecordValue] = ["name": .text("Tilt red"), "batch_id": .null, "vessel_id": .null]
        #expect(draft.changes(from: device) == cleared)
        draft.name = " "
        #expect(draft.changes(from: device) == nil)
    }

    @Test("A closed target stays in the picker")
    func currentLink() {
        let targets = DeviceTargets(
            batches: [.init(id: "b-1", name: "Pale")],
            vessels: [.init(id: "v-1", name: "FV-1")]
        )
        #expect(targets.links(current: .unpaired) == [.unpaired, .vessel("v-1"), .batch("b-1")])
        #expect(targets.links(current: .batch("old")).last == .batch("old"))
        #expect(targets.title(.vessel("v-1"), locale: .en) == "Tank: FV-1")
        #expect(targets.title(.batch("old"), locale: .en) == "Paired with a batch")
    }

    @Test("A device change is a merge patch with If-Match")
    func update() async throws {
        let answer = """
        {"id":"d-1","kind":"tilt","name":"Tilt","created_at":"2026-11-20T10:00:00Z",\
        "updated_at":"2026-11-20T10:00:00Z","ingest_key_rotated_at":"2026-11-20T10:00:00Z","version":4}
        """
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: answer)])
        let service = LiveDevicePairingService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api)
        )
        try await service.update(
            deviceID: "d-1", version: 3, fields: ["batch_id": .null, "vessel_id": .text("v-1")]
        )

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "PATCH")
        #expect(sent.path == "/v1/workspaces/ws-1/devices/d-1")
        #expect(sent.ifMatch == #""3""#)
        #expect(sent.body == #"{"batch_id":null,"vessel_id":"v-1"}"#)
    }

    @Test("A closed batch and a new reading have their own texts")
    func texts() {
        let closed = TankWriteFailure(status: 422, codes: ["batch_closed"], isFinal: true)
        #expect(IPadE30DeviceEditSheet.message(closed, locale: .en) == "This batch is closed. Select another one.")
        let stale = TankWriteFailure(status: 412, codes: [], isFinal: true)
        #expect(
            IPadE30DeviceEditSheet.message(stale, locale: .en) == "The device got new data. Save the pairing again."
        )
    }
}
