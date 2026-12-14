import Foundation

struct IPadE29EquipmentWizardRequest: Sendable {
    let answers: [String: String]
}

struct IPadE29EquipmentWizardPlan: Equatable, Sendable {
    let name: String
    let kind: String
    let capacityL: Double?
}

struct IPadE29EquipmentSummary: Equatable, Sendable {
    let id: String
    let name: String
    let kind: String
    let capacityL: Double?
}

protocol IPadE29EquipmentWizardService: Sendable {
    func wizard(_ request: IPadE29EquipmentWizardRequest) async throws -> IPadE29EquipmentWizardPlan
    func create(_ plan: IPadE29EquipmentWizardPlan) async throws -> IPadE29EquipmentSummary
    func get(id: String) async throws -> IPadE29EquipmentSummary
}

enum IPadE29EquipmentWizardServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
    case unauthorized
    case forbidden
    case notFound
}

struct LiveIPadE29EquipmentWizardService: IPadE29EquipmentWizardService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func wizard(_ request: IPadE29EquipmentWizardRequest) async throws -> IPadE29EquipmentWizardPlan {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE29EquipmentWizardServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.equipment_wizard(
                .init(
                    path: .init(workspace_id: workspaceID),
                    body: .json(.init(answers: request.answers))
                )
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw IPadE29EquipmentWizardServiceError.unreadableResponse
        }
        return try decodeE29(WizardDTO.self, from: data).plan
    }

    func create(_ plan: IPadE29EquipmentWizardPlan) async throws -> IPadE29EquipmentSummary {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE29EquipmentWizardServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let idempotencyKey = UUID().uuidString.lowercased()
        let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
            try await APIClient.capturing(capture) {
                try await api.client.equipment_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(
                            .init(
                                name: plan.name,
                                kind: plan.kind,
                                capacity_l: plan.capacityL ?? 0
                            )
                        )
                    )
                )
            }
        }
        guard case .created = output, let data = capture.data else {
            throw IPadE29EquipmentWizardServiceError.unreadableResponse
        }
        guard let summary = try decodeE29(EquipmentEnvelopeDTO.self, from: data).summary else {
            throw IPadE29EquipmentWizardServiceError.unreadableResponse
        }
        return summary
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
        guard let summary = try decodeE29(EquipmentEnvelopeDTO.self, from: data).summary else {
            throw IPadE29EquipmentWizardServiceError.unreadableResponse
        }
        return summary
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
    let id: String?
    let equipmentId: String?
    let name: String?
    let kind: String?
    let type: String?
    let capacityL: Double?

    var summary: IPadE29EquipmentSummary? {
        guard let id = id ?? equipmentId else { return nil }
        return IPadE29EquipmentSummary(
            id: id,
            name: name ?? "",
            kind: kind ?? type ?? "",
            capacityL: capacityL
        )
    }
}

private struct EquipmentEnvelopeDTO: Decodable {
    let equipment: EquipmentDTO?
    let id: String?
    let equipmentId: String?
    let name: String?
    let kind: String?
    let type: String?
    let capacityL: Double?

    var summary: IPadE29EquipmentSummary? {
        if let equipment, let summary = equipment.summary {
            return summary
        }
        guard let id = id ?? equipmentId else { return nil }
        return IPadE29EquipmentSummary(
            id: id,
            name: name ?? "",
            kind: kind ?? type ?? "",
            capacityL: capacityL
        )
    }
}

private struct WizardDTO: Decodable {
    let name: String?
    let kind: String?
    let type: String?
    let capacityL: Double?
    let draft: EquipmentDTO?
    let equipment: EquipmentDTO?

    var plan: IPadE29EquipmentWizardPlan {
        let sourceName = draft?.name ?? equipment?.name ?? name ?? ""
        let sourceKind = draft?.kind
            ?? draft?.type
            ?? equipment?.kind
            ?? equipment?.type
            ?? kind
            ?? type
            ?? ""
        let sourceCapacity = draft?.capacityL ?? equipment?.capacityL ?? capacityL
        return IPadE29EquipmentWizardPlan(
            name: sourceName,
            kind: sourceKind,
            capacityL: sourceCapacity
        )
    }
}
