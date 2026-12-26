import Foundation

struct FermentationProfileSummary: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let stepCount: Int
    let version: Int
    let updatedAt: String?
}

struct FermentationProfileStep: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let temperatureC: Double?
    let durationHours: Double?
    let kind: String?
    var rampMinutes: Double?
}

struct FermentationProfileDetail: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let notes: String?
    let version: Int
    let steps: [FermentationProfileStep]
}

struct FermentationProfileVersion: Identifiable, Equatable, Sendable {
    let id: String
    let version: Int
    let createdAt: String?
    let note: String?
}

struct FermentationProfileStepInput: Sendable, Equatable {
    let name: String
    let temperatureC: Double?
    let durationHours: Double?
    let kind: String?
    let rampMinutes: Double?

    init(step: FermentationProfileStep) {
        self.name = step.name
        self.temperatureC = step.temperatureC
        self.durationHours = step.durationHours
        self.kind = step.kind
        self.rampMinutes = step.rampMinutes
    }

    init(
        name: String,
        temperatureC: Double?,
        durationHours: Double?,
        kind: String?,
        rampMinutes: Double? = nil
    ) {
        self.name = name
        self.temperatureC = temperatureC
        self.durationHours = durationHours
        self.kind = kind
        self.rampMinutes = rampMinutes
    }
}

struct FermentationProfileCreateInput: Sendable {
    let name: String
    let notes: String?
    let steps: [FermentationProfileStepInput]
}

struct FermentationProfileUpdateInput: Sendable {
    let name: String
    let notes: String?
    let steps: [FermentationProfileStepInput]
    let version: Int
}

protocol FermentationProfileService: Sendable {
    func list() async throws -> [FermentationProfileSummary]
    func get(id: String) async throws -> FermentationProfileDetail
    func create(_ input: FermentationProfileCreateInput) async throws -> FermentationProfileDetail
    func update(id: String, _ input: FermentationProfileUpdateInput) async throws -> FermentationProfileDetail
    func delete(id: String) async throws
    func history(id: String) async throws -> [FermentationProfileVersion]
    func restore(id: String, historyID: String) async throws -> FermentationProfileDetail
}

enum FermentationProfileServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
}

struct LiveFermentationProfileService: FermentationProfileService {
    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw FermentationProfileServiceError.noWorkspace
        }
        return workspaceID
    }

    private static func apiStep(
        _ step: FermentationProfileStepInput
    ) -> Components.Schemas.FermentationStep {
        .init(
            duration_min: (step.durationHours ?? 0) * 60,
            name: step.name,
            ramp_min: step.rampMinutes,
            temp_c: step.temperatureC ?? 0
        )
    }

    func list() async throws -> [FermentationProfileSummary] {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.fermentation_profiles_list(
                .init(path: .init(workspace_id: workspaceID))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw FermentationProfileServiceError.unreadableResponse
        }
        return try decodeProfile(ProfileListDTO.self, from: data).items.map(\.summary)
    }

    func get(id: String) async throws -> FermentationProfileDetail {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.fermentation_profiles_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw FermentationProfileServiceError.unreadableResponse
        }
        return try decodeProfile(ProfileDetailDTO.self, from: data).detail
    }

    func create(_ input: FermentationProfileCreateInput) async throws -> FermentationProfileDetail {
        let workspaceID = try await requireWorkspace()
        let body = Components.Schemas.FermentationProfileCreate(
            name: input.name,
            notes: input.notes,
            steps: input.steps.map(Self.apiStep)
        )
        let signature = try RetryKeys.Signature(
            operation: "fermentation_profiles_create",
            workspaceID: workspaceID,
            body: body
        )
        let api = api
        let data: Data = try await retryKeys.perform(signature) { idempotencyKey in
            let capture = APIResponseCapture()
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await APIClient.capturing(capture) {
                    try await api.client.fermentation_profiles_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                            body: .json(body)
                        )
                    )
                }
            }
            guard case .created = output, let data = capture.data else {
                throw FermentationProfileServiceError.unreadableResponse
            }
            return data
        }
        return try decodeProfile(ProfileDetailDTO.self, from: data).detail
    }

    func update(
        id: String,
        _ input: FermentationProfileUpdateInput
    ) async throws -> FermentationProfileDetail {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let ifMatch = "\"\(input.version)\""
        // The generated header parameter percent-encodes the value (`%223%22`), so the
        // middleware sends the raw entity tag.
        let output = try await APIClient.withHeaders(ifMatch: ifMatch) {
            try await APIClient.capturing(capture) {
                try await api.client.fermentation_profiles_update(
                    .init(
                        path: .init(workspace_id: workspaceID, id: id),
                        headers: .init(If_hyphen_Match: ifMatch),
                        body: .application_merge_hyphen_patch_plus_json(
                            .init(
                                name: input.name,
                                notes: input.notes,
                                steps: input.steps.map(Self.apiStep)
                            )
                        )
                    )
                )
            }
        }
        guard case .ok = output, let data = capture.data else {
            throw FermentationProfileServiceError.unreadableResponse
        }
        return try decodeProfile(ProfileDetailDTO.self, from: data).detail
    }

    func delete(id: String) async throws {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await api.client.fermentation_profiles_delete(
            .init(path: .init(workspace_id: workspaceID, id: id))
        )
        guard case .noContent = output else {
            throw FermentationProfileServiceError.unreadableResponse
        }
    }

    func history(id: String) async throws -> [FermentationProfileVersion] {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.fermentation_profiles_history(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw FermentationProfileServiceError.unreadableResponse
        }
        return try decodeProfile(VersionListDTO.self, from: data).items.map(\.model)
    }

    func restore(id: String, historyID: String) async throws -> FermentationProfileDetail {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.fermentation_profiles_restore(
                .init(path: .init(workspace_id: workspaceID, id: id, history_id: historyID))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw FermentationProfileServiceError.unreadableResponse
        }
        return try decodeProfile(ProfileDetailDTO.self, from: data).detail
    }
}

