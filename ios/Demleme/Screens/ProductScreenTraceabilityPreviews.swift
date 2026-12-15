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
            calculationExplanation: FixtureCalculationExplanationService(result: explanation),
            lotTraceability: FixtureLotTraceabilityService(
                result: .init(
                    movements: [
                        .init(
                            id: "mv-1",
                            kind: "intake",
                            quantity: 25,
                            unit: "kg",
                            occurredAt: nil,
                            note: nil
                        ),
                    ],
                    containers: [
                        .init(id: "ct-1", code: "KEG-001", status: "filled", location: nil),
                    ]
                )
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
        .init(engineVersion: "1.0.0", schemaVersion: 1, source: "engine", metrics: [])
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

#Preview("E50 · light") {
    NavigationStack {
        LotTraceabilityScreen(
            service: FixtureLotTraceabilityService(
                result: .init(
                    movements: [
                        .init(
                            id: "mv-1",
                            kind: "intake",
                            quantity: 25,
                            unit: "kg",
                            occurredAt: nil,
                            note: nil
                        ),
                        .init(
                            id: "mv-2",
                            kind: "transfer",
                            quantity: 10,
                            unit: "kg",
                            occurredAt: nil,
                            note: nil
                        ),
                    ],
                    containers: [
                        .init(id: "ct-1", code: "KEG-001", status: "filled", location: nil),
                    ]
                )
            )
        )
    }
    .preferredColorScheme(.light)
}

#Preview("E50 · dark") {
    NavigationStack {
        LotTraceabilityScreen(
            service: FixtureLotTraceabilityService(
                result: .init(movements: [], containers: [])
            )
        )
    }
    .preferredColorScheme(.dark)
}
#endif
