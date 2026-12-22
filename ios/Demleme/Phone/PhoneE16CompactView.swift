import SwiftUI

enum PhoneE16RefractometerMode: String, CaseIterable, Identifiable, Sendable {
    case unfermented
    case fermenting

    var id: String { rawValue }

    var title: String {
        PhoneE16Text.modeTitle(self)
    }
}

enum PhoneE16ToolRequest: Equatable, Sendable {
    case refractometerUnfermented(plato: String)
    case refractometerFermenting(originalGravity: String, currentPlato: String)
    case carbonation(temperatureC: String, pressureKpa: String)
    case dilution(gravity: String, volumeL: String, targetGravity: String)
    case gravityConvert(gravity: String)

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
    let perform: (PhoneE16ToolRequest) -> Void

    @State private var refractometerMode: PhoneE16RefractometerMode = .unfermented
    @State private var refractometerPlato = ""
    @State private var originalGravity = ""
    @State private var currentPlato = ""
    @State private var temperatureC = ""
    @State private var pressureKpa = ""
    @State private var dilutionGravity = ""
    @State private var volumeL = ""
    @State private var targetGravity = ""
    @State private var convertGravity = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: DemlemeMetric.space4) {
                refractometerForm
                carbonationForm
                dilutionForm
                gravityForm
                resultSection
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
                    PhoneE16Text.platoLabel,
                    text: $refractometerPlato,
                    identifier: "plato"
                )
            } else {
                decimalField(
                    PhoneE16Text.originalGravityLabel,
                    text: $originalGravity,
                    identifier: "original_gravity"
                )
                decimalField(
                    PhoneE16Text.currentPlatoLabel,
                    text: $currentPlato,
                    identifier: "current_plato"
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
            return .refractometerUnfermented(plato: refractometerPlato)
        case .fermenting:
            return .refractometerFermenting(
                originalGravity: originalGravity,
                currentPlato: currentPlato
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
                PhoneE16Text.temperatureLabel,
                text: $temperatureC,
                identifier: "temperature"
            )
            decimalField(
                PhoneE16Text.pressureLabel,
                text: $pressureKpa,
                identifier: "pressure"
            )
            Button {
                perform(
                    .carbonation(
                        temperatureC: temperatureC,
                        pressureKpa: pressureKpa
                    )
                )
            } label: {
                Label(PhoneE16Text.calculateTitle, systemImage: "function")
            }
            .buttonStyle(.gristoraPrimary)
            .accessibilityIdentifier("phone.e16.carbonation.calculate")
        }
    }

    private var dilutionForm: some View {
        toolCard(
            title: PhoneE16Text.dilutionTitle,
            systemImage: "arrow.down.right.and.arrow.up.left",
            identifier: "dilution"
        ) {
            decimalField(
                PhoneE16Text.gravityLabel,
                text: $dilutionGravity,
                identifier: "gravity"
            )
            decimalField(
                PhoneE16Text.volumeLabel,
                text: $volumeL,
                identifier: "volume"
            )
            decimalField(
                PhoneE16Text.targetGravityLabel,
                text: $targetGravity,
                identifier: "target_gravity"
            )
            Button {
                perform(
                    .dilution(
                        gravity: dilutionGravity,
                        volumeL: volumeL,
                        targetGravity: targetGravity
                    )
                )
            } label: {
                Label(PhoneE16Text.calculateTitle, systemImage: "function")
            }
            .buttonStyle(.gristoraPrimary)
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
                PhoneE16Text.gravityLabel,
                text: $convertGravity,
                identifier: "gravity"
            )
            Button {
                perform(.gravityConvert(gravity: convertGravity))
            } label: {
                Label(PhoneE16Text.convertTitle, systemImage: "function")
            }
            .buttonStyle(.gristoraPrimary)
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
