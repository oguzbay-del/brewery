import Observation
import SwiftUI

/// One reading of a batch, as the server sent it.
struct FermentationReading: Identifiable, Equatable, Sendable {
    let id: String
    let kind: String
    let value: Double
    let measuredAt: Date?
    let source: String

    var title: String {
        ["sg", "temp_c", "ph"].contains(kind) ? UiText.text("fermentation.kind_\(kind)") : PhoneLiveRead.words(kind)
    }

    var sourceTitle: String {
        ["manual", "paper", "device"].contains(source)
            ? UiText.text("fermentation.source_\(source)")
            : PhoneLiveRead.words(source)
    }

    var valueText: String {
        switch kind {
        case "sg": UiText.quantity(value, unitCode: "sg")
        case "temp_c": UiText.quantity(value, unitCode: "c")
        default: UiText.number(value)
        }
    }
}

struct FermentationReadings: Equatable, Sendable {
    /// Newest first.
    let readings: [FermentationReading]
    let chart: FermentationChartData?
}

/// The kinds that the user can enter here, in SI units.
enum FermentationEntryKind: String, CaseIterable, Identifiable, Sendable {
    case gravity = "sg"
    case temperature = "temp_c"
    case acidity = "ph"

    var id: String { rawValue }
}

protocol FermentationReadingsService: Sendable {
    func readings(batchID: String) async throws -> FermentationReadings
    /// A retry of the same reading must send the same `id`, so the server stores it once.
    func add(batchID: String, id: String, kind: FermentationEntryKind, value: Double, at: Date) async throws
}

/// The content of one typed reading.
struct FermentationReadingDraft: Equatable, Sendable {
    let kind: FermentationEntryKind
    let value: Double
    let measuredAt: Date
}

/// `measurement_list` and `measurement_create`; the chart and its profile target are the ones of
/// the iPad E06 service.
struct LiveFermentationReadingsService: FermentationReadingsService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func readings(batchID: String) async throws -> FermentationReadings {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let data = try await PhoneLiveRead.capture {
            var query = Operations.measurement_list.Input.Query()
            query.limit = 200
            // Without a sort the server gives the oldest page; the screen needs the newest readings.
            query.sort = "-measured_at"
            let output = try await api.client.measurement_list(
                .init(path: .init(workspace_id: workspaceID, id: batchID), query: query)
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let charts = LiveIPadE01E10Service(api: api, workspace: workspace)
        return FermentationReadings(
            readings: Self.decode(try PhoneLiveRead.items(data)),
            chart: await charts.fermentationChart(workspaceID: workspaceID, batchID: batchID, measurements: data)
        )
    }

    func add(batchID: String, id: String, kind: FermentationEntryKind, value: Double, at: Date) async throws {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let item = Components.Schemas.NewMeasurement(
            id: id,
            kind: kind.rawValue,
            measured_at: at,
            package_id: nil,
            source: "manual",
            value: value
        )
        let output = try await api.client.measurement_create(
            .init(path: .init(workspace_id: workspaceID, id: batchID), body: .json(.init(items: [item])))
        )
        guard case .ok = output else { throw APIError.unexpected(status: 0) }
    }

    static func decode(_ items: [[String: Any]]) -> [FermentationReading] {
        let readings = items.compactMap { item -> FermentationReading? in
            guard let id = item["id"] as? String,
                  let kind = item["kind"] as? String,
                  let value = (item["value"] as? NSNumber)?.doubleValue
            else { return nil }
            return FermentationReading(
                id: id,
                kind: kind,
                value: value,
                measuredAt: PhoneLiveRead.date(item["measured_at"]),
                source: item["source"] as? String ?? "manual"
            )
        }
        return readings.sorted { ($0.measuredAt ?? .distantPast) > ($1.measuredAt ?? .distantPast) }
    }
}

@MainActor
@Observable
final class FermentationReadingsStore {
    let batchID: String
    private(set) var load: DailyLoad<FermentationReadings> = .loading
    private(set) var isSaving = false
    private(set) var saveFailed = false
    var kind = FermentationEntryKind.gravity
    var valueText = ""
    var measuredAt = Date()

