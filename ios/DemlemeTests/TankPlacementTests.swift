@testable import Demleme
import Foundation
import HTTPTypes
import Testing

private let workspaceID = DailyTransport.workspaceID
private let vesselID = "0192f1c0-7a3b-7000-8000-000000000101"
private let targetID = "0192f1c0-7a3b-7000-8000-000000000102"
private let batchID = "0192f1c0-7a3b-7000-8000-000000000103"
private let keyHeader = HTTPField.Name("Idempotency-Key")!
/// 2026-12-24T10:00:00Z.
private let time = Date(timeIntervalSince1970: 1_798_106_400)

private func session(permissions: String = #""batch.record""#) -> String {
    """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
    "workspaces":[{"id":"\(workspaceID)","mode":"business","name":"Brewery",\
    "region":"us","status":"active","permissions":[\(permissions)],"shares":[],"landing_screen":null}]}
    """
}

private let modules = #"{"modules":[{"id":"production","enabled":true,"read_only":false}]}"#
private let emptyTour = """
{"date":"2026-12-25","items":[{"vessel_id":"\(vesselID)","vessel_name":"FV-1","status":"empty","alerts":[]}]}
"""
private let fullTour = """
{"date":"2026-12-25","items":[{"vessel_id":"\(vesselID)","vessel_name":"FV-1","status":"fermenting",\
"batch_id":"0192f1c0-7a3b-7000-8000-000000000999","alerts":[]}]}
"""
private let placed = """
{"occupancy_id":"0192f1c0-7a3b-7000-8000-000000000201","vessel_id":"\(vesselID)","batch_id":"\(batchID)",\
"volume_l":25.5,"occurred_at":"2026-12-24T10:00:00Z"}
"""
private let transferred = """
{"transfer_id":"0192f1c0-7a3b-7000-8000-000000000202",\
"source":{"vessel_id":"\(vesselID)","remaining_volume_l":0},\
"target":{"vessel_id":"\(targetID)","volume_l":30,"batch_ids":["\(batchID)"]}}
"""
private let vessels = """
{"items":[{"id":"\(vesselID)","version":1,"name":"FV-1","created_at":"2026-12-24T10:00:00Z",\
"updated_at":"2026-12-24T10:00:00Z"},{"id":"\(targetID)","version":1,"name":"FV-2",\
"created_at":"2026-12-24T10:00:00Z","updated_at":"2026-12-24T10:00:00Z"}],"next_cursor":null}
"""

private func refusal(_ code: String) -> String {
    #"{"code":"conflict","status":409,"errors":[{"field":"vessel_id","code":"\#(code)"}]}"#
}

private func makeTransport(permissions: String = #""batch.record""#) -> DailyTransport {
    DailyTransport([
        "me_session_get": (200, session(permissions: permissions)),
        "meta_modules_get": (200, modules),
        "tank_tour_get": (200, emptyTour),
        "vessels_list": (200, vessels),
    ])
}

struct TankPlacementServiceTests {
    private func makeService(_ transport: DailyTransport) -> LiveTankPlacementService {
        let services = DailyTransport.services(transport)
        return LiveTankPlacementService(api: services.api, workspace: services.workspace, retryKeys: RetryKeys())
    }

    private let request = TankPlacementRequest(
        vesselID: vesselID, batchID: batchID, volumeL: 25.5, occurredAt: time
    )

    @Test func readsTheTourOfTheNextDay() {
        let utc = TimeZone(identifier: "UTC")!
        #expect(LiveTankPlacementService.tourDate(now: time, timeZone: utc) == "2026-12-25")
    }

