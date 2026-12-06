import Foundation
import Observation

enum IPadE41InvitationFailure: Equatable, Sendable {
    case signInRequired
    case forbidden
    case noWorkspace
    case unavailable
    case request

    static func from(_ error: any Error) -> IPadE41InvitationFailure {
        if let serviceError = error as? IPadE41InvitationServiceError,
           serviceError == .noWorkspace {
            return .noWorkspace
        }
        guard let apiError = APIError.unwrap(error) else { return .unavailable }
        switch apiError.status {
        case 401:
            return .signInRequired
        case 403, 404:
            return .forbidden
        case 429, 503:
            return .unavailable
        default:
            return .request
        }
    }
}

enum IPadE41InvitationNotice: Equatable, Sendable {
    case sent(emailSent: Bool)
    case revoked
}

enum IPadE41InvitationPhase: Equatable, Sendable {
    case idle
    case loading
    case empty
    case ready(IPadE41InvitationSnapshot)
    case permission(IPadE41InvitationFailure)
    case failed(IPadE41InvitationFailure)
}

@MainActor
@Observable
final class IPadE41InvitationStore {
    private(set) var phase: IPadE41InvitationPhase = .idle
    private(set) var notice: IPadE41InvitationNotice?
    private(set) var isSending = false
    private(set) var revokingID: String?

    @ObservationIgnored private let service: any IPadE41InvitationService
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var overview: IPadE41InvitationSnapshot?

    init(service: any IPadE41InvitationService) {
        self.service = service
    }

    var roles: [IPadE41Role] {
        overview?.roles ?? []
    }

    var invitations: [IPadE41Invitation] {
        overview?.invitations ?? []
    }

    func load() async {
        generation += 1
        let current = generation
        phase = .loading
        do {
            let snapshot = try await service.overview()
            try Task.checkCancellation()
            guard current == generation else { return }
            overview = snapshot
            phase = snapshot.isEmpty ? .empty : .ready(snapshot)
        } catch {
            guard current == generation else { return }
            apply(error)
        }
    }

    func reload() async {
        await load()
    }

    @discardableResult
    func send(email: String, roleID: String) async -> Bool {
        guard !isSending else { return false }
        isSending = true
        notice = nil
        defer { isSending = false }
        do {
            let created = try await service.create(email: email, roleID: roleID)
            notice = .sent(emailSent: created.emailSent)
            await reload()
            return true
        } catch {
            apply(error)
            return false
        }
    }

    func revoke(_ invitation: IPadE41Invitation) async {
        guard revokingID == nil else { return }
        revokingID = invitation.id
        notice = nil
        defer { revokingID = nil }
        do {
            try await service.revoke(id: invitation.id)
            notice = .revoked
            await reload()
        } catch {
            apply(error)
        }
    }

    private func apply(_ error: any Error) {
        if error is CancellationError {
            if let overview {
                phase = overview.isEmpty ? .empty : .ready(overview)
            } else {
                phase = .idle
            }
            return
        }
        let failure = IPadE41InvitationFailure.from(error)
        switch failure {
        case .signInRequired, .forbidden, .noWorkspace:
            phase = .permission(failure)
        case .unavailable, .request:
            phase = .failed(failure)
        }
    }
}
