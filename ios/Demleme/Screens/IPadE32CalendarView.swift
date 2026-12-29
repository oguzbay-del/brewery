import SwiftUI

@MainActor
struct IPadE32CalendarView: View {
    @State private var store: IPadE32CalendarStore

    init(service: any IPadE32CalendarService) {
        _store = State(initialValue: IPadE32CalendarStore(service: service))
    }

    init(api: APIClient) {
        self.init(service: LiveIPadE32CalendarService(api: api))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(IPadText.state("calendar"))
                .font(.title2.weight(.semibold))
            planBar
            Divider()
            content
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .task { await store.load() }
        .task(id: store.selectedRecipeID) { await store.loadRecipeVersionsIfNeeded() }
    }

    private var planBar: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .bottom, spacing: 12) { planControls }
            VStack(alignment: .leading, spacing: 12) { planControls }
        }
    }

    @ViewBuilder
    private var planControls: some View {
        recipePicker
        if store.recipesFailed {
            Text(IPadCalendarCopy.recipesFailed())
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .accessibilityIdentifier("e32.recipes_failed")
        }
        if store.selectedVersions.count > 1 {
            versionPicker
        }
        DatePicker(
            selection: Binding(
                get: { store.targetDate },
                set: { store.setTargetDate($0) }
            ),
            displayedComponents: .date
        ) {
            Text(IPadText.state("target_date"))
        }
        Button {
            Task { await store.plan() }
        } label: {
            Text(IPadText.state("plan"))
        }
        .buttonStyle(.borderedProminent)
        .disabled(!store.canPlan)
    }

    private var recipePicker: some View {
        Picker(IPadCalendarCopy.recipe(), selection: recipeSelection) {
            Text(IPadCalendarCopy.choose()).tag("")
            ForEach(store.recipeOptions) { option in
                Text(option.name).tag(option.id)
            }
        }
        .pickerStyle(.menu)
        .frame(maxWidth: 360)
        .accessibilityIdentifier("e32.recipe_version.\(store.recipeVersionID)")
    }

    private var versionPicker: some View {
        Picker(IPadCalendarCopy.version(), selection: versionSelection) {
            ForEach(store.selectedVersions) { version in
                Text(version.label).tag(version.id)
            }
        }
        .pickerStyle(.menu)
        .frame(maxWidth: 240)
        .accessibilityIdentifier("e32.recipe_version_choice.\(store.recipeVersionID)")
    }

    private var recipeSelection: Binding<String> {
        Binding(
            get: { store.selectedRecipeID },
            set: { store.setSelectedRecipeID($0) }
        )
    }

    private var versionSelection: Binding<String> {
        Binding(
            get: { store.recipeVersionID },
            set: { store.setRecipeVersionID($0) }
        )
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            StateView(kind: .loading, title: UiText.text("daily.loading"))
                .frame(maxWidth: .infinity, minHeight: 160)
        case let .ready(snapshot), let .planned(snapshot):
            sectionScroller(snapshot)
        case .failed:
            StateView(
                kind: .error,
                title: IPadText.state("error"),
                actionTitle: IPadText.state("retry"),
                action: { Task { await store.load() } }
            )
        }
    }

    private func sectionScroller(_ snapshot: IPadScreenSnapshot) -> some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 20) {
                ForEach(Array(snapshot.sections.enumerated()), id: \.offset) { _, section in
                    sectionView(section)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func sectionView(_ section: IPadScreenSection) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(section.title)
                .font(.headline)
            if section.records.isEmpty {
                Text(IPadText.state("empty"))
                    .foregroundStyle(.secondary)
            } else {
                ForEach(section.records, id: \.id) { record in
                    recordView(record)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func recordView(_ record: IPadScreenRecord) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Text(record.title)
                .font(.body.weight(.medium))
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
            if let summary = record.summary {
                Text(summary)
                    .font(.subheadline)
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(Array(record.fields.enumerated()), id: \.offset) { _, field in
                SummaryRow(label: field.label, value: field.value)
            }
        }
        .padding(DemlemeMetric.space3)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd, style: .continuous)
        )
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("e32.record.\(record.id)")
    }
}
