import Foundation

/// A file that the share sheet prints or saves. It has its own temporary directory.
struct ExportFile: Equatable, Sendable {
    let url: URL

    /// Writes `data` as `name`. A path separator in `name` becomes a hyphen.
    static func write(_ data: Data, name: String) throws -> ExportFile {
        let manager = FileManager.default
        let directory = manager.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try manager.createDirectory(at: directory, withIntermediateDirectories: true)
        let url = directory.appendingPathComponent(name.replacingOccurrences(of: "/", with: "-"))
        try data.write(to: url, options: [.atomic, .completeFileProtection])
        return ExportFile(url: url)
    }

    /// Removes the file and its directory.
    func remove() {
        try? FileManager.default.removeItem(at: url.deletingLastPathComponent())
    }
}

/// Reads the bytes of a signed link that the server gave.
protocol FileFetching: Sendable {
    func data(from url: URL) async throws -> Data
}

/// The signature is in the link, so the request does not carry the session token of the app.
struct URLSessionFileFetcher: FileFetching {
    func data(from url: URL) async throws -> Data {
        let (data, response) = try await URLSession.shared.data(from: url)
        guard let status = (response as? HTTPURLResponse)?.statusCode, (200..<300).contains(status) else {
            throw URLError(.badServerResponse)
        }
        return data
    }
}
