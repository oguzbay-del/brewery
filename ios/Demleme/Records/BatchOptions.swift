import Foundation

/// A batch that a form can choose.
struct BatchOption: Decodable, Equatable, Identifiable, Sendable {
    let id: String
    let name: String
    let code: String
    let stage: String

    var title: String { name.isEmpty ? code : "\(name) (\(code))" }

    /// False for a closed batch: the server refuses a new link to it.
    var isOpen: Bool { stage != "completed" && stage != "cancelled" }

    /// False for a batch that has no yeast to harvest.
    var canHarvest: Bool { stage != "planned" && stage != "cancelled" }
}

/// Reads the batches for a picker.
typealias BatchOptionsLoad = @Sendable () async throws -> [BatchOption]

extension BatchOption {
    /// `batch_list`, newest first.
    static func loader(api: APIClient, workspace: WorkspaceResolver) -> BatchOptionsLoad {
        return {
            let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
            return try await RecordPages.all(BatchOption.self) { cursor in
                let output = try await api.client.batch_list(
                    .init(
                        path: .init(workspace_id: workspaceID),
                        query: .init(limit: 200, cursor: cursor, sort: "-id")
                    )
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
        }
    }
}
