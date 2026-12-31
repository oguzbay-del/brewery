@testable import Demleme
import Foundation
import Testing

private func customerJSON(version: Int, phone: String = "1", notes: String = "old") -> String {
    """
    {"id":"c-1","version":\(version),"code":"M-1","kind":"bar","legal_name":"Pub Ltd",\
    "phone":"\(phone)","notes":"\(notes)","payment_term_days":30,"status":"active",\
    "contacts":[{"full_name":"A","is_primary":true},{"full_name":"B","is_primary":false}]}
    """
}

private let visitJSON = """
{"id":"v-1","version":1,"customer_id":"c-1","customer_name":"Pub","assigned_to":"u-1",\
"status":"done","visited_at":"2026-12-31T09:00:00Z","note":"Hi","follow_up_done":false}
"""

private let lost = QueuedTransport.Reply(
    status: 500,
    body: #"{"code":"internal","status":500,"title":"Error","request_id":"req-1"}"#
)

private func decode(_ json: String) throws -> Customer {
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase
    return try decoder.decode(Customer.self, from: Data(json.utf8))
}

private func liveService(_ transport: QueuedTransport) -> LiveCustomerService {
    LiveCustomerService(
        api: transport.api, workspace: WorkspaceResolver(api: transport.api), retryKeys: RetryKeys()
    )
}

private func writes(_ transport: QueuedTransport, _ method: String) async -> [QueuedTransport.Request] {
    await transport.requests.filter { $0.method == method }
}

@MainActor
struct CustomerTests {
    @Test("The iPhone only adds a visit note; a reading role sees no personal data")
    func accessFollowsPermissionsAndDevice() {
        let phone = CustomerAccess(permissions: ["sales.view", "sales.manage"], isPhone: true)
        #expect(!phone.canEdit)
        #expect(phone.canAddVisit)
        let pad = CustomerAccess(permissions: ["sales.view", "sales.manage"], isPhone: false)
        #expect(pad.canEdit)
        #expect(!pad.isOffice)
        let reader = CustomerAccess(permissions: ["sales.view"], isPhone: false)
        #expect(!reader.canEdit && !reader.canAddVisit && !reader.seesPersonal && !reader.canSeePrices)
    }

    @Test("A patch has the changed fields only and clears with null")
    func patchHasChangedFields() throws {
        let old = CustomerDraft(try decode(customerJSON(version: 1)))
        var new = old
        new.phone = "2"
        new.notes = ""
        let data = try CustomerMergePatch.data(from: old.body, to: new.body)
        let patch = try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        #expect(Set(patch.keys) == ["phone", "notes"])
        #expect(patch["phone"] as? String == "2")
        #expect(patch["notes"] is NSNull)
    }

    @Test("A blocked customer needs a reason; a planned visit needs a day")
    func requiredValues() throws {
        var customer = CustomerDraft(try decode(customerJSON(version: 1)))
        customer.status = "blocked"
        #expect(!customer.isComplete)
        customer.blockReason = "late"
        #expect(customer.isComplete)
        var visit = CustomerVisitDraft(needsNote: true)
        #expect(!visit.isComplete)
        visit.note = "ok"
        #expect(visit.isComplete)
        visit.status = "planned"
        #expect(!visit.isComplete)
    }

    @Test("After a 412 the form reads again and keeps the change of the user")
    func conflictReadsAgain() async throws {
        let changed = QueuedTransport.Reply(
            status: 412,
            body: #"{"code":"version_mismatch","status":412,"title":"Changed","request_id":"req-2"}"#
        )
        let transport = QueuedTransport([
            QueuedTransport.session(mode: "business"),
            changed,
            .init(body: customerJSON(version: 2, notes: "theirs")),
            .init(body: customerJSON(version: 3)),
        ])
        let store = CustomerFormStore(
            service: liveService(transport), customer: try decode(customerJSON(version: 1))
        )
        store.draft.phone = "2"
        let first = await store.submit()
        #expect(!first)
        #expect(store.draft.phone == "2")
        #expect(store.draft.notes == "theirs")
        let second = await store.submit()
        #expect(second)

        let sent = await writes(transport, "PATCH")
        try #require(sent.count == 2)
        #expect(sent[0].ifMatch == "\"1\"")
        #expect(sent[1].ifMatch == "\"2\"")
        #expect(try Set(sent[1].json().keys) == ["phone"])
    }

    @Test("A visit note keeps its key until a success, also from a new form")
    func createKeepsTheKey() async throws {
        let created = QueuedTransport.Reply(status: 201, body: visitJSON)
        let transport = QueuedTransport([QueuedTransport.session(mode: "business"), lost, created, created])
        let service = liveService(transport)
        // Each call is a new form. The third one follows a success, so it is a new visit.
        for _ in 0..<3 {
            let store = CustomerFormStore(service: service, customerID: "c-1", visit: nil, noteOnly: true)
            store.draft.note = "Hi"
            _ = await store.submit()
        }

        let sent = await writes(transport, "POST")
        try #require(sent.count == 3)
        #expect(sent[0].idempotencyKey == sent[1].idempotencyKey)
        #expect(sent[1].idempotencyKey != sent[2].idempotencyKey)
        #expect(try sent[0].json()["status"] as? String == "done")
    }

    @Test("A reading role reads no visit and no price")
    func cardReadsOnlyTheAllowedParts() async {
        let transport = QueuedTransport([
            QueuedTransport.session(mode: "business"),
            .init(body: customerJSON(version: 1)),
            .init(body: "[]"),
        ])
        let store = CustomerDetailStore(service: liveService(transport), customerID: "c-1")
        await store.load(access: CustomerAccess(permissions: ["sales.view"], isPhone: true))
        guard case let .loaded(card) = store.phase else {
            Issue.record("not loaded")
            return
        }
        #expect(card.visits == nil && card.prices == nil)
        let count = await transport.requests.count
        #expect(count == 3)
    }
}
