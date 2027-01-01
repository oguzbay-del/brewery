@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

private actor ReportsTransport: ClientTransport {
    struct RequestRecord: Sendable {
        let method: String
        let path: String
        let body: String
        let idempotencyKey: String?
        let ifMatch: String?
    }

    let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"
    private(set) var records: [RequestRecord] = []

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
        let method = request.method.rawValue
        records.append(
            RequestRecord(
                method: method,
                path: path,
                body: String(data: bodyData, encoding: .utf8) ?? "",
                idempotencyKey: request.headerFields[HTTPField.Name("Idempotency-Key")!],
                ifMatch: request.headerFields[HTTPField.Name("If-Match")!]
            )
        )

        if path.hasPrefix("/v1/me/session") {
            return (json(), HTTPBody(sessionJSON))
        }
        if path.contains("report-definitions") {
            return (json(), HTTPBody(definitionsJSON))
        }
        if path.contains("report-runs") {
            let status: HTTPResponse.Status = method == "POST" ? .accepted : .ok
            return (json(status), HTTPBody(runJSON))
        }
        if path.contains("dashboard-views") {
            if method == "GET" {
                return (json(), HTTPBody(dashboardListJSON))
            }
            if method == "POST" {
                return (json(.created), HTTPBody(dashboardJSON))
            }
            if method == "DELETE" {
                return (HTTPResponse(status: .noContent), nil)
            }
            if method == "PATCH" {
                return (json(), HTTPBody(dashboardJSON))
            }
        }
        throw IPadE26ReportsError.unreadableResponse
    }

    private func json(_ status: HTTPResponse.Status = .ok) -> HTTPResponse {
        var response = HTTPResponse(status: status)
        response.headerFields[.contentType] = "application/json"
        return response
    }

    private var sessionJSON: String {
        """
        {
          "session": {
            "client": "ios",
            "created_at": "2026-11-13T10:00:00Z",
            "csrf_token": "x",
            "expires_at": "2026-11-13T22:00:00Z",
            "id": "0192f1c0-7a3b-7000-8000-00000000000b",
            "step_up_at": null
          },
          "user": {
            "contact_email": "a@example.com",
            "display_name": "A",
            "id": "0192f1c0-7a3b-7000-8000-00000000000a"
          },
          "workspaces": [
            {
              "id": "\(workspaceID)",
              "mode": "business",
              "name": "Brewery",
              "region": "us",
              "status": "active",
              "permissions": ["report.view"],"shares":[]
            }
          ]
        }
        """
    }

    private var definitionsJSON: String {
        """
        {
          "items": [
            {
              "id": "def-1",
              "title": "Batch summary",
              "kind": "dashboard",
              "formats": ["json", "csv"],
              "parameters": []
            }
          ]
        }
        """
    }

    private var runJSON: String {
        """
        {
          "id": "run-1",
          "definition_id": "def-1",
          "status": "ready",
          "format": "json",
          "size_bytes": 12,
          "created_at": "2026-11-20T10:00:00Z"
        }
        """
    }

    private var dashboardListJSON: String {
        """
        {
          "views": [
            {
              "id": "dash-1",
              "name": "Production",
              "is_default": true,
              "version": 1,
              "cards": [],
              "page": "dashboard",
              "scope": "user"
            }
          ]
        }
        """
    }

    private var dashboardJSON: String {
        """
        {
          "id": "dash-1",
          "name": "Production",
          "is_default": true,
          "version": 1,
          "cards": [],
          "page": "dashboard",
          "scope": "user"
        }
        """
    }
}

private func makeReportsService(
    _ transport: ReportsTransport
) -> LiveIPadE26ReportsService {
    LiveIPadE26ReportsService(
        api: APIClient(
            serverURL: URL(string: "https://api.example.test")!,
            transport: transport
        )
    )
}

private struct FailingReportsService: IPadE26ReportsService {
    func definitions() async throws -> [ReportDefinition] {
        throw ProductScreenServiceError.unreadableResponse
    }

    func createRun(_: ReportRunRequest) async throws -> ReportRun {
        throw ProductScreenServiceError.unreadableResponse
    }

    func run(id _: String) async throws -> ReportRun {
        throw ProductScreenServiceError.unreadableResponse
    }

    func dashboards() async throws -> [DashboardViewItem] {
        throw ProductScreenServiceError.unreadableResponse
    }

    func createDashboard(_: DashboardViewDraft) async throws -> DashboardViewItem {
        throw ProductScreenServiceError.unreadableResponse
    }

    func updateDashboard(
        _: DashboardViewItem,
        draft _: DashboardViewDraft
    ) async throws -> DashboardViewItem {
        throw ProductScreenServiceError.unreadableResponse
    }

    func deleteDashboard(_: DashboardViewItem) async throws {
        throw ProductScreenServiceError.unreadableResponse
    }
}

private struct EmptyReportsService: IPadE26ReportsService {
    func definitions() async throws -> [ReportDefinition] { [] }

    func createRun(_: ReportRunRequest) async throws -> ReportRun {
        throw ProductScreenServiceError.unreadableResponse
    }

    func run(id _: String) async throws -> ReportRun {
        throw ProductScreenServiceError.unreadableResponse
    }

    func dashboards() async throws -> [DashboardViewItem] { [] }

    func createDashboard(_: DashboardViewDraft) async throws -> DashboardViewItem {
        throw ProductScreenServiceError.unreadableResponse
    }

