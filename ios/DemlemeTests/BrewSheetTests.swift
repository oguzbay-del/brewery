@testable import Demleme
import Foundation
import Testing

struct BrewSheetTests {
    private static let batch = """
    {"id":"b1","code":"B-0012","name":"Citra Pale Ale","recipe_id":"r1","recipe_version_id":"v1",\
    "recipe_version_number":3,"stage":"planned","planned_date":"2026-10-31","target_volume_l":23,\
    "created_at":"2026-10-30T08:00:00Z","updated_at":"2026-10-30T08:00:00Z","version":1}
    """
    private static let steps = """
    {"items":[\
    {"id":"s0","batch_id":"b1","position":0,"kind":"prepare","name":"Prepare equipment","status":"pending",\
    "version":1},\
    {"id":"s1","batch_id":"b1","position":1,"kind":"mash_step","name":"Mash step 1: 66 C","status":"pending",\
    "version":1},\
    {"id":"s2","batch_id":"b1","position":2,"kind":"boil","name":"Boil","status":"pending","version":1},\
    {"id":"s3","batch_id":"b1","position":3,"kind":"ferment","name":"Fermentation","status":"pending","version":1}]}
    """
    private static let version = """
    {"id":"v1","number":3,"batch_volume_l":23,"boil_time_min":60,\
    "mash_snapshot":{"steps":[{"kind":"infusion","temp_c":66,"time_min":60}]},\
    "calc_summary":{"pre_boil_sg":1.045,"water":{"sparge_l":19}},\
    "hops":[{"name":"Cascade","amount_kg":0.03,"usage":"boil","time_min":10},\
    {"name":"Magnum","amount_kg":0.019,"usage":"boil","time_min":60},\
    {"name":"Citra","amount_kg":0.05,"usage":"dry_hop"}]}
    """

    private func content(_ transport: DailyTransport) async throws -> BrewSheetContent {
        let services = DailyTransport.services(transport)
        return try await LiveBrewSheetService(api: services.api, workspace: services.workspace)
            .content(batchID: "b1", preparedAt: Date(timeIntervalSince1970: 1_700_000_000))
    }

    private func transport() -> DailyTransport {
        DailyTransport([
            "batch_get": (200, Self.batch),
            "batchstep_list": (200, Self.steps),
            "batch_summary": (200, "{\"plan\":{\"og_sg\":1.052,\"ibu\":38}}"),
            "recipe_version_get": (200, Self.version),
        ])
    }

    @Test("The sheet has the brew day steps and the additions in the order of the boil")
    func rows() async throws {
        let sheet = try await content(transport())

        #expect(sheet.title == "Citra Pale Ale · B-0012")
        #expect(sheet.rows.compactMap(\.number) == [1, 2, 3])
        #expect(sheet.rows.filter { $0.number == nil }.map(\.name).suffix(2) == ["Magnum", "Cascade"])
        #expect(!sheet.rows.contains { $0.name == "Citra" })
        #expect(sheet.measures.count == 5)
        #expect(sheet.link == "gristora://paper/b1")
    }

    private func rows(steps: [BrewDayStep], version: [String: Any]) -> [BrewSheetContent.Row] {
        let source = BrewSheetSource(batch: [:], steps: steps, summary: [:], version: version)
        return BrewSheetBuilder(source: source, locale: .en).content(batchID: "b1", preparedAt: Date()).rows
    }

    private func steps(_ json: String) async throws -> [BrewDayStep] {
        let services = DailyTransport.services(DailyTransport(["batchstep_list": (200, json)]))
        return try await LivePaperTransferService(api: services.api, workspace: services.workspace)
            .steps(batchID: "b1")
    }

    @Test("The salts and acids are below the step of their stage")
    func waterAdditions() async throws {
        let version: [String: Any] = [
            "calc_summary": ["water": ["sparge_l": 19]],
            "water_additions": [
                ["agent": "gypsum", "amount_kg": 0.004, "stage": "mash"],
                ["agent": "lactic_acid", "amount_kg": 0.002, "stage": "sparge", "concentration_pct": 88],
                ["agent": "new_salt", "amount_kg": 0.001, "stage": "boil"],
            ],
        ]
        let result = rows(steps: try await steps(Self.steps), version: version)

        let lactic = UiText.text("brew_sheet.lactic_acid", locale: .en)
        let expected = [
            UiText.text("e12.salt.gypsum", locale: .en),
            UiText.text("brew_sheet.sparge", locale: .en),
            lactic,
            "new salt",
        ]
        #expect(result.filter { $0.number == nil }.map(\.name) == expected)
        #expect(result.first { $0.name == lactic }?.plan == "2 g · 88 %")
        #expect(result.last { $0.number != nil }?.number == 3)
    }

    @Test("A recipe without a mash step keeps its additions, and a hop extract shows milliliters")
    func extractRecipe() async throws {
        let json = """
        {"items":[\
        {"id":"s0","batch_id":"b1","position":0,"kind":"prepare","name":"Prepare equipment","status":"pending",\
        "version":1},\
        {"id":"s1","batch_id":"b1","position":1,"kind":"boil","name":"Boil","status":"pending","version":1}]}
        """
        let version: [String: Any] = [
            "miscs": [["name": "Enzyme", "amount": 0.005, "usage": "mash"]],
            "hops": [["name": "CO2 hop", "amount_kg": 0.003, "usage": "boil", "form": "co2_extract"]],
        ]
        let result = rows(steps: try await steps(json), version: version)

        #expect(result.map(\.number) == [1, nil, 2, nil])
        #expect(result[1].plan == "5 g")
        #expect(result[3].plan == "3 mL")
    }

    @Test("The PDF has at least one page")
    func pdf() async throws {
        let sheet = try await content(transport())

        let data = BrewSheetPDF(content: sheet, pageSize: BrewSheetPDF.a4).data()

        #expect(data.starts(with: Data("%PDF".utf8)))
        #expect(BrewSheetPDF.code(sheet.link) != nil)
    }

    @Test("US units give Letter paper, other regions give A4")
    func paper() {
        #expect(BrewSheetPDF.pageSize(locale: Locale(identifier: "en_US")) == BrewSheetPDF.letter)
        #expect(BrewSheetPDF.pageSize(locale: Locale(identifier: "tr_TR")) == BrewSheetPDF.a4)
    }

    @Test("A refused read is an error, not an empty sheet")
    func refused() async {
        let transport = transport()
        await transport.answer("batch_get", status: 403, json: "{}")

        await #expect(throws: (any Error).self) { try await content(transport) }
    }
}
