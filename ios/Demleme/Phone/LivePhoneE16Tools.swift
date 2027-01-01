import Foundation
import Observation
import OpenAPIRuntime
import SwiftUI

/// Text of the E16 tools on the iPhone. The catalog is the source of the text; the TR and EN
/// fallbacks keep the screen readable when a key is not in the catalog yet.
enum PhoneE16Text {
    static func text(_ key: String, tr: String, en: String) -> String {
        let isTurkish = Locale.current.language.languageCode?.identifier == "tr"
        return UiText.text(key, fallback: isTurkish ? tr : en)
    }

    static func resultTitle(for request: PhoneE16ToolRequest) -> String {
        switch request {
        case .refractometerUnfermented, .refractometerFermenting:
            return text(
                "phone.e16.result_refractometer",
                tr: "Refraktometre",
                en: "Refractometer"
            )
        case .carbonation:
            return text(
                "phone.e16.result_carbonation",
                tr: "Karbonasyon",
                en: "Carbonation"
            )
        case .dilution:
            return text(
                "phone.e16.result_dilution",
                tr: "Seyreltme",
                en: "Dilution"
            )
        case .gravityConvert:
            return text(
                "phone.e16.result_gravity",
                tr: "Yoğunluk",
                en: "Gravity"
            )
        }
    }

    static var errorTitle: String {
        text("phone.e16.result_error", tr: "Hata", en: "Error")
    }
}

extension PhoneE16Text {
    static var modeLabel: String {
        text("phone.e16.mode_label", tr: "Mod", en: "Mode")
    }

    static func modeTitle(_ mode: PhoneE16RefractometerMode) -> String {
        switch mode {
        case .unfermented:
            return text(
                "phone.e16.mode_unfermented",
                tr: "Fermente olmamış",
                en: "Unfermented"
            )
        case .fermenting:
            return text(
                "phone.e16.mode_fermenting",
                tr: "Fermente olan",
                en: "Fermenting"
            )
        }
    }

    static var refractometerTitle: String {
        text("phone.e16.tool_refractometer", tr: "Refraktometre", en: "Refractometer")
    }

    static var carbonationTitle: String {
        text("phone.e16.tool_carbonation", tr: "Karbonasyon", en: "Carbonation")
    }

    static var dilutionTitle: String {
        text("phone.e16.tool_dilution", tr: "Seyreltme", en: "Dilution")
    }

    static var gravityTitle: String {
        text(
            "phone.e16.tool_gravity",
            tr: "Birim dönüştürücü",
            en: "Unit converter"
        )
    }

    static var originalGravityLabel: String {
        text(
            "phone.e16.field_original_gravity",
            tr: "Başlangıç yoğunluğu",
            en: "Original gravity"
        )
    }

    static var currentPlatoLabel: String {
        text("phone.e16.field_current_plato", tr: "Güncel Plato", en: "Current Plato")
    }

    static var platoLabel: String {
        text("phone.e16.field_plato", tr: "Plato", en: "Plato")
    }

    static var brixLabel: String {
        text("phone.e16.field_brix", tr: "Brix", en: "Brix")
    }

    static var currentBrixLabel: String {
        text("phone.e16.field_current_brix", tr: "Güncel Brix", en: "Current Brix")
    }

    static var temperatureLabel: String {
        text("phone.e16.field_temperature", tr: "Sıcaklık (C)", en: "Temperature (C)")
    }

    static var pressureLabel: String {
        text("phone.e16.field_pressure", tr: "Basınç (kPa)", en: "Pressure (kPa)")
    }

    static var co2Label: String {
        text("phone.e16.field_co2", tr: "CO2", en: "CO2")
    }

    static var gravityLabel: String {
        text("phone.e16.field_gravity", tr: "Yoğunluk", en: "Gravity")
    }

    static var volumeLabel: String {
        text("phone.e16.field_volume", tr: "Hacim (L)", en: "Volume (L)")
    }

    static var addedVolumeLabel: String {
        text(
            "phone.e16.field_added_volume",
            tr: "Eklenen hacim (L)",
            en: "Added volume (L)"
        )
    }

    static var targetGravityLabel: String {
        text("phone.e16.field_target_gravity", tr: "Hedef yoğunluk", en: "Target gravity")
    }

