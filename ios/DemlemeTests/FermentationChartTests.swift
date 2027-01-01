@testable import Demleme
import Foundation
import HTTPTypes
import OpenAPIRuntime
import Testing

/// Answers the E06 detail calls with measurements, a batch, its steps and its recipe version.
actor FermentationChartTransport: ClientTransport {
    private let workspaceID = "0192f1c0-7a3b-7000-8000-00000000000c"
    private let versionBody: String
    private let failVersion: Bool
    private(set) var operations: [String] = []

    init(versionBody: String = FermentationChartTransport.profileVersion, failVersion: Bool = false) {
        self.versionBody = versionBody
        self.failVersion = failVersion
    }

    static let profileVersion = """
    {"id":"0192f1c0-7a3b-7000-8000-00000000000d","status":"approved","version":1,\
    "fermentation_snapshot":{"schema_version":1,"steps":[\
    {"name":"Primary","days":7,"temp_c":18},{"name":"Rest","days":2,"temp_c":21}]}}
    """

    func send(
        _ request: HTTPRequest,
        body _: HTTPBody?,
        baseURL _: URL,
        operationID: String
    ) async throws -> (HTTPResponse, HTTPBody?) {
        operations.append(operationID)
        let path = request.path ?? ""
        if path == "/v1/me/session" { return ok(sessionBody) }
        if path.contains("/measurements") { return ok(measurementsBody) }
        if path.hasSuffix("/steps") { return ok(stepsBody) }
        if path.contains("/recipe-versions/") {
            if failVersion {
                var response = HTTPResponse(status: .internalServerError)
                response.headerFields[.contentType] = "application/json"
                return (response, HTTPBody(#"{"code":"internal","status":500}"#))
            }
            return ok(versionBody)
        }
        return ok(batchBody)
    }

    private func ok(_ body: String) -> (HTTPResponse, HTTPBody?) {
        var response = HTTPResponse(status: .ok)
        response.headerFields[.contentType] = "application/json"
        return (response, HTTPBody(body))
    }

    private var sessionBody: String {
        """
        {"session":{"client":"ios","created_at":"2026-11-13T10:00:00Z","csrf_token":"x",\
        "expires_at":"2026-11-13T22:00:00Z","id":"0192f1c0-7a3b-7000-8000-00000000000b","step_up_at":null},\
        "user":{"contact_email":"a@example.com","display_name":"A",\
        "id":"0192f1c0-7a3b-7000-8000-00000000000a"},\
        "workspaces":[{"id":"\(workspaceID)","mode":"home","name":"Home brewery",\
        "region":"us","status":"active","permissions":["recipe.read","field.view"],"shares":[]}]}
        """
    }

    private var measurementsBody: String {
        """
        {"items":[\
        {"id":"m-3","batch_id":"record-1","kind":"sg","value":1.013,"measured_at":"2026-12-05T10:00:00Z",\
        "source":"device"},\
        {"id":"m-1","batch_id":"record-1","kind":"sg","value":1.052,"measured_at":"2026-12-01T10:00:00Z",\
        "source":"manual"},\
        {"id":"m-2","batch_id":"record-1","kind":"temp_c","value":18.5,"measured_at":"2026-12-01T10:00:00Z",\
        "source":"manual"},\
        {"id":"m-4","batch_id":"record-1","kind":"ph","value":4.3,"measured_at":"2026-12-02T10:00:00Z",\
        "source":"manual"}],"next_cursor":null}
        """
    }

    private var stepsBody: String {
        """
        {"items":[{"id":"s-1","batch_id":"record-1","position":6,"kind":"ferment","name":"Ferment",\
        "status":"running","version":1,"actual_start_at":"2026-12-01T08:00:00Z",\
        "planned_start_at":"2026-12-01T09:00:00Z"}],"next_cursor":null}
        """
    }

    private var batchBody: String {
        """
        {"actual_volume_l":null,"code":"B-0002","completed_at":null,\
        "created_at":"2026-11-20T10:00:00Z","deleted_at":null,"engine_version":"1.0.0",\
        "equipment_id":null,"id":"record-1","name":"Pale Ale",\
        "notes":null,"planned_date":null,\
        "recipe_id":"0192f1c0-7a3b-7000-8000-00000000000b",\
        "recipe_version_id":"0192f1c0-7a3b-7000-8000-00000000000d",\
        "recipe_version_number":1,"stage":"fermenting","started_at":"2026-11-30T10:00:00Z",\
        "target_volume_l":20.0,"updated_at":"2026-11-20T10:00:00Z","version":1}
        """
    }
}

struct FermentationChartTests {
    private let day: TimeInterval = 24 * 60 * 60

    private func date(_ text: String) -> Date {
        FermentationChartMapper.date(text)!
    }

    private func service(_ transport: FermentationChartTransport) -> LiveIPadE01E10Service {
        LiveIPadE01E10Service(
            api: APIClient(serverURL: URL(string: "https://api.example.test")!, transport: transport)
        )
    }

    @Test func measurementPageKeepsGravityAndTemperatureInTimeOrder() {
        let data = Data(
            """
            {"items":[\
            {"id":"b","kind":"sg","value":1.02,"measured_at":"2026-12-02T10:00:00.500Z"},\
            {"id":"a","kind":"temp_c","value":19,"measured_at":"2026-12-01T10:00:00Z"},\
            {"id":"c","kind":"ph","value":4.2,"measured_at":"2026-12-01T11:00:00Z"},\
            {"id":"d","kind":"sg","value":"x","measured_at":"2026-12-01T12:00:00Z"},\
            {"id":"e","kind":"sg","value":1.03,"measured_at":"not a date"}]}
            """.utf8
        )
        let points = FermentationChartMapper.points(fromMeasurementPage: data)
        #expect(points.map(\.id) == ["a", "b"])
        #expect(points.map(\.series) == [.temperature, .gravity])
        #expect(points[1].value == 1.02)
        #expect(FermentationChartMapper.points(fromMeasurementPage: Data("[]".utf8)).isEmpty)
    }

    @Test func versionSnapshotGivesTheProfileSteps() {
        let data = Data(
            """
            {"fermentation_snapshot":{"steps":[\
            {"name":"Primary","days":7,"temp_c":18},\
            {"name":"Rest","duration_min":2880,"temp_c":21},\
            {"name":"No temperature","days":3},\
            {"name":"No duration","days":0,"temp_c":2}]}}
            """.utf8
        )
        #expect(FermentationChartMapper.targetSteps(fromVersion: data) == [
            FermentationTargetStep(name: "Primary", days: 7, temperatureC: 18),
            FermentationTargetStep(name: "Rest", days: 2, temperatureC: 21),
        ])
        let empty = Data(#"{"fermentation_snapshot":null}"#.utf8)
        #expect(FermentationChartMapper.targetSteps(fromVersion: empty).isEmpty)
    }

    @Test func profileStartsAtTheFermentStep() {
        let brew = date("2026-11-30T10:00:00Z")
        let actual = Data(
            """
            {"items":[{"kind":"boil","actual_start_at":"2026-11-30T12:00:00Z"},\
            {"kind":"ferment","actual_start_at":"2026-12-01T08:00:00Z",\
            "planned_start_at":"2026-12-01T09:00:00Z"}]}
            """.utf8
        )
        #expect(
            FermentationChartMapper.profileStart(stepsPage: actual, batchStartedAt: brew)
                == date("2026-12-01T08:00:00Z")
        )
        let planned = Data(
            #"{"items":[{"kind":"ferment","planned_start_at":"2026-12-01T09:00:00Z"}]}"#.utf8
        )
        #expect(
            FermentationChartMapper.profileStart(stepsPage: planned, batchStartedAt: brew)
                == date("2026-12-01T09:00:00Z")
        )
        let none = Data(#"{"items":[]}"#.utf8)
        #expect(FermentationChartMapper.profileStart(stepsPage: none, batchStartedAt: brew) == brew)
        #expect(FermentationChartMapper.profileStart(stepsPage: none, batchStartedAt: nil) == nil)
    }

    @Test func segmentsFollowEachOther() {
        let start = date("2026-12-01T00:00:00Z")
        let segments = FermentationChartMapper.segments(
            [
                FermentationTargetStep(name: "Primary", days: 7, temperatureC: 18),
                FermentationTargetStep(name: "Rest", days: 2, temperatureC: 21),
            ],
            start: start
        )
        #expect(segments.map(\.start) == [start, start.addingTimeInterval(7 * day)])
        #expect(segments.map(\.end) == [start.addingTimeInterval(7 * day), start.addingTimeInterval(9 * day)])
        #expect(FermentationChartMapper.segments(
            [FermentationTargetStep(name: "P", days: 7, temperatureC: 18)],
            start: nil
        ).isEmpty)
    }

    @Test func rangeKeepsTheLatestWindowAndCutsTheTarget() {
        let start = date("2026-12-01T00:00:00Z")
        let points = [0.0, 3, 5].enumerated().map { index, days in
            FermentationChartPoint(
                id: "p\(index)",
                series: .gravity,
                date: start.addingTimeInterval(days * day),
                value: 1.05 - days * 0.005
            )
        }
        let data = FermentationChartData(
            points: points,
            targets: [
                FermentationTargetSegment(
                    name: "Primary",
                    start: start,
                    end: start.addingTimeInterval(4.5 * day),
                    temperatureC: 18
                ),
                FermentationTargetSegment(
                    name: "Cold",
                    start: start.addingTimeInterval(6 * day),
                    end: start.addingTimeInterval(9 * day),
                    temperatureC: 2
                ),
            ],
            targetState: .ready
        )
        #expect(data.visiblePoints(in: .all).count == 3)
        #expect(data.visiblePoints(in: .day).map(\.id) == ["p2"])
        #expect(data.visiblePoints(in: .week).count == 3)
        #expect(data.visibleTargets(in: .all).map(\.name) == ["Primary"])
        let cut = data.visibleTargets(in: .day)
        #expect(cut.map(\.name) == ["Primary"])
        #expect(cut.first?.start == start.addingTimeInterval(4 * day))
        #expect(cut.first?.end == start.addingTimeInterval(4.5 * day))
        #expect(data.window(for: .all) == start ... start.addingTimeInterval(5 * day))
        #expect(data.latest(.gravity)?.id == "p2")
        #expect(data.latest(.temperature) == nil)
    }

    @Test func summaryCountsTheVisibleReadings() {
        let start = date("2026-12-01T00:00:00Z")
        let data = FermentationChartData(
            points: [
                FermentationChartPoint(id: "a", series: .gravity, date: start, value: 1.05),
                FermentationChartPoint(id: "b", series: .temperature, date: start, value: 18),
            ],
            targets: [],
            targetState: .missing
        )
        let summary = FermentationChartText.summary(data, range: .all)
        #expect(summary.contains("2"))
        #expect(!summary.isEmpty)
    }

    @Test func detailLoadsTheChartWithTheProfileTarget() async throws {
        let transport = FermentationChartTransport()
        let snapshot = try await service(transport).detail(.e06, recordID: "record-1")
        let chart = try #require(snapshot.fermentationChart)
        #expect(chart.points.map(\.id) == ["m-1", "m-2", "m-3"])
        #expect(chart.targetState == .ready)
        #expect(chart.targets.map(\.temperatureC) == [18, 21])
        #expect(chart.targets.first?.start == date("2026-12-01T08:00:00Z"))
        #expect(snapshot.sections.map(\.title) == [IPadText.section(.measurements)])
        let operations = Set(await transport.operations)
        let expected: Set<String> = ["measurement_list", "batch_get", "batchstep_list", "recipe_version_get"]
        #expect(operations.isSuperset(of: expected))
    }

    @Test func detailWithoutProfileShowsTheChartWithoutTarget() async throws {
        let transport = FermentationChartTransport(versionBody: #"{"id":"v","fermentation_snapshot":null}"#)
        let snapshot = try await service(transport).detail(.e06, recordID: "record-1")
        let chart = try #require(snapshot.fermentationChart)
        #expect(chart.targetState == .missing)
        #expect(chart.targets.isEmpty)
    }

    @Test func profileFailureKeepsTheMeasurements() async throws {
        let transport = FermentationChartTransport(failVersion: true)
        let snapshot = try await service(transport).detail(.e06, recordID: "record-1")
        let chart = try #require(snapshot.fermentationChart)
        #expect(chart.targetState == .unavailable)
        #expect(chart.points.count == 3)
        #expect(!snapshot.sections.isEmpty)
    }
}
