@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor ScreenPackageTransport: ClientTransport {
    private let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"
    private(set) var paths: [String] = []

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID _: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        let path = request.path ?? ""
        paths.append(path)
        if path.contains("/brew-day-package") {
            return response(status: .notFound, body: #"{"code":"not_found","status":404}"#)
        }
        return json(body(for: path))
    }

    private func body(for path: String) -> String {
        if path == "/v1/me/session" {
            return """
            {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
            "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
            "user":{"contact_email":"a@example.com","display_name":"A",\
            "id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
            "workspaces":[{"id":"\(workspaceID)","mode":"home","name":"Home brewery",\
            "region":"us","status":"active",\
            "permissions":["recipe.read","field.view"]}]}
            """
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
        for screen in IPadScreenKey.allCases {
            let transport = ScreenPackageTransport()
            let service = LiveIPadE01E10Service(
                api: APIClient(
                    serverURL: URL(string: "https://api.example.test")!,
                    transport: transport
                )
            )
            _ = try await service.overview(screen)
            let paths = await transport.paths
            #expect(!paths.isEmpty, "No API call for \(screen.displayKey)")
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

    @Test func everyDetailScreenUsesItsDetailAPI() async throws {
        for screen in IPadScreenKey.allCases.filter({ $0.hasDetail(for: "record-1") }) {
            let transport = ScreenPackageTransport()
            let service = LiveIPadE01E10Service(
                api: APIClient(
                    serverURL: URL(string: "https://api.example.test")!,
                    transport: transport
                )
            )
            _ = try await service.detail(screen, recordID: "record-1")
            let paths = await transport.paths
            #expect(paths.count >= 2, "No detail boundary call for \(screen.displayKey)")
        }
    }
}
