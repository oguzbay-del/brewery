import SwiftUI

// Dashboard rows of the E26 reports screen, split out to keep the view body short.
extension IPadE26ReportsView {
    func dashboardRow(_ dashboard: DashboardViewItem) -> some View {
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

    var createDashboardRow: some View {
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

    func dashboardNameBinding(_ dashboard: DashboardViewItem) -> Binding<String> {
        Binding(
            get: { dashboardNames[dashboard.id] ?? dashboard.name },
            set: { dashboardNames[dashboard.id] = $0 }
        )
    }

    func save(_ dashboard: DashboardViewItem) async {
        let name = (dashboardNames[dashboard.id] ?? dashboard.name)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        guard name.isEmpty == false else { return }
        await store.updateDashboard(dashboard, name: name)
    }
}
