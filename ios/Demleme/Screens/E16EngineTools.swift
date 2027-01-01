import Foundation

// The tools of screen E16 that have a generic form. It copies `web/src/tools/engineTools.ts`:
// the same tools, with the same request field names. There is no formula here.
// `tax-report` and `fermentation-track` have no screen (gelistirme/SORU-KAYDI.md, #2322).

/// A group of the tools list.
enum E16EngineGroup: String, CaseIterable, Identifiable, Sendable {
    case mash, priming, fermentation, dilution, yeast, water, malt, mead, sensors
    case labelCost = "label_cost"

    var id: String { rawValue }

    var tools: [E16EngineTool] {
        E16EngineTool.allCases.filter { $0.group == self }
    }
}

/// One tool. The raw value is the path segment of the server operation.
enum E16EngineTool: String, CaseIterable, Identifiable, Sendable {
    case mashSchedule = "mash-schedule"
    case decoctionVolume = "decoction-volume"
    case spargePlan = "sparge-plan"
    case totalWater = "total-water"
    case caskConditioning = "cask-conditioning"
    case fermentationSchedule = "fermentation-schedule"
    case spunding
    case noChillIbu = "no-chill-ibu"
    case blend
    case blendToTarget = "blend-to-target"
    case yeastReuse = "yeast-reuse"
    case profileDescribe = "profile-describe"
    case profileTool = "profile-tool"
    case maltAnalysis = "malt-analysis"
    case diastaticCheck = "diastatic-check"
    case meadNutrients = "mead-nutrients"
    case wineStabilizers = "wine-stabilizers"
    case backsweeten
    case ispindelCalibrate = "ispindel-calibrate"
    case ispindelConvert = "ispindel-convert"
    case tiltCalibrate = "tilt-calibrate"
    case tiltConvert = "tilt-convert"
    case labelEnergy = "label-energy"
    case landedPrice = "landed-price"

    var id: String { rawValue }

    /// The catalog key part of the tool.
    var textKey: String { rawValue.replacingOccurrences(of: "-", with: "_") }

    /// The operation id of the contract.
    var operationID: String { "tool_\(textKey)" }

    var group: E16EngineGroup {
        Self.groups.first { $0.value.contains(self) }?.key ?? .mash
    }

    private static let groups: [E16EngineGroup: [E16EngineTool]] = [
        .mash: [.mashSchedule, .decoctionVolume, .spargePlan, .totalWater],
        .priming: [.caskConditioning],
        .fermentation: [.fermentationSchedule, .spunding, .noChillIbu],
        .dilution: [.blend, .blendToTarget],
        .yeast: [.yeastReuse],
        .water: [.profileDescribe, .profileTool],
        .malt: [.maltAnalysis, .diastaticCheck],
        .mead: [.meadNutrients, .wineStabilizers, .backsweeten],
        .sensors: [.ispindelCalibrate, .ispindelConvert, .tiltCalibrate, .tiltConvert],
        .labelCost: [.labelEnergy, .landedPrice]
    ]
}

/// The unit of a number field. The device does not convert a value.
enum E16Unit: String, Sendable {
    case liter, kilogram, celsius, gravity, brix, volumes, bar, fraction
    case gram, percent, ppm, degrees, lintner, ebc, minutes, days, ibu, plato, cellrate, cellsml
    case celsiusPerDay = "celsius_per_day"

    /// A grouped number such as "1,000" is refused for an amount.
    var isAmount: Bool {
        [.liter, .kilogram, .gram, .ppm, .cellsml].contains(self)
    }

    func symbol(locale: KatalogLocale = .device) -> String {
        if let code = Self.unitCodes[self] { return UiText.unitSymbol(code, locale: locale) }
        if self == .fraction { return "0–1" }
        return E16EngineText.catalog("unit.\(rawValue)", locale: locale) ?? rawValue
    }

    private static let unitCodes: [E16Unit: String] = [
        .liter: "l", .kilogram: "kg", .celsius: "c", .gravity: "sg", .brix: "brix",
        .volumes: "vol", .bar: "bar"
    ]
}

