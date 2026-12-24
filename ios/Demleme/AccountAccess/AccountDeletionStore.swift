import Foundation
import Observation

/// E48 (`pane-ac`): status, request and cancel of the account deletion.
///
/// The request needs a second step. `AccountAccessStore.protected` does it, the same as for
/// the passkeys. The server decides every rule.
@MainActor
@Observable
final class AccountDeletionStore {
    enum Phase: Equatable {
        case loading
        case failed
        /// `nil` when there is no request.
        case ready(AccountDeletion?)
    }

    private(set) var phase: Phase = .loading
    private(set) var problem: AccountDeletionProblem?
    /// True when a cancel failed for a reason that the user cannot act on.
    private(set) var cancelFailed = false
    private(set) var isCancelling = false
    /// Holds the passkeys, the second step and the local session.
    let access: AccountAccessStore

    @ObservationIgnored private let service: any AccountDeletionService
    /// Kept while a request may have reached the server, so that a new try is the same request.
    @ObservationIgnored private var pendingKey: String?

    init(access: AccountAccessStore, service: any AccountDeletionService) {
        self.access = access
        self.service = service
    }

    static func live(api: APIClient) -> AccountDeletionStore {
        AccountDeletionStore(access: .live(api: api), service: LiveAccountDeletionService(api: api))
    }

    var isBusy: Bool { access.isSaving || isCancelling }

    /// The pending request, if any.
    var pending: AccountDeletion? {
        guard case let .ready(deletion?) = phase, deletion.isPending else { return nil }
        return deletion
    }

    /// Reads the request and the passkeys. The passkeys decide if a second step is possible.
    func load() async {
        phase = .loading
        problem = nil
        cancelFailed = false
        do {
            let deletion = try await service.current()
            await access.loadMethods()
            phase = access.failure == nil ? .ready(deletion) : .failed
        } catch {
            phase = .failed
        }
    }

    /// Requests the deletion. Call it only after the user confirmed.
    ///
    /// The server closes every session of the user, so the app opens the sign-in screen with
    /// `notice` after a success.
    func request(
        ceremonies: any SignInCeremonies,
        notice: (AccountDeletion) -> String
    ) async -> Bool {
        guard !isBusy else { return false }
        problem = nil
        cancelFailed = false
        var accepted: AccountDeletion?
        _ = await access.protected(ceremonies) {
            do {
                accepted = try await self.sendRequest()
            } catch let known as AccountDeletionProblem {
                self.problem = known
            }
        }
        guard let accepted else { return false }
        phase = .ready(accepted)
        access.endLocalSession(notice: notice(accepted))
        return true
    }

    func cancel() async -> Bool {
        guard !isBusy else { return false }
        isCancelling = true
        defer { isCancelling = false }
        problem = nil
        cancelFailed = false
        do {
            phase = .ready(try await service.cancel())
            return true
        } catch let known as AccountDeletionProblem {
            problem = known
            if known == .nothingPending { phase = .ready(nil) }
        } catch {
            cancelFailed = true
        }
        return false
    }

    private func sendRequest() async throws -> AccountDeletion {
        let key = pendingKey ?? UUID().uuidString.lowercased()
        pendingKey = key
        do {
            let deletion = try await service.request(idempotencyKey: key)
            pendingKey = nil
            return deletion
        } catch {
            if Self.isRefusal(error) { pendingKey = nil }
            throw error
        }
    }

    /// True when the server surely did not accept the request.
    private static func isRefusal(_ error: any Error) -> Bool {
        if error is AccountDeletionProblem { return true }
        guard let status = APIError.unwrap(error)?.status else { return false }
        return (400 ..< 500).contains(status)
    }
}
