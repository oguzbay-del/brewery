import Foundation

enum IPadE29EquipmentMethod: String, CaseIterable, Identifiable, Sendable {
    case allGrain = "all_grain"
    case biab
    case extract

    var id: String { rawValue }
}

struct IPadE29EquipmentWizardRequest: Equatable, Sendable {
    let method: IPadE29EquipmentMethod
    let batchVolumeL: Double
    let kettleVolumeL: Double
    let name: String?
    let efficiencyPct: Double?
}

struct IPadE29EquipmentSummary: Equatable, Sendable {
    let id: String
    let name: String
    let batchVolumeL: Double?
    let efficiencyPct: Double?
    let boilVolumeL: Double?
    let boilTimeMin: Double?
}

protocol IPadE29EquipmentWizardService: Sendable {
    func wizard(_ request: IPadE29EquipmentWizardRequest) async throws -> IPadE29EquipmentSummary
    func get(id: String) async throws -> IPadE29EquipmentSummary
}

enum IPadE29EquipmentWizardServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
    case unsupportedMethod
}

struct LiveIPadE29EquipmentWizardService: IPadE29EquipmentWizardService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func wizard(_ request: IPadE29EquipmentWizardRequest) async throws -> IPadE29EquipmentSummary {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE29EquipmentWizardServiceError.noWorkspace
        }
        guard let method = Components.Schemas.EquipmentWizardRequest.methodPayload(
            rawValue: request.method.rawValue
        ) else {
            throw IPadE29EquipmentWizardServiceError.unsupportedMethod
        }
        let capture = APIResponseCapture()
        let idempotencyKey = UUID().uuidString.lowercased()
        let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.equipment_wizard(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(
                            .init(
                                batch_volume_l: request.batchVolumeL,
                                efficiency_pct: request.efficiencyPct,
                                kettle_volume_l: request.kettleVolumeL,
                                method: method,
                                name: request.name
                            )
                        )
                    )
                )
            }
        }
        guard case .created = output, let data = capture.data else {
            throw IPadE29EquipmentWizardServiceError.unreadableResponse
        }
        return try decodeE29(EquipmentDTO.self, from: data).summary
    }

    func get(id: String) async throws -> IPadE29EquipmentSummary {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE29EquipmentWizardServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.equipment_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw IPadE29EquipmentWizardServiceError.unreadableResponse
        }
        return try decodeE29(EquipmentDTO.self, from: data).summary
    }
}

private func decodeE29<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    do {
        return try decoder.decode(type, from: data)
    } catch {
        throw IPadE29EquipmentWizardServiceError.unreadableResponse
    }
}

private struct EquipmentDTO: Decodable {
    let id: String
    let name: String?
    let batchVolumeL: Double?
    let efficiencyPct: Double?
    let boilVolumeL: Double?
    let boilTimeMin: Double?

    var summary: IPadE29EquipmentSummary {
        IPadE29EquipmentSummary(
            id: id,
            name: name ?? "",
            batchVolumeL: batchVolumeL,
            efficiencyPct: efficiencyPct,
            boilVolumeL: boilVolumeL,
            boilTimeMin: boilTimeMin
        )
    }
}
