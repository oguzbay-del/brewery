import Foundation

/// What happened to one transaction of the store.
enum TransactionDelivery: Equatable, Sendable {
    /// The server accepted it for this workspace, and the app finished it. `grantsAccess` is
    /// false for an expired or revoked transaction.
    case accepted(workspace: UUID, grantsAccess: Bool)
    /// The server did not accept it. It stays unfinished.
    case failed(workspace: UUID, SubscriptionFailure)
    /// Without `appAccountToken` there is no workspace. It is not sent.
    case noWorkspaceToken
    case unverified
}

/// Sends the transactions of the store to the server. A transaction goes to the workspace of its
/// `appAccountToken`, never to the open workspace. The app finishes it only after the server
/// accepted it, so a failed one is sent again at the next start.
actor SubscriptionSync {
    private let gateway: any StoreGateway
    private let server: any SubscriptionServer
    /// One send for one transaction at a time.
    private var inFlight: [String: Task<TransactionDelivery, Never>] = [:]
    private var listener: Task<Void, Never>?
    /// Permanent failures. These transactions are not sent again until another sign-in.
    private var rejected: [String: SubscriptionFailure] = [:]
    /// The number of the session. A request of an older session changes nothing here.
    private var epoch = 0
    /// The open screens that show the results of the listener.
    private var observers: [UUID: AsyncStream<TransactionDelivery>.Continuation] = [:]
    private let now: @Sendable () -> Date

    init(
        gateway: any StoreGateway,
        server: any SubscriptionServer,
        now: @escaping @Sendable () -> Date = { Date() }
    ) {
        self.gateway = gateway
        self.server = server
        self.now = now
    }

    /// The results of the transactions that arrive outside a request of a screen.
    func listenerResults() -> AsyncStream<TransactionDelivery> {
        let (stream, continuation) = AsyncStream.makeStream(of: TransactionDelivery.self)
        let id = UUID()
        observers[id] = continuation
        continuation.onTermination = { _ in
            Task { await self.removeObserver(id) }
        }
        return stream
    }

    /// Call one time at app start: listens to the updates and sends the unfinished transactions.
    func start() {
        guard listener == nil else { return }
        let updates = gateway.updates()
        listener = Task { [weak self] in
            for await update in updates {
                await self?.receive(update)
            }
        }
        Task { _ = await sendUnfinished() }
    }

    /// A new session can have the permission that the previous user did not have. Its requests
    /// do not join those of the previous user.
    func sessionStarted() async {
        epoch += 1
        inFlight = [:]
        rejected = [:]
        await sendUnfinished()
    }

    /// For a manual refresh: the user can have the permission now.
    func clearRefusals() {
        rejected = [:]
    }

    @discardableResult
    func sendUnfinished() async -> [TransactionDelivery] {
        var results: [TransactionDelivery] = []
        for update in await gateway.unfinished() {
            results.append(await deliver(update))
        }
        return results
    }

    func deliver(_ update: StoreUpdate) async -> TransactionDelivery {
        guard case .verified(let transaction) = update else { return .unverified }
        guard let workspace = transaction.appAccountToken else { return .noWorkspaceToken }
        let key = LiveSubscriptionServer.idempotencyKey(
            transactionID: transaction.id,
            signedTransaction: transaction.signedTransaction
        )
        if let failure = rejected[key] { return .failed(workspace: workspace, failure) }
        if let running = inFlight[key] { return await running.value }
        let server = server
        let grantsAccess = transaction.grantsAccess(at: now())
        let accepted = TransactionDelivery.accepted(workspace: workspace, grantsAccess: grantsAccess)
        let task = Task { await Self.send(transaction, accepted: accepted, key: key, server: server) }
        inFlight[key] = task
        let session = epoch
        let result = await task.value
        guard session == epoch else { return result }
        inFlight[key] = nil
        if case .failed(_, let failure) = result, failure.isPermanent { rejected[key] = failure }
        return result
    }

    private func receive(_ update: StoreUpdate) async {
        let result = await deliver(update)
        for observer in observers.values {
            observer.yield(result)
        }
    }

    private func removeObserver(_ id: UUID) {
        observers[id] = nil
    }

    private static func send(
        _ transaction: StoreTransaction,
        accepted: TransactionDelivery,
        key: String,
        server: any SubscriptionServer
    ) async -> TransactionDelivery {
        guard let workspace = transaction.appAccountToken else { return .noWorkspaceToken }
        do {
            try await server.sync(
                workspaceID: workspace.uuidString.lowercased(),
                signedTransaction: transaction.signedTransaction,
                idempotencyKey: key
            )
        } catch {
            return .failed(workspace: workspace, error as? SubscriptionFailure ?? .network)
        }
        await transaction.finish()
        return accepted
    }
}
