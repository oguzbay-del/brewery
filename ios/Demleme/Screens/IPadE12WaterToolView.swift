import SwiftUI

/// The water tool of E12 (`pane-wa`): source and target water, ions, salts, calculation, best
/// match and save. The server calculates every figure.
struct IPadE12WaterToolView: View {
    let store: IPadE12WaterMashStore
    let profiles: [IPadE12WaterProfile]
    @Binding var draft: IPadE12WaterDraft

    /// Catalog key of a problem that the app found before a request.
    @State private var inputProblem: String?

    private let columns = [GridItem(.adaptive(minimum: 180), spacing: DemlemeMetric.space3)]

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            ScreenTipView(.waterMashPH)
            pickers
            fields
            actions
            notice
            results
        }
        .onAppear { draft.seed(from: profiles) }
        .onChange(of: draft) { old, new in
            if new.changesFigures(of: old) { store.invalidateResults() }
        }
    }

    private var pickers: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space2) {
            Picker(Self.text("source"), selection: sourceSelection) {
                ForEach(profiles) { Text($0.name).tag($0.id) }
            }
            .accessibilityIdentifier("e12.source")
            Picker(Self.text("target"), selection: $draft.targetID) {
                Text(Self.text("no_target")).tag("")
                ForEach(profiles) { Text($0.name).tag($0.id) }
            }
            .accessibilityIdentifier("e12.target")
            Toggle(Self.text("exclude_chalk"), isOn: $draft.excludesChalk)
        }
        .pickerStyle(.menu)
        .frame(minHeight: 44)
    }

    private var sourceSelection: Binding<String> {
        Binding(
            get: { draft.sourceID },
            set: { id in
                if let profile = profiles.first(where: { $0.id == id }) { draft.select(profile) }
            }
        )
    }

    private var fields: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            LazyVGrid(columns: columns, alignment: .leading, spacing: DemlemeMetric.space3) {
                field(Self.text("mash_water"), text: $draft.mashWater, id: "e12.mash_water")
                field(Self.text("sparge_water"), text: $draft.sparge, id: "e12.sparge_water")
                field(Self.text("source_ph"), text: $draft.ph, id: "e12.source_ph")
            }
            header(Self.text("ions"))
            LazyVGrid(columns: columns, alignment: .leading, spacing: DemlemeMetric.space3) {
                ForEach(IPadE12Ion.allCases, id: \.self) { ion in
                    field(Self.ionLabel(ion.rawValue), text: ionText(ion), id: "e12.ion.\(ion.rawValue)")
                }
            }
            header(Self.text("salts"))
            LazyVGrid(columns: columns, alignment: .leading, spacing: DemlemeMetric.space3) {
                ForEach(IPadE12Salt.allCases, id: \.self) { salt in
                    field(Self.saltLabel(salt.rawValue), text: saltText(salt), id: "e12.salt.\(salt.rawValue)")
                }
            }
        }
    }

    private var actions: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: DemlemeMetric.space3) { actionButtons }
            VStack(alignment: .leading, spacing: DemlemeMetric.space2) { actionButtons }
        }
    }

    @ViewBuilder
    private var actionButtons: some View {
        Button(Self.text("calculate"), action: calculate)
            .buttonStyle(.gristoraPrimary)
            .accessibilityIdentifier("e12.calculate")
        Button(Self.text("match"), action: findMatch)
            .buttonStyle(.gristoraSecondary)
            .disabled(draft.targetID.isEmpty)
            .accessibilityIdentifier("e12.match")
        Button(Self.text("save"), action: save)
            .buttonStyle(.gristoraSecondary)
            .accessibilityIdentifier("e12.save")
    }

    @ViewBuilder
    private var notice: some View {
        if let inputProblem {
            Callout(tone: .error, title: Self.text(inputProblem))
        }
        switch store.action {
        case .idle: EmptyView()
        case .working: ProgressView(UiText.text("daily.loading"))
        case .saved: Callout(tone: .success, title: Self.text("saved"))
        case .denied: Callout(tone: .error, title: Self.text("denied"))
        case .conflict: Callout(tone: .warning, title: Self.text("conflict"))
        case .failed: Callout(tone: .error, title: Self.text("failed"))
        case let .invalid(fields):
            Callout(
                tone: .error,
                title: Self.text("refused"),
                message: fields.map { Self.fieldLabel($0) }.joined(separator: ", ")
            )
        }
    }

    @ViewBuilder
    private var results: some View {
        if let calculation = store.calculation {
            header(Self.text("results"))
            ForEach(calculation.warnings, id: \.self) { code in
                Callout(tone: .warning, title: Self.text("warning.\(code)"))
            }
            cards(Self.resultCards(calculation))
        }
        if let match = store.match {
            header(Self.text("best_fit"))
            cards(match.bestFit.map { Card(id: "fit.\($0.id)", title: Self.ionLabel($0.id), value: $0.value) })
            if !match.sparge.isEmpty {
                header(Self.text("sparge_salts"))
                cards(match.sparge.map { salt in
                    Card(id: "sparge.\(salt.id)", title: Self.saltLabel(salt.id), value: salt.value, unit: "g")
                })
            }
        }
    }

    private struct Card: Identifiable {
        let id: String
        let title: String
        let value: Double
        var unit = ""
    }

    private static func resultCards(_ result: IPadE12WaterCalcResult) -> [Card] {
        var cards: [Card] = []
        if let ph = result.waterPh {
            cards.append(Card(id: "water_ph", title: text("water_ph"), value: ph, unit: "pH"))
        }
        cards += result.stats.map { stat in
            let unit = stat.id == "sulfate_chloride_ratio" ? "" : "ppm"
            return Card(id: stat.id, title: text("stat.\(stat.id)"), value: stat.value, unit: unit)
        }
        cards += result.mash.map { Card(id: "mash.\($0.id)", title: ionLabel($0.id), value: $0.value) }
        return cards
    }

    private func cards(_ cards: [Card]) -> some View {
        LazyVGrid(columns: columns, alignment: .leading, spacing: DemlemeMetric.space3) {
            ForEach(cards) { card in
                SummaryCard(title: card.title, value: IPadE12WaterDraft.text(card.value), unit: card.unit)
                    .accessibilityIdentifier("e12.result.\(card.id)")
            }
        }
    }

    private func header(_ title: String) -> some View {
        Text(title)
            .font(.headline)
            .foregroundStyle(DemlemeColor.label)
            .fixedSize(horizontal: false, vertical: true)
            .accessibilityAddTraits(.isHeader)
    }

    private func field(_ label: String, text: Binding<String>, id: String) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(label)
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
            TextField(label, text: text)
                .keyboardType(.decimalPad)
                .textFieldStyle(.roundedBorder)
                .frame(minHeight: 44)
                .accessibilityLabel(label)
                .accessibilityIdentifier(id)
        }
    }

    private func ionText(_ ion: IPadE12Ion) -> Binding<String> {
        Binding(get: { draft.ions[ion] ?? "" }, set: { draft.ions[ion] = $0 })
    }

    private func saltText(_ salt: IPadE12Salt) -> Binding<String> {
        Binding(
            get: { draft.salts[salt] ?? "" },
            set: { value in
                draft.salts[salt] = value
                store.invalidateResults()
            }
        )
    }

    private func calculate() {
        guard let request = draft.calculation(profiles) else {
            inputProblem = "invalid"
            return
        }
        inputProblem = nil
        Task { await store.calculate(request) }
    }

    private func findMatch() {
        guard let request = draft.matchRequest(profiles) else {
            inputProblem = "invalid"
            return
        }
        inputProblem = nil
        Task {
            if let match = await store.findMatch(request) { draft.apply(match) }
        }
    }

    private func save() {
        guard let ions = draft.changedIons() else {
            inputProblem = "invalid_ion"
            return
        }
        guard !ions.isEmpty else {
            inputProblem = "no_change"
            return
        }
        inputProblem = nil
        let id = draft.sourceID
        let version = draft.version
        Task {
            guard let profile = await store.save(id: id, version: version, ions: ions) else { return }
            draft.follow(profile, saved: store.action == .saved ? ions : [])
        }
    }

    /// The label of a refused field path of the server.
    static func fieldLabel(_ path: String) -> String {
        let parts = path.split(separator: "/").map(String.init)
        let name = parts.last ?? path
        if parts.first == "salts" { return text("salts") }
        if let ion = IPadE12Ion.allCases.first(where: { $0.toolField == name || $0.profileField == name }) {
            let label = ionLabel(ion.rawValue)
            return parts.first == "target" ? "\(text("target")): \(label)" : label
        }
        switch name {
        case "ph": return text("source_ph")
        case "mash_water_l": return text("mash_water")
        case "sparge_l": return text("sparge_water")
        default: return path
        }
    }

    private static func text(_ key: String) -> String {
        UiText.text("e12.\(key)")
    }

    private static func ionLabel(_ ion: String) -> String {
        UiText.text("water_profiles.\(ion)")
    }

    private static func saltLabel(_ salt: String) -> String {
        "\(text("salt.\(salt)")) (g)"
    }
}
