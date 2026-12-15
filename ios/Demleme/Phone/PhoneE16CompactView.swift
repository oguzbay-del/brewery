import SwiftUI

enum PhoneE16RefractometerMode: String, CaseIterable, Identifiable, Sendable {
    case unfermented
    case fermenting

    var id: String { rawValue }

    var title: String {
        switch self {
        case .unfermented:
            return "Unfermented"
        case .fermenting:
            return "Fermenting"
        }
    }
}

enum PhoneE16ToolRequest: Equatable, Sendable {
    case refractometerUnfermented(originalGravity: String, finalGravity: String)
    case refractometerFermenting(originalGravity: String, currentGravity: String)
    case carbonation(temperatureC: String, pressureKpa: String)
    case dilution(gravity: String, volumeL: String, targetGravity: String)
    case gravityConvert(plato: String)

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
        switch self {
        case .refractometerUnfermented, .refractometerFermenting:
            return "Calculate with refractometer"
        case .carbonation:
            return "Calculate carbonation"
        case .dilution:
            return "Calculate dilution"
        case .gravityConvert:
            return "Convert gravity"
        }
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
    @State private var originalGravity = ""
    @State private var finalGravity = ""
    @State private var temperatureC = ""
    @State private var pressureKpa = ""
    @State private var gravity = ""
    @State private var volumeL = ""
    @State private var targetGravity = ""
    @State private var plato = ""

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

    private var refractometerForm: some View {
        toolCard(
            title: "Refractometer",
            systemImage: "drop",
            identifier: "refractometer"
        ) {
            Picker("Mode", selection: $refractometerMode) {
                ForEach(PhoneE16RefractometerMode.allCases) { mode in
                    Text(mode.title).tag(mode)
                }
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("phone.e16.refractometer.mode")

            decimalField(
                "Original gravity",
                text: $originalGravity,
                identifier: "original_gravity"
            )
            decimalField(
                refractometerMode == .unfermented ? "Final gravity" : "Current gravity",
                text: $finalGravity,
                identifier: "final_gravity"
            )

            Button {
                let request: PhoneE16ToolRequest
                switch refractometerMode {
                case .unfermented:
                    request = .refractometerUnfermented(
                        originalGravity: originalGravity,
                        finalGravity: finalGravity
                    )
                case .fermenting:
                    request = .refractometerFermenting(
                        originalGravity: originalGravity,
                        currentGravity: finalGravity
                    )
                }
                perform(request)
            } label: {
                Label("Calculate", systemImage: "function")
            }
            .buttonStyle(.gristoraPrimary)
            .accessibilityIdentifier("phone.e16.refractometer.calculate")
        }
    }

    private var carbonationForm: some View {
        toolCard(
            title: "Carbonation",
            systemImage: "bubbles.and.sparkles",
            identifier: "carbonation"
        ) {
            decimalField("Temperature (C)", text: $temperatureC, identifier: "temperature")
            decimalField("Pressure (kPa)", text: $pressureKpa, identifier: "pressure")

            Button {
                perform(
                    .carbonation(
                        temperatureC: temperatureC,
                        pressureKpa: pressureKpa
                    )
                )
            } label: {
                Label("Calculate", systemImage: "function")
            }
            .buttonStyle(.gristoraPrimary)
            .accessibilityIdentifier("phone.e16.carbonation.calculate")
        }
    }

    private var dilutionForm: some View {
        toolCard(
            title: "Dilution",
            systemImage: "arrow.down.right.and.arrow.up.left",
            identifier: "dilution"
        ) {
            decimalField("Gravity", text: $gravity, identifier: "gravity")
            decimalField("Volume (L)", text: $volumeL, identifier: "volume")
            decimalField("Target gravity", text: $targetGravity, identifier: "target_gravity")

            Button {
                perform(
                    .dilution(
                        gravity: gravity,
                        volumeL: volumeL,
                        targetGravity: targetGravity
                    )
                )
            } label: {
                Label("Calculate", systemImage: "function")
            }
            .buttonStyle(.gristoraPrimary)
            .accessibilityIdentifier("phone.e16.dilution.calculate")
        }
    }

    private var gravityForm: some View {
        toolCard(
            title: "Unit converter",
            systemImage: "arrow.left.arrow.right",
            identifier: "gravity"
        ) {
            decimalField("Plato", text: $plato, identifier: "plato")

            Button {
                perform(.gravityConvert(plato: plato))
            } label: {
                Label("Convert", systemImage: "function")
            }
            .buttonStyle(.gristoraPrimary)
            .accessibilityIdentifier("phone.e16.gravity.calculate")
        }
    }

    @ViewBuilder
    private var resultSection: some View {
        if !results.isEmpty {
            VStack(alignment: .leading, spacing: DemlemeMetric.space3) {
                Text("Server result")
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
            .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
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
        .background(DemlemeColor.card, in: RoundedRectangle(cornerRadius: DemlemeMetric.radiusMd))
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
