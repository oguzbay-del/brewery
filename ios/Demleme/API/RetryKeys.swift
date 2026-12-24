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

    /// Runs `write` with the key of `signature`. The key stays after an error that a retry can
    /// repair. It goes after a success and after a final refusal. A write that the server
    /// already committed is a success: the caller reads the data again.
    func send(
        _ signature: Signature,
        write: @Sendable (_ idempotencyKey: String) async throws -> Void
    ) async throws {
        do {
            try await write(key(for: signature))
        } catch {
            if APIError.isAlreadySaved(error) {
                finish(signature)
                return
            }
            if APIError.isFinalRefusal(error) { finish(signature) }
            throw error
        }
        finish(signature)
    }

    /// As `send`, for a write that gives back a record. A write that the server already
    /// committed has no answer to read: it stays an error and keeps the key, so an equal write
    /// cannot make a second record.
    func perform<Value: Sendable>(
        _ signature: Signature,
        write: @Sendable (_ idempotencyKey: String) async throws -> Value
    ) async throws -> Value {
        do {
            let value = try await write(key(for: signature))
            finish(signature)
            return value
        } catch {
            if !APIError.isAlreadySaved(error), APIError.isFinalRefusal(error) { finish(signature) }
            throw error
        }
    }

    /// Call when a new form of `operation` opens: an equal write from it is a new one.
    func forget(operation: String) {
        keys.withLock { keys in
            keys = keys.filter { $0.key.operation != operation }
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

extension RetryKeys.Signature {
    /// The content of one write as the server sees it: the ids of the path and the whole request
    /// body, with its times.
    init(operation: String, workspaceID: String, ids: [String: String] = [:], body: some Encodable) throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        var values = ids
        values["body"] = try encoder.encode(body).base64EncodedString()
        self.init(operation: operation, workspaceID: workspaceID, values: values)
    }
}
