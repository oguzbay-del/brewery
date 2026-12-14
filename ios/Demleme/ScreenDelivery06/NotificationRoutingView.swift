import Foundation
import SwiftUI

struct NotificationPriorityRule: Identifiable, Sendable, Equatable {
    let id: Int
    let name: String
    let detail: String
    let delivery: String
}

struct NotificationShift: Identifiable, Sendable, Equatable {
    let id: String
    let name: String
    let hours: String
    let operatorName: String
}

struct NotificationEscalation: Identifiable, Sendable, Equatable {
    let id: Int
    let label: String
    let summary: String
}

struct NotificationRoutingModel: Sendable, Equatable {
    let mode: KatalogMode
    let priorities: [NotificationPriorityRule]
    var combineEvents: Bool
    var quietHours: String
    var dailySummary: String
    let shifts: [NotificationShift]
    let escalations: [NotificationEscalation]

    var showsBusinessControls: Bool { mode == .brewery }

    var isEmpty: Bool {
        priorities.isEmpty && quietHours.isEmpty && shifts.isEmpty && escalations.isEmpty
    }

    static var empty: NotificationRoutingModel {
        NotificationRoutingModel(
            mode: .home,
            priorities: [],
            combineEvents: false,
            quietHours: "",
            dailySummary: "",
            shifts: [],
            escalations: []
        )
    }
}

struct NotificationRoutingView: View {
    @Binding var model: NotificationRoutingModel
    let canWrite: Bool
    let copy: Copy
    let save: () -> Void

    struct Copy: Sendable {
        let title = DeliveryText(key: "notifications.routing.title", fallback: "Notification routing")
        let priorities = DeliveryText(key: "notifications.routing.priorities", fallback: "Priority levels")
        let fatigue = DeliveryText(key: "notifications.routing.fatigue", fallback: "Alert fatigue")
        let combine = DeliveryText(key: "notifications.routing.combine", fallback: "Combine the same event")
        let quietHours = DeliveryText(key: "notifications.routing.quiet_hours", fallback: "Quiet hours")
        let summary = DeliveryText(key: "notifications.routing.summary", fallback: "Daily summary")
        let shifts = DeliveryText(key: "notifications.routing.shifts", fallback: "Shifts")
        let escalation = DeliveryText(key: "notifications.routing.escalation", fallback: "Escalation")
        let save = DeliveryText(key: "notifications.routing.save", fallback: "Save")
        let home = DeliveryText(
            key: "notifications.routing.home_only",
            fallback: "Shifts and escalation are unavailable in Home mode."
        )
    }

    var body: some View {
        DeliveryScreen(title: copy.title, accessibilityID: "screen.e57") {
            Form {
                Section(copy.priorities.localized()) {
                    ForEach(model.priorities) { rule in
                        HStack(alignment: .top, spacing: DemlemeMetric.space3) {
                            AlarmMark(priority: rule.id, accessibilityText: rule.name)
                            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                                Text(rule.name).font(.headline)
                                Text(rule.detail)
                                    .font(.subheadline)
                                    .foregroundStyle(DemlemeColor.label2)
                            }
                            Spacer(minLength: 0)
                            Text(rule.delivery)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(DemlemeColor.label2)
                        }
                        .accessibilityElement(children: .contain)
                    }
                }
                Section(copy.fatigue.localized()) {
                    Toggle(copy.combine.localized(), isOn: $model.combineEvents)
                        .disabled(!canWrite)
                    TextField(copy.quietHours.localized(), text: $model.quietHours)
                        .disabled(!canWrite)
                    TextField(copy.summary.localized(), text: $model.dailySummary)
                        .disabled(!canWrite)
                }
                if model.showsBusinessControls {
                    Section(copy.shifts.localized()) {
                        ForEach(model.shifts) { shift in
                            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                                HStack {
                                    Text(shift.name)
                                    Spacer()
                                    Text(shift.hours)
                                        .foregroundStyle(DemlemeColor.label2)
                                }
                                Text(shift.operatorName)
                                    .font(.caption)
                                    .foregroundStyle(DemlemeColor.label2)
                            }
                            .accessibilityElement(children: .combine)
                        }
                    }
                    Section(copy.escalation.localized()) {
                        ForEach(model.escalations) { escalation in
                            LabeledContent(escalation.label, value: escalation.summary)
                        }
                    }
                } else {
                    Section {
                        Callout(tone: .info, title: copy.home.localized())
                    }
                }
                Section {
                    Button(copy.save.localized(), action: save)
                        .buttonStyle(.gristoraPrimary)
                        .disabled(!canWrite)
                        .accessibilityIdentifier("e57.save")
                }
            }
            .scrollContentBackground(.hidden)
        }
    }
}

