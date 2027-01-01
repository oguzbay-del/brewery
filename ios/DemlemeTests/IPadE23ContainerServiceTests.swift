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
    private let labelStatus: Int

    init(labelStatus: Int = 200) {
        self.labelStatus = labelStatus
    }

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
        return route(request, path: path)
    }

    private func route(_ request: HTTPRequest, path: String) -> (HTTPResponse, HTTPBody?) {
        if path.hasPrefix("/v1/me/session") {
            return (json(status: .ok), HTTPBody(sessionJSON))
        }
        if path.contains("/labels") {
            if labelStatus != 200 {
                var response = json(status: .init(code: labelStatus))
                response.headerFields[.contentType] = "application/problem+json"
                return (response, HTTPBody("{\"code\":\"forbidden\",\"status\":\(labelStatus)}"))
            }
            var response = HTTPResponse(status: .ok)
            response.headerFields[.contentType] = "application/pdf"
            return (response, HTTPBody("%PDF-1.4 test"))
        }
        if path.hasSuffix("/containers/fill") {
            return (json(status: .ok), HTTPBody("{\"items\":[\(containerJSON)]}"))
        }
        if path.hasSuffix("/retire") {
            return (json(status: .ok), HTTPBody(containerJSON))
        }
        if request.method == .post {
            let body = "{\"items\":[{\"container\":\(containerJSON),\"scan_token\":\"t\"}]}"
            return (json(status: .created), HTTPBody(body))
        }
        if path.contains("/containers/") {
            let body = "{\"container\":\(containerJSON),\"events\":[\(eventJSON)]}"
            return (json(status: .ok), HTTPBody(body))
        }
        let list = "{\"items\":[\(containerJSON)],\"next_cursor\":null,\"status_counts\":[]}"
        return (json(status: .ok), HTTPBody(list))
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
        "status":"active","permissions":["container.view","container.manage","label.print"],"shares":[]}]}
        """
    }

    private var containerJSON: String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-0000000000e1","serial_number":"KEG-0001",\
        "package_type_id":"0192f1c0-7a3b-7000-8000-000000000102","package_type_name":"Keg 20 L",\
        "package_kind":"keg","volume_l":20.0,"status":"filled","ownership":"own",\
        "last_fill_line_id":"0192f1c0-7a3b-7000-8000-0000000000a1","last_lot_id":null,\
        "out_note":null,"version":1,"created_at":"2026-11-20T10:00:00Z",\
        "updated_at":"2026-11-20T10:00:00Z"}
        """
    }

    private var eventJSON: String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-0000000000b1","event_type":"fill",\
        "occurred_at":"2026-11-20T10:00:00Z","old_status":"clean","new_status":"filled",\
        "note":null,"last_fill_line_id":null,"last_lot_id":null,"user_id":null}
        """
    }
}

private struct FailingKegService: KegService {
    func list(query _: String?) async throws -> [KegContainer] {
        throw KegServiceError.unreadableResponse
    }

    func create(_ request: KegCreateRequest) async throws -> [KegContainer] {
        throw KegServiceError.unreadableResponse
    }

    func get(id: String) async throws -> KegDetail {
        throw KegServiceError.unreadableResponse
    }

    func fill(_ request: KegFillRequest) async throws -> [KegContainer] {
        throw KegServiceError.unreadableResponse
    }

    func retire(id: String, note: String?) async throws -> KegContainer {
        throw KegServiceError.unreadableResponse
    }

    func printLabel(id: String) async throws -> KegLabel {
        throw KegServiceError.unreadableResponse
    }
}

private struct EmptyKegService: KegService {
    func list(query _: String?) async throws -> [KegContainer] {
        []
    }

    func create(_ request: KegCreateRequest) async throws -> [KegContainer] {
        throw KegServiceError.unreadableResponse
    }

    func get(id: String) async throws -> KegDetail {
        throw KegServiceError.unreadableResponse
    }

    func fill(_ request: KegFillRequest) async throws -> [KegContainer] {
        throw KegServiceError.unreadableResponse
    }

    func retire(id: String, note: String?) async throws -> KegContainer {
        throw KegServiceError.unreadableResponse
    }

    func printLabel(id: String) async throws -> KegLabel {
        throw KegServiceError.unreadableResponse
    }
}

struct IPadE23ContainerServiceTests {
    private static let serverURL = URL(string: "https://api.example.test")!
    private static let containerID = "0192f1c0-7a3b-7000-8000-0000000000e1"
    private static let typeID = "0192f1c0-7a3b-7000-8000-000000000102"
    private static let lineID = "0192f1c0-7a3b-7000-8000-0000000000a1"

    private func makeService(_ transport: KegTransport) -> LiveKegService {
        LiveKegService(api: APIClient(serverURL: Self.serverURL, transport: transport))
    }

    @Test func listUsesContainerListEndpointWithSerialQuery() async throws {
        let transport = KegTransport()

        let kegs = try await makeService(transport).list(query: "KEG-0001")

        #expect(kegs.map(\.serialNumber) == ["KEG-0001"])
        #expect(kegs.first?.volumeL == 20)
        let record = try #require(await transport.records.last)
        #expect(record.method == "GET")
        #expect(record.path.contains("/containers"))
        #expect(record.path.contains("q=KEG-0001"))
    }

    @Test func createSendsPackageTypeAndPrefixRange() async throws {
        let transport = KegTransport()

        let kegs = try await makeService(transport).create(
            KegCreateRequest(packageTypeID: Self.typeID, serialNumbers: [], prefix: "KEG-", count: 3)
        )

        #expect(kegs.map(\.serialNumber) == ["KEG-0001"])
        let record = try #require(await transport.records.last)
        #expect(record.method == "POST")
        #expect(record.path.hasSuffix("/containers"))
        #expect(record.idempotencyKey != nil)
        let json = try Self.jsonObject(record.body)
        #expect(json["package_type_id"] as? String == Self.typeID)
        #expect(json["prefix"] as? String == "KEG-")
        #expect((json["count"] as? NSNumber)?.intValue == 3)
        #expect(json["serial_numbers"] == nil)
    }

    @Test func createSendsExplicitSerialNumbers() async throws {
        let transport = KegTransport()

        _ = try await makeService(transport).create(
            KegCreateRequest(packageTypeID: Self.typeID, serialNumbers: ["A-1", "A-2"], prefix: nil, count: nil)
        )

        let record = try #require(await transport.records.last)
        let json = try Self.jsonObject(record.body)
        #expect(json["serial_numbers"] as? [String] == ["A-1", "A-2"])
    }

    @Test func getUsesContainerIDPathAndReadsEvents() async throws {
        let transport = KegTransport()

        let detail = try await makeService(transport).get(id: Self.containerID)

        #expect(detail.container.status == "filled")
        #expect(detail.events.map(\.eventType) == ["fill"])
        let record = try #require(await transport.records.last)
        #expect(record.method == "GET")
        #expect(record.path.hasSuffix("/containers/\(Self.containerID)"))
    }

    @Test func fillPostsRunLineAndContainerIDs() async throws {
        let transport = KegTransport()

        let filled = try await makeService(transport).fill(
            KegFillRequest(packagingRunLineID: Self.lineID, containerIDs: [Self.containerID], lotID: nil)
        )

        #expect(filled.first?.lastFillLineID == Self.lineID)
        let record = try #require(await transport.records.last)
        #expect(record.method == "POST")
        #expect(record.path.hasSuffix("/containers/fill"))
        #expect(record.idempotencyKey != nil)
        let json = try Self.jsonObject(record.body)
        #expect(json["packaging_run_line_id"] as? String == Self.lineID)
        #expect(json["container_ids"] as? [String] == [Self.containerID])
    }

    @Test func retirePostsNoteWithoutIdempotencyKey() async throws {
        let transport = KegTransport()

        let keg = try await makeService(transport).retire(id: Self.containerID, note: "dented")

        #expect(keg.id == Self.containerID)
        let record = try #require(await transport.records.last)
        #expect(record.path.hasSuffix("/containers/\(Self.containerID)/retire"))
        #expect(record.idempotencyKey == nil)
        let json = try Self.jsonObject(record.body)
        #expect(json["note"] as? String == "dented")
    }

    @Test func labelPrintPostsContainerTargetAndReturnsPDF() async throws {
        let transport = KegTransport()

        let label = try await makeService(transport).printLabel(id: Self.containerID)

        #expect(String(data: label.pdf, encoding: .utf8)?.hasPrefix("%PDF") == true)
        let record = try #require(await transport.records.last)
        #expect(record.method == "POST")
        #expect(record.path.contains("/labels"))
        #expect(record.idempotencyKey == nil)
        let json = try Self.jsonObject(record.body)
        let targets = try #require(json["targets"] as? [[String: Any]])
        #expect(targets.first?["kind"] as? String == "container")
        #expect(targets.first?["id"] as? String == Self.containerID)
    }

    @Test @MainActor func printLabelWritesAFileForTheShareSheet() async throws {
        let store = IPadE23ContainerStore(service: makeService(KegTransport()))

        let printed = await store.printLabel(id: Self.containerID)

        #expect(printed)
        let file = try #require(store.labelFile)
        #expect(file.url.pathExtension == "pdf")
        #expect(try Data(contentsOf: file.url) == store.lastLabel?.pdf)
        store.discardLabel()
        #expect(store.labelFile == nil)
        #expect(!FileManager.default.fileExists(atPath: file.url.path))
    }

    @Test(arguments: [403, 500]) @MainActor func refusedLabelPrintWritesNoFile(status: Int) async {
        let store = IPadE23ContainerStore(service: makeService(KegTransport(labelStatus: status)))

        let printed = await store.printLabel(id: Self.containerID)

        #expect(!printed)
        #expect(store.labelFile == nil)
        #expect(store.access == (status == 403 ? .permissionDenied : .allowed))
        #expect(store.actionError != nil)
    }

    @Test(arguments: KatalogLocale.allCases) func shareTextExists(locale: KatalogLocale) {
        #expect(UiText.text("keg.detail_share", locale: locale) != "keg.detail_share")
    }

    @Test @MainActor func resolveKeepsUUIDAndFindsSerial() async {
        let transport = KegTransport()
        let store = IPadE23ContainerStore(service: makeService(transport))

        let byID = await store.resolve(code: Self.containerID)
        let bySerial = await store.resolve(code: "keg-0001")
        let missing = await store.resolve(code: "NOPE")

        #expect(byID == Self.containerID)
        #expect(bySerial == Self.containerID)
        #expect(missing == nil)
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
