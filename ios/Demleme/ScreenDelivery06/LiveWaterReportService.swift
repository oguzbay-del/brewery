import Foundation

/// Looks up the workspace id that the water profile calls run in.
protocol WaterReportWorkspaceProvider: Sendable {
    func workspaceID() async throws -> String?
}

extension WorkspaceResolver: WaterReportWorkspaceProvider {}

enum LiveWaterReportError: Error, Equatable, Sendable {
    case noWorkspace
    case missingETag
    case unreadableResponse
}

/// The live E53 service. It saves the report entry as a water profile and
/// keeps the `ETag` of each saved profile for the next update. The device
/// does no calculation. The values go to the server unchanged.
actor LiveWaterReportService: WaterReportServing {
    private static let ionKeys: [String: String] = [
        "ca": "calcium_mg_l",
        "mg": "magnesium_mg_l",
        "na": "sodium_mg_l",
        "so4": "sulfate_mg_l",
        "cl": "chloride_mg_l",
        "hco3": "bicarbonate_mg_l",
        "ph": "ph",
    ]

    private let api: APIClient
    private let workspace: any WaterReportWorkspaceProvider
    private let retryKeys: RetryKeys
    private var etags: [String: String] = [:]

    init(
        api: APIClient,
        workspace: (any WaterReportWorkspaceProvider)? = nil,
        retryKeys: RetryKeys = .shared
    ) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    func create(_ input: WaterProfileInput) async throws -> WaterProfileSnapshot {
        let workspaceID = try await resolvedWorkspaceID()
        let body: Components.Schemas.WaterProfileCreate = try makeBody(input)
        let signature = try RetryKeys.Signature(
            operation: "water_profiles_create",
            workspaceID: workspaceID,
            body: body
        )
        let capture = APIResponseCapture()
        let api = self.api
        try await retryKeys.perform(signature) { idempotencyKey in
            _ = try await APIClient.capturing(capture) {
                try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                    try await api.client.water_profiles_create(
                        .init(
                            path: .init(workspace_id: workspaceID),
                            headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                            body: .json(body)
                        )
                    )
                }
            }
        }
        let snapshot = try snapshot(from: capture, input: input)
        storeETag(capture.etag, for: snapshot.id)
        return snapshot
    }

    func update(id: String, input: WaterProfileInput) async throws -> WaterProfileSnapshot {
        let workspaceID = try await resolvedWorkspaceID()
        guard let etag = etags[id] else {
            throw LiveWaterReportError.missingETag
        }
        let body: Components.Schemas.WaterProfilePatch = try makeBody(input)
        let capture = APIResponseCapture()
        let api = self.api
        _ = try await APIClient.capturing(capture) {
            try await APIClient.withHeaders(ifMatch: etag) {
                try await api.client.water_profiles_update(
                    .init(
                        path: .init(workspace_id: workspaceID, id: id),
                        body: .application_merge_hyphen_patch_plus_json(body)
                    )
                )
            }
        }
        let snapshot = try snapshot(from: capture, input: input)
        storeETag(capture.etag, for: snapshot.id)
        return snapshot
    }

    private func resolvedWorkspaceID() async throws -> String {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw LiveWaterReportError.noWorkspace
        }
        return workspaceID
    }

    private func storeETag(_ etag: String?, for id: String) {
        guard let etag else { return }
        etags[id] = etag
    }

    private func snapshot(
        from capture: APIResponseCapture,
        input: WaterProfileInput
    ) throws -> WaterProfileSnapshot {
        guard let data = capture.data else {
            throw LiveWaterReportError.unreadableResponse
        }
        let dto = try decodeProfile(from: data)
        return WaterProfileSnapshot(
            id: dto.id,
            name: dto.name ?? input.name,
            reportDate: input.reportDate,
            ions: ionValues(from: dto),
            serverAnalysis: nil,
            reminder: nil,
            documentLabel: input.documentLabel
        )
    }

    private func ionValues(from dto: WaterProfileDTO) -> [WaterIonValue] {
        let fields: [(id: String, amount: Double?)] = [
            ("ca", dto.calciumMgL),
            ("mg", dto.magnesiumMgL),
            ("na", dto.sodiumMgL),
            ("so4", dto.sulfateMgL),
            ("cl", dto.chlorideMgL),
            ("hco3", dto.bicarbonateMgL),
            ("ph", dto.ph),
        ]
        return fields.compactMap { field in
            guard let amount = field.amount else { return nil }
            return WaterIonValue(id: field.id, amount: amount, unit: field.id == "ph" ? "" : "mg/L")
        }
    }

    private func makeBody<Body: Decodable>(_ input: WaterProfileInput) throws -> Body {
        var fields: [String: Any] = ["name": input.name, "kind": "source"]
        for ion in input.ions {
            guard let key = Self.ionKeys[ion.ion] else { continue }
            fields[key] = ion.amount
        }
        guard JSONSerialization.isValidJSONObject(fields) else {
            throw LiveWaterReportError.unreadableResponse
        }
        do {
            let data = try JSONSerialization.data(withJSONObject: fields)
            return try JSONDecoder().decode(Body.self, from: data)
        } catch {
            throw LiveWaterReportError.unreadableResponse
        }
    }

    private func decodeProfile(from data: Data) throws -> WaterProfileDTO {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        do {
            return try decoder.decode(WaterProfileDTO.self, from: data)
        } catch {
            throw LiveWaterReportError.unreadableResponse
        }
    }
}

private struct WaterProfileDTO: Decodable {
    let id: String
    let name: String?
    let ph: Double?
    let calciumMgL: Double?
    let magnesiumMgL: Double?
    let sodiumMgL: Double?
    let sulfateMgL: Double?
    let chlorideMgL: Double?
    let bicarbonateMgL: Double?
}
