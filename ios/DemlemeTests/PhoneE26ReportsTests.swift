@testable import Demleme
import Foundation
import Testing

private actor FakeReports: IPadE26ReportsService {
    private var statuses: [String]
    private(set) var requests: [ReportRunRequest] = []

    init(statuses: [String]) {
        self.statuses = statuses
    }

    func definitions() async throws -> [ReportDefinition] {
        [ReportDefinition(id: "production-summary", title: "Summary", kind: "dashboard", formats: ["json", "csv"])]
    }

    func createRun(_ request: ReportRunRequest) async throws -> ReportRun {
        requests.append(request)
        return next()
    }

    func run(id _: String) async throws -> ReportRun {
        next()
    }

    private func next() -> ReportRun {
        let status = statuses.isEmpty ? "running" : statuses.removeFirst()
        let widgets = status == "done"
            ? [ReportWidget(id: "m", kind: "metric", title: "Batches", value: 3)]
            : []
        return ReportRun(
            id: "r", definitionID: "production-summary", status: status, format: "json",
            sizeBytes: nil, createdAt: "2026-12-24T08:00:00Z", widgets: widgets
        )
    }

    func dashboards() async throws -> [DashboardViewItem] { [] }

    func createDashboard(_: DashboardViewDraft) async throws -> DashboardViewItem {
        throw IPadE26ReportsError.unreadableResponse
    }

    func updateDashboard(_: DashboardViewItem, draft _: DashboardViewDraft) async throws -> DashboardViewItem {
        throw IPadE26ReportsError.unreadableResponse
    }

    func deleteDashboard(_: DashboardViewItem) async throws {}
}

@MainActor
struct PhoneE26ReportsTests {
    private let now = Date(timeIntervalSince1970: 1_798_106_400) // 2026-12-24 10:00 UTC

    @Test func readsUntilTheRunIsDone() async throws {
        let service = FakeReports(statuses: ["queued", "done"])
        let store = PhoneE26ReportsStore(service: service, pause: .zero)
        await store.load()
        await store.show(.week, now: now)
        guard case let .done(widgets) = store.summary else {
            Issue.record("no summary: \(store.summary)")
            return
        }
        #expect(widgets.map(\.value) == [3])
        let requests = await service.requests
        let request = try #require(requests.first)
        #expect(request.format == "json")
        #expect(request.parameters.keys.sorted() == ["from", "to"])
    }

    @Test func stopsAfterTheAttempts() async {
        let store = PhoneE26ReportsStore(service: FakeReports(statuses: []), pause: .zero, attempts: 2)
        await store.load()
        await store.show(.today, now: now)
        #expect(store.summary == .pending)
    }

    @Test func givesTheDaysOfThePeriod() throws {
        let zone = try #require(TimeZone(identifier: "UTC"))
        #expect(PhoneReportPeriod.week.parameters(now: now, timeZone: zone)
            == ["from": "2026-12-18", "to": "2026-12-24"])
        #expect(PhoneReportPeriod.today.parameters(now: now, timeZone: zone)
            == ["from": "2026-12-24", "to": "2026-12-24"])
    }

    @Test func namesTheKnownReportIds() {
        #expect(PhoneE26ReportsView.title(id: "batch_count", server: "Batches", locale: .tr) == "Parti sayısı")
        #expect(PhoneE26ReportsView.title(id: "production-summary", server: "x", locale: .tr) == "Üretim özeti")
        #expect(PhoneE26ReportsView.title(id: "other", server: "Server title", locale: .tr) == "Server title")
    }

    @Test func readsAWidgetWithAnotherFieldType() throws {
        let json = #"{"id":"a","kind":"note","title":"T","value":"x","items":[{"foo":1}]}"#
        let widget = try JSONDecoder().decode(ReportWidget.self, from: Data(json.utf8))
        #expect(widget.value == nil)
        #expect(widget.items.isEmpty)
    }
}
