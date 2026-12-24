/// The stock and CIP writes of this user that got no clear answer. E07 and the scan screens
/// share `shared`, so an equal write asks first, also after the user left the screen.
@MainActor
final class UnansweredWrites {
    /// A CIP record without an answer, with the store of its `Idempotency-Key`.
    struct Cip {
        let draft: PhoneCipDraft
        let keys: RetryKeys
    }

    static let shared = UnansweredWrites()

    /// The `Idempotency-Key` of each stock write.
    var stock: [StockWrite: String] = [:]
    /// By the id of the vessel or container.
    var cip: [String: Cip] = [:]

    /// Call when the user signs out.
    func clear() {
        stock = [:]
        cip = [:]
    }
}
