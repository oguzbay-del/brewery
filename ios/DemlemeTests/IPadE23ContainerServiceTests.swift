@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor KegTransport: ClientTransport {
    struct RequestRecord: Sendable {
        let method: String
        let path: String
        let body: String
        let idempotencyKey: String?
    }

    private(set) var records: [RequestRecord] = []
    private let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let bodyData = if let body {
            try await Data(collecting: body, upTo: 1 << 20)
        } else {
            Data()
        }
        let path = request.path ?? ""
        records.append(
            RequestRecord(
                method: request.method.rawValue,
                path: path,
                body: String(data: bodyData, encoding: .utf8) ?? "",
                idempotencyKey: request.headerFields[HTTPField.Name("Idempotency-Key")!]
            )
        )

        if path.hasPrefix("/v1/me/session") {
            return (json(status: .ok), HTTPBody(sessionJSON))
        }
        if request.method == .get, path.hasSuffix("/containers") {
            return (json(status: .ok), HTTPBody(listJSON))
        }
        if request.method == .post, path.hasSuffix("/containers") {
            return (json(status: .created), HTTPBody(detailJSON))
        }
        if path.hasSuffix("/fill") {
            return (json(status: .ok), HTTPBody(detailJSON))
        }
        if path.hasSuffix("/retire") {
            return (json(status: .ok), HTTPBody(detailJSON))
        }
        if path.contains("/label") {
            return (json(status: .ok), HTTPBody(labelJSON))
        }
        if request.method == .get, path.contains("/containers/") {
            return (json(status: .ok), HTTPBody(detailJSON))
        }
        return (json(status: .ok), HTTPBody("{}"))
    }

    private func json(status: HTTPResponse.Status) -> HTTPResponse {
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = "application/json"
        return response
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"\(workspaceID)","mode":"business","name":"Brewery","region":"us",\
        "status":"active","permissions":["container.view","container.manage","label.print"]}]}
        """
    }

    private var listJSON: String {
        """
        {"items":[{"id":"0192f1c0-7a3b-7000-8000-0000000000e1","code":"K-0001",\
        "name":"Keg 1","status":"empty","capacity_l":50.0}]}
        """
    }

    private var detailJSON: String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-0000000000e1","code":"K-0001","name":"Keg 1",\
        "status":"filled","capacity_l":50.0,"current_volume_l":20.0,\
        "batch_id":"0192f1c0-7a3b-7000-8000-0000000000d1","batch_code":"B-0002",\
        "filled_at":"2026-11-20T10:00:00Z","retired_at":null}
        """
    }

    private var labelJSON: String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-0000000000f1","code":"K-0001",\
        "qr_payload":"https://example.test/kegs/0192f1c0-7a3b-7000-8000-0000000000e1"}
        """
    }
}

private struct FailingKegService: KegService {
    func list() async throws -> [KegSummary] {
        throw KegServiceError.unreadableResponse
    }

    func create(_ request: KegCreateRequest) async throws -> KegSummary {
        throw KegServiceError.unreadableResponse
    }

    func get(id: String) async throws -> KegDetail {
        throw KegServiceError.unreadableResponse
    }

    func fill(id: String, request: KegFillRequest) async throws -> KegDetail {
        throw KegServiceError.unreadableResponse
    }

    func retire(id: String) async throws -> KegDetail {
        throw KegServiceError.unreadableResponse
    }

    func printLabel(id: String) async throws -> KegLabel {
        throw KegServiceError.unreadableResponse
    }
}

private struct EmptyKegService: KegService {
    func list() async throws -> [KegSummary] {
        []
    }

    func create(_ request: KegCreateRequest) async throws -> KegSummary {
        throw KegServiceError.unreadableResponse
    }

    func get(id: String) async throws -> KegDetail {
        throw KegServiceError.unreadableResponse
    }

    func fill(id: String, request: KegFillRequest) async throws -> KegDetail {
        throw KegServiceError.unreadableResponse
    }

    func retire(id: String) async throws -> KegDetail {
        throw KegServiceError.unreadableResponse
    }

    func printLabel(id: String) async throws -> KegLabel {
        throw KegServiceError.unreadableResponse
    }
}

struct IPadE23ContainerServiceTests {
    private static let serverURL = URL(string: "https://api.example.test")!
    private static let containerID = "0192f1c0-7a3b-7000-8000-0000000000e1"

    @Test func listUsesContainerListEndpoint() async throws {
        let transport = KegTransport()
        let service = LiveKegService(
            api: APIClient(serverURL: Self.serverURL, transport: transport)
        )

        let kegs = try await service.list()

        #expect(kegs.map(\.code) == ["K-0001"])
        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "GET")
        #expect(record.path.hasSuffix("/containers"))
    }

    @Test func createSendsIdempotencyKeyAndName() async throws {
        let transport = KegTransport()
        let service = LiveKegService(
            api: APIClient(serverURL: Self.serverURL, transport: transport)
        )

        let keg = try await service.create(
            KegCreateRequest(code: "K-0002", name: "Keg 2", capacityL: 30)
        )

        #expect(keg.code == "K-0001")
        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "POST")
        #expect(record.path.hasSuffix("/containers"))
        #expect(record.idempotencyKey != nil)
        let json = try Self.jsonObject(record.body)
        #expect(json["name"] as? String == "Keg 2")
        #expect((json["capacity_l"] as? NSNumber)?.doubleValue == 30)
    }

    @Test func getUsesContainerIDPath() async throws {
        let transport = KegTransport()
        let service = LiveKegService(
            api: APIClient(serverURL: Self.serverURL, transport: transport)
        )

        let detail = try await service.get(id: Self.containerID)

        #expect(detail.status == "filled")
        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "GET")
        #expect(record.path.hasSuffix("/containers/\(Self.containerID)"))
    }

    @Test func fillPostsBatchIDToFillPath() async throws {
        let transport = KegTransport()
        let service = LiveKegService(
            api: APIClient(serverURL: Self.serverURL, transport: transport)
        )

        let detail = try await service.fill(
            id: Self.containerID,
            request: KegFillRequest(
                batchID: "0192f1c0-7a3b-7000-8000-0000000000d1",
                volumeL: 20,
                note: nil
            )
        )

        #expect(detail.currentVolumeL == 20)
        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.method == "POST")
        #expect(record.path.hasSuffix("/fill"))
        #expect(record.idempotencyKey != nil)
        let json = try Self.jsonObject(record.body)
        #expect(json["batch_id"] as? String == "0192f1c0-7a3b-7000-8000-0000000000d1")
        #expect((json["volume_l"] as? NSNumber)?.doubleValue == 20)
    }

    @Test func retirePostsToRetirePath() async throws {
        let transport = KegTransport()
        let service = LiveKegService(
            api: APIClient(serverURL: Self.serverURL, transport: transport)
        )

        _ = try await service.retire(id: Self.containerID)

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.path.hasSuffix("/retire"))
        #expect(record.idempotencyKey != nil)
    }

    @Test func labelPrintPostsToLabelPath() async throws {
        let transport = KegTransport()
        let service = LiveKegService(
            api: APIClient(serverURL: Self.serverURL, transport: transport)
        )

        let label = try await service.printLabel(id: Self.containerID)

        #expect(label.code == "K-0001")
        #expect(label.qrPayload.contains(Self.containerID))
        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.path.contains("/label"))
        #expect(record.idempotencyKey != nil)
    }

    @Test @MainActor func accessMappingUsesHTTPStatus() {
        #expect(IPadE23ContainerStore.access(for: 401) == .signInRequired)
        #expect(IPadE23ContainerStore.access(for: 403) == .permissionDenied)
        #expect(IPadE23ContainerStore.access(for: 500) == .allowed)
    }

    @Test @MainActor func storeReportsFailedStateWhenServiceFails() async {
        let store = IPadE23ContainerStore(service: FailingKegService())

        await store.load()

        guard case let .failed(requestID) = store.state else {
            Issue.record("expected failed state")
            return
        }
        #expect(requestID == nil)
    }

    @Test @MainActor func storeReportsEmptyStateForNoKegs() async {
        let store = IPadE23ContainerStore(service: EmptyKegService())

        await store.load()

        guard case .empty = store.state else {
            Issue.record("expected empty state")
            return
        }
    }

    private static func jsonObject(_ text: String) throws -> [String: Any] {
        let data = try #require(text.data(using: .utf8))
        return try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }
}
