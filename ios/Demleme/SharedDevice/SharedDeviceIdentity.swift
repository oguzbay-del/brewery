import Foundation
import Security

/// What makes this iPad a shared device (ADR-0009 rule 7): its id on the server and the random
/// key that it made itself. The server keeps only the digest of the key.
struct SharedDeviceIdentity: Codable, Equatable, Sendable {
    let deviceID: String
    /// The workspace that opened the device. A member of more than one workspace works in this
    /// one here.
    let workspaceID: String
    let key: String
    let name: String
    /// Idle lock in minutes. The server sends it again at each user switch.
    var idleTimeoutMin: Int

    /// 32 random bytes as base64url text (43 characters). `nil` when the system gives none.
    static func makeKey() -> String? {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { return nil }
        return Base64URL.encode(Data(bytes))
    }
}

/// The key must not go into a log or a test report.
extension SharedDeviceIdentity: CustomStringConvertible, CustomDebugStringConvertible {
    var description: String { "SharedDeviceIdentity(\(deviceID))" }
    var debugDescription: String { description }
}

protocol SharedDeviceIdentityStore: Sendable {
    func identity() -> SharedDeviceIdentity?
    /// `false` when the device could not keep the identity.
    func save(_ identity: SharedDeviceIdentity) -> Bool
    func clear()
}

/// The Keychain item of the identity. It stays on this device only, as the session token does.
/// It has its own item, so a sign-out does not remove it.
struct KeychainSharedDeviceIdentityStore: SharedDeviceIdentityStore {
    static let shared = KeychainSharedDeviceIdentityStore()

    var item: any SessionTokenStore = KeychainSessionTokenStore(account: "shared-device")

    func identity() -> SharedDeviceIdentity? {
        guard let text = item.token() else { return nil }
        return try? JSONDecoder().decode(SharedDeviceIdentity.self, from: Data(text.utf8))
    }

    func save(_ identity: SharedDeviceIdentity) -> Bool {
        guard let data = try? JSONEncoder().encode(identity),
              let text = String(data: data, encoding: .utf8)
        else { return false }
        item.save(text)
        return self.identity() == identity
    }

    func clear() {
        item.clear()
    }
}
