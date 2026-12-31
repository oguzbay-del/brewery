import Foundation

// E21 quality services. The server sends all quality values, limits and pass/fail state.
// The client decodes only. The generated client maps these operations:
// batchquality_get, batchquality_result_put (one PUT per parameter), batchquality_release.

struct QualityLimit: Equatable, Identifiable, Sendable {
    let parameter: String
    let unit: String
    let minimum: Double?
    let maximum: Double?

    var id: String { parameter }
}

struct QualityResult: Equatable, Identifiable, Sendable {
    let parameter: String
    let unit: String
    let value: Double
    let measuredAt: String
    let passed: Bool
    let method: String?
    let note: String?

    var id: String { parameter }
}

struct QualityRelease: Equatable, Sendable {
    let decision: String
    let decidedAt: String
    let reason: String?
}

struct QualityOverview: Equatable, Sendable {
    let batchID: String
    let limits: [QualityLimit]
    let results: [QualityResult]
    let releaseState: String
    let release: QualityRelease?

    var isEmpty: Bool {
        limits.isEmpty && results.isEmpty
    }

    /// A failed current result blocks release (owner decision). The server enforces it too.
    var hasFailedResult: Bool {
        results.contains { !$0.passed }
    }
}

struct QualityResultInput: Sendable {
    let parameter: String
    let value: Double
    let unit: String
}

protocol IPadE21QualityService: Sendable {
    func load(batchID: String) async throws -> QualityOverview
    func saveResults(batchID: String, results: [QualityResultInput]) async throws
    func release(batchID: String) async throws
    /// The writes of the target ranges. `nil`: the screen does not offer them.
    var specs: (any QualitySpecsService)? { get }
}

extension IPadE21QualityService {
    var specs: (any QualitySpecsService)? { nil }
}

struct LiveIPadE21QualityService: IPadE21QualityService {
    let api: APIClient
    let workspace: WorkspaceResolver
    let retryKeys: RetryKeys

    init(api: APIClient, workspace: WorkspaceResolver? = nil, retryKeys: RetryKeys = .shared) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
        self.retryKeys = retryKeys
    }

    var specs: (any QualitySpecsService)? {
        LiveQualitySpecsService(api: api, workspace: workspace, retryKeys: retryKeys)
    }

    func load(batchID: String) async throws -> QualityOverview {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output = try await APIClient.capturing(capture) {
            try await api.client.batchquality_get(
                .init(path: .init(workspace_id: workspaceID, id: batchID))
            )
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        let overview = try decodeQuality(QualityOverviewDTO.self, from: data).result
        // The server has no release now, so the next release is a new decision (for example after a hold).
        if overview.releaseState != "released" { retryKeys.forget(operation: "batchquality_release") }
        return overview
    }

    func saveResults(batchID: String, results: [QualityResultInput]) async throws {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        // A new result supersedes the old one on the server; the server keeps the old one for audit.
        for input in results {
            let output = try await api.client.batchquality_result_put(
                .init(
                    path: .init(workspace_id: workspaceID, id: batchID, parameter: input.parameter),
                    body: .json(.init(measured_at: Date(), unit: input.unit, value: input.value))
                )
            )
            guard case .ok = output else {
                throw ProductScreenServiceError.unreadableResponse
            }
        }
    }

    func release(batchID: String) async throws {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let signature = RetryKeys.Signature(
            operation: "batchquality_release",
            workspaceID: workspaceID,
            values: ["batch_id": batchID]
        )
        let api = api
        try await retryKeys.send(signature) { idempotencyKey in
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.batchquality_release(
                    .init(
                        path: .init(workspace_id: workspaceID, id: batchID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(.init(decision: "released", reason: nil))
                    )
                )
            }
            guard case .created = output else {
                throw ProductScreenServiceError.unreadableResponse
            }
        }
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
    struct Limit: Decodable {
        let parameter: String
        let unit: String
        let min: Double?
        let max: Double?
    }

    struct Result: Decodable {
        let parameter: String
        let unit: String
        let value: Double
        let measuredAt: String
        /// `pass`, `fail` or `unknown` (K28). Only `fail` blocks the release (K29).
        let outcome: String
        let method: String?
        let note: String?
    }

    struct Release: Decodable {
        let decision: String
        let decidedAt: String
        let reason: String?
    }

    let batchId: String
    let limits: [Limit]
    let results: [Result]
    let releaseState: String
    let release: Release?

    var result: QualityOverview {
        QualityOverview(
            batchID: batchId,
            limits: limits.map {
                QualityLimit(parameter: $0.parameter, unit: $0.unit, minimum: $0.min, maximum: $0.max)
            },
            results: latestResults.map {
                QualityResult(
                    parameter: $0.parameter,
                    unit: $0.unit,
                    value: $0.value,
                    measuredAt: $0.measuredAt,
                    passed: $0.outcome != "fail",
                    method: $0.method,
                    note: $0.note
                )
            },
            releaseState: releaseState,
            release: release.map {
                QualityRelease(decision: $0.decision, decidedAt: $0.decidedAt, reason: $0.reason)
            }
        )
    }

    /// A newer result supersedes an older one of the same parameter. ISO 8601 UTC strings sort by time.
    private var latestResults: [Result] {
        var latest: [String: Result] = [:]
        for item in results where (latest[item.parameter]?.measuredAt ?? "") <= item.measuredAt {
            latest[item.parameter] = item
        }
        return latest.values.sorted { $0.parameter < $1.parameter }
    }
}
