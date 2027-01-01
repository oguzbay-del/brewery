@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor ProductScreenTransport: ClientTransport {
    struct RequestRecord: Sendable {
        let path: String
        let body: String
        let idempotencyKey: String?
    }

    private(set) var records: [RequestRecord] = []
    private let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"
    private let scaleOverride: String?
    private let explanationOverride: String?

    init(scaleOverride: String? = nil, explanationOverride: String? = nil) {
        self.scaleOverride = scaleOverride
        self.explanationOverride = explanationOverride
    }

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
        if path.hasSuffix("/batches") {
            response = HTTPResponse(status: .created)
            response.headerFields[.contentType] = "application/json"
            return (response, HTTPBody(batchJSON))
        }
        if path.contains("/scale") {
            return (response, HTTPBody(scaleOverride ?? scaleJSON))
        }
        if path.contains("/calculation-explanation") {
            return (response, HTTPBody(explanationOverride ?? explanationJSON))
        }
        if path.contains("/calculate") {
            return (response, HTTPBody(calculationJSON))
        }
        throw ProductScreenServiceError.unreadableResponse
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

    private var batchJSON: String {
        """
        {"actual_volume_l":null,"code":"B-0002","completed_at":null,\
        "created_at":"2026-11-20T10:00:00Z","deleted_at":null,"engine_version":"1.0.0",\
        "equipment_id":null,"id":"0192f1c0-7a3b-7000-8000-00000000000e","name":"Pale Ale",\
        "notes":null,"planned_date":null,\
        "recipe_id":"0192f1c0-7a3b-7000-8000-00000000000b",\
        "recipe_version_id":"0192f1c0-7a3b-7000-8000-00000000000d",\
        "recipe_version_number":1,"stage":"planned","started_at":null,\
        "target_volume_l":20.0,"updated_at":"2026-11-20T10:00:00Z","version":1}
        """
    }

    private var scaleJSON: String {
        """
        {"batch_volume_l":40.0,"boil_volume_l":50.0,"factor":2.0,\
        "fermentables":[{"name":"Pale Malt","amount_kg":9.0}],\
        "hops":[{"name":"Cascade","amount_kg":0.06}],\
        "yeasts":[],"miscs":[],"water_additions":[],\
        "summary":{"og_sg":1.052,"fg_sg":1.012,"abv_pct":5.2,"ibu":40.0,\
        "color_srm":6.0,"engine_version":"1.0.0","source":"engine"}}
        """
    }

    private var calculationJSON: String {
        """
        {"og_sg":1.052,"fg_sg":1.012,"abv_pct":5.2,"ibu":40.0,\
        "color_srm":6.0,"engine_version":"1.0.0","source":"engine"}
        """
    }

    private var explanationJSON: String {
        """
        {"engine_version":"1.0.0","schema_version":1,"source":"engine","metrics":[\
        {"metric":"og","value":1.052,"unit":"SG",\
        "precision":3,"inputs":[]},\
        {"metric":"ibu","value":40.0,"unit":"IBU",\
        "precision":1,"inputs":[]}\
        ]}
        """
    }
}

