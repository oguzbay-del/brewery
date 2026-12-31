import Foundation
import Observation

/// State of the recipe editor (E02) and the recipe reader. It holds no formula and no rule that
/// the server does not also check: the figures come from the server after each save.
@MainActor
@Observable
final class RecipeEditorStore {
    enum Phase: Equatable {
        case loading
        case ready
        /// The recipe has no version yet.
        case empty
        case failed(code: String?)
    }

    enum WriteState: Equatable {
        case idle
        case saving
        case saved
        case publishing
        case published
        /// `412`: the draft changed elsewhere. The user picks the server version or reapplies.
        case conflict
        case failed(code: String?)
    }

    enum AdjustOutcome: Equatable {
        case saved
        /// `412`: the draft changed elsewhere. The store holds the new draft; preview again.
        case conflict
        case failed
    }

    let recipeID: String
    /// False on the iPhone: the recipe is read only there (plan › iPhone kapsamı).
    let allowsEditing: Bool

    private(set) var phase = Phase.loading
    private(set) var writeState = WriteState.idle
    private(set) var recipeName = ""
    /// The version ids of the recipe record. Publish and new draft keep them current.
    private(set) var draftVersionID: String?
    private(set) var approvedVersionID: String?
    private(set) var document: RecipeVersionDocument?
    private(set) var figures: [RecipeFigure] = []
    /// Share of each fermentable line in the grain bill, by line id. From the server calculation.
    private var shares: [String: Double] = [:]
    private(set) var access = RecipeEditorAccess.none
    private(set) var isLocked = false
    /// The draft lines with the local changes. Equal to the document lines when nothing changed.
    private(set) var lines: [RecipeLineSection: [RecipeLine]] = [:]
    var selectedSection = RecipeLineSection.fermentables

    @ObservationIgnored private let service: any RecipeEditorService

    init(service: any RecipeEditorService, recipeID: String, allowsEditing: Bool) {
        self.service = service
        self.recipeID = recipeID
        self.allowsEditing = allowsEditing
    }

    // MARK: - Derived state (display only)

    var hasChanges: Bool { document.map { lines != $0.lines } ?? false }

    /// True when the open version is a draft that this user may change on this device.
    var canEdit: Bool {
        allowsEditing && access.canEdit && !isLocked && document?.isDraft == true && !isBusy
    }

    /// True when the publish action shows: a saved draft and the publish permission.
    var canPublish: Bool {
        allowsEditing && access.canPublish && document?.isDraft == true && !hasChanges && !isBusy
    }

    /// True when the open version is published and the user may start a new draft from it.
    var canStartDraft: Bool {
        allowsEditing && access.canEdit && !isLocked && document?.isDraft == false && !isBusy
    }

    /// The target adjustment reads the saved draft, so local changes block it.
    var canAdjust: Bool { canEdit && !hasChanges }

    var isBusy: Bool { writeState == .saving || writeState == .publishing }

    func lines(in section: RecipeLineSection) -> [RecipeLine] { lines[section] ?? [] }

    /// The share of a line in the grain bill, percent. `nil` while local changes are not saved: the
    /// server calculated the shares for the saved amounts.
    func share(of line: RecipeLine, in section: RecipeLineSection) -> Double? {
        section == .fermentables && !hasChanges ? shares[line.id] : nil
    }

    // MARK: - Loading

    /// Reads the recipe, its draft (or else its published version) and the server figures.
    func load() async {
        phase = .loading
        writeState = .idle
        do {
            access = await service.access()
            let header = try await service.recipe(id: recipeID)
            recipeName = header.name
            isLocked = header.isLocked
            draftVersionID = header.draftVersionID
            approvedVersionID = header.approvedVersionID
            guard let versionID = header.draftVersionID ?? header.approvedVersionID else {
                phase = .empty
                return
            }
            apply(try await service.version(id: versionID))
            phase = .ready
            await refreshFigures()
        } catch {
            phase = .failed(code: APIError.unwrap(error)?.code)
        }
    }

    /// Shows a name that another action saved. It keeps the unsaved lines.
    func showName(_ name: String) {
        recipeName = name
    }

    /// The load of the screen. A return from a pushed tool screen keeps the unsaved changes.
    func loadIfNeeded() async {
        guard phase != .ready else { return }
        await load()
    }

    // MARK: - Line changes (local until saved)

    func add(_ line: RecipeLine, to section: RecipeLineSection) {
        guard canEdit else { return }
        lines[section, default: []].append(line)
    }

    func update(_ line: RecipeLine, in section: RecipeLineSection) {
        guard canEdit, let index = lines[section]?.firstIndex(where: { $0.id == line.id }) else { return }
        lines[section]?[index] = line
    }

