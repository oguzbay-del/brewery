import SwiftUI

struct IPadE26ReportsView: View {
    @State private var store: IPadE26ReportsStore
    @State private var newDashboardName = ""
    @State private var dashboardNames: [String: String] = [:]

    @MainActor
    init(service: any IPadE26ReportsService) {
        _store = State(initialValue: IPadE26ReportsStore(service: service))
    }

    var body: some View {
        DeliveryScreen(
            title: DeliveryText(key: "e26.title", fallback: "Reports"),
            accessibilityID: "screen.e26"
        ) {
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                    definitionsSection
                    runSection
                    dashboardsSection
                }
            }
            .refreshable { await store.load() }
        }
        .task { await store.load() }
    }

    @ViewBuilder
    private var definitionsSection: some View {
        sectionHeader("e26.definitions.title", "Report definitions")
        if store.permissionDenied {
            permissionView
        } else {
            DeliveryStateView(
                state: store.definitions,
                loading: DeliveryText(
                    key: "e26.definitions.loading",
                    fallback: "Loading report definitions"
                ),
                empty: DeliveryText(
                    key: "e26.definitions.empty",
                    fallback: "No report definitions"
                ),
                failure: DeliveryText(
                    key: "e26.definitions.failed",
                    fallback: "The report definitions did not load"
                )
            ) { definitions in
                VStack(spacing: DemlemeMetric.space2) {
                    ForEach(definitions) { definition in
                        definitionRow(definition)
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var runSection: some View {
        if let run = store.latestRun {
            sectionHeader("e26.run.title", "Latest report run")
            runSummary(run)
            Button {
                Task { await store.refreshRun() }
            } label: {
                Text(text("e26.run.refresh", "Refresh the run"))
            }
            .buttonStyle(.gristoraSecondary)
            .accessibilityIdentifier("e26.run.refresh")
        }
        if store.runFailed {
            runFailure
        }
    }

    @ViewBuilder
    private var dashboardsSection: some View {
        sectionHeader("e26.dashboards.title", "Dashboards")
        if store.permissionDenied {
            permissionView
        } else {
            DeliveryStateView(
                state: store.dashboards,
                loading: DeliveryText(
                    key: "e26.dashboards.loading",
                    fallback: "Loading dashboards"
                ),
                empty: DeliveryText(
                    key: "e26.dashboards.empty",
                    fallback: "No dashboards"
                ),
                failure: DeliveryText(
                    key: "e26.dashboards.failed",
                    fallback: "The dashboards did not load"
                )
            ) { dashboards in
                VStack(spacing: DemlemeMetric.space2) {
                    ForEach(dashboards) { dashboard in
                        dashboardRow(dashboard)
                    }
                }
            }
            createDashboardRow
        }
    }

    private var permissionView: some View {
        StateView(
            kind: .permission,
            title: text("e26.permission.title", "Permission needed"),
            message: text(
                "e26.permission.message",
                "Ask a workspace owner to give you the report permission."
            )
        )
    }

    private func sectionHeader(_ key: String, _ fallback: String) -> some View {
        Text(text(key, fallback))
            .font(.headline)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func runSummary(_ run: ReportRun) -> some View {
        DeliveryFieldGrid(fields: runFields(run))
    }

    private var runFailure: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(text("e26.run.failed", "The report run did not start"))
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label)
            if let requestID = store.runRequestID {
                Text(requestID)
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
                    .textSelection(.enabled)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("e26.run.failed")
    }

    private func definitionRow(_ definition: ReportDefinition) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(definition.title)
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
            if definition.kind.isEmpty == false {
                Text(definition.kind)
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
            Button {
                Task { await store.runReport(definition) }
            } label: {
                Text(text("e26.definitions.run", "Run the report"))
            }
            .buttonStyle(.gristoraSecondary)
            .disabled(store.runningDefinitionID != nil)
            .accessibilityIdentifier("e26.run.definition.\(definition.id)")
        }
        .padding(DemlemeMetric.space3)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
    }

    private func runFields(_ run: ReportRun) -> [DeliveryLabelValue] {
        var fields: [DeliveryLabelValue] = []
        if let title = definitionTitle(for: run.definitionID) {
            fields.append(
                DeliveryLabelValue(
                    id: "run.definition",
                    label: DeliveryText(key: "e26.run.definition", fallback: "Report"),
                    value: title
                )
            )
        }
        fields.append(
            DeliveryLabelValue(
                id: "run.status",
                label: DeliveryText(key: "e26.run.status", fallback: "Status"),
                value: run.status
            )
        )
        fields.append(
            DeliveryLabelValue(
                id: "run.format",
                label: DeliveryText(key: "e26.run.format", fallback: "Format"),
                value: run.format
            )
        )
        if let sizeBytes = run.sizeBytes {
            fields.append(
                DeliveryLabelValue(
                    id: "run.size",
                    label: DeliveryText(key: "e26.run.size", fallback: "Size"),
                    value: String(sizeBytes),
                    unit: text("e26.run.size.unit", "bytes")
                )
            )
        }
        return fields
    }

    private func definitionTitle(for id: String) -> String? {
        if case let .ready(definitions) = store.definitions {
            return definitions.first(where: { $0.id == id })?.title
        }
        return nil
    }

    private func dashboardRow(_ dashboard: DashboardViewItem) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            HStack(spacing: DemlemeMetric.space2) {
                Text(dashboard.name)
                    .font(.headline)
                    .foregroundStyle(DemlemeColor.label)
                if dashboard.isDefault {
                    Text(text("e26.dashboards.default", "Default"))
                        .font(.caption)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
            TextField(
                text("e26.dashboards.name", "Dashboard name"),
                text: dashboardNameBinding(dashboard)
            )
            .textFieldStyle(.roundedBorder)
            .accessibilityIdentifier("e26.dashboards.name.\(dashboard.id)")
            HStack(spacing: DemlemeMetric.space2) {
                Button {
                    Task { await save(dashboard) }
                } label: {
                    Text(text("e26.dashboards.save", "Save"))
                }
                .buttonStyle(.gristoraSecondary)
                .accessibilityIdentifier("e26.dashboards.save.\(dashboard.id)")

                Button(role: .destructive) {
                    Task { await store.deleteDashboard(dashboard) }
                } label: {
                    Text(text("e26.dashboards.delete", "Delete"))
                }
                .accessibilityIdentifier("e26.dashboards.delete.\(dashboard.id)")
            }
        }
        .padding(DemlemeMetric.space3)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
    }

    private var createDashboardRow: some View {
        HStack(spacing: DemlemeMetric.space2) {
            TextField(
                text("e26.dashboards.new", "New dashboard name"),
                text: $newDashboardName
            )
            .textFieldStyle(.roundedBorder)
            .accessibilityIdentifier("e26.dashboards.new")

            Button {
                let name = newDashboardName.trimmingCharacters(in: .whitespacesAndNewlines)
                guard name.isEmpty == false else { return }
                newDashboardName = ""
                Task { await store.createDashboard(named: name) }
            } label: {
                Text(text("e26.dashboards.create", "Create"))
            }
            .buttonStyle(.gristoraSecondary)
            .disabled(
                newDashboardName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
            )
            .accessibilityIdentifier("e26.dashboards.create")
        }
    }

    private func dashboardNameBinding(_ dashboard: DashboardViewItem) -> Binding<String> {
        Binding(
            get: { dashboardNames[dashboard.id] ?? dashboard.name },
            set: { dashboardNames[dashboard.id] = $0 }
        )
    }

    private func save(_ dashboard: DashboardViewItem) async {
        let name = (dashboardNames[dashboard.id] ?? dashboard.name)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard name.isEmpty == false else { return }
        await store.updateDashboard(dashboard, name: name)
    }

    private func text(_ key: String, _ fallback: String) -> String {
        DeliveryText(key: key, fallback: fallback).localized()
    }
}

#if DEBUG
private struct PreviewIPadE26ReportsService: IPadE26ReportsService {
    func definitions() async throws -> [ReportDefinition] {
        [
            ReportDefinition(
                id: "def-1",
                title: "Batch summary",
                kind: "dashboard",
                formats: ["json", "csv"]
            )
        ]
    }

    func createRun(_ request: ReportRunRequest) async throws -> ReportRun {
        ReportRun(
            id: "run-1",
            definitionID: request.reportDefinitionID,
            status: "queued",
            format: request.format,
            sizeBytes: nil,
            createdAt: "2026-11-20T10:00:00Z"
        )
    }

    func run(id: String) async throws -> ReportRun {
        ReportRun(
            id: id,
            definitionID: "def-1",
            status: "ready",
            format: "json",
            sizeBytes: 2048,
            createdAt: "2026-11-20T10:00:00Z"
        )
    }

    func dashboards() async throws -> [DashboardViewItem] {
        [DashboardViewItem(id: "dash-1", name: "Production", isDefault: true, version: 1)]
    }

    func createDashboard(_ draft: DashboardViewDraft) async throws -> DashboardViewItem {
        DashboardViewItem(id: "dash-2", name: draft.name, isDefault: false, version: 1)
    }

    func updateDashboard(
        _ item: DashboardViewItem,
        draft: DashboardViewDraft
    ) async throws -> DashboardViewItem {
        DashboardViewItem(
            id: item.id,
            name: draft.name,
            isDefault: item.isDefault,
            version: item.version + 1
        )
    }

    func deleteDashboard(_: DashboardViewItem) async throws {}
}

#Preview("E26 reports") {
    NavigationStack {
        IPadE26ReportsView(service: PreviewIPadE26ReportsService())
    }
}
#endif
