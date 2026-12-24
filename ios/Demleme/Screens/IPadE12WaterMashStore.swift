import Foundation
import Observation

enum IPadE12WaterMashPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case loaded(IPadE12WaterMashSnapshot)
    case permission(IPadScreenFailure)
    case failed(IPadScreenFailure)
}

/// The state of a calculation, a match or a save.
enum IPadE12WaterAction: Equatable, Sendable {
    case idle
    case working
    case saved
    case denied
    /// `412`: another user changed the profile. The list is read again; the draft stays.
    case conflict
    /// No answer or a server error. The draft stays and the user can send it again.
    case failed
    /// `422`: the server refused these fields.
    case invalid([String])
}

@MainActor
@Observable
final class IPadE12WaterMashStore {
    private(set) var phase: IPadE12WaterMashPhase = .idle
    private(set) var action: IPadE12WaterAction = .idle
    private(set) var calculation: IPadE12WaterCalcResult?
    private(set) var match: IPadE12ProfileMatchResult?

    @ObservationIgnored private let service: any IPadE12WaterMashService
    @ObservationIgnored private var generation = 0
    /// Changes with each edit of the inputs, so a late answer does not show for new inputs.
    @ObservationIgnored private var inputRevision = 0

    init(service: any IPadE12WaterMashService) {
        self.service = service
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            async let waterTask = service.waterProfiles()
            async let mashTask = service.mashProfiles()
            let (waterProfiles, mashProfiles) = try await (waterTask, mashTask)
            try Task.checkCancellation()
            guard current == generation else { return }
            let snapshot = IPadE12WaterMashSnapshot(
                waterProfiles: waterProfiles,
                mashProfiles: mashProfiles
            )
            phase = snapshot.isEmpty ? .empty : .loaded(snapshot)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func reload() async {
        await load()
    }

    /// Call when an input changes: the shown figures are no longer the figures of the inputs.
    func invalidateResults() {
        inputRevision += 1
        calculation = nil
        match = nil
        if action != .working && action != .conflict { action = .idle }
    }

    func calculate(_ request: IPadE12WaterCalcRequest) async {
        guard action != .working else { return }
        let revision = inputRevision
        action = .working
        do {
            let result = try await service.calculate(request)
            action = .idle
            if revision == inputRevision { calculation = result }
        } catch {
            action = Self.failure(error)
        }
    }

    /// Returns the answer, so the view can put the salt amounts in its draft.
    func findMatch(_ request: IPadE12ProfileMatchRequest) async -> IPadE12ProfileMatchResult? {
        guard action != .working else { return nil }
        let revision = inputRevision
        action = .working
        // The match changes the salts, so the shown figures are no longer valid.
        calculation = nil
        do {
            let result = try await service.profileMatch(request)
            action = .idle
            guard revision == inputRevision else { return nil }
            match = result
            return result
        } catch {
            action = Self.failure(error)
            return nil
        }
    }

    /// Saves the changed ions against the version that the draft read. Returns the profile that
    /// the draft must follow: the saved one, or the current one after a conflict.
    func save(id: String, version: Int, ions: [IPadE12ProfileValue]) async -> IPadE12WaterProfile? {
        guard action != .working else { return nil }
        action = .working
        do {
            let saved = try await service.updateWaterProfile(id: id, version: version, ions: ions)
            replace(saved)
            action = .saved
            return saved
        } catch {
            action = Self.failure(error)
            guard action == .conflict else { return nil }
            return await refreshProfiles().first { $0.id == id }
        }
    }

    private func replace(_ profile: IPadE12WaterProfile) {
        guard case let .loaded(snapshot) = phase else { return }
        phase = .loaded(IPadE12WaterMashSnapshot(
            waterProfiles: snapshot.waterProfiles.map { $0.id == profile.id ? profile : $0 },
            mashProfiles: snapshot.mashProfiles
        ))
    }

    /// Reads the profiles again without the loading state, so the form stays on screen.
    private func refreshProfiles() async -> [IPadE12WaterProfile] {
        guard let profiles = try? await service.waterProfiles() else { return [] }
        if case let .loaded(snapshot) = phase {
            phase = .loaded(IPadE12WaterMashSnapshot(waterProfiles: profiles, mashProfiles: snapshot.mashProfiles))
        }
        return profiles
    }

    private static func failure(_ error: any Error) -> IPadE12WaterAction {
        if case let .invalidFields(fields)? = error as? IPadE12WaterMashServiceError { return .invalid(fields) }
        return switch APIError.unwrap(error)?.status {
        case 401, 403: .denied
        case 409, 412: .conflict
        default: .failed
        }
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            phase = .idle
            return
        }
        let failure: IPadScreenFailure
        if let serviceError = error as? IPadE12WaterMashServiceError,
           serviceError == .noWorkspace {
            failure = .noWorkspace
        } else {
            failure = IPadScreenFailure.from(error)
        }
        switch failure {
        case .signInRequired, .forbidden, .noWorkspace:
            phase = .permission(failure)
        case .unavailable, .request:
            phase = .failed(failure)
        }
    }
}
