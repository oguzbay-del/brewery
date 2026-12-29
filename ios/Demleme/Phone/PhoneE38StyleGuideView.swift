import SwiftUI

/// E38 (`pane-sg`) on the iPhone: read only, from the recipe reader (plan › iPhone kapsamı).
/// The style ranges of the recipe, then the server comparison with one BJCP and one BA style or
/// any other two. The server compares; the app calculates nothing.
struct PhoneE38StyleGuideView: View {
    private let service: any IPadE38StyleGuideService
    private let recipeID: String
    private let document: RecipeVersionDocument

    @State private var store: IPadE38StyleGuideStore

    init(service: any IPadE38StyleGuideService, recipeID: String, document: RecipeVersionDocument) {
        self.service = service
        self.recipeID = recipeID
        self.document = document
        _store = State(initialValue: IPadE38StyleGuideStore(service: service, recipeID: recipeID))
    }

    var body: some View {
        List {
            switch store.phase {
            case .comparison:
                Section {
                    StyleRangesSection(service: service, recipeID: recipeID, document: document)
                }
                sideSection(.left, store.left)
                sideSection(.right, store.right)
            case .loading:
                ProgressView(UiText.text("daily.loading"))
                    .frame(maxWidth: .infinity)
            case let .guides(guides):
                guidesSection(guides)
            case let .guide(detail):
                stylesSection(detail)
            case .permission:
                messageSection("style_comparison.access")
            case .failed:
                messageSection("style_comparison.error")
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle(UiText.text("style_comparison.title"))
        .accessibilityIdentifier("phone.e38.screen")
    }

    static func sideTitleKey(_ side: IPadStyleSide) -> String {
        side == .left ? "style_comparison.first_guide" : "style_comparison.second_guide"
    }

    private func sideSection(_ side: IPadStyleSide, _ column: IPadStyleColumn?) -> some View {
        Section(UiText.text(Self.sideTitleKey(side))) {
            if let column {
                VStack(alignment: .leading) {
                    Text(column.selection.styleTitle)
                        .font(.headline)
                    Text(column.selection.guideTitle)
                        .font(.subheadline)
                        .foregroundStyle(DemlemeColor.label2)
                }
                ForEach(column.fit.metrics) { metric in
                    StyleRangeRow(metric: metric)
                }
                Button(UiText.text("style_comparison.clear_guide")) { store.clear(side: side) }
            } else {
                Button(UiText.text("style_comparison.choose_guide")) {
                    Task { await store.beginPick(side: side) }
                }
                .accessibilityIdentifier("phone.e38.choose.\(side.rawValue)")
            }
        }
    }

    @ViewBuilder
    private func guidesSection(_ guides: [IPadStyleGuideSummary]) -> some View {
        Section(UiText.text(Self.sideTitleKey(store.pendingSide))) {
            if guides.isEmpty {
                Text(UiText.text("style_comparison.empty_guides"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(guides) { guide in
                Button {
                    Task { await store.openGuide(guide) }
                } label: {
                    row(guide.title, detail: guide.detail)
                }
            }
        }
        Section {
            Button(UiText.text("style_comparison.cancel")) { store.cancelPick() }
        }
    }

    @ViewBuilder
    private func stylesSection(_ detail: IPadStyleGuideDetail) -> some View {
        Section(detail.title) {
            if detail.styles.isEmpty {
                Text(UiText.text("style_comparison.empty_styles"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(detail.styles) { style in
                Button {
                    Task { await store.selectStyle(style) }
                } label: {
                    row(style.title, detail: style.category)
                }
            }
        }
        Section {
            Button(UiText.text("style_comparison.choose_guide")) { store.backToGuides() }
            Button(UiText.text("style_comparison.cancel")) { store.cancelPick() }
        }
    }

    private func row(_ title: String, detail: String?) -> some View {
        VStack(alignment: .leading) {
            Text(title)
                .foregroundStyle(DemlemeColor.label)
            if let detail {
                Text(detail)
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
    }

    private func messageSection(_ key: String) -> some View {
        Section {
            Text(UiText.text(key))
            Button(UiText.text("style_comparison.retry")) {
                Task { await store.retryLastAction() }
            }
            Button(UiText.text("style_comparison.cancel")) { store.cancelPick() }
        }
    }
}
