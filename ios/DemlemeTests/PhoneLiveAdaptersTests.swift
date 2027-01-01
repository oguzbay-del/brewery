@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Fake server for the iPhone live adapters: session, Today, steps, CIP runs and notifications.
private actor PhoneLiveTransport: ClientTransport {
    struct Record: Sendable {
        let method: String
        let path: String
        let body: String
        let ifMatch: String?
    }

    private(set) var records: [Record] = []
    static let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000a"
    static let batchID = "0192f1c0-7a3b-7000-8000-00000000000c"
    static let stepID = "0192f1c0-7a3b-7000-8000-0000000000b1"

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
                ifMatch: request.headerFields[HTTPField.Name("If-Match")!]
            )
        )
        if path.hasPrefix("/v1/me/session") { return json(sessionJSON) }
        if path.contains("/today") { return json(todayJSON) }
        if path.contains("/steps/") { return json(stepJSON) }
        if path.hasSuffix("/steps") { return json(#"{"items":[\#(stepJSON)],"next_cursor":null}"#) }
        if path.contains("/cip-runs") { return json(cipJSON) }
        if path.hasSuffix("/actions") { return json(notification(id: "n1", status: "acknowledged")) }
        if path.contains("/notifications") {
            let items = [notification(id: "n1", status: "open"), notification(id: "n2", status: "dismissed")]
            return json(#"{"items":[\#(items.joined(separator: ","))],"next_cursor":null}"#)
        }
        var response = HTTPResponse(status: .notFound)
        response.headerFields[.contentType] = "application/problem+json"
        return (response, HTTPBody(#"{"code":"not_found","status":404}"#))
    }

    private func json(_ text: String) -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        return (response, HTTPBody(text))
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-000000000001"},\
        "workspaces":[{"id":"\(Self.workspaceID)","mode":"home","name":"Home","region":"us",\
        "status":"active","permissions":["batch.record"],"shares":[]}]}
        """
    }

    private var todayJSON: String {
        """
        {"date":"2026-12-22","brew_days":[{"batch_id":"\(Self.batchID)","recipe_name":"Citra Pale Ale",\
        "planned_at":"2026-12-22T08:00:00.123Z","next_step":"Mash"}],\
        "active_batches":[{"batch_id":"\(Self.batchID)","stage":"fermenting","next_step_due_at":null}],\
        "due_tasks":[{"batch_id":"\(Self.batchID)","step_id":"\(Self.stepID)",\
        "due_at":"2026-12-22T09:00:00Z","kind":"boil"}],\
        "unread_notification_count":0,"notifications":[]}
        """
    }

    private var stepJSON: String {
        """
        {"id":"\(Self.stepID)","batch_id":"\(Self.batchID)","position":2,"kind":"boil","name":"Boil",\
        "status":"pending","version":4,"input_source":null,"planned_start_at":null,"planned_end_at":null,\
        "actual_start_at":null,"actual_end_at":null}
        """
    }

    private var cipJSON: String {
        """
        {"items":[{"id":"c1","target_kind":"container","target_ids":["t1"],"program":"caustic-rinse",\
        "chemical":"PBW","concentration":1.0,"temperature":60.0,"started_at":"2026-12-03T08:00:00Z",\
        "ended_at":"2026-12-03T08:30:00Z","result":"pass","note":null,"created_by":"u1",\
        "steps":[{"kind":"caustic","started_at":"2026-12-03T08:00:00Z",\
        "ended_at":"2026-12-03T08:20:00Z","temperature":75}]}],"next_cursor":null}
        """
    }

    private func notification(id: String, status: String) -> String {
        """
        {"id":"\(id)","priority":1,"kind":"alert.threshold","text_key":"notification.alert.threshold",\
        "params":{"schema_version":1},"batch_id":null,"batch_step_id":null,"status":"\(status)",\
        "snoozed_until":null,"created_at":"2026-11-28T12:00:00.5Z","version":1}
        """
    }
}

private struct FakeApprovalService: IPadE20ApprovalService {
    let versions: [IPadE20PendingVersion]
    func pendingVersions() async throws -> [IPadE20PendingVersion] { versions }
    func submitReview(versionID _: String) async throws {}
    func approve(versionID _: String) async throws {}
    func reject(versionID _: String, reason _: String) async throws {}
    func release(versionID _: String) async throws {}
}

private struct FakeYeastService: YeastHarvestService {
    let harvests: [IPadE25YeastHarvest]
    func list() async throws -> [IPadE25YeastHarvest] { harvests }
    func create(_: YeastHarvestCreateRequest) async throws -> IPadE25YeastHarvest {
        throw IPadE25YeastError.unreadableResponse
    }
}

private struct FakeSummaryService: IPadE15BatchSummaryService {
    let summary: IPadE15BatchSummary
    func summary(batchID _: String) async throws -> IPadE15BatchSummary { summary }
    func saveActual(_: IPadE15ActualInput, batchID _: String) async throws -> IPadE15BatchSummary { summary }

    func transition(batchID: String, toStage _: String, version _: Int) async throws -> IPadE15BatchSummary {
        try await summary(batchID: batchID)
    }

    func deductStock(batchID _: String) async throws -> IPadE15Deduction {
        IPadE15Deduction(movements: [], skipped: [], warnings: [])
    }

    func saveTastingNote(_: String, batchID: String, version _: Int) async throws -> IPadE15BatchSummary {
        try await summary(batchID: batchID)
    }

    func stockModuleOn() async throws -> Bool { false }
}

struct PhoneLiveAdaptersTests {
    private func makeAPI(_ transport: PhoneLiveTransport) -> APIClient {
        APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
    }

    @Test("E19 shows the Today sections and one complete action for each due task")
    func todayPresentation() async throws {
        let api = makeAPI(PhoneLiveTransport())
        let loader = LivePhoneE19Loader(api: api, workspace: WorkspaceResolver(api: api))
        let presentation = try await loader.load()
        #expect(presentation.screen == .e19)
        #expect(presentation.sections.map(\.id) == ["due_tasks", "brew_days", "active_batches"])
        let action = try #require(presentation.permittedActions.first)
        #expect(presentation.permittedActions.count == 1)
        #expect(action.capability == .completeTodayTask)
        #expect(action.id == LivePhoneE19Loader.actionID(
            batchID: PhoneLiveTransport.batchID,
            stepID: PhoneLiveTransport.stepID
        ))
    }

    @Test("E19 completes a task with the step version as If-Match")
    func completeTaskSendsIfMatch() async throws {
        let transport = PhoneLiveTransport()
        let api = makeAPI(transport)
        let loader = LivePhoneE19Loader(api: api, workspace: WorkspaceResolver(api: api))
        let action = PhoneCompactAction(
            id: LivePhoneE19Loader.actionID(batchID: PhoneLiveTransport.batchID, stepID: PhoneLiveTransport.stepID),
            title: "Complete",
            systemImage: nil,
            capability: .completeTodayTask
        )
        try await loader.complete(action)
        let write = try #require(await transport.records.last)
        #expect(write.method == "PATCH")
        #expect(write.path.hasSuffix("/steps/\(PhoneLiveTransport.stepID)"))
        #expect(write.ifMatch == "\"4\"")
        #expect(write.body.contains("\"done\""))
    }

    @Test("E19 rejects an action id that is not a task")
    func unknownTaskIsRejected() async throws {
        let api = makeAPI(PhoneLiveTransport())
        let loader = LivePhoneE19Loader(api: api, workspace: WorkspaceResolver(api: api))
        let action = PhoneCompactAction(id: "other", title: "", systemImage: nil, capability: .completeTodayTask)
        await #expect(throws: PhoneLiveAdapterError.unknownTask) {
            try await loader.complete(action)
        }
    }

    @Test("E22 lists the CIP runs read only")
    func cipRuns() async throws {
        let api = makeAPI(PhoneLiveTransport())
        let presentation = try await LivePhoneE22Loader(api: api, workspace: WorkspaceResolver(api: api)).load()
        #expect(presentation.screen == .e22)
        let field = try #require(presentation.sections.first?.fields.first)
        #expect(field.label == "Caustic rinse · PBW")
        #expect(field.value.hasSuffix(CipStep.name("caustic")))
        #expect(presentation.permittedActions.isEmpty)
    }

    @Test("E61 splits active and history and sends the action")
    func notifications() async throws {
        let transport = PhoneLiveTransport()
        let api = makeAPI(transport)
        let service = LivePhoneE61Service(api: api, workspace: WorkspaceResolver(api: api))

        let active = try await service.items(history: false)
        #expect(active.map(\.id) == ["n1"])
        #expect(active.first?.isUnread == true)
        #expect(active.first?.actions.map(\.id) == ["approve", "postpone", "ignore"])

        let history = try await service.items(history: true)
        #expect(history.map(\.id) == ["n2"])
        #expect(history.first?.actions.isEmpty == true)

        try await service.perform(notificationID: "n1", action: "approve")
        let write = try #require(await transport.records.last)
        #expect(write.method == "POST")
        #expect(write.path.hasSuffix("/notifications/n1/actions"))
        #expect(write.body.contains("\"approve\""))
    }

    @Test("E61 sends no unknown action")
    func unknownNotificationAction() async throws {
        let transport = PhoneLiveTransport()
        let api = makeAPI(transport)
        let service = LivePhoneE61Service(api: api, workspace: WorkspaceResolver(api: api))
        await #expect(throws: PhoneLiveAdapterError.unknownTask) {
            try await service.perform(notificationID: "n1", action: "delete")
        }
        #expect(await transport.records.isEmpty)
    }

    @Test("E20 groups the queue by review state and shows no action")
    func approvals() async throws {
        let loader = LivePhoneE20Loader(
            service: FakeApprovalService(versions: [
                IPadE20PendingVersion(id: "v1", recipeName: "Pale", version: "3", status: "in_review", updatedAt: nil),
                IPadE20PendingVersion(id: "v2", recipeName: "Stout", version: "1", status: "approved", updatedAt: nil),
            ])
        )
        let presentation = try await loader.load()
        #expect(presentation.sections.map(\.id) == ["in_review", "approved"])
        #expect(presentation.sections.first?.fields.first?.label == "Pale · v3")
        #expect(presentation.actions.isEmpty)
    }

    @Test("E25 lists the harvests read only")
    func yeast() async throws {
        let harvest = IPadE25YeastHarvest(
            id: "h1",
            batchID: "b1",
            generation: 2,
            amountMl: 400,
            harvestedAt: Date(timeIntervalSince1970: 1_766_000_000),
            viabilityPct: nil,
            notes: nil
        )
        let presentation = try await LivePhoneE25Loader(service: FakeYeastService(harvests: [harvest])).load()
        #expect(presentation.screen == .e25)
        #expect(presentation.sections.first?.fields.first?.value == UiText.quantity(400, unitCode: "ml"))
        #expect(presentation.actions.isEmpty)
        let empty = try await LivePhoneE25Loader(service: FakeYeastService(harvests: [])).load()
        #expect(empty.sections.isEmpty)
    }

    @Test("E15 shows the server values and no action")
    func batchSummary() async throws {
        let summary = IPadE15BatchSummary(
            batchID: "b1",
            title: "B-12",
            metrics: [IPadE15Metric(id: "og_sg", planned: 1.05, actual: nil, difference: nil, unitCode: "sg")],
            steps: IPadE15Steps(done: 3, total: 8)
        )
        let presentation = try await LivePhoneE15Loader(service: FakeSummaryService(summary: summary), batchID: "b1")
            .load()
        #expect(presentation.title == "B-12")
        #expect(presentation.sections.first?.fields.map(\.id) == ["og_sg", "steps"])
        #expect(presentation.sections.first?.fields.last?.value == "3/8")
        #expect(presentation.permittedActions.isEmpty)
    }

    @Test("The new More rows are in the iPhone scope")
    func moreRowsInScope() {
        for key in [PhoneScreenKey.e15, .e19, .e20, .e22, .e25, .e61] {
            #expect(PhoneScreenScope.mode(for: key) != .outOfScope)
        }
        #expect(PhoneScreenScope.mode(for: .e20) == .readOnly)
        #expect(PhoneScreenScope.mode(for: .e25) == .readOnly)
    }
}
