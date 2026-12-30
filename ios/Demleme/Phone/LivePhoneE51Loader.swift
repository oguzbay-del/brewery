import SwiftUI

/// E51 on the iPhone: reads `recipe_version_calculation_explain` and maps the answer to the
/// compact presentation. The values are the server values. The loader does no calculation.
struct LivePhoneE51Loader: Sendable {
    let service: any RecipeCalculationExplanationService

    init(service: any RecipeCalculationExplanationService) {
        self.service = service
    }

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        service = LiveRecipeCalculationExplanationService(api: api, workspace: workspace)
    }

    func load(recipeVersionID: String) async throws -> PhoneCalculationExplanation {
        let explanation = try await service.explain(recipeVersionID: recipeVersionID)
        return PhoneCalculationExplanation(
            engineVersion: explanation.engineVersion,
            schemaVersion: explanation.schemaVersion,
            source: explanation.source,
            metrics: explanation.metrics.map { metric in
                PhoneMetricExplanation(
                    metric: metric.id,
                    value: metric.value,
                    unit: metric.unit,
                    precision: metric.precision
                )
            }
        )
    }
}

/// The E51 screen of one recipe version with loading, error and ready states.
struct PhoneE51Screen: View {
    let loader: LivePhoneE51Loader
    let recipeVersionID: String

    private enum Phase {
        case loading
        case failed
        case ready(PhoneCalculationExplanation)
    }

    @State private var phase = Phase.loading

    var body: some View {
        Group {
            switch phase {
            case .loading:
                ProgressView(UiText.text("daily.loading"))
                    .accessibilityIdentifier("phone.e51.loading")
            case .failed:
                PhoneStateView(content: failure, action: { Task { await load() } })
            case let .ready(explanation):
                PhoneCalculationExplainView(explanation: explanation)
            }
        }
        .task(id: recipeVersionID) { await load() }
    }

    private var failure: PhoneStateContent {
        let turkish = KatalogLocale.device == .tr
        return PhoneStateContent(
            kind: .error,
            title: turkish ? "Hesap açıklaması yüklenemedi" : "The calculation explanation could not be loaded",
            actionTitle: turkish ? "Yeniden dene" : "Try again"
        )
    }

    private func load() async {
        phase = .loading
        do {
            let explanation = try await loader.load(recipeVersionID: recipeVersionID)
            phase = .ready(explanation)
        } catch {
            phase = .failed
        }
    }
}
