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
                "phone.e16.result.refractometer",
                tr: "Refraktometre",
                en: "Refractometer"
            )
        case .carbonation:
            return text("phone.e16.result.carbonation", tr: "Karbonasyon", en: "Carbonation")
        case .dilution:
            return text("phone.e16.result.dilution", tr: "Seyreltme", en: "Dilution")
        case .gravityConvert:
            return text("phone.e16.result.gravity", tr: "Yoğunluk", en: "Gravity")
        }
    }

    static var errorTitle: String {
        text("phone.e16.result.error", tr: "Hata", en: "Error")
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
                "phone.e16.error.invalid_number",
                tr: "Geçerli bir sayı girin.",
                en: "Enter a valid number."
            )
        case .unexpectedResponse:
            return PhoneE16Text.text(
                "phone.e16.error.response",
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

/// The live transport. It calls the matching `tool_*` operation through the API client. The
/// device never calculates; the server returns the value and the unit.
@MainActor
struct LivePhoneE16Transport: PhoneE16ToolTransport {
    let api: APIClient

    func send(_ request: PhoneE16ToolRequest) async throws -> [PhoneE16ToolResult] {
        let result: Components.Schemas.ToolResult
        switch request {
        case let .refractometerUnfermented(originalGravity, finalGravity):
            let body = Components.Schemas.ToolRefractometerUnfermentedRequest(
                original_gravity: try Self.number(originalGravity),
                final_gravity: try Self.number(finalGravity)
            )
            let output = try await api.client.toolRefractometerUnfermented(
                .init(body: .json(body))
            )
            switch output {
            case .ok(let ok):
                result = try ok.body.json
            default:
                throw PhoneE16ToolError.unexpectedResponse
            }
        case let .refractometerFermenting(originalGravity, currentGravity):
            let body = Components.Schemas.ToolRefractometerFermentingRequest(
                original_gravity: try Self.number(originalGravity),
                current_gravity: try Self.number(currentGravity)
            )
            let output = try await api.client.toolRefractometerFermenting(
                .init(body: .json(body))
            )
            switch output {
            case .ok(let ok):
                result = try ok.body.json
            default:
                throw PhoneE16ToolError.unexpectedResponse
            }
        case let .carbonation(temperatureC, pressureKpa):
            let body = Components.Schemas.ToolCarbonationRequest(
                temperature_c: try Self.number(temperatureC),
                pressure_kpa: try Self.number(pressureKpa)
            )
            let output = try await api.client.toolCarbonation(.init(body: .json(body)))
            switch output {
            case .ok(let ok):
                result = try ok.body.json
            default:
                throw PhoneE16ToolError.unexpectedResponse
            }
        case let .dilution(gravity, volumeL, targetGravity):
            let body = Components.Schemas.ToolDilutionRequest(
                gravity: try Self.number(gravity),
                volume_l: try Self.number(volumeL),
                target_gravity: try Self.number(targetGravity)
            )
            let output = try await api.client.toolDilution(.init(body: .json(body)))
            switch output {
            case .ok(let ok):
                result = try ok.body.json
            default:
                throw PhoneE16ToolError.unexpectedResponse
            }
        case let .gravityConvert(plato):
            let body = Components.Schemas.ToolGravityConvertRequest(
                plato: try Self.number(plato)
            )
            let output = try await api.client.toolGravityConvert(.init(body: .json(body)))
            switch output {
            case .ok(let ok):
                result = try ok.body.json
            default:
                throw PhoneE16ToolError.unexpectedResponse
            }
        }

        return [
            PhoneE16ToolResult(
                id: request.action.id,
                title: PhoneE16Text.resultTitle(for: request),
                value: Self.formatted(result)
            )
        ]
    }

    /// Reads the numeric input of a field. It does not calculate a tool result.
    private static func number(_ text: String) throws -> Double {
        let normalized = text
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: ",", with: ".")
        guard let value = Double(normalized) else {
            throw PhoneE16ToolError.invalidNumber
        }
        return value
    }

    /// Shows the server value with the server unit.
    private static func formatted(_ result: Components.Schemas.ToolResult) -> String {
        let value = result.value.formatted(.number.precision(.fractionLength(0...3)))
        return result.unit.isEmpty ? value : "\(value) \(result.unit)"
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

    init(api: APIClient) {
        _model = State(initialValue: LivePhoneE16Tools(transport: LivePhoneE16Transport(api: api)))
    }

    var body: some View {
        PhoneE16CompactView(results: model.results) { request in
            Task {
                await model.perform(request)
            }
        }
    }
}