struct ProductScreenServiceTests {
    @Test func batchStartUsesAuthorizedEndpointAndIdempotency() async throws {
        let transport = ProductScreenTransport()
        let service = LiveBatchStartService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        let result = try await service.start(
            BatchStartRequest(
                recipeVersionID: "0192f1c0-7a3b-7000-8000-00000000000d",
                name: "Pale Ale",
                targetVolumeL: 20,
                equipmentID: nil,
                notes: nil
            )
        )

        #expect(result.code == "B-0002")
        #expect(result.stage == "planned")
        let records = await transport.records
        let create = try #require(records.last)
        #expect(create.path.hasSuffix("/batches"))
        #expect(create.idempotencyKey != nil)
        let body = try #require(create.body.data(using: .utf8))
        let json = try #require(
            JSONSerialization.jsonObject(with: body) as? [String: Any]
        )
        #expect((json["target_volume_l"] as? NSNumber)?.doubleValue == 20)
        #expect(
            json["recipe_version_id"] as? String
                == "0192f1c0-7a3b-7000-8000-00000000000d"
        )
    }

    @Test func batchStartFromRecipeVersionDoesNotSendClientCalculation() async throws {
        let transport = ProductScreenTransport()
        let service = LiveBatchStartService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        let result = try await service.start(
            BatchStartRequest(recipeVersionID: "0192f1c0-7a3b-7000-8000-00000000000d")
        )

        #expect(result.code == "B-0002")
        let records = await transport.records
        let create = try #require(records.last)
        #expect(create.path.hasSuffix("/batches"))
        #expect(create.idempotencyKey != nil)
        let body = try #require(create.body.data(using: .utf8))
        let json = try #require(
            JSONSerialization.jsonObject(with: body) as? [String: Any]
        )
        #expect(
            json["recipe_version_id"] as? String
                == "0192f1c0-7a3b-7000-8000-00000000000d"
        )
        #expect(json["name"] == nil || json["name"] is NSNull)
        #expect(json["target_volume_l"] == nil || json["target_volume_l"] is NSNull)
        #expect(json["equipment_id"] == nil || json["equipment_id"] is NSNull)
        #expect(json["notes"] == nil || json["notes"] is NSNull)
        #expect(json["og_sg"] == nil)
        #expect(json["ibu"] == nil)
    }

    @Test func scaleDisplaysServerAmountsWithoutClientCalculation() async throws {
        let transport = ProductScreenTransport()
        let service = LiveRecipeScaleService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        let result = try await service.preview(
            ScalePreviewRequest(
                recipeVersionID: "0192f1c0-7a3b-7000-8000-00000000000d",
                targetVolumeL: 40
            )
        )

        #expect(result.factor == 2)
        #expect(result.batchVolumeL == 40)
        #expect(result.lines.map(\.amount) == [9, 0.06])
        #expect(result.engineSummary?.engineVersion == "1.0.0")
        let records = await transport.records
        let body = try #require(records.last?.body.data(using: .utf8))
        let json = try #require(
            JSONSerialization.jsonObject(with: body) as? [String: Any]
        )
        #expect((json["batch_volume_l"] as? NSNumber)?.doubleValue == 40)
        #expect(json["calculate"] as? Bool == true)
    }

    @Test func scaleDecodesEveryServerLineShape() async throws {
        let transport = ProductScreenTransport(scaleOverride: """
        {"batch_volume_l":40,"boil_volume_l":50,"factor":2,
        "fermentables":[],
        "hops":[],
        "yeasts":[{"name":"US-05","packs":2}],
        "miscs":[{"name":"Gypsum","amount":5,"is_liquid":false}],
        "water_additions":[{"agent":"lactic_acid","amount_kg":0.01}],
        "summary":null}
        """)
        let service = LiveRecipeScaleService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        let result = try await service.preview(
            ScalePreviewRequest(
                recipeVersionID: "0192f1c0-7a3b-7000-8000-00000000000d",
                targetVolumeL: 40
            )
        )

        #expect(result.lines.map(\.name) == ["US-05", "Gypsum", "lactic_acid"])
        #expect(result.lines.map(\.amount) == [2, 5, 0.01])
        #expect(result.lines.map(\.unit) == ["pack", "kg", "kg"])
    }

    @Test func calculationKeepsServerStampAndValues() async throws {
        let transport = ProductScreenTransport()
        let service = LiveRecipeCalculationService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        let result = try await service.calculate(
            recipeVersionID: "0192f1c0-7a3b-7000-8000-00000000000d"
        )

        #expect(result.og == 1.052)
        #expect(result.ibu == 40)
        #expect(result.engineVersion == "1.0.0")
        #expect(result.source == "engine")
    }

    @Test func calculationExplanationDecodesMetricsStrictly() async throws {
        let transport = ProductScreenTransport()
        let service = LiveRecipeCalculationExplanationService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        let result = try await service.explain(
            recipeVersionID: "0192f1c0-7a3b-7000-8000-00000000000d"
        )

        #expect(result.engineVersion == "1.0.0")
        #expect(result.schemaVersion == 1)
        #expect(result.source == "engine")
        #expect(result.metrics.map(\.id) == ["og", "ibu"])
        #expect(result.metrics.map(\.value) == [1.052, 40])
        #expect(result.metrics.map(\.unit) == ["SG", "IBU"])
        #expect(result.metrics.map(\.precision) == [3, 1])

        let records = await transport.records
        let request = try #require(records.last)
        #expect(request.path.hasSuffix("/calculation-explanation"))
    }

    @Test func calculationExplanationRejectsMissingRequiredFields() async throws {
        let transport = ProductScreenTransport(
            explanationOverride: #"{"engine_version":"1.0.0","source":"engine","metrics":[]}"#
        )
        let service = LiveRecipeCalculationExplanationService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        await #expect(throws: ProductScreenServiceError.unreadableResponse) {
            try await service.explain(recipeVersionID: "0192f1c0-7a3b-7000-8000-00000000000d")
        }
    }

    @Test func accountSummaryPlaceholderReturnsDisplayOnlyValues() async throws {
        let summary = try await PlaceholderAccountSummaryService().load()
        #expect(summary.signInMethods.isEmpty)
        #expect(summary.passkeyCount == 0)
    }
}
