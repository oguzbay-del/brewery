import SwiftUI

enum PhoneE16RefractometerMode: String, CaseIterable, Identifiable, Sendable {
    case unfermented
    case fermenting

    var id: String { rawValue }

    var title: String {
        PhoneE16Text.modeTitle(self)
    }
}

enum PhoneE16GravityUnit: String, CaseIterable, Identifiable, Sendable {
    case sg
    case plato
    case brix

    var id: String { rawValue }

    var title: String {
        PhoneE16Text.unitTitle(self)
    }
}

enum PhoneE16ToolRequest: Equatable, Sendable {
    case refractometerUnfermented(brix: String)
    case refractometerFermenting(originalGravity: String, currentBrix: String)
    case carbonation(volume: String, co2: String, temperature: String)
    case dilution(volume: String, gravity: String, addedVolume: String)
    case gravityConvert(reading: String, fromUnit: String, toUnit: String)

    var action: PhoneCompactAction {
        PhoneCompactAction(
            id: actionID,
            title: actionTitle,
            systemImage: actionSystemImage,
            capability: .runTool
        )
    }

    private var actionID: String {
        switch self {
        case .refractometerUnfermented:
            return "refractometer_unfermented"
        case .refractometerFermenting:
            return "refractometer_fermenting"
        case .carbonation:
            return "carbonation"
        case .dilution:
            return "dilution"
        case .gravityConvert:
            return "gravity_convert"
        }
    }

    private var actionTitle: String {
        PhoneE16Text.actionTitle(for: self)
    }

    private var actionSystemImage: String? {
        switch self {
        case .refractometerUnfermented, .refractometerFermenting:
            return "drop"
        case .carbonation:
            return "bubbles.and.sparkles"
        case .dilution:
            return "arrow.down.right.and.arrow.up.left"
        case .gravityConvert:
            return "arrow.left.arrow.right"
        }
    }
}

struct PhoneE16ToolResult: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let value: String
}

/// Compact phone adapter for E16 tools. The view sends input values to the
/// caller and shows the server result. The view does not calculate.
struct PhoneE16CompactView: View {
    let results: [PhoneE16ToolResult]
    /// Runs the tools with a generic form. Nil hides their list.
    var engine: (any E16EngineService)?
    let perform: (PhoneE16ToolRequest) -> Void

    @State private var refractometerMode: PhoneE16RefractometerMode = .unfermented
    @State private var refractometerBrix = ""
    @State private var originalGravity = ""
    @State private var currentBrix = ""
    @State private var carbonationVolumeL = ""
    @State private var co2 = ""
    @State private var temperatureC = ""
    @State private var dilutionVolumeL = ""
    @State private var dilutionGravity = ""
    @State private var addedVolume = ""
    @State private var convertReading = ""
    @State private var convertFromUnit: PhoneE16GravityUnit = .sg
    @State private var convertToUnit: PhoneE16GravityUnit = .plato

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                refractometerForm
                carbonationForm
                dilutionForm
                gravityForm
                resultSection
                if let engine {
                    PhoneE16EngineList(service: engine)
                }
            }
            .padding(DemlemeMetric.space4)
        }
        .background(DemlemeColor.bg.ignoresSafeArea())
        .accessibilityIdentifier("phone.e16.screen")
    }
}

