import SwiftUI

/// The batch cost report (`batch_cost_report`). The server calculates each cost, the median and
/// the deviation. A money value is a decimal text.
struct BatchCostReport: Decodable, Equatable, Sendable {
    struct Batch: Decodable, Equatable, Identifiable, Sendable {
        let batchId: String
        let code: String
        let name: String
        let recipeName: String
        let date: String
        /// `ok`, or the reason that the batch is not in the figures.
        let status: String
        let volumeL: Double?
        /// True for the packaged volume, false for the batch volume.
        let packaged: Bool
        let totalCost: String?
        let costPerL: String?
        let deviationPct: String?
        let outlier: Bool
        let estimated: Bool

        var id: String { batchId }
        var title: String { name.isEmpty ? code : "\(code) · \(name)" }
        var isCounted: Bool { status == "ok" }
    }

    struct Recipe: Decodable, Equatable, Identifiable, Sendable {
        let id: String
        let name: String
    }

    let from: String
    let to: String
    let currency: String?
    let costPerL: String?
    let totalCost: String?
    let volumeL: String?
    let thresholdPct: String
    let truncated: Bool
    /// Oldest first.
    let batches: [Batch]
    let recipes: [Recipe]
}

enum BatchCostRange: String, CaseIterable, Identifiable, Sendable {
    case quarter
    case year
    case all

    var id: String { rawValue }

    /// The first day of the range. The server default is 12 months.
    func start(today: Date) -> String? {
        switch self {
        case .quarter:
            let calendar = Calendar(identifier: .gregorian)
            return calendar.date(byAdding: .day, value: -91, to: today).map { PurchasingFormat.string(from: $0) }
        case .year:
            return nil
        case .all:
            return "2000-01-01"
        }
    }
}

/// Display text of the decimal texts of the server.
enum BatchCostFormat {
    static func money(_ value: String?, currency: String?, digits: Int = 2) -> String {
        guard let value, let amount = Decimal(string: value, locale: Locale(identifier: "en_US_POSIX")) else {
            return "–"
        }
        guard let currency else { return amount.formatted(Decimal.FormatStyle().precision(.fractionLength(digits))) }
        return amount.formatted(Decimal.FormatStyle.Currency(code: currency).precision(.fractionLength(digits)))
    }

    static func percent(_ value: String, locale: KatalogLocale = .device) -> String {
        guard let number = Double(value) else { return value }
        let sign = number > 0 ? "+" : ""
        return "\(sign)\(UiText.number(number, locale: locale)) %"
    }
}

protocol BatchCostService: Sendable {
    func report(from: String?, recipeID: String?) async throws -> BatchCostReport
}

struct LiveBatchCostService: BatchCostService {
    let api: APIClient
    let workspace: WorkspaceResolver

    func report(from: String?, recipeID: String?) async throws -> BatchCostReport {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let api = api
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.batch_cost_report(
                .init(
                    path: .init(workspace_id: workspaceID),
                    query: .init(from: from, recipe_id: recipeID)
                )
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(BatchCostReport.self, from: data)
    }
}

/// E26 on the iPad: the litre cost of the completed batches. It needs `cost.view`.
struct BatchCostView: View {
    let service: any BatchCostService

    @State private var loader = RecordLoader<BatchCostReport>()
    @State private var filter = Filter(range: .year, recipeID: "")

    private struct Filter: Equatable {
        var range: BatchCostRange
        /// Empty: all recipes.
        var recipeID: String
    }

    var body: some View {
        DailyLoadView(load: loader.load, retry: { Task { await load() } }, content: { list($0) })
            .navigationTitle(RecordText.text("batch_cost.title"))
            .background(DemlemeColor.bg)
            .task(id: filter) { await load() }
            .accessibilityIdentifier("screen.e26.cost")
    }

    private func list(_ report: BatchCostReport) -> some View {
        List {
            filterSection(report)
            if report.batches.isEmpty {
                Text(RecordText.text("batch_cost.empty"))
                    .foregroundStyle(DemlemeColor.label2)
            } else {
                summarySection(report)
                Section {
                    ForEach(report.batches.reversed()) { batch in
                        row(batch, currency: report.currency)
                    }
                } footer: {
                    Text(
                        [RecordText.text("batch_cost.note"), report.truncated ? truncatedText : nil]
                            .compactMap { $0 }
                            .joined(separator: " ")
                    )
                }
            }
        }
        .listStyle(.insetGrouped)
        .refreshable { await load() }
    }

