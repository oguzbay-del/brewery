import Foundation
import Observation

enum IPadE40SharedUserPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case ready([IPadE40SharedUser])
    case switching(memberID: String)
    case switched(IPadE40SharedUser)
    case invalidPin
    case permission(IPadScreenFailure)
    case failed(IPadScreenFailure)
}

@MainActor
@Observable
final class IPadE40SharedUserStore {
    private(set) var phase: IPadE40SharedUserPhase = .idle
    private(set) var members: [IPadE40SharedUser] = []

    @ObservationIgnored private let service: any IPadE40SharedUserService
    @ObservationIgnored private var generation = 0

    init(service: any IPadE40SharedUserService) {
        self.service = service
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let loaded = try await service.members()
            try Task.checkCancellation()
            guard current == generation else { return }
            members = loaded
            phase = loaded.isEmpty ? .empty : .ready(loaded)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func reload() async {
        await load()
    }

    // The PIN goes to the server unchanged. The device does not check it.
    func switchUser(to member: IPadE40SharedUser, pin: String) async {
        generation += 1
        let current = generation
        phase = .switching(memberID: member.id)
        do {
            try await service.switchUser(memberID: member.id, pin: pin)
            try Task.checkCancellation()
            guard current == generation else { return }
            phase = .switched(member)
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
        if let serviceError = error as? IPadE40SharedUserServiceError,
           serviceError == .invalidPin {
            phase = .invalidPin
            return
        }
        let failure: IPadScreenFailure
        if let serviceError = error as? IPadE40SharedUserServiceError,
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
