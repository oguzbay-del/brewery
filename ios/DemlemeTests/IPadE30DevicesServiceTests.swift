@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private enum DeviceFixtures {
    static let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"
    static let deviceID = "0192f1c0-7a3b-7000-8000-00000000000f"

    static let device = """
    {"id":"\(deviceID)","kind":"ispindel","name":"Bar A iSpindel",\
    "batch_id":null,"calibration":null,\
    "created_at":"2026-11-20T10:00:00Z",\
    "updated_at":"2026-11-21T09:00:00Z",\
    "ingest_key_rotated_at":"2026-11-20T10:00:00Z",\
    "last_data_at":"2026-11-21T09:00:00Z","version":3}
    """

    static let deviceWithKey = """
    {"id":"\(deviceID)","kind":"ispindel","name":"Bar A iSpindel",\
    "batch_id":null,"calibration":null,\
    "created_at":"2026-11-20T10:00:00Z",\
    "updated_at":"2026-11-21T09:00:00Z",\
    "ingest_key_rotated_at":"2026-11-20T10:00:00Z",\
    "last_data_at":null,"version":1,\
    "ingest_key":"test-key","ingest_path":"/v1/ingest/test","ingest_url":null}
    """

    static let deviceList = """
    {"items":[\(device)],"next_cursor":null}
    """

    static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b",\
    "step_up_at":null},\
    "user":{"contact_email":"a@example.com","display_name":"A",\
    "id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
    "workspaces":[{"id":"\(workspaceID)","mode":"home","name":"Home","region":"us",\
    "status":"active","permissions":["device.manage"],"shares":[]}]}
    """

    static let sessionWithoutWorkspace = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b",\
    "step_up_at":null},\
    "user":{"contact_email":"a@example.com","display_name":"A",\
    "id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
    "workspaces":[]}
    """
}

private actor DeviceTransport: ClientTransport {
    struct RequestRecord: Sendable {
        let method: String
        let path: String
        let body: String
    }

    private(set) var records: [RequestRecord] = []
    private let hasWorkspace: Bool

    init(hasWorkspace: Bool = true) {
        self.hasWorkspace = hasWorkspace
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
        let method = request.method.rawValue
        let path = request.path ?? ""
        records.append(
            RequestRecord(
                method: method,
                path: path,
                body: String(data: bodyData, encoding: .utf8) ?? ""
            )
        )

        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"

        if path.hasPrefix("/v1/me/session") {
            let payload = hasWorkspace
                ? DeviceFixtures.session
                : DeviceFixtures.sessionWithoutWorkspace
            return (response, HTTPBody(payload))
        }

        if method == "DELETE" {
            return (HTTPResponse(status: .noContent), nil)
        }

        if method == "POST" {
            var created = HTTPResponse(status: .created)
            created.headerFields[.contentType] = "application/json"
            return (created, HTTPBody(DeviceFixtures.deviceWithKey))
        }

        if path.hasSuffix("/devices") {
            return (response, HTTPBody(DeviceFixtures.deviceList))
        }

        if path.contains("/devices/") {
            return (response, HTTPBody(DeviceFixtures.device))
        }

        throw ProductScreenServiceError.unreadableResponse
    }
}

private func makeClient(_ transport: DeviceTransport) -> APIClient {
    APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
}

private struct EmptyDeviceListService: DeviceListService {
    func list() async throws -> [DeviceSummary] { [] }
}

private struct FailingDeviceListService: DeviceListService {
    struct Boom: Error {}
    func list() async throws -> [DeviceSummary] { throw Boom() }
}

