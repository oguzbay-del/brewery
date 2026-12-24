import Foundation
import Observation

/// One choice of the blank recipe form: an equipment profile, a style guide or a style.
struct BlankRecipeOption: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    /// The guide of a style; `nil` for other choices.
    var guideID: String?
}

struct BlankRecipeOptions: Equatable, Sendable {
    var equipment: [BlankRecipeOption] = []
    var guides: [BlankRecipeOption] = []
    var styles: [BlankRecipeOption] = []

    func styles(of guideID: String) -> [BlankRecipeOption] {
        styles.filter { $0.guideID == guideID }
    }
}

/// An input check of the form. The server checks the recipe again.
enum BlankRecipeProblem: String, Equatable, Sendable {
    case kindRequired = "kind_required"
    case targetInvalid = "target_invalid"
    case batchVolumeRequired = "batch_volume_required"
    case efficiencyRequired = "efficiency_required"
    case efficiencyRange = "efficiency_range"
    case nameRequired = "name_required"

    var message: String { UiText.text("recipe_wizard.error_\(rawValue)") }
}

/// The values of the blank recipe form (`pane-wiz`), as the web wizard sends them.
struct BlankRecipeDraft: Equatable, Sendable {
    static let kinds = ["all_grain", "extract", "partial_mash", "cider", "mead", "wine", "seltzer"]

    var kind = ""
    var equipmentID = ""
    var guideID = ""
    var styleID = ""
    var batchVolume = ""
    var efficiency = ""
    var originalGravity = ""
    var bitterness = ""
    var color = ""
    var name = ""

    var trimmedName: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }

    func problem(locale: Locale = .current) -> BlankRecipeProblem? {
        if kind.isEmpty { return .kindRequired }
        if let problem = targetProblem(locale: locale) { return problem }
        if equipmentID.isEmpty, let problem = profileProblem(locale: locale) { return problem }
        return trimmedName.isEmpty ? .nameRequired : nil
    }

    private func targetProblem(locale: Locale) -> BlankRecipeProblem? {
        // Gravity keeps the tolerant parser: "1.050" is a gravity in each locale.
        let gravity = Self.accepts(originalGravity, DailyInput.number) { $0 > 0 }
        let amount: (String) -> Double? = { DailyInput.amount($0, locale: locale) }
        let volume = Self.accepts(batchVolume, amount) { $0 > 0 }
        let notNegative = [bitterness, color].allSatisfy { Self.accepts($0, amount) { $0 >= 0 } }
        return gravity && volume && notNegative ? nil : .targetInvalid
    }

    /// The server takes volume and efficiency from the equipment profile; without one they are required.
    private func profileProblem(locale: Locale) -> BlankRecipeProblem? {
        if DailyInput.amount(batchVolume, locale: locale) == nil { return .batchVolumeRequired }
        guard let value = DailyInput.amount(efficiency, locale: locale) else { return .efficiencyRequired }
        return (0...100).contains(value) ? nil : .efficiencyRange
    }

    private static func accepts(_ text: String, _ parse: (String) -> Double?, _ rule: (Double) -> Bool) -> Bool {
        if text.trimmingCharacters(in: .whitespaces).isEmpty { return true }
        return parse(text).map(rule) ?? false
    }

    func versionInput(locale: Locale = .current) -> Components.Schemas.VersionInput {
        Components.Schemas.VersionInput(
            batch_volume_l: DailyInput.amount(batchVolume, locale: locale),
            efficiency_pct: equipmentID.isEmpty ? DailyInput.amount(efficiency, locale: locale) : nil,
            equipment_id: equipmentID.isEmpty ? nil : equipmentID,
            kind: kind,
            style_id: styleID.isEmpty ? nil : styleID,
            target_ibu: DailyInput.amount(bitterness, locale: locale),
            target_og_sg: DailyInput.number(originalGravity),
            target_srm: DailyInput.amount(color, locale: locale)
        )
    }
}

