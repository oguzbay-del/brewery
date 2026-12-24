@testable import Demleme
import Foundation
import Testing

private let ingredient = """
{"id":"ing-1","kind":"hop","name":"Local hop","source":"user","detail":{"alpha_pct":5.5},
 "created_at":"2026-12-22T10:00:00Z","updated_at":"2026-12-22T10:00:00Z","version":2}
"""

private func request(name: String, notes: String) -> CustomIngredientRequest {
    var fields = LiveCustomIngredientService.detailFields(for: .hop)
    fields[0].value = "5,5"
    return CustomIngredientRequest(
        draft: CustomIngredientDraft(
            kind: .hop,
            name: name,
            manufacturer: "",
            origin: "",
            notes: notes,
            detail: fields
        )
    )
}

struct LiveCustomIngredientServiceTests {
    @Test func createSendsTheDraft() async throws {
        let transport = QueuedTransport([QueuedTransport.session(), .init(status: 201, body: ingredient)])
        let service = LiveCustomIngredientService(api: transport.api)
        let saved = try await service.create(request(name: "Local hop", notes: ""))

        #expect(saved == CustomIngredientSaved(id: "ing-1", name: "Local hop"))
        let sent = try #require(await transport.requests.last)
        #expect(sent.path == "/v1/workspaces/ws-1/ingredients")
        #expect(sent.idempotencyKey?.isEmpty == false)
        let body = try sent.json()
        #expect(body["kind"] as? String == "hop")
        #expect(body["notes"] == nil)
        let detail = try #require(body["detail"] as? [String: Any])
        #expect(detail["alpha_pct"] as? Double == 5.5)
        #expect(detail["form"] as? String == "pellet")
    }

    @Test func updateSendsTheReadVersionAsIfMatch() async throws {
        let transport = QueuedTransport([
            QueuedTransport.session(),
            .init(status: 201, body: ingredient),
            .init(body: ingredient),
        ])
        let service = LiveCustomIngredientService(api: transport.api)
        _ = try await service.create(request(name: "Local hop", notes: "a"))
        _ = try await service.update("ing-1", request(name: "Local hop", notes: ""))

        let sent = try #require(await transport.requests.last)
        #expect(sent.method == "PATCH")
        #expect(sent.path == "/v1/workspaces/ws-1/ingredients/ing-1")
        #expect(sent.ifMatch == #""2""#)
        let body = try sent.json()
        #expect(body["notes"] as? String == "")
        #expect(body["kind"] == nil)
    }

    @Test(arguments: [403, 404])
    func serverErrorKeepsTheRequestID(status: Int) async {
        let transport = QueuedTransport([QueuedTransport.session(), QueuedTransport.problem(status)])
        let service = LiveCustomIngredientService(api: transport.api)

        await #expect(throws: CustomIngredientServiceError.request(requestID: "req-9")) {
            _ = try await service.create(request(name: "Local hop", notes: ""))
        }
    }
}
