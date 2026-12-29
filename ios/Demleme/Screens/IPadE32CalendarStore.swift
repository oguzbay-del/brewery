import Foundation
import Observation

enum IPadCalendarPhase: Equatable, Sendable {
    case idle
    case loading
    case ready(IPadScreenSnapshot)
    case planned(IPadScreenSnapshot)
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE32CalendarStore {
    private(set) var phase: IPadCalendarPhase = .idle
    private(set) var targetDate: Date = Date()
    private(set) var visibleMonth: Date = Date()
    /// UUID sent to `calendar_plan`. Tests may set it with `setRecipeVersionID`.
    private(set) var recipeVersionID: String = ""
    private(set) var selectedRecipeID: String = ""
    private(set) var recipeOptions: [IPadCalendarRecipeOption] = []
    private(set) var recipesFailed = false

    @ObservationIgnored private let service: any IPadE32CalendarService
    @ObservationIgnored private var generation = 0

    init(service: any IPadE32CalendarService) {
        self.service = service
    }

    var isLoading: Bool {
        if case .loading = phase { return true }
        return false
    }

    var canPlan: Bool {
        !isLoading && UUID(uuidString: recipeVersionID) != nil
    }

    func setTargetDate(_ date: Date) {
        targetDate = date
    }

    func setRecipeVersionID(_ value: String) {
        recipeVersionID = value.trimmingCharacters(in: .whitespacesAndNewlines)
        if let match = recipeOptions.first(where: { option in
            option.versions.contains(where: { $0.id == recipeVersionID })
        }) {
            selectedRecipeID = match.id
        }
    }

    func setSelectedRecipeID(_ id: String) {
        selectedRecipeID = id
        if let preferred = selectedRecipe?.preferredVersionID {
            recipeVersionID = preferred
        } else if selectedRecipe?.versions.isEmpty != false {
            recipeVersionID = ""
        }
    }

    var selectedRecipe: IPadCalendarRecipeOption? {
        recipeOptions.first(where: { $0.id == selectedRecipeID })
    }

    var selectedVersions: [IPadCalendarRecipeVersion] {
        selectedRecipe?.versions ?? []
    }

    func setVisibleMonth(_ date: Date) {
        visibleMonth = date
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let snapshot = try await service.loadCalendar(range: Self.monthRange(visibleMonth))
            let options = await recipeList()
            try Task.checkCancellation()
            guard current == generation else { return }
            recipeOptions = options
            syncPickerFromVersionID()
            phase = .ready(snapshot)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    /// Loads versions with `recipe_get` when the list row has none.
    func loadRecipeVersionsIfNeeded() async {
        let recipeID = selectedRecipeID
        guard let recipe = selectedRecipe, recipe.versions.isEmpty else { return }
        do {
            let versions = try await service.loadRecipeVersions(recipeID: recipeID)
            try Task.checkCancellation()
            // The list can change during the request: find the row and the selection again.
            guard recipeID == selectedRecipeID,
                  let index = recipeOptions.firstIndex(where: { $0.id == recipeID })
            else { return }
            var options = recipeOptions
            options[index] = IPadCalendarRecipeOption(
                id: options[index].id,
                name: options[index].name,
                versions: versions
            )
            recipeOptions = options
            if let preferred = versions.first?.id {
                recipeVersionID = preferred
            }
        } catch is CancellationError {
            return
        } catch {
            return
        }
    }

    func plan() async {
        generation += 1
        let current = generation
        phase = .loading
        let request = IPadCalendarPlanRequest(
            recipeVersionID: recipeVersionID,
            readyDate: Self.isoDay(targetDate)
        )
        do {
            let snapshot = try await service.plan(request)
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = .planned(snapshot)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    private func recipeList() async -> [IPadCalendarRecipeOption] {
        do {
            let options = try await service.loadRecipes()
            recipesFailed = false
            return options
        } catch {
            recipesFailed = !(error is CancellationError)
            return []
        }
    }

    private func syncPickerFromVersionID() {
        guard !recipeVersionID.isEmpty else { return }
        if let match = recipeOptions.first(where: { option in
            option.versions.contains(where: { $0.id == recipeVersionID })
        }) {
            selectedRecipeID = match.id
        }
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            phase = .idle
            return
        }
        let failure: IPadScreenFailure
        if let serviceError = error as? IPadE32CalendarServiceError,
           serviceError == .noWorkspace {
            failure = .noWorkspace
        } else {
            failure = IPadScreenFailure.from(error)
        }
        phase = .failed(failure)
    }

    /// First and last day of the visible month, for the list query only.
    static func monthRange(_ date: Date) -> IPadCalendarRange {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .current
        let first = calendar.dateInterval(of: .month, for: date)?.start ?? date
        let end = calendar.dateInterval(of: .month, for: date)?.end ?? date
        let last = calendar.date(byAdding: .day, value: -1, to: end) ?? date
        return IPadCalendarRange(from: isoDay(first), to: isoDay(last))
    }

    /// Format the chosen target day only. Does not compute any brew date.
    static func isoDay(_ date: Date) -> String {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = .current
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: date)
    }
}
