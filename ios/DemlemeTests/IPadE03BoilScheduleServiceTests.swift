@testable import Demleme
import Foundation
import OpenAPIRuntime
import Testing

struct IPadE03BoilScheduleServiceTests {
    @Test func boilScheduleOverviewUsesRecipeListOnly() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.overview(.e03)
        #expect(snapshot.sections.count == 1)
        #expect(snapshot.sections[0].title == IPadText.section(.recipes))
        #expect(snapshot.isEmpty)
        let operations = Set(await transport.operations).subtracting(["me_session_get"])
        #expect(operations == ["recipe_list"])
        let paths = await transport.paths
        #expect(paths.contains {
            $0.contains("/recipes") && $0.contains("limit=50")
        })
    }

    @Test func boilScheduleDetailUsesRecipeGetOnly() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.detail(.e03, recordID: "record-1")
        #expect(snapshot.sections.count == 1)
        #expect(snapshot.sections[0].title == IPadText.section(.boilSchedule))
        let record = try #require(snapshot.sections[0].records.first)
        #expect(record.id == "record-1")
        #expect(record.title == "Pale ale")
        #expect(record.fields.contains {
            $0.label == IPadText.fieldLabel("version") && $0.value == "1"
        })
        let operations = Set(await transport.operations).subtracting(["me_session_get"])
        #expect(operations == ["recipe_get"])
        let paths = await transport.paths.filter { $0 != "/v1/me/session" }
        #expect(paths.allSatisfy { $0.contains("/workspaces/0192f1c0-7a3b-7000-8000-00000000000c/") })
        #expect(paths.allSatisfy { $0.contains("/record-1") })
    }
}