    static var readingLabel: String {
        text("phone.e16.field_reading", tr: "Okuma", en: "Reading")
    }

    static var fromUnitLabel: String {
        text("phone.e16.field_from_unit", tr: "Kaynak birim", en: "From unit")
    }

    static var toUnitLabel: String {
        text("phone.e16.field_to_unit", tr: "Hedef birim", en: "To unit")
    }

    static var calculateTitle: String {
        text("phone.e16.action_calculate", tr: "Hesapla", en: "Calculate")
    }

    static var convertTitle: String {
        text("phone.e16.action_convert", tr: "Dönüştür", en: "Convert")
    }

    static var resultSectionTitle: String {
        text("phone.e16.result_section", tr: "Sunucu sonucu", en: "Server result")
    }

    static func actionTitle(for request: PhoneE16ToolRequest) -> String {
        switch request {
        case .refractometerUnfermented, .refractometerFermenting:
            return text(
                "phone.e16.action_refractometer",
                tr: "Refraktometre ile hesapla",
                en: "Calculate with refractometer"
            )
        case .carbonation:
            return text(
                "phone.e16.action_carbonation",
                tr: "Karbonasyon hesapla",
                en: "Calculate carbonation"
            )
        case .dilution:
            return text(
                "phone.e16.action_dilution",
                tr: "Seyreltme hesapla",
                en: "Calculate dilution"
            )
        case .gravityConvert:
            return text(
                "phone.e16.action_gravity",
                tr: "Yoğunluğu dönüştür",
                en: "Convert gravity"
            )
        }
    }

    static func unitTitle(_ unit: PhoneE16GravityUnit) -> String {
        switch unit {
        case .sg:
            return text("phone.e16.unit_sg", tr: "SG", en: "SG")
        case .plato:
            return text("phone.e16.unit_plato", tr: "Plato", en: "Plato")
        case .brix:
            return text("phone.e16.unit_brix", tr: "Brix", en: "Brix")
        }
    }
}

/// Errors that the E16 tools produce on the device. No calculation is involved.
enum PhoneE16ToolError: LocalizedError {
    case invalidNumber
    case unexpectedResponse

    var errorDescription: String? {
        switch self {
        case .invalidNumber:
            return PhoneE16Text.text(
                "phone.e16.error_invalid_number",
                tr: "Geçerli bir sayı girin.",
                en: "Enter a valid number."
            )
        case .unexpectedResponse:
            return PhoneE16Text.text(
                "phone.e16.error_response",
                tr: "Sunucu yanıtı okunamadı.",
                en: "The server response could not be read."
            )
        }
    }
}

/// Sends one E16 tool request and returns the server result rows.
@MainActor
protocol PhoneE16ToolTransport {
    func send(_ request: PhoneE16ToolRequest) async throws -> [PhoneE16ToolResult]
}

/// The live transport. It calls the shared iPad tool service with the API client and the
/// workspace resolver. The device never calculates; the server returns the values.
@MainActor
struct LivePhoneE16Transport: PhoneE16ToolTransport {
    let api: APIClient
    let workspace: WorkspaceResolver

    func send(_ request: PhoneE16ToolRequest) async throws -> [PhoneE16ToolResult] {
        let service = LiveIPadE16ToolsService(api: api, workspace: workspace)
        let toolRequest = try Self.toolRequest(for: request)
        let result = try await service.run(toolRequest)
        return Self.rows(from: result, request: request)
    }

