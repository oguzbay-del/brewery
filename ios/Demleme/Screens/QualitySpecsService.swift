import Foundation

/// The target range of one parameter of a recipe (`QualitySpec`). The server sets the unit.
struct QualityTargetRange: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let recipeId: String
    let parameter: String
    let min: Double?
    let max: Double?
    let unit: String
    let notes: String?
    let version: Int
}

/// The target ranges of the recipe of a batch.
struct QualitySpecList: Equatable, Sendable {
    let recipeID: String
    let ranges: [QualityTargetRange]

    /// The parameters without a range. A recipe has one range for each parameter.
    var freeParameters: [String] {
        QualitySpecDraft.parameters.filter { parameter in
            !ranges.contains { $0.parameter == parameter }
        }
    }
}

/// E21: the target ranges of a recipe. The writes need `release.approve`; the server checks it.
protocol QualitySpecsService: Sendable {
    func canManage() async -> Bool
    func list(batchID: String) async throws -> QualitySpecList
    func create(recipeID: String, draft: QualitySpecDraft) async throws
    func update(_ range: QualityTargetRange, draft: QualitySpecDraft, reason: String?) async throws
    func delete(_ range: QualityTargetRange, reason: String?) async throws
}

struct LiveQualitySpecsService: QualitySpecsService {
    let api: APIClient
    let workspace: WorkspaceResolver
    var retryKeys = RetryKeys.shared

    private struct BatchRecipe: Decodable {
        let recipeId: String
    }

    private struct RangePage: Decodable {
        let items: [QualityTargetRange]
    }

    func canManage() async -> Bool {
        await RecordEditor.allows("release.approve", in: workspace)
    }

    func list(batchID: String) async throws -> QualitySpecList {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let api = api
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        let batch = try await PhoneLiveRead.capture {
            let output = try await api.client.batch_get(.init(path: .init(workspace_id: workspaceID, id: batchID)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let recipeID = try decoder.decode(BatchRecipe.self, from: batch).recipeId
        // All ranges are on one page.
        let page = try await PhoneLiveRead.capture {
            let output = try await api.client.qualityspec_list(
                .init(path: .init(workspace_id: workspaceID, recipe_id: recipeID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return QualitySpecList(recipeID: recipeID, ranges: try decoder.decode(RangePage.self, from: page).items)
    }

    func create(recipeID: String, draft: QualitySpecDraft) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let body = Components.Schemas.NewQualitySpec(
            max: draft.maximumValue,
            min: draft.minimumValue,
            notes: draft.notes.nonEmpty,
            parameter: draft.parameter
        )
        let signature = try RetryKeys.Signature(
            operation: "qualityspec_create", workspaceID: workspaceID, ids: ["recipe_id": recipeID], body: body
        )
        let api = api
        try await retryKeys.send(signature) { key in
            try await APIClient.withHeaders(idempotencyKey: key) {
                let output = try await api.client.qualityspec_create(
                    .init(
                        path: .init(workspace_id: workspaceID, recipe_id: recipeID),
                        headers: .init(Idempotency_hyphen_Key: key),
                        body: .json(body)
                    )
                )
                guard case .created = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }

    func update(_ range: QualityTargetRange, draft: QualitySpecDraft, reason: String?) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let body = try RecordPatch.data(draft.fields(reason: reason))
        let etag = RecordPatch.etag(range.version)
        let api = api
        try await APIClient.withBody(body, ifMatch: etag) {
            let output = try await api.client.qualityspec_update(
                .init(
                    path: .init(workspace_id: workspaceID, recipe_id: range.recipeId, id: range.id),
                    headers: .init(If_hyphen_Match: etag),
                    body: .application_merge_hyphen_patch_plus_json(.init())
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    func delete(_ range: QualityTargetRange, reason: String?) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let etag = RecordPatch.etag(range.version)
        let query = reason?.nonEmpty.map { "reason=\(Self.queryValue($0))" }
        let api = api
        try await APIClient.withHeaders(ifMatch: etag, addedQuery: query) {
            let output = try await api.client.qualityspec_delete(
                .init(
                    path: .init(workspace_id: workspaceID, recipe_id: range.recipeId, id: range.id),
                    headers: .init(If_hyphen_Match: etag)
                )
            )
            guard case .noContent = output else { throw APIError.unexpected(status: 0) }
        }
    }

    /// Encodes all but the RFC 3986 unreserved characters. The server reads `+` as a space.
    private static func queryValue(_ text: String) -> String {
        let unreserved = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~"
        return text.addingPercentEncoding(withAllowedCharacters: CharacterSet(charactersIn: unreserved)) ?? ""
    }
}
