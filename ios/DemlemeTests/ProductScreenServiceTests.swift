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

    init(scaleOverride: String? = nil) {
        self.scaleOverride = scaleOverride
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
        if path.contains("/calculate") {
            return (response, HTTPBody(calculationJSON))
        }
        if path.hasSuffix("/trace") {
            return (response, HTTPBody(traceJSON))
        }
        throw ProductScreenServiceError.unreadableResponse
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

    private var traceJSON: String {
        """
        {"lot":{"id":"0192f1c0-7a3b-7000-8000-00000000000d",\
        "ingredient_id":"0192f1c0-7a3b-7000-8000-000000000020",\
        "ingredient_name":"Pilsner malt","ingredient_kind":"fermentable",\
        "lot_code":"LOT-1","unit":"kg","quantity":25.0,\
        "created_at":"2026-11-20T10:00:00Z","updated_at":"2026-11-20T10:00:00Z","version":1},\
        "movements":[{"id":"mv-1","lot_id":"0192f1c0-7a3b-7000-8000-00000000000d",\
        "kind":"receive","quantity":25.0,"occurred_at":"2026-11-20T10:00:00Z",\
        "created_at":"2026-11-20T10:00:00Z","reason":"received"}],\
        "batches":[],\
        "containers":{"items":[{"id":"ct-1","serial_number":"KEG-001",\
        "package_type_name":"Keg 30 L","volume_l":30.0,"status":"filled"}]},\
        "generated_at":"2026-11-27T10:00:00Z"}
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

    @Test func lotTraceabilityReadsOneTraceCall() async throws {
        let transport = ProductScreenTransport()
        let service = LiveLotTraceabilityService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        let result = try await service.trace(
            lotID: "0192f1c0-7a3b-7000-8000-00000000000d"
        )

        #expect(result.movements.map(\.id) == ["mv-1"])
        #expect(result.movements.first?.quantity == 25)
        #expect(result.movements.first?.unit == "kg")
        #expect(result.containers.map(\.code) == ["KEG-001"])
        #expect(result.containers.first?.status == "filled")

        let records = await transport.records
        let trace = records.filter { $0.path.contains("/stock/lots/") }
        #expect(trace.count == 1)
        #expect(trace[0].path.hasSuffix("/trace"))
    }
}
