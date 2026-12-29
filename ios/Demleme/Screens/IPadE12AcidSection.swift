import OpenAPIRuntime
import SwiftUI

/// The inputs of `tool_acid_adjust`. The server calculates the acid amounts.
struct IPadE12AcidInput: Equatable, Sendable {
    var acid: String
    var concentrationPct: Double
    var mashPh: Double
    var targetPh: Double
    var spargeTargetPh: Double
    var grainKg: Double
    var mashThickness: Double
    var spargeL: Double
    var spargeWaterPh: Double
    var spargeBicarbonatePpm: Double

    /// The server field names.
    var body: [String: (any Sendable)?] {
        [
            "acid": acid, "concentration_pct": concentrationPct, "mash_ph": mashPh,
            "target_ph": targetPh, "sparge_target_ph": spargeTargetPh, "grain_kg": grainKg,
            "mash_thickness_l_per_kg": mashThickness, "sparge_l": spargeL,
            "sparge_water_ph": spargeWaterPh, "sparge_bicarbonate_ppm": spargeBicarbonatePpm,
        ]
    }
}

/// Acid amounts in mL, as the server gives them for a liquid acid.
struct IPadE12AcidResult: Equatable, Sendable, Decodable {
    let mashAmount: Double
    let spargeAcidMl: Double

    private enum CodingKeys: String, CodingKey {
        case mashAmount = "mash_amount"
        case spargeAcidMl = "sparge_acid_ml"
    }
}

/// The typed text of the acid section.
struct IPadE12AcidDraft: Equatable {
    var acid = "lactic"
    var concentration = "88"
    var mashPh = IPadE12WaterDraft.fieldText(5.8)
    var targetPh = IPadE12WaterDraft.fieldText(5.4)
    var spargeTargetPh = IPadE12WaterDraft.fieldText(5.8)
    var grain = ""
    var thickness = "3"
    var sparge = ""
    var spargeWaterPh = IPadE12WaterDraft.fieldText(7.4)
    var bicarbonate = ""

    /// `nil` when a needed field is empty or not a number. An empty bicarbonate field is zero.
    func input(locale: Locale = .current) -> IPadE12AcidInput? {
        func number(_ text: String) -> Double? { DailyInput.positiveNumber(text, locale: locale) }
        let bicarbonatePpm = bicarbonate.trimmingCharacters(in: .whitespaces).isEmpty
            ? 0 : DailyInput.amount(bicarbonate, locale: locale)
        guard
            let concentrationPct = number(concentration), let mash = number(mashPh),
            let target = number(targetPh), let spargeTarget = number(spargeTargetPh),
            let grainKg = number(grain), let mashThickness = number(thickness),
            let spargeL = number(sparge), let water = number(spargeWaterPh),
            let ppm = bicarbonatePpm, ppm >= 0
        else { return nil }
        return IPadE12AcidInput(
            acid: acid, concentrationPct: concentrationPct, mashPh: mash, targetPh: target,
            spargeTargetPh: spargeTarget, grainKg: grainKg, mashThickness: mashThickness,
            spargeL: spargeL, spargeWaterPh: water, spargeBicarbonatePpm: ppm
        )
    }
}

protocol IPadE12AcidService: Sendable {
    func adjustAcid(_ input: IPadE12AcidInput) async throws -> IPadE12AcidResult
}

extension LiveIPadE12WaterMashService: IPadE12AcidService {
    /// `tool_acid_adjust`.
    func adjustAcid(_ input: IPadE12AcidInput) async throws -> IPadE12AcidResult {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE12WaterMashServiceError.noWorkspace
        }
        let body = try OpenAPIObjectContainer(unvalidatedValue: input.body)
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            let output = try await api.client.tool_acid_adjust(
                .init(path: .init(workspace_id: workspaceID), body: .json(body))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        guard let data = response.data else {
            throw IPadE12WaterMashServiceError.unreadableResponse
        }
        return try JSONDecoder().decode(IPadE12AcidResult.self, from: data)
    }
}

/// The acid section of E12 (`pane-wa`): mash and sparge acid for a target pH.
struct IPadE12AcidSection: View {
    let service: any IPadE12AcidService

    @State private var draft = IPadE12AcidDraft()
    @State private var result: IPadE12AcidResult?
    /// Catalog key of the last problem.
    @State private var problem: String?
    @State private var working = false

    private let columns = [GridItem(.adaptive(minimum: 180), spacing: DemlemeMetric.space3)]

    var body: some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Text(UiText.text("e12.acid_title"))
                .font(.headline)
                .foregroundStyle(DemlemeColor.label)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            Picker(UiText.text("e12.acid_type"), selection: $draft.acid) {
                Text(UiText.text("e12.acid_lactic")).tag("lactic")
                Text(UiText.text("e12.acid_phosphoric")).tag("phosphoric")
            }
            .pickerStyle(.menu)
            .frame(minHeight: 44)
            .accessibilityIdentifier("e12.acid.type")
            LazyVGrid(columns: columns, alignment: .leading, spacing: DemlemeMetric.space3) {
                field("concentration", $draft.concentration)
                field("mash_ph", $draft.mashPh)
                field("target_ph", $draft.targetPh)
                field("grain", $draft.grain)
                field("thickness", $draft.thickness)
                field("sparge_water", $draft.sparge)
                field("sparge_water_ph", $draft.spargeWaterPh)
                field("sparge_target_ph", $draft.spargeTargetPh)
                field("bicarbonate", $draft.bicarbonate)
            }
            Button(UiText.text("e12.acid_calculate"), action: calculate)
                .buttonStyle(.gristoraPrimary)
                .disabled(working)
                .accessibilityIdentifier("e12.acid.calculate")
            if working { ProgressView(UiText.text("daily.loading")) }
            if let problem {
                Callout(tone: .error, title: UiText.text(problem))
            }
            if let result {
                LazyVGrid(columns: columns, alignment: .leading, spacing: DemlemeMetric.space3) {
                    card("mash_result", result.mashAmount)
                    card("sparge_result", result.spargeAcidMl)
                }
            }
        }
        .onChange(of: draft) {
            result = nil
            problem = nil
        }
    }

    private func field(_ key: String, _ text: Binding<String>) -> some View {
        let label = UiText.text("e12.acid_\(key)")
        return VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            Text(label)
                .font(.footnote)
                .foregroundStyle(DemlemeColor.label2)
                .fixedSize(horizontal: false, vertical: true)
            TextField(label, text: text)
                .keyboardType(.decimalPad)
                .textFieldStyle(.roundedBorder)
                .frame(minHeight: 44)
                .accessibilityLabel(label)
                .accessibilityIdentifier("e12.acid.\(key)")
        }
    }

    private func card(_ key: String, _ value: Double) -> some View {
        SummaryCard(
            title: UiText.text("e12.acid_\(key)"),
            value: IPadE12WaterDraft.text(value),
            unit: "mL"
        )
        .accessibilityIdentifier("e12.acid.\(key)")
    }

    private func calculate() {
        guard let input = draft.input() else {
            problem = "e12.acid_invalid"
            return
        }
        problem = nil
        working = true
        Task {
            do {
                let answer = try await service.adjustAcid(input)
                // An answer for inputs that changed in between is not shown.
                if draft.input() == input { result = answer }
            } catch {
                problem = "e12.acid_failed"
            }
            working = false
        }
    }
}
