import CoreFoundation
import Foundation
import OpenAPIRuntime

/// One tool of the iPad tools screen. The server does the calculation.
/// The client sends the input and shows the answer.
enum IPadToolKind: String, CaseIterable, Identifiable, Sendable {
    case refractometerUnfermented
    case refractometerFermenting
    case carbonation
    case dilution
    case gravityConvert

    var id: String { rawValue }

    /// Catalog key of the short name of the tool.
    /// The catalog has no `tools.*` group yet. #849 adds the final names.
    var titleKey: String {
        switch self {
        case .refractometerUnfermented: "how_calculated.result_og"
        case .refractometerFermenting: "how_calculated.result_fg"
        case .carbonation: "recipe_draft.target_co2"
        case .dilution: "how_calculated.batch_volume"
        case .gravityConvert: "fermentation.kind_sg"
        }
    }
}

/// A numeric input of a tool.
/// The map from this input to the server field name stays in `LiveIPadE16ToolsService`.
enum IPadToolInput: String, CaseIterable, Sendable {
    case reading
    case og
    case volume
    case co2
    case temperature
    case addedVolume
    case gravity
}

/// The input of one tool run.
struct IPadToolRequest: Equatable, Sendable {
    let tool: IPadToolKind
    var numbers: [IPadToolInput: Double]
    var fromUnit: String?
    var toUnit: String?

    init(
        tool: IPadToolKind,
        numbers: [IPadToolInput: Double] = [:],
        fromUnit: String? = nil,
        toUnit: String? = nil
    ) {
        self.tool = tool
        self.numbers = numbers
        self.fromUnit = fromUnit
        self.toUnit = toUnit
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
}

/// Calls the five tool operations. The client does no calculation.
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

private extension LiveIPadE16ToolsService {
    private func send(_ request: IPadToolRequest, workspaceID: String) async throws {
        let payload = Self.payload(request)
        switch request.tool {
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
        case .carbonation:
            let output = try await api.client.tool_carbonation(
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
        }
    }

    /// Builds the request body. The field names are server field names.
    /// The client copies the typed numbers. It does not calculate a result.
    private static func payload(_ request: IPadToolRequest) -> OpenAPIObjectContainer {
        var values: [String: (any Sendable)?] = [:]
        switch request.tool {
        case .refractometerUnfermented:
            values["brix"] = request.numbers[.reading]
        case .refractometerFermenting:
            values["brix"] = request.numbers[.reading]
            values["og_sg"] = request.numbers[.og]
        case .carbonation:
            values["volume_l"] = request.numbers[.volume]
            values["co2_volumes"] = request.numbers[.co2]
            values["temp_c"] = request.numbers[.temperature]
            // Fixed choices until #849 adds the pickers. They are data for the server.
            values["agent"] = "corn_sugar"
            values["type"] = "bottle"
        case .dilution:
            values["volume_l"] = request.numbers[.volume]
            values["sg"] = request.numbers[.gravity]
            values["added_volume_l"] = request.numbers[.addedVolume]
            values["added_is_wort"] = false
        case .gravityConvert:
            values["value"] = request.numbers[.reading]
            values["from"] = request.fromUnit
            values["to"] = request.toUnit
        }
        var payload = OpenAPIObjectContainer()
        payload.value = values
        return payload
    }

    private func capture(_ operation: @escaping @Sendable () async throws -> Void) async throws -> Data {
        let response = APIResponseCapture()
        try await APIClient.capturing(response) {
            try await operation()
        }
        guard let data = response.data else {
            throw IPadE16ToolsServiceError.unreadableResponse
        }
        return data
    }

    // MARK: - Answer

    private func decode(_ tool: IPadToolKind, data: Data) throws -> IPadToolResult {
        let scalars = try read(data)
        var values: [IPadToolValue] = []
        for scalar in scalars {
            guard let label = Self.label(for: scalar.key) else { continue }
            values.append(
                IPadToolValue(
                    key: scalar.key,
                    label: label,
                    value: scalar.text,
                    unit: Self.unit(for: scalar.key)
                )
            )
        }
        let primary = values.first { $0.key == Self.primaryKey(for: tool) } ?? values.first
        var rows = values
        if let primary, let index = rows.firstIndex(of: primary) {
            rows.remove(at: index)
        }
        return IPadToolResult(tool: tool, primary: primary, rows: rows)
    }

    private struct Scalar {
        let key: String
        let text: String
    }

    private func read(_ data: Data) throws -> [Scalar] {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw IPadE16ToolsServiceError.unreadableResponse
        }
        var scalars: [Scalar] = []
        for key in Self.orderedKeys(object.keys) {
            guard let raw = object[key], let text = Self.text(raw) else { continue }
            scalars.append(Scalar(key: key, text: text))
        }
        return scalars
    }

