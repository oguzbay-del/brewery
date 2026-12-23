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
        "ca": "ca_mg_l",
        "mg": "mg_mg_l",
        "na": "na_mg_l",
        "so4": "so4_mg_l",
        "cl": "cl_mg_l",
        "hco3": "hco3_mg_l",
        "ph": "ph",
    ]

    private let api: APIClient
    private let workspace: any WaterReportWorkspaceProvider
    private var etags: [String: String] = [:]

    init(api: APIClient, workspace: (any WaterReportWorkspaceProvider)? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func create(_ input: WaterProfileInput) async throws -> WaterProfileSnapshot {
        let workspaceID = try await resolvedWorkspaceID()
        let idempotencyKey = UUID().uuidString.lowercased()
        let body = try makeBody(input)
        let capture = APIResponseCapture()
        let api = self.api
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
        let snapshot = try snapshot(from: capture, input: input)
        storeETag(capture.etag, for: snapshot.id)
        return snapshot
    }

    func update(id: String, input: WaterProfileInput) async throws -> WaterProfileSnapshot {
        let workspaceID = try await resolvedWorkspaceID()
        guard let etag = etags[id] else {
            throw LiveWaterReportError.missingETag
        }
        let body = try makeBody(input)
        let capture = APIResponseCapture()
        let api = self.api
        _ = try await APIClient.capturing(capture) {
            try await APIClient.withHeaders(ifMatch: etag) {
                try await api.client.water_profiles_update(
                    .init(
                        path: .init(workspace_id: workspaceID, profile_id: id),
                        headers: .init(If_hyphen_Match: etag),
                        body: .json(body)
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
        let fields: [(id: String, amount: Double?, unit: String)] = [
            ("ca", dto.caMgL, "mg/L"),
            ("mg", dto.mgMgL, "mg/L"),
            ("na", dto.naMgL, "mg/L"),
            ("so4", dto.so4MgL, "mg/L"),
            ("cl", dto.clMgL, "mg/L"),
            ("hco3", dto.hco3MgL, "mg/L"),
            ("ph", dto.ph, ""),
        ]
        return fields.compactMap { field in
            guard let amount = field.amount else { return nil }
            return WaterIonValue(id: field.id, amount: amount, unit: field.unit)
        }
    }

    private func makeBody(_ input: WaterProfileInput) throws -> Components.Schemas.WaterProfileCreate {
        var fields: [String: Any] = [
            "name": input.name,
            "kind": "source",
        ]
        for ion in input.ions {
            guard let key = Self.ionKeys[ion.ion] else { continue }
            fields[key] = ion.amount
        }
        guard JSONSerialization.isValidJSONObject(fields) else {
            throw LiveWaterReportError.unreadableResponse
        }
        do {
            let data = try JSONSerialization.data(withJSONObject: fields)
            return try JSONDecoder().decode(Components.Schemas.WaterProfileCreate.self, from: data)
        } catch {
            throw LiveWaterReportError.unreadableResponse
        }
    }

    private func decodeProfile(from data: Data) throws -> WaterProfileDTO {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        if let value = try? decoder.decode(WaterProfileDTO.self, from: data) {
            return value
        }
        let envelopes = ["water_profile", "profile", "item", "data"]
        if let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            for key in envelopes {
                guard
                    let nested = root[key],
                    JSONSerialization.isValidJSONObject(nested),
                    let nestedData = try? JSONSerialization.data(withJSONObject: nested),
                    let value = try? decoder.decode(WaterProfileDTO.self, from: nestedData)
                else { continue }
                return value
            }
        }
        throw LiveWaterReportError.unreadableResponse
    }
}

private struct WaterProfileDTO: Decodable {
    let id: String
    let name: String?
    let ph: Double?
    let caMgL: Double?
    let mgMgL: Double?
    let naMgL: Double?
    let so4MgL: Double?
    let clMgL: Double?
    let hco3MgL: Double?
}
