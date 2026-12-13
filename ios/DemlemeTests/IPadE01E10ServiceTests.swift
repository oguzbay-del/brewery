@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor ScreenPackageTransport: ClientTransport {
    private let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"
    private let hasWorkspace: Bool
    private(set) var paths: [String] = []
    private(set) var operations: [String] = []

    init(hasWorkspace: Bool = true) {
        self.hasWorkspace = hasWorkspace
    }

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let path = request.path ?? ""
        paths.append(path)
        operations.append(operationID)
        if path.contains("/brew-day-package") {
            return response(status: .notFound, body: #"{"code":"not_found","status":404}"#)
        }
        return json(body(for: path))
    }

    private func body(for path: String) -> String {
        if path == "/v1/me/session" {
            return sessionBody
        }
        if path.hasPrefix("/v1/meta") {
            return #"{"modules":[{"enabled":true,"id":"core","read_only":false}]}"#
        }
        if path.contains("/settings") {
            return settingsBody
        }
        if path.contains("/stock/totals") {
            return #"{"items":[],"warnings":[]}"#
        }
        if path.hasSuffix("/recipes/record-1") {
            return recipeBody
        }
        if path.hasSuffix("/scanned-documents/record-1") {
            return scannedDocumentBody
        }
        return #"{"items":[],"next_cursor":null}"#
    }

    private var sessionBody: String {
        let workspaces = hasWorkspace ? workspaceBody : "[]"
        return """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A",\
        "id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":\(workspaces)}
        """
    }

    private var workspaceBody: String {
        """
        [{"id":"\(workspaceID)","mode":"home","name":"Home brewery",\
        "region":"us","status":"active",\
        "permissions":["recipe.read","field.view"]}]
        """
    }

    private var settingsBody: String {
        """
        {"settings":{"color_unit":"srm","gravity_unit":"sg"},"version":1,\
        "updated_at":"2026-11-13T10:00:00Z"}
        """
    }

    private var recipeBody: String {
        """
        {"id":"record-1","name":"Pale ale","is_locked":false,"tag_ids":[],"is_favorite":false,\
        "created_at":"2026-11-13T10:00:00Z","updated_at":"2026-11-13T10:00:00Z","version":1}
        """
    }

    private var scannedDocumentBody: String {
        """
        {"id":"record-1","form_type":"brew_log","content_type":"application/pdf","size_bytes":1024,\
        "sha256":"00","legal_hold":false,"created_at":"2026-11-13T10:00:00Z",\
        "updated_at":"2026-11-13T10:00:00Z","version":1}
        """
    }

    private func json(_ value: String) -> (HTTPResponse, HTTPBody?) {
        response(status: .ok, body: value)
    }

    private func response(
        status: HTTPResponse.Status,
        body: String
    ) -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = "application/json"
        return (response, HTTPBody(body))
    }
}

struct IPadE01E10ServiceTests {
    @Test func everyScreenLoadsItsDeclaredOverviewAPIs() async throws {
        let expected: [IPadScreenKey: Set<String>] = [
            .e01: ["equipment_list", "style_guide_list", "style_list"],
            .e02: ["recipe_list"], .e03: ["recipe_list"],
            .e04: ["batch_list"], .e05: ["scanned_document_list"], .e06: ["batch_list"],
            .e07: ["stock_totals", "stock_lot_list", "shopping_list"],
            .e08: ["settings_get", "meta_modules_get"], .e09: ["vessels_list", "batch_list"],
            .e10: ["me_session_get", "equipment_list"],
        ]
        for screen in IPadScreenKey.allCases {
            let transport = ScreenPackageTransport()
            let service = LiveIPadE01E10Service(
                api: APIClient(
                    serverURL: URL(string: "https://api.example.test")!,
                    transport: transport
                )
            )
            _ = try await service.overview(screen)
            let operations = Set(await transport.operations).subtracting(["me_session_get"])
            #expect(operations == (expected[screen] ?? []).subtracting(["me_session_get"]))
        }
    }

