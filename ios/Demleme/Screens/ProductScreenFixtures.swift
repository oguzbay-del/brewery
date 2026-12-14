import Foundation

#if DEBUG
struct FixtureCalculationExplanationService: RecipeCalculationExplanationService {
    let result: CalculationExplanation

    func explain(recipeVersionID _: String) async throws -> CalculationExplanation {
        result
    }
}
#endif
