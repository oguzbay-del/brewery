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
