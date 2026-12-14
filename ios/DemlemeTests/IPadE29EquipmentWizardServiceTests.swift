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
            return (response, HTTPBody(wizardJSON))
        }
        if path.hasSuffix("/equipment") {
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
        "permissions":["batch.plan","recipe.view"]}]}
        """
    }

    private var wizardJSON: String {
        """
        {"name":"20 L electric","kind":"electric","capacity_l":20.0}
        """
    }

    private var equipmentJSON: String {
        """
        {"id":"0192f1c0-7a3b-7000-8000-00000000000e",\
        "name":"20 L electric","kind":"electric","capacity_l":20.0}
        """
    }
}

private struct ForbiddenEquipmentWizardService: IPadE29EquipmentWizardService {
    func wizard(_ request: IPadE29EquipmentWizardRequest) async throws -> IPadE29EquipmentWizardPlan {
        throw IPadE29EquipmentWizardServiceError.forbidden
    }

    func create(_ plan: IPadE29EquipmentWizardPlan) async throws -> IPadE29EquipmentSummary {
        throw IPadE29EquipmentWizardServiceError.forbidden
    }

    func get(id: String) async throws -> IPadE29EquipmentSummary {
        throw IPadE29EquipmentWizardServiceError.forbidden
    }
}

private struct NotFoundEquipmentWizardService: IPadE29EquipmentWizardService {
    func wizard(_ request: IPadE29EquipmentWizardRequest) async throws -> IPadE29EquipmentWizardPlan {
        throw IPadE29EquipmentWizardServiceError.notFound
    }

    func create(_ plan: IPadE29EquipmentWizardPlan) async throws -> IPadE29EquipmentSummary {
        throw IPadE29EquipmentWizardServiceError.notFound
    }

    func get(id: String) async throws -> IPadE29EquipmentSummary {
        throw IPadE29EquipmentWizardServiceError.notFound
    }
}

struct IPadE29EquipmentWizardServiceTests {
    @Test func wizardUsesEquipmentWizardEndpoint() async throws {
        let transport = EquipmentWizardTransport()
        let service = LiveIPadE29EquipmentWizardService(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let plan = try await service.wizard(
            IPadE29EquipmentWizardRequest(
                answers: [
                    "batch_volume_l": "20",
                    "heating_type": "electric",
                ]
            )
        )

        #expect(plan.name == "20 L electric")
        #expect(plan.kind == "electric")
        #expect(plan.capacityL == 20)

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.path.hasSuffix("/equipment/wizard"))
        let body = try #require(record.body.data(using: .utf8))
        let json = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        let answers = try #require(json["answers"] as? [String: String])
        #expect(answers["batch_volume_l"] == "20")
        #expect(answers["heating_type"] == "electric")
    }

    @Test func createUsesEquipmentEndpointWithIdempotency() async throws {
        let transport = EquipmentWizardTransport()
        let service = LiveIPadE29EquipmentWizardService(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let summary = try await service.create(
            IPadE29EquipmentWizardPlan(
                name: "20 L electric",
                kind: "electric",
                capacityL: 20
            )
        )

        #expect(summary.id == "0192f1c0-7a3b-7000-8000-00000000000e")
        #expect(summary.name == "20 L electric")
        #expect(summary.kind == "electric")
        #expect(summary.capacityL == 20)

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.path.hasSuffix("/equipment"))
        #expect(record.idempotencyKey != nil)
        let body = try #require(record.body.data(using: .utf8))
        let json = try #require(JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(json["name"] as? String == "20 L electric")
        #expect(json["kind"] as? String == "electric")
        #expect((json["capacity_l"] as? NSNumber)?.doubleValue == 20)
    }

    @Test func getUsesEquipmentPath() async throws {
        let transport = EquipmentWizardTransport()
        let service = LiveIPadE29EquipmentWizardService(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let id = "0192f1c0-7a3b-7000-8000-00000000000e"
        let summary = try await service.get(id: id)

        #expect(summary.id == id)
        #expect(summary.name == "20 L electric")

        let records = await transport.records
        let record = try #require(records.last)
        #expect(record.path.hasSuffix("/equipment/\(id)"))
    }

    @Test @MainActor func storeMapsForbiddenToPermission() async {
        let store = IPadE29EquipmentWizardStore(
            service: ForbiddenEquipmentWizardService()
        )
        await store.submit(answers: ["batch_volume_l": "20"])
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
