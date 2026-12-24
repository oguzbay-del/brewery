import Foundation

/// What happened to one transaction of the store.
enum TransactionDelivery: Equatable, Sendable {
    /// The server accepted it for this workspace, and the app finished it.
    case accepted(workspace: UUID)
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

    init(gateway: any StoreGateway, server: any SubscriptionServer) {
        self.gateway = gateway
        self.server = server
    }

    /// Call one time at app start: listens to the updates and sends the unfinished transactions.
    func start() {
        guard listener == nil else { return }
        let updates = gateway.updates()
        listener = Task { [weak self] in
            for await update in updates {
                _ = await self?.deliver(update)
            }
        }
        Task { _ = await sendUnfinished() }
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
        if let running = inFlight[key] { return await running.value }
        let server = server
        let task = Task { await Self.send(transaction, workspace: workspace, key: key, server: server) }
        inFlight[key] = task
        let result = await task.value
        inFlight[key] = nil
        return result
    }

    private static func send(
        _ transaction: StoreTransaction,
        workspace: UUID,
        key: String,
        server: any SubscriptionServer
    ) async -> TransactionDelivery {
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
        return .accepted(workspace: workspace)
    }
}