/// The input kind of a field.
enum E16FieldKind: Equatable, Sendable {
    case number
    /// Money: the server gets the typed number as text.
    case decimal
    case select([String])
    case checkbox
    /// A list of rows. A `scalar` list sends numbers, not objects.
    case rows(columns: [E16Field], initial: Int, scalar: Bool)
}

/// One field of a tool. A dot in the name makes a nested object.
struct E16Field: Equatable, Sendable {
    var name: String
    var kind: E16FieldKind
    var unit: E16Unit?
    var isOptional = false
    /// Catalog key of the label and of the options; without it the field name.
    var text: String?
    /// Catalog key of the group that the label starts with.
    var section: String?

    var textKey: String { text ?? name }
}

// MARK: - Field builders

private func num(_ name: String, _ unit: E16Unit? = nil, text: String? = nil) -> E16Field {
    E16Field(name: name, kind: .number, unit: unit, text: text)
}

private func opt(_ name: String, _ unit: E16Unit? = nil, text: String? = nil) -> E16Field {
    E16Field(name: name, kind: .number, unit: unit, isOptional: true, text: text)
}

private func select(_ name: String, _ options: [String], text: String? = nil) -> E16Field {
    E16Field(name: name, kind: .select(options), text: text)
}

private func check(_ name: String) -> E16Field {
    E16Field(name: name, kind: .checkbox)
}

private func decimal(_ name: String) -> E16Field {
    E16Field(name: name, kind: .decimal)
}

private func rows(_ name: String, _ columns: [E16Field], initial: Int = 1) -> E16Field {
    E16Field(name: name, kind: .rows(columns: columns, initial: initial, scalar: false))
}

/// A list of numbers: one input in each row.
private func values(_ name: String, _ unit: E16Unit? = nil, initial: Int = 1) -> E16Field {
    let columns = [num(name, unit)]
    return E16Field(name: name, kind: .rows(columns: columns, initial: initial, scalar: true))
}

/// The mash tun object. All three are optional; the server asks for all of them together.
private let tunFields: [E16Field] = [
    opt("tun.mass_kg", .kilogram, text: "tun_mass_kg"),
    opt("tun.specific_heat_cal", text: "tun_specific_heat_cal"),
    opt("tun.volume_l", .liter, text: "tun_volume_l")
]

private func ions(_ prefix: String, section: String? = nil) -> [E16Field] {
    let names = [
        "calcium_ppm", "magnesium_ppm", "sodium_ppm", "sulfate_ppm", "chloride_ppm", "bicarbonate_ppm"
    ]
    return names.map { ion in
        E16Field(name: "\(prefix).\(ion)", kind: .number, unit: .ppm, text: ion, section: section)
    }
}

private func joined(_ parts: [[E16Field]]) -> [E16Field] {
    parts.flatMap { $0 }
}

// MARK: - Fields

extension E16EngineTool {
    var fields: [E16Field] {
        Self.mashFields[self] ?? Self.cellarFields[self] ?? Self.labFields[self]
            ?? Self.meadFields[self] ?? Self.sensorFields[self] ?? []
    }

    private static let mashFields: [E16EngineTool: [E16Field]] = [
        .mashSchedule: joined([
            [
                rows("steps", [
                    select("kind", ["infusion", "decoction", "temperature"], text: "step_kind"),
                    num("temp_c", .celsius, text: "step_temp_c"),
                    num("infusion_l", .liter)
                ]),
                num("grain_kg", .kilogram),
                num("grain_c", .celsius)
            ],
            tunFields,
            [
                opt("tun_c", .celsius),
                opt("deadspace_l", .liter),
                opt("boil_c", .celsius),
                check("biab"),
                opt("biab_volume_l", .liter)
            ]
        ]),
        .decoctionVolume: joined([
            [
                num("target_c", .celsius),
                num("mash_water_l", .liter),
                num("mash_c", .celsius),
                num("grain_kg", .kilogram)
            ],
            tunFields,
            [opt("boil_c", .celsius)]
        ]),
        .spargePlan: [
            num("mash_water_l", .liter),
            num("sparge_l", .liter),
            num("grain_kg", .kilogram),
            num("absorb_l", .liter),
            num("tun_l", .liter),
            num("fill_pct", .percent),
            check("even"),
            check("drain_first")
        ],
        .totalWater: [
            select(
                "kind",
                ["all_grain", "partial_mash", "extract", "cider", "mead", "wine", "seltzer"],
                text: "recipe_kind"
            ),
            num("batch_l", .liter),
            num("preboil_l", .liter),
            num("mash_water_l", .liter),
            num("sparge_l", .liter),
            num("topup_kettle_l", .liter),
            num("topup_fermenter_l", .liter),
            check("has_boil_ingredients")
        ]
    ]

