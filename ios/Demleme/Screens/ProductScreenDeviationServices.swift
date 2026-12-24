import Foundation

/// Inline Turkish and English text for a key that the catalog does not have yet.
enum ProductRecordText {
    static func text(_ key: String, turkish: String, english: String, locale: KatalogLocale = .device) -> String {
        UiText.text(key, locale: locale, fallback: locale == .tr ? turkish : english)
    }
}

struct DeviationBatch: Identifiable, Equatable, Sendable, Decodable {
    let id: String
    let code: String
    let name: String
}

/// One deviation record. The server computes `planned`, `actual` and `percent`.
struct QualityDeviation: Identifiable, Equatable, Sendable, Decodable {
    let id: String
    let kind: String
    let lineRef: String?
    let planned: Double?
    let actual: Double?
    let percent: Double?
    let status: String
    let note: String?
    let openedAt: Date
    let resolvedAt: Date?
}

/// E43 reads: `batch_list` and `batchdeviation_list`. A deviation belongs to a batch.
protocol QualityDeviationService: Sendable {
    func batches() async throws -> [DeviationBatch]
    func deviations(batchID: String) async throws -> [QualityDeviation]
}

struct LiveQualityDeviationService: QualityDeviationService {
    let api: APIClient
    let workspace: WorkspaceResolver

    private struct Page<Item: Decodable>: Decodable {
        let items: [Item]
    }

    func batches() async throws -> [DeviationBatch] {
        let workspaceID = try await requireWorkspace()
        var query = Operations.batch_list.Input.Query()
        query.limit = 100
        let requestQuery = query
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.batch_list(.init(path: .init(workspace_id: workspaceID), query: requestQuery))
        }
        guard case .ok = output, let data = capture.data else { throw ProductScreenServiceError.unreadableResponse }
        return try decode(Page<DeviationBatch>.self, from: data).items
    }

    func deviations(batchID: String) async throws -> [QualityDeviation] {
        let workspaceID = try await requireWorkspace()
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.batchdeviation_list(.init(path: .init(workspace_id: workspaceID, id: batchID)))
        }
        guard case .ok = output, let data = capture.data else { throw ProductScreenServiceError.unreadableResponse }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .rfc3339
        do {
            return try decoder.decode(Page<QualityDeviation>.self, from: data).items
        } catch {
            throw ProductScreenServiceError.unreadableResponse
        }
    }

    private func requireWorkspace() async throws -> String {
        guard let id = try await workspace.workspaceID() else { throw ProductScreenServiceError.noWorkspace }
        return id
    }
}
