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
    let formula: String
    let docRef: String?
    let inputs: [CalculationExplanationInput]
    let steps: [CalculationExplanationStep]
    let warnings: [String]
}

struct CalculationExplanationInput: Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let value: Double
    let unit: String
    let origin: String
}

struct CalculationExplanationStep: Equatable, Identifiable, Sendable {
    let id: String
    let label: String
    let value: Double
    let unit: String
    let contributions: [CalculationExplanationContribution]
}

struct CalculationExplanationContribution: Equatable, Identifiable, Sendable {
    let id: String
    let ref: String
    let value: Double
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
        let formula: FormulaRef
        let inputs: [Input]
        let steps: [Step]
        let warnings: [String]
    }

    struct FormulaRef: Decodable {
        let id: String
        let version: String
        let docRef: String?
    }

    struct Input: Decodable {
        let name: String
        let value: Double
        let unit: String
        let origin: String
    }

    struct Step: Decodable {
        let label: String
        let value: Double
        let unit: String
        let contributions: [Contribution]
    }

    struct Contribution: Decodable {
        let ref: String
        let value: Double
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
        CalculationExplanationMetric(
            id: metric,
            value: value,
            unit: unit,
            formula: "\(formula.id)@\(formula.version)",
            docRef: formula.docRef,
            inputs: inputs.enumerated().map { index, item in
                CalculationExplanationInput(
                    id: "\(index)-\(item.name)",
                    name: item.name,
                    value: item.value,
                    unit: item.unit,
                    origin: item.origin
                )
            },
            steps: steps.enumerated().map { index, item in
                CalculationExplanationStep(
                    id: "\(index)-\(item.label)",
                    label: item.label,
                    value: item.value,
                    unit: item.unit,
                    contributions: item.contributions.enumerated().map { cIndex, part in
                        CalculationExplanationContribution(
                            id: "\(cIndex)-\(part.ref)",
                            ref: part.ref,
                            value: part.value
                        )
                    }
                )
            },
            warnings: warnings
        )
    }
}
