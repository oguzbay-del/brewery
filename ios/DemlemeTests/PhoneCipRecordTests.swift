@testable import Demleme
import Foundation
import HTTPTypes
import Testing

@MainActor
struct PhoneCipRecordTests {
    private static let run = """
    {"id":"r1","target_kind":"vessel","target_ids":["0192f1c0-7a3b-7000-8000-0000000000d1"],"program":"caustic",\
    "started_at":"2026-11-20T10:00:00Z","ended_at":"2026-11-20T10:30:00Z","result":"pass",\
    "created_by":"0192f1c0-7a3b-7000-8000-00000000000a","steps":[]}
    """

    private func model(
        _ transport: DailyTransport,
        kind: ScanKind = .vessel,
        id: UUID = UUID(),
        register: UnansweredWrites = UnansweredWrites()
    ) -> PhoneCipRecordStore {
        let services = DailyTransport.services(transport)
        let card = ScanCard(kind: kind, id: id, label: "FV-1", details: [], actions: [])
        let store = PhoneCipRecordStore(
            service: {
                LiveIPadE22CipPackagingService(api: services.api, workspace: services.workspace, retryKeys: $0)
            },
            scan: LiveScanService(api: services.api, workspace: services.workspace),
            target: PhoneCipTarget(card),
            register: register
        )
        if store.draft.program.isEmpty { store.draft.program = "caustic" }
        return store
    }

    @Test("The record sends the target and the typed values")
    func request() async throws {
        let transport = DailyTransport(["cip_log_create": (201, Self.run)])
        let store = model(transport)
        store.draft.temperature = "75"

        let saved = await store.save()

        #expect(saved)
        let request = try #require(await transport.requests("cip_log_create").first)
        #expect(request.path.hasSuffix("/cip-runs"))
        #expect(request.body.contains("\"target_kind\":\"vessel\""))
        #expect(request.body.contains("\"program\":\"caustic\""))
        #expect(request.body.contains("\"temperature\":75"))
        let header = try #require(HTTPField.Name("Idempotency-Key"))
        #expect(request.headers[header] != nil)
    }

    @Test("A refused record keeps the input", arguments: [
        (403, "daily.denied"), (409, "daily.stale"), (412, "daily.stale"),
    ])
    func refused(status: Int, key: String) async {
        let store = model(DailyTransport(["cip_log_create": (status, "{}")]))

        let saved = await store.save()

        #expect(!saved)
        #expect(store.failureKey == key)
        #expect(store.draft.program == "caustic")
    }

    @Test("After a lost answer the same input sends the same Idempotency-Key")
    func lostAnswer() async throws {
        let transport = DailyTransport(["cip_log_create": (0, "")])
        let store = model(transport)

        _ = await store.save()
        _ = await store.save()

        #expect(store.failureKey == "daily.no_answer")
        let header = try #require(HTTPField.Name("Idempotency-Key"))
        let keys = await transport.requests("cip_log_create").map { $0.headers[header] }
        #expect(keys.count == 2)
        #expect(keys[0] != nil)
        #expect(keys[0] == keys[1])
    }

    @Test("A new form keeps the unanswered record and asks: the same key or a separate record")
    func newForm() async throws {
        let transport = DailyTransport(["cip_log_create": (0, "")])
        let register = UnansweredWrites()
        let id = UUID()
        let first = model(transport, id: id, register: register)
        first.draft.program = "acid"
        _ = await first.save()

        let second = model(transport, id: id, register: register)
        #expect(second.draft == first.draft)
        #expect(second.isUnanswered)
        _ = await second.save(repeating: .retry)
        _ = await second.save(repeating: .newMovement)

        let header = try #require(HTTPField.Name("Idempotency-Key"))
        let keys = await transport.requests("cip_log_create").map { $0.headers[header] }
        #expect(keys.count == 3)
        #expect(keys[0] == keys[1])
        #expect(keys[1] != keys[2])
        register.clear()
        #expect(!second.isUnanswered)
    }

    @Test("A container in use has its own message")
    func containerInUse() async {
        let problem = #"{"code":"conflict","status":409,"errors":[{"code":"container_in_use"}]}"#
        let store = model(DailyTransport(["cip_log_create": (409, problem)]), kind: .container)

        let saved = await store.save()

        #expect(!saved)
        #expect(store.failureKey == "cip.container_in_use")
        #expect(!store.isUnanswered)
    }

    @Test("The run has the time of its steps, and a running step stops the save")
    func steps() async throws {
        let transport = DailyTransport(["cip_log_create": (201, Self.run)])
        let store = model(transport)
        let start = Date(timeIntervalSince1970: 1_700_000_000)

        store.draft.startStep("pre_rinse", at: start)
        store.draft.startStep("caustic", at: start)
        #expect(store.draft.steps.map(\.kind) == ["pre_rinse"])
        #expect(!store.canSave)
        store.draft.finishStep(at: start + 300)
        store.draft.startStep("caustic", at: start + 360)
        store.draft.steps[1].temperature = "75"
        store.draft.finishStep(at: start + 1560)
        #expect(store.canSave)

        let saved = await store.save()

        #expect(saved)
        let body = try #require(await transport.requests("cip_log_create").first?.body)
        let json = try #require(try JSONSerialization.jsonObject(with: Data(body.utf8)) as? [String: Any])
        let steps = try #require(json["steps"] as? [[String: Any]])
        #expect(steps.compactMap { $0["kind"] as? String } == ["pre_rinse", "caustic"])
        #expect(steps[1]["temperature"] as? Double == 75)
        #expect(json["started_at"] as? String == steps[0]["started_at"] as? String)
        #expect(json["ended_at"] as? String == steps[1]["ended_at"] as? String)
    }

    @Test("A step never ends before its start, and an unreadable number stops the save")
    func stepLimits() {
        let store = model(DailyTransport())
        let start = Date(timeIntervalSince1970: 1_700_000_000)
        store.draft.startStep("acid", at: start)
        store.draft.finishStep(at: start - 60)
        #expect(store.draft.steps.first?.endedAt == start)
        store.draft.steps[0].concentration = "abc"
        #expect(!store.canSave)
    }

    @Test("A lot has no CIP and an empty program cannot be saved")
    func invalid() {
        let transport = DailyTransport()
        #expect(model(transport, kind: .lot).target == nil)
        let store = model(transport)
        store.draft.program = " "
        #expect(!store.canSave)
        store.draft.program = "acid"
        store.draft.concentration = "abc"
        #expect(!store.canSave)
    }
}