protocol BlankRecipeService: Sendable {
    func options() async throws -> BlankRecipeOptions
    /// Returns the id of the new recipe.
    func create(_ draft: BlankRecipeDraft, idempotencyKey: String) async throws -> String
}

/// `equipment_list`, `style_guide_list`, `style_list` and `recipe_create`.
struct LiveBlankRecipeService: BlankRecipeService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func options() async throws -> BlankRecipeOptions {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let equipment = try await PhoneLiveRead.capture {
            var query = Operations.equipment_list.Input.Query()
            query.limit = 200
            let output = try await api.client.equipment_list(
                .init(path: .init(workspace_id: workspaceID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let guides = try await PhoneLiveRead.capture {
            var query = Operations.style_guide_list.Input.Query()
            query.limit = 200
            let output = try await api.client.style_guide_list(
                .init(path: .init(workspace_id: workspaceID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let styles = try await PhoneLiveRead.capture {
            var query = Operations.style_list.Input.Query()
            query.limit = 200
            let output = try await api.client.style_list(
                .init(path: .init(workspace_id: workspaceID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return BlankRecipeOptions(
            equipment: Self.choices(try PhoneLiveRead.items(equipment)),
            guides: Self.choices(try PhoneLiveRead.items(guides)),
            styles: Self.choices(try PhoneLiveRead.items(styles))
        )
    }

    func create(_ draft: BlankRecipeDraft, idempotencyKey: String) async throws -> String {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let body = Components.Schemas.NewRecipe(name: draft.trimmedName, version: draft.versionInput())
        let data = try await PhoneLiveRead.capture {
            let output = try await APIClient.withHeaders(idempotencyKey: idempotencyKey) {
                try await api.client.recipe_create(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        headers: .init(Idempotency_hyphen_Key: idempotencyKey),
                        body: .json(body)
                    )
                )
            }
            guard case .created = output else { throw APIError.unexpected(status: 0) }
        }
        return try RecipeHeader.decode(data).id
    }

    static func choices(_ items: [[String: Any]]) -> [BlankRecipeOption] {
        items.compactMap { item in
            guard let id = item["id"] as? String else { return nil }
            return BlankRecipeOption(
                id: id,
                name: item["name"] as? String ?? id,
                guideID: item["guide_id"] as? String
            )
        }
    }
}

@MainActor
@Observable
final class BlankRecipeStore {
    var draft = BlankRecipeDraft()
    private(set) var load: DailyLoad<BlankRecipeOptions> = .loading
    private(set) var isCreating = false
    private(set) var problem: BlankRecipeProblem?
    private(set) var createFailed = false
    /// The id of the new recipe while its editor is open.
    var createdRecipeID: String?
    /// One form makes one recipe, also after the user goes back from the editor.
    private(set) var didCreate = false

    @ObservationIgnored private let service: any BlankRecipeService
    /// The key of the last create that did not succeed. A retry of the same draft uses it again,
    /// so the server does not make a second recipe.
    @ObservationIgnored private var pending: (draft: BlankRecipeDraft, key: String)?

    init(service: any BlankRecipeService) {
        self.service = service
    }

    func loadOptions() async {
        load = .loading
        do {
            load = .ready(try await service.options())
        } catch is CancellationError {
            return
        } catch {
            load = .failure(error)
        }
    }

    func create() async {
        guard !isCreating, !didCreate else { return }
        problem = draft.problem()
        guard problem == nil else { return }
        let sent = draft
        let key = pending.flatMap { $0.draft == sent ? $0.key : nil } ?? UUID().uuidString.lowercased()
        pending = (sent, key)
        isCreating = true
        createFailed = false
        defer { isCreating = false }
        do {
            createdRecipeID = try await service.create(sent, idempotencyKey: key)
            didCreate = true
            pending = nil
        } catch {
            createFailed = true
        }
    }
}
