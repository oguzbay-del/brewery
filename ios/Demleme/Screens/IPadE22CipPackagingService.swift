import Foundation

/// A CIP (clean-in-place) run. The server owns the record. The device never
/// stores a CIP result.
struct CipLog: Equatable, Identifiable, Sendable {
    let id: String
    let targetKind: String
    let targetIDs: [String]
    let program: String
    let startedAt: String
    let endedAt: String
    let result: String
    let createdBy: String
    let chemical: String?
    let concentration: Double?
    let temperature: Double?
    let note: String?
    /// The single steps. Empty for a run that was recorded as one record.
    let steps: [CipStep]
}

/// A packaging run. The API has no `packagingrun_list` operation, so a run is
/// read by id only.
struct PackagingRun: Equatable, Identifiable, Sendable {
    let id: String
    let batchID: String
    let packageTypeID: String
    let plannedVolume: Double
    let filledCount: Int
    let filledVolume: Double
    let lossVolume: Double
    let containerIDs: [String]
    let operatorID: String
    let createdAt: String
    let lotID: String?
}

/// Request to create a CIP run (`CipRunBody`). The result is `pass` or `fail`.
struct CipLogCreateRequest: Sendable {
    let targetKind: String
    let targetIDs: [String]
    let program: String
    let startedAt: Date
    let endedAt: Date
    let result: String
    let chemical: String?
    let concentration: Double?
    let temperature: Double?
    let note: String?
    let steps: [CipStep]

    init(
        targetKind: String,
        targetIDs: [String],
        program: String,
        startedAt: Date,
        endedAt: Date,
        result: String,
        chemical: String? = nil,
        concentration: Double? = nil,
        temperature: Double? = nil,
        note: String? = nil,
        steps: [CipStep] = []
    ) {
        self.targetKind = targetKind
        self.targetIDs = targetIDs
        self.program = program
        self.startedAt = startedAt
        self.endedAt = endedAt
        self.result = result
        self.chemical = chemical
        self.concentration = concentration
        self.temperature = temperature
        self.note = note
        self.steps = steps
    }
}

/// Request to create a packaging run (`PackagingRunBody`).
struct PackagingRunCreateRequest: Sendable {
    let batchID: String
    let packageTypeID: String
    let plannedVolume: Double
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
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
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
        let body = Components.Schemas.CipRunBody(
            chemical: request.chemical,
            concentration: request.concentration,
            ended_at: request.endedAt,
            note: request.note,
            program: request.program,
            result: request.result,
            started_at: request.startedAt,
            steps: request.steps.isEmpty ? nil : request.steps.map(\.body),
            target_ids: request.targetIDs,
            target_kind: request.targetKind,
            temperature: request.temperature
        )
        let signature = try RetryKeys.Signature(operation: "cip_log_create", workspaceID: workspaceID, body: body)
        let api = api
        let data: Data = try await retryKeys.perform(signature) { idempotencyKey in
            let capture = APIResponseCapture()
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await APIClient.capturing(capture) {
                    try await api.client.cip_log_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                            body: .json(body)
                        )
                    )
                }
            }
            guard case .created = output, let data = capture.data else {
                throw ProductScreenServiceError.unreadableResponse
            }
            return data
        }
        return try decode(CipRunDTO.self, from: data).model
    }

    func createPackagingRun(_ request: PackagingRunCreateRequest) async throws -> PackagingRun {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let body = Components.Schemas.PackagingRunBody(
            batch_id: request.batchID,
            package_type_id: request.packageTypeID,
            planned_volume: request.plannedVolume
        )
        let signature = try RetryKeys.Signature(
            operation: "packagingrun_create",
            workspaceID: workspaceID,
            body: body
        )
        let api = api
        let data: Data = try await retryKeys.perform(signature) { idempotencyKey in
            let capture = APIResponseCapture()
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await APIClient.capturing(capture) {
                    try await api.client.packagingrun_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                            body: .json(body)
                        )
                    )
                }
            }
            guard case .created = output, let data = capture.data else {
                throw ProductScreenServiceError.unreadableResponse
            }
            return data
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

private struct CipRunDTO: Decodable {
    let id: String
    let targetKind: String
    let targetIds: [String]
    let program: String
    let startedAt: String
    let endedAt: String
    let result: String
    let createdBy: String
    let chemical: String?
    let concentration: Double?
    let temperature: Double?
    let note: String?
    let steps: [CipStepDTO]?

    var model: CipLog {
        CipLog(
            id: id,
            targetKind: targetKind,
            targetIDs: targetIds,
            program: program,
            startedAt: startedAt,
            endedAt: endedAt,
            result: result,
            createdBy: createdBy,
            chemical: chemical,
            concentration: concentration,
            temperature: temperature,
            note: note,
            steps: (steps ?? []).compactMap(\.model)
        )
    }
}

private struct CipLogListDTO: Decodable {
    let items: [CipRunDTO]
}

private struct PackagingRunDTO: Decodable {
    let id: String
    let batchId: String
    let packageTypeId: String
    let plannedVolume: Double
    let filledCount: Int
    let filledVolume: Double
    let lossVolume: Double
    let containerIds: [String]
    let operatorId: String
    let createdAt: String
    let lotId: String?

    var model: PackagingRun {
        PackagingRun(
            id: id,
            batchID: batchId,
            packageTypeID: packageTypeId,
            plannedVolume: plannedVolume,
            filledCount: filledCount,
            filledVolume: filledVolume,
            lossVolume: lossVolume,
            containerIDs: containerIds,
            operatorID: operatorId,
            createdAt: createdAt,
            lotID: lotId
        )
    }
}
