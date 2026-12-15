import SwiftUI

struct IPadE13MashYeastView: View {
    let store: IPadE13MashYeastStore

    var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(DemlemeColor.bg)
            .task { await store.load() }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .loading:
            StateView(kind: .loading, title: IPadText.section(.steps))
        case .empty:
            StateView(kind: .empty, title: IPadText.section(.steps))
        case .error:
            StateView(kind: .error, title: IPadText.section(.steps))
        case let .loaded(snapshot):
            loaded(snapshot)
        }
    }

    private func loaded(_ snapshot: IPadScreenSnapshot) -> some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                ForEach(Array(snapshot.sections.enumerated()), id: \.offset) { _, section in
                    sectionView(section)
                }
            }
            .padding(DemlemeMetric.space4)
        }
    }

    private func sectionView(_ section: IPadScreenSection) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(section.title)
                .font(.title3.weight(.semibold))
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
            ForEach(Array(section.records.enumerated()), id: \.offset) { _, record in
                recordView(record)
            }
        }
    }

    private func recordView(_ record: IPadScreenRecord) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(record.title)
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
            if let summary = record.summary, !summary.isEmpty {
                Text(summary)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !record.fields.isEmpty {
                fieldGrid(record.fields)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(DemlemeMetric.space4)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusLg, style: .continuous)
        )
    }

    private func fieldGrid(_ fields: [IPadRecordField]) -> some View {
        LazyVGrid(
            columns: [GridItem(.adaptive(minimum: 150), spacing: DemlemeMetric.space3)],
            spacing: DemlemeMetric.space3
        ) {
            ForEach(Array(fields.enumerated()), id: \.offset) { _, field in
                SummaryCard(title: field.label, value: field.value, unit: "")
            }
        }
    }
}
