import SwiftUI

#if DEBUG
private enum ProductScreenPreviewData {
    static var dependencies: ProductScreenDependencies {
        .init(
            recipeVersionID: "0192f1c0-7a3b-7000-8000-00000000000d",
            batchStart: FixtureBatchStartService(
                result: .init(
                    id: "0192f1c0-7a3b-7000-8000-00000000000e",
                    code: "B-0002",
                    name: "Pale Ale",
                    stage: "planned",
                    targetVolumeL: 20
                )
            ),
            recipeScale: FixtureRecipeScaleService(
                result: .init(
                    batchVolumeL: 40,
                    boilVolumeL: 50,
                    factor: 2,
                    lines: [
                        .init(
                            id: "fermentables-0",
                            group: "fermentables",
                            name: "Pale Malt",
                            amount: 9,
                            unit: "kg"
                        ),
                    ],
                    engineSummary: calculation
                )
            ),
            calculationExplanation: FixtureCalculationExplanationService(
                result: explanation
            )
        )
    }

    private static var calculation: CalculationResult {
        .init(
            og: 1.052,
            fg: 1.012,
            abvPercent: 5.2,
            ibu: 40,
            colorSRM: 6,
            engineVersion: "1.0.0",
            source: "engine"
        )
    }

    private static var explanation: CalculationExplanation {
        .init(
            engineVersion: "1.0.0",
            schemaVersion: 1,
            source: "engine",
            metrics: [
                .init(
                    id: "og",
                    value: 1.052,
                    unit: "SG",
                    formula: "og_from_fermentables@1.0.0",
                    docRef: nil,
                    inputs: [
                        .init(id: "0-batch_volume", name: "batch_volume", value: 20, unit: "L", origin: "recipe"),
                    ],
                    steps: [
                        .init(
                            id: "0-extract",
                            label: "Extract",
                            value: 9.1,
                            unit: "kg",
                            contributions: [.init(id: "0-line-1", ref: "line-1", value: 9.1)]
                        ),
                    ],
                    warnings: []
                ),
            ]
        )
    }
}

#Preview("IPAD-05 · light") {
    IPadProductScreensView(dependencies: ProductScreenPreviewData.dependencies)
        .preferredColorScheme(.light)
}

#Preview("IPAD-05 · dark") {
    IPadProductScreensView(dependencies: ProductScreenPreviewData.dependencies)
        .preferredColorScheme(.dark)
}

#Preview("IPAD-05 · accessibility") {
    IPadProductScreensView(dependencies: ProductScreenPreviewData.dependencies)
        .dynamicTypeSize(.accessibility5)
}
#endif
