import Foundation
import Synchronization

/// Keeps the `Idempotency-Key` of a write that has not succeeded. After a lost answer the user
/// tries again, and the server then does the write one time only. The server releases the key
/// of a failed attempt, so the same key is safe after each error.
///
/// The services are structs that the views make again, so they use `shared`. A signature holds
/// user input: do not log it.
final class RetryKeys: Sendable {
    /// The content of one write: the contract operation, the workspace and the sent values.
    struct Signature: Hashable, Sendable {
        let operation: String
        let workspaceID: String
        let values: [String: String]
    }

    static let shared = RetryKeys()

    private let keys = Mutex<[Signature: String]>([:])

    /// The same key for the same content, until `finish` or `clear`.
    func key(for signature: Signature) -> String {
        keys.withLock { keys in
            if let key = keys[signature] { return key }
            let key = UUID().uuidString.lowercased()
            keys[signature] = key
            return key
        }
    }

    /// Call after a successful write. An equal write that follows is a new one.
    func finish(_ signature: Signature) {
        keys.withLock { $0[signature] = nil }
    }

    /// Call when the session ends.
    func clear() {
        keys.withLock { $0.removeAll() }
    }
}
