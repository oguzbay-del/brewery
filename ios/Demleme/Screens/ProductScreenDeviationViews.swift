import SwiftUI

/// E43 (`pane-dvx`): the batches, and the deviation records of one batch. An open record can be
/// resolved.
/// The view needs a `NavigationStack` around it.
struct QualityDeviationListView: View {
    let service: any QualityDeviationService

    @State private var store = ProductScreenStore<[DeviationBatch]>()

    var body: some View {
        content
            .navigationTitle(UiText.text("deviation_record.title"))
            .background(DemlemeColor.bg)
            .task { await load() }
            .accessibilityIdentifier("screen.e43")
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(UiText.text("batches.loading"))
        case let .ready(batches):
            if batches.isEmpty {
                ContentUnavailableView(UiText.text("batches.empty"), systemImage: "tray")
                    .accessibilityIdentifier("screen.e43.empty")
            } else {
                List(batches) { batch in
                    NavigationLink {
                        BatchDeviationsView(batch: batch, service: service)
                    } label: {
                        Text("\(batch.code) · \(batch.name)")
                    }
                    .accessibilityIdentifier("screen.e43.batch.\(batch.id)")
                }
            }
        case .signInRequired, .permissionDenied, .notFound, .unavailable, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await load() }
            }
        }
    }

    private func load() async {
        await store.run { [service] in try await service.batches() }
    }
}

struct BatchDeviationsView: View {
    let batch: DeviationBatch
    let service: any QualityDeviationService

    @State private var store = ProductScreenStore<[QualityDeviation]>()

    var body: some View {
        content
            .navigationTitle(batch.code)
            .task { await load() }
            .accessibilityIdentifier("screen.e43.deviations")
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(UiText.text("batch_deviations.loading"))
        case let .ready(deviations):
            if deviations.isEmpty {
                ContentUnavailableView(UiText.text("batch_deviations.empty"), systemImage: "checkmark.circle")
                    .accessibilityIdentifier("screen.e43.deviations.empty")
            } else {
                List(deviations) { deviation in
                    NavigationLink {
                        QualityDeviationDetailView(deviation: deviation, batchID: batch.id, service: service)
                    } label: {
                        LabeledContent(
                            QualityDeviationDisplay.kind(deviation.kind),
                            value: QualityDeviationDisplay.status(deviation.status)
                        )
                    }
                    .accessibilityIdentifier("screen.e43.deviation.\(deviation.id)")
                }
            }
        case .signInRequired, .permissionDenied, .notFound, .unavailable, .failed:
            ProductScreenFailureView(phase: store.phase) {
                Task { await load() }
            }
        }
    }

    private func load() async {
        let id = batch.id
        await store.run { [service] in try await service.deviations(batchID: id) }
    }
}

struct QualityDeviationDetailView: View {
    @State private var store: QualityDeviationResolveStore

    init(deviation: QualityDeviation, batchID: String, service: any QualityDeviationService) {
        _store = State(
            initialValue: QualityDeviationResolveStore(deviation: deviation, batchID: batchID, service: service)
        )
    }

    var body: some View {
        List {
            ForEach(QualityDeviationDisplay.rows(store.deviation), id: \.label) { row in
                LabeledContent(row.label) {
                    Text(row.value)
                        .multilineTextAlignment(.trailing)
                }
            }
            QualityDeviationResolveSection(store: store)
        }
        .navigationTitle(QualityDeviationDisplay.kind(store.deviation.kind))
        .task { await store.start() }
        .accessibilityIdentifier("screen.e43.detail")
    }
}

/// Display text of a deviation record. It formats the server values and calculates nothing.
enum QualityDeviationDisplay {
    struct Row: Equatable {
        let label: String
        let value: String
    }

    static func kind(_ kind: String, locale: KatalogLocale = .device) -> String {
        switch kind {
        case "ingredient_amount":
            ProductRecordText.text(
                "deviation_record.kind_ingredient_amount",
                turkish: "Malzeme miktarı",
                english: "Ingredient amount",
                locale: locale
            )
        case "gravity_miss":
            ProductRecordText.text(
                "deviation_record.kind_gravity_miss",
                turkish: "Yoğunluk sapması",
                english: "Gravity miss",
                locale: locale
            )
        default: kind
        }
    }

    static func status(_ status: String, locale: KatalogLocale = .device) -> String {
        switch status {
        case "open":
            ProductRecordText.text("deviation_record.status_open", turkish: "Açık", english: "Open", locale: locale)
        case "resolved":
            ProductRecordText.text(
                "deviation_record.status_resolved",
                turkish: "Çözüldü",
                english: "Resolved",
                locale: locale
            )
        default: status
        }
    }

    static func rows(_ deviation: QualityDeviation, locale: KatalogLocale = .device) -> [Row] {
        let unit = deviation.kind == "ingredient_amount"
            ? " " + UiText.text("batch_deviations.amount_unit", locale: locale)
            : ""
        let number = { (value: Double?) in value.map { UiText.number($0, locale: locale) + unit } }
        let percentUnit = UiText.text("batch_deviations.percent_unit", locale: locale)
        let values: [(String, String?)] = [
            (label("tank_detail.status", "Durum", "Status", locale), status(deviation.status, locale: locale)),
            (UiText.text("batch_deviations.planned", locale: locale), number(deviation.planned)),
            (UiText.text("batch_deviations.actual", locale: locale), number(deviation.actual)),
            (
                UiText.text("batch_deviations.deviation", locale: locale),
                deviation.percent.map { "\(UiText.number($0, locale: locale)) \(percentUnit)" }
            ),
            (UiText.text("batch_deviations.notes", locale: locale), deviation.note),
            (UiText.text("deviation_record.detected", locale: locale), date(deviation.openedAt)),
            (label("deviation_record.resolved_at", "Çözülme", "Resolved", locale), deviation.resolvedAt.map(date)),
        ]
        return values.compactMap { label, value in value.map { Row(label: label, value: $0) } }
    }

    private static func label(_ key: String, _ turkish: String, _ english: String, _ locale: KatalogLocale) -> String {
        ProductRecordText.text(key, turkish: turkish, english: english, locale: locale)
    }

    private static func date(_ value: Date) -> String {
        value.formatted(date: .abbreviated, time: .shortened)
    }
}
