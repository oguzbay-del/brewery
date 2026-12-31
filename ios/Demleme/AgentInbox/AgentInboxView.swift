import SwiftUI

/// "From your agent" on the home tab (M6), on the iPad and the iPhone. It shows nothing while the
/// agents of the user added nothing.
struct AgentInboxLink: View {
    let live: AppLive
    let isPad: Bool

    @State private var loader = RecordLoader<[AgentRecord]>()

    private var service: LiveAgentInboxService {
        LiveAgentInboxService(api: live.api, workspace: live.workspace)
    }

    var body: some View {
        // A stack, not a group: the task runs one time when the row appears.
        VStack(spacing: 0) {
            if let count = Self.count(loader.load) {
                NavigationLink {
                    AgentInboxView(service: service) { target in
                        SearchRecordDestination(target: target, live: live, isPad: isPad)
                    }
                } label: {
                    row(count)
                }
                .buttonStyle(.plain)
                .padding(.horizontal, DemlemeMetric.space4)
                .padding(.vertical, DemlemeMetric.space2)
                .accessibilityIdentifier("home.agent_inbox")
            } else {
                // A view without content does not start its task.
                Color.clear.frame(height: 0)
            }
        }
        .task { await load() }
    }

    /// The text at the end of the row. `nil` hides the row. A failed read shows the row without a
    /// number: the list behind it has the error and the retry.
    nonisolated static func count(_ load: DailyLoad<[AgentRecord]>) -> String? {
        switch load {
        case .loading, .denied: nil
        case .failed: ""
        case let .ready(records): records.isEmpty ? nil : String(records.count)
        }
    }

    private func row(_ count: String) -> some View {
        HStack(spacing: DemlemeMetric.space3) {
            Label(UiText.text("agent_records.title"), systemImage: "sparkles")
                .foregroundStyle(DemlemeColor.label)
            Spacer(minLength: 0)
            Text(count)
                .monospacedDigit()
                .foregroundStyle(DemlemeColor.label2)
            Image(systemName: "chevron.right")
                .foregroundStyle(DemlemeColor.label3)
                .accessibilityHidden(true)
        }
        .padding(.horizontal, DemlemeMetric.space4)
        .frame(maxWidth: .infinity, minHeight: DemlemeMetric.controlHeight)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
        .contentShape(Rectangle())
    }

    private func load() async {
        let service = service
        await loader.run { try await service.records() }
    }
}

/// The drafts and readings of the agents. A row opens the recipe or the batch.
struct AgentInboxView<Destination: View>: View {
    let service: any AgentInboxService
    @ViewBuilder let destination: (SearchRecordTarget) -> Destination

    @State private var loader = RecordLoader<[AgentRecord]>()

    var body: some View {
        DailyLoadView(load: loader.load, retry: { Task { await load() } }, content: { list($0) })
            .navigationTitle(UiText.text("agent_records.title"))
            .background(DemlemeColor.bg)
            .task { await load() }
            .accessibilityIdentifier("agent_inbox.screen")
    }

    private func list(_ records: [AgentRecord]) -> some View {
        List {
            Section {
                ForEach(records) { record in
                    NavigationLink {
                        destination(record.target)
                    } label: {
                        row(record)
                    }
                    .accessibilityIdentifier("agent_inbox.\(record.id)")
                }
            } footer: {
                Text(UiText.text("agent_records.intro"))
            }
        }
        .listStyle(.insetGrouped)
        .refreshable { await load() }
    }

    private func row(_ record: AgentRecord) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(record.title)
                .foregroundStyle(DemlemeColor.label)
            Text(record.work())
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label)
            Text(
                [record.source(), PhoneLiveRead.dateTime(record.lastWriteAt)]
                    .compactMap { $0 }
                    .joined(separator: " · ")
            )
            .font(.footnote)
            .foregroundStyle(DemlemeColor.label2)
        }
        .accessibilityElement(children: .combine)
    }

    private func load() async {
        let service = service
        await loader.run { try await service.records() }
    }
}
