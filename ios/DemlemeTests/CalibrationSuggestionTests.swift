@testable import Demleme
import Foundation
import Testing

private func session(permissions: String = #""settings.equipment""#) -> QueuedTransport.Reply {
    QueuedTransport.Reply(body: """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"session-1","step_up_at":null},\
    "user":{"contact_email":"a@example.com","display_name":"A","id":"user-1"},\
    "workspaces":[{"id":"ws-1","mode":"home","name":"Brewery","region":"us","status":"active",\
    "permissions":[\(permissions)],"shares":[],"landing_screen":null}]}
    """)
}

private func suggestion(version: Int = 3, current: Double = 72, can: Bool = true) -> QueuedTransport.Reply {
    QueuedTransport.Reply(body: """
    {"equipment_id":"eq-1","equipment_version":\(version),"current_efficiency_pct":\(current),\
    "suggested_efficiency_pct":\(can ? "68.4" : "null"),"batches_used":3,"can_suggest":\(can),\
    "reason":\(can ? "null" : "\"no_consistent_difference\""),"engine_version":"0.1.0"}
    """)
}

private let updated = QueuedTransport.Reply(body: """
{"id":"eq-1","version":4,"created_at":"2026-11-20T10:00:00Z","updated_at":"2026-12-24T10:00:00Z",\
"efficiency_pct":68.4}
""")

@MainActor
private func model(_ transport: QueuedTransport) -> CalibrationSuggestionModel {
    let service = LiveCalibrationSuggestionService(
        api: transport.api,
        workspace: WorkspaceResolver(api: transport.api)
    )
    return CalibrationSuggestionModel(subject: .batch("batch-1"), service: service)
}

private func writes(_ transport: QueuedTransport) async -> [QueuedTransport.Request] {
    await transport.requests.filter { $0.method == "PATCH" }
}