/// Composition of the E57 screen. Renders the store state and binds save.
struct NotificationRoutingScreen: View {
    @State private var store: NotificationRoutingStore
    private let copy = ScreenCopy()

    @MainActor
    init(service: any NotificationRoutingService, canWrite: Bool = true) {
        _store = State(initialValue: NotificationRoutingStore(service: service, canWrite: canWrite))
    }

    var body: some View {
        @Bindable var bindableStore = store
        Group {
            switch store.phase {
            case .loading:
                ProgressView(copy.loading.localized())
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .accessibilityIdentifier("delivery.state.loading")
            case .empty:
                ContentUnavailableView(copy.empty.localized(), systemImage: "bell.slash")
                    .accessibilityIdentifier("delivery.state.empty")
            case let .failed(requestID):
                NotificationRoutingFailureView(
                    requestID: requestID,
                    title: copy.failure,
                    retry: copy.retry
                ) {
                    Task { await store.retry() }
                }
            case .ready:
                NotificationRoutingView(
                    model: $bindableStore.model,
                    canWrite: bindableStore.canWrite,
                    copy: .init()
                ) {
                    Task { await store.save() }
                }
            }
        }
        .task { await store.load() }
    }
}

private struct ScreenCopy {
    let loading = DeliveryText(key: "delivery.state.loading", fallback: "Loading")
    let empty = DeliveryText(key: "notifications.routing.empty", fallback: "No notification rules")
    let failure = DeliveryText(key: "notifications.routing.failure", fallback: "Could not load notification routing")
    let retry = DeliveryText(key: "notifications.routing.retry", fallback: "Try again")
}

private struct NotificationRoutingFailureView: View {
    let requestID: String?
    let title: DeliveryText
    let retry: DeliveryText
    let retryAction: () -> Void

    var body: some View {
        VStack(spacing: DemlemeMetric.space2) {
            Image(systemName: "exclamationmark.triangle")
                .accessibilityHidden(true)
            Text(title.localized())
                .font(.headline)
            if let requestID {
                Text(requestID)
                    .font(.caption)
                    .textSelection(.enabled)
            }
            Button(retry.localized(), action: retryAction)
                .buttonStyle(.gristoraPrimary)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("delivery.state.failed")
    }
}

#if DEBUG
#Preview("E57 · Home") {
    @Previewable @State var model = NotificationRoutingModel(
        mode: .home,
        priorities: [
            NotificationPriorityRule(
                id: 1,
                name: "Urgent",
                detail: "Time sensitive, including quiet hours",
                delivery: "Now"
            ),
            NotificationPriorityRule(id: 2, name: "Warning", detail: "Wait in quiet hours", delivery: "Now"),
            NotificationPriorityRule(id: 3, name: "Info", detail: "Daily summary", delivery: "Summary"),
        ],
        combineEvents: true,
        quietHours: "23:00–07:00",
        dailySummary: "20:00",
        shifts: [],
        escalations: []
    )
    NavigationStack {
        NotificationRoutingView(model: $model, canWrite: true, copy: .init()) {}
    }
}
#endif