    private static let cellarFields: [E16EngineTool: [E16Field]] = [
        .caskConditioning: [
            num("volume_l", .liter),
            opt("co2_vol", .volumes),
            num("rack_sg", .gravity),
            num("fg_reference_sg", .gravity),
            num("fermentation_max_c", .celsius),
            num("cellar_c", .celsius),
            select("sugar", ["dextrose", "sucrose", "invert"]),
            opt("dry_matter_fraction", .fraction),
            opt("finings_ml_per_l"),
            opt("base_days", .days),
            opt("base_temp_c", .celsius)
        ],
        .fermentationSchedule: [
            num("og_sg", .gravity),
            select("kind", ["ale", "lager"], text: "ferm_kind"),
            rows("ramps", [
                num("from_c", .celsius),
                num("to_c", .celsius),
                opt("rate_c_per_day", .celsiusPerDay)
            ])
        ],
        .spunding: [
            num("target_co2_vol", .volumes),
            num("temp_c", .celsius),
            num("fg_expected_sg", .gravity),
            opt("tank_max_bar", .bar),
            opt("fg_low_sg", .gravity),
            opt("fg_high_sg", .gravity)
        ],
        .noChillIbu: [
            rows("hops", [num("amount_g", .gram), num("alpha_pct", .percent), num("time_min", .minutes)]),
            num("boil_sg", .gravity),
            num("volume_l", .liter, text: "batch_l"),
            select("mode", ["rule", "model"], text: "ibu_mode"),
            opt("cube_fill_c", .celsius),
            opt("ambient_c", .celsius),
            opt("cube_l", .liter)
        ],
        .blend: [
            rows(
                "components",
                [
                    num("volume_l", .liter),
                    num("abv_pct", .percent),
                    num("ibu", .ibu),
                    num("color_srm"),
                    num("co2_vol", .volumes),
                    num("extract_p", .plato)
                ],
                initial: 2
            )
        ],
        .blendToTarget: [
            num("first_volume_l", .liter),
            num("first_value"),
            num("second_value"),
            num("target_value")
        ]
    ]

    private static let labFields: [E16EngineTool: [E16Field]] = [
        .yeastReuse: [
            num("pitch_rate_m_ml_p", .cellrate),
            num("wort_volume_l", .liter),
            num("wort_extract_p", .plato),
            opt("count.total_counted", text: "total_counted"),
            opt("count.squares_counted", text: "squares_counted"),
            opt("count.dilution", text: "count_dilution"),
            opt("measured_density_cells_ml", .cellsml),
            opt("default_density_cells_ml", .cellsml),
            opt("stain.unstained", text: "unstained"),
            opt("stain.stained", text: "stained"),
            opt("viability_pct", .percent),
            num("generation"),
            num("harvest_age_days", .days),
            opt("max_generation"),
            check("history_differs")
        ],
        .profileDescribe: ions("ions"),
        .profileTool: joined([
            ions("base", section: "base_water"),
            [num("base_l", .liter)],
            ions("dilution", section: "dilution_water"),
            [num("dilution_l", .liter)],
            ions("target", section: "target_water")
        ]),
        .maltAnalysis: [
            num("lab.fine_grind_dry_pct", .percent, text: "fine_grind_dry_pct"),
            num("lab.moisture_pct", .percent, text: "moisture_pct"),
            num("lab.fine_coarse_diff_pct", .percent, text: "fine_coarse_diff_pct"),
            opt("color_ebc", .ebc)
        ],
        .diastaticCheck: [
            rows("grains", [num("amount_kg", .kilogram), num("diastatic_power_lintner", .lintner)], initial: 2),
            opt("threshold_lintner", .lintner)
        ]
    ]

