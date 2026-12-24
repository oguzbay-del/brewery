import SwiftUI

// The cost line of the recipe editor (E02, #1940), as in `web/src/screens/e02/CostLine.tsx`.
// The server calculates the cost (`recipe_version_cost`); the client only formats it.

/// The cost of one version, as the server sent it.
struct RecipeCostValue: Equatable, Sendable {
    /// Decimal text. `nil` when no line has a price.
    let perLitre: String?
    let currency: String?
    let estimated: Bool
    /// Number of lines without a cost.
    let unpriced: Int
}

protocol RecipeCostService: Sendable {
    func cost(versionID: String) async throws -> RecipeCostValue
}

struct LiveRecipeCostService: RecipeCostService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func cost(versionID: String) async throws -> RecipeCostValue {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw RecipeEditorServiceError.noWorkspace
        }
        let output = try await api.client.recipe_version_cost(
            .init(path: .init(workspace_id: workspaceID, id: versionID))
        )
        guard case let .ok(ok) = output else { throw APIError.unexpected(status: 0) }
        let cost = try ok.body.json
        return RecipeCostValue(
            perLitre: cost.cost_per_l,
            currency: cost.currency,
            estimated: cost.estimated,
            unpriced: cost.unpriced.count
        )
    }
}

enum RecipeCostState: Equatable, Sendable {
    case loading
    /// `403`: no line.
    case denied
    case failed
    case ready(RecipeCostValue)

    static func load(versionID: String, service: any RecipeCostService) async -> RecipeCostState {
        do {
            return .ready(try await service.cost(versionID: versionID))
        } catch {
            return APIError.unwrap(error)?.status == 403 ? .denied : .failed
        }
    }

    /// "Cost · $1.84 / L", with "estimated", or "Cost · No prices".
    static func line(_ value: RecipeCostValue, locale: KatalogLocale = .device) -> String {
        let label = UiText.text("recipe_cost.label", locale: locale)
        guard let amount = money(value, locale: locale) else {
            return "\(label) · \(UiText.text("recipe_cost.no_prices", locale: locale))"
        }
        var text = "\(label) · \(UiText.text("recipe_cost.per_litre", ["amount": amount], locale: locale))"
        if value.estimated { text += " \(UiText.text("recipe_cost.estimated", locale: locale))" }
        return text
    }

    /// The note about the lines without a price.
    static func note(_ value: RecipeCostValue, locale: KatalogLocale = .device) -> String? {
        switch value.unpriced {
        case 0: nil
        case 1: UiText.text("recipe_cost.unpriced_one", locale: locale)
        default: UiText.text("recipe_cost.unpriced", ["count": "\(value.unpriced)"], locale: locale)
        }
    }

    /// The money text of the server in the currency format of the locale.
    private static func money(_ value: RecipeCostValue, locale: KatalogLocale) -> String? {
        guard let text = value.perLitre,
              let currency = value.currency,
              let number = Decimal(string: text, locale: Locale(identifier: "en_US_POSIX"))
        else { return nil }
        return number.formatted(.currency(code: currency).locale(Locale(identifier: locale.rawValue)))
    }
}

/// The caller shows this view only with `cost.view`.
struct RecipeCostSection: View {
    let service: any RecipeCostService
    let document: RecipeVersionDocument

    @State private var state = RecipeCostState.loading
    @State private var attempt = 0

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        // A save or a publish changes the `ETag`, so the section reads the server again.
        .task(id: "\(document.id)|\(document.etag)|\(attempt)") {
            state = .loading
            let result = await RecipeCostState.load(versionID: document.id, service: service)
            guard !Task.isCancelled else { return }
            state = result
        }
    }

    @ViewBuilder
    private var content: some View {
        switch state {
        case .loading:
            ProgressView(UiText.text("recipe_cost.loading"))
        case .denied:
            EmptyView()
        case .failed:
            note(UiText.text("recipe_cost.error"))
            Button(UiText.text("recipe_cost.retry")) { attempt += 1 }
                .frame(minHeight: 44)
        case .ready(let value):
            Text(RecipeCostState.line(value))
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("recipe_editor.cost")
            if let unpriced = RecipeCostState.note(value) {
                note(unpriced)
            }
        }
    }

    private func note(_ text: String) -> some View {
        Text(text)
            .font(.footnote)
            .foregroundStyle(DemlemeColor.label2)
            .fixedSize(horizontal: false, vertical: true)
    }
}
