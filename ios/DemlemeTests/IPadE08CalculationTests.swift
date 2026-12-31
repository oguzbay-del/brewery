@testable import Demleme
import Foundation
import HTTPTypes
import Testing

struct IPadE08CalculationTests {
    private let record = """
    {"settings":{"ibu_equation":"rager","hop_type_adj":false,"hop_leaf_adj_pct":0,"mash_fg_adj_temp_c":null,\
    "unit_system":"us"},"updated_at":null,"version":4}
    """

    private func service(_ transport: QueuedTransport) -> LiveCalculationSettingsService {
        LiveCalculationSettingsService(api: transport.api, workspace: WorkspaceResolver(api: transport.api))
    }

    @Test("Only the calculation keys are in the form; a null value is empty")
    func load() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: record)])
        let settings = try await service(transport).settings()

        #expect(settings.version == 4)
        let expected: [String: RecordValue] = [
            "ibu_equation": .text("rager"), "hop_type_adj": .flag(false), "hop_leaf_adj_pct": .number(0),
        ]
        #expect(settings.values == expected)
        #expect(await transport.requests.last?.path == "/v1/workspaces/ws-1/settings")
        let fields = settings.fields(CalculationSettings.bitternessKeys + CalculationSettings.mashKeys)
        #expect(fields.count == 11)
        #expect(fields[0].text == "rager")
        #expect(fields[1].text == "false")
        #expect(fields[7].text.isEmpty)
        #expect(fields.allSatisfy { $0.value != nil })
    }

    @Test("A choice becomes a boolean, and the default becomes null")
    func patch() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: record), .init(body: record)])
        let live = service(transport)
        let settings = try await live.settings()
        var draft = RecordDraft(settings.fields(CalculationSettings.bitternessKeys))
        draft.fields[0].text = ""
        draft.fields[1].text = "true"
        let changes = try #require(draft.changes)
        try await live.update(CalculationSettings.patch(changes), version: settings.version)

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "PATCH")
        #expect(sent.path == "/v1/workspaces/ws-1/settings")
        #expect(sent.ifMatch == #""4""#)
        #expect(sent.body == #"{"hop_type_adj":true,"ibu_equation":null}"#)
    }
}
