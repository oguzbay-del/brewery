import Foundation
import Testing

@testable import Demleme

private func makeRun(version: Int = 1, status: String = "in_progress") -> ChecklistRun {
    ChecklistRun(
        id: "r1", templateName: "Fill", status: status, subject: nil, version: version,
        instructionTitle: nil, instructionVersionNo: nil,
        steps: [
            ChecklistRunStep(
                id: "s1", kind: "number", prompt: "pH", required: true, minValue: nil, maxValue: nil, options: []
            ),
        ]
    )
}

private final class FakeFillService: ChecklistFillService, @unchecked Sendable {
    var current = makeRun()
    var answerError: APIError?
    var versions: [Int] = []
    var sent: [ChecklistAnswerValue] = []

    func work() async throws -> ChecklistWork { ChecklistWork() }
    func run(id _: String) async throws -> ChecklistRun { current }
    func start(taskID _: String?, templateID _: String?, subject _: String) async throws -> String { "r2" }

    func answer(runID _: String, version: Int, answers: [ChecklistAnswerValue]) async throws -> ChecklistRun {
        versions.append(version)
        sent = answers
        if let answerError { throw answerError }
        return current
    }

    func addPhoto(_: Data, runID _: String) async throws -> String { "a1" }

    func finish(runID _: String, version: Int, complete _: Bool) async throws -> ChecklistRun {
        versions.append(version)
        return current
    }

    func cancelTask(id _: String, version _: Int) async throws {}
    func raiseEvent(type _: String, subject _: String) async throws {}
}

@MainActor
struct ChecklistFillTests {
    @Test("A role that only reads fills no list")
    func fillNeedsWorkRight() {
        #expect(!ChecklistPermission.canFill(["checklists.view", "stock.view", "reports.export"]))
        #expect(ChecklistPermission.canFill(["checklists.view", "batch.record"]))
        #expect(!ChecklistPermission.canFill(["batch.record"]))
    }

    @Test("A 412 reads the checklist again and keeps the typed value")
    func staleAnswerReadsAgain() async throws {
        let service = FakeFillService()
        let store = ChecklistRunStore(service: service, runID: "r1")
        await store.load()
        let step = try #require(makeRun().steps.first)
        var draft = store.draft(step)
        draft.text = "5.2"
        store.set(draft, for: step)
        service.current = makeRun(version: 2)
        service.answerError = .unexpected(status: 412)
        await store.save()
        #expect(store.draft(step).text == "5.2")
        #expect(store.failure == .conflict)
        service.answerError = nil
        await store.save()
        #expect(service.versions == [1, 2])
        #expect(service.sent.first?.number == 5.2)
    }

    @Test("A photo that is not taken gives the reason")
    func unreadablePhotoGivesReason() async throws {
        let store = ChecklistRunStore(service: FakeFillService(), runID: "r1")
        await store.load()
        let step = try #require(makeRun().steps.first)
        await store.addPhoto(nil, to: step)
        #expect(store.photoNote?.stepID == step.id)
    }

    @Test("Text that is not a number is not sent")
    func unreadableNumberBlocksSave() async throws {
        let service = FakeFillService()
        let store = ChecklistRunStore(service: service, runID: "r1")
        await store.load()
        let step = try #require(makeRun().steps.first)
        var draft = store.draft(step)
        draft.text = "abc"
        store.set(draft, for: step)
        #expect(!store.isReadable)
        await store.save()
        #expect(service.versions.isEmpty)
    }
}
