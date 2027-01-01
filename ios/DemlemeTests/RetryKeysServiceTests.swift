@testable import Demleme
import Foundation
import Testing

/// The writes that make a record keep their `Idempotency-Key` after a lost answer (#1945).
/// `QueuedTransport` gives the replies in order: the session, then one reply for each write.
private let lost = QueuedTransport.Reply(
    status: 500,
    body: #"{"code":"internal","status":500,"title":"Error","request_id":"req-1"}"#
)

private let createdContainers = """
{"items":[{"scan_token":"token","container":{"id":"c-1","serial_number":"KEG-1",\
"package_type_id":"type-1","package_type_name":"Keg 30 L","package_kind":"keg","volume_l":30,\
"status":"clean","ownership":"own","created_at":"2026-12-22T10:00:00Z","updated_at":"2026-12-22T10:00:00Z",\
"version":1}}]}
"""

private let cipRun = """
{"id":"cip-1","target_kind":"vessel","target_ids":["v-1"],"program":"caustic",\
"started_at":"2026-12-24T08:00:00Z","ended_at":"2026-12-24T08:30:00Z","result":"pass",\
"created_by":"user-1","steps":[]}
"""

private let harvest = """
{"id":"y-1","batch_id":"b-1","generation":2,"amount_ml":120.5,"harvested_at":"2026-12-24T08:00:00Z"}
"""

private let grant = """
{"id":"0192f1c0-7a3b-7000-8000-00000000000b","starts_at":"2026-12-24T08:00:00Z",\
"ends_at":"2026-12-25T08:00:00Z","revoked_at":null,"request_id":null,"emergency":false,"version":1}
"""

private let invitation = """
{"id":"inv-2","role_id":"role-1","scope_kind":null,"scope_id":null,"email_sent":true,\
"created_at":"2026-12-24T08:00:00Z","expires_at":"2026-12-31T08:00:00Z"}
"""

private let heldQuality = """
{"batch_id":"b-1","limits":[],"results":[],"release_state":"held","release":null}
"""

private let release = """
{"decision":"released","decided_by":"user-1","decided_at":"2026-12-24T08:00:00Z","reason":null}
"""

/// The keys and bodies of the writes, without the session request.
private func writes(of transport: QueuedTransport) async -> (keys: [String], bodies: [String]) {
    let requests = await transport.requests.filter { $0.method == "POST" }
    return (requests.map { $0.idempotencyKey ?? "" }, requests.map(\.body))
}

/// The first two writes are one write and its repeat; the third is a new one.
private func expectOneRecord(_ transport: QueuedTransport) async throws {
    let sent = await writes(of: transport)
    try #require(sent.keys.count == 3)
    #expect(!sent.keys[0].isEmpty)
    #expect(sent.keys[0] == sent.keys[1])
    #expect(sent.bodies[0] == sent.bodies[1])
    #expect(sent.keys[1] != sent.keys[2])
}

struct RetryKeysServiceTests {
    private func date(_ text: String) throws -> Date {
        try #require(ISO8601DateFormatter().date(from: text))
    }

    @Test func cipLogRepeatSendsTheSameKeyAndTimes() async throws {
        let created = QueuedTransport.Reply(status: 201, body: cipRun)
        let transport = QueuedTransport([QueuedTransport.session(), lost, created, created])
        let service = LiveIPadE22CipPackagingService(api: transport.api, retryKeys: RetryKeys())
        let request = CipLogCreateRequest(
            targetKind: "vessel",
            targetIDs: ["v-1"],
            program: "caustic",
            startedAt: try date("2026-12-24T08:00:00Z"),
            endedAt: try date("2026-12-24T08:30:00Z"),
            result: "pass"
        )

        await #expect(throws: (any Error).self) { _ = try await service.createCipLog(request) }
        _ = try await service.createCipLog(request)
        _ = try await service.createCipLog(request)

        try await expectOneRecord(transport)
        #expect(await writes(of: transport).bodies[0].contains("2026-12-24T08:00:00"))
    }

    @Test func containerRepeatSendsTheSameKey() async throws {
        let created = QueuedTransport.Reply(status: 201, body: createdContainers)
        let transport = QueuedTransport([QueuedTransport.session(), lost, created, created])
        let service = LiveKegService(api: transport.api, retryKeys: RetryKeys())
        let request = KegCreateRequest(packageTypeID: "type-1", serialNumbers: ["KEG-1"], prefix: nil, count: nil)

        await #expect(throws: (any Error).self) { _ = try await service.create(request) }
        _ = try await service.create(request)
        _ = try await service.create(request)

        try await expectOneRecord(transport)
    }

