import SwiftUI

struct ScreenDeliveryView: View {
    let store: ScreenDeliveryStore
    let labels: ScreenDeliveryLabels
    let presentation: ScreenDeliveryPresentation
    let access: ScreenDeliveryAccess
    var onSelect: (ScreenDeliveryRecord) -> Void

    @State private var selectedID: String?
    @State private var reloadID = 0

    var body: some View {
        Group {
            switch access {
            case .signInRequired:
                ContentUnavailableView(labels.signIn, systemImage: "person.crop.circle.badge.exclamationmark")
                    .accessibilityIdentifier("\(presentation.accessibilityPrefix).signin")
            case .denied:
                ContentUnavailableView(labels.permissionDenied, systemImage: "lock")
                    .accessibilityIdentifier("\(presentation.accessibilityPrefix).permission")
            case .allowed:
                delivery
            }
        }
        .navigationTitle(labels.title)
        .task(id: ReloadRequest(access: access, count: reloadID)) {
            guard access == .allowed else { return }
            await store.load()
        }
    }

    private var delivery: some View {
        NavigationSplitView {
            stateList
                .navigationTitle(labels.title)
        } detail: {
            if let record = store.records.first(where: { $0.id == selectedID }) {
                ScreenDeliveryDetailView(record: record, labels: labels, presentation: presentation)
            } else {
                ContentUnavailableView(labels.selectItem, systemImage: presentation.systemImage)
                    .accessibilityIdentifier("\(presentation.accessibilityPrefix).selection")
            }
        }

        private struct ReloadRequest: Equatable {
            let access: ScreenDeliveryAccess
            let count: Int
        }
    }

    @ViewBuilder
    private var stateList: some View {
        switch store.phase {
        case .idle, .loading:
            ProgressView(labels.loading)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("\(presentation.accessibilityPrefix).loading")
        case .empty:
            ContentUnavailableView(labels.empty, systemImage: "tray")
                .accessibilityIdentifier("\(presentation.accessibilityPrefix).empty")
        case .signInRequired:
            ContentUnavailableView(labels.signIn, systemImage: "person.crop.circle.badge.exclamationmark")
                .accessibilityIdentifier("\(presentation.accessibilityPrefix).signin")
        case .denied:
            ContentUnavailableView(labels.permissionDenied, systemImage: "lock")
                .accessibilityIdentifier("\(presentation.accessibilityPrefix).permission")
        case let .failed(requestID):
            Callout(
                tone: .error,
                title: labels.error,
                message: requestID.map { "\(labels.requestID): \($0)" },
                action: CalloutAction(title: labels.retry) { reloadID += 1 }
            )
            .padding(DemlemeMetric.space4)
            .accessibilityIdentifier("\(presentation.accessibilityPrefix).error")
        case .ready:
            List {
                ForEach(store.records) { record in
                    Button {
                        selectedID = record.id
                        onSelect(record)
                    } label: {
                        ScreenDeliveryRow(
                            record: record,
                            selected: record.id == selectedID,
                            fallbackTitle: labels.fallbackItem
                        )
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("\(presentation.accessibilityPrefix).row.\(record.id)")
                }
                if store.nextCursor != nil {
                    if store.isLoadingMore {
                        ProgressView(labels.loading)
                    } else if store.pageFailed {
                        Callout(
                            tone: .error,
                            title: labels.error,
                            action: CalloutAction(title: labels.retry) {
                                Task { await store.loadMore() }
                            }
                        )
                    } else {
                        Button(labels.loadMore) {
                            Task { await store.loadMore() }
                        }
                        .buttonStyle(.gristoraSecondary)
                        .accessibilityIdentifier("\(presentation.accessibilityPrefix).more")
                    }
                }
            }
            .listStyle(.insetGrouped)
        }
    }
}

private struct ScreenDeliveryRow: View {
    let record: ScreenDeliveryRecord
    let selected: Bool
    let fallbackTitle: String

    var body: some View {
        HStack(alignment: .top, spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(record.title.isEmpty ? fallbackTitle : record.title)
                    .font(.body.weight(.semibold))
                    .foregroundStyle(DemlemeColor.label)
                    .lineLimit(2)
                if let subtitle = record.subtitle {
                    Text(subtitle)
                        .font(.subheadline)
                        .foregroundStyle(DemlemeColor.label2)
                        .lineLimit(2)
                }
            }
            Spacer(minLength: DemlemeMetric.space2)
            if let status = record.status {
                StatusBadge(tone: .neutral, label: status, systemImage: "circle")
            }
            Image(systemName: "chevron.right")
                .foregroundStyle(DemlemeColor.label3)
                .accessibilityHidden(true)
        }
        .padding(.vertical, DemlemeMetric.space1)
        .frame(minHeight: DemlemeMetric.tapMin, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

private struct ScreenDeliveryDetailView: View {
    let record: ScreenDeliveryRecord
    let labels: ScreenDeliveryLabels
    let presentation: ScreenDeliveryPresentation

    private let columns = [
        GridItem(.adaptive(minimum: ScreenDeliveryLayout.minimumColumnWidth), spacing: DemlemeMetric.space3),
    ]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                Text(record.title.isEmpty ? labels.fallbackItem : record.title)
                    .font(.largeTitle.weight(.semibold))
                    .foregroundStyle(DemlemeColor.label)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                if let subtitle = record.subtitle {
                    Text(subtitle)
                        .font(.title3)
                        .foregroundStyle(DemlemeColor.label2)
                }
                LazyVGrid(columns: columns, alignment: .leading, spacing: DemlemeMetric.space3) {
                    ForEach(record.fields) { field in
                        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                            Text(labels.fieldNames[field.id] ?? field.id)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(DemlemeColor.label2)
                                .textCase(.uppercase)
                            Text(field.value)
                                .font(.body)
                                .foregroundStyle(DemlemeColor.label)
                                .fixedSize(horizontal: false, vertical: true)
                                .textSelection(.enabled)
                        }
                        .padding(DemlemeMetric.space3)
                        .frame(maxWidth: .infinity, minHeight: DemlemeMetric.tapMin, alignment: .leading)
                        .background(
                            DemlemeColor.card,
                            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
                        )
                        .accessibilityElement(children: .combine)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(DemlemeMetric.space4)
        }
        .background(DemlemeColor.bg)
        .accessibilityIdentifier("\(presentation.accessibilityPrefix).detail.\(record.id)")
    }
}