    @Test func placesTheBatchWithTheSameKeyAfterALostAnswer() async throws {
        let transport = makeTransport()
        let service = makeService(transport)
        await transport.answer("vessels_place", status: 500, json: "{}")
        await #expect(throws: TankWriteFailure.self) { try await service.place(request) }
        await transport.answer("vessels_place", status: 201, json: placed)
        try await service.place(request)

        let sent = await transport.requests("vessels_place")
        #expect(sent.count == 2)
        #expect(sent.first?.path == "/v1/workspaces/\(workspaceID)/vessels/\(vesselID)/placements")
        #expect(sent.first?.headers[keyHeader] == sent.last?.headers[keyHeader])
        #expect(sent.first?.body == sent.last?.body)
        #expect(sent.first?.body.contains(#""batch_id":"\#(batchID)""#) == true)
        #expect(sent.first?.body.contains(#""volume_l":25.5"#) == true)
        #expect(sent.first?.body.contains(#""occurred_at":"2026-12-24T10:00:00.000Z""#) == true)
    }

    @Test func needsThePermission() async {
        let allowed = await makeService(makeTransport()).canPlace()
        let refused = await makeService(makeTransport(permissions: #""recipe.view""#)).canPlace()
        #expect(allowed)
        #expect(!refused)
    }

    @Test @MainActor func aRefusalShowsItsCodeAndReadsTheTanksAgain() async {
        let transport = makeTransport()
        await transport.answer("vessels_place", status: 409, json: refusal("vessel_occupied"))
        let store = TankPlacementStore(service: makeService(transport), batchID: batchID)
        await store.load()
        await store.place(vesselID: vesselID, volumeL: 25.5, occurredAt: time)

        #expect(store.notice?.codes == ["vessel_occupied"])
        #expect(store.notice?.status == 409)
        let reads = await transport.requests("tank_tour_get")
        #expect(reads.count == 2)
    }

    @Test @MainActor func aPlacedBatchNamesTheTank() async {
        let transport = makeTransport()
        await transport.answer("vessels_place", status: 201, json: placed)
        let store = TankPlacementStore(service: makeService(transport), batchID: batchID)
        await store.load()
        await store.place(vesselID: vesselID, volumeL: 25.5, occurredAt: time)
        #expect(store.phase == .placed("FV-1"))
    }

    @Test @MainActor func aFullTankIsNotOffered() async {
        let transport = makeTransport()
        await transport.answer("tank_tour_get", json: fullTour)
        let store = TankPlacementStore(service: makeService(transport), batchID: batchID)
        await store.load()
        #expect(store.phase == .ready([]))
    }
}

struct TankMergeTests {
    private func makeService(_ transport: DailyTransport) -> LiveIPadE39VesselMoveService {
        let services = DailyTransport.services(transport)
        return LiveIPadE39VesselMoveService(api: services.api, workspace: services.workspace, retryKeys: RetryKeys())
    }

    @Test @MainActor func sendsAMergeIntoTheOccupiedTank() async {
        let transport = makeTransport()
        await transport.answer("vessels_transfer", status: 201, json: transferred)
        let store = IPadE39VesselMoveStore(service: makeService(transport), now: { time })
        await store.load()
        await store.transfer(from: vesselID, to: targetID, amountL: 10, kind: .merge)

        let sent = await transport.requests("vessels_transfer")
        #expect(sent.first?.path == "/v1/workspaces/\(workspaceID)/vessels/\(vesselID)/transfers")
        #expect(sent.first?.body.contains(#""kind":"merge""#) == true)
        #expect(sent.first?.body.contains(#""target_vessel_id":"\#(targetID)""#) == true)
        #expect(store.vessels.map(\.name) == ["FV-1", "FV-2"])
    }

    @Test @MainActor func aRetryAfterALostAnswerSendsTheSameRequest() async {
        let transport = makeTransport()
        await transport.answer("vessels_transfer", status: 500, json: "{}")
        let store = IPadE39VesselMoveStore(service: makeService(transport))
        await store.load()
        await store.transfer(from: vesselID, to: targetID, amountL: 10, kind: .merge)
        #expect(store.notice?.isFinal == false)
        await store.transfer(from: vesselID, to: targetID, amountL: 10, kind: .merge, repeating: .retry)

        let sent = await transport.requests("vessels_transfer")
        #expect(sent.count == 2)
        #expect(sent.first?.headers[keyHeader] == sent.last?.headers[keyHeader])
        #expect(sent.first?.body == sent.last?.body)
    }

    @Test @MainActor func aDifferentRefusedMergeKeepsTheKeyOfTheUnansweredOne() async throws {
        let transport = makeTransport()
        let store = IPadE39VesselMoveStore(service: makeService(transport))
        await store.load()
        await transport.answer("vessels_transfer", status: 500, json: "{}")
        await store.transfer(from: vesselID, to: targetID, amountL: 10, kind: .merge)
        await transport.answer("vessels_transfer", status: 409, json: refusal("recipe_version_mismatch"))
        await store.transfer(from: vesselID, to: targetID, amountL: 12, kind: .merge)
        await transport.answer("vessels_transfer", status: 201, json: transferred)
        await store.transfer(from: vesselID, to: targetID, amountL: 10, kind: .merge, repeating: .retry)

        let sent = await transport.requests("vessels_transfer")
        try #require(sent.count == 3)
        #expect(sent[0].headers[keyHeader] == sent[2].headers[keyHeader])
        #expect(sent[0].body == sent[2].body)
        #expect(sent[1].headers[keyHeader] != sent[0].headers[keyHeader])
    }

    @Test @MainActor func anEqualMergeAfterALostAnswerAsksAndCanBeANewMovement() async throws {
        let transport = makeTransport()
        var second = 0.0
        let store = IPadE39VesselMoveStore(service: makeService(transport), now: {
            second += 1
            return time.addingTimeInterval(second)
        })
        await store.load()
        await transport.answer("vessels_transfer", status: 500, json: "{}")
        await store.transfer(from: vesselID, to: targetID, amountL: 10, kind: .merge)
        await transport.answer("vessels_transfer", status: 201, json: transferred)
        await store.transfer(from: vesselID, to: targetID, amountL: 10, kind: .merge)

        let asked = try #require(store.repeatQuestion)
        #expect(asked.amountL == 10)
        let first = await transport.requests("vessels_transfer")
        #expect(first.count == 1)

        await store.transfer(from: vesselID, to: targetID, amountL: 10, kind: .merge, repeating: .newMovement)

        let sent = await transport.requests("vessels_transfer")
        try #require(sent.count == 2)
        #expect(sent[0].headers[keyHeader] != sent[1].headers[keyHeader])
        #expect(sent[0].body != sent[1].body)
        #expect(store.repeatQuestion == nil)
    }

    @Test @MainActor func aRefusedMergeKeepsTheFormAndReadsTheTanksAgain() async {
        let transport = makeTransport()
        await transport.answer("vessels_transfer", status: 409, json: refusal("recipe_version_mismatch"))
        let store = IPadE39VesselMoveStore(service: makeService(transport))
        await store.load()
        await store.transfer(from: vesselID, to: targetID, amountL: 10, kind: .merge)

        #expect(store.notice?.codes == ["recipe_version_mismatch"])
        #expect(store.vessels.count == 2)
        let reads = await transport.requests("vessels_list")
        #expect(reads.count == 2)
    }

    @Test @MainActor func aMemberWithoutThePermissionSendsNothing() async {
        let transport = makeTransport(permissions: #""recipe.view""#)
        let store = IPadE39VesselMoveStore(service: makeService(transport))
        await store.load()
        await store.transfer(from: vesselID, to: targetID, amountL: 10, kind: .merge)
        let sent = await transport.requests("vessels_transfer")
        #expect(sent.isEmpty)
    }

    @Test func knownCodesHaveACatalogText() {
        let failure = TankWriteFailure(status: 409, codes: ["vessel_occupied"], isFinal: true)
        for locale in [KatalogLocale.tr, .en] {
            #expect(failure.message(prefix: "tank_place.error_code.", fallback: "-", locale: locale) != "-")
            #expect(failure.message(prefix: "e39.error_code.", fallback: "-", locale: locale) != "-")
        }
    }
}
