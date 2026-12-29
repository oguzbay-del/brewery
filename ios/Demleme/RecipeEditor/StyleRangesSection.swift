import SwiftUI

/// The style ranges of the open recipe (E02 inspector). The server compares and sets the status
/// with `style_fit_get`; the client calculates nothing.
enum StyleRangesState: Equatable {
    case loading
    /// The open version has no style.
    case noStyle
    /// The server has no comparison yet (`404`), or no metric has a value and both bounds.
    case unavailable
    case ready(IPadStyleFit)
    case failed

    @MainActor
    static func load(
        styleID: String?,
        fetch: (String) async throws -> IPadStyleFit
    ) async -> StyleRangesState {
        guard let styleID else { return .noStyle }
        do {
            let fit = try await fetch(styleID)
            return fit.metrics.isEmpty ? .unavailable : .ready(fit)
        } catch {
            return APIError.unwrap(error)?.status == 404 ? .unavailable : .failed
        }
    }
}

/// The inspector of the recipe editor: the server figures and the style ranges.
struct RecipeInspectorColumn: View {
    let store: RecipeEditorStore
    let live: AppLive?

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            RecipeFiguresPanel(figures: store.figures)
            if let live, let document = store.document, store.access.canViewCost {
                RecipeCostSection(
                    service: LiveRecipeCostService(api: live.api, workspace: live.workspace),
                    document: document
                )
            }
            if let live, let document = store.document {
                StyleRangesSection(
                    service: LiveIPadE38StyleGuideService(api: live.api, workspace: live.workspace),
                    recipeID: store.recipeID,
                    document: document
                )
            }
        }
    }
}

struct StyleRangesSection: View {
    let service: any IPadE38StyleGuideService
    let recipeID: String
    let document: RecipeVersionDocument

    @State private var state = StyleRangesState.loading
    @State private var attempt = 0

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(StyleRangesText.text("title"))
                .font(.headline)
                .accessibilityAddTraits(.isHeader)
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityIdentifier("recipe_editor.style_ranges")
        // A save or a publish changes the `ETag`, so the section reads the server again.
        .task(id: "\(document.id)|\(document.etag)|\(attempt)") { await load() }
    }

    @ViewBuilder
    private var content: some View {
        switch state {
        case .loading:
            ProgressView(UiText.text("daily.loading"))
        case .noStyle:
            note("no_style")
        case .unavailable:
            note("unavailable")
        case .failed:
            note("failed")
            Button(StyleRangesText.text("retry")) { attempt += 1 }
                .frame(minHeight: 44)
        case .ready(let fit):
            if fit.recipeVersionID != document.id {
                note("other_version")
            }
            ForEach(fit.metrics) { metric in
                StyleRangeRow(metric: metric)
            }
        }
    }

    private func note(_ key: String) -> some View {
        Text(StyleRangesText.text(key))
            .font(.subheadline)
            .foregroundStyle(DemlemeColor.label2)
    }

    private func load() async {
        state = .loading
        let result = await StyleRangesState.load(styleID: document.styleID) { styleID in
            try await service.styleFit(recipeID: recipeID, styleID: styleID)
        }
        guard !Task.isCancelled else { return }
        state = result
    }
}

/// One metric: value, minimum, maximum and the server status as a word and an icon.
struct StyleRangeRow: View {
    let metric: IPadStyleFitMetric

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            LabeledContent(StyleRangesText.metric(metric.key)) {
                Text(format(metric.value))
                    .font(.body.monospacedDigit().weight(.semibold))
            }
            HStack(alignment: .firstTextBaseline) {
                Text("\(format(metric.min)) - \(format(metric.max))")
                    .monospacedDigit()
                    .foregroundStyle(DemlemeColor.label2)
                Spacer()
                Label(StyleRangesText.status(metric.status), systemImage: StyleRangesText.icon(metric.status))
            }
            .font(.footnote)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("recipe_editor.style_range.\(metric.key)")
    }

    private func format(_ value: Double) -> String {
        value.formatted(.number.precision(.fractionLength(0...3)))
    }
}

/// Text of the style ranges. The catalog has the metric names; the other texts are here.
enum StyleRangesText {
    static func text(_ key: String, locale: KatalogLocale = .device) -> String {
        let table = locale == .tr ? turkish : english
        return UiText.text("recipe_editor.style_ranges_\(key)", locale: locale, fallback: table[key] ?? key)
    }

    static func metric(_ key: String, locale: KatalogLocale = .device) -> String {
        let name = key == "srm" ? "color" : key
        return UiText.text("style_comparison.metric_\(name)", locale: locale)
    }

    static func status(_ status: IPadStyleFitStatus, locale: KatalogLocale = .device) -> String {
        text("status_\(status.rawValue)", locale: locale)
    }

    static func icon(_ status: IPadStyleFitStatus) -> String {
        switch status {
        case .below: "arrow.down.circle"
        case .within: "checkmark.circle"
        case .above: "arrow.up.circle"
        case .unknown: "questionmark.circle"
        }
    }

    static let english: [String: String] = [
        "title": "Style ranges",
        "no_style": "This recipe has no style.",
        "unavailable": "No style comparison for this recipe yet.",
        "failed": "The style ranges could not be loaded.",
        "retry": "Retry",
        "other_version": "These values are from the approved version.",
        "status_below": "Below",
        "status_within": "In range",
        "status_above": "Above",
        "status_unknown": "Unknown",
    ]

    static let turkish: [String: String] = [
        "title": "Stil aralıkları",
        "no_style": "Bu tarifin stili yok.",
        "unavailable": "Bu tarif için henüz stil karşılaştırması yok.",
        "failed": "Stil aralıkları yüklenemedi.",
        "retry": "Tekrar dene",
        "other_version": "Bu değerler onaylı sürümden.",
        "status_below": "Altında",
        "status_within": "Aralıkta",
        "status_above": "Üstünde",
        "status_unknown": "Bilinmiyor",
    ]
}
