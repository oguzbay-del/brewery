import SwiftUI

struct IPadE19TodayView: View {
    @State private var store: IPadE19TodayStore

    init(service: any IPadE19TodayService) {
        _store = State(initialValue: IPadE19TodayStore(service: service))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                Text(IPadE19TodayText.title)
                    .font(.largeTitle.weight(.bold))
                    .foregroundStyle(DemlemeColor.label)
                    .accessibilityAddTraits(.isHeader)
                content
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .background(DemlemeColor.bg)
        .task { await store.load() }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            StateView(kind: .loading, title: IPadE19TodayText.loading)
        case .empty:
            StateView(
                kind: .empty,
                title: IPadE19TodayText.emptyTitle,
                message: IPadE19TodayText.emptyMessage,
                actionTitle: IPadE19TodayText.retry,
                action: { Task { await store.reload() } }
            )
        case .failed(let failure):
            StateView(
                kind: .error,
                title: IPadE19TodayText.errorTitle,
                message: IPadE19TodayText.failure(failure),
                actionTitle: IPadE19TodayText.retry,
                action: { Task { await store.reload() } }
            )
        case .loaded(let snapshot):
            loadedContent(snapshot)
        }
    }

    private func loadedContent(_ snapshot: IPadScreenSnapshot) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
            LazyVGrid(
                columns: [GridItem(.adaptive(minimum: 200), spacing: DemlemeMetric.space3)],
                spacing: DemlemeMetric.space3
            ) {
                ForEach(Array(snapshot.sections.enumerated()), id: \.offset) { _, section in
                    SummaryCard(
                        title: section.title,
                        value: "\(section.records.count)",
                        unit: ""
                    )
                }
            }
            ForEach(Array(snapshot.sections.enumerated()), id: \.offset) { _, section in
                sectionView(section)
            }
        }
    }

    private func sectionView(_ section: IPadScreenSection) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(section.title)
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
                .accessibilityAddTraits(.isHeader)
            if section.records.isEmpty {
                Text(IPadE19TodayText.noItems)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            } else {
                ForEach(section.records, id: \.id) { record in
                    recordRow(record)
                }
            }
        }
    }

    private func recordRow(_ record: IPadScreenRecord) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(record.title)
                .font(.body.weight(.semibold))
                .foregroundStyle(DemlemeColor.label)
            if let summary = record.summary, !summary.isEmpty {
                Text(summary)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(Array(record.fields.enumerated()), id: \.offset) { _, field in
                HStack(alignment: .firstTextBaseline, spacing: DemlemeMetric.space2) {
                    Text(field.label)
                        .font(.caption)
                        .foregroundStyle(DemlemeColor.label2)
                    Spacer(minLength: 0)
                    Text(field.value)
                        .font(.caption)
                        .foregroundStyle(DemlemeColor.label)
                        .multilineTextAlignment(.trailing)
                }
            }
        }
        .padding(.vertical, DemlemeMetric.space2)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

#Preview("IPadE19TodayView") {
    IPadE19TodayView(service: PreviewIPadE19TodayService())
}

private struct PreviewIPadE19TodayService: IPadE19TodayService {
    func today() async throws -> IPadScreenSnapshot {
        IPadScreenSnapshot(sections: [
            IPadScreenSection(title: "Brew days", records: [
                IPadScreenRecord(
                    id: "1",
                    title: "IPA #42",
                    summary: "Brew day",
                    fields: []
                )
            ]),
            IPadScreenSection(title: "Active batches", records: []),
            IPadScreenSection(title: "Due tasks", records: []),
            IPadScreenSection(title: "Unread notifications", records: [])
        ])
    }
}