    private static let meadFields: [E16EngineTool: [E16Field]] = [
        .meadNutrients: [
            num("og_sg", .gravity),
            num("volume_l", .liter, text: "must_volume_l"),
            opt("honey_pct", .percent),
            select("nitrogen", ["low", "medium", "high"]),
            select("method", ["tosna", "tiosna"]),
            opt("yeast_g", .gram)
        ],
        .wineStabilizers: [
            num("ph"),
            num("volume_l", .liter, text: "wine_volume_l"),
            opt("free_so2_ppm", .ppm),
            opt("target_so2_ppm", .ppm)
        ],
        .backsweeten: [
            num("volume_l", .liter, text: "drink_volume_l"),
            num("beverage_sg", .gravity),
            num("target_sg", .gravity),
            select(
                "agent",
                ["honey", "apple_juice_concentrate", "juice", "dry_malt_extract", "table_sugar", "other"],
                text: "sweetener"
            ),
            opt("agent_brix", .brix)
        ],
        .labelEnergy: [
            num("og_sg", .gravity),
            num("fg_sg", .gravity),
            opt("protein_g_100ml", .gram),
            opt("measured_abv_pct", .percent)
        ],
        .landedPrice: [
            decimal("invoice_unit_price"),
            decimal("quantity"),
            decimal("shipping_share")
        ]
    ]

    private static let sensorFields: [E16EngineTool: [E16Field]] = [
        .ispindelCalibrate: [
            rows("points", [num("angle_deg", .degrees), num("sg", .gravity)], initial: 3),
            opt("degree")
        ],
        .ispindelConvert: [
            values("coefficients", initial: 3),
            num("angle_min_deg", .degrees),
            num("angle_max_deg", .degrees),
            values("angles_deg", .degrees)
        ],
        .tiltCalibrate: [
            rows("points", [num("tilt_sg", .gravity), num("reference_sg", .gravity)], initial: 3)
        ],
        .tiltConvert: [
            num("slope"),
            num("offset_sg"),
            values("tilt_sg", .gravity)
        ]
    ]
}

// MARK: - Text

/// Catalog text of the tools (`ui.tools_calc.*`). The field and answer names that the first
/// tools already use have the text of `IPadE16Text`.
enum E16EngineText {
    static func catalog(_ key: String, locale: KatalogLocale = .device) -> String? {
        let table = locale == .tr ? Katalog.trUi : Katalog.enUi
        return table["tools_calc.\(key)"]
    }

    static func tool(_ tool: E16EngineTool, locale: KatalogLocale = .device) -> String {
        catalog("tool.\(tool.textKey)", locale: locale) ?? tool.rawValue
    }

    static func group(_ group: E16EngineGroup, locale: KatalogLocale = .device) -> String {
        catalog("group.\(group.rawValue)", locale: locale) ?? group.rawValue
    }

    /// The label of a field, with its section, unit and optional mark.
    static func label(_ field: E16Field, locale: KatalogLocale = .device) -> String {
        let key = field.textKey
        var text = catalog("field.\(key)", locale: locale)
            ?? IPadE16Text.known("field.\(key)", locale: locale) ?? key
        if let section = field.section {
            text = "\(catalog("section.\(section)", locale: locale) ?? section) · \(text)"
        }
        if let unit = field.unit {
            text += " (\(unit.symbol(locale: locale)))"
        }
        guard field.isOptional else { return text }
        return "\(text), \(IPadE16Text.text("optional", locale: locale))"
    }

    static func option(_ value: String, of field: E16Field, locale: KatalogLocale = .device) -> String {
        catalog("option.\(field.textKey).\(value)", locale: locale)
            ?? IPadE16Text.known("option.\(value)", locale: locale) ?? value
    }

    /// The name of one row of a list, for example "Step".
    static func row(_ field: E16Field, locale: KatalogLocale = .device) -> String {
        catalog("rows.\(field.name)", locale: locale) ?? field.name
    }
}
