@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private let waterList = """
{"items":[
 {"id":"w1","name":"Tap","kind":"source","version":4,
  "created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:00:00Z",
  "ph":7.4,"calcium_mg_l":50,"magnesium_mg_l":10,
  "sodium_mg_l":15,"sulfate_mg_l":60,"chloride_mg_l":20,"bicarbonate_mg_l":120},
 {"id":"w2","name":"Pale","kind":"target","version":1,
  "created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:00:00Z",
  "calcium_mg_l":100,"magnesium_mg_l":10,
  "sodium_mg_l":10,"sulfate_mg_l":150,"chloride_mg_l":60,"bicarbonate_mg_l":20}
],"next_cursor":null}
"""

private let savedProfile = """
{"id":"w1","name":"Tap","kind":"source","version":5,
  "created_at":"2026-12-01T10:00:00Z","updated_at":"2026-12-01T10:00:00Z",
 "calcium_mg_l":55,"magnesium_mg_l":12.125}
"""

private let calculation = """
{"water_ph":7.4,"mash":{"calcium_ppm":96.5,"sulfate_ppm":132},
 "mash_stats":{"residual_alkalinity_ppm":-12,"sulfate_chloride_ratio":2.3},"warnings":["chalk_solubility"]}
"""

private let matchAnswer = """
{"mash":[{"salt":"gypsum","amount_g":3.2}],"sparge":[{"salt":"epsom","amount_g":1}],
 "best_fit":{"calcium_ppm":101},"residual_ppm":2.0}
"""

private let typed = [IPadE12ProfileValue(id: "calcium", value: 55)]

struct IPadE12WaterToolServiceTests {
    private func service(_ transport: QueuedTransport) -> LiveIPadE12WaterMashService {
        LiveIPadE12WaterMashService(api: transport.api)
    }

    private func draft(_ profiles: [IPadE12WaterProfile]) -> IPadE12WaterDraft {
        var draft = IPadE12WaterDraft()
        draft.seed(from: profiles)
        draft.mashWater = "15"
        draft.sparge = "10"
        draft.salts[.gypsum] = "3"
        return draft
    }

    private func profiles() async throws -> [IPadE12WaterProfile] {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: waterList)])
        return try await service(transport).waterProfiles()
    }

    @Test func listReadsTheIonsKindAndVersion() async throws {
        let list = try await profiles()
        #expect(list.map(\.kind) == ["source", "target"])
        #expect(list.first?.version == 4)
        #expect(list.first?.ions.count == 6)
    }

    @Test func calculateSendsWaterSaltsAndVolumes() async throws {
        let list = try await profiles()
        let request = try #require(draft(list).calculation(list, locale: Locale(identifier: "en_US")))
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: calculation)])
        let result = try await service(transport).calculate(request)

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "POST")
        #expect(sent.path == "/v1/workspaces/ws-1/tools/water-calculate")
        let body = try sent.json()
        #expect(body["kind"] as? String == "all_grain")
        let water = try #require((body["waters"] as? [[String: Any]])?.first)
        #expect((water["ions"] as? [String: Any])?["calcium_ppm"] as? Double == 50)
        #expect((body["volumes"] as? [String: Any])?["mash_water_l"] as? Double == 15)
        let salt = try #require((body["salts"] as? [[String: Any]])?.first)
        #expect(salt["salt"] as? String == "gypsum")
        #expect(salt["usage"] as? String == "mash")
        #expect(result.waterPh == 7.4)
        #expect(result.stats.map(\.id) == ["residual_alkalinity_ppm", "sulfate_chloride_ratio"])
        #expect(result.warnings == ["chalk_solubility"])
    }

    @Test func matchSendsTheTargetAndReadsTheSalts() async throws {
        let list = try await profiles()
        let request = try #require(draft(list).matchRequest(list, locale: Locale(identifier: "en_US")))
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: matchAnswer)])
        let result = try await service(transport).profileMatch(request)

        let sent = try #require(await transport.requests.last)
        #expect(sent.path == "/v1/workspaces/ws-1/tools/profile-match")
        let body = try sent.json()
        #expect((body["target"] as? [String: Any])?["sulfate_ppm"] as? Double == 150)
        #expect(body["excluded"] as? [String] == ["chalk"])
        #expect(result.mash == [IPadE12ProfileValue(id: "gypsum", value: 3.2)])
        #expect(result.sparge.map(\.id) == ["epsom"])
    }

    @Test func saveSendsAMergePatchWithIfMatch() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(body: savedProfile)])
        let saved = try await service(transport).updateWaterProfile(id: "w1", version: 4, ions: typed)

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "PATCH")
        #expect(sent.path == "/v1/workspaces/ws-1/water-profiles/w1")
        #expect(sent.ifMatch == #""4""#)
        #expect(sent.headers[.contentType]?.hasPrefix("application/merge-patch+json") == true)
        #expect(try sent.json()["calcium_mg_l"] as? Double == 55)
        #expect(saved.version == 5)
    }

    @Test(arguments: [(403, IPadE12WaterAction.denied), (500, .failed)])
    @MainActor
    func saveFailureSetsTheAction(status: Int, action: IPadE12WaterAction) async {
        let transport = QueuedTransport([QueuedTransport.session(), QueuedTransport.problem(status)])
        let store = IPadE12WaterMashStore(service: service(transport))
        _ = await store.save(id: "w1", version: 4, ions: typed)
        #expect(store.action == action)
    }

    /// The transport has no second reply, so the write gets no answer.
    @Test @MainActor func lostAnswerKeepsTheFormForAnotherTry() async {
        let store = IPadE12WaterMashStore(service: service(QueuedTransport([QueuedTransport.session()])))
        _ = await store.save(id: "w1", version: 4, ions: typed)
        #expect(store.action == .failed)
    }

    @Test func aWrongFieldStopsTheRequest() async throws {
        let list = try await profiles()
        var wrong = draft(list)
        wrong.mashWater = "0"
        #expect(wrong.calculation(list) == nil)
        wrong.mashWater = "15"
        wrong.salts[.gypsum] = "x"
        #expect(wrong.calculation(list) == nil)
    }
}