    /// Reads a number or a text value. This reads data. It does not calculate.
    private static func text(_ raw: Any) -> String? {
        switch raw {
        case let number as NSNumber:
            guard CFGetTypeID(number) != CFBooleanGetTypeID() else { return nil }
            return UiText.number(number.doubleValue)
        case let text as String:
            return text
        default:
            return nil
        }
    }

    /// Server field name to catalog key.
    /// A field without a catalog label is not shown. #849 adds the missing labels.
    private static func label(for key: String) -> String? {
        if let catalogKey = labelKeys[key] {
            return UiText.text(catalogKey)
        }
        if key.hasSuffix("_g") || key == "sugar_equiv" {
            return UiText.text("stock_receiving.quantity")
        }
        if key == "keg_pressure_bar" {
            return UiText.text("fermentation.value_label")
        }
        return nil
    }

    private static let labelKeys: [String: String] = [
        "og_sg": "how_calculated.result_og",
        "fg_sg": "how_calculated.result_fg",
        "abv_pct": "how_calculated.result_abv",
        "ibu": "how_calculated.result_ibu",
        "color_srm": "how_calculated.result_color",
        "engine_version": "how_calculated.engine_version",
        "value": "fermentation.value_label",
        "sg": "fermentation.kind_sg",
        "brix": "fermentation.value_label",
        "temp_c": "mash_profiles.temperature",
        "volume_l": "scan.detail_volume",
        "total_volume_l": "scan.detail_volume",
        "co2_volumes": "recipe_draft.target_co2",
        "residual_co2_volumes": "recipe_draft.target_co2",
    ]

    /// Server field name to catalog unit symbol. The client does not convert a value.
    private static func unit(for key: String) -> String? {
        switch key {
        case "og_sg", "fg_sg", "sg":
            UiText.unitSymbol("sg")
        case "brix":
            UiText.unitSymbol("brix")
        case "abv_pct":
            UiText.unitSymbol("pct")
        case "ibu":
            UiText.unitSymbol("ibu")
        case "color_srm":
            UiText.unitSymbol("srm")
        case "temp_c":
            UiText.unitSymbol("c")
        case "volume_l", "total_volume_l", "added_volume_l":
            UiText.unitSymbol("l")
        case "keg_pressure_bar":
            UiText.unitSymbol("bar")
        case "co2_volumes", "residual_co2_volumes":
            UiText.unitSymbol("vol")
        default:
            key.hasSuffix("_g") || key == "sugar_equiv" ? UiText.unitSymbol("g") : nil
        }
    }

    /// The main number of the screen for this tool.
    private static func primaryKey(for tool: IPadToolKind) -> String? {
        switch tool {
        case .refractometerUnfermented: "og_sg"
        case .refractometerFermenting: "fg_sg"
        case .carbonation: "priming_g"
        case .dilution: "sg"
        case .gravityConvert: "value"
        }
    }

    /// Puts known fields first. The other fields follow in name order.
    private static let order = [
        "og_sg", "fg_sg", "value", "sg", "total_volume_l",
        "priming_g", "corn_sugar_g", "table_sugar_g", "dme_g", "sugar_equiv",
        "residual_co2_volumes", "keg_pressure_bar", "engine_version",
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
