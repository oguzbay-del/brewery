import SwiftUI

#if DEBUG
private enum ProductScreenPreviewData {
    static let recipeVersionID = "0192f1c0-7a3b-7000-8000-00000000000d"

    static var dependencies: ProductScreenDependencies {
        .init(
            recipeVersionID: recipeVersionID,
            batchStart: FixtureBatchStartService(result: batchStartResult),
            recipeScale: FixtureRecipeScaleService(result: scaleResult),
            calculationExplanation: FixtureCalculationExplanationService(result: explanation),
            scanResolve: FixtureScanResolveService(
                target: .init(kind: "container", code: "KEG-0001", name: "Keg 30 L", stage: "clean")
            )
        )
    }

    static let batchStartResult = BatchStartResult(
        id: "0192f1c0-7a3b-7000-8000-00000000000e",
        code: "B-0002",
        name: "Pale Ale",
        stage: "planned",
        targetVolumeL: 20
    )

    static let scaleResult = RecipeScaleResult(
        batchVolumeL: 40,
        boilVolumeL: 50,
        factor: 2,
        lines: [
            ScaledLine(
                id: "fermentables-0",
                group: "fermentables",
                name: "Pale Malt",
                amount: 9,
                unit: "kg"
            ),
            ScaledLine(
                id: "hops-0",
                group: "hops",
                name: "Cascade",
                amount: 0.06,
                unit: "kg"
            ),
        ],
        engineSummary: calculation
    )

    static let explanation = CalculationExplanation(
        engineVersion: "1.0.0",
        schemaVersion: 1,
        source: "engine",
        metrics: []
    )

    static let calculation = CalculationResult(
        og: 1.052,
        fg: 1.012,
        abvPercent: 5.2,
        ibu: 40,
        colorSRM: 6,
        engineVersion: "1.0.0",
        source: "engine"
    )
}

/// Renders the E47 ready state in the same chrome as `RecipeScaleScreen`.
/// The fixed-layout previews below use it as an E47 layout check.
private struct ScaleResultPreview: View {
    var body: some View {
        ScrollView {
            ScaleResultView(result: ProductScreenPreviewData.scaleResult)
                .padding(DemlemeMetric.space4)
                .frame(maxWidth: DemlemeMetric.contentMax)
        }
        .background(DemlemeColor.bg)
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

// E47 layout check (owner device check; to be verified): the scale ready state
// must not clip text on an 11-inch and a 13-inch iPad, in portrait and landscape.
#Preview("E47 · 11-inch portrait", traits: .fixedLayout(width: 834, height: 1194)) {
    ScaleResultPreview()
}

#Preview("E47 · 11-inch landscape", traits: .fixedLayout(width: 1194, height: 834)) {
    ScaleResultPreview()
}

#Preview("E47 · 13-inch portrait", traits: .fixedLayout(width: 1032, height: 1376)) {
    ScaleResultPreview()
}

#Preview("E47 · 13-inch landscape", traits: .fixedLayout(width: 1376, height: 1032)) {
    ScaleResultPreview()
}
#endif