    private static func toolRequest(for request: PhoneE16ToolRequest) throws -> IPadToolRequest {
        switch request {
        case let .refractometerUnfermented(brix):
            return try IPadToolRequest(
                tool: .refractometerUnfermented,
                numbers: [.reading: number(brix)],
                fromUnit: nil,
                toUnit: nil
            )
        case let .refractometerFermenting(originalGravity, currentBrix):
            return try IPadToolRequest(
                tool: .refractometerFermenting,
                numbers: [
                    .og: number(originalGravity),
                    .reading: number(currentBrix),
                ],
                fromUnit: nil,
                toUnit: nil
            )
        case let .carbonation(volume, co2, temperature):
            return try IPadToolRequest(
                tool: .carbonation,
                numbers: [
                    .volume: amount(volume),
                    .co2: number(co2),
                    .temperature: number(temperature),
                ],
                fromUnit: nil,
                toUnit: nil
            )
        case let .dilution(volume, gravity, addedVolume):
            return try IPadToolRequest(
                tool: .dilution,
                numbers: [
                    .volume: amount(volume),
                    .gravity: number(gravity),
                    .addedVolume: amount(addedVolume),
                ],
                fromUnit: nil,
                toUnit: nil
            )
        case let .gravityConvert(reading, fromUnit, toUnit):
            return try IPadToolRequest(
                tool: .gravityConvert,
                numbers: [.reading: number(reading)],
                fromUnit: fromUnit,
                toUnit: toUnit
            )
        }
    }

    private static func rows(
        from result: IPadToolResult,
        request: PhoneE16ToolRequest
    ) -> [PhoneE16ToolResult] {
        let fallbackTitle = PhoneE16Text.resultTitle(for: request)
        var rows: [PhoneE16ToolResult] = []
        if let primary = result.primary {
            rows.append(
                PhoneE16ToolResult(
                    id: "\(request.action.id).primary",
                    title: labelText(primary.label, fallback: fallbackTitle),
                    value: primary.value
                )
            )
        }
        rows.append(contentsOf: result.rows.enumerated().map { index, row in
            PhoneE16ToolResult(
                id: "\(request.action.id).row.\(index)",
                title: labelText(row.label, fallback: fallbackTitle),
                value: row.value
            )
        })
        return rows
    }

    private static func labelText(_ label: String?, fallback: String) -> String {
        guard let label, !label.isEmpty else { return fallback }
        return label
    }

    /// A gravity, a temperature or a ratio: each decimal mark is accepted.
    private static func number(_ text: String) throws -> Double {
        guard let value = DailyInput.number(text) else { throw PhoneE16ToolError.invalidNumber }
        return value
    }

    /// A volume: a grouped number such as "1,000" is refused.
    private static func amount(_ text: String) throws -> Double {
        guard let value = DailyInput.amount(text) else { throw PhoneE16ToolError.invalidNumber }
        return value
    }
}

/// The E16 model. It sends a tool request to the transport and appends the result rows.
@MainActor
@Observable
final class LivePhoneE16Tools {
    private(set) var results: [PhoneE16ToolResult] = []
    private let transport: any PhoneE16ToolTransport
    private var sequence = 0

    init(transport: any PhoneE16ToolTransport) {
        self.transport = transport
    }

    func perform(_ request: PhoneE16ToolRequest) async {
        do {
            append(try await transport.send(request))
        } catch {
            append([
                PhoneE16ToolResult(
                    id: request.action.id,
                    title: PhoneE16Text.errorTitle,
                    value: Self.failureText(error)
                )
            ])
        }
    }

    /// The text of a tool error. An API or transport error holds English technical text, so it
    /// shows the catalog text.
    static func failureText(_ error: any Error) -> String {
        let isTechnical = APIError.unwrap(error) != nil || error is ClientError || error is URLError
        if !isTechnical, let text = (error as? any LocalizedError)?.errorDescription { return text }
        return LoadFailureText.message(error, errorKey: "how_calculated.error", deniedKey: "how_calculated.denied")
    }

    private func append(_ rows: [PhoneE16ToolResult]) {
        for row in rows {
            sequence += 1
            results.append(
                PhoneE16ToolResult(
                    id: "\(row.id).\(sequence)",
                    title: row.title,
                    value: row.value
                )
            )
        }
    }
}

/// E16 tools screen in the More list. It owns the model and sends each request to the server.
struct PhoneE16ToolsView: View {
    @State private var model: LivePhoneE16Tools
    private let engine: any E16EngineService

    init(api: APIClient, workspace: WorkspaceResolver) {
        engine = LiveIPadE16ToolsService(api: api, workspace: workspace)
        _model = State(
            initialValue: LivePhoneE16Tools(
                transport: LivePhoneE16Transport(api: api, workspace: workspace)
            )
        )
    }

    var body: some View {
        PhoneE16CompactView(results: model.results, engine: engine) { request in
            Task {
                await model.perform(request)
            }
        }
    }
}
