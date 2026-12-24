import Foundation

/// The id of the signed-in user, kept on the device. The brew day needs it without a
/// connection, so that the waiting writes of one user are not sent as another user.
protocol SignedInUserStore: Sendable {
    func userID() -> String?
    /// `nil` forgets the id. Ids are kept in lower case.
    func save(_ userID: String?)
}

struct DeviceSignedInUser: SignedInUserStore {
    private static let key = "app.demleme.user-id"

    func userID() -> String? {
        UserDefaults.standard.string(forKey: Self.key)
    }

    func save(_ userID: String?) {
        UserDefaults.standard.set(userID?.lowercased(), forKey: Self.key)
    }
}
