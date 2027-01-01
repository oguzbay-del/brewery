@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor EquipmentWizardTransport: ClientTransport {
    struct RequestRecord: Sendable {
        let path: String
        let body: String
        let idempotencyKey: String?
    }

    private(set) var records: [RequestRecord] = []
    private let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let bodyData = if let body {
            try await Data(collecting: body, upTo: 1 << 20)
        } else {
            Data()
        }
        let path = request.path ?? ""
        records.append(
            RequestRecord(
                path: path,
                body: String(data: bodyData, encoding: .utf8) ?? "",
                idempotencyKey: request.headerFields[HTTPField.Name("Idempotency-Key")!]
            )
        )

        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"

        if path.hasPrefix("/v1/me/session") {
            return (response, HTTPBody(sessionJSON))
        }
        if path.contains("/equipment/wizard") {
            response = HTTPResponse(status: .created)
            response.headerFields[.contentType] = "application/json"
            return (response, HTTPBody(equipmentJSON))
        }
        if path.contains("/equipment/") {
            return (response, HTTPBody(equipmentJSON))
        }
        throw IPadE29EquipmentWizardServiceError.unreadableResponse
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"\(workspaceID)","mode":"home","name":"Home","region":"us","status":"active",\
        "permissions":["batch.plan","recipe.view"],"shares":[]}]}
        """
    }

    private var equipmentJSON: String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-00000000000e","version":1,\
        "created_at":"2026-11-20T10:00:00Z","updated_at":"2026-11-20T10:00:00Z",\
        "name":"My brew house","batch_volume_l":20.0,"efficiency_pct":72.0,\
        "boil_volume_l":26.0,"boil_time_min":60.0}
        """
    }
}

private struct FixtureEquipmentWizardService: IPadE29EquipmentWizardService {
    private let summary = IPadE29EquipmentSummary(
        id: "0192f1c0-7a3b-7000-8000-00000000000e",
        name: "My brew house",
        batchVolumeL: 20,
        efficiencyPct: 72,
        boilVolumeL: 26,
        boilTimeMin: 60
    )

    func wizard(_ request: IPadE29EquipmentWizardRequest) async throws -> IPadE29EquipmentSummary {
        summary
    }

    func get(id: String) async throws -> IPadE29EquipmentSummary {
        summary
    }
}

private struct ForbiddenEquipmentWizardService: IPadE29EquipmentWizardService {
    func wizard(_ request: IPadE29EquipmentWizardRequest) async throws -> IPadE29EquipmentSummary {
        throw APIError.problem(code: "forbidden", status: 403, requestId: nil, title: nil)
    }

    func get(id: String) async throws -> IPadE29EquipmentSummary {
        throw APIError.problem(code: "forbidden", status: 403, requestId: nil, title: nil)
    }
}

private struct NotFoundEquipmentWizardService: IPadE29EquipmentWizardService {
    func wizard(_ request: IPadE29EquipmentWizardRequest) async throws -> IPadE29EquipmentSummary {
        throw APIError.problem(code: "not_found", status: 404, requestId: nil, title: nil)
    }

    func get(id: String) async throws -> IPadE29EquipmentSummary {
        throw APIError.problem(code: "not_found", status: 404, requestId: nil, title: nil)
    }
}

struct IPadE29EquipmentWizardServiceTests {
    private static let request = IPadE29EquipmentWizardRequest(
        method: .allGrain,
        batchVolumeL: 20,
        kettleVolumeL: 30,
        name: "My brew house",
        efficiencyPct: 72
    )

    private func makeService(_ transport: EquipmentWizardTransport) -> LiveIPadE29EquipmentWizardService {
        LiveIPadE29EquipmentWizardService(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
    }

    @Test func wizardSendsInputsWithIdempotencyKey() async throws {
        let transport = EquipmentWizardTransport()
        let summary = try await makeService(transport).wizard(Self.request)

        #expect(summary.id == "0192f1c0-7a3b-7000-8000-00000000000e")
        #expect(summary.name == "My brew house")
        #expect(summary.batchVolumeL == 20)
        #expect(summary.efficiencyPct == 72)

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.path.hasSuffix("/equipment/wizard"))
        #expect(record.idempotencyKey != nil)
        let body = try #require(record.body.data(using: .utf8))
        let json = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(json["method"] as? String == "all_grain")
        #expect((json["batch_volume_l"] as? NSNumber)?.doubleValue == 20)
        #expect((json["kettle_volume_l"] as? NSNumber)?.doubleValue == 30)
        #expect((json["efficiency_pct"] as? NSNumber)?.doubleValue == 72)
        #expect(json["name"] as? String == "My brew house")
        #expect(json["answers"] == nil)
    }

    @Test func getUsesEquipmentPath() async throws {
        let transport = EquipmentWizardTransport()
        let id = "0192f1c0-7a3b-7000-8000-00000000000e"
        let summary = try await makeService(transport).get(id: id)

        #expect(summary.id == id)
        #expect(summary.name == "My brew house")

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.path.hasSuffix("/equipment/\(id)"))
    }

    @Test func formBuildsRequestFromTypedInputs() {
        var form = IPadE29EquipmentForm()
        #expect(form.request == nil)
        form.method = .biab
        form.batchVolume = "20,5"
        form.kettleVolume = "30"
        let request = form.request
        #expect(request?.method == .biab)
        #expect(request?.batchVolumeL == 20.5)
        #expect(request?.name == nil)
        #expect(request?.efficiencyPct == nil)
        form.efficiency = "abc"
        #expect(form.request == nil)
    }

    @Test @MainActor func storeShowsServerAnswerAfterSubmit() async {
        let store = IPadE29EquipmentWizardStore(service: FixtureEquipmentWizardService())
        await store.submit(Self.request)
        if case let .ready(content) = store.state {
            #expect(content.equipment?.name == "My brew house")
        } else {
            Issue.record("expected ready state")
        }
    }

    @Test @MainActor func storeMapsForbiddenToPermission() async {
        let store = IPadE29EquipmentWizardStore(
            service: ForbiddenEquipmentWizardService()
        )
        await store.submit(Self.request)
        #expect(store.permissionDenied)
    }

    @Test @MainActor func storeMapsNotFoundToEmpty() async {
        let store = IPadE29EquipmentWizardStore(
            service: NotFoundEquipmentWizardService()
        )
        await store.load(equipmentID: "missing")
        let isEmpty: Bool
        if case .empty = store.state {
            isEmpty = true
        } else {
            isEmpty = false
        }
        #expect(isEmpty)
    }
}
