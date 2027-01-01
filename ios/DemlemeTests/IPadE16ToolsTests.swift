@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import XCTest

private actor ToolsTransport: ClientTransport {
    private(set) var lastPath = ""
    private(set) var lastBody = Data()
    private let status: HTTPResponse.Status
    private let answer: String

    init(status: HTTPResponse.Status = .ok, answer: String) {
        self.status = status
        self.answer = answer
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        let path = request.path ?? ""
        if path.hasPrefix("/v1/me/session") {
            return (response, HTTPBody(Self.session))
        }
        lastPath = path
        if let body {
            lastBody = try await Data(collecting: body, upTo: 1 << 20)
        }
        response.status = status
        if status != .ok {
            response.headerFields[.contentType] = "application/problem+json"
        }
        return (response, HTTPBody(answer))
    }

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"business","name":"Brewery",
    "region":"us","status":"active","permissions":[],"shares":[]}]}
    """
}

private struct ToolCase {
    let request: IPadToolRequest
    let path: String
    let keys: [String]
}

final class IPadE16ToolsServiceTests: XCTestCase {
    private static var cases: [ToolCase] {
        [
            ToolCase(
                request: IPadToolRequest(
                    tool: .hydrometerCorrect,
                    numbers: [.gravity: 1.05, .sampleTemp: 30, .calibrationTemp: 20]
                ),
                path: "hydrometer-correct",
                keys: ["calibration_temp_c", "sample_temp_c", "sg"]
            ),
            ToolCase(
                request: IPadToolRequest(tool: .alcohol, numbers: [.og: 1.05, .fg: 1.01]),
                path: "alcohol",
                keys: ["fg_sg", "og_sg"]
            ),
            ToolCase(
                request: IPadToolRequest(
                    tool: .kegPriming,
                    numbers: [
                        .co2: 2.4, .beer: 19, .headspace: 1,
                        .fermentationMax: 20, .conditioning: 20, .serving: 4
                    ]
                ),
                path: "keg-priming",
                keys: [
                    "beer_l", "co2_vol", "conditioning_c", "fermentation_max_c", "headspace_l",
                    "mode", "purged", "serving_c", "sugar"
                ]
            ),
            ToolCase(
                request: IPadToolRequest(tool: .kegPressure, numbers: [.co2: 2.4, .temperature: 4]),
                path: "carbonation",
                keys: ["co2_volumes", "temp_c", "type", "volume_l"]
            ),
            ToolCase(
                request: IPadToolRequest(
                    tool: .strikeTemp,
                    numbers: [.water: 15, .grain: 5, .grainTemp: 20, .stepTemp: 66]
                ),
                path: "strike-temp",
                keys: ["grain_c", "grain_kg", "step_c", "water_l"]
            ),
            ToolCase(
                request: IPadToolRequest(
                    tool: .infusionTemp,
                    numbers: [.mashWater: 15, .grain: 5, .mashTemp: 66, .targetTemp: 72, .addedWater: 5]
                ),
                path: "infusion-temp",
                keys: ["added_l", "grain_kg", "mash_c", "mash_water_l", "target_c"]
            ),
            ToolCase(
                request: IPadToolRequest(
                    tool: .infusionAmount,
                    numbers: [.mashWater: 15, .grain: 5, .mashTemp: 66, .targetTemp: 72, .infusionTemp: 95]
                ),
                path: "infusion-amount",
                keys: ["grain_kg", "infusion_c", "mash_c", "mash_water_l", "target_c"]
            )
        ]
    }

    func testEveryNewToolSendsTheContractBody() async throws {
        for item in Self.cases {
            let transport = ToolsTransport(answer: #"{"engine_version":"0.1.0"}"#)

            _ = try await Self.service(transport).run(item.request)

            let sentPath = await transport.lastPath
            XCTAssertTrue(sentPath.hasSuffix("/tools/\(item.path)"), sentPath)
            let sent = await transport.lastBody
            let body = try XCTUnwrap(JSONSerialization.jsonObject(with: sent) as? [String: Any])
            XCTAssertEqual(body.keys.sorted(), item.keys, item.path)
        }
    }

    func testAnswerShowsTheMainNumberFirst() async throws {
        let transport = ToolsTransport(
            answer: #"{"engine_version":"0.1.0","above_boiling":false,"infusion_c":95.0,"source":"engine"}"#
        )

        let result = try await Self.service(transport).run(
            IPadToolRequest(tool: .infusionTemp, numbers: [:])
        )

        XCTAssertEqual(result.primary?.key, "infusion_c")
        XCTAssertEqual(result.rows.map(\.key), ["above_boiling", "engine_version"])
    }

    func testKegPrimingAnswerShowsEachWarning() async throws {
        let transport = ToolsTransport(
            answer: #"{"sugar_g":95.0,"co2_topup_bar":null,"warnings":["peak_above_limit"]}"#
        )

        let result = try await Self.service(transport).run(IPadToolRequest(tool: .kegPriming))

        XCTAssertEqual(result.primary?.key, "sugar_g")
        XCTAssertEqual(result.rows.map(\.key), ["warnings.peak_above_limit"])
    }

    func testRejectedFieldIsNamed() async {
        let transport = ToolsTransport(
            status: .init(code: 422),
            answer: #"{"code":"validation","status":422,"errors":[{"field":"/brix","code":"range"}]}"#
        )

        do {
            _ = try await Self.service(transport).run(IPadToolRequest(tool: .refractometerUnfermented))
            XCTFail("Expected an error")
        } catch {
            XCTAssertEqual(error as? IPadE16ToolsServiceError, .invalidFields(["brix"]))
        }
    }

    func testDraftSkipsAnEmptyOptionalNumber() {
        var draft = IPadToolDraft()
        draft.texts[.reading] = "12,5"

        XCTAssertEqual(draft.request()?.numbers, [.reading: 12.5])
    }

    private static func service(_ transport: ToolsTransport) -> LiveIPadE16ToolsService {
        LiveIPadE16ToolsService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
    }
}
