@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor BrewDayTransport: ClientTransport {
    struct Record: Sendable {
        let method: String
        let path: String
        let body: String
        let contentType: String?
        let ifMatch: String?
        let idempotencyKey: String?
    }

    private(set) var records: [Record] = []
    private let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000a"
    private let batchID = "0192f1c0-7a3b-7000-8000-00000000000c"

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let bodyData = if let body { try await Data(collecting: body, upTo: 1 << 20) } else { Data() }
        let path = request.path ?? ""
        records.append(
            Record(
                method: request.method.rawValue,
                path: path,
                body: String(data: bodyData, encoding: .utf8) ?? "",
                contentType: request.headerFields[.contentType],
                ifMatch: request.headerFields[HTTPField.Name("If-Match")!],
                idempotencyKey: request.headerFields[HTTPField.Name("Idempotency-Key")!]
            )
        )
        if path.hasPrefix("/v1/me/session") { return json(.ok, sessionJSON) }
        if request.method == .get, path.hasSuffix("/batches/\(batchID)") {
            var (response, body) = json(.ok, "{}")
            response.headerFields[HTTPField.Name("ETag")!] = "\"7\""
            return (response, body)
        }
        if path.hasSuffix("/brew-day-package"), request.method == .get {
            return json(.notFound, #"{"code":"not_found","status":404}"#)
        }
        if path.hasSuffix("/brew-day-package") { return json(.created, packageJSON) }
        if path.hasSuffix("/transition") { return json(.ok, "{}") }
        if path.contains("/steps/") { return json(.ok, stepJSON) }
        if path.hasSuffix("/steps") { return json(.ok, #"{"items":[\#(stepJSON)],"next_cursor":null}"#) }
        return json(.ok, #"{"created":1,"duplicates":0,"items":[]}"#)
    }

    private func json(_ status: HTTPResponse.Status, _ text: String) -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = status.code < 400 ? "application/json" : "application/problem+json"
        return (response, HTTPBody(text))
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-000000000001"},\
        "workspaces":[{"id":"\(workspaceID)","mode":"home","name":"Home","region":"us","status":"active",\
        "permissions":["batch.record"],"shares":[]}]}
        """
    }

    private var stepJSON: String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-0000000000b1","batch_id":"0192f1c0-7a3b-7000-8000-00000000000c",\
        "position":2,"kind":"boil","name":"Boil","status":"done","version":4,"input_source":"manual",\
        "planned_start_at":null,"planned_end_at":null,"actual_start_at":"2026-12-21T09:00:00.123456Z",\
        "actual_end_at":"2026-12-21T10:00:00Z"}
        """
    }

    private var packageJSON: String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-0000000000p1","batch_id":"0192f1c0-7a3b-7000-8000-00000000000c",\
        "content_version":3,"created_at":"2026-12-21T08:00:00Z","expires_at":"2026-12-24T08:00:00Z",\
        "key_id":"k1","revoked_at":null,"signature":"c2ln",\
        "content":{"schema_version":1,"batch":{"name":"Citra Pale Ale","code":"B-12"},\
        "steps":[{"position":2,"step_id":"0192f1c0-7a3b-7000-8000-0000000000b1","kind":"boil",\
        "name":"Boil","duration_min":60.0,"timers":[\
        {"label":"Add Cascade (30.0 g)","at_min":50.0,"duration_s":0.0},\
        {"label":"Add Magnum (20.0 g)","at_min":0.0,"duration_s":0.0}]}]}}
        """
    }
}

struct BrewDayServiceTests {
    private let batchID = "0192f1c0-7a3b-7000-8000-00000000000c"

    private func makeService(_ transport: BrewDayTransport) -> LiveBrewDayService {
        let api = APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        return LiveBrewDayService(api: api, workspace: WorkspaceResolver(api: api))
    }

    @Test func stepsAreReadInPositionOrder() async throws {
        let service = makeService(BrewDayTransport())
        let steps = try await service.steps(batchID: batchID)
        #expect(steps.count == 1)
        #expect(steps.first?.kind == "boil")
        #expect(steps.first?.stepStatus == .done)
        #expect(steps.first?.version == 4)
    }

    @Test func missingPackageIsNilAndCreateSendsAnIdempotencyKey() async throws {
        let transport = BrewDayTransport()
        let service = makeService(transport)

        let latest = try await service.latestPackage(batchID: batchID)
        #expect(latest == nil)

        let created = try await service.createPackage(batchID: batchID)
        #expect(created.contentVersion == 3)
        #expect(created.batchName == "Citra Pale Ale")
        #expect(created.steps.first?.timers.map(\.atMinute) == [0, 50])
        let record = try #require(await transport.records.last)
        #expect(record.method == "POST")
        #expect(record.idempotencyKey?.isEmpty == false)
    }

    @Test func updateStepSendsAMergePatchWithIfMatch() async throws {
        let transport = BrewDayTransport()
        let service = makeService(transport)
        let at = Date(timeIntervalSince1970: 1_800_000_000)
        let change = BrewDayStepChange(stepID: "0192f1c0-7a3b-7000-8000-0000000000b1", status: .done, at: at)

        let step = try await service.updateStep(batchID: batchID, change: change, version: 3)

        #expect(step.version == 4)
        let record = try #require(await transport.records.last)
        #expect(record.method == "PATCH")
        #expect(record.path.hasSuffix("/steps/0192f1c0-7a3b-7000-8000-0000000000b1"))
        #expect(record.contentType?.hasPrefix("application/merge-patch+json") == true)
        #expect(record.ifMatch == "\"3\"")
        let json = try #require(
            JSONSerialization.jsonObject(with: Data(record.body.utf8)) as? [String: Any]
        )
        #expect(json["status"] as? String == "done")
        #expect(json["input_source"] as? String == "manual")
        #expect(json["actual_end_at"] is String)
        #expect(json["actual_start_at"] == nil)
    }

    @Test func updateStepWithoutVersionSendsNoIfMatch() async throws {
        let transport = BrewDayTransport()
        let service = makeService(transport)
        let change = BrewDayStepChange(stepID: "0192f1c0-7a3b-7000-8000-0000000000b1", status: .running, at: Date())

        _ = try await service.updateStep(batchID: batchID, change: change, version: nil)

        let record = try #require(await transport.records.last)
        #expect(record.ifMatch == nil)
    }

    @Test func sendPostsTheReadingsInSIUnits() async throws {
        let transport = BrewDayTransport()
        let service = makeService(transport)
        let reading = BrewDayMeasurement(
            id: "0192f1c0-7a3b-7000-8000-0000000000m1",
            kind: .volume,
            value: 28.4,
            measuredAt: Date(timeIntervalSince1970: 1_800_000_000),
            packageID: "0192f1c0-7a3b-7000-8000-0000000000p1"
        )

        try await service.send(batchID: batchID, measurements: [reading])

        let record = try #require(await transport.records.last)
        #expect(record.method == "POST")
        #expect(record.path.hasSuffix("/measurements"))
        let json = try #require(
            JSONSerialization.jsonObject(with: Data(record.body.utf8)) as? [String: Any]
        )
        let item = try #require((json["items"] as? [[String: Any]])?.first)
        #expect(item["kind"] as? String == "volume_l")
        #expect((item["value"] as? NSNumber)?.doubleValue == 28.4)
        #expect(item["package_id"] as? String == "0192f1c0-7a3b-7000-8000-0000000000p1")
        #expect(item["source"] as? String == "manual")
    }

    @Test func handoffSavesReadingsThenMovesWithIfMatch() async throws {
        let transport = BrewDayTransport()
        let service = makeService(transport)
        let readings = FermentationHandoffReadings(originalGravity: 1.05, volumeL: 20)

        let stamp = FermentationHandoffStamp(gravityID: "g-1", volumeID: "v-1", measuredAt: Date())

        try await service.handoff(batchID: batchID, readings: readings, stamp: stamp)

        let records = await transport.records
        let measurementIndex = try #require(records.firstIndex { $0.path.hasSuffix("/measurements") })
        let getIndex = try #require(
            records.firstIndex { $0.method == "GET" && $0.path.hasSuffix("/batches/\(batchID)") }
        )
        let transitionIndex = try #require(records.firstIndex { $0.path.hasSuffix("/transitions") })
        #expect(measurementIndex < getIndex)
        #expect(getIndex < transitionIndex)
        let transition = records[transitionIndex]
        #expect(transition.method == "POST")
        #expect(transition.ifMatch == "\"7\"")
        let json = try #require(
            JSONSerialization.jsonObject(with: Data(transition.body.utf8)) as? [String: Any]
        )
        #expect(json["to_stage"] as? String == "fermenting")
    }

    @Test func connectionErrorsAreOffline() {
        #expect(BrewDayConnection.isOffline(URLError(.notConnectedToInternet)))
        #expect(!BrewDayConnection.isOffline(APIError.unexpected(status: 500)))
        #expect(!BrewDayConnection.isOffline(CancellationError()))
    }
}

struct BrewDayDecodingTests {
    @Test func dateReadsSixFractionDigits() throws {
        let date = try #require(BrewDayDecoding.date("2026-12-21T09:00:00.250000Z"))
        let plain = try #require(BrewDayDecoding.date("2026-12-21T09:00:00Z"))
        #expect(abs(date.timeIntervalSince(plain) - 0.25) < 0.0001)
        #expect(BrewDayDecoding.date("2026-12-21T12:00:00+03:00") == BrewDayDecoding.date("2026-12-21T09:00:00Z"))
        #expect(BrewDayDecoding.date(nil) == nil)
        #expect(BrewDayDecoding.date("yesterday") == nil)
    }

    @Test func unknownStatusIsKept() throws {
        let json = #"{"items":[{"id":"a","position":0,"kind":"prepare","name":"P","status":"paused","version":1}]}"#
        let data = Data(json.utf8)
        let steps = try BrewDayDecoding.steps(data)
        #expect(steps.first?.status == "paused")
        #expect(steps.first?.stepStatus == nil)
        #expect(steps.first?.isOpen == false)
    }

    @Test func packageUsability() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        #expect(BrewDayFixtures.dayPackage(expiresAt: now.addingTimeInterval(1)).isUsable(at: now))
        #expect(!BrewDayFixtures.dayPackage(expiresAt: now).isUsable(at: now))
        #expect(BrewDayFixtures.dayPackage(expiresAt: nil).isUsable(at: now))
    }
}
