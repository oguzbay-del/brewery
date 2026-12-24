import Foundation

/// Device copy of the brew day: the last snapshot (read only) and the writes that wait for the
/// connection. Only the brew day keeps such data (plan › Veri); other screens keep none.
protocol BrewDayLocalStoring: Sendable {
    func snapshot(batchID: String) -> BrewDaySnapshot?
    func saveSnapshot(_ snapshot: BrewDaySnapshot, batchID: String)
    func pending(batchID: String) -> [BrewDayPendingWrite]
    func savePending(_ writes: [BrewDayPendingWrite], batchID: String)
    func timerState(batchID: String) -> BrewDayTimerState?
    func saveTimerState(_ state: BrewDayTimerState?, batchID: String)
    /// False after the user of this copy signed out or another user signed in. The writes of
    /// the copy are then not sent.
    var isCurrentUser: Bool { get }
}

extension BrewDayLocalStoring {
    var isCurrentUser: Bool { true }
}

/// Keeps the copy in files under Application Support. The files are small JSON documents.
/// The file name holds the user id, so a user does not read the files of another user.
struct FileBrewDayLocalStore: BrewDayLocalStoring {
    let directory: URL
    /// The user who was signed in when this copy was opened.
    let ownerID: String?
    private let users: any SignedInUserStore

    init(directory: URL? = nil, users: any SignedInUserStore = DeviceSignedInUser()) {
        self.users = users
        ownerID = users.userID()
        if let directory {
            self.directory = directory
        } else {
            let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
                ?? FileManager.default.temporaryDirectory
            self.directory = base.appendingPathComponent("brew-day", isDirectory: true)
        }
    }

    var isCurrentUser: Bool { ownerID == nil || ownerID == users.userID() }

    func snapshot(batchID: String) -> BrewDaySnapshot? {
        read(BrewDaySnapshot.self, name: name(batchID, "snapshot"))
    }

    func saveSnapshot(_ snapshot: BrewDaySnapshot, batchID: String) {
        write(snapshot, name: name(batchID, "snapshot"))
    }

    func pending(batchID: String) -> [BrewDayPendingWrite] {
        read([BrewDayPendingWrite].self, name: name(batchID, "pending")) ?? []
    }

    func savePending(_ writes: [BrewDayPendingWrite], batchID: String) {
        let name = name(batchID, "pending")
        if writes.isEmpty {
            try? FileManager.default.removeItem(at: directory.appendingPathComponent(name))
        } else {
            write(writes, name: name)
        }
    }

    func timerState(batchID: String) -> BrewDayTimerState? {
        read(BrewDayTimerState.self, name: name(batchID, "timer"))
    }

    func saveTimerState(_ state: BrewDayTimerState?, batchID: String) {
        let name = name(batchID, "timer")
        if let state {
            write(state, name: name)
        } else {
            try? FileManager.default.removeItem(at: directory.appendingPathComponent(name))
        }
    }

    private func name(_ batchID: String, _ kind: String) -> String {
        let plain = "\(fileName(batchID)).\(kind).json"
        guard let ownerID else { return plain }
        let own = "\(fileName(batchID)).\(fileName(ownerID)).\(kind).json"
        if isCurrentUser { adopt(plain, as: own) }
        return own
    }

    /// A file without a user id (from a build before the id) goes to the current user one time.
    private func adopt(_ old: String, as new: String) {
        let target = directory.appendingPathComponent(new)
        guard !FileManager.default.fileExists(atPath: target.path) else { return }
        try? FileManager.default.moveItem(at: directory.appendingPathComponent(old), to: target)
    }

    /// A batch id is a UUID. Other characters are removed so that the name stays a plain file name.
    private func fileName(_ batchID: String) -> String {
        String(batchID.lowercased().filter { $0.isHexDigit || $0 == "-" })
    }

    private func read<T: Decodable>(_ type: T.Type, name: String) -> T? {
        guard let data = try? Data(contentsOf: directory.appendingPathComponent(name)) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }

    private func write(_ value: some Encodable, name: String) {
        guard let data = try? JSONEncoder().encode(value) else { return }
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let url = directory.appendingPathComponent(name)
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
}
