@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import XCTest

private actor EngineTransport: ClientTransport {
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

final class E16EngineToolsTests: XCTestCase {
    func testEveryToolSendsItsOwnOperation() async throws {
        XCTAssertEqual(E16EngineTool.allCases.count, 24)
        for tool in E16EngineTool.allCases {
            let transport = EngineTransport(answer: #"{"engine_version":"0.1.0"}"#)

            _ = try await Self.service(transport).runEngine(E16Request(tool: tool, body: [:]))

            let path = await transport.lastPath
            XCTAssertTrue(path.hasSuffix("/tools/\(tool.rawValue)"), path)
        }
    }

    func testEveryLabelHasCatalogText() {
        for locale in [KatalogLocale.tr, .en] {
            for tool in E16EngineTool.allCases {
                XCTAssertNotNil(E16EngineText.catalog("tool.\(tool.textKey)", locale: locale), tool.rawValue)
                XCTAssertFalse(tool.fields.isEmpty, tool.rawValue)
                for field in tool.fields {
                    checkTexts(field, locale: locale)
                }
            }
            for group in E16EngineGroup.allCases {
                XCTAssertNotNil(E16EngineText.catalog("group.\(group.rawValue)", locale: locale), group.rawValue)
                XCTAssertFalse(group.tools.isEmpty, group.rawValue)
            }
        }
    }

    private func checkTexts(_ field: E16Field, locale: KatalogLocale) {
        if case .rows(let columns, _, _) = field.kind {
            XCTAssertNotNil(E16EngineText.catalog("rows.\(field.name)", locale: locale), field.name)
            columns.forEach { checkTexts($0, locale: locale) }
            return
        }
        let key = field.textKey
        let label = E16EngineText.catalog("field.\(key)", locale: locale)
            ?? IPadE16Text.known("field.\(key)", locale: locale)
        XCTAssertNotNil(label, key)
        if case .select(let options) = field.kind {
            for value in options {
                XCTAssertNotEqual(E16EngineText.option(value, of: field, locale: locale), "", value)
            }
        }
    }

    func testDraftBuildsAListOfObjects() {
        var draft = E16Draft(tool: .diastaticCheck)
        draft.rows["grains"]?[0].texts = ["amount_kg": "4", "diastatic_power_lintner": "120"]
        draft.rows["grains"]?[1].texts = ["amount_kg": "1", "diastatic_power_lintner": "0"]

        let built = draft.request()

        XCTAssertEqual(built.problems, [:])
        XCTAssertEqual(
            built.request?.body,
            [
                "grains": .list([
                    .object(["amount_kg": .number(4), "diastatic_power_lintner": .number(120)]),
                    .object(["amount_kg": .number(1), "diastatic_power_lintner": .number(0)])
                ])
            ]
        )
    }

    func testDraftBuildsANestedObjectAndNamesAMissingField() {
        var draft = E16Draft(tool: .maltAnalysis)
        draft.texts["lab.fine_grind_dry_pct"] = "80"
        draft.texts["lab.moisture_pct"] = "x"

        let built = draft.request()

        XCTAssertNil(built.request)
        XCTAssertEqual(
            built.problems,
            ["lab.moisture_pct": .notANumber, "lab.fine_coarse_diff_pct": .required]
        )
    }

    func testDraftSendsAListOfNumbersAndMoneyAsText() {
        var tilt = E16Draft(tool: .tiltConvert)
        tilt.texts = ["slope": "0.991", "offset_sg": "0.0071"]
        tilt.rows["tilt_sg"]?[0].texts = ["tilt_sg": "1,03"]
        var price = E16Draft(tool: .landedPrice)
        price.texts = ["invoice_unit_price": "10.00", "quantity": "25", "shipping_share": "5.00"]

        XCTAssertEqual(
            tilt.request().request?.body,
            ["slope": .number(0.991), "offset_sg": .number(0.0071), "tilt_sg": .list([.number(1.03)])]
        )
        XCTAssertEqual(
            price.request().request?.body,
            ["invoice_unit_price": .text("10.00"), "quantity": .text("25"), "shipping_share": .text("5.00")]
        )
    }

    func testDraftKeepsOneRow() {
        var draft = E16Draft(tool: .diastaticCheck)
        draft.addRow("grains")
        XCTAssertEqual(draft.rows["grains"]?.map(\.id), [0, 1, 2])

        draft.removeRow("grains", id: 0)
        draft.removeRow("grains", id: 1)
        draft.removeRow("grains", id: 2)

        XCTAssertEqual(draft.rows["grains"]?.map(\.id), [2])
    }

    func testBodyReachesTheServer() async throws {
        let transport = EngineTransport(answer: #"{"engine_version":"0.1.0"}"#)
        let request = E16Request(
            tool: .tiltConvert,
            body: ["slope": .number(1), "tilt_sg": .list([.number(1.03)]), "lab": .object(["ok": .flag(true)])]
        )

        _ = try await Self.service(transport).runEngine(request)

        let sent = await transport.lastBody
        let body = try XCTUnwrap(JSONSerialization.jsonObject(with: sent) as? [String: Any])
        XCTAssertEqual(body.keys.sorted(), ["lab", "slope", "tilt_sg"])
        XCTAssertEqual(body["tilt_sg"] as? [Double], [1.03])
        XCTAssertEqual(body["lab"] as? [String: Bool], ["ok": true])
    }

    func testListAnswerShowsTranslatedValues() {
        let step: [String: Any] = ["volume_l": 11, "index": 0, "action": "drain"]
        let answer: [String: Any] = ["source": "engine", "steps": [step]]

        let lines = E16Answer(tool: .spargePlan, locale: .en).lines(answer)

        XCTAssertEqual(lines.map(\.id), ["steps.0.index", "steps.0.action", "steps.0.volume_l"])
        XCTAssertEqual(lines[1].label, "Step 1 · Action")
        XCTAssertEqual(lines[1].value, "Drain")
    }

    func testRejectedInputIsNamedByItsPath() async {
        let transport = EngineTransport(
            status: .init(code: 422),
            answer: #"{"code":"validation","status":422,"errors":[{"field":"/lab/moisture_pct","code":"range"}]}"#
        )

        do {
            _ = try await Self.service(transport).runEngine(E16Request(tool: .maltAnalysis, body: [:]))
            XCTFail("Expected an error")
        } catch {
            XCTAssertEqual(error as? IPadE16ToolsServiceError, .invalidFields(["lab.moisture_pct"]))
        }
    }

    @MainActor
    func testStoreShowsTheAnswerAndResets() async {
        let line = E16AnswerLine(id: "sg", label: "SG", value: "1.030")
        let store = E16EngineStore(service: FakeEngineService(lines: [line]))

        await store.run(E16Request(tool: .tiltConvert, body: [:]))
        XCTAssertEqual(store.phase, .result([line]))

        store.reset()
        XCTAssertEqual(store.phase, .idle)
    }

    private static func service(_ transport: EngineTransport) -> LiveIPadE16ToolsService {
        LiveIPadE16ToolsService(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
    }
}

private struct FakeEngineService: E16EngineService {
    let lines: [E16AnswerLine]

    func runEngine(_: E16Request) async throws -> [E16AnswerLine] {
        lines
    }
}