    @Test func packageDefinitionContainerRepeatSendsTheSameKey() async throws {
        let created = QueuedTransport.Reply(status: 201, body: createdContainers)
        let transport = QueuedTransport([QueuedTransport.session(), lost, created, created])
        let service = LivePackageDefinitionsService(api: transport.api, retryKeys: RetryKeys())
        let draft = ContainerCreateDraft(packageTypeID: "type-1", label: "KEG-1")

        await #expect(throws: (any Error).self) { _ = try await service.createContainer(draft) }
        _ = try await service.createContainer(draft)
        _ = try await service.createContainer(draft)

        try await expectOneRecord(transport)
    }

    @Test func yeastHarvestRepeatSendsTheSameKeyAndTime() async throws {
        let created = QueuedTransport.Reply(status: 201, body: harvest)
        let transport = QueuedTransport([QueuedTransport.session(), lost, created, created])
        let service = LiveYeastHarvestService(api: transport.api, retryKeys: RetryKeys())
        let request = YeastHarvestCreateRequest(
            batchID: "b-1",
            harvestedAt: try date("2026-12-24T08:00:00Z"),
            amountMl: 120.5,
            sourceGeneration: 1,
            viabilityPct: nil,
            notes: nil
        )

        await #expect(throws: (any Error).self) { _ = try await service.create(request) }
        _ = try await service.create(request)
        _ = try await service.create(request)

        try await expectOneRecord(transport)
    }

    @Test func supportGrantRepeatSendsTheSameKey() async throws {
        let created = QueuedTransport.Reply(status: 201, body: grant)
        let transport = QueuedTransport([QueuedTransport.session(), lost, created, created])
        let service = LiveSupportAccessService(
            api: transport.api,
            workspace: WorkspaceResolver(api: transport.api),
            retryKeys: RetryKeys()
        )

        await #expect(throws: (any Error).self) { try await service.createGrant(hours: 24, requestID: nil) }
        try await service.createGrant(hours: 24, requestID: nil)
        try await service.createGrant(hours: 24, requestID: nil)

        try await expectOneRecord(transport)
    }

    @Test func invitationAfterARevokeIsANewOne() async throws {
        let created = QueuedTransport.Reply(status: 201, body: invitation)
        let transport = QueuedTransport([
            QueuedTransport.session(), lost, QueuedTransport.Reply(status: 204, body: ""), created,
        ])
        let service = LiveIPadE41InvitationService(api: transport.api, retryKeys: RetryKeys())

        await #expect(throws: (any Error).self) {
            _ = try await service.create(email: "a@example.com", roleID: "role-1")
        }
        try await service.revoke(id: "inv-1")
        _ = try await service.create(email: "a@example.com", roleID: "role-1")

        let creates = await transport.requests.filter { $0.method == "POST" && $0.path.hasSuffix("/invitations") }
        try #require(creates.count == 2)
        #expect(creates[0].body == creates[1].body)
        #expect(creates[0].idempotencyKey != creates[1].idempotencyKey)
    }

    @Test func releaseAfterAHoldIsANewDecision() async throws {
        let released = QueuedTransport.Reply(status: 201, body: release)
        let transport = QueuedTransport([
            QueuedTransport.session(), lost, QueuedTransport.Reply(body: heldQuality), released,
        ])
        let service = LiveIPadE21QualityService(api: transport.api, retryKeys: RetryKeys())

        await #expect(throws: (any Error).self) { try await service.release(batchID: "b-1") }
        _ = try await service.load(batchID: "b-1")
        try await service.release(batchID: "b-1")

        let sent = await writes(of: transport)
        try #require(sent.keys.count == 2)
        #expect(sent.keys[0] != sent.keys[1])
    }

    @Test func committedWriteWithoutAnswerKeepsTheKey() async throws {
        let keys = RetryKeys()
        let signature = RetryKeys.Signature(operation: "batch_create", workspaceID: "ws-1", values: [:])
        let committed = APIError.problem(
            code: APIError.alreadySavedCode,
            status: 409,
            requestId: nil,
            title: nil
        )
        let first = keys.key(for: signature)

        await #expect(throws: APIError.self) {
            try await keys.perform(signature) { _ -> String in throw committed }
        }

        #expect(keys.key(for: signature) == first)
    }
}
