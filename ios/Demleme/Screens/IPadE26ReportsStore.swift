import Foundation
import Observation

@MainActor
@Observable
final class IPadE26ReportsStore {
    private(set) var definitions: DeliveryScreenState<[ReportDefinition]> = .loading
    private(set) var dashboards: DeliveryScreenState<[DashboardViewItem]> = .loading
    private(set) var latestRun: ReportRun?
    private(set) var runRequestID: String?
    private(set) var runFailed = false
    private(set) var runningDefinitionID: String?
    private(set) var permissionDenied = false

    private let service: any IPadE26ReportsService

    init(service: any IPadE26ReportsService) {
        self.service = service
    }

    func load() async {
        permissionDenied = false
        await loadDefinitions()
        await loadDashboards()
    }

    func loadDefinitions() async {
        definitions = .loading
        do {
            let values = try await service.definitions()
            definitions = values.isEmpty ? .empty : .ready(values)
        } catch {
            definitions = .failed(requestID: requestID(for: error))
            markPermissionDenied(for: error)
        }
    }

    func loadDashboards() async {
        dashboards = .loading
        do {
            let values = try await service.dashboards()
            dashboards = values.isEmpty ? .empty : .ready(values)
        } catch {
            dashboards = .failed(requestID: requestID(for: error))
            markPermissionDenied(for: error)
        }
    }

    func runReport(_ definition: ReportDefinition) async {
        runningDefinitionID = definition.id
        runFailed = false
        runRequestID = nil
        defer { runningDefinitionID = nil }
        do {
            latestRun = try await service.createRun(
                ReportRunRequest(
                    reportDefinitionID: definition.id,
                    format: definition.formats.first ?? "json"
                )
            )
        } catch {
            latestRun = nil
            runFailed = true
            runRequestID = requestID(for: error)
            markPermissionDenied(for: error)
        }
    }

    func refreshRun() async {
        guard let runID = latestRun?.id else { return }
        do {
            latestRun = try await service.run(id: runID)
            runFailed = false
            runRequestID = nil
        } catch {
            runFailed = true
            runRequestID = requestID(for: error)
            markPermissionDenied(for: error)
        }
    }

    func createDashboard(named name: String) async {
        do {
            _ = try await service.createDashboard(DashboardViewDraft(name: name))
            await loadDashboards()
        } catch {
            dashboards = .failed(requestID: requestID(for: error))
            markPermissionDenied(for: error)
        }
    }

    func updateDashboard(_ item: DashboardViewItem, name: String) async {
        do {
            _ = try await service.updateDashboard(
                item,
                draft: DashboardViewDraft(name: name)
            )
            await loadDashboards()
        } catch {
            dashboards = .failed(requestID: requestID(for: error))
            markPermissionDenied(for: error)
        }
    }

    func deleteDashboard(_ item: DashboardViewItem) async {
        do {
            try await service.deleteDashboard(item)
            await loadDashboards()
        } catch {
            dashboards = .failed(requestID: requestID(for: error))
            markPermissionDenied(for: error)
        }
    }

    private func requestID(for error: any Error) -> String? {
        APIError.unwrap(error)?.requestId
    }

    private func markPermissionDenied(for error: any Error) {
        guard let apiError = APIError.unwrap(error) else { return }
        if apiError.status == 403 {
            permissionDenied = true
        }
    }
}
