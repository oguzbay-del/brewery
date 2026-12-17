import Foundation
import OpenAPIRuntime

struct CalculationExplanation: Equatable, Sendable {
    let engineVersion: String
    let schemaVersion: Int
    let source: String
    let metrics: [CalculationExplanationMetric]
}

struct CalculationExplanationMetric: Equatable, Identifiable, Sendable {
    let id: String
    let value: Double
    let unit: String
    let precision: Int
}

protocol RecipeCalculationExplanationService: Sendable {
    func explain(recipeVersionID: String) async throws -> CalculationExplanation
}

struct LiveRecipeCalculationExplanationService: RecipeCalculationExplanationService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func explain(recipeVersionID: String) async throws -> CalculationExplanation {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw ProductScreenServiceError.noWorkspace
        }
        let capture = APIResponseCapture()
        let output: Operations.recipe_version_calculation_explain.Output
        do {
            output = try await APIClient.capturing(capture) {
                try await api.client.recipe_version_calculation_explain(
                    .init(path: .init(workspace_id: workspaceID, id: recipeVersionID))
                )
            }
        } catch let error as ClientError where error.underlyingError is DecodingError {
            throw ProductScreenServiceError.unreadableResponse
        }
        guard case .ok = output, let data = capture.data else {
            throw ProductScreenServiceError.unreadableResponse
        }
        return try decodeExplanation(CalculationExplanationDTO.self, from: data).result
    }
}

private func decodeExplanation<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    do {
        return try decoder.decode(type, from: data)
    } catch {
        throw ProductScreenServiceError.unreadableResponse
    }
}

private struct CalculationExplanationDTO: Decodable {
    let engineVersion: String
    let schemaVersion: Int
    let source: String
    let metrics: [Metric]

    struct Metric: Decodable {
        let metric: String
        let value: Double
        let unit: String
        let precision: Int
    }

    var result: CalculationExplanation {
        CalculationExplanation(
            engineVersion: engineVersion,
            schemaVersion: schemaVersion,
            source: source,
            metrics: metrics.map(\.model)
        )
    }
}

private extension CalculationExplanationDTO.Metric {
    var model: CalculationExplanationMetric {
        CalculationExplanationMetric(id: metric, value: value, unit: unit, precision: precision)
    }
}
