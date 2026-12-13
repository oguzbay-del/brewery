import Foundation

#if DEBUG
struct FixtureBatchStartService: BatchStartService {
    let result: BatchStartResult

    func start(_: BatchStartRequest) async throws -> BatchStartResult {
        result
    }
}

struct FixtureRecipeScaleService: RecipeScaleService {
    let result: RecipeScaleResult

    func preview(_: ScalePreviewRequest) async throws -> RecipeScaleResult {
        result
    }
}

struct FixtureRecipeCalculationService: RecipeCalculationService {
    let result: CalculationResult

    func calculate(recipeVersionID _: String) async throws -> CalculationResult {
        result
    }
}

struct FixtureCalculationExplanationService: RecipeCalculationExplanationService {
    let result: CalculationExplanation

    func explain(recipeVersionID _: String) async throws -> CalculationExplanation {
        result
    }
}

struct FixtureAccountSummaryService: AccountSummaryService {
    let summary: AccountSummary

    func load() async throws -> AccountSummary {
        summary
    }
}
#endif
