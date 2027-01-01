import SwiftUI

/// E09 on the iPad: the tanks with their actual and planned batches. The view needs a
/// `NavigationStack` around it.
struct TankPlanView: View {
    let service: any TankPlanService

    @State private var loader = RecordLoader<TankPlan>()
    @State private var from: String?
    @State private var weeks = 4
    @State private var canPlan = false
    @State private var showsForm = false
    @State private var removing: TankPlan.Entry?
    @State private var writer = RecordWriter()

    /// The visible range. A change reads the plan again.
    private struct VisibleDays: Equatable {
        let from: String?
        let weeks: Int
    }

    var body: some View {
        DailyLoadView(load: loader.load, retry: { Task { await load() } }, content: { list($0) })
            .navigationTitle(RecordText.text("tank_plan.title"))
            .background(DemlemeColor.bg)
            .task(id: VisibleDays(from: from, weeks: weeks)) { await load() }
            .task { canPlan = await service.canPlan() }
            .toolbar {
                if canPlan, !vessels.isEmpty {
                    ToolbarItem(placement: .primaryAction) {
                        Button {
                            showsForm = true
                        } label: {
                            Label(RecordText.text("tank_plan.add"), systemImage: "plus")
                        }
                        .accessibilityIdentifier("e09.plan.add")
                    }
                }
            }
            .sheet(isPresented: $showsForm) {
                if case let .ready(plan) = loader.load {
                    TankPlanFormView(service: service, vessels: plan.vessels, today: plan.today) {
                        Task { await load() }
                    }
                }
            }
            .alert(
                RecordText.text("tank_plan.remove"),
                isPresented: isRemoving,
                presenting: removing
            ) { entry in
                Button(RecordText.text("tank_plan.remove"), role: .destructive) {
                    Task { await remove(entry) }
                }
                Button(RecordText.text("record.cancel"), role: .cancel) {}
            } message: { entry in
                Text(Self.dates(entry, prefix: entry.batchName))
            }
            .accessibilityIdentifier("screen.e09.plan")
    }

    private var vessels: [TankPlan.Vessel] {
        if case let .ready(plan) = loader.load { return plan.vessels }
        return []
    }

    private var isRemoving: Binding<Bool> {
        Binding(
            get: { removing != nil },
            set: { if !$0 { removing = nil } }
        )
    }