struct IPadE12WaterDraftTests {
    private let english = Locale(identifier: "en_US")

    private func profile(version: Int, calcium: Double, magnesium: Double) -> IPadE12WaterProfile {
        let ions = IPadE12Ion.allCases.map { ion in
            IPadE12ProfileValue(
                id: ion.rawValue,
                value: ion == .calcium ? calcium : (ion == .magnesium ? magnesium : 10)
            )
        }
        return IPadE12WaterProfile(id: "w1", name: "Tap", version: version, phValue: nil, ions: ions)
    }

    @Test func picklingLimeGoesFromTheMatchToTheCalculation() throws {
        let answer = #"{"mash":[{"salt":"pickling_lime","amount_g":1.5}],"sparge":[],"best_fit":null}"#
        let match = try LiveIPadE12WaterMashService.decodeMatch(Data(answer.utf8))
        let list = [profile(version: 1, calcium: 50, magnesium: 5)]
        var draft = IPadE12WaterDraft()
        draft.seed(from: list)
        draft.apply(match)
        draft.mashWater = "15"
        draft.ph = "7"
        let request = try #require(draft.calculation(list, locale: english))
        let body = try LiveIPadE12WaterMashService.calculateBody(request)
        let data = try JSONEncoder().encode(body)
        let json = try #require(String(bytes: data, encoding: .utf8))
        #expect(json.contains("pickling_lime"))
    }

