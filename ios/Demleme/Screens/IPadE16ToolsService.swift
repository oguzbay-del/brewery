import CoreFoundation
import Foundation
import OpenAPIRuntime

/// The input of one tool run.
struct IPadToolRequest: Equatable, Sendable {
    let tool: IPadToolKind
    var numbers: [IPadToolInput: Double]
    /// Choice values by server field name.
    var choices: [String: String]
    /// Check box values by server field name.
    var flags: [String: Bool]

    init(
        tool: IPadToolKind,
        numbers: [IPadToolInput: Double] = [:],
        fromUnit: String? = nil,
        toUnit: String? = nil,
        choices: [String: String] = [:],
        flags: [String: Bool] = [:]
    ) {
        var choices = choices
        if let fromUnit { choices["from"] = fromUnit }
        if let toUnit { choices["to"] = toUnit }
        self.tool = tool
        self.numbers = numbers
        self.choices = choices
        self.flags = flags
    }
}

/// One value of a server answer, ready to show.
/// `label` is catalog text. `unit` is a catalog unit symbol.
struct IPadToolValue: Equatable, Sendable {
    let key: String
    let label: String
    let value: String
    let unit: String?
}

/// The answer of one tool run.
/// `rows` does not include `primary`.
struct IPadToolResult: Equatable, Sendable {
    let tool: IPadToolKind
    let primary: IPadToolValue?
    let rows: [IPadToolValue]

    /// A result is displayable when it has at least one value.
    var isDisplayable: Bool {
        primary != nil || !rows.isEmpty
    }
}

protocol IPadE16ToolsService: Sendable {
    func run(_ request: IPadToolRequest) async throws -> IPadToolResult
}

enum IPadE16ToolsServiceError: Error, Equatable, Sendable {
    case noWorkspace
    case unreadableResponse
    /// The server rejected these request fields (`422`).
    case invalidFields([String])
}

/// The rejected fields of a problem body.
private struct IPadE16FieldIssue: Decodable {
    let field: String
}

private struct IPadE16Problem: Decodable {
    let errors: [IPadE16FieldIssue]?
}

/// Calls the tool operations. The client does no calculation.
struct LiveIPadE16ToolsService: IPadE16ToolsService {
    let api: APIClient
    let workspace: WorkspaceResolver

    init(api: APIClient, workspace: WorkspaceResolver? = nil) {
        self.api = api
        self.workspace = workspace ?? WorkspaceResolver(api: api)
    }

    func run(_ request: IPadToolRequest) async throws -> IPadToolResult {
        guard let workspaceID = try await workspace.workspaceID() else {
            throw IPadE16ToolsServiceError.noWorkspace
        }
        let data = try await capture {
            try await send(request, workspaceID: workspaceID)
        }
        return try decode(request.tool, data: data)
    }
}

extension LiveIPadE16ToolsService {
    /// Builds the request body. The field names are server field names.
    /// The client copies the typed numbers. It does not calculate a result.
    static func payload(_ request: IPadToolRequest) -> OpenAPIObjectContainer {
        let definition = request.tool.definition
        var values: [String: (any Sendable)?] = [:]
        for field in definition.fields {
            if let number = request.numbers[field.input] { values[field.name] = number }
        }
        for choice in definition.choices {
            values[choice.name] = request.choices[choice.name] ?? choice.initial
        }
        for flag in definition.flags {
            values[flag] = request.flags[flag] ?? false
        }
        for (name, value) in definition.fixedText {
            values[name] = value
        }
        for (name, value) in definition.fixedNumbers {
            values[name] = value
        }
        var payload = OpenAPIObjectContainer()
        payload.value = values
        return payload
    }
}

private extension LiveIPadE16ToolsService {
    private func send(_ request: IPadToolRequest, workspaceID: String) async throws {
        let payload = Self.payload(request)
        switch request.tool {
        case .strikeTemp, .infusionTemp, .infusionAmount:
            try await sendMash(request.tool, payload: payload, workspaceID: workspaceID)
        case .carbonation, .kegPriming, .kegPressure:
            try await sendCarbonation(request.tool, payload: payload, workspaceID: workspaceID)
        default:
            try await sendGravity(request.tool, payload: payload, workspaceID: workspaceID)
        }
    }