    @ObservationIgnored private let service: any FermentationReadingsService
    @ObservationIgnored private var readingID = DraftIdentity<FermentationReadingDraft, String>()

    init(service: any FermentationReadingsService, batchID: String) {
        self.service = service
        self.batchID = batchID
    }

    var canSubmit: Bool { !isSaving && DailyInput.number(valueText) != nil }

    func reload() async {
        load = .loading
        do {
            load = .ready(try await service.readings(batchID: batchID))
        } catch is CancellationError {
            return
        } catch {
            load = .failure(error)
        }
    }

    func submit() async {
        guard !isSaving, let value = DailyInput.number(valueText) else { return }
        isSaving = true
        defer { isSaving = false }
        saveFailed = false
        let draft = FermentationReadingDraft(kind: kind, value: value, measuredAt: measuredAt)
        let id = readingID.identity(for: draft) { UUID().uuidString.lowercased() }
        do {
            try await service.add(batchID: batchID, id: id, kind: draft.kind, value: value, at: draft.measuredAt)
        } catch {
            saveFailed = true
            return
        }
        readingID.clear()
        valueText = ""
        // A failed read after the save keeps the rows on the screen.
        if let readings = try? await service.readings(batchID: batchID) {
            load = .ready(readings)
        }
    }
}

/// E06 (`pane-fe`): chart and readings of a batch. The iPad also adds a reading; on the iPhone the
/// screen is read only (measurement entry is on the brew day).
struct FermentationReadingsView: View {
    let allowsEntry: Bool

    @State private var store: FermentationReadingsStore

    init(live: AppLive, batchID: String, allowsEntry: Bool) {
        self.allowsEntry = allowsEntry
        let service = LiveFermentationReadingsService(api: live.api, workspace: live.workspace)
        _store = State(initialValue: FermentationReadingsStore(service: service, batchID: batchID))
    }

    var body: some View {
        DailyLoadView(load: store.load, retry: { Task { await store.reload() } }, content: { list($0) })
            .navigationTitle(UiText.text("fermentation.title"))
            .task { await store.reload() }
            .accessibilityIdentifier("e06.screen")
    }

    private func list(_ data: FermentationReadings) -> some View {
        List {
            if let chart = data.chart {
                Section {
                    FermentationChartView(data: chart)
                }
            }
            if allowsEntry {
                entry
            }
            Section {
                if data.readings.isEmpty {
                    Text(UiText.text("fermentation.empty"))
                        .foregroundStyle(DemlemeColor.label2)
                }
                ForEach(data.readings) { row($0) }
            }
        }
        .listStyle(.insetGrouped)
        .refreshable { await store.reload() }
    }

    private var entry: some View {
        Section {
            if store.saveFailed {
                Callout(tone: .error, title: UiText.text("fermentation.submit_error"))
            }
            Picker(UiText.text("fermentation.type_label"), selection: $store.kind) {
                ForEach(FermentationEntryKind.allCases) { kind in
                    Text(UiText.text("fermentation.kind_\(kind.rawValue)")).tag(kind)
                }
            }
            TextField(UiText.text("fermentation.value_label"), text: $store.valueText)
                .keyboardType(.decimalPad)
            DatePicker(UiText.text("fermentation.date_label"), selection: $store.measuredAt)
            Button(UiText.text("fermentation.submit")) {
                Task { await store.submit() }
            }
            .disabled(!store.canSubmit)
            .accessibilityIdentifier("e06.submit")
        }
    }

    private func row(_ reading: FermentationReading) -> some View {
        LabeledContent {
            Text(reading.valueText)
                .monospacedDigit()
        } label: {
            Text(reading.title)
            Text(
                [reading.measuredAt.map { PhoneLiveRead.dateTime($0) }, reading.sourceTitle]
                    .compactMap(\.self)
                    .joined(separator: " · ")
            )
        }
        .accessibilityIdentifier("e06.reading.\(reading.id)")
    }
}
