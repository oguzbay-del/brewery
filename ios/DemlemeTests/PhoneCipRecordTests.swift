@testable import Demleme
import Foundation
import HTTPTypes
import Testing

@MainActor
struct PhoneCipRecordTests {
    private static let run = """
    {"id":"r1","target_kind":"vessel","target_ids":["0192f1c0-7a3b-7000-8000-0000000000d1"],"program":"caustic",\
    "started_at":"2026-11-20T10:00:00Z","ended_at":"2026-11-20T10:30:00Z","result":"pass",\
    "created_by":"0192f1c0-7a3b-7000-8000-00000000000a"}
    """

    private func model(_ transport: DailyTransport, kind: ScanKind = .vessel) -> PhoneCipRecordStore {
        let services = DailyTransport.services(transport)
        let card = ScanCard(kind: kind, id: UUID(), label: "FV-1", details: [], actions: [])
        let store = PhoneCipRecordStore(
            service: LiveIPadE22CipPackagingService(
                api: services.api, workspace: services.workspace, retryKeys: RetryKeys()
            ),
            scan: LiveScanService(api: services.api, workspace: services.workspace),
            target: PhoneCipTarget(card)
        )
        store.draft.program = "caustic"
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