    private func sendGravity(
        _ tool: IPadToolKind,
        payload: OpenAPIObjectContainer,
        workspaceID: String
    ) async throws {
        switch tool {
        case .refractometerUnfermented:
            let output = try await api.client.tool_refractometer_unfermented(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        case .refractometerFermenting:
            let output = try await api.client.tool_refractometer_fermenting(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        case .hydrometerCorrect:
            let output = try await api.client.tool_hydrometer_correct(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        default:
            try await sendStrength(tool, payload: payload, workspaceID: workspaceID)
        }
    }

    private func sendStrength(
        _ tool: IPadToolKind,
        payload: OpenAPIObjectContainer,
        workspaceID: String
    ) async throws {
        switch tool {
        case .alcohol:
            let output = try await api.client.tool_alcohol(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        case .dilution:
            let output = try await api.client.tool_dilution(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        case .gravityConvert:
            let output = try await api.client.tool_gravity_convert(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        default:
            throw IPadE16ToolsServiceError.unreadableResponse
        }
    }

    private func sendCarbonation(
        _ tool: IPadToolKind,
        payload: OpenAPIObjectContainer,
        workspaceID: String
    ) async throws {
        if tool == .kegPriming {
            let output = try await api.client.tool_keg_priming(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        } else {
            let output = try await api.client.tool_carbonation(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    private func sendMash(
        _ tool: IPadToolKind,
        payload: OpenAPIObjectContainer,
        workspaceID: String
    ) async throws {
        switch tool {
        case .strikeTemp:
            let output = try await api.client.tool_strike_temp(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        case .infusionTemp:
            let output = try await api.client.tool_infusion_temp(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        default:
            let output = try await api.client.tool_infusion_amount(
                .init(path: .init(workspace_id: workspaceID), body: .json(payload))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
    }

    private func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        do {
            try await APIClient.capturing(response) {
                try await operation()
            }
        } catch {
            let fields = Self.invalidFields(error, body: response.errorBody)
            guard fields.isEmpty else { throw IPadE16ToolsServiceError.invalidFields(fields) }
            throw error
        }
        guard let data = response.data else {
            throw IPadE16ToolsServiceError.unreadableResponse
        }
        return data
    }

    /// The field names of a `422` problem body. The server sends JSON Pointers (`/brix`).
    private static func invalidFields(_ error: any Error, body: Data?) -> [String] {
        guard APIError.unwrap(error)?.status == 422,
              let body,
              let problem = try? JSONDecoder().decode(IPadE16Problem.self, from: body)
        else { return [] }
        return (problem.errors ?? []).compactMap { $0.field.split(separator: "/").last.map(String.init) }
    }

    // MARK: - Answer

    private func decode(_ tool: IPadToolKind, data: Data) throws -> IPadToolResult {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw IPadE16ToolsServiceError.unreadableResponse
        }
        let definition = tool.definition
        var values: [IPadToolValue] = []
        for key in Self.orderedKeys(object.keys) where Self.shows(key, in: definition) {
            guard let raw = object[key] else { continue }
            values.append(contentsOf: Self.values(key: key, raw: raw))
        }
        let primary = values.first { $0.key == definition.primaryKey } ?? values.first
        var rows = values
        if let primary, let index = rows.firstIndex(of: primary) {
            rows.remove(at: index)
        }
        return IPadToolResult(tool: tool, primary: primary, rows: rows)
    }

    private static func shows(_ key: String, in definition: IPadToolDefinition) -> Bool {
        guard let resultKeys = definition.resultKeys else { return true }
        return key == "engine_version" || resultKeys.contains(key)
    }

    /// A field without a label is not shown. A warning list gives one value for each code.
    private static func values(key: String, raw: Any) -> [IPadToolValue] {
        if key == "warnings" {
            return warningCodes(raw).map { code in
                IPadToolValue(
                    key: "warnings.\(code)",
                    label: IPadE16Text.text("result.warnings"),
                    value: IPadE16Text.known("warning.\(code)") ?? code,
                    unit: nil
                )
            }
        }
        guard let label = label(for: key), let text = text(raw) else { return [] }
        return [IPadToolValue(key: key, label: label, value: text, unit: unit(for: key))]
    }

    private static func warningCodes(_ raw: Any) -> [String] {
        guard let list = raw as? [Any] else { return [] }
        return list.compactMap { item in
            (item as? String) ?? ((item as? [String: Any])?["code"] as? String)
        }
    }

    /// Reads a number, a flag or a text value. This reads data. It does not calculate.
    private static func text(_ raw: Any) -> String? {
        switch raw {
        case let number as NSNumber:
            guard CFGetTypeID(number) != CFBooleanGetTypeID() else {
                return IPadE16Text.text(number.boolValue ? "yes" : "no")
            }
            return UiText.number(number.doubleValue)
        case let text as String:
            return text
        default:
            return nil
        }
    }

    private static func label(for key: String) -> String? {
        if key == "engine_version" {
            return UiText.text("how_calculated.engine_version")
        }
        return IPadE16Text.known("result.\(key)")
    }

    private static func unit(for key: String) -> String? {
        unitCodes[key].map { UiText.unitSymbol($0) }
    }

    /// Puts known fields first. The other fields follow in name order.
    private static let order = [
        "og_sg", "fg_sg", "corrected_sg", "abv_pct", "abw_pct", "value", "sg", "total_volume_l",
        "strike_c", "infusion_c", "added_l", "above_boiling",
        "priming_g", "sugar_g", "corn_sugar_g", "dme_g", "table_sugar_g", "bottle_equivalent_g",
        "residual_co2_volumes", "keg_pressure_bar", "warnings", "engine_version",
    ]

    private static func orderedKeys(_ keys: Dictionary<String, Any>.Keys) -> [String] {
        keys.sorted { lhs, rhs in
            let left = order.firstIndex(of: lhs) ?? order.count
            let right = order.firstIndex(of: rhs) ?? order.count
            if left == right { return lhs < rhs }
            return left < right
        }
    }
}

extension LiveIPadE16ToolsService {
    /// Server field name to catalog unit symbol. The client does not convert a value.
    static let unitCodes: [String: String] = [
        "og_sg": "sg", "fg_sg": "sg", "sg": "sg", "corrected_sg": "sg",
        "abv_pct": "pct", "abw_pct": "pct", "headspace_share_pct": "pct",
        "priming_g": "g", "corn_sugar_g": "g", "dme_g": "g", "table_sugar_g": "g",
        "sugar_g": "g", "bottle_equivalent_g": "g",
        "keg_pressure_bar": "bar", "serving_bar": "bar", "peak_bar": "bar",
        "peak_total_gauge_bar": "bar", "co2_topup_bar": "bar",
        "residual_co2_volumes": "vol", "peak_co2_vol": "vol",
        "total_volume_l": "l", "added_l": "l",
        "strike_c": "c", "infusion_c": "c",
    ]
}