    @Test func anUnknownSaltRefusesTheAnswer() {
        let answer = #"{"mash":[{"salt":"new_salt","amount_g":1}],"sparge":[]}"#
        #expect(throws: IPadE12WaterMashServiceError.unreadableResponse) {
            _ = try LiveIPadE12WaterMashService.decodeMatch(Data(answer.utf8))
        }
    }

    @Test func theCalculationNeedsAPhAndSendsIt() throws {
        let list = [profile(version: 1, calcium: 50, magnesium: 5)]
        var draft = IPadE12WaterDraft()
        draft.seed(from: list)
        draft.mashWater = "15"
        #expect(draft.calculation(list, locale: english) == nil)
        draft.ph = "7.2"
        #expect(try #require(draft.calculation(list, locale: english)).source.phValue == 7.2)
    }

    @Test func onlyTheChangedIonsAreSaved() throws {
        var draft = IPadE12WaterDraft()
        draft.seed(from: [profile(version: 1, calcium: 50, magnesium: 12.125)])
        #expect(draft.changedIons(locale: english)?.isEmpty == true)
        draft.ions[.calcium] = "55"
        #expect(draft.changedIons(locale: english) == [IPadE12ProfileValue(id: "calcium", value: 55)])
        draft.ions[.calcium] = ""
        #expect(draft.changedIons(locale: english) == nil)
    }

    @Test func aReloadKeepsTheVersionOfTheFields() {
        var draft = IPadE12WaterDraft()
        draft.seed(from: [profile(version: 1, calcium: 50, magnesium: 5)])
        draft.seed(from: [profile(version: 2, calcium: 70, magnesium: 8)])
        #expect(draft.version == 1)
        #expect(draft.ions[.calcium] == IPadE12WaterDraft.fieldText(50))
    }

    @Test func aNewerVersionKeepsTheChangesOfTheUserOnly() {
        var draft = IPadE12WaterDraft()
        draft.seed(from: [profile(version: 1, calcium: 50, magnesium: 5)])
        draft.ions[.calcium] = "55"
        draft.follow(profile(version: 2, calcium: 70, magnesium: 8))
        #expect(draft.version == 2)
        #expect(draft.ions[.calcium] == "55")
        #expect(draft.ions[.magnesium] == IPadE12WaterDraft.fieldText(8))
    }

    @Test func aSavedChangeIsNoLongerAChange() {
        var draft = IPadE12WaterDraft()
        draft.seed(from: [profile(version: 1, calcium: 50, magnesium: 5)])
        draft.ions[.calcium] = "55"
        draft.follow(
            profile(version: 2, calcium: 55, magnesium: 5),
            saved: [IPadE12ProfileValue(id: "calcium", value: 55)]
        )
        #expect(draft.version == 2)
        #expect(draft.changedIons()?.isEmpty == true)
    }
}

struct IPadE12WaterRefusalTests {
    private func service(_ transport: QueuedTransport) -> LiveIPadE12WaterMashService {
        LiveIPadE12WaterMashService(api: transport.api)
    }

    private let request = IPadE12WaterCalcRequest(
        source: IPadE12WaterProfile(id: "w1", name: "Tap", phValue: 7, ions: []),
        mashWaterL: 15,
        spargeL: 0,
        salts: []
    )

    @Test @MainActor func aRefusedFieldIsShownWithItsName() async {
        let refusal = """
        {"code":"validation_failed","status":422,"title":"No",
         "errors":[{"field":"/waters/0/ph","code":"out_of_range"}]}
        """
        let transport = QueuedTransport([QueuedTransport.session(), .init(status: 422, body: refusal)])
        let store = IPadE12WaterMashStore(service: service(transport))
        await store.calculate(request)

        #expect(store.action == .invalid(["/waters/0/ph"]))
        #expect(IPadE12WaterToolView.fieldLabel("/waters/0/ph") == UiText.text("e12.source_ph"))
    }

    @Test @MainActor func aConflictGivesTheCurrentProfile() async {
        let transport = QueuedTransport([
            QueuedTransport.session(), QueuedTransport.problem(412), .init(body: waterList),
        ])
        let store = IPadE12WaterMashStore(service: service(transport))
        let current = await store.save(id: "w1", version: 3, ions: typed)

        #expect(store.action == .conflict)
        #expect(current?.version == 4)
    }

    @Test @MainActor func aMatchClearsTheOldCalculation() async {
        let transport = QueuedTransport([
            QueuedTransport.session(), .init(body: calculation), .init(body: matchAnswer),
        ])
        let store = IPadE12WaterMashStore(service: service(transport))
        await store.calculate(request)
        #expect(store.calculation != nil)
        let source = request.source
        _ = await store.findMatch(IPadE12ProfileMatchRequest(
            source: source, target: source, mashWaterL: 15, spargeL: 0, excludesChalk: true
        ))
        #expect(store.calculation == nil)
        #expect(store.match != nil)
    }
}
