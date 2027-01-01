@testable import Demleme
import Foundation
import HTTPTypes
import Testing

struct AgentInboxTests {
    private let answer = """
    {"items":[{"kind":"draft_recipe","record_id":"r-1","title":"House pale","write_count":3,\
    "last_write_at":"2026-12-30T09:00:00Z","client_name":"Claude"},\
    {"kind":"measurements","record_id":"b-1","title":"B-0007","write_count":1,\
    "last_write_at":"2026-12-29T09:00:00Z","client_name":null}]}
    """

    @Test("A row opens the recipe or the batch and names the client")
    func records() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: answer)])
        let service = LiveAgentInboxService(api: transport.api, workspace: WorkspaceResolver(api: transport.api))
        let records = try await service.records()

        #expect(await transport.requests.last?.path.hasPrefix("/v1/workspaces/ws-1/agent-records") == true)
        #expect(records.map(\.target) == [.recipe("r-1"), .batch("b-1")])
        #expect(records.map { $0.work(locale: .en) } == ["Draft recipe", "1 reading"])
        #expect(records.map { $0.source(locale: .en) } == ["Added by Claude", "Added by Connected app"])
    }

    @Test("The home row is hidden while there is nothing to show")
    func homeRow() {
        let record = AgentRecord(
            kind: "measurements", recordId: "b-1", title: "B-1", writeCount: 2,
            lastWriteAt: "2026-12-29T09:00:00Z", clientName: nil
        )
        #expect(AgentInboxLink.count(.loading) == nil)
        #expect(AgentInboxLink.count(.denied) == nil)
        #expect(AgentInboxLink.count(.ready([])) == nil)
        #expect(AgentInboxLink.count(.ready([record])) == "1")
        #expect(AgentInboxLink.count(.failed) == "")
    }
}
