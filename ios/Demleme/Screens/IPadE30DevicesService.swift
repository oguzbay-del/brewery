import Foundation

struct DeviceSummary: Equatable, Identifiable, Sendable {
    let id: String
    let kind: String
    let name: String
    let createdAt: String
    let lastDataAt: String?
    /// The paired batch or vessel. A device has one of them, not both.
    var batchID: String?
    var vesselID: String?
    /// The record version, for `If-Match`.
    var version: Int?
}

struct DevicePairingRequest: Sendable {
    let kind: String
    let name: String
}

/// The key and the data address of a new device. The server returns them only one time.
struct DeviceAccess: Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let key: String
    /// The full address, or the path while the server does not know its public address.
    let address: String
}

/// The answer of a device creation.
struct CreatedDevice: Equatable, Sendable {
    let device: DeviceSummary
    let access: DeviceAccess
}

protocol DeviceListService: Sendable {
    func list() async throws -> [DeviceSummary]
}

protocol DeviceCreateService: Sendable {
    func create(_ request: DevicePairingRequest) async throws -> CreatedDevice
}

protocol DeviceGetService: Sendable {
    func get(deviceID: String) async throws -> DeviceSummary
}

protocol DeviceDeleteService: Sendable {
    func delete(deviceID: String) async throws
}

struct LiveDeviceListService: DeviceListService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func list() async throws -> [DeviceSummary] {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.device_list(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init()
                )
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decodeDevicePage(from: data).items.map(\.summary)
    }
}

struct LiveDeviceCreateService: DeviceCreateService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func create(_ request: DevicePairingRequest) async throws -> CreatedDevice {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.device_create(
                .init(
                    path: .init(workspace_id: workspaceID),
                    body: .json(
                        .init(
                            batch_id: nil,
                            calibration: nil,
                            kind: request.kind,
                            name: request.name
                        )
                    )
                )
            )
        }
        guard case .created = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        let device = try decodeDevice(from: data).summary
        let access = try decodeDevicePayload(DeviceAccessDTO.self, from: data)
        return CreatedDevice(
            device: device,
            access: DeviceAccess(
                id: device.id,
                name: device.name,
                key: access.ingestKey,
                address: access.ingestUrl ?? access.ingestPath
            )
        )
    }
}

struct LiveDeviceGetService: DeviceGetService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func get(deviceID: String) async throws -> DeviceSummary {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.device_get(
                .init(
                    path: .init(workspace_id: workspaceID, id: deviceID),
                    headers: .init()
                )
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decodeDevice(from: data).summary
    }
}

struct LiveDeviceDeleteService: DeviceDeleteService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func delete(deviceID: String) async throws {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        _ = try await api.client.device_delete(
            .init(path: .init(workspace_id: workspaceID, id: deviceID))
        )
    }
}

private struct DeviceDTO: Decodable {
    let id: String
    let kind: String
    let name: String
    let createdAt: String
    let lastDataAt: String?
    let batchId: String?
    let vesselId: String?
    let version: Int?

    var summary: DeviceSummary {
        DeviceSummary(
            id: id,
            kind: kind,
            name: name,
            createdAt: createdAt,
            lastDataAt: lastDataAt,
            batchID: batchId,
            vesselID: vesselId,
            version: version
        )
    }
}

private struct DeviceAccessDTO: Decodable {
    let ingestKey: String
    let ingestPath: String
    let ingestUrl: String?
}

private struct DevicePageDTO: Decodable {
    let items: [DeviceDTO]
}

private func decodeDevicePage(from data: Data) throws -> DevicePageDTO {
    try decodeDevicePayload(DevicePageDTO.self, from: data)
}

private func decodeDevice(from data: Data) throws -> DeviceDTO {
    try decodeDevicePayload(DeviceDTO.self, from: data)
}

private func decodeDevicePayload<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    do {
        return try decoder.decode(type, from: data)
    } catch {
        throw ProductScreenServiceError.unreadableResponse
    }
}

#if DEBUG
struct FixtureDeviceListService: DeviceListService {
    let devices: [DeviceSummary]

    func list() async throws -> [DeviceSummary] {
        devices
    }
}

struct FixtureFailingDeviceListService: DeviceListService {
    func list() async throws -> [DeviceSummary] {
        throw ProductScreenServiceError.unreadableResponse
    }
}

struct FixtureDeviceCreateService: DeviceCreateService {
    let device: DeviceSummary

    func create(_: DevicePairingRequest) async throws -> CreatedDevice {
        CreatedDevice(
            device: device,
            access: DeviceAccess(id: device.id, name: device.name, key: "sample-key", address: "/v1/ingest/sample-key")
        )
    }
}

struct FixtureDeviceDeleteService: DeviceDeleteService {
    func delete(deviceID _: String) async throws {}
}
#endif
