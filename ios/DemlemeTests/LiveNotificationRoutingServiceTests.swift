@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Request log and queued answers for the live-service tests of the delivery screens.
actor QueuedTransport: ClientTransport {
    struct Request: Sendable {
        let method: String
        let path: String
        let headers: HTTPFields
        let body: String

        var ifMatch: String? { HTTPField.Name("If-Match").flatMap { headers[$0] } }
        var idempotencyKey: String? { HTTPField.Name("Idempotency-Key").flatMap { headers[$0] } }

        func json() throws -> [String: Any] {
            let object = try JSONSerialization.jsonObject(with: Data(body.utf8))
            return try #require(object as? [String: Any])
        }
    }

    struct Reply: Sendable {
        var status = 200
        var body: String
        var etag: String?
    }

    /// A workspace session, the first request of a `WorkspaceResolver`.
    static func session(mode: String = "home") -> Reply {
        Reply(body: """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"session-1","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"user-1"},\
        "workspaces":[{"id":"ws-1","mode":"\(mode)","name":"Brewery","region":"us","status":"active",\
        "permissions":[],"shares":[],"landing_screen":null}]}
        """)
    }

    static func problem(_ status: Int) -> Reply {
        Reply(
            status: status,
            body: #"{"code":"forbidden","status":\#(status),"title":"No","request_id":"req-9"}"#
        )
    }

    private var replies: [Reply]
    private(set) var requests: [Request] = []

    init(_ replies: [Reply]) {
        self.replies = replies
    }

    nonisolated var api: APIClient {
        APIClient(
            serverURL: URL(string: "https://gristora.test") ?? URL(fileURLWithPath: "/"),
            transport: self
        )
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var text = ""
        if let body { text = try await String(collecting: body, upTo: 1_000_000) }
        requests.append(
            Request(
                method: request.method.rawValue,
                path: request.path ?? "",
                headers: request.headerFields,
                body: text
            )
        )
        guard !replies.isEmpty else { throw URLError(.badServerResponse) }
        let reply = replies.removeFirst()
        var response = HTTPResponse(status: .init(code: reply.status))
        response.headerFields[.contentType] = reply.status < 400 ? "application/json" : "application/problem+json"
        response.headerFields[.eTag] = reply.etag
        return (response, HTTPBody(reply.body))
    }
}

private let preferences = """
{"timezone":"Europe/Istanbul","quiet_start":"22:00","quiet_end":"07:00","push_enabled":true,
 "email_enabled":true,"daily_summary":true,"summary_time":"17:30"}
"""

private let shifts = """
[{"id":"shift-1","name":"Morning","days":[1,2],"start":"06:00","end":"14:00",
 "timezone":"Europe/Istanbul","member_ids":["member-1"]},
 {"id":"shift-2","name":"Night","days":[3],"start":"22:00","end":"06:00",
 "timezone":"Europe/Istanbul","member_ids":["member-2"]}]
"""

struct LiveNotificationRoutingServiceTests {
    @Test func fetchReadsPreferencesAndShifts() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(mode: "business"),
            .init(body: preferences),
            .init(body: shifts, etag: #""3""#),
        ])
        let service = LiveNotificationRoutingService(api: transport.api, locale: .en)
        let model = try await service.fetch()

        #expect(model.mode == .brewery)
        #expect(model.quietHours == "22:00–07:00")
        #expect(model.dailySummary == "17:30")
        #expect(model.shifts.map(\.hours) == ["06:00–14:00", "22:00–06:00"])
        #expect(model.priorities.count == 3)
        let paths = await transport.requests.map(\.path)
        #expect(paths.last == "/v1/workspaces/ws-1/notification-shifts")
    }

    @Test func putPreferenceSendsTheTimes() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: preferences)])
        let service = LiveNotificationRoutingService(api: transport.api)
        try await service.putPreference(
            NotificationPreferenceWrite(quietHours: "", dailySummary: "18:00", combineEvents: true, priorities: [])
        )

        let request = try #require(await transport.requests.last)
        #expect(request.method == "PUT")
        #expect(request.path == "/v1/workspaces/ws-1/me/notification-preferences")
        let body = try request.json()
        #expect(body["clear_quiet_hours"] as? Bool == true)
        #expect(body["daily_summary"] as? Bool == true)
        #expect(body["summary_time"] as? String == "18:00")
    }

    @Test func changedShiftSendsTheFullListWithIfMatch() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(mode: "business"),
            .init(body: shifts, etag: #""3""#),
            .init(body: shifts),
        ])
        let service = LiveNotificationRoutingService(api: transport.api)
        let shift = NotificationShift(id: "shift-1", name: "Early", hours: "05:00–13:00", operatorName: "")
        try await service.putShift(NotificationShiftWrite(shift: shift))

        let request = try #require(await transport.requests.last)
        #expect(request.method == "PUT")
        #expect(request.ifMatch == #""3""#)
        #expect(request.idempotencyKey?.isEmpty == false)
        let body = try request.json()
        let sent = try #require(body["shifts"] as? [[String: Any]])
        #expect(sent.count == 2)
        #expect(sent.first?["start"] as? String == "05:00")
    }

    @Test func unchangedShiftIsNotWritten() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(mode: "business"),
            .init(body: shifts, etag: #""3""#),
        ])
        let service = LiveNotificationRoutingService(api: transport.api)
        let shift = NotificationShift(id: "shift-1", name: "Morning", hours: "06:00–14:00", operatorName: "")
        try await service.putShift(NotificationShiftWrite(shift: shift))

        #expect(await transport.requests.count == 2)
    }

    @Test(arguments: [403, 404, 503])
    func serverErrorKeepsTheRequestID(status: Int) async throws {
        let transport = QueuedTransport([QueuedTransport.session(), QueuedTransport.problem(status)])
        let service = LiveNotificationRoutingService(api: transport.api)

        await #expect(throws: NotificationRoutingServiceError.request(requestID: "req-9")) {
            _ = try await service.fetch()
        }
    }
}
