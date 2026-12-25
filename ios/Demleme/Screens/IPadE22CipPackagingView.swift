import SwiftUI

struct IPadE22CipPackagingView: View {
    let service: any IPadE22CipPackagingService
    @State private var store = IPadE22CipPackagingStore()
    @State private var showsCipCreate = false
    @State private var showsPackagingRun = false

    var body: some View {
        DeliveryScreen(
            title: DeliveryText(
                key: "ipad_e22.title",
                fallback: IPadE22CipPackagingText.text("title")
            ),
            accessibilityID: "screen.e22"
        ) {
            content
        }
        .toolbar {
            ToolbarItemGroup(placement: .primaryAction) {
                Button(IPadE22CipPackagingText.text("action_new_cip_log")) {
                    showsCipCreate = true
                }
                .accessibilityIdentifier("e22.action.new_cip_log")
                Button(IPadE22CipPackagingText.text("action_packaging_run")) {
                    showsPackagingRun = true
                }
                .accessibilityIdentifier("e22.action.packaging_run")
            }
        }
        .sheet(isPresented: $showsCipCreate) {
            IPadE22CipLogCreateSheet(service: service) {
                showsCipCreate = false
                Task { await store.load(service) }
            }
        }
        .sheet(isPresented: $showsPackagingRun) {
            IPadE22PackagingRunSheet(service: service)
        }
        .task {
            await store.load(service)
        }
    }

    @ViewBuilder
    private var content: some View {
        if store.permissionDenied {
            StateView(
                kind: .permission,
                title: IPadE22CipPackagingText.text("permission_title"),
                message: IPadE22CipPackagingText.text("permission_message")
            )
        } else {
            stateContent
        }
    }

    @ViewBuilder
    private var stateContent: some View {
        switch store.state {
        case .loading:
            StateView(
                kind: .loading,
                title: IPadE22CipPackagingText.text("loading")
            )
        case .empty:
            StateView(
                kind: .empty,
                title: IPadE22CipPackagingText.text("empty_title"),
                message: IPadE22CipPackagingText.text("empty_message"),
                actionTitle: IPadE22CipPackagingText.text("action_retry"),
                action: retry
            )
        case let .failed(requestID):
            StateView(
                kind: .error,
                title: IPadE22CipPackagingText.text("error_title"),
                message: errorMessage(requestID),
                actionTitle: IPadE22CipPackagingText.text("action_retry"),
                action: retry
            )
        case let .ready(logs):
            IPadE22CipLogList(logs: logs)
        }
    }

    private func retry() {
        Task { await store.load(service) }
    }

    private func errorMessage(_ requestID: String?) -> String {
        let base = IPadE22CipPackagingText.text("error_message")
        guard let requestID, !requestID.isEmpty else { return base }
        return "\(base) (\(requestID))"
    }
}

private struct IPadE22CipLogList: View {
    let logs: [CipLog]

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                ForEach(logs) { log in
                    IPadE22CipLogRow(log: log)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .accessibilityIdentifier("e22.cip_log_list")
    }
}

private struct IPadE22CipLogRow: View {
    let log: CipLog

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            HStack(alignment: .firstTextBaseline) {
                Text(log.program)
                    .font(.headline)
                Spacer()
                Text(resultText(log.result))
                    .font(.caption)
                    .foregroundStyle(DemlemeColor.label2)
            }
            Text(targetText(log))
                .font(.subheadline)
            Text(periodText(log))
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
            ForEach(Array(log.steps.enumerated()), id: \.offset) { _, step in
                Text(step.summary)
                    .font(.footnote)
            }
            if let note = log.note, !note.isEmpty {
                Text(note)
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
            }
        }
        .padding(DemlemeMetric.space3)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("e22.cip_log.\(log.id)")
    }

    private func resultText(_ result: String) -> String {
        switch result {
        case "pass": IPadE22CipPackagingText.text("result_pass")
        case "fail": IPadE22CipPackagingText.text("result_fail")
        default: result
        }
    }

    private func targetKindText(_ kind: String) -> String {
        switch kind {
        case "vessel": IPadE22CipPackagingText.text("target_kind_vessel")
        case "container": IPadE22CipPackagingText.text("target_kind_container")
        default: kind
        }
    }

    private func targetText(_ log: CipLog) -> String {
        let kind = targetKindText(log.targetKind)
        let ids = log.targetIDs.joined(separator: ", ")
        return ids.isEmpty ? kind : "\(kind): \(ids)"
    }

    private func periodText(_ log: CipLog) -> String {
        "\(log.startedAt) – \(log.endedAt)"
    }
}
