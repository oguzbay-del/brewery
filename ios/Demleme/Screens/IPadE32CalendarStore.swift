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
    /// TODO: Replace this text input with a recipe version picker.
    private(set) var recipeVersionID: String = ""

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
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = .ready(snapshot)
        } catch {
            guard current == generation else { return }
            apply(error)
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
