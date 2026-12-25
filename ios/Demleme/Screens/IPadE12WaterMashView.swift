import SwiftUI

struct IPadE12WaterMashView: View {
    @State private var store: IPadE12WaterMashStore
    /// Kept here, so a reload of the lists does not lose the typed values.
    @State private var draft = IPadE12WaterDraft()
    private let acidService: (any IPadE12AcidService)?

    @MainActor
    init(service: any IPadE12WaterMashService) {
        _store = State(initialValue: IPadE12WaterMashStore(service: service))
        acidService = service as? any IPadE12AcidService
    }

    var body: some View {
        content
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(DemlemeColor.bg)
            .task { await store.load() }
    }

    @ViewBuilder
    private var content: some View {
        switch store.phase {
        case .idle, .loading:
            StateView(kind: .loading, title: IPadText.state("loading"))
        case .empty:
            StateView(
                kind: .empty,
                title: IPadText.state("empty"),
                actionTitle: IPadText.state("retry"),
                action: reload
            )
        case let .loaded(snapshot):
            loadedContent(snapshot)
        case .permission:
            StateView(
                kind: .permission,
                title: IPadText.state("permission"),
                actionTitle: IPadText.state("retry"),
                action: reload
            )
        case .failed:
            StateView(
                kind: .error,
                title: IPadText.state("error"),
                actionTitle: IPadText.state("retry"),
                action: reload
            )
        }
    }

    private func loadedContent(_ snapshot: IPadE12WaterMashSnapshot) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                if !snapshot.waterProfiles.isEmpty {
                    IPadE12WaterToolView(store: store, profiles: snapshot.waterProfiles, draft: $draft)
                }
                if let acidService {
                    IPadE12AcidSection(service: acidService)
                }
                waterSection(snapshot)
                mashSection(snapshot)
            }
            .padding(DemlemeMetric.space4)
        }
    }

    @ViewBuilder
    private func waterSection(_ snapshot: IPadE12WaterMashSnapshot) -> some View {
        if !snapshot.waterProfiles.isEmpty {
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                sectionHeader(IPadText.state("water"))
                ForEach(snapshot.waterProfiles) { profile in
                    waterCard(profile)
                }
            }
        }
    }

    @ViewBuilder
    private func mashSection(_ snapshot: IPadE12WaterMashSnapshot) -> some View {
        if !snapshot.mashProfiles.isEmpty {
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                sectionHeader(IPadText.state("mash"))
                ForEach(snapshot.mashProfiles) { profile in
                    mashCard(profile)
                }
            }
        }
    }

    private func sectionHeader(_ title: String) -> some View {
        Text(title)
            .font(.headline)
            .foregroundStyle(DemlemeColor.label)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
    }

    private func waterCard(_ profile: IPadE12WaterProfile) -> some View {
        SummaryCard(
            title: profile.name,
            value: displayNumber(profile.phValue),
            unit: "pH",
            footnote: footnote(profile.ions.map { value in
                IPadE12ProfileValue(id: UiText.text("water_profiles.\(value.id)"), value: value.value)
            })
        )
        .accessibilityIdentifier("e12.water.\(profile.id)")
    }

    private func mashCard(_ profile: IPadE12MashProfile) -> some View {
        SummaryCard(
            title: profile.name,
            value: displayNumber(profile.targetPhValue),
            unit: "pH",
            footnote: footnote(profile.acids)
        )
        .accessibilityIdentifier("e12.mash.\(profile.id)")
    }

    private func displayNumber(_ value: Double?) -> String {
        guard let value else { return "—" }
        return UiText.number(value)
    }

    private func footnote(_ values: [IPadE12ProfileValue]) -> String? {
        guard !values.isEmpty else { return nil }
        return values
            .map { "\($0.id) \(UiText.number($0.value))" }
            .joined(separator: " · ")
    }

    private func reload() {
        Task { await store.reload() }
    }
}
