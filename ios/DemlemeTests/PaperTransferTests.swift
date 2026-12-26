@testable import Demleme
import Foundation
import HTTPTypes
import Synchronization
import Testing

private final class RecordingUploader: DocumentUploading {
    private let stored = Mutex<[URL]>([])

    var urls: [URL] { stored.withLock { $0 } }

    func put(_: Data, to url: URL, headers _: [String: String]) async throws {
        stored.withLock { $0.append(url) }
    }
}

@MainActor
struct PaperTransferTests {
    private static let step = """
    {"id":"s1","batch_id":"b1","position":1,"kind":"boil","name":"Boil","status":"running","version":3}
    """
    private static let saved = """
    {"id":"s1","batch_id":"b1","position":1,"kind":"boil","name":"Boil","status":"done","version":4}
    """

    private func store(_ transport: DailyTransport) -> PaperTransferStore {
        let services = DailyTransport.services(transport)
        return PaperTransferStore(
            service: LivePaperTransferService(api: services.api, workspace: services.workspace),
            batchID: "b1",
            now: { Date(timeIntervalSince1970: 1_700_000_000) }
        )
    }

    private func transport(update: (status: Int, json: String)) -> DailyTransport {
        DailyTransport([
            "batchstep_list": (200, "{\"items\":[\(Self.step)]}"),
            "batchstep_update": update,
        ])
    }

    @Test("A save sends the paper values with If-Match")
    func save() async throws {
        let transport = transport(update: (200, Self.saved))
        let model = store(transport)
        await model.reload()
        guard case let .ready(steps) = model.load, let step = steps.first else {
            Issue.record("not ready")
            return
        }
        model.edits[step.id]?.status = .done
        model.edits[step.id]?.hasEnd = true

        await model.save(step)

        let request = try #require(await transport.requests("batchstep_update").first)
        #expect(request.headers[.ifMatch] == "\"3\"")
        #expect(request.body.contains("\"input_source\":\"paper\""))
        #expect(request.body.contains("actual_end_at"))
        #expect(!request.body.contains("actual_start_at"))
        #expect(model.notice == nil)
    }

    @Test("A completed batch asks for a reason and the next save sends it")
    func reason() async throws {
        let transport = transport(update: (422, "{\"code\":\"validation_failed\"}"))
        let model = store(transport)
        await model.reload()
        guard case let .ready(steps) = model.load, let step = steps.first else {
            Issue.record("not ready")
            return
        }

        await model.save(step)
        #expect(model.notice == .reasonRequired)
        #expect(model.needsReason)

        model.reason = " Wrong time "
        await model.save(step)

        let requests = await transport.requests("batchstep_update")
        #expect(requests.count == 2)
        #expect(requests.first?.body.contains("reason") == false)
        #expect(requests.last?.body.contains("\"reason\":\"Wrong time\"") == true)
    }

    @Test("An end before the start sends nothing")
    func invalidRange() async {
        let transport = transport(update: (200, Self.saved))
        let model = store(transport)
        await model.reload()
        guard case let .ready(steps) = model.load, let step = steps.first else {
            Issue.record("not ready")
            return
        }
        model.edits[step.id]?.hasStart = true
        model.edits[step.id]?.hasEnd = true
        model.edits[step.id]?.end = Date(timeIntervalSince1970: 0)

        await model.save(step)

        #expect(model.notice == .invalidRange)
        #expect(await transport.requests("batchstep_update").isEmpty)
    }

    @Test("A changed step shows the stale notice and reads the steps again")
    func stale() async {
        let transport = transport(update: (412, "{}"))
        let model = store(transport)
        await model.reload()
        guard case let .ready(steps) = model.load, let step = steps.first else {
            Issue.record("not ready")
            return
        }

        await model.complete(step)

        #expect(model.notice == .stale)
        #expect(await transport.requests("batchstep_list").count == 2)
    }

    @Test("A stale step keeps the unsaved rows of the other steps")
    func staleKeepsOtherRows() async {
        let other = Self.step.replacingOccurrences(of: "\"s1\"", with: "\"s2\"")
        let transport = DailyTransport([
            "batchstep_list": (200, "{\"items\":[\(Self.step),\(other)]}"),
            "batchstep_update": (412, "{}"),
        ])
        let model = store(transport)
        await model.reload()
        guard case let .ready(steps) = model.load, let step = steps.first(where: { $0.id == "s1" }) else {
            Issue.record("not ready")
            return
        }
        model.edits["s1"]?.status = .skipped
        model.edits["s2"]?.status = .done

        await model.complete(step)

        #expect(model.notice == .stale)
        #expect(model.edits["s1"]?.status == .running)
        #expect(model.edits["s2"]?.status == .done)
    }

    @Test("A scanned page is created, uploaded and completed")
    func scan() async throws {
        let created = """
        {"document":{"id":"d1"},"upload":{"method":"PUT","url":"https://store.example.test/d1","headers":{}}}
        """
        let transport = DailyTransport([
            "scanned_document_create": (201, created),
            "scanned_document_complete": (200, #"{"id":"d1"}"#),
        ])
        let services = DailyTransport.services(transport)
        let uploader = RecordingUploader()
        let model = BrewSheetScanStore(
            service: LiveBrewSheetScanService(api: services.api, workspace: services.workspace, uploader: uploader),
            batchID: "b1"
        )

        await model.save([Data("page".utf8)])

        #expect(model.phase == .saved)
        #expect(uploader.urls.map(\.absoluteString) == ["https://store.example.test/d1"])
        let body = try #require(await transport.requests("scanned_document_create").first?.body)
        #expect(body.contains("\"form_type\":\"brew_log\""))
        #expect(body.contains("\"size_bytes\":4"))
    }
}
