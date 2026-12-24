import Foundation
import Security
import Synchronization

/// Stores the bearer token of the signed-in iOS session.
public protocol SessionTokenStore: Sendable {
    /// The saved token, or `nil` when the app is signed out.
    func token() -> String?
    /// Saves the token of a successful sign-in.
    func save(_ token: String)
    /// Removes the token. The next request is unauthenticated.
    func clear()
    /// Removes the token only when it is still `expected`. A late 401 for a request that sent
    /// an old token must not remove the token of a newer sign-in. Returns `true` when it
    /// removed the token.
    @discardableResult
    func clear(ifToken expected: String) -> Bool
}

public extension SessionTokenStore {
    @discardableResult
    func clear(ifToken expected: String) -> Bool {
        guard token() == expected else { return false }
        clear()
        return true
    }
}

/// Keychain-backed store. The token is device-only and does not sync to iCloud.
public struct KeychainSessionTokenStore: SessionTokenStore {
    /// The store used outside tests.
    public static let shared = KeychainSessionTokenStore()

    /// One lock for all values: a `save` between the read and the delete of
    /// `clear(ifToken:)` must not be lost.
    private static let lock = NSLock()

    private let service: String
    private let account: String

    public init(
        service: String = "app.demleme.session",
        account: String = "session-token"
    ) {
        self.service = service
        self.account = account
    }

    public func token() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess, let data = item as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    public func save(_ token: String) {
        Self.lock.withLock { write(token) }
    }

    public func clear() {
        Self.lock.withLock { delete() }
    }

    @discardableResult
    public func clear(ifToken expected: String) -> Bool {
        Self.lock.withLock {
            guard token() == expected else { return false }
            delete()
            return true
        }
    }

    private func write(_ token: String) {
        let data = Data(token.utf8)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        let attributes: [String: Any] = [kSecValueData as String: data]
        let updateStatus = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if updateStatus == errSecItemNotFound {
            var addQuery = query
            addQuery[kSecValueData as String] = data
            addQuery[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            _ = SecItemAdd(addQuery as CFDictionary, nil)
        }
    }

    private func delete() {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        _ = SecItemDelete(query as CFDictionary)
    }
}

/// In-memory store for tests.
public final class InMemorySessionTokenStore: SessionTokenStore, @unchecked Sendable {
    private let stored = Mutex<String?>(nil)

    public init(token: String? = nil) {
        stored.withLock { $0 = token }
    }

    public func token() -> String? {
        stored.withLock { $0 }
    }

    public func save(_ token: String) {
        stored.withLock { $0 = token }
    }

    public func clear() {
        stored.withLock { $0 = nil }
    }

    @discardableResult
    public func clear(ifToken expected: String) -> Bool {
        stored.withLock { value in
            guard value == expected else { return false }
            value = nil
            return true
        }
    }
}