    func remove(lineID: String, from section: RecipeLineSection) {
        guard canEdit else { return }
        lines[section]?.removeAll { $0.id == lineID }
    }

    /// Drops the local changes.
    func discardChanges() {
        guard let document else { return }
        lines = document.lines
        if writeState != .idle { writeState = .idle }
    }

    // MARK: - Writes

    /// Sends the lines with `recipe_version_update`. A `412` keeps the local lines and shows the conflict.
    func save() async {
        guard let document, allowsEditing, hasChanges, !isBusy else { return }
        writeState = .saving
        do {
            let saved = try await service.save(versionID: document.id, etag: document.etag, lines: lines)
            apply(saved)
            writeState = .saved
            await refreshFigures()
        } catch {
            writeState = Self.writeError(error)
        }
    }

    /// Conflict: read the server version and drop the local changes.
    func useServerVersion() async {
        guard let document else { return }
        do {
            apply(try await service.version(id: document.id))
            writeState = .idle
            await refreshFigures()
        } catch {
            writeState = Self.writeError(error)
        }
    }

    /// Conflict: read the new `ETag`, keep the local lines and save again.
    func reapplyChanges() async {
        guard let document else { return }
        let local = lines
        do {
            apply(try await service.version(id: document.id))
            lines = local
            writeState = .idle
            await save()
        } catch {
            writeState = Self.writeError(error)
        }
    }

    /// Publishes the saved draft. The server checks the permission and the lines.
    func publish(changeNote: String?) async {
        guard let document, canPublish else { return }
        writeState = .publishing
        let note = changeNote?.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            let published = try await service.publish(
                versionID: document.id,
                etag: document.etag,
                changeNote: note?.isEmpty == false ? note : nil
            )
            apply(published)
            draftVersionID = nil
            approvedVersionID = published.id
            writeState = .published
            await refreshFigures()
        } catch {
            writeState = Self.writeError(error)
        }
    }

    /// Starts a new draft from the published version.
    func startDraft() async {
        guard canStartDraft else { return }
        writeState = .saving
        do {
            let draft = try await service.startDraft(recipeID: recipeID)
            apply(draft)
            draftVersionID = draft.id
            writeState = .idle
            await refreshFigures()
        } catch {
            writeState = Self.writeError(error)
        }
    }

    // MARK: - Target adjustment

    /// Asks the server for new amounts. Nothing changes. `nil` when an adjustment is not possible.
    func previewAdjustment(target: RecipeAdjustTarget, value: Double) async throws -> RecipeAdjustment? {
        guard let document, canAdjust else { return nil }
        return try await service.adjust(versionID: document.id, target: target, value: value)
    }

    /// Saves the proposed amounts in the draft, then reads the draft and its `ETag` again.
    func saveAdjustment(_ adjustment: RecipeAdjustment) async -> AdjustOutcome {
        guard let document, canAdjust else { return .failed }
        writeState = .saving
        do {
            let saved = try await service.save(
                versionID: document.id,
                etag: document.etag,
                lines: adjustment.applied(to: lines)
            )
            apply(saved)
            // The save answer already holds the draft. A failed read keeps it.
            if let fresh = try? await service.version(id: saved.id) { apply(fresh) }
            writeState = .saved
            await refreshFigures()
            return .saved
        } catch {
            guard Self.writeError(error) == .conflict else {
                writeState = .idle
                return .failed
            }
            await useServerVersion()
            return .conflict
        }
    }

    // MARK: - Library

    func searchIngredients(in section: RecipeLineSection, query: String) async throws -> [RecipeIngredientOption] {
        try await service.ingredients(
            kind: section.ingredientKind,
            query: query.trimmingCharacters(in: .whitespacesAndNewlines)
        )
    }

    // MARK: - Private

    private func apply(_ version: RecipeVersionDocument) {
        document = version
        lines = version.lines
        figures = version.storedFigures
        shares = version.fermentableShares
    }

    /// A published version shows its stored summary. A draft asks the server to calculate.
    /// A failed calculation (for example a draft without lines) shows no figures.
    private func refreshFigures() async {
        guard let document else { return }
        if !document.isDraft, !document.storedFigures.isEmpty {
            figures = document.storedFigures
            shares = document.fermentableShares
            return
        }
        let calculation = try? await service.calculate(versionID: document.id)
        figures = calculation?.figures ?? []
        shares = calculation?.fermentableShares ?? [:]
    }

    private static func writeError(_ error: any Error) -> WriteState {
        let apiError = APIError.unwrap(error)
        if apiError?.status == 412 { return .conflict }
        return .failed(code: apiError?.code)
    }
}