    @Test func recipeWizardLoadsAllServerOptions() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.overview(.e01)
        #expect(snapshot.sections.count == 3)
        #expect(snapshot.isEmpty)
        let paths = await transport.paths
        #expect(paths.contains(where: { $0.contains("/equipment") }))
        #expect(paths.contains(where: { $0.contains("/style-guides") }))
        #expect(paths.contains(where: { $0.contains("/styles") }))
    }

    @Test func brewDayAcceptsMissingOptionalPackage() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.detail(.e04, recordID: "batch-1")
        #expect(snapshot.sections.count == 1)
        let paths = await transport.paths
        #expect(paths.contains(where: { $0.contains("/steps") }))
        #expect(paths.contains(where: { $0.contains("/brew-day-package") }))
    }

    @Test func recipeDetailProjectsServerRecord() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        let snapshot = try await service.detail(.e02, recordID: "record-1")
        #expect(snapshot.sections.first?.records.first?.id == "record-1")
        #expect(snapshot.sections.first?.records.first?.title == "Pale ale")
        #expect(snapshot.sections.first?.records.first?.fields.contains {
            $0.label == IPadText.fieldLabel("version") && $0.value == "1"
        } == true)
    }

    @Test func recipeEditorLoadsRecipeListAndProjectsRecipeDetail() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        let overview = try await service.overview(.e02)
        #expect(overview.sections.map(\.title) == [IPadText.section(.recipes)])
        let detail = try await service.detail(.e02, recordID: "record-1")
        #expect(detail.sections.first?.records.first?.id == "record-1")
        #expect(detail.sections.first?.records.first?.title == "Pale ale")
        let operations = Set(await transport.operations).subtracting(["me_session_get"])
        #expect(operations == ["recipe_list", "recipe_get"])
    }

    @Test func measurementDetailRequestsTheConfiguredPageSize() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
        _ = try await service.detail(.e06, recordID: "record-1")
        let paths = await transport.paths
        #expect(paths.contains {
            $0.contains("/batches/record-1/measurements") && $0.contains("limit=200")
        })
    }

    @Test func settingsLoadWorkspaceValuesAndModuleState() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.overview(.e08)
        #expect(snapshot.sections.count == 2)
        #expect(snapshot.sections[0].records.first?.fields == [
            IPadRecordField(label: IPadText.fieldLabel("color_unit"), value: "srm"),
            IPadRecordField(label: IPadText.fieldLabel("gravity_unit"), value: "sg"),
        ])
        #expect(snapshot.sections[1].records.first?.title == "core")
        #expect(
            snapshot.sections[1].records.first?.fields.contains {
                $0.label == IPadText.fieldLabel("enabled")
            } == true
        )
    }

    @Test func boilScheduleOverviewUsesRecipeListOnly() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.overview(.e03)
        #expect(snapshot.sections.count == 1)
        #expect(snapshot.sections[0].title == IPadText.section(.recipes))
        #expect(snapshot.isEmpty)
        let operations = Set(await transport.operations).subtracting(["me_session_get"])
        #expect(operations == ["recipe_list"])
        let paths = await transport.paths
        #expect(paths.contains {
            $0.contains("/recipes") && $0.contains("limit=50")
        })
    }

    @Test func boilScheduleDetailUsesRecipeGetOnly() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.detail(.e03, recordID: "record-1")
        #expect(snapshot.sections.count == 1)
        #expect(snapshot.sections[0].title == IPadText.section(.boilSchedule))
        let record = try #require(snapshot.sections[0].records.first)
        #expect(record.id == "record-1")
        #expect(record.title == "Pale ale")
        #expect(record.fields.contains {
            $0.label == IPadText.fieldLabel("version") && $0.value == "1"
        })
        let operations = Set(await transport.operations).subtracting(["me_session_get"])
        #expect(operations == ["recipe_get"])
        let paths = await transport.paths.filter { $0 != "/v1/me/session" }
        #expect(paths.allSatisfy { $0.contains("/workspaces/0192f1c0-7a3b-7000-8000-00000000000c/") })
        #expect(paths.allSatisfy { $0.contains("/record-1") })
    }

    @Test func firstLaunchShowsAccountWorkspaceAndEquipment() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.overview(.e10)
        #expect(snapshot.sections.map(\.title) == [
            IPadText.section(.account),
            IPadText.section(.workspaces),
            IPadText.section(.equipment),
        ])
        let account = snapshot.sections[0].records.first
        #expect(account?.summary == IPadText.state("signed_in"))
        #expect(account?.fields.contains {
            $0.label == IPadText.fieldLabel("contact_email") && $0.value == "a@example.com"
        } == true)
        let workspace = snapshot.sections[1].records.first
        #expect(workspace?.fields.contains {
            $0.label == IPadText.fieldLabel("mode") && $0.value == "home"
        } == true)
        #expect(workspace?.fields.contains {
            $0.label == IPadText.fieldLabel("region") && $0.value == "us"
        } == true)
        let operations = Set(await transport.operations)
        #expect(operations == ["me_session_get", "equipment_list"])
    }

    @Test func firstLaunchWorksWithoutAWorkspace() async throws {
        let transport = ScreenPackageTransport(hasWorkspace: false)
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.overview(.e10)
        #expect(!snapshot.isEmpty)
        #expect(snapshot.sections.map(\.title) == [
            IPadText.section(.account),
            IPadText.section(.workspaces),
        ])
        let operations = Set(await transport.operations)
        #expect(operations == ["me_session_get"])
        let paths = await transport.paths
        #expect(!paths.contains { $0.contains("/equipment") })
    }

    @Test func everyDetailScreenUsesItsDetailAPI() async throws {
        let expected: [IPadScreenKey: Set<String>] = [
            .e02: ["recipe_get"], .e03: ["recipe_get"],
            .e04: ["batchstep_list", "brewdaypackage_latest"],
            .e05: ["scanned_document_get"], .e06: ["measurement_list"],
        ]
        for screen in IPadScreenKey.allCases.filter({ $0.hasDetail(for: "record-1") }) {
            let transport = ScreenPackageTransport()
            let service = LiveIPadE01E10Service(
                api: APIClient(
                    serverURL: URL(string: "https://api.example.test")!,
                    transport: transport
                )
            )
            _ = try await service.detail(screen, recordID: "record-1")
            let operations = Set(await transport.operations).subtracting(["me_session_get"])
            #expect(operations == expected[screen])
            let paths = await transport.paths.filter { $0 != "/v1/me/session" }
            #expect(paths.allSatisfy { $0.contains("/workspaces/0192f1c0-7a3b-7000-8000-00000000000c/") })
            #expect(paths.allSatisfy { $0.contains("/record-1") })
        }
    }

    @Test func paperScreenListsScannedDocumentsOnly() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.overview(.e05)
        #expect(snapshot.sections.count == 1)
        #expect(snapshot.sections.first?.title == IPadText.section(.documents))
        let operations = Set(await transport.operations).subtracting(["me_session_get"])
        #expect(operations == Set(["scanned_document_list"]))
        let paths = await transport.paths
        #expect(paths.contains { $0.contains("/scanned-documents") })
    }

    @Test func scannedDocumentDetailProjectsPaperFields() async throws {
        let transport = ScreenPackageTransport()
        let service = LiveIPadE01E10Service(
            api: APIClient(
                serverURL: URL(string: "https://api.example.test")!,
                transport: transport
            )
        )
        let snapshot = try await service.detail(.e05, recordID: "record-1")
        let record = snapshot.sections.first?.records.first
        #expect(snapshot.sections.count == 1)
        #expect(snapshot.sections.first?.title == IPadText.section(.documents))
        #expect(record?.id == "record-1")
        #expect(record?.fields.contains {
            $0.label == IPadText.fieldLabel("form_type") && $0.value == "brew_log"
        } == true)
        #expect(record?.fields.contains {
            $0.label == IPadText.fieldLabel("content_type") && $0.value == "application/pdf"
        } == true)
        #expect(record?.fields.contains {
            $0.label == IPadText.fieldLabel("sha256") && $0.value == "00"
        } == true)
        #expect(record?.fields.contains {
            $0.label == IPadText.fieldLabel("legal_hold")
                && $0.value == IPadText.boolean(false)
        } == true)
    }
}
