import Foundation
import Observation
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

    static var temperatureLabel: String {
        text("phone.e16.field_temperature", tr: "Sıcaklık (C)", en: "Temperature (C)")
    }

    static var pressureLabel: String {
        text("phone.e16.field_pressure", tr: "Basınç (kPa)", en: "Pressure (kPa)")
    }

    static var gravityLabel: String {
        text("phone.e16.field_gravity", tr: "Yoğunluk", en: "Gravity")
    }

    static var volumeLabel: String {
        text("phone.e16.field_volume", tr: "Hacim (L)", en: "Volume (L)")
    }

    static var targetGravityLabel: String {
        text("phone.e16.field_target_gravity", tr: "Hedef yoğunluk", en: "Target gravity")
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

/// The live transport. It calls `LiveIPadE16ToolsService` with the API client and the
/// workspace. The device never calculates; the server returns the values and units.
@MainActor
struct LivePhoneE16Transport: PhoneE16ToolTransport {
    let api: APIClient
    let workspace: String

    func send(_ request: PhoneE16ToolRequest) async throws -> [PhoneE16ToolResult] {
        let result = try await result(for: request)
        return Self.rows(from: result, request: request)
    }

    private func result(for request: PhoneE16ToolRequest) async throws -> IPadToolResult {
        let service = LiveIPadE16ToolsService(api: api, workspace: workspace)
        switch request {
        case let .refractometerUnfermented(plato):
            return try await service.refractometerUnfermented(
                plato: try Self.number(plato)
            )
        case let .refractometerFermenting(originalGravity, currentPlato):
            return try await service.refractometerFermenting(
                originalGravity: try Self.number(originalGravity),
                currentPlato: try Self.number(currentPlato)
            )
        case let .carbonation(temperatureC, pressureKpa):
            return try await service.carbonation(
                temperatureC: try Self.number(temperatureC),
                pressureKpa: try Self.number(pressureKpa)
            )
        case let .dilution(gravity, volumeL, targetGravity):
            return try await service.dilution(
                gravity: try Self.number(gravity),
                volumeL: try Self.number(volumeL),
                targetGravity: try Self.number(targetGravity)
            )
        case let .gravityConvert(gravity):
            return try await service.gravityConvert(
                gravity: try Self.number(gravity)
            )
        }
    }

    private static func rows(
        from result: IPadToolResult,
        request: PhoneE16ToolRequest
    ) -> [PhoneE16ToolResult] {
        let fallbackTitle = PhoneE16Text.resultTitle(for: request)
        var rows = [
            PhoneE16ToolResult(
                id: "\(request.action.id).primary",
                title: labelText(result.primary.label, fallback: fallbackTitle),
                value: formatted(
                    value: result.primary.value,
                    unit: result.primary.unit
                )
            )
        ]
        rows.append(contentsOf: result.rows.enumerated().map { index, row in
            PhoneE16ToolResult(
                id: "\(request.action.id).row.\(index)",
                title: labelText(row.label, fallback: fallbackTitle),
                value: formatted(value: row.value, unit: row.unit)
            )
        })
        return rows
    }

    private static func labelText(_ label: String?, fallback: String) -> String {
        guard let label, !label.isEmpty else { return fallback }
        return label
    }

    private static func formatted(value: Any, unit: String?) -> String {
        let text = String(describing: value)
        guard let unit, !unit.isEmpty else { return text }
        return "\(text) \(unit)"
    }

    private static func number(_ text: String) throws -> Double {
        let normalized = text
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: ",", with: ".")
        guard let value = Double(normalized) else {
            throw PhoneE16ToolError.invalidNumber
        }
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
                    value: error.localizedDescription
                )
            ])
        }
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

    init(api: APIClient, workspace: String) {
        _model = State(
            initialValue: LivePhoneE16Tools(
                transport: LivePhoneE16Transport(api: api, workspace: workspace)
            )
        )
    }

    var body: some View {
        PhoneE16CompactView(results: model.results) { request in
            Task {
                await model.perform(request)
            }
        }
    }
}
