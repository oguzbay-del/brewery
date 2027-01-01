@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor AlertRulesTransport: ClientTransport {
    struct Record: Sendable {
        let method: String
        let path: String
        let body: String
        let idempotencyKey: String?
    }

    static let ruleID = "0192f1c0-7a3b-7000-8000-0000000000f1"

    static let defaultRule = """
    {"id":"0192f1c0-7a3b-7000-8000-0000000000f1","name":"Boil gravity low",\
    "condition":{"schema_version":1,"measurement":"sg","op":"lt","value":1.04,\
    "cooldown_min":60},"priority":2,"enabled":true,"version":1}
    """

    static let defaultList = "[\(defaultRule)]"

    private(set) var records: [Record] = []
    private let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"
    private let listJSON: String
    private let ruleJSON: String

    init(listJSON: String? = nil, ruleJSON: String? = nil) {
        self.listJSON = listJSON ?? Self.defaultList
        self.ruleJSON = ruleJSON ?? Self.defaultRule
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let data = if let body {
            try await Data(collecting: body, upTo: 1 << 20)
        } else {
            Data()
        }
        let path = request.path ?? ""
        records.append(
            Record(
                method: request.method.rawValue,
                path: path,
                body: String(data: data, encoding: .utf8) ?? "",
                idempotencyKey: request.headerFields[HTTPField.Name("Idempotency-Key")!]
            )
        )

        if path.hasPrefix("/v1/me/session") {
            return (jsonResponse(), HTTPBody(sessionJSON))
        }
        if path.contains("/alert-rules") {
            switch request.method {
            case .get:
                return (jsonResponse(), HTTPBody(listJSON))
            case .post:
                return (jsonResponse(status: .created), HTTPBody(ruleJSON))
            case .put, .patch:
                return (jsonResponse(), HTTPBody(ruleJSON))
            case .delete:
                return (HTTPResponse(status: .noContent), nil)
            default:
                break
            }
        }
        throw ProductScreenServiceError.unreadableResponse
    }

    private func jsonResponse(status: HTTPResponse.Status = .ok) -> HTTPResponse {
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = "application/json"
        return response
    }

    private var sessionJSON: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b",\
        "step_up_at":null},"user":{"contact_email":"a@example.com","display_name":"A",\
        "id":"0192f1c0-7a3b-7000-8000-00000000000a"},"workspaces":[{"id":"\(workspaceID)",\
        "mode":"home","name":"Home","region":"us","status":"active",\
        "permissions":["alertrule.manage","recipe.view"],"shares":[]}]}
        """
    }
}

struct IPadE28AlertRulesServiceTests {
    private let ruleID = AlertRulesTransport.ruleID

    private func makeService(_ transport: AlertRulesTransport) -> LiveAlertRulesService {
        LiveAlertRulesService(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
    }

    @Test func listUsesAuthorizedEndpoint() async throws {
        let transport = AlertRulesTransport()
        let service = makeService(transport)
        let rules = try await service.list()

        #expect(rules.count == 1)
        #expect(rules.first?.measurement == "sg")

        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.method == "GET")
        #expect(request.path.hasSuffix("/alert-rules"))
    }

    @Test func createPostsRuleWithBody() async throws {
        let transport = AlertRulesTransport()
        let service = makeService(transport)
        let rule = try await service.create(
            AlertRuleDraft(
                name: "Boil gravity low",
                measurement: "sg",
                op: "lt",
                value: 1.04,
                cooldownMin: 60,
                enabled: true
            )
        )

        #expect(rule.name == "Boil gravity low")

        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.method == "POST")
        #expect(request.path.hasSuffix("/alert-rules"))
        #expect(request.idempotencyKey != nil)

        let json = try bodyJSON(request.body)
        #expect(json["name"] as? String == "Boil gravity low")
        let condition = try conditionJSON(json)
        #expect((condition["schema_version"] as? NSNumber)?.intValue == 1)
        #expect(condition["measurement"] as? String == "sg")
        #expect(condition["op"] as? String == "lt")
        #expect((condition["value"] as? NSNumber)?.doubleValue == 1.04)
        #expect((condition["cooldown_min"] as? NSNumber)?.intValue == 60)
        #expect(condition["metric"] == nil)
    }

    @Test func updateUsesRuleIdentifier() async throws {
        let transport = AlertRulesTransport()
        let service = makeService(transport)
        _ = try await service.update(
            id: ruleID,
            draft: AlertRuleDraft(
                name: "Boil gravity low",
                measurement: "sg",
                op: "lt",
                value: 1.04,
                cooldownMin: 60,
                enabled: false
            )
        )

        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.method == "PATCH")
        #expect(request.idempotencyKey == nil)
        #expect(request.path.hasSuffix("/alert-rules/\(ruleID)"))

        let json = try bodyJSON(request.body)
        let condition = try conditionJSON(json)
        #expect((condition["schema_version"] as? NSNumber)?.intValue == 1)
        #expect(condition["measurement"] as? String == "sg")
        #expect(condition["op"] as? String == "lt")
        #expect((condition["value"] as? NSNumber)?.doubleValue == 1.04)
        #expect((condition["cooldown_min"] as? NSNumber)?.intValue == 60)
        #expect(condition["metric"] == nil)
        #expect(json["enabled"] as? Bool == false)
    }

    @Test func deleteUsesRuleIdentifier() async throws {
        let transport = AlertRulesTransport()
        let service = makeService(transport)
        try await service.delete(id: ruleID)

        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.method == "DELETE")
        #expect(request.path.hasSuffix("/alert-rules/\(ruleID)"))
    }

    @Test func forbiddenMapsToPermission() {
        #expect(IPadE28AlertRulesStore.mapFailure(status: 403, requestID: "r") == .permission)
        #expect(IPadE28AlertRulesStore.mapFailure(status: 401, requestID: nil) == .permission)
    }

    @Test func serverErrorMapsToFailed() {
        #expect(
            IPadE28AlertRulesStore.mapFailure(status: 500, requestID: "abc")
                == .failed(requestID: "abc")
        )
        #expect(
            IPadE28AlertRulesStore.mapFailure(status: nil, requestID: nil)
                == .failed(requestID: nil)
        )
    }

    private func bodyJSON(_ body: String) throws -> [String: Any] {
        let data = Data(body.utf8)
        return try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
    }

    private func conditionJSON(_ json: [String: Any]) throws -> [String: Any] {
        try #require(json["condition"] as? [String: Any])
    }
}
