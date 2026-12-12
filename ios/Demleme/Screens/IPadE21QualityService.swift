import Foundation

// E21 quality services. The server sends all quality values and pass/fail state.
// The generated client maps these operations: batchquality_get, batchquality_result_put, batchquality_release.

struct QualityMetric: Equatable, Identifiable, Sendable {
    let metric: String
    let unit: String?
    let minimum: Double?
    let maximum: Double?
    let target: Double?

    var id: String { metric }
}

struct QualityResult: Equatable, Identifiable, Sendable {
    let metric: String
    let unit: String?
    let value: Double?
    let withinSpecification: Bool?

    var id: String { metric }
}

struct QualityRelease: Equatable, Sendable {
    let state: String
    let releasedBy: String?
    let releasedAt: String?
    let notes: String?
}

struct QualityOverview: Equatable, Sendable {
    let batchID: String
    let specification: [QualityMetric]
    let results: [QualityResult]
    let release: QualityRelease?

    var isEmpty: Bool {
        specification.isEmpty && results.isEmpty
    }
}

struct QualityResultInput: Sendable {
    let metric: String
    let value: Double
}

protocol IPadE21QualityService: Sendable {
    func load(batchID: String) async throws -> QualityOverview
    func saveResults(batchID: String, results: [QualityResultInput]) async throws
    func release(batchID: String) async throws
}

struct LiveIPadE21QualityService: IPadE21QualityService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func load(batchID: String) async throws -> QualityOverview {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.batchquality_get(
                .init(path: .init(workspace_id: workspaceID, batch_id: batchID))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decodeQuality(QualityOverviewDTO.self, from: data).result
    }

    func saveResults(batchID: String, results: [QualityResultInput]) async throws {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        _ = try await api.client.batchquality_result_put(
            .init(
                path: .init(workspace_id: workspaceID, batch_id: batchID),
                body: .json(
                    .init(
                        results: results.map {
                            .init(metric: $0.metric, value: $0.value)
                        }
                    )
                )
            )
        )
    }

    func release(batchID: String) async throws {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        _ = try await api.client.batchquality_release(
            .init(path: .init(workspace_id: workspaceID, batch_id: batchID))
        )
    }
}

private func decodeQuality<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    do {
        return try decoder.decode(type, from: data)
    } catch {
        throw ProductScreenServiceError.unreadableResponse
    }
}

private struct QualityOverviewDTO: Decodable {
    struct Specification: Decodable {
        let metric: String
        let unit: String?
        let minimum: Double?
        let maximum: Double?
        let target: Double?
    }

    struct Result: Decodable {
        let metric: String
        let unit: String?
        let value: Double?
        let withinSpecification: Bool?
    }

    struct Release: Decodable {
        let state: String
        let releasedBy: String?
        let releasedAt: String?
        let notes: String?
    }

    let batchId: String?
    let specification: [Specification]?
    let results: [Result]?
    let release: Release?

    var result: QualityOverview {
        QualityOverview(
            batchID: batchId ?? "",
            specification: (specification ?? []).map {
                QualityMetric(
                    metric: $0.metric,
                    unit: $0.unit,
                    minimum: $0.minimum,
                    maximum: $0.maximum,
                    target: $0.target
                )
            },
            results: (results ?? []).map {
                QualityResult(
                    metric: $0.metric,
                    unit: $0.unit,
                    value: $0.value,
                    withinSpecification: $0.withinSpecification
                )
            },
            release: release.map {
                QualityRelease(
                    state: $0.state,
                    releasedBy: $0.releasedBy,
                    releasedAt: $0.releasedAt,
                    notes: $0.notes
                )
            }
        )
    }
}