private func decodeProfile<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    do {
        return try decoder.decode(type, from: data)
    } catch {
        throw FermentationProfileServiceError.unreadableResponse
    }
}

private struct ProfileListDTO: Decodable {
    let items: [ProfileSummaryDTO]
}

private struct ProfileSummaryDTO: Decodable {
    let id: String
    let name: String
    let steps: [StepDTO]
    let version: Int
    let updatedAt: String?

    var summary: FermentationProfileSummary {
        FermentationProfileSummary(
            id: id,
            name: name,
            stepCount: steps.count,
            version: version,
            updatedAt: updatedAt
        )
    }
}

private struct ProfileDetailDTO: Decodable {
    let id: String
    let name: String
    let notes: String?
    let version: Int
    let steps: [StepDTO]

    var detail: FermentationProfileDetail {
        FermentationProfileDetail(
            id: id,
            name: name,
            notes: notes,
            version: version,
            // Two steps can have the same name, so the position is part of the id.
            steps: steps.enumerated().map { $1.step(position: $0) }
        )
    }
}

private struct StepDTO: Decodable {
    let name: String?
    let tempC: Double?
    let durationMin: Double?
    let rampMin: Double?

    func step(position: Int) -> FermentationProfileStep {
        FermentationProfileStep(
            id: "\(position)-\(name ?? "")",
            name: name ?? "",
            temperatureC: tempC,
            durationHours: durationMin.map { $0 / 60 },
            kind: nil,
            rampMinutes: rampMin
        )
    }
}

private struct VersionListDTO: Decodable {
    let items: [VersionDTO]
}

private struct VersionDTO: Decodable {
    let id: String
    let recordVersion: Int
    let createdAt: String?

    var model: FermentationProfileVersion {
        FermentationProfileVersion(
            id: id,
            version: recordVersion,
            createdAt: createdAt,
            note: nil
        )
    }
}

#if DEBUG
struct FixtureFermentationProfileService: FermentationProfileService {
    var summaries: [FermentationProfileSummary] = []
    var detail: FermentationProfileDetail
    var versions: [FermentationProfileVersion] = []

    func list() async throws -> [FermentationProfileSummary] {
        summaries
    }

    func get(id: String) async throws -> FermentationProfileDetail {
        detail
    }

    func create(_ input: FermentationProfileCreateInput) async throws -> FermentationProfileDetail {
        detail
    }

    func update(
        id: String,
        _ input: FermentationProfileUpdateInput
    ) async throws -> FermentationProfileDetail {
        detail
    }

    func delete(id: String) async throws {}

    func history(id: String) async throws -> [FermentationProfileVersion] {
        versions
    }

    func restore(id: String, historyID: String) async throws -> FermentationProfileDetail {
        detail
    }
}

extension FixtureFermentationProfileService {
    static var sample: FixtureFermentationProfileService {
        let step = FermentationProfileStep(
            id: "0192f1c0-7a3b-7000-8000-0000000000e2",
            name: "Primary",
            temperatureC: 18,
            durationHours: 24,
            kind: "fermentation"
        )
        let detail = FermentationProfileDetail(
            id: "0192f1c0-7a3b-7000-8000-0000000000e1",
            name: "Pale Ale",
            notes: nil,
            version: 2,
            steps: [step]
        )
        return FixtureFermentationProfileService(
            summaries: [
                FermentationProfileSummary(
                    id: detail.id,
                    name: detail.name,
                    stepCount: detail.steps.count,
                    version: detail.version,
                    updatedAt: nil
                )
            ],
            detail: detail,
            versions: [
                FermentationProfileVersion(
                    id: "0192f1c0-7a3b-7000-8000-0000000000e3",
                    version: 2,
                    createdAt: nil,
                    note: nil
                )
            ]
        )
    }
}
#endif
