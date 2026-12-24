import Foundation

/// One equipment profile of the workspace, as far as E54 reads it.
struct CalibrationEquipment: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let name: String?
    let efficiencyPct: Double?
    let version: Int
}

/// One brew that the user measured. The values go to the server unchanged.
struct CalibrationObservationInput: Encodable, Equatable, Sendable {
    let wortVolumeL: Double
    let wortExtractP: Double
    let maltKg: Double
    let measuredHot: Bool
}

/// The `equipment_calibrate` answer. The server does all calculations.
struct CalibrationAnswer: Decodable, Equatable, Sendable {
    struct Observation: Decodable, Equatable, Sendable {
        let brewhouseYieldPct: Double?
    }

    struct Proposal: Decodable, Equatable, Sendable {
        let efficiencyPct: Double
        let spreadPct: Double?
        let basedOn: Int?
    }

    let currentEfficiencyPct: Double
    let observations: [Observation]
    let proposal: Proposal?
    let reason: String?
}

/// The live E54 service for one set of measured brews: `equipment_list`, `equipment_get`,
/// `equipment_calibrate` and `equipment_update`.
actor LiveCalibrationService: CalibrationServicing {
    private let api: APIClient
    private let workspace: WorkspaceResolver
    private let observations: [CalibrationObservationInput]
    private var equipment: CalibrationEquipment?
    private var proposedPct: Double?

    init(api: APIClient, workspace: WorkspaceResolver, observations: [CalibrationObservationInput] = []) {
        self.api = api
        self.workspace = workspace
        self.observations = observations
    }

    /// The first page of the equipment profiles.
    func equipmentList() async throws -> [CalibrationEquipment] {
        struct Page: Decodable { let items: [CalibrationEquipment] }
        let workspaceID = try await requireWorkspace()
        let client = api.client
        let page: Page = try await read {
            _ = try await client.equipment_list(.init(path: .init(workspace_id: workspaceID)))
        }
        return page.items
    }

    func snapshot(equipmentID: String) async throws -> CalibrationSnapshot {
        let workspaceID = try await requireWorkspace()
        let client = api.client
        let current: CalibrationEquipment = try await read {
            _ = try await client.equipment_get(.init(path: .init(workspace_id: workspaceID, id: equipmentID)))
        }
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        let body = try JSONDecoder().decode(
            Components.Schemas.CalibrationRequest.self,
            from: try encoder.encode(["observations": observations])
        )
        let answer: CalibrationAnswer = try await read {
            _ = try await client.equipment_calibrate(
                .init(path: .init(workspace_id: workspaceID, id: equipmentID), body: .json(body))
            )
        }
        equipment = current
        proposedPct = answer.proposal?.efficiencyPct
        return Self.snapshot(equipment: current, answer: answer)
    }

    /// Writes the proposed efficiency to the profile. `If-Match` protects a changed profile.
    func apply(suggestion _: CalibrationSuggestion, equipmentID: String) async throws -> CalibrationSnapshot {
        guard let equipment, let proposedPct else {
            throw CalibrationServiceError.unavailable(requestID: nil)
        }
        let workspaceID = try await requireWorkspace()
        let etag = "\"\(equipment.version)\""
        let patch = try JSONDecoder().decode(
            Components.Schemas.EquipmentPatch.self,
            from: try JSONEncoder().encode(["efficiency_pct": proposedPct])
        )
        let client = api.client
        let updated: CalibrationEquipment = try await read {
            _ = try await APIClient.withHeaders(ifMatch: etag) {
                try await client.equipment_update(
                    .init(
                        path: .init(workspace_id: workspaceID, id: equipmentID),
                        headers: .init(If_hyphen_Match: etag),
                        body: .application_merge_hyphen_patch_plus_json(patch)
                    )
                )
            }
        }
        self.equipment = updated
        self.proposedPct = nil
        return Self.updatedSnapshot(equipment: updated)
    }

    private func requireWorkspace() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw CalibrationServiceError.noWorkspace
        }
        return workspaceID
    }

    /// Runs `operation` and decodes the body of its successful answer.
    private func read<Value: Decodable>(
        _ operation: @Sendable () async throws -> Void
    ) async throws -> Value {
        let capture = APIResponseCapture()
        try await APIClient.capturing(capture, operation: operation)
        guard let data = capture.data else { throw CalibrationServiceError.unavailable(requestID: nil) }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(Value.self, from: data)
    }
}

extension LiveCalibrationService {
    static func percent(_ value: Double?) -> String {
        guard let value else { return "—" }
        return "\(UiText.number(value)) %"
    }

    private static let title = DeliveryText(key: "calibration.efficiency", fallback: "Brewhouse efficiency")

    static func snapshot(equipment: CalibrationEquipment, answer: CalibrationAnswer) -> CalibrationSnapshot {
        let metric = CalibrationMetric(
            id: "efficiency",
            title: title,
            currentValue: percent(answer.currentEfficiencyPct),
            observations: answer.observations.map { percent($0.brewhouseYieldPct) },
            status: status(answer),
            included: answer.proposal != nil
        )
        return CalibrationSnapshot(
            equipmentName: equipment.name ?? "",
            metrics: [metric],
            suggestions: answer.proposal.map { [suggestion($0, current: answer.currentEfficiencyPct)] } ?? []
        )
    }

    static func updatedSnapshot(equipment: CalibrationEquipment) -> CalibrationSnapshot {
        let metric = CalibrationMetric(
            id: "efficiency",
            title: title,
            currentValue: percent(equipment.efficiencyPct),
            observations: [],
            status: DeliveryText(key: "calibration.updated", fallback: "Profile updated"),
            included: true
        )
        return CalibrationSnapshot(equipmentName: equipment.name ?? "", metrics: [metric], suggestions: [])
    }

    private static func status(_ answer: CalibrationAnswer) -> DeliveryText {
        if answer.proposal != nil {
            return DeliveryText(key: "calibration.suggested", fallback: "Suggestion ready")
        }
        return answer.reason == "too_few_observations"
            ? DeliveryText(key: "calibration.too_few", fallback: "Too few brews for a suggestion")
            : DeliveryText(key: "calibration.inconsistent", fallback: "The brews do not agree")
    }

    private static func suggestion(_ proposal: CalibrationAnswer.Proposal, current: Double) -> CalibrationSuggestion {
        CalibrationSuggestion(
            id: "efficiency",
            title: title,
            summary: UiText.text(
                "calibration.summary",
                [
                    "count": proposal.basedOn.map(String.init) ?? "—",
                    "spread": percent(proposal.spreadPct),
                ]
            ),
            currentValue: percent(current),
            suggestedValue: percent(proposal.efficiencyPct),
            effects: []
        )
    }
}