@MainActor
@Suite("Calibration suggestion (E54)")
struct CalibrationSuggestionTests {
    @Test("The values are the server values and nothing is written without a confirmation")
    func showsSuggestionAndWaits() async {
        let transport = QueuedTransport([session(), suggestion()])
        let calibration = model(transport)

        await calibration.load()
        calibration.requestAcceptance()

        #expect(calibration.offer == CalibrationOffer(
            equipmentID: "eq-1", equipmentVersion: 3, currentPct: 72, suggestedPct: 68.4, batchesUsed: 3
        ))
        #expect(calibration.mayEdit)
        #expect(calibration.coordinator.pendingConfirmation != nil)
        let sent = await writes(transport)
        #expect(sent.isEmpty)
        let path = await transport.requests.last?.path
        #expect(path == "/v1/workspaces/ws-1/batches/batch-1/calibration-suggestion")
    }

    @Test("Without a suggestion there is no section")
    func noSuggestionShowsNothing() async {
        let calibration = model(QueuedTransport([session(), suggestion(can: false)]))

        await calibration.load()
        calibration.requestAcceptance()

        #expect(!calibration.isVisible)
        #expect(calibration.coordinator.pendingConfirmation == nil)
    }

    @Test("The confirmed value goes to equipment_update with the version as If-Match")
    func acceptUpdatesEquipment() async throws {
        let transport = QueuedTransport([session(), suggestion(), updated, suggestion(version: 4, can: false)])
        let calibration = model(transport)
        await calibration.load()
        calibration.requestAcceptance()

        await calibration.coordinator.confirm()

        let sent = await writes(transport)
        let write = try #require(sent.first)
        #expect(write.path == "/v1/workspaces/ws-1/equipment/eq-1")
        #expect(write.ifMatch == "\"3\"")
        #expect(try write.json()["efficiency_pct"] as? Double == 68.4)
        #expect(try write.json().count == 1)
        #expect(calibration.notice == .updated)
        #expect(calibration.offer == nil)
    }

    @Test("Without the equipment permission there is no accept action")
    func noPermissionHasNoAction() async {
        let calibration = model(QueuedTransport([session(permissions: ""), suggestion()]))

        await calibration.load()
        calibration.requestAcceptance()

        #expect(calibration.offer != nil)
        #expect(!calibration.mayEdit)
        #expect(calibration.coordinator.pendingConfirmation == nil)
    }

    @Test("A refused write removes the accept action")
    func forbiddenRemovesAction() async {
        let transport = QueuedTransport([session(), suggestion(), QueuedTransport.problem(403)])
        let calibration = model(transport)
        await calibration.load()
        calibration.requestAcceptance()

        await calibration.coordinator.confirm()

        #expect(!calibration.mayEdit)
        #expect(calibration.notice == .noPermission)
    }

    @Test("A changed profile shows the new values and is not accepted again")
    func changedProfileShowsNewValues() async {
        let transport = QueuedTransport([
            session(), suggestion(), QueuedTransport.problem(412), suggestion(version: 5, current: 70),
        ])
        let calibration = model(transport)
        await calibration.load()
        calibration.requestAcceptance()

        await calibration.coordinator.confirm()

        #expect(calibration.notice == .changed)
        #expect(calibration.offer?.equipmentVersion == 5)
        #expect(calibration.offer?.currentPct == 70)
        #expect(calibration.coordinator.pendingConfirmation == nil)
        let sent = await writes(transport)
        #expect(sent.count == 1)
    }

    @Test("A lost answer of a saved write is found by the next read")
    func lostAnswerOfSavedWrite() async {
        let transport = QueuedTransport([
            session(), suggestion(), QueuedTransport.problem(503),
            suggestion(version: 4, current: 68.4, can: false),
        ])
        let calibration = model(transport)
        await calibration.load()
        calibration.requestAcceptance()

        await calibration.coordinator.confirm()

        #expect(calibration.notice == .updated)
        let sent = await writes(transport)
        #expect(sent.count == 1)
    }

    @Test("Offline keeps the values and reports that the change is not confirmed")
    func offlineKeepsValues() async {
        // No further reply: the transport fails as a lost connection does.
        let transport = QueuedTransport([session(), suggestion()])
        let calibration = model(transport)
        await calibration.load()
        calibration.requestAcceptance()

        await calibration.coordinator.confirm()

        #expect(calibration.notice == .notSaved)
        #expect(calibration.offer?.equipmentVersion == 3)
        #expect(calibration.mayEdit)
    }

    @Test("The iPad reads the suggestion of the equipment and accepts it the same way")
    func equipmentSuggestion() async throws {
        let transport = QueuedTransport([session(), suggestion(), updated, suggestion(version: 4, can: false)])
        let service = LiveCalibrationSuggestionService(
            api: transport.api, workspace: WorkspaceResolver(api: transport.api)
        )
        let calibration = CalibrationSuggestionModel(subject: .equipment("eq-1"), service: service)
        await calibration.load()
        let path = await transport.requests.last?.path
        #expect(path == "/v1/workspaces/ws-1/equipment/eq-1/calibration-suggestion")

        calibration.requestAcceptance()
        let before = await writes(transport)
        #expect(before.isEmpty)
        await calibration.coordinator.confirm()

        let sent = await writes(transport)
        let write = try #require(sent.first)
        #expect(write.ifMatch == "\"3\"")
        #expect(try write.json()["efficiency_pct"] as? Double == 68.4)
        #expect(calibration.notice == .updated)
    }

    @Test("A failed read offers a retry; a forbidden read shows nothing")
    func failedRead() async {
        let offline = model(QueuedTransport([session()]))
        await offline.load()
        #expect(offline.loadFailed)
        #expect(offline.offer == nil)

        let forbidden = model(QueuedTransport([session(), QueuedTransport.problem(403)]))
        await forbidden.load()
        #expect(!forbidden.isVisible)
    }
}
