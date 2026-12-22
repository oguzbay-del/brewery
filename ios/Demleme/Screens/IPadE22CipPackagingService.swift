import Foundation

/// A CIP (clean-in-place) log entry. The server owns the log record. The
/// device never stores a CIP result.
struct CipLog: Equatable, Identifiable, Sendable {
    let id: String
    let vesselID: String?
    let status: String
    let result: String?
    let startedAt: String?
    let completedAt: String?
    let notes: String?
}

/// A packaging run. The API has no `packagingrun_list` operation, so a run is
/// read by id only.
struct PackagingRun: Equatable, Identifiable, Sendable {
    let id: String
    let batchID: String
    let status: String
    let packagedVolumeL: Double?
    let packageCount: Int?
    let notes: String?
}

/// Request to create a CIP log. The server computes the outcome.
struct CipLogCreateRequest: Sendable {
    let vesselID: String?
    let result: String?
    let notes: String?
}

/// Request to create a packaging run. The server computes the outcome.
struct PackagingRunCreateRequest: Sendable {
    let batchID: String
    let packagedVolumeL: Double?
    let packageCount: Int?
    let notes: String?
}

protocol IPadE22CipPackagingService: Sendable {
    func listCipLogs() async throws -> [CipLog]
    func createCipLog(_ request: CipLogCreateRequest) async throws -> CipLog
    func createPackagingRun(_ request: PackagingRunCreateRequest) async throws -> PackagingRun
    func getPackagingRun(id: String) async throws -> PackagingRun
}

struct LiveIPadE22CipPackagingService: IPadE22CipPackagingService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func listCipLogs() async throws -> [CipLog] {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.cip_log_list(
                .init(path: .init(workspace_id: workspaceID))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decode(CipLogListDTO.self, from: data).items.map(\.model)
    }

    func createCipLog(_ request: CipLogCreateRequest) async throws -> CipLog {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let idempotencyKey = UUID().uuidString.lowercased()
        let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.cip_log_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(
                            .init(
                                notes: request.notes,
                                result: request.result,
                                vessel_id: request.vesselID
                            )
                        )
                    )
                )
            }
        }
        guard case .created = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decode(CipLogDTO.self, from: data).model
    }

    func createPackagingRun(_ request: PackagingRunCreateRequest) async throws -> PackagingRun {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let idempotencyKey = UUID().uuidString.lowercased()
        let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.packagingrun_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(
                            .init(
                                batch_id: request.batchID,
                                notes: request.notes,
                                package_count: request.packageCount,
                                packaged_volume_l: request.packagedVolumeL
                            )
                        )
                    )
                )
            }
        }
        guard case .created = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decode(PackagingRunDTO.self, from: data).model
    }

    func getPackagingRun(id: String) async throws -> PackagingRun {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.packagingrun_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decode(PackagingRunDTO.self, from: data).model
    }
}

private struct CipLogDTO: Decodable {
    let id: String
    let vesselId: String?
    let status: String
    let result: String?
    let startedAt: String?
    let completedAt: String?
    let notes: String?

    var model: CipLog {
        CipLog(
            id: id,
            vesselID: vesselId,
            status: status,
            result: result,
            startedAt: startedAt,
            completedAt: completedAt,
            notes: notes
        )
    }
}

private struct CipLogListDTO: Decodable {
    let items: [CipLogDTO]
}

private struct PackagingRunDTO: Decodable {
    let id: String
    let batchId: String
    let status: String
    let packagedVolumeL: Double?
    let packageCount: Int?
    let notes: String?

    var model: PackagingRun {
        PackagingRun(
            id: id,
            batchID: batchId,
            status: status,
            packagedVolumeL: packagedVolumeL,
            packageCount: packageCount,
            notes: notes
        )
    }
}
