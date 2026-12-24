@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private struct StubWorkspaceProvider: WaterReportWorkspaceProvider {
    let id: String?

    func workspaceID() async throws -> String? {
        id
    }
}

private struct StubRequest: Sendable {
    let path: String
    let headerFields: HTTPFields
    let body: String

    var idempotencyKey: String? {
        HTTPField.Name("Idempotency-Key").flatMap { headerFields[$0] }
    }

    var ifMatch: String? {
        HTTPField.Name("If-Match").flatMap { headerFields[$0] }
    }
}

private enum StubReply: Sendable {
    case ok(body: String, etag: String?)
    case offline
}

private enum StubTransportFailure: Error {
    case noReply
}

private actor StubTransport: ClientTransport {
    private var replies: [StubReply]
    private(set) var requests: [StubRequest] = []

    init(replies: [StubReply]) {
        self.replies = replies
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let text = try await Self.text(of: body)
        requests.append(
            StubRequest(
                path: request.path ?? "",
                headerFields: request.headerFields,
                body: text
            )
        )
        guard !replies.isEmpty else {
            throw StubTransportFailure.noReply
        }
        switch replies.removeFirst() {
        case let .ok(body, etag):
            return Self.response(body: body, etag: etag)
        case .offline:
            throw URLError(.notConnectedToInternet)
        }
    }

    private static func text(of body: HTTPBody?) async throws -> String {
        guard let body else { return "" }
        var bytes: [UInt8] = []
        for try await part in body {
            bytes.append(contentsOf: part)
        }
        return String(bytes: bytes, encoding: .utf8) ?? ""
    }

    private static func response(body: String, etag: String?) -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        response.headerFields[.eTag] = etag
        return (response, HTTPBody(body))
    }
}

private func makeAPIClient(_ transport: StubTransport) -> APIClient {
    let url = URL(string: "https://gristora.test") ?? URL(fileURLWithPath: "/")
    return APIClient(serverURL: url, transport: transport)
}

private func makeInput() -> WaterProfileInput? {
    let draft = WaterReportDraft(
        profileName: "Istanbul supply",
        ions: [
            DeliveryEditableField(
                id: "ca",
                label: DeliveryText(key: "water.calcium_ppm", fallback: "Calcium"),
                value: "38",
                unit: "mg/L"
            ),
            DeliveryEditableField(
                id: "mg",
                label: DeliveryText(key: "water.magnesium_ppm", fallback: "Magnesium"),
                value: "8",
                unit: "mg/L"
            ),
            DeliveryEditableField(
                id: "ph",
                label: DeliveryText(key: "water.ph", fallback: "Water pH"),
                value: "7.6"
            ),
            DeliveryEditableField(
                id: "fe",
                label: DeliveryText(key: "water.iron_ppm", fallback: "Iron"),
                value: "0.2",
                unit: "mg/L"
            ),
        ],
        reportDate: "2026-09",
        documentLabel: "report.pdf",
        serverAnalysis: nil,
        reminder: nil
    )
    return WaterProfileInput(draft: draft)
}

private func jsonObject(_ text: String) throws -> [String: Any] {
    let object = try JSONSerialization.jsonObject(with: Data(text.utf8))
    return try #require(object as? [String: Any])
}

struct LiveWaterReportServiceTests {
    @Test func createSendsTheWaterProfileFields() async throws {
        let transport = StubTransport(replies: [
            .ok(
                body: #"{"id":"profile-1","name":"Istanbul supply","calcium_mg_l":38,"ph":7.6}"#,
                etag: #""etag-1""#
            )
        ])
        let service = LiveWaterReportService(
            api: makeAPIClient(transport),
            workspace: StubWorkspaceProvider(id: "ws-1")
        )
        let profile = try #require(makeInput())
        let snapshot = try await service.create(profile)

        #expect(snapshot.id == "profile-1")
        #expect(snapshot.name == "Istanbul supply")
        #expect(snapshot.reportDate == "2026-09")
        #expect(snapshot.documentLabel == "report.pdf")
        #expect(snapshot.serverAnalysis == nil)
        #expect(snapshot.reminder == nil)
        #expect(snapshot.ions.contains(WaterIonValue(id: "ca", amount: 38, unit: "mg/L")))
        #expect(snapshot.ions.contains(WaterIonValue(id: "ph", amount: 7.6, unit: "")))

        let requests = await transport.requests
        #expect(requests.count == 1)
        let request = try #require(requests.first)
        #expect(request.idempotencyKey?.isEmpty == false)
        #expect(request.path.contains("ws-1"))
        let body = try jsonObject(request.body)
        #expect(body["kind"] as? String == "source")
        #expect(body["name"] as? String == "Istanbul supply")
        #expect(body["calcium_mg_l"] as? Double == 38)
        #expect(body["magnesium_mg_l"] as? Double == 8)
        #expect(body["ph"] as? Double == 7.6)
        #expect(body["iron_mg_l"] == nil)
    }

    @Test func updateSendsTheStoredETagAsIfMatch() async throws {
        let transport = StubTransport(replies: [
            .ok(
                body: #"{"id":"profile-1","name":"Istanbul supply","calcium_mg_l":38}"#,
                etag: #""etag-1""#
            ),
            .ok(
                body: """
                {"id":"profile-1","name":"Istanbul supply","calcium_mg_l":40,"version":2,\
                "created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:05:00Z"}
                """,
                etag: #""etag-2""#
            ),
        ])
        let service = LiveWaterReportService(
            api: makeAPIClient(transport),
            workspace: StubWorkspaceProvider(id: "ws-1")
        )
        let profile = try #require(makeInput())
        _ = try await service.create(profile)
        let snapshot = try await service.update(id: "profile-1", input: profile)

        #expect(snapshot.ions.contains(WaterIonValue(id: "ca", amount: 40, unit: "mg/L")))
        let requests = await transport.requests
        #expect(requests.count == 2)
        #expect(requests.first?.ifMatch == nil)
        #expect(requests.last?.ifMatch == #""etag-1""#)
    }

    @Test func updateWithoutASavedProfileFails() async throws {
        let transport = StubTransport(replies: [])
        let service = LiveWaterReportService(
            api: makeAPIClient(transport),
            workspace: StubWorkspaceProvider(id: "ws-1")
        )
        let profile = try #require(makeInput())
        var failure: LiveWaterReportError?
        do {
            _ = try await service.update(id: "profile-1", input: profile)
        } catch let error as LiveWaterReportError {
            failure = error
        }
        #expect(failure == .missingETag)
        #expect(await transport.requests.isEmpty)
    }

    @Test func missingWorkspaceStopsTheRequest() async throws {
        let transport = StubTransport(replies: [])
        let service = LiveWaterReportService(
            api: makeAPIClient(transport),
            workspace: StubWorkspaceProvider(id: nil)
        )
        let profile = try #require(makeInput())
        var failure: LiveWaterReportError?
        do {
            _ = try await service.create(profile)
        } catch let error as LiveWaterReportError {
            failure = error
        }
        #expect(failure == .noWorkspace)
        #expect(await transport.requests.isEmpty)
    }

    @Test func offlineCreateThrows() async throws {
        let transport = StubTransport(replies: [.offline])
        let service = LiveWaterReportService(
            api: makeAPIClient(transport),
            workspace: StubWorkspaceProvider(id: "ws-1")
        )
        let profile = try #require(makeInput())
        var offline = false
        do {
            _ = try await service.create(profile)
        } catch {
            // The generated client wraps the transport error in a `ClientError`.
            offline = BrewDayConnection.isOffline(error)
        }
        #expect(offline)
        #expect(await transport.requests.count == 1)
    }
}