extension PhoneE16CompactView {
    private var refractometerForm: some View {
        toolCard(
            title: PhoneE16Text.refractometerTitle,
            systemImage: "drop",
            identifier: "refractometer"
        ) {
            Picker(PhoneE16Text.modeLabel, selection: $refractometerMode) {
                ForEach(PhoneE16RefractometerMode.allCases) { mode in
                    Text(mode.title).tag(mode)
                }
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("phone.e16.refractometer.mode")

            if refractometerMode == .unfermented {
                decimalField(
                    PhoneE16Text.brixLabel,
                    text: $refractometerBrix,
                    identifier: "brix"
                )
            } else {
                decimalField(
                    PhoneE16Text.originalGravityLabel,
                    text: $originalGravity,
                    identifier: "original_gravity"
                )
                decimalField(
                    PhoneE16Text.currentBrixLabel,
                    text: $currentBrix,
                    identifier: "current_brix"
                )
            }

            Button {
                perform(refractometerRequest)
            } label: {
                Label(PhoneE16Text.calculateTitle, systemImage: "function")
            }
            .buttonStyle(.gristoraPrimary)
            .accessibilityIdentifier("phone.e16.refractometer.calculate")
        }
    }

    private var refractometerRequest: PhoneE16ToolRequest {
        switch refractometerMode {
        case .unfermented:
            return .refractometerUnfermented(brix: refractometerBrix)
        case .fermenting:
            return .refractometerFermenting(
                originalGravity: originalGravity,
                currentBrix: currentBrix
            )
        }
    }

    private var carbonationForm: some View {
        toolCard(
            title: PhoneE16Text.carbonationTitle,
            systemImage: "bubbles.and.sparkles",
            identifier: "carbonation"
        ) {
            decimalField(
                PhoneE16Text.volumeLabel,
                text: $carbonationVolumeL,
                identifier: "carbonation_volume"
            )
            decimalField(
                PhoneE16Text.co2Label,
                text: $co2,
                identifier: "co2"
            )
            decimalField(
                PhoneE16Text.temperatureLabel,
                text: $temperatureC,
                identifier: "temperature"
            )
            Button {
                perform(
                    .carbonation(
                        volume: carbonationVolumeL,
                        co2: co2,
                        temperature: temperatureC
                    )
                )
            } label: {
                Label(PhoneE16Text.calculateTitle, systemImage: "function")
            }
            .buttonStyle(.gristoraSecondary)
            .accessibilityIdentifier("phone.e16.carbonation.calculate")
        }
    }
}

extension PhoneE16CompactView {
    private var dilutionForm: some View {
        toolCard(
            title: PhoneE16Text.dilutionTitle,
            systemImage: "arrow.down.right.and.arrow.up.left",
            identifier: "dilution"
        ) {
            decimalField(
                PhoneE16Text.volumeLabel,
                text: $dilutionVolumeL,
                identifier: "dilution_volume"
            )
            decimalField(
                PhoneE16Text.gravityLabel,
                text: $dilutionGravity,
                identifier: "gravity"
            )
            decimalField(
                PhoneE16Text.addedVolumeLabel,
                text: $addedVolume,
                identifier: "added_volume"
            )
            Button {
                perform(
                    .dilution(
                        volume: dilutionVolumeL,
                        gravity: dilutionGravity,
                        addedVolume: addedVolume
                    )
                )
            } label: {
                Label(PhoneE16Text.calculateTitle, systemImage: "function")
            }
            .buttonStyle(.gristoraSecondary)
            .accessibilityIdentifier("phone.e16.dilution.calculate")
        }
    }

    private var gravityForm: some View {
        toolCard(
            title: PhoneE16Text.gravityTitle,
            systemImage: "arrow.left.arrow.right",
            identifier: "gravity"
        ) {
            decimalField(
                PhoneE16Text.readingLabel,
                text: $convertReading,
                identifier: "reading"
            )
            Picker(PhoneE16Text.fromUnitLabel, selection: $convertFromUnit) {
                ForEach(PhoneE16GravityUnit.allCases) { unit in
                    Text(unit.title).tag(unit)
                }
            }
            .pickerStyle(.menu)
            .accessibilityIdentifier("phone.e16.gravity.from_unit")
            Picker(PhoneE16Text.toUnitLabel, selection: $convertToUnit) {
                ForEach(PhoneE16GravityUnit.allCases) { unit in
                    Text(unit.title).tag(unit)
                }
            }
            .pickerStyle(.menu)
            .accessibilityIdentifier("phone.e16.gravity.to_unit")
            Button {
                perform(
                    .gravityConvert(
                        reading: convertReading,
                        fromUnit: convertFromUnit.rawValue,
                        toUnit: convertToUnit.rawValue
                    )
                )
            } label: {
                Label(PhoneE16Text.convertTitle, systemImage: "function")
            }
            .buttonStyle(.gristoraSecondary)
            .accessibilityIdentifier("phone.e16.gravity.calculate")
        }
    }

    @ViewBuilder
    private var resultSection: some View {
        if !results.isEmpty {
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                Text(PhoneE16Text.resultSectionTitle)
                    .font(.headline)
                    .accessibilityAddTraits(.isHeader)

                ForEach(results) { result in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(result.title)
                            .font(.caption)
                            .foregroundStyle(DemlemeColor.label2)
                        Text(result.value)
                            .font(.body)
                    }
                    .accessibilityIdentifier("phone.e16.result.\(result.id)")
                }
            }
            .padding(DemlemeMetric.space4)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                DemlemeColor.card,
                in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd)
            )
            .accessibilityIdentifier("phone.e16.result")
        }
    }

    private func toolCard<Content: View>(
        title: String,
        systemImage: String,
        identifier: String,
        @ViewBuilder content: () -> Content
    ) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
            Label(title, systemImage: systemImage)
                .font(.headline)
                .accessibilityAddTraits(.isHeader)

            content()
        }
        .padding(DemlemeMetric.space4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            DemlemeColor.card,
            in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd)
        )
        .accessibilityIdentifier("phone.e16.tool.\(identifier)")
    }

    private func decimalField(
        _ title: String,
        text: Binding<String>,
        identifier: String
    ) -> some View {
        TextField(title, text: text)
            .keyboardType(.decimalPad)
            .textFieldStyle(.roundedBorder)
            .accessibilityIdentifier("phone.e16.field.\(identifier)")
    }
}