    private var truncatedText: String { RecordText.text("batch_cost.truncated") }

    private func filterSection(_ report: BatchCostReport) -> some View {
        Section {
            Picker(RecordText.text("batch_cost.range"), selection: range) {
                ForEach(BatchCostRange.allCases) { range in
                    Text(RecordText.text("batch_cost.range_\(range.rawValue)")).tag(range)
                }
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("e26.cost.range")
            Picker(RecordText.text("batch_cost.recipe"), selection: $filter.recipeID) {
                Text(RecordText.text("batch_cost.all_recipes")).tag("")
                ForEach(report.recipes) { recipe in
                    Text(recipe.name).tag(recipe.id)
                }
            }
            .accessibilityIdentifier("e26.cost.recipe")
        } header: {
            Text("\(PurchasingFormat.day(report.from)) – \(PurchasingFormat.day(report.to))")
        }
    }

    /// A recipe of the old range can be absent from the new one.
    private var range: Binding<BatchCostRange> {
        Binding(
            get: { filter.range },
            set: { filter = Filter(range: $0, recipeID: "") }
        )
    }

    private func summarySection(_ report: BatchCostReport) -> some View {
        let counted = report.batches.filter(\.isCounted).count
        return Section {
            LabeledContent(
                RecordText.text("batch_cost.average"),
                value: "\(BatchCostFormat.money(report.costPerL, currency: report.currency)) / L"
            )
            LabeledContent(
                RecordText.text("batch_cost.total"),
                value: BatchCostFormat.money(report.totalCost, currency: report.currency, digits: 0)
            )
            LabeledContent {
                Text(String(report.batches.filter(\.outlier).count))
            } label: {
                Text(RecordText.text("batch_cost.outliers"))
                Text(RecordText.text("batch_cost.outlier_hint", ["threshold": report.thresholdPct]))
            }
            LabeledContent {
                Text(String(report.batches.count - counted))
            } label: {
                Text(RecordText.text("batch_cost.excluded"))
                Text(RecordText.text("batch_cost.excluded_hint"))
            }
        }
    }

    private func row(_ batch: BatchCostReport.Batch, currency: String?) -> some View {
        HStack(alignment: .top, spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(batch.title)
                    .foregroundStyle(DemlemeColor.label)
                Text(Self.details(batch))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
            }
            Spacer(minLength: 0)
            VStack(alignment: .trailing, spacing: DemlemeMetric.space1) {
                if batch.costPerL != nil {
                    Text("\(BatchCostFormat.money(batch.costPerL, currency: currency)) / L")
                        .monospacedDigit()
                }
                if batch.estimated {
                    Text(RecordText.text("batch_cost.estimated"))
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
                deviation(batch)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("e26.cost.\(batch.id)")
    }

    static func details(_ batch: BatchCostReport.Batch) -> String {
        var volume: String?
        if let litres = batch.volumeL {
            let suffix = batch.packaged ? "" : " (\(RecordText.text("batch_cost.not_packaged")))"
            volume = "\(UiText.number(litres)) L\(suffix)"
        }
        return [batch.recipeName, PurchasingFormat.day(batch.date), volume]
            .compactMap { $0 }
            .joined(separator: " · ")
    }

    @ViewBuilder
    private func deviation(_ batch: BatchCostReport.Batch) -> some View {
        if !batch.isCounted {
            StatusBadge(
                tone: .neutral,
                label: RecordText.text("batch_cost.status_\(batch.status)"),
                systemImage: "minus.circle"
            )
        } else if let percent = batch.deviationPct {
            StatusBadge(
                tone: batch.outlier ? .warning : .neutral,
                label: BatchCostFormat.percent(percent),
                systemImage: batch.outlier ? "exclamationmark.triangle.fill" : "equal.circle"
            )
        } else {
            Text(RecordText.text("batch_cost.no_baseline"))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
        }
    }

    private func load() async {
        let service = service
        let from = filter.range.start(today: Date())
        let recipeID = filter.recipeID.isEmpty ? nil : filter.recipeID
        await loader.run { try await service.report(from: from, recipeID: recipeID) }
    }
}
