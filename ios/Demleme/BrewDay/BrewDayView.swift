import SwiftUI
import UIKit

/// E04 (`pane-bd`): the brew day. The iPad shows the step list, the active step and the readings
/// on one screen. The iPhone shows one step with large controls and the readings below it
/// (plan › Demleme günü). The screen stays on while it is open.
struct BrewDayView: View {
    @State var store: BrewDayStore
    @Environment(\.horizontalSizeClass) private var sizeClass
    @State private var showingHandoff = false
    @State private var handoffSaved = false

    var body: some View {
        content
            .background(DemlemeColor.bg.ignoresSafeArea())
            .navigationTitle(store.batchTitle ?? BrewDayText.title)
            .navigationBarTitleDisplayMode(.inline)
            .task { await store.load() }
            .refreshable { await store.load() }
            .onAppear { UIApplication.shared.isIdleTimerDisabled = true }
            .onDisappear { UIApplication.shared.isIdleTimerDisabled = false }
            .sheet(
                isPresented: $showingHandoff,
                onDismiss: { reloadAfterHandoff() },
                content: { handoffSheet() }
            )
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .loading:
            ProgressView(BrewDayText.loading)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .accessibilityIdentifier("brew_day.loading")
        case .empty:
            ContentUnavailableView(BrewDayText.empty, systemImage: "flame")
                .accessibilityIdentifier("brew_day.empty")
        case .failed:
            Callout(
                tone: .error,
                title: BrewDayText.loadError,
                action: CalloutAction(title: BrewDayText.retry) { Task { await store.load() } }
            )
            .padding(DemlemeMetric.space4)
            .frame(maxHeight: .infinity, alignment: .top)
            .accessibilityIdentifier("brew_day.error")
        case .ready:
            if sizeClass == .regular {
                regular
            } else {
                compact
            }
        }
    }

    /// iPad: step list on the leading side, the active step and the readings on the trailing side.
    private var regular: some View {
        HStack(alignment: .top, spacing: 0) {
            BrewDayStepList(store: store)
                .frame(width: DemlemeMetric.sidebarIdeal)
            Divider()
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                    BrewDayStatusNotes(store: store)
                    if showsHandoff { handoffButton }
                    BrewDayActiveStepCard(store: store, large: false)
                    BrewDayReadingsCard(store: store)
                }
                .padding(DemlemeMetric.space4)
                .frame(maxWidth: DemlemeMetric.contentMax, alignment: .leading)
            }
        }
    }

    /// iPhone: one step with large controls, then the readings and the step list.
    private var compact: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                    BrewDayStatusNotes(store: store)
                    if showsHandoff { handoffButton }
                    BrewDayActiveStepCard(store: store, large: true) {
                        withAnimation { proxy.scrollTo("readings", anchor: .top) }
                    }
                    BrewDayReadingsCard(store: store)
                        .id("readings")
                    DisclosureGroup(BrewDayText.steps) {
                        BrewDayStepRows(store: store)
                    }
                    .padding(DemlemeMetric.space3)
                    .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
                    .accessibilityIdentifier("brew_day.steps_disclosure")
                }
                .padding(DemlemeMetric.space4)
            }
        }
    }

    /// The handoff entry point appears only at the pitch step (E04).
    private var showsHandoff: Bool {
        FermentationHandoffRule.canOpen(currentStepKind: store.currentStep?.kind)
    }

    private var handoffButton: some View {
        Button {
            showingHandoff = true
        } label: {
            Label(BrewDayText.handoff, systemImage: "arrow.right.circle.fill")
                .frame(maxWidth: .infinity)
        }
        .buttonStyle(.borderedProminent)
        .controlSize(.large)
        .accessibilityIdentifier("brew_day.handoff")
    }

    private func handoffSheet() -> some View {
        FermentationHandoffSheet(
            save: { readings in
                try await store.handoff(readings: readings)
            },
            onSaved: { handoffSaved = true }
        )
    }

    private func reloadAfterHandoff() {
        guard handoffSaved else { return }
        handoffSaved = false
        Task { await store.load() }
    }
}

/// Offline copy, waiting writes and the last error.
struct BrewDayStatusNotes: View {
    let store: BrewDayStore

    var body: some View {
        VStack(spacing: DemlemeMetric.space2) {
            if store.showsSavedCopy {
                Callout(tone: .warning, title: BrewDayText.savedCopy)
                    .accessibilityIdentifier("brew_day.saved_copy")
            }
            if !store.pending.isEmpty {
                Callout(
                    tone: .info,
                    title: BrewDayText.pendingCount(store.pending.count),
                    action: CalloutAction(title: BrewDayText.retry) { Task { await store.sendPending() } }
                )
                .accessibilityIdentifier("brew_day.pending")
            }
            if let notice = store.notice {
                Callout(tone: notice == .stale ? .warning : .error, title: BrewDayText.notice(notice))
                    .accessibilityIdentifier("brew_day.notice")
            }
        }
    }
}

/// The step list of the iPad.
struct BrewDayStepList: View {
    let store: BrewDayStore

    var body: some View {
        List {
            Section(BrewDayText.steps) {
                BrewDayStepRows(store: store)
            }
            if let dayPackage = store.dayPackage {
                Section {
                    Text(BrewDayText.packageVersion(dayPackage.contentVersion))
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
        }
        .listStyle(.sidebar)
        .accessibilityIdentifier("brew_day.step_list")
    }
}

/// One row for each step: name, status and the current-step mark.
struct BrewDayStepRows: View {
    let store: BrewDayStore

    var body: some View {
        ForEach(store.steps) { step in
            HStack(spacing: DemlemeMetric.space3) {
                Image(systemName: symbol(for: step))
                    .foregroundStyle(step.id == store.currentStep?.id ? DemlemeColor.tint : DemlemeColor.label2)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                    Text(step.name)
                        .font(.body.weight(step.id == store.currentStep?.id ? .semibold : .regular))
                        .foregroundStyle(DemlemeColor.label)
                    Text(BrewDayText.status(step))
                        .font(.footnote)
                        .foregroundStyle(DemlemeColor.label2)
                }
            }
            .frame(minHeight: DemlemeMetric.rowRegular)
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(step.id == store.currentStep?.id ? .isSelected : [])
            .accessibilityIdentifier("brew_day.step.\(step.position)")
        }
    }

    private func symbol(for step: BrewDayStep) -> String {
        switch step.stepStatus {
        case .done: "checkmark.circle.fill"
        case .running: "play.circle.fill"
        case .skipped: "forward.circle"
        case .pending: "circle"
        case nil: "questionmark.circle"
        }
    }
}
