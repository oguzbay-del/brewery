import Foundation

// The tool list of screen E16. It copies `web/src/tools/definitions.ts`: the same tools in the
// same order, with the same request field names. There is no formula here.

/// One tool of the iPad tools screen. The server does the calculation.
/// The client sends the input and shows the answer.
enum IPadToolKind: String, CaseIterable, Identifiable, Sendable {
    case refractometerUnfermented
    case refractometerFermenting
    case hydrometerCorrect
    case alcohol
    /// Bottle priming. The server operation is `tool_carbonation`.
    case carbonation
    case kegPriming
    /// Forced carbonation. The server operation is `tool_carbonation`.
    case kegPressure
    case dilution
    case strikeTemp
    case infusionTemp
    case infusionAmount
    case gravityConvert

    var id: String { rawValue }
}

/// A numeric input of a tool. `IPadToolField` gives the server field name of each input.
enum IPadToolInput: String, CaseIterable, Sendable {
    case reading, og, fg, volume, co2, temperature, addedVolume, gravity, addedGravity
    case wortFactor, sampleTemp, calibrationTemp
    case beer, headspace, fermentationMax, conditioning, serving, partialFraction, kegLimit
    case water, grain, grainTemp, stepTemp, tunTemp
    case mashWater, mashTemp, targetTemp, addedWater, infusionTemp
}

/// One number field of a tool.
struct IPadToolField: Equatable, Sendable {
    let input: IPadToolInput
    /// Request field name of the server operation.
    let name: String
    /// Catalog unit code.
    let unitCode: String?
    /// An empty optional number is not sent; the server uses its default.
    let isOptional: Bool

    init(_ input: IPadToolInput, _ name: String, unit: String? = nil, isOptional: Bool = false) {
        self.input = input
        self.name = name
        unitCode = unit
        self.isOptional = isOptional
    }
}

/// One choice field of a tool. The options are server values.
struct IPadToolChoice: Equatable, Sendable {
    let name: String
    let options: [String]
    let initial: String

    init(_ name: String, _ options: [String], initial: String? = nil) {
        self.name = name
        self.options = options
        self.initial = initial ?? options.first ?? ""
    }
}

struct IPadToolDefinition: Sendable {
    var fields: [IPadToolField] = []
    var choices: [IPadToolChoice] = []
    var flags: [String] = []
    /// Values that the tool always sends.
    var fixedText: [String: String] = [:]
    var fixedNumbers: [String: Double] = [:]
    /// Answer fields to show. Nil shows all known answer fields.
    var resultKeys: [String]?
    /// The main number of the answer.
    let primaryKey: String
}

extension IPadToolKind {
    var definition: IPadToolDefinition {
        Self.definitions[self] ?? IPadToolDefinition(primaryKey: "value")
    }

    private static let gravityUnits = ["sg", "plato", "brix"]

    private static let definitions: [IPadToolKind: IPadToolDefinition] =
        basicDefinitions.merging(mashDefinitions) { first, _ in first }

