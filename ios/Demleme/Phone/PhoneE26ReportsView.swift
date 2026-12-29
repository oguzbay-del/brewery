import Observation
import SwiftUI

/// The period of a report summary.
enum PhoneReportPeriod: String, CaseIterable, Identifiable, Sendable {
    case today
    case week

    var id: String { rawValue }

    /// The `from` and `to` parameters of the run, as `YYYY-MM-DD` in the device time zone.
    func parameters(now: Date, timeZone: TimeZone = .current) -> [String: String] {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        let start = self == .week ? calendar.date(byAdding: .day, value: -6, to: now) ?? now : now
        return ["from": Self.day(start, calendar: calendar), "to": Self.day(now, calendar: calendar)]
    }

    private static func day(_ date: Date, calendar: Calendar) -> String {
        let parts = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
}

/// Report summaries on the iPhone (E26): one JSON run of the server definition. The server
/// calculates every value; the app only shows the widgets.
@MainActor
@Observable
final class PhoneE26ReportsStore {
    enum Phase: Equatable {
        case loading
        /// No definition that gives a summary.
        case empty
        case ready(ReportDefinition)
        case denied
        case failed
    }

    enum Summary: Equatable {
        case none
        case loading
        case done([ReportWidget])
        /// The run did not finish in time.
        case pending
        case failed
    }

    private(set) var phase = Phase.loading
    private(set) var summary = Summary.none

    @ObservationIgnored private let service: any IPadE26ReportsService
    @ObservationIgnored private let pause: Duration
    @ObservationIgnored private let attempts: Int
    @ObservationIgnored private var generation = 0

    init(service: any IPadE26ReportsService, pause: Duration = .seconds(2), attempts: Int = 30) {
        self.service = service
        self.pause = pause
        self.attempts = attempts
    }

    func load() async {
        phase = .loading
        do {
            let definitions = try await service.definitions()
            let usable = definitions.first { $0.kind == "dashboard" && $0.formats.contains("json") }
            phase = usable.map { Phase.ready($0) } ?? .empty
        } catch {
            phase = Self.isDenied(error) ? .denied : .failed
        }
    }

    func show(_ period: PhoneReportPeriod, now: Date = Date()) async {
        guard case let .ready(definition) = phase else { return }
        generation += 1
        let current = generation
        summary = .loading
        do {
            var run = try await service.createRun(
                ReportRunRequest(
                    reportDefinitionID: definition.id,
                    format: "json",
                    parameters: period.parameters(now: now)
                )
            )
            var remaining = attempts
            while run.isUnfinished, remaining > 0 {
                try await Task.sleep(for: pause)
                run = try await service.run(id: run.id)
                remaining -= 1
            }
            guard current == generation else { return }
            summary = Self.result(of: run)
        } catch {
            guard current == generation else { return }
            if Self.isDenied(error) { phase = .denied }
            summary = .failed
        }
    }

    /// Drops the summary of the previous period.
    func reset() {
        generation += 1
        summary = .none
    }

    private static func result(of run: ReportRun) -> Summary {
        if run.isUnfinished { return .pending }
        return run.status == "done" ? .done(run.widgets) : .failed
    }

    private static func isDenied(_ error: any Error) -> Bool {
        APIError.unwrap(error)?.status == 403
    }
}

/// E26 (`pane-rp`) on the iPhone: report summaries, read only. Dashboards, files and report
/// definitions stay on the iPad and the web.
struct PhoneE26ReportsView: View {
    @State private var store: PhoneE26ReportsStore
    @State private var period = PhoneReportPeriod.week

    init(service: any IPadE26ReportsService) {
        _store = State(initialValue: PhoneE26ReportsStore(service: service))
    }

    /// The server titles are English. A known id has a catalog name; another keeps the title.
    static func title(id: String, server: String, locale: KatalogLocale = .device) -> String {
        let keys = [
            "production-summary": "phone_reports.name_production_summary",
            "batch_count": "phone_reports.name_batch_count",
            "total_volume_l": "phone_reports.name_total_volume",
            "status_counts": "phone_reports.name_status_counts"
        ]
        guard let key = keys[id] else { return server }
        return UiText.text(key, locale: locale, fallback: server)
    }

    var body: some View {
        content
            .navigationTitle(UiText.text("reports.title"))
            .task { await store.load() }
            .accessibilityIdentifier("phone.e26.screen")
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .loading:
            ProgressView(UiText.text("daily.loading"))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        case .empty:
            PhoneStateView(
                content: PhoneStateContent(kind: .empty, title: UiText.text("phone_reports.empty")),
                action: nil
            )
        case .denied:
            StateView(kind: .permission, title: UiText.text("phone_reports.permission"))
        case .failed:
            PhoneStateView(
                content: PhoneStateContent(
                    kind: .error,
                    title: UiText.text("phone_reports.failed"),
                    actionTitle: UiText.text("search.retry")
                ),
                action: { Task { await store.load() } }
            )
        case let .ready(definition):
            report(definition)
        }
    }

    private func report(_ definition: ReportDefinition) -> some View {
        List {
            Section(Self.title(id: definition.id, server: definition.title)) {
                Picker(UiText.text("phone_reports.period"), selection: $period) {
                    Text(UiText.text("phone_reports.today")).tag(PhoneReportPeriod.today)
                    Text(UiText.text("phone_reports.week")).tag(PhoneReportPeriod.week)
                }
                .pickerStyle(.segmented)
                .onChange(of: period) { store.reset() }
                Button(UiText.text("phone_reports.show")) {
                    Task { await store.show(period) }
                }
                .disabled(store.summary == .loading)
                .accessibilityIdentifier("phone.e26.show")
            }
            summarySections
        }
        .listStyle(.insetGrouped)
    }

    @ViewBuilder
    private var summarySections: some View {
        switch store.summary {
        case .none:
            EmptyView()
        case .loading:
            ProgressView(UiText.text("daily.loading"))
                .frame(maxWidth: .infinity)
        case let .done(widgets):
            widgetSections(widgets)
        case .pending:
            Text(UiText.text("phone_reports.pending"))
        case .failed:
            Text(UiText.text("phone_reports.failed"))
        }
    }

    @ViewBuilder
    private func widgetSections(_ widgets: [ReportWidget]) -> some View {
        let metrics = widgets.filter { $0.kind == "metric" && $0.value != nil }
        let breakdowns = widgets.filter { $0.kind == "breakdown" && !$0.items.isEmpty }
        if metrics.isEmpty, breakdowns.isEmpty {
            Text(UiText.text("phone_reports.no_values"))
        }
        if !metrics.isEmpty {
            Section {
                ForEach(metrics) { metric in
                    LabeledContent(Self.title(id: metric.id, server: metric.title), value: metric.valueText())
                }
            }
        }
        ForEach(breakdowns) { breakdown in
            Section(Self.title(id: breakdown.id, server: breakdown.title)) {
                ForEach(breakdown.items, id: \.status) { item in
                    LabeledContent(item.label(), value: String(item.count))
                }
            }
        }
    }
}
