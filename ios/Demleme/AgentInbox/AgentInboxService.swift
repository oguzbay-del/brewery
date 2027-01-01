import Foundation

/// One recipe or batch that an agent of the user wrote to in the last 30 days.
struct AgentRecord: Decodable, Equatable, Identifiable, Sendable {
    let kind: String
    let recordId: String
    let title: String
    let writeCount: Int
    let lastWriteAt: String
    /// The client chose this name; the server did not verify it.
    let clientName: String?

    /// A recipe and a batch can be in the list one time for each kind.
    var id: String { "\(kind)-\(recordId)" }

    var isDraftRecipe: Bool { kind == "draft_recipe" }

    /// The record behind the row.
    var target: SearchRecordTarget {
        isDraftRecipe ? .recipe(recordId) : .batch(recordId)
    }

    /// What the agent did.
    func work(locale: KatalogLocale = .device) -> String {
        guard !isDraftRecipe else { return UiText.text("agent_records.draft", locale: locale) }
        let key = writeCount == 1 ? "agent_records.measurements_one" : "agent_records.measurements_other"
        return UiText.text(key, ["count": String(writeCount)], locale: locale)
    }

    /// Which client did it.
    func source(locale: KatalogLocale = .device) -> String {
        let client = clientName?.nonEmpty ?? UiText.text("agent_records.unknown_client", locale: locale)
        return UiText.text("agent_records.from", ["client": client], locale: locale)
    }
}

protocol AgentInboxService: Sendable {
    func records() async throws -> [AgentRecord]
}

/// `agent_record_list`. A member gets only the records of their own agents.
struct LiveAgentInboxService: AgentInboxService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func records() async throws -> [AgentRecord] {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let api = api
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.agent_record_list(
                .init(path: .init(workspace_id: workspaceID), query: .init(limit: 50))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(Page.self, from: data).items
    }

    private struct Page: Decodable {
        let items: [AgentRecord]
    }
}