    func updateDashboard(
        _: DashboardViewItem,
        draft _: DashboardViewDraft
    ) async throws -> DashboardViewItem {
        throw ProductScreenServiceError.unreadableResponse
    }

    func deleteDashboard(_: DashboardViewItem) async throws {
        throw ProductScreenServiceError.unreadableResponse
    }
}

struct IPadE26ReportsServiceTests {
    @Test func definitionsUseListOperationInWorkspacePath() async throws {
        let transport = ReportsTransport()
        let service = makeReportsService(transport)

        let definitions = try await service.definitions()

        #expect(definitions.map(\.id) == ["def-1"])
        #expect(definitions.map(\.title) == ["Batch summary"])
        #expect(definitions.first?.formats == ["json", "csv"])
        let workspaceID = transport.workspaceID
        let records = await transport.records
        let list = try #require(
            records.last { $0.method == "GET" && $0.path.contains("report-definitions") }
        )
        #expect(list.path.contains(workspaceID))
        #expect(list.idempotencyKey == nil)
        #expect(list.ifMatch == nil)
    }

    @Test func runCreateSendsDefinitionFormatAndParameters() async throws {
        let transport = ReportsTransport()
        let service = makeReportsService(transport)

        let created = try await service.createRun(
            ReportRunRequest(reportDefinitionID: "def-1", format: "json")
        )

        #expect(created.id == "run-1")
        #expect(created.status == "ready")
        #expect(created.definitionID == "def-1")
        #expect(created.sizeBytes == 12)
        let records = await transport.records
        let create = try #require(records.last { $0.path.contains("report-runs") })
        #expect(create.method == "POST")
        #expect(create.idempotencyKey == nil)
        #expect(create.body.contains("definition_id"))
        #expect(create.body.contains("def-1"))
        #expect(create.body.contains("format"))
        #expect(create.body.contains("parameters"))
    }

    @Test func runGetUsesRunIDInPath() async throws {
        let transport = ReportsTransport()
        let service = makeReportsService(transport)

        let run = try await service.run(id: "run-1")

        #expect(run.id == "run-1")
        let records = await transport.records
        let fetch = try #require(records.last)
        #expect(fetch.method == "GET")
        #expect(fetch.path.hasSuffix("/report-runs/run-1"))
    }

    @Test func dashboardsListReadsViewsEnvelope() async throws {
        let transport = ReportsTransport()
        let service = makeReportsService(transport)

        let dashboards = try await service.dashboards()

        #expect(dashboards.map(\.id) == ["dash-1"])
        #expect(dashboards.map(\.isDefault) == [true])
        #expect(dashboards.map(\.version) == [1])
    }

    @Test func dashboardCreateSendsIdempotencyKeyAndRequiredFields() async throws {
        let transport = ReportsTransport()
        let service = makeReportsService(transport)

        let created = try await service.createDashboard(
            DashboardViewDraft(name: "Quality")
        )

        #expect(created.id == "dash-1")
        let records = await transport.records
        let create = try #require(records.last { $0.method == "POST" })
        #expect(create.idempotencyKey != nil)
        #expect(create.body.contains("\"name\""))
        #expect(create.body.contains("Quality"))
        #expect(create.body.contains("\"page\""))
        #expect(create.body.contains("\"scope\""))
        #expect(create.body.contains("\"cards\""))
    }

    @Test func dashboardUpdateSendsIfMatchAndName() async throws {
        let transport = ReportsTransport()
        let service = makeReportsService(transport)
        let item = DashboardViewItem(
            id: "dash-1",
            name: "Production",
            isDefault: true,
            version: 3
        )

        _ = try await service.updateDashboard(
            item,
            draft: DashboardViewDraft(name: "Packaging")
        )

        let records = await transport.records
        let update = try #require(records.last)
        #expect(update.method == "PATCH")
        #expect(update.path.hasSuffix("/dashboard-views/dash-1"))
        #expect(update.idempotencyKey == nil)
        #expect(update.ifMatch == "3")
        #expect(update.body.contains("\"name\""))
        #expect(update.body.contains("Packaging"))
    }

    @Test func dashboardDeleteSendsIfMatchAndID() async throws {
        let transport = ReportsTransport()
        let service = makeReportsService(transport)
        let item = DashboardViewItem(
            id: "dash-1",
            name: "Production",
            isDefault: true,
            version: 4
        )

        try await service.deleteDashboard(item)

        let records = await transport.records
        let deleted = try #require(records.last)
        #expect(deleted.method == "DELETE")
        #expect(deleted.path.hasSuffix("/dashboard-views/dash-1"))
        #expect(deleted.ifMatch == "4")
        #expect(deleted.body.isEmpty)
    }

    @MainActor
    @Test func storeMapsServiceErrorToFailedState() async {
        let store = IPadE26ReportsStore(service: FailingReportsService())

        await store.load()

        switch store.definitions {
        case let .failed(requestID):
            #expect(requestID == nil)
        default:
            Issue.record("expected a failed definition state")
        }
        switch store.dashboards {
        case .failed:
            break
        default:
            Issue.record("expected a failed dashboard state")
        }
        #expect(store.permissionDenied == false)
    }

    @MainActor
    @Test func storeShowsEmptyStateWhenServerReturnsNoRows() async {
        let store = IPadE26ReportsStore(service: EmptyReportsService())

        await store.load()

        switch store.definitions {
        case .empty:
            break
        default:
            Issue.record("expected an empty definition state")
        }
        switch store.dashboards {
        case .empty:
            break
        default:
            Issue.record("expected an empty dashboard state")
        }
    }
}