    private static let basicDefinitions: [IPadToolKind: IPadToolDefinition] = [
        .refractometerUnfermented: IPadToolDefinition(
            fields: [
                IPadToolField(.reading, "brix", unit: "brix"),
                IPadToolField(.wortFactor, "wort_correction_factor", isOptional: true)
            ],
            primaryKey: "og_sg"
        ),
        .refractometerFermenting: IPadToolDefinition(
            fields: [IPadToolField(.og, "og_sg", unit: "sg"), IPadToolField(.reading, "brix", unit: "brix")],
            primaryKey: "fg_sg"
        ),
        .hydrometerCorrect: IPadToolDefinition(
            fields: [
                IPadToolField(.gravity, "sg", unit: "sg"),
                IPadToolField(.sampleTemp, "sample_temp_c", unit: "c"),
                IPadToolField(.calibrationTemp, "calibration_temp_c", unit: "c")
            ],
            primaryKey: "corrected_sg"
        ),
        .alcohol: IPadToolDefinition(
            fields: [IPadToolField(.og, "og_sg", unit: "sg"), IPadToolField(.fg, "fg_sg", unit: "sg")],
            primaryKey: "abv_pct"
        ),
        .carbonation: IPadToolDefinition(
            fields: [
                IPadToolField(.co2, "co2_volumes", unit: "vol"),
                IPadToolField(.temperature, "temp_c", unit: "c"),
                IPadToolField(.volume, "volume_l", unit: "l")
            ],
            choices: [
                IPadToolChoice("type", ["bottle", "keg_priming"]),
                IPadToolChoice("agent", ["corn_sugar", "dme", "table_sugar"])
            ],
            resultKeys: ["priming_g", "corn_sugar_g", "dme_g", "table_sugar_g", "residual_co2_volumes"],
            primaryKey: "priming_g"
        ),
        .kegPriming: IPadToolDefinition(
            fields: [
                IPadToolField(.co2, "co2_vol", unit: "vol"),
                IPadToolField(.beer, "beer_l", unit: "l"),
                IPadToolField(.headspace, "headspace_l", unit: "l"),
                IPadToolField(.fermentationMax, "fermentation_max_c", unit: "c"),
                IPadToolField(.conditioning, "conditioning_c", unit: "c"),
                IPadToolField(.serving, "serving_c", unit: "c"),
                IPadToolField(.partialFraction, "partial_fraction", isOptional: true),
                IPadToolField(.kegLimit, "keg_limit_bar", unit: "bar", isOptional: true)
            ],
            choices: [
                IPadToolChoice("sugar", ["dextrose", "sucrose", "invert"]),
                IPadToolChoice("mode", ["full", "partial"])
            ],
            flags: ["purged"],
            primaryKey: "sugar_g"
        ),
        // The pressure uses only the CO2 volumes and the temperature. The operation needs a
        // volume; zero is a valid value.
        .kegPressure: IPadToolDefinition(
            fields: [
                IPadToolField(.co2, "co2_volumes", unit: "vol"),
                IPadToolField(.temperature, "temp_c", unit: "c")
            ],
            fixedText: ["type": "keg"],
            fixedNumbers: ["volume_l": 0],
            resultKeys: ["keg_pressure_bar"],
            primaryKey: "keg_pressure_bar"
        ),
        .dilution: IPadToolDefinition(
            fields: [
                IPadToolField(.gravity, "sg", unit: "sg"),
                IPadToolField(.volume, "volume_l", unit: "l"),
                IPadToolField(.addedVolume, "added_volume_l", unit: "l"),
                IPadToolField(.addedGravity, "added_sg", unit: "sg", isOptional: true)
            ],
            flags: ["added_is_wort"],
            primaryKey: "sg"
        ),
        .gravityConvert: IPadToolDefinition(
            fields: [IPadToolField(.reading, "value")],
            choices: [
                IPadToolChoice("from", gravityUnits),
                IPadToolChoice("to", gravityUnits, initial: "plato")
            ],
            primaryKey: "value"
        )
    ]

    private static let mashDefinitions: [IPadToolKind: IPadToolDefinition] = [
        .strikeTemp: IPadToolDefinition(
            fields: [
                IPadToolField(.water, "water_l", unit: "l"),
                IPadToolField(.grain, "grain_kg", unit: "kg"),
                IPadToolField(.grainTemp, "grain_c", unit: "c"),
                IPadToolField(.stepTemp, "step_c", unit: "c"),
                IPadToolField(.tunTemp, "tun_c", unit: "c", isOptional: true)
            ],
            primaryKey: "strike_c"
        ),
        .infusionTemp: IPadToolDefinition(
            fields: [
                IPadToolField(.mashWater, "mash_water_l", unit: "l"),
                IPadToolField(.grain, "grain_kg", unit: "kg"),
                IPadToolField(.mashTemp, "mash_c", unit: "c"),
                IPadToolField(.targetTemp, "target_c", unit: "c"),
                IPadToolField(.addedWater, "added_l", unit: "l")
            ],
            primaryKey: "infusion_c"
        ),
        .infusionAmount: IPadToolDefinition(
            fields: [
                IPadToolField(.mashWater, "mash_water_l", unit: "l"),
                IPadToolField(.grain, "grain_kg", unit: "kg"),
                IPadToolField(.mashTemp, "mash_c", unit: "c"),
                IPadToolField(.targetTemp, "target_c", unit: "c"),
                IPadToolField(.infusionTemp, "infusion_c", unit: "c")
            ],
            primaryKey: "added_l"
        )
    ]
}
