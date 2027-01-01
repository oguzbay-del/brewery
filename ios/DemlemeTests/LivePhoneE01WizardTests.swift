@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Answers the session, the recipe create and the calculation. Records the requests.
private actor WizardTransport: ClientTransport {
    struct Sent {
        let operationID: String
        let headers: HTTPFields
        let body: String
    }

    private(set) var sent: [Sent] = []
    private var createFailures: Int
    private let hasDraft: Bool
    private let calculateStatus: Int

    init(createFailures: Int = 0, hasDraft: Bool = true, calculateStatus: Int = 200) {
        self.createFailures = createFailures
        self.hasDraft = hasDraft
        self.calculateStatus = calculateStatus
    }

    func send(
        _ request: HTTPRequest,
        body: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        var text = ""
        if let body {
            text = try await String(collecting: body, upTo: 1 << 20)
        }
        sent.append(Sent(operationID: operationID, headers: request.headerFields, body: text))
        var status = 200
        let json: String
        switch operationID {
        case "me_session_get":
            json = Self.session
        case "recipe_create":
            if createFailures > 0 {
                createFailures -= 1
                status = 500
                json = "{}"
            } else {
                status = 201
                json = recipeJSON
            }
        case "recipe_version_create":
            status = 201
            json = #"{"id":"0192f1c0-7a3b-7000-8000-000000000004","status":"draft","version":1}"#
        default:
            status = calculateStatus
            json = #"{"og_sg":1.052,"ibu":38.2}"#
        }
        var response = HTTPResponse(status: .init(code: status))
        response.headerFields[.contentType] = "application/json"
        return (response, HTTPBody(json))
    }

    private var recipeJSON: String {
        let draft = hasDraft ? "\"0192f1c0-7a3b-7000-8000-000000000003\"" : "null"
        return """
        {"id":"0192f1c0-7a3b-7000-8000-000000000002","name":"Pale ale","is_locked":false,"tag_ids":[],\
        "is_favorite":false,"created_at":"2026-12-23T10:00:00Z","updated_at":"2026-12-23T10:00:00Z",\
        "version":1,"draft_version_id":\(draft)}
        """
    }

    private static let session = """
    {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
    "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
    "user":{"contact_email":"a@example.com","display_name":"A","id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
    "workspaces":[{"id":"0192f1c0-7a3b-7000-8000-00000000000c","mode":"home","name":"Brewery",\
    "region":"us","status":"active","permissions":["recipe.edit"],"shares":[],"landing_screen":null}]}
    """
}

@MainActor
struct LivePhoneE01WizardTests {
    private static let serverURL = URL(string: "https://api.example.test")!

    private func wizard(_ transport: WizardTransport) -> LivePhoneE01Wizard {
        let api = APIClient(serverURL: Self.serverURL, transport: transport)
        return LivePhoneE01Wizard(api: api, workspace: WorkspaceResolver(api: api))
    }

    @Test("A create sends the trimmed name and shows the server figures")
    func createShowsServerFigures() async throws {
        let transport = WizardTransport()
        let model = wizard(transport)
        #expect(model.presentation(locale: .en).actions.map(\.action) == [.startRecipeWizard])

        await model.perform(.startRecipeWizard, name: "  Pale ale ")

        #expect(model.phase == .created)
        let presentation = model.presentation(locale: .en)
        #expect(presentation.actions.isEmpty)
        #expect(presentation.fields.map(\.id) == ["name", "og_sg", "ibu"])
        let sent = await transport.sent
        let create = try #require(sent.first(where: { $0.operationID == "recipe_create" }))
        #expect(create.body.contains("\"Pale ale\""))
        #expect(create.headers[HTTPField.Name("Idempotency-Key")!]?.isEmpty == false)
        #expect(!sent.contains(where: { $0.operationID == "recipe_version_create" }))
        #expect(sent.contains(where: { $0.operationID == "recipe_version_calculate" }))
    }

    @Test("A recipe without a draft gets one before the calculation")
    func missingDraftIsStarted() async {
        let transport = WizardTransport(hasDraft: false)
        let model = wizard(transport)

        await model.perform(.startRecipeWizard, name: "Pale ale")

        let operations = await transport.sent.map(\.operationID).filter { $0 != "me_session_get" }
        #expect(operations == ["recipe_create", "recipe_version_create", "recipe_version_calculate"])
    }

    @Test("A failed calculation keeps the new recipe and shows no figure")
    func failedCalculation() async {
        let model = wizard(WizardTransport(calculateStatus: 422))

        await model.perform(.startRecipeWizard, name: "Pale ale")

        #expect(model.phase == .created)
        #expect(model.figures.isEmpty)
    }

    @Test("A retry of a failed create uses the same Idempotency-Key")
    func retryKeepsKey() async {
        let transport = WizardTransport(createFailures: 1)
        let model = wizard(transport)

        await model.perform(.startRecipeWizard, name: "Pale ale")
        #expect(model.phase == .failed)
        await model.perform(.startRecipeWizard, name: "Pale ale")
        #expect(model.phase == .created)

        let name = HTTPField.Name("Idempotency-Key")!
        let keys = await transport.sent.filter { $0.operationID == "recipe_create" }.map { $0.headers[name] }
        #expect(keys.count == 2)
        #expect(keys.first == keys.last)
    }

    @Test("An empty name and another action send nothing")
    func ignoredInput() async {
        let transport = WizardTransport()
        let model = wizard(transport)

        await model.perform(.startRecipeWizard, name: "   ")
        await model.perform(.startBatch, name: "Pale ale")

        #expect(model.phase == .editing)
        let sent = await transport.sent
        #expect(sent.isEmpty)
    }
}