struct IPadE30DevicesServiceTests {
    @Test func listUsesWorkspaceDevicesPath() async throws {
        let transport = DeviceTransport()
        let service = LiveDeviceListService(api: makeClient(transport))

        let devices = try await service.list()

        #expect(devices.count == 1)
        #expect(devices.first?.name == "Bar A iSpindel")
        #expect(devices.first?.kind == "ispindel")
        let records = await transport.records
        let listRecord = try #require(
            records.last { $0.method == "GET" && $0.path.hasSuffix("/devices") }
        )
        #expect(listRecord.path.hasSuffix("/devices"))
        #expect(listRecord.path.contains(DeviceFixtures.workspaceID))
    }

    @Test func createPostsKindAndName() async throws {
        let transport = DeviceTransport()
        let service = LiveDeviceCreateService(api: makeClient(transport))

        let created = try await service.create(
            DevicePairingRequest(kind: "ispindel", name: "Bar A iSpindel")
        )

        #expect(created.device.name == "Bar A iSpindel")
        #expect(created.device.kind == "ispindel")
        #expect(created.access.key == "test-key")
        // The server does not know its public address here, so the path is shown.
        #expect(created.access.address == "/v1/ingest/test")
        let records = await transport.records
        let create = try #require(records.last { $0.method == "POST" })
        #expect(create.path.hasSuffix("/devices"))
        let body = try #require(create.body.data(using: .utf8))
        let json = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(json["kind"] as? String == "ispindel")
        #expect(json["name"] as? String == "Bar A iSpindel")
    }

    @Test func getUsesDevicePath() async throws {
        let transport = DeviceTransport()
        let service = LiveDeviceGetService(api: makeClient(transport))

        let device = try await service.get(deviceID: DeviceFixtures.deviceID)

        #expect(device.id == DeviceFixtures.deviceID)
        let records = await transport.records
        let get = try #require(
            records.last { $0.method == "GET" && $0.path.contains("/devices/") }
        )
        #expect(get.path.hasSuffix("/devices/\(DeviceFixtures.deviceID)"))
        #expect(get.path.contains(DeviceFixtures.workspaceID))
    }

    @Test func deleteUsesDevicePath() async throws {
        let transport = DeviceTransport()
        let service = LiveDeviceDeleteService(api: makeClient(transport))

        try await service.delete(deviceID: DeviceFixtures.deviceID)

        let records = await transport.records
        let delete = try #require(records.last { $0.method == "DELETE" })
        #expect(delete.path.hasSuffix("/devices/\(DeviceFixtures.deviceID)"))
        #expect(delete.path.contains(DeviceFixtures.workspaceID))
    }

    @Test @MainActor func addReturnsTheKeyAlsoWhenTheListFails() async {
        let store = IPadE30DevicesStore()
        let access = await store.add(
            DevicePairingRequest(kind: "ispindel", name: "Bar A iSpindel"),
            create: LiveDeviceCreateService(api: makeClient(DeviceTransport())),
            list: FailingDeviceListService()
        )
        #expect(access?.key == "test-key")
        #expect(store.phase.isFailed)
    }

    @Test func listThrowsNoWorkspaceWithoutWorkspace() async throws {
        let transport = DeviceTransport(hasWorkspace: false)
        let service = LiveDeviceListService(api: makeClient(transport))

        await #expect(throws: ProductScreenServiceError.noWorkspace) {
            _ = try await service.list()
        }
    }

    @Test @MainActor func permissionStatusMapsToPermission() {
        #expect(IPadE30DevicesStore.phase(forStatus: 401, requestID: nil).isPermission)
        #expect(IPadE30DevicesStore.phase(forStatus: 403, requestID: nil).isPermission)
    }

    @Test @MainActor func genericStatusMapsToFailedWithRequestID() {
        let phase = IPadE30DevicesStore.phase(forStatus: 500, requestID: "req-1")
        #expect(phase.isFailed)
        #expect(phase.failedRequestID == "req-1")
    }

    @Test @MainActor func storeMapsEmptyListToEmptyState() async {
        let store = IPadE30DevicesStore()
        await store.load(using: EmptyDeviceListService())
        #expect(store.phase.isEmptyState)
    }

    @Test @MainActor func storeMapsUnknownErrorToFailedState() async {
        let store = IPadE30DevicesStore()
        await store.load(using: FailingDeviceListService())
        #expect(store.phase.isFailed)
    }
}