    private func list(_ plan: TankPlan) -> some View {
        List {
            if writer.failure != nil {
                Callout(tone: .error, title: RecordText.text("tank_plan.remove_error"))
            }
            rangeSection(plan)
            summarySection(plan)
            if plan.vessels.isEmpty {
                Text(RecordText.text("tank_plan.empty"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(plan.vessels) { vessel in
                Section {
                    vesselRows(vessel, plan: plan)
                } header: {
                    Text(
                        [vessel.name, TankDisplay.field(vessel.kind), "\(UiText.number(vessel.capacityL)) L"]
                            .joined(separator: " · ")
                    )
                }
            }
        }
        .listStyle(.insetGrouped)
        .refreshable { await load() }
    }

    private func rangeSection(_ plan: TankPlan) -> some View {
        Section {
            Picker(RecordText.text("tank_plan.range"), selection: $weeks) {
                ForEach(TankPlanRange.weekChoices, id: \.self) { count in
                    Text(RecordText.text("tank_plan.weeks", ["count": String(count)])).tag(count)
                }
            }
            .pickerStyle(.segmented)
            HStack {
                Button(RecordText.text("tank_plan.earlier")) { move(plan, by: -plan.days) }
                    .accessibilityIdentifier("e09.plan.earlier")
                Spacer()
                Button(RecordText.text("tank_plan.today")) { from = nil }
                    .disabled(from == nil)
                Spacer()
                Button(RecordText.text("tank_plan.later")) { move(plan, by: plan.days) }
                    .accessibilityIdentifier("e09.plan.later")
            }
            .buttonStyle(.borderless)
        } header: {
            Text(Self.rangeTitle(plan))
        }
    }

    private func summarySection(_ plan: TankPlan) -> some View {
        Section {
            LabeledContent(RecordText.text("tank_plan.occupied")) {
                Text("\(plan.summary.occupiedCount) / \(plan.summary.vesselCount)")
                    .monospacedDigit()
            }
            LabeledContent(RecordText.text("tank_plan.fill")) {
                Text(Self.volume(plan.summary))
                    .monospacedDigit()
            }
            LabeledContent(
                RecordText.text("tank_plan.free_soon"),
                value: plan.summary.freeSoon.isEmpty
                    ? RecordText.text("tank_plan.none")
                    : plan.summary.freeSoon.joined(separator: ", ")
            )
            LabeledContent(RecordText.text("tank_plan.conflicts"), value: String(plan.conflicts.count))
        }
    }

    @ViewBuilder
    private func vesselRows(_ vessel: TankPlan.Vessel, plan: TankPlan) -> some View {
        let entries = plan.entries(of: vessel)
        if entries.isEmpty {
            Text(RecordText.text("tank_plan.none"))
                .foregroundStyle(DemlemeColor.label2)
        }
        ForEach(entries) { entry in
            entryRow(entry, isInConflict: plan.isInConflict(entry))
        }
    }

    private func entryRow(_ entry: TankPlan.Entry, isInConflict: Bool) -> some View {
        HStack(alignment: .top, spacing: DemlemeMetric.space3) {
            VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
                Text(entry.batchName)
                    .foregroundStyle(DemlemeColor.label)
                Text(Self.dates(entry, prefix: nil))
                    .font(.footnote)
                    .foregroundStyle(DemlemeColor.label2)
                if let volume = entry.volumeL {
                    Text("\(UiText.number(volume)) L")
                        .font(.footnote.monospacedDigit())
                        .foregroundStyle(DemlemeColor.label2)
                }
                if isInConflict {
                    StatusBadge(
                        tone: .warning,
                        label: RecordText.text("tank_plan.conflict"),
                        systemImage: "exclamationmark.triangle.fill"
                    )
                }
            }
            Spacer(minLength: 0)
            StatusBadge(
                tone: entry.planned ? .neutral : .info,
                label: entry.planned ? RecordText.text("tank_plan.planned") : E15ActionText.stage(entry.stage),
                systemImage: entry.planned ? "calendar" : "cylinder.fill"
            )
            if entry.planned, canPlan {
                Button(role: .destructive) {
                    removing = entry
                } label: {
                    Label(RecordText.text("tank_plan.remove"), systemImage: "trash")
                }
                .labelStyle(.iconOnly)
                .buttonStyle(.borderless)
                .frame(minWidth: DemlemeMetric.tapMin, minHeight: DemlemeMetric.tapMin)
                .disabled(writer.isSaving)
                .accessibilityIdentifier("e09.plan.remove.\(entry.id)")
            }
        }
        .accessibilityElement(children: .contain)
    }

    private func move(_ plan: TankPlan, by days: Int) {
        from = TankPlanRange.shifted(plan.from, byDays: days)
    }

    private func load() async {
        let service = service
        let from = from
        let days = weeks * 7
        await loader.run { try await service.plan(from: from, days: days) }
    }

    private func remove(_ entry: TankPlan.Entry) async {
        let service = service
        if await writer.run({ try await service.remove(entry) }) { await load() }
    }
}

extension TankPlanView {
    /// The first and the last visible day.
    static func rangeTitle(_ plan: TankPlan) -> String {
        let last = TankPlanRange.shifted(plan.from, byDays: plan.days - 1)
        return "\(PurchasingFormat.day(plan.from)) – \(PurchasingFormat.day(last))"
    }

    static func volume(_ summary: TankPlan.Summary) -> String {
        let used = UiText.number(summary.occupiedVolumeL)
        let capacity = UiText.number(summary.capacityL)
        return "\(used) / \(capacity) L · \(summary.fillPercent) %"
    }

    static func dates(_ entry: TankPlan.Entry, prefix: String?) -> String {
        let end = entry.endKnown ? PurchasingFormat.day(entry.endDate) : RecordText.text("tank_plan.unknown_end")
        let dates = "\(PurchasingFormat.day(entry.startDate)) – \(end)"
        return [prefix, dates].compactMap { $0 }.joined(separator: " · ")
    }
}

/// Plans one batch for one tank.
struct TankPlanFormView: View {
    let service: any TankPlanService
    let vessels: [TankPlan.Vessel]
    let onSaved: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var draft: TankPlanDraft
    @State private var batches = RecordLoader<[BatchOption]>()
    @State private var writer = RecordWriter()

    init(
        service: any TankPlanService,
        vessels: [TankPlan.Vessel],
        today: String,
        onSaved: @escaping () -> Void
    ) {
        self.service = service
        self.vessels = vessels
        self.onSaved = onSaved
        _draft = State(initialValue: TankPlanDraft(today: today))
    }

    var body: some View {
        NavigationStack {
            Form {
                if let failure = writer.failure {
                    Callout(tone: .error, title: Self.message(failure))
                        .accessibilityIdentifier("e09.plan.error")
                }
                Section { batchPicker }
                Section {
                    Picker(RecordText.text("tank_plan.vessel"), selection: $draft.vesselID) {
                        Text(RecordText.text("tank_plan.choose_vessel")).tag("")
                        ForEach(vessels) { vessel in
                            Text(vessel.name).tag(vessel.id)
                        }
                    }
                    .accessibilityIdentifier("e09.plan.vessel")
                    DatePicker(
                        RecordText.text("tank_plan.starts_on"), selection: $draft.startsOn, displayedComponents: .date
                    )
                    DatePicker(
                        RecordText.text("tank_plan.ends_on"), selection: $draft.endsOn, displayedComponents: .date
                    )
                    TextField(RecordText.text("tank_plan.volume"), text: $draft.volumeText)
                        .keyboardType(.decimalPad)
                } footer: {
                    Text(RecordText.text("tank_plan.ends_on_hint"))
                }
            }
            .disabled(writer.isSaving)
            .navigationTitle(RecordText.text("tank_plan.add"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(RecordText.text("record.cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(RecordText.text("tank_plan.save")) {
                        Task { await save() }
                    }
                    .disabled(writer.isSaving || !draft.canSave)
                    .accessibilityIdentifier("e09.plan.save")
                }
            }
        }
        .task { await loadBatches() }
        .newRetryDraft("vessels_plan_place")
    }

    @ViewBuilder
    private var batchPicker: some View {
        switch batches.load {
        case .loading:
            ProgressView(UiText.text("daily.loading"))
        case .denied, .failed:
            Callout(
                tone: .error,
                title: UiText.text("daily.error"),
                action: CalloutAction(title: UiText.text("daily.retry")) {
                    Task { await loadBatches() }
                }
            )
        case let .ready(options):
            if options.isEmpty {
                Text(RecordText.text("tank_plan.no_batch"))
                    .foregroundStyle(DemlemeColor.label2)
            } else {
                Picker(RecordText.text("tank_plan.batch"), selection: $draft.batchID) {
                    Text(RecordText.text("tank_plan.choose_batch")).tag("")
                    ForEach(options) { batch in
                        Text(batch.title).tag(batch.id)
                    }
                }
                .accessibilityIdentifier("e09.plan.batch")
            }
        }
    }

    /// The known field issues have their own texts.
    nonisolated static func message(_ failure: TankWriteFailure, locale: KatalogLocale = .device) -> String {
        let known = [
            "before_start", "in_past", "out_of_range", "batch_closed", "target_capacity_exceeded",
        ].filter { failure.codes.contains($0) }
        guard known.isEmpty else {
            return known.map { RecordText.text("tank_plan.error_\($0)", locale: locale) }.joined(separator: " ")
        }
        let key = failure.status == 403 ? "record.edit_denied" : "tank_plan.save_error"
        return RecordText.text(key, locale: locale)
    }

    private func loadBatches() async {
        let service = service
        await batches.run { try await service.batches() }
    }

    private func save() async {
        guard draft.canSave else { return }
        let service = service
        let draft = draft
        guard await writer.run({ try await service.place(draft) }) else { return }
        onSaved()
        dismiss()
    }
}
