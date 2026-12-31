@testable import Demleme
import Foundation
import HTTPTypes
import Testing

struct StockCorrectionTests {
    private let lot = StockLotRow(id: "lot-1", name: "Pilsner", lotCode: "L-1", quantity: 12, unit: "kg")
    private let english = Locale(identifier: "en_US")
    private static let created = """
    {"movement":{"id":"m-1","lot_id":"lot-1","kind":"adjust","quantity":-0.5,\
    "occurred_at":"2026-12-31T09:00:00Z","created_at":"2026-12-31T09:00:00Z"}}
    """

    @Test("A difference can be negative, not zero; a correct amount can be zero, not negative")
    func amounts() {
        var draft = StockCorrectionDraft(quantityText: "\u{2212}0,5", reason: " Broken bag ")
        #expect(
            draft.correction(of: lot, locale: english)
                == StockCorrection(lotID: "lot-1", kind: .adjust, quantity: -0.5, unit: "kg", reason: "Broken bag")
        )
        draft.quantityText = "0"
        #expect(draft.correction(of: lot, locale: english) == nil)
        #expect(draft.hasInvalidQuantity(locale: english))
        draft.kind = .count
        #expect(draft.correction(of: lot, locale: english)?.quantity == 0)
        draft.quantityText = "-1"
        #expect(draft.correction(of: lot, locale: english) == nil)
    }

    @Test("A correction needs a reason")
    func reason() {
        let draft = StockCorrectionDraft(quantityText: "1", reason: "  ")
        #expect(draft.correction(of: lot, locale: english) == nil)
        #expect(!draft.hasInvalidQuantity(locale: english))
    }

    @Test("The service sends the movement, the reason and a key that a retry repeats")
    func request() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            QueuedTransport.problem(503),
            .init(status: 201, body: Self.created),
        ])
        let service = LiveStockCorrectionService(
            api: transport.api,
            workspace: WorkspaceResolver(api: transport.api),
            retryKeys: RetryKeys()
        )
        let draft = StockCorrectionDraft(quantityText: "-0.5", reason: "Broken bag")
        let correction = try #require(draft.correction(of: lot, locale: english))
        await #expect(throws: (any Error).self) { try await service.correct(correction) }
        try await service.correct(correction)

        let sent = await transport.requests
        let request = try #require(sent.last)
        #expect(request.method == "POST")
        #expect(request.path == "/v1/workspaces/ws-1/stock/corrections")
        #expect(request.idempotencyKey != nil)
        #expect(request.idempotencyKey == sent.dropLast().last?.idempotencyKey)
        let body = try request.json()
        let movement = try #require(body["movement"] as? [String: Any])
        #expect(body["lot_id"] as? String == "lot-1")
        #expect(body["reason"] as? String == "Broken bag")
        #expect(movement["kind"] as? String == "adjust")
        #expect((movement["quantity"] as? NSNumber)?.doubleValue == -0.5)
        #expect(movement["unit"] as? String == "kg")
    }
}

@MainActor
struct RecordWriterTests {
    @Test("A refused write shows the reason of the server")
    func failure() async {
        let writer = RecordWriter()
        let saved = await writer.run {
            throw APIError.problem(code: "forbidden", status: 403, requestId: nil, title: nil)
        }
        #expect(!saved)
        #expect(!writer.isSaving)
        #expect(writer.failure?.status == 403)
    }

    @Test("A known reason and a status have their own text")
    func texts() {
        let occupied = TankWriteFailure(status: 409, codes: ["vessel_occupied"], isFinal: true)
        #expect(RecordFailureText.deleting(occupied, locale: .en) == "A batch is in this tank. Move the batch first.")
        let stale = TankWriteFailure(status: 412, codes: [], isFinal: true)
        #expect(RecordFailureText.saving(stale, locale: .tr) == RecordText.text("record.stale", locale: .tr))
        let lost = TankWriteFailure(status: nil, codes: [], isFinal: false)
        #expect(RecordFailureText.deleting(lost, locale: .en) == "The record was not deleted. Try again.")
    }

    @Test("Each record text has Turkish and English words")
    func tables() {
        for table in RecordText.tables {
            for (key, words) in table {
                #expect(!words.turkish.isEmpty && !words.english.isEmpty, "\(key)")
            }
        }
    }
}
