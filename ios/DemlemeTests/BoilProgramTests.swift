@testable import Demleme
import Foundation
import Testing

@MainActor
struct BoilProgramTests {
    private static let version = """
    {"boil_time_min":60,"boil_volume_l":29,"calc_summary":{"ibu":38.2},"hops":[
    {"id":"a","name":"Cascade","usage":"boil","time_min":10,"amount_kg":0.03},
    {"id":"b","name":"Magnum","usage":"boil","time_min":60,"amount_kg":0.019,"alpha_pct":12},
    {"id":"c","name":"Citra","usage":"whirlpool","time_min":20,"whirlpool_temp_c":80}]}
    """

    private func service(_ transport: DailyTransport) -> LiveBoilProgramService {
        let services = DailyTransport.services(transport)
        return LiveBoilProgramService(api: services.api, workspace: services.workspace)
    }

    @Test("The program of a recipe comes from its draft version")
    func recipeProgram() async throws {
        let header = """
        {"id":"r1","name":"Pale ale","draft_version_id":"v2","approved_version_id":"v1"}
        """
        let transport = DailyTransport([
            "recipe_get": (200, header),
            "recipe_version_get": (200, Self.version),
        ])

        let program = try await service(transport).program(.recipe("r1"))

        #expect(program.ibu == 38.2)
        #expect(program.hops(for: "boil").map(\.name) == ["Magnum", "Cascade"])
        #expect(program.hops(for: "whirlpool").map(\.temperatureC) == [80])
    }

    @Test("A recipe without a version gives an empty program")
    func noVersion() async throws {
        let transport = DailyTransport(["recipe_get": (200, #"{"id":"r1","name":"New"}"#)])

        let program = try await service(transport).program(.recipe("r1"))

        #expect(program.hops.isEmpty)
        #expect(await transport.requests("recipe_version_get").isEmpty)
    }

    @Test("A hop row shows the server values")
    func rowText() {
        let hop = BoilHop(
            id: "a", name: "Cascade", usage: "boil", timeMin: nil, amountKg: 0.03, alphaPct: 6, temperatureC: nil
        )
        #expect(BoilProgramView.detail(hop, locale: .en) == "0.03\u{00A0}kg · Alpha 6%")
        #expect(BoilProgramView.text(nil, unit: "min", locale: .en) == "Not available")
    }
}
