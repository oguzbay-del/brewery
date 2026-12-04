// Bu dosya sozlesme/katalog/uret.py ile katalog.json'dan üretilir; elle düzenlenmez.
// Alan sınırları yalnız kullanıcıya erken uyarı içindir; asıl doğrulama sunucudadır (ADR-0008 madde 7).

import Foundation

public enum KatalogLocale: String, CaseIterable, Sendable {
    case tr
    case en
}

public enum KatalogMode: String, Sendable {
    case home
    case brewery
}

public enum KatalogQuantity: String, CaseIterable, Sendable {
    case volume = "volume"
    case mass = "mass"
    case temperature = "temperature"
    case gravity = "gravity"
    case color = "color"
    case pressure = "pressure"
    case time = "time"
    case length = "length"
    case percent = "percent"
    case concentration = "concentration"
    case hardness = "hardness"
    case co2 = "co2"
    case dose = "dose"
    case ratio = "ratio"
    case bitterness = "bitterness"
    case ph = "ph"
}

public enum KatalogUnit: String, CaseIterable, Sendable {
    case l = "l"
    case ml = "ml"
    case hl = "hl"
    case galUs = "gal_us"
    case qtUs = "qt_us"
    case flOzUs = "fl_oz_us"
    case galUk = "gal_uk"
    case qtUk = "qt_uk"
    case flOzUk = "fl_oz_uk"
    case bblUs = "bbl_us"
    case bblUk = "bbl_uk"
    case kg = "kg"
    case g = "g"
    case lb = "lb"
    case oz = "oz"
    case c = "c"
    case f = "f"
    case sg = "sg"
    case sgX1000 = "sg_x1000"
    case plato = "plato"
    case brix = "brix"
    case srm = "srm"
    case ebc = "ebc"
    case lovibond = "lovibond"
    case bar = "bar"
    case kpa = "kpa"
    case psi = "psi"
    case min = "min"
    case h = "h"
    case d = "d"
    case m = "m"
    case ft = "ft"
    case pct = "pct"
    case ppm = "ppm"
    case mgL = "mg_l"
    case caco3MgL = "caco3_mg_l"
    case dh = "dh"
    case fh = "fh"
    case meqL = "meq_l"
    case vol = "vol"
    case gLCo2 = "g_l_co2"
    case gL = "g_l"
    case ozGalUs = "oz_gal_us"
    case ozGalUk = "oz_gal_uk"
    case lbBblUs = "lb_bbl_us"
    case lKg = "l_kg"
    case qtLb = "qt_lb"
    case ibu = "ibu"
    case ph = "ph"
}

public enum KatalogField: String, CaseIterable, Sendable {
    case recipeBatchVolumeL = "recipe.batch_volume_l"
    case recipeBoilVolumeL = "recipe.boil_volume_l"
    case recipeBoilTimeMin = "recipe.boil_time_min"
    case recipeEfficiencyPct = "recipe.efficiency_pct"
    case equipmentTrubLossL = "equipment.trub_loss_l"
    case equipmentPreTrubLossL = "equipment.pre_trub_loss_l"
    case equipmentAltitudeM = "equipment.altitude_m"
    case equipmentHopUtilPct = "equipment.hop_util_pct"
    case equipmentWhirlpoolTimeMin = "equipment.whirlpool_time_min"
    case fermentableAmountKg = "fermentable.amount_kg"
    case fermentableYieldPct = "fermentable.yield_pct"
    case fermentableColorSrm = "fermentable.color_srm"
    case fermentableLateExtractMin = "fermentable.late_extract_min"
    case hopAmountKg = "hop.amount_kg"
    case hopAlphaPct = "hop.alpha_pct"
    case hopTimeMin = "hop.time_min"
    case hopWhirlpoolTempC = "hop.whirlpool_temp_c"
    case yeastMinAttenuationPct = "yeast.min_attenuation_pct"
    case yeastMaxAttenuationPct = "yeast.max_attenuation_pct"
    case yeastToleranceAbvPct = "yeast.tolerance_abv_pct"
    case yeastViabilityPct = "yeast.viability_pct"
    case mashGrainWeightKg = "mash.grain_weight_kg"
    case mashStepTempC = "mash.step_temp_c"
    case mashStepTimeMin = "mash.step_time_min"
    case mashThicknessLPerKg = "mash.thickness_l_per_kg"
    case measurementSg = "measurement.sg"
    case measurementOgSg = "measurement.og_sg"
    case measurementFgSg = "measurement.fg_sg"
    case measurementTempC = "measurement.temp_c"
    case measurementPh = "measurement.ph"
    case targetIbu = "target.ibu"
    case targetColorSrm = "target.color_srm"
    case targetMashPh = "target.mash_ph"
    case targetCo2Vol = "target.co2_vol"
    case processKegPressureBar = "process.keg_pressure_bar"
    case processPrimingGPerL = "process.priming_g_per_l"
    case waterCalciumPpm = "water.calcium_ppm"
    case waterMagnesiumPpm = "water.magnesium_ppm"
    case waterSodiumPpm = "water.sodium_ppm"
    case waterChloridePpm = "water.chloride_ppm"
    case waterSulfatePpm = "water.sulfate_ppm"
    case waterBicarbonatePpm = "water.bicarbonate_ppm"
    case waterPh = "water.ph"
    case toolVolumeL = "tool.volume_l"
    case toolMassKg = "tool.mass_kg"
}

public enum KatalogFieldError: String, Sendable {
    case invalidNumber = "invalid_number"
    case outOfRange = "out_of_range"
}

public struct KatalogUnitDef: Sendable {
    public let quantity: KatalogQuantity
    /// SI = (değer + pre) × mul / div + post
    public let mul: Double
    public let div: Double
    public let pre: Double
    public let post: Double
    public let nonlinear: String?
}

public struct KatalogLimits: Sendable {
    public let min: Double
    public let max: Double
}

public struct KatalogFieldDef: Sendable {
    public let quantity: KatalogQuantity
    /// Alanın SI birimi; API ve veritabanı bu birimle çalışır.
    public let unit: KatalogUnit
    public let min: Double
    public let max: Double
    public let step: Double
    public let decimals: Int
    public let required: Bool
    /// true: sınır ürün kararıdır, kaynakla doğrulanmadı.
    public let verify: Bool
    public let homeLimits: (min: Double?, max: Double?)?
    public let breweryLimits: (min: Double?, max: Double?)?
}

public enum Katalog {
    public static let siUnit: [KatalogQuantity: KatalogUnit] = [
        .volume: .l,
        .mass: .kg,
        .temperature: .c,
        .gravity: .sg,
        .color: .srm,
        .pressure: .bar,
        .time: .min,
        .length: .m,
        .percent: .pct,
        .concentration: .ppm,
        .hardness: .caco3MgL,
        .co2: .vol,
        .dose: .gL,
        .ratio: .lKg,
        .bitterness: .ibu,
        .ph: .ph,
    ]

    public static let units: [KatalogUnit: KatalogUnitDef] = [
        .l: KatalogUnitDef(quantity: .volume, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .ml: KatalogUnitDef(quantity: .volume, mul: 0.001, div: 1, pre: 0, post: 0, nonlinear: nil),
        .hl: KatalogUnitDef(quantity: .volume, mul: 100, div: 1, pre: 0, post: 0, nonlinear: nil),
        .galUs: KatalogUnitDef(quantity: .volume, mul: 3.785411784, div: 1, pre: 0, post: 0, nonlinear: nil),
        .qtUs: KatalogUnitDef(quantity: .volume, mul: 0.946352946, div: 1, pre: 0, post: 0, nonlinear: nil),
        .flOzUs: KatalogUnitDef(quantity: .volume, mul: 0.0295735295625, div: 1, pre: 0, post: 0, nonlinear: nil),
        .galUk: KatalogUnitDef(quantity: .volume, mul: 4.54609, div: 1, pre: 0, post: 0, nonlinear: nil),
        .qtUk: KatalogUnitDef(quantity: .volume, mul: 1.1365225, div: 1, pre: 0, post: 0, nonlinear: nil),
        .flOzUk: KatalogUnitDef(quantity: .volume, mul: 0.0284130625, div: 1, pre: 0, post: 0, nonlinear: nil),
        .bblUs: KatalogUnitDef(quantity: .volume, mul: 117.347765304, div: 1, pre: 0, post: 0, nonlinear: nil),
        .bblUk: KatalogUnitDef(quantity: .volume, mul: 163.65924, div: 1, pre: 0, post: 0, nonlinear: nil),
        .kg: KatalogUnitDef(quantity: .mass, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .g: KatalogUnitDef(quantity: .mass, mul: 0.001, div: 1, pre: 0, post: 0, nonlinear: nil),
        .lb: KatalogUnitDef(quantity: .mass, mul: 0.45359237, div: 1, pre: 0, post: 0, nonlinear: nil),
        .oz: KatalogUnitDef(quantity: .mass, mul: 0.028349523125, div: 1, pre: 0, post: 0, nonlinear: nil),
        .c: KatalogUnitDef(quantity: .temperature, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .f: KatalogUnitDef(quantity: .temperature, mul: 5, div: 9, pre: -32, post: 0, nonlinear: nil),
        .sg: KatalogUnitDef(quantity: .gravity, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .sgX1000: KatalogUnitDef(quantity: .gravity, mul: 1, div: 1000, pre: 0, post: 0, nonlinear: nil),
        .plato: KatalogUnitDef(quantity: .gravity, mul: 1, div: 1, pre: 0, post: 0, nonlinear: "plato"),
        .brix: KatalogUnitDef(quantity: .gravity, mul: 1, div: 1, pre: 0, post: 0, nonlinear: "brix"),
        .srm: KatalogUnitDef(quantity: .color, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .ebc: KatalogUnitDef(quantity: .color, mul: 1, div: 1.97, pre: 0, post: 0, nonlinear: nil),
        .lovibond: KatalogUnitDef(quantity: .color, mul: 1.3564, div: 1, pre: 0, post: -0.76, nonlinear: nil),
        .bar: KatalogUnitDef(quantity: .pressure, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .kpa: KatalogUnitDef(quantity: .pressure, mul: 0.01, div: 1, pre: 0, post: 0, nonlinear: nil),
        .psi: KatalogUnitDef(quantity: .pressure, mul: 0.0689475729316836, div: 1, pre: 0, post: 0, nonlinear: nil),
        .min: KatalogUnitDef(quantity: .time, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .h: KatalogUnitDef(quantity: .time, mul: 60, div: 1, pre: 0, post: 0, nonlinear: nil),
        .d: KatalogUnitDef(quantity: .time, mul: 1440, div: 1, pre: 0, post: 0, nonlinear: nil),
        .m: KatalogUnitDef(quantity: .length, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .ft: KatalogUnitDef(quantity: .length, mul: 0.3048, div: 1, pre: 0, post: 0, nonlinear: nil),
        .pct: KatalogUnitDef(quantity: .percent, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .ppm: KatalogUnitDef(quantity: .concentration, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .mgL: KatalogUnitDef(quantity: .concentration, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .caco3MgL: KatalogUnitDef(quantity: .hardness, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .dh: KatalogUnitDef(quantity: .hardness, mul: 17.848, div: 1, pre: 0, post: 0, nonlinear: nil),
        .fh: KatalogUnitDef(quantity: .hardness, mul: 10.009, div: 1, pre: 0, post: 0, nonlinear: nil),
        .meqL: KatalogUnitDef(quantity: .hardness, mul: 50.04, div: 1, pre: 0, post: 0, nonlinear: nil),
        .vol: KatalogUnitDef(quantity: .co2, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .gLCo2: KatalogUnitDef(quantity: .co2, mul: 1, div: 1.9635, pre: 0, post: 0, nonlinear: nil),
        .gL: KatalogUnitDef(quantity: .dose, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .ozGalUs: KatalogUnitDef(quantity: .dose, mul: 28.349523125, div: 3.785411784, pre: 0, post: 0, nonlinear: nil),
        .ozGalUk: KatalogUnitDef(quantity: .dose, mul: 28.349523125, div: 4.54609, pre: 0, post: 0, nonlinear: nil),
        .lbBblUs: KatalogUnitDef(quantity: .dose, mul: 453.59237, div: 117.347765304, pre: 0, post: 0, nonlinear: nil),
        .lKg: KatalogUnitDef(quantity: .ratio, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .qtLb: KatalogUnitDef(quantity: .ratio, mul: 0.946352946, div: 0.45359237, pre: 0, post: 0, nonlinear: nil),
        .ibu: KatalogUnitDef(quantity: .bitterness, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
        .ph: KatalogUnitDef(quantity: .ph, mul: 1, div: 1, pre: 0, post: 0, nonlinear: nil),
    ]

    public static let fields: [KatalogField: KatalogFieldDef] = [
        .recipeBatchVolumeL: KatalogFieldDef(quantity: .volume, unit: .l, min: 0.5, max: 100000, step: 0.5, decimals: 1, required: true, verify: true, homeLimits: (min: nil, max: 200), breweryLimits: (min: 5, max: nil)),
        .recipeBoilVolumeL: KatalogFieldDef(quantity: .volume, unit: .l, min: 0.5, max: 120000, step: 0.5, decimals: 1, required: true, verify: true, homeLimits: (min: nil, max: 250), breweryLimits: (min: 5, max: nil)),
        .recipeBoilTimeMin: KatalogFieldDef(quantity: .time, unit: .min, min: 0, max: 600, step: 5, decimals: 0, required: true, verify: true, homeLimits: nil, breweryLimits: nil),
        .recipeEfficiencyPct: KatalogFieldDef(quantity: .percent, unit: .pct, min: 1, max: 100, step: 1, decimals: 0, required: true, verify: true, homeLimits: nil, breweryLimits: nil),
        .equipmentTrubLossL: KatalogFieldDef(quantity: .volume, unit: .l, min: 0, max: 5000, step: 0.1, decimals: 1, required: false, verify: true, homeLimits: (min: nil, max: 50), breweryLimits: nil),
        .equipmentPreTrubLossL: KatalogFieldDef(quantity: .volume, unit: .l, min: 0, max: 5000, step: 0.1, decimals: 1, required: false, verify: true, homeLimits: (min: nil, max: 50), breweryLimits: nil),
        .equipmentAltitudeM: KatalogFieldDef(quantity: .length, unit: .m, min: -500, max: 5000, step: 10, decimals: 0, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .equipmentHopUtilPct: KatalogFieldDef(quantity: .percent, unit: .pct, min: 0, max: 150, step: 1, decimals: 0, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .equipmentWhirlpoolTimeMin: KatalogFieldDef(quantity: .time, unit: .min, min: 0, max: 240, step: 1, decimals: 0, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .fermentableAmountKg: KatalogFieldDef(quantity: .mass, unit: .kg, min: 0, max: 20000, step: 0.01, decimals: 2, required: true, verify: true, homeLimits: (min: nil, max: 100), breweryLimits: nil),
        .fermentableYieldPct: KatalogFieldDef(quantity: .percent, unit: .pct, min: 0, max: 100, step: 0.1, decimals: 1, required: true, verify: false, homeLimits: nil, breweryLimits: nil),
        .fermentableColorSrm: KatalogFieldDef(quantity: .color, unit: .srm, min: 0, max: 1000, step: 0.5, decimals: 1, required: true, verify: true, homeLimits: nil, breweryLimits: nil),
        .fermentableLateExtractMin: KatalogFieldDef(quantity: .time, unit: .min, min: 0, max: 600, step: 1, decimals: 0, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .hopAmountKg: KatalogFieldDef(quantity: .mass, unit: .kg, min: 0, max: 100, step: 0.001, decimals: 3, required: true, verify: true, homeLimits: (min: nil, max: 5), breweryLimits: nil),
        .hopAlphaPct: KatalogFieldDef(quantity: .percent, unit: .pct, min: 0, max: 40, step: 0.1, decimals: 1, required: true, verify: true, homeLimits: nil, breweryLimits: nil),
        .hopTimeMin: KatalogFieldDef(quantity: .time, unit: .min, min: 0, max: 10080, step: 1, decimals: 0, required: true, verify: true, homeLimits: nil, breweryLimits: nil),
        .hopWhirlpoolTempC: KatalogFieldDef(quantity: .temperature, unit: .c, min: 0, max: 100, step: 1, decimals: 0, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .yeastMinAttenuationPct: KatalogFieldDef(quantity: .percent, unit: .pct, min: 0, max: 100, step: 1, decimals: 0, required: false, verify: false, homeLimits: nil, breweryLimits: nil),
        .yeastMaxAttenuationPct: KatalogFieldDef(quantity: .percent, unit: .pct, min: 0, max: 100, step: 1, decimals: 0, required: false, verify: false, homeLimits: nil, breweryLimits: nil),
        .yeastToleranceAbvPct: KatalogFieldDef(quantity: .percent, unit: .pct, min: 0, max: 25, step: 0.5, decimals: 1, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .yeastViabilityPct: KatalogFieldDef(quantity: .percent, unit: .pct, min: 0, max: 100, step: 1, decimals: 0, required: false, verify: false, homeLimits: nil, breweryLimits: nil),
        .mashGrainWeightKg: KatalogFieldDef(quantity: .mass, unit: .kg, min: 0, max: 20000, step: 0.01, decimals: 2, required: false, verify: true, homeLimits: (min: nil, max: 100), breweryLimits: nil),
        .mashStepTempC: KatalogFieldDef(quantity: .temperature, unit: .c, min: 0, max: 100, step: 0.5, decimals: 1, required: true, verify: true, homeLimits: nil, breweryLimits: nil),
        .mashStepTimeMin: KatalogFieldDef(quantity: .time, unit: .min, min: 0, max: 600, step: 1, decimals: 0, required: true, verify: true, homeLimits: nil, breweryLimits: nil),
        .mashThicknessLPerKg: KatalogFieldDef(quantity: .ratio, unit: .lKg, min: 0.5, max: 10, step: 0.1, decimals: 1, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .measurementSg: KatalogFieldDef(quantity: .gravity, unit: .sg, min: 0.98, max: 1.25, step: 0.001, decimals: 3, required: true, verify: true, homeLimits: nil, breweryLimits: nil),
        .measurementOgSg: KatalogFieldDef(quantity: .gravity, unit: .sg, min: 1, max: 1.25, step: 0.001, decimals: 3, required: true, verify: true, homeLimits: nil, breweryLimits: nil),
        .measurementFgSg: KatalogFieldDef(quantity: .gravity, unit: .sg, min: 0.98, max: 1.25, step: 0.001, decimals: 3, required: true, verify: true, homeLimits: nil, breweryLimits: nil),
        .measurementTempC: KatalogFieldDef(quantity: .temperature, unit: .c, min: -20, max: 120, step: 0.5, decimals: 1, required: true, verify: true, homeLimits: nil, breweryLimits: nil),
        .measurementPh: KatalogFieldDef(quantity: .ph, unit: .ph, min: 0, max: 14, step: 0.01, decimals: 2, required: true, verify: true, homeLimits: nil, breweryLimits: nil),
        .targetIbu: KatalogFieldDef(quantity: .bitterness, unit: .ibu, min: 0, max: 300, step: 1, decimals: 0, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .targetColorSrm: KatalogFieldDef(quantity: .color, unit: .srm, min: 0, max: 200, step: 0.5, decimals: 1, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .targetMashPh: KatalogFieldDef(quantity: .ph, unit: .ph, min: 4.5, max: 6.5, step: 0.01, decimals: 2, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .targetCo2Vol: KatalogFieldDef(quantity: .co2, unit: .vol, min: 0, max: 5, step: 0.1, decimals: 2, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .processKegPressureBar: KatalogFieldDef(quantity: .pressure, unit: .bar, min: 0, max: 6, step: 0.05, decimals: 2, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .processPrimingGPerL: KatalogFieldDef(quantity: .dose, unit: .gL, min: 0, max: 20, step: 0.1, decimals: 1, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .waterCalciumPpm: KatalogFieldDef(quantity: .concentration, unit: .ppm, min: 0, max: 1000, step: 1, decimals: 0, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .waterMagnesiumPpm: KatalogFieldDef(quantity: .concentration, unit: .ppm, min: 0, max: 500, step: 1, decimals: 0, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .waterSodiumPpm: KatalogFieldDef(quantity: .concentration, unit: .ppm, min: 0, max: 1000, step: 1, decimals: 0, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .waterChloridePpm: KatalogFieldDef(quantity: .concentration, unit: .ppm, min: 0, max: 2000, step: 1, decimals: 0, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .waterSulfatePpm: KatalogFieldDef(quantity: .concentration, unit: .ppm, min: 0, max: 3000, step: 1, decimals: 0, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .waterBicarbonatePpm: KatalogFieldDef(quantity: .concentration, unit: .ppm, min: 0, max: 1500, step: 1, decimals: 0, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .waterPh: KatalogFieldDef(quantity: .ph, unit: .ph, min: 0, max: 14, step: 0.01, decimals: 2, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .toolVolumeL: KatalogFieldDef(quantity: .volume, unit: .l, min: 0, max: 100000, step: 0.1, decimals: 1, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
        .toolMassKg: KatalogFieldDef(quantity: .mass, unit: .kg, min: 0, max: 20000, step: 0.01, decimals: 2, required: false, verify: true, homeLimits: nil, breweryLimits: nil),
    ]

    public static let trQuantities: [String: String] = [
        "volume": "Hacim",
        "mass": "Kütle",
        "temperature": "Sıcaklık",
        "gravity": "Yoğunluk",
        "color": "Renk",
        "pressure": "Basınç",
        "time": "Süre",
        "length": "Uzunluk",
        "percent": "Yüzde",
        "concentration": "Derişim",
        "hardness": "Sertlik",
        "co2": "CO₂ miktarı",
        "dose": "Doz oranı",
        "ratio": "Su/tahıl oranı",
        "bitterness": "Acılık",
        "ph": "pH",
    ]
    public static let trUnitNames: [String: String] = [
        "l": "litre",
        "ml": "mililitre",
        "hl": "hektolitre",
        "gal_us": "galon (ABD)",
        "qt_us": "quart (ABD)",
        "fl_oz_us": "sıvı ons (ABD)",
        "gal_uk": "galon (İngiltere)",
        "qt_uk": "quart (İngiltere)",
        "fl_oz_uk": "sıvı ons (İngiltere)",
        "bbl_us": "varil (ABD bira)",
        "bbl_uk": "varil (İngiltere bira)",
        "kg": "kilogram",
        "g": "gram",
        "lb": "libre",
        "oz": "ons",
        "c": "santigrat derece",
        "f": "fahrenhayt derece",
        "sg": "özgül ağırlık",
        "sg_x1000": "özgül ağırlık (1050 biçimi)",
        "plato": "Plato derecesi",
        "brix": "Brix derecesi",
        "srm": "SRM",
        "ebc": "EBC",
        "lovibond": "Lovibond derecesi",
        "bar": "bar",
        "kpa": "kilopaskal",
        "psi": "psi",
        "min": "dakika",
        "h": "saat",
        "d": "gün",
        "m": "metre",
        "ft": "fit",
        "pct": "yüzde",
        "ppm": "mg/L (ppm)",
        "mg_l": "miligram/litre",
        "caco3_mg_l": "mg/L (CaCO₃ olarak)",
        "dh": "Alman sertliği",
        "fh": "Fransız sertliği",
        "meq_l": "mEq/L",
        "vol": "hacim CO₂",
        "g_l_co2": "g/L CO₂",
        "g_l": "gram/litre",
        "oz_gal_us": "ons/galon (ABD)",
        "oz_gal_uk": "ons/galon (İngiltere)",
        "lb_bbl_us": "libre/varil (ABD)",
        "l_kg": "litre/kg",
        "qt_lb": "quart/libre",
        "ibu": "IBU",
        "ph": "pH",
    ]
    public static let trUnitSymbols: [String: String] = [
        "l": "L",
        "ml": "mL",
        "hl": "hL",
        "gal_us": "gal (ABD)",
        "qt_us": "qt (ABD)",
        "fl_oz_us": "fl oz (ABD)",
        "gal_uk": "gal (İng.)",
        "qt_uk": "qt (İng.)",
        "fl_oz_uk": "fl oz (İng.)",
        "bbl_us": "bbl (ABD)",
        "bbl_uk": "bbl (İng.)",
        "kg": "kg",
        "g": "g",
        "lb": "lb",
        "oz": "oz",
        "c": "°C",
        "f": "°F",
        "sg": "SG",
        "sg_x1000": "SG×1000",
        "plato": "°P",
        "brix": "°Bx",
        "srm": "SRM",
        "ebc": "EBC",
        "lovibond": "°L",
        "bar": "bar",
        "kpa": "kPa",
        "psi": "psi",
        "min": "dk",
        "h": "sa",
        "d": "gün",
        "m": "m",
        "ft": "ft",
        "pct": "%",
        "ppm": "ppm",
        "mg_l": "mg/L",
        "caco3_mg_l": "mg/L CaCO₃",
        "dh": "°dH",
        "fh": "°fH",
        "meq_l": "mEq/L",
        "vol": "vol",
        "g_l_co2": "g/L",
        "g_l": "g/L",
        "oz_gal_us": "oz/gal",
        "oz_gal_uk": "oz/gal (İng.)",
        "lb_bbl_us": "lb/bbl",
        "l_kg": "L/kg",
        "qt_lb": "qt/lb",
        "ibu": "IBU",
        "ph": "pH",
    ]
    public static let trFieldLabels: [String: String] = [
        "recipe.batch_volume_l": "Parti hacmi (fermentöre)",
        "recipe.boil_volume_l": "Kaynatma hacmi",
        "recipe.boil_time_min": "Kaynatma süresi",
        "recipe.efficiency_pct": "Verim",
        "equipment.trub_loss_l": "Tortu kaybı",
        "equipment.pre_trub_loss_l": "Tortu öncesi kayıp",
        "equipment.altitude_m": "Rakım",
        "equipment.hop_util_pct": "Hop kullanım oranı",
        "equipment.whirlpool_time_min": "Whirlpool süresi",
        "fermentable.amount_kg": "Malt miktarı",
        "fermentable.yield_pct": "Ekstrakt verimi",
        "fermentable.color_srm": "Malt rengi",
        "fermentable.late_extract_min": "Geç ekstrakt süresi",
        "hop.amount_kg": "Hop miktarı",
        "hop.alpha_pct": "Alfa asit",
        "hop.time_min": "Hop süresi",
        "hop.whirlpool_temp_c": "Whirlpool sıcaklığı",
        "yeast.min_attenuation_pct": "En düşük atenüasyon",
        "yeast.max_attenuation_pct": "En yüksek atenüasyon",
        "yeast.tolerance_abv_pct": "Alkol toleransı",
        "yeast.viability_pct": "Canlılık",
        "mash.grain_weight_kg": "Tahıl ağırlığı",
        "mash.step_temp_c": "Mash adım sıcaklığı",
        "mash.step_time_min": "Mash adım süresi",
        "mash.thickness_l_per_kg": "Su/tahıl oranı",
        "measurement.sg": "Gravite",
        "measurement.og_sg": "Başlangıç gravitesi (OG)",
        "measurement.fg_sg": "Bitiş gravitesi (FG)",
        "measurement.temp_c": "Sıcaklık",
        "measurement.ph": "pH",
        "target.ibu": "Hedef IBU",
        "target.color_srm": "Hedef renk",
        "target.mash_ph": "Hedef mash pH",
        "target.co2_vol": "Hedef karbonasyon",
        "process.keg_pressure_bar": "Fıçı basıncı",
        "process.priming_g_per_l": "Priming şekeri oranı",
        "water.calcium_ppm": "Kalsiyum",
        "water.magnesium_ppm": "Magnezyum",
        "water.sodium_ppm": "Sodyum",
        "water.chloride_ppm": "Klorür",
        "water.sulfate_ppm": "Sülfat",
        "water.bicarbonate_ppm": "Bikarbonat",
        "water.ph": "Su pH'ı",
        "tool.volume_l": "Hacim (araç)",
        "tool.mass_kg": "Kütle (araç)",
    ]
    public static let trErrors: [String: String] = [
        "required": "{label} gerekli.",
        "invalid_number": "{label} geçerli bir sayı olmalı.",
        "out_of_range": "{label} {min} ile {max} {unit} arasında olmalı.",
        "unknown_field": "Bilinmeyen alan: {field}.",
    ]
    public static let trUi: [String: String] = [
        "shell.app_name": "GRISTORA",
        "shell.skip_to_content": "Ana içeriğe geç",
        "shell.navigation": "Ana gezinme",
        "nav.home": "Ana sayfa",
        "nav.recipes": "Tarifler",
        "nav.batches": "Partiler",
        "nav.settings": "Ayarlar",
        "theme.label": "Tema",
        "theme.light": "Açık",
        "theme.dark": "Koyu",
        "theme.high_contrast": "Yüksek kontrast",
        "nav.containers": "Fıçılar",
        "modules.title": "Modüller",
        "modules.on": "Açık",
        "modules.off": "Kapalı",
        "modules.read_only": "Salt okunur",
        "modules.loading": "Modüller yükleniyor",
        "modules.empty": "Henüz çalışma alanı yok",
        "modules.error": "Modüller yüklenemedi",
        "modules.error_request_id": "İstek kimliği",
        "modules.sign_in_required": "Oturum açmak gerekir",
        "modules.not_member": "Bu çalışma alanının üyesi değilsin",
        "modules.upgrade_title": "{module} modülü kapalı",
        "modules.upgrade_body": "Bu çalışma alanında {module} modülü kapalı. Bu ekranı kullanmak için modülü aç ya da planını yükselt.",
        "modules.upgrade_link": "Ayarlar › Modüller sayfasını aç",
        "modules.read_only_banner": "{module} modülü salt okunur. Verileri görebilirsin, değiştiremezsin.",
        "modules.read_only_reason": "Salt okunur: {module} modülü veri değişikliğine kapalı.",
        "modules.api_disabled": "Bu işlem için gereken modül bu çalışma alanında kapalı.",
        "modules.api_read_only": "Bu işlem için gereken modül salt okunur, değişiklik yapılamaz.",
        "modules.dismiss": "Kapat",
        "module.core": "Çekirdek",
        "module.devices": "Cihazlar",
        "module.stock": "Stok",
        "module.production": "Üretim",
        "module.quality": "Kalite",
        "module.cost_reports": "Maliyet raporları",
        "module.tax_compliance": "Vergi ve uyumluluk",
        "module.team": "Ekip",
        "containers.title": "Fıçılar",
        "containers.loading": "Fıçılar yükleniyor",
        "containers.empty": "Henüz fıçı yok",
        "containers.error": "Fıçılar yüklenemedi",
        "containers.status_counts": "Durum sayıları",
        "containers.events": "Olay kaydı",
        "containers.events_empty": "Henüz olay yok",
        "containers.print_labels": "Etiket yazdır",
        "containers.paper_a4": "A4",
        "containers.paper_letter": "Letter",
        "containers.module_off": "Üretim modülü kapalı",
        "containers.status_clean": "Temiz",
        "containers.status_filled": "Dolu",
        "containers.status_out": "Dışarıda",
        "containers.status_dirty": "Kirli",
        "containers.status_maintenance": "Bakımda",
        "containers.status_retired": "Emekli",
        "containers.serial": "Seri no",
        "containers.status": "Durum",
        "containers.package_type": "Ambalaj türü",
        "containers.filter_all": "Tümü",
        "containers.load_more": "Daha fazla göster",
        "containers.select_one": "Etiket için seç: {serial}",
        "containers.paper": "Kâğıt",
        "containers.print_none": "Etiket için en az bir fıçı seç",
        "containers.print_error": "Etiket dosyası oluşturulamadı",
        "containers.detail": "Fıçı detayı",
        "containers.close_detail": "Detayı kapat",
        "containers.col_event": "Olay",
        "containers.col_note": "Not",
        "containers.col_when": "Ne zaman",
        "containers.event_scan": "Tarandı",
        "containers.event_status_changed": "Durum değişti",
        "containers.event_fill": "Dolduruldu",
        "containers.event_note": "Not eklendi",
        "containers.retire": "Emekliye ayır",
        "containers.retire_note": "Neden (isteğe bağlı)",
        "containers.action_error": "İşlem tamamlanamadı",
        "containers.create_title": "Fıçı ekle",
        "containers.prefix": "Seri öneki",
        "containers.count": "Adet",
        "containers.create": "Ekle",
        "containers.package_types_empty": "Önce bir ambalaj türü tanımla",
        "connected_apps.title": "Bağlı uygulamalar",
        "connected_apps.remove": "Kaldır",
        "connected_apps.clear": "Tümünü kaldır",
        "connected_apps.last_used": "Son kullanım",
        "connected_apps.never_used": "Hiç kullanılmadı",
        "nav.scan": "Tara",
        "scan.title": "Tara",
        "scan.intro": "Tank, lot veya fıçı kodunu okut ya da elle yaz.",
        "scan.code_label": "Kod",
        "scan.code_placeholder": "Kodu yaz veya yapıştır",
        "scan.resolve": "Kodu aç",
        "scan.camera": "Kamerayla tara",
        "scan.camera_close": "Kamerayı kapat",
        "scan.camera_unavailable": "Bu cihazda kamerayla tarama kullanılamıyor. Kodu elle yaz.",
        "scan.resolving": "Kod aranıyor",
        "scan.result_title": "Okunan kayıt",
        "scan.kind_container": "Fıçı",
        "scan.kind_vessel": "Tank",
        "scan.kind_lot": "Lot",
        "scan.actions_title": "Eylemler",
        "scan.no_actions": "Bu kayıt için yapabileceğin eylem yok.",
        "scan.action_view": "Görüntüle",
        "scan.action_change_status": "Durumu değiştir",
        "scan.action_fill": "Doldur",
        "scan.action_retire": "Emekliye ayır",
        "scan.action_recall": "Geri çağır",
        "scan.action_print_label": "Etiket yazdır",
        "scan.detail_serial": "Seri no",
        "scan.detail_status": "Durum",
        "scan.detail_package": "Ambalaj türü",
        "scan.detail_volume": "Hacim",
        "scan.detail_code": "Kod",
        "scan.detail_name": "Ad",
        "scan.detail_capacity": "Kapasite",
        "scan.detail_cleaning": "Temizlik durumu",
        "scan.detail_ingredient": "Malzeme",
        "scan.detail_quantity": "Miktar",
        "scan.detail_expires": "Son kullanma",
        "scan.error_not_found": "Bu kod bulunamadı.",
        "scan.error_forbidden": "Bu işlem için yetkin yok veya Üretim modülü kapalı.",
        "scan.error_generic": "Kod okunamadı. Tekrar dene.",
        "scan.batch_title": "Seri tarama",
        "scan.batch_close": "Tek kod taramaya dön",
        "scan.batch_add": "Ekle",
        "scan.batch_codes": "Okunan kodlar ({count})",
        "scan.batch_empty": "Henüz kod yok. Kodları okut veya yaz.",
        "scan.batch_remove": "Kaldır",
        "scan.batch_submit": "Hepsine uygula",
        "scan.batch_clear": "Listeyi temizle",
        "scan.batch_summary": "{changed} değişti, {failed} başarısız",
        "scan.batch_result_ok": "Değişti",
        "scan.batch_result_unchanged": "Zaten bu durumda",
        "scan.batch_error_not_found": "Bulunamadı",
        "scan.batch_error_not_a_container": "Fıçı değil",
        "scan.batch_error_container_retired": "Fıçı emekli",
        "scan.batch_error_other": "Değiştirilemedi",
        "scan.new_status": "Yeni durum",
        "scan.note": "Not (isteğe bağlı)",
        "scan.cancel": "Vazgeç",
        "scan.retire_confirm": "Bu fıçı emekliye ayrılsın mı?",
        "scan.action_done": "Kaydedildi",
        "scan.action_error": "İşlem tamamlanamadı. Tekrar dene.",
        "scan.action_conflict": "Kayıt bu arada değişti. Kodu yeniden okut.",
        "connected_apps.confirm_cancel": "Vazgeç",
        "connected_apps.confirm_clear_first": "Tüm bağlantılar kaldırılsın mı?",
        "connected_apps.confirm_clear_second": "Bu işlem geri alınamaz. Tümü kaldırılsın mı?",
        "connected_apps.confirm_continue": "Devam et",
        "connected_apps.confirm_remove": "Kaldır",
        "connected_apps.confirm_remove_all": "Tümünü kaldır",
        "connected_apps.confirm_revoke_title": "Bu bağlantı kaldırılsın mı?",
        "connected_apps.empty_message": "Hesabına bağladığın uygulamalar burada görünür.",
        "connected_apps.empty_title": "Bağlı uygulama yok",
        "connected_apps.error_clear": "Tüm bağlantılar kaldırılamadı. Yeniden dene.",
        "connected_apps.error_message": "İşlem tamamlanamadı",
        "connected_apps.error_retry": "Yeniden dene.",
        "connected_apps.error_revoke": "Uygulama kaldırılamadı. Yeniden dene.",
        "connected_apps.error_title": "Yüklenemedi",
        "connected_apps.notice_title": "Bilgi",
        "boil_program.title": "Kaynatma programı",
        "boil_program.loading": "Kaynatma programı yükleniyor",
        "boil_program.error": "Kaynatma programı yüklenemedi",
        "boil_program.denied": "Kaynatma programını görüntüleme iznin yok",
        "boil_program.empty": "Kaynatma eklemesi yok",
        "boil_program.retry": "Yeniden dene",
        "boil_program.boil_time": "Kaynatma süresi",
        "boil_program.boil_volume": "Kaynatma hacmi",
        "boil_program.total_bitterness": "Toplam acılık",
        "boil_program.ingredient": "Malzeme",
        "boil_program.amount": "Miktar",
        "boil_program.alpha": "Alfa",
        "boil_program.use": "Kullanım",
        "boil_program.time": "Süre",
        "boil_program.temperature": "Sıcaklık",
        "boil_program.minute_unit": "dk",
        "boil_program.volume_unit": "L",
        "boil_program.mass_unit": "g",
        "boil_program.bitterness_unit": "IBU",
        "boil_program.temperature_unit": "°C",
        "boil_program.unknown": "Bilinmiyor",
        "boil_program.no_value": "Yok",
        "boil_program.usage_boil": "Kaynatma",
        "boil_program.usage_dry_hop": "Kuru şerbetçiotu",
        "boil_program.usage_mash": "Mash",
        "boil_program.usage_first_wort": "İlk wort",
        "boil_program.usage_whirlpool": "Whirlpool",
        "paper_transfer.title": "Kâğıttan aktarma",
        "paper_transfer.loading": "Adımlar yükleniyor",
        "paper_transfer.error": "Adımlar yüklenemedi",
        "paper_transfer.denied": "Parti adımlarını görüntüleme iznin yok",
        "paper_transfer.empty": "Adım yok",
        "paper_transfer.retry": "Yeniden dene",
        "paper_transfer.step": "Adım",
        "paper_transfer.planned": "Planlanan",
        "paper_transfer.started": "Başlangıç",
        "paper_transfer.ended": "Bitiş",
        "paper_transfer.status": "Durum",
        "paper_transfer.save": "Kaydet",
        "paper_transfer.read_only": "Salt okunur",
        "paper_transfer.action_error": "Adım kaydedilemedi",
        "paper_transfer.stale": "Veri değişti. Adımları yeniden yükle.",
        "paper_transfer.invalid_range": "Bitiş, başlangıçtan önce olamaz",
        "paper_transfer.unknown_status": "Bilinmiyor",
        "paper_transfer.status_pending": "Bekliyor",
        "paper_transfer.status_running": "Sürüyor",
        "paper_transfer.status_done": "Tamamlandı",
        "paper_transfer.status_skipped": "Atlandı",
        "mash_profiles.title": "Mash",
        "mash_profiles.profiles": "Mash profilleri",
        "mash_profiles.new_profile": "Yeni profil",
        "mash_profiles.loading": "Mash profilleri yükleniyor",
        "mash_profiles.empty": "Mash profili yok",
        "mash_profiles.error": "Mash isteği başarısız",
        "mash_profiles.retry": "Yeniden dene",
        "mash_profiles.load_more": "Daha fazla yükle",
        "mash_profiles.name": "Ad",
        "mash_profiles.notes": "Notlar",
        "mash_profiles.biab": "Torba içinde demleme",
        "mash_profiles.grain_temperature": "Tahıl sıcaklığı",
        "mash_profiles.sparge_temperature": "Sıcaklık",
        "mash_profiles.target_ph": "Hedef pH",
        "mash_profiles.steps": "Adımlar",
        "mash_profiles.add_step": "Adım ekle",
        "mash_profiles.remove_step": "Adımı kaldır",
        "mash_profiles.move_step_up": "Adımı yukarı taşı",
        "mash_profiles.move_step_down": "Adımı aşağı taşı",
        "mash_profiles.step_name": "Adım adı",
        "mash_profiles.kind": "Tür",
        "mash_profiles.kind_infusion": "İnfüzyon",
        "mash_profiles.kind_decoction": "Dekoksiyon",
        "mash_profiles.kind_temperature": "Sıcaklık",
        "mash_profiles.temperature": "Sıcaklık",
        "mash_profiles.duration": "Süre",
        "mash_profiles.ramp": "Geçiş",
        "mash_profiles.infusion_volume": "İnfüzyon hacmi",
        "mash_profiles.infusion_temperature": "İnfüzyon sıcaklığı",
        "mash_profiles.save": "Kaydet",
        "mash_profiles.saving": "Kaydediliyor",
        "mash_profiles.delete": "Sil",
        "mash_profiles.deleting": "Siliniyor",
        "mash_profiles.edit": "Düzenle",
        "mash_profiles.cancel": "Vazgeç",
        "mash_profiles.read_only": "Salt okunur",
        "batch_deviations.title": "Parti sapmaları",
        "batch_deviations.loading": "Planlanan ve gerçekleşen miktarlar yükleniyor",
        "batch_deviations.empty": "Sapma yok",
        "batch_deviations.error": "Miktarlar yüklenemedi",
        "batch_deviations.denied": "Miktarları görüntüleme iznin yok",
        "batch_deviations.retry": "Yeniden dene",
        "batch_deviations.previous": "Önceki",
        "batch_deviations.next": "Sonraki",
        "batch_deviations.ingredient": "Malzeme",
        "batch_deviations.planned": "Planlanan",
        "batch_deviations.actual": "Gerçekleşen",
        "batch_deviations.deviation": "Sapma",
        "batch_deviations.notes": "Notlar",
        "batch_deviations.unknown": "Bilinmiyor",
        "batch_deviations.amount_unit": "kg",
        "batch_deviations.unspecified_amount_unit": "birim",
        "batch_deviations.percent_unit": "%",
        "lot_traceability.title": "Lot izlenebilirliği",
        "lot_traceability.lot": "Lot",
        "lot_traceability.loading": "Lot bağlantıları yükleniyor",
        "lot_traceability.empty": "Bu lota bağlı kap yok",
        "lot_traceability.error": "Lot bağlantıları yüklenemedi",
        "lot_traceability.denied": "Lot izlenebilirliğini görüntüleme iznin yok",
        "lot_traceability.retry": "Yeniden dene",
        "lot_traceability.previous": "Önceki",
        "lot_traceability.next": "Sonraki",
        "lot_traceability.serial": "Seri no",
        "lot_traceability.package_type": "Ambalaj türü",
        "lot_traceability.status": "Durum",
        "lot_traceability.volume": "Hacim",
        "lot_traceability.filled_at": "Dolum zamanı",
        "lot_traceability.note": "Not",
        "lot_traceability.unknown": "Bilinmiyor",
        "lot_traceability.volume_unit": "L",
        "how_calculated.title": "Nasıl hesaplandı",
        "how_calculated.version": "Sürüm {number}",
        "how_calculated.loading": "Sunucu sonucu yükleniyor",
        "how_calculated.unavailable": "Hesap sonucu yok",
        "how_calculated.error": "Hesap sonucu yüklenemedi",
        "how_calculated.denied": "Hesap sonucunu görüntüleme iznin yok",
        "how_calculated.retry": "Yeniden dene",
        "how_calculated.batch_volume": "Parti hacmi",
        "how_calculated.boil_time": "Kaynatma süresi",
        "how_calculated.efficiency": "Verim",
        "how_calculated.server_result": "Sunucu sonucu",
        "how_calculated.source": "Kaynak",
        "how_calculated.engine_version": "Hesap motoru sürümü",
        "how_calculated.result_og": "OG",
        "how_calculated.result_fg": "FG",
        "how_calculated.result_abv": "ABV",
        "how_calculated.result_ibu": "IBU",
        "how_calculated.result_color": "Renk",
        "how_calculated.result_honey": "Bal oranı",
        "how_calculated.result_cells": "Tahmini hücre",
        "how_calculated.volume_unit": "L",
        "how_calculated.time_unit": "dk",
        "how_calculated.percent_unit": "%",
        "alternative_recipe.title": "Yeni alternatif içecek",
        "alternative_recipe.description": "Sunucunun kabul ettiği mead, cider veya seltzer taslağını oluştur.",
        "alternative_recipe.name": "Ad",
        "alternative_recipe.kind": "Tür",
        "alternative_recipe.kind_mead": "Mead",
        "alternative_recipe.kind_cider": "Cider",
        "alternative_recipe.kind_seltzer": "Seltzer",
        "alternative_recipe.batch_volume": "Parti hacmi (L)",
        "alternative_recipe.target_gravity": "Hedef başlangıç yoğunluğu",
        "alternative_recipe.efficiency": "Verim (%)",
        "alternative_recipe.create": "Tarif oluştur",
        "alternative_recipe.creating": "Oluşturuluyor",
        "alternative_recipe.invalid_form": "Geçerli ad ve miktarlar gir.",
        "alternative_recipe.denied": "Tarif oluşturma iznin yok.",
        "alternative_recipe.read_only": "Çalışma alanı salt okunur.",
        "alternative_recipe.error": "Tarif oluşturulamadı.",
        "alternative_recipe.created": "Tarif oluşturuldu.",
        "shared_device.title": "Ortak cihaz kullanıcısı",
        "shared_device.select_member": "Kullanıcı seç",
        "shared_device.pin": "Altı haneli PIN",
        "shared_device.unlock": "Kilidi aç",
        "shared_device.unlocking": "Açılıyor",
        "shared_device.loading": "Kullanıcılar yükleniyor",
        "shared_device.empty": "Bu cihaz için kullanıcı yok",
        "shared_device.load_error": "Kullanıcılar yüklenemedi",
        "shared_device.retry": "Yeniden dene",
        "shared_device.invalid_pin": "Geçerli kullanıcı ve altı haneli PIN gir.",
        "shared_device.locked": "Çok fazla deneme var. Daha sonra tekrar dene.",
        "shared_device.denied": "Bu cihazda kullanıcı değiştirme iznin yok.",
        "shared_device.error": "Kullanıcı değiştirilemedi.",
        "invitation.title": "Kullanıcı davet et",
        "invitation.email": "E-posta",
        "invitation.role": "Rol",
        "invitation.scope": "Kapsam",
        "invitation.workspace_scope": "Çalışma alanı",
        "invitation.send": "Davet gönder",
        "invitation.sending": "Gönderiliyor",
        "invitation.pending_title": "Bekleyen davetler",
        "invitation.no_invitations": "Bekleyen davet yok",
        "invitation.invitation": "{role}, {expires} tarihine kadar",
        "invitation.revoke": "Geri al",
        "invitation.revoking": "Geri alınıyor",
        "invitation.loading": "Davetler yükleniyor",
        "invitation.empty_roles": "Kullanılabilir rol yok",
        "invitation.load_error": "Davetler yüklenemedi",
        "invitation.retry": "Yeniden dene",
        "invitation.invalid_email": "Geçerli e-posta ve rol gir.",
        "invitation.denied": "Kullanıcıları yönetme iznin yok.",
        "invitation.step_up": "Kimliğini yeniden doğrula.",
        "invitation.error": "İstek tamamlanamadı.",
        "invitation.sent": "Davet gönderildi.",
        "invitation.sent_no_mail": "Davet oluştu, ancak e-posta gönderilmedi.",
        "invitation.revoked": "Davet geri alındı.",
        "invitation.read_only": "Bu çalışma alanı salt okunur.",
    ]

    public static let enQuantities: [String: String] = [
        "volume": "Volume",
        "mass": "Mass",
        "temperature": "Temperature",
        "gravity": "Gravity",
        "color": "Colour",
        "pressure": "Pressure",
        "time": "Duration",
        "length": "Length",
        "percent": "Percent",
        "concentration": "Concentration",
        "hardness": "Hardness",
        "co2": "CO₂ amount",
        "dose": "Dose rate",
        "ratio": "Water-to-grain ratio",
        "bitterness": "Bitterness",
        "ph": "pH",
    ]
    public static let enUnitNames: [String: String] = [
        "l": "litre",
        "ml": "millilitre",
        "hl": "hectolitre",
        "gal_us": "gallon (US)",
        "qt_us": "quart (US)",
        "fl_oz_us": "fluid ounce (US)",
        "gal_uk": "gallon (UK)",
        "qt_uk": "quart (UK)",
        "fl_oz_uk": "fluid ounce (UK)",
        "bbl_us": "barrel (US beer)",
        "bbl_uk": "barrel (UK brewer's)",
        "kg": "kilogram",
        "g": "gram",
        "lb": "pound",
        "oz": "ounce",
        "c": "degree Celsius",
        "f": "degree Fahrenheit",
        "sg": "specific gravity",
        "sg_x1000": "specific gravity (1050 form)",
        "plato": "degrees Plato",
        "brix": "degrees Brix",
        "srm": "SRM",
        "ebc": "EBC",
        "lovibond": "degrees Lovibond",
        "bar": "bar",
        "kpa": "kilopascal",
        "psi": "psi",
        "min": "minute",
        "h": "hour",
        "d": "day",
        "m": "metre",
        "ft": "foot",
        "pct": "percent",
        "ppm": "mg/L (ppm)",
        "mg_l": "milligram per litre",
        "caco3_mg_l": "mg/L (as CaCO₃)",
        "dh": "German degree",
        "fh": "French degree",
        "meq_l": "mEq/L",
        "vol": "volumes CO₂",
        "g_l_co2": "g/L CO₂",
        "g_l": "gram per litre",
        "oz_gal_us": "ounce per US gallon",
        "oz_gal_uk": "ounce per UK gallon",
        "lb_bbl_us": "pound per US barrel",
        "l_kg": "litre per kilogram",
        "qt_lb": "quart per pound",
        "ibu": "IBU",
        "ph": "pH",
    ]
    public static let enUnitSymbols: [String: String] = [
        "l": "L",
        "ml": "mL",
        "hl": "hL",
        "gal_us": "gal (US)",
        "qt_us": "qt (US)",
        "fl_oz_us": "fl oz (US)",
        "gal_uk": "gal (UK)",
        "qt_uk": "qt (UK)",
        "fl_oz_uk": "fl oz (UK)",
        "bbl_us": "bbl (US)",
        "bbl_uk": "bbl (UK)",
        "kg": "kg",
        "g": "g",
        "lb": "lb",
        "oz": "oz",
        "c": "°C",
        "f": "°F",
        "sg": "SG",
        "sg_x1000": "SG×1000",
        "plato": "°P",
        "brix": "°Bx",
        "srm": "SRM",
        "ebc": "EBC",
        "lovibond": "°L",
        "bar": "bar",
        "kpa": "kPa",
        "psi": "psi",
        "min": "min",
        "h": "h",
        "d": "d",
        "m": "m",
        "ft": "ft",
        "pct": "%",
        "ppm": "ppm",
        "mg_l": "mg/L",
        "caco3_mg_l": "mg/L CaCO₃",
        "dh": "°dH",
        "fh": "°fH",
        "meq_l": "mEq/L",
        "vol": "vol",
        "g_l_co2": "g/L",
        "g_l": "g/L",
        "oz_gal_us": "oz/gal",
        "oz_gal_uk": "oz/gal (UK)",
        "lb_bbl_us": "lb/bbl",
        "l_kg": "L/kg",
        "qt_lb": "qt/lb",
        "ibu": "IBU",
        "ph": "pH",
    ]
    public static let enFieldLabels: [String: String] = [
        "recipe.batch_volume_l": "Batch volume (into fermenter)",
        "recipe.boil_volume_l": "Boil volume",
        "recipe.boil_time_min": "Boil time",
        "recipe.efficiency_pct": "Efficiency",
        "equipment.trub_loss_l": "Trub loss",
        "equipment.pre_trub_loss_l": "Pre-trub loss",
        "equipment.altitude_m": "Altitude",
        "equipment.hop_util_pct": "Hop utilization",
        "equipment.whirlpool_time_min": "Whirlpool time",
        "fermentable.amount_kg": "Fermentable amount",
        "fermentable.yield_pct": "Extract yield",
        "fermentable.color_srm": "Fermentable colour",
        "fermentable.late_extract_min": "Late extract time",
        "hop.amount_kg": "Hop amount",
        "hop.alpha_pct": "Alpha acid",
        "hop.time_min": "Hop time",
        "hop.whirlpool_temp_c": "Whirlpool temperature",
        "yeast.min_attenuation_pct": "Minimum attenuation",
        "yeast.max_attenuation_pct": "Maximum attenuation",
        "yeast.tolerance_abv_pct": "Alcohol tolerance",
        "yeast.viability_pct": "Viability",
        "mash.grain_weight_kg": "Grain weight",
        "mash.step_temp_c": "Mash step temperature",
        "mash.step_time_min": "Mash step time",
        "mash.thickness_l_per_kg": "Water-to-grain ratio",
        "measurement.sg": "Gravity",
        "measurement.og_sg": "Original gravity (OG)",
        "measurement.fg_sg": "Final gravity (FG)",
        "measurement.temp_c": "Temperature",
        "measurement.ph": "pH",
        "target.ibu": "Target IBU",
        "target.color_srm": "Target colour",
        "target.mash_ph": "Target mash pH",
        "target.co2_vol": "Target carbonation",
        "process.keg_pressure_bar": "Keg pressure",
        "process.priming_g_per_l": "Priming sugar rate",
        "water.calcium_ppm": "Calcium",
        "water.magnesium_ppm": "Magnesium",
        "water.sodium_ppm": "Sodium",
        "water.chloride_ppm": "Chloride",
        "water.sulfate_ppm": "Sulfate",
        "water.bicarbonate_ppm": "Bicarbonate",
        "water.ph": "Water pH",
        "tool.volume_l": "Volume (tool)",
        "tool.mass_kg": "Mass (tool)",
    ]
    public static let enErrors: [String: String] = [
        "required": "{label} is required.",
        "invalid_number": "{label} must be a valid number.",
        "out_of_range": "{label} must be between {min} and {max} {unit}.",
        "unknown_field": "Unknown field: {field}.",
    ]
    public static let enUi: [String: String] = [
        "shell.app_name": "GRISTORA",
        "shell.skip_to_content": "Skip to content",
        "shell.navigation": "Main navigation",
        "nav.home": "Home",
        "nav.recipes": "Recipes",
        "nav.batches": "Batches",
        "nav.settings": "Settings",
        "theme.label": "Theme",
        "theme.light": "Light",
        "theme.dark": "Dark",
        "theme.high_contrast": "High contrast",
        "nav.containers": "Kegs",
        "modules.title": "Modules",
        "modules.on": "On",
        "modules.off": "Off",
        "modules.read_only": "Read only",
        "modules.loading": "Loading modules",
        "modules.empty": "No workspace yet",
        "modules.error": "Modules could not be loaded",
        "modules.error_request_id": "Request ID",
        "modules.sign_in_required": "Sign in required",
        "modules.not_member": "You are not a member of this workspace",
        "modules.upgrade_title": "The {module} module is off",
        "modules.upgrade_body": "The {module} module is off in this workspace. Turn it on or upgrade your plan to use this screen.",
        "modules.upgrade_link": "Open Settings › Modules",
        "modules.read_only_banner": "The {module} module is read only. You can view data but not change it.",
        "modules.read_only_reason": "Read only: the {module} module does not allow changes.",
        "modules.api_disabled": "The module this action needs is off in this workspace.",
        "modules.api_read_only": "The module this action needs is read only, so it cannot be changed.",
        "modules.dismiss": "Dismiss",
        "module.core": "Core",
        "module.devices": "Devices",
        "module.stock": "Stock",
        "module.production": "Production",
        "module.quality": "Quality",
        "module.cost_reports": "Cost reports",
        "module.tax_compliance": "Tax and compliance",
        "module.team": "Team",
        "containers.title": "Kegs",
        "containers.loading": "Loading kegs",
        "containers.empty": "No kegs yet",
        "containers.error": "Kegs could not be loaded",
        "containers.status_counts": "Status counts",
        "containers.events": "Event log",
        "containers.events_empty": "No events yet",
        "containers.print_labels": "Print labels",
        "containers.paper_a4": "A4",
        "containers.paper_letter": "Letter",
        "containers.module_off": "The Production module is off",
        "containers.status_clean": "Clean",
        "containers.status_filled": "Filled",
        "containers.status_out": "Out",
        "containers.status_dirty": "Dirty",
        "containers.status_maintenance": "Maintenance",
        "containers.status_retired": "Retired",
        "containers.serial": "Serial no.",
        "containers.status": "Status",
        "containers.package_type": "Package type",
        "containers.filter_all": "All",
        "containers.load_more": "Show more",
        "containers.select_one": "Select for label: {serial}",
        "containers.paper": "Paper",
        "containers.print_none": "Select at least one keg for the labels",
        "containers.print_error": "The label file could not be created",
        "containers.detail": "Keg detail",
        "containers.close_detail": "Close detail",
        "containers.col_event": "Event",
        "containers.col_note": "Note",
        "containers.col_when": "When",
        "containers.event_scan": "Scanned",
        "containers.event_status_changed": "Status changed",
        "containers.event_fill": "Filled",
        "containers.event_note": "Note added",
        "containers.retire": "Retire",
        "containers.retire_note": "Reason (optional)",
        "containers.action_error": "The action could not be completed",
        "containers.create_title": "Add kegs",
        "containers.prefix": "Serial prefix",
        "containers.count": "Count",
        "containers.create": "Add",
        "containers.package_types_empty": "Define a package type first",
        "connected_apps.title": "Connected apps",
        "connected_apps.remove": "Remove",
        "connected_apps.clear": "Remove all",
        "connected_apps.last_used": "Last used",
        "connected_apps.never_used": "Never used",
        "nav.scan": "Scan",
        "scan.title": "Scan",
        "scan.intro": "Scan a tank, lot or keg code, or type it.",
        "scan.code_label": "Code",
        "scan.code_placeholder": "Type or paste the code",
        "scan.resolve": "Open code",
        "scan.camera": "Scan with camera",
        "scan.camera_close": "Close camera",
        "scan.camera_unavailable": "Camera scanning is not available on this device. Type the code.",
        "scan.resolving": "Looking up the code",
        "scan.result_title": "Scanned record",
        "scan.kind_container": "Keg",
        "scan.kind_vessel": "Tank",
        "scan.kind_lot": "Lot",
        "scan.actions_title": "Actions",
        "scan.no_actions": "You have no actions for this record.",
        "scan.action_view": "View",
        "scan.action_change_status": "Change status",
        "scan.action_fill": "Fill",
        "scan.action_retire": "Retire",
        "scan.action_recall": "Recall",
        "scan.action_print_label": "Print label",
        "scan.detail_serial": "Serial no.",
        "scan.detail_status": "Status",
        "scan.detail_package": "Package type",
        "scan.detail_volume": "Volume",
        "scan.detail_code": "Code",
        "scan.detail_name": "Name",
        "scan.detail_capacity": "Capacity",
        "scan.detail_cleaning": "Cleaning status",
        "scan.detail_ingredient": "Ingredient",
        "scan.detail_quantity": "Quantity",
        "scan.detail_expires": "Expires",
        "scan.error_not_found": "This code was not found.",
        "scan.error_forbidden": "You have no permission for this, or the Production module is off.",
        "scan.error_generic": "The code could not be read. Try again.",
        "scan.batch_title": "Batch scan",
        "scan.batch_close": "Back to single scan",
        "scan.batch_add": "Add",
        "scan.batch_codes": "Scanned codes ({count})",
        "scan.batch_empty": "No codes yet. Scan or type the codes.",
        "scan.batch_remove": "Remove",
        "scan.batch_submit": "Apply to all",
        "scan.batch_clear": "Clear the list",
        "scan.batch_summary": "{changed} changed, {failed} failed",
        "scan.batch_result_ok": "Changed",
        "scan.batch_result_unchanged": "Already in this status",
        "scan.batch_error_not_found": "Not found",
        "scan.batch_error_not_a_container": "Not a keg",
        "scan.batch_error_container_retired": "Keg is retired",
        "scan.batch_error_other": "Could not be changed",
        "scan.new_status": "New status",
        "scan.note": "Note (optional)",
        "scan.cancel": "Cancel",
        "scan.retire_confirm": "Retire this keg?",
        "scan.action_done": "Saved",
        "scan.action_error": "The action could not be completed. Try again.",
        "scan.action_conflict": "The record changed in the meantime. Scan the code again.",
        "connected_apps.confirm_cancel": "Cancel",
        "connected_apps.confirm_clear_first": "Remove all connections?",
        "connected_apps.confirm_clear_second": "This cannot be undone. Remove all?",
        "connected_apps.confirm_continue": "Continue",
        "connected_apps.confirm_remove": "Remove",
        "connected_apps.confirm_remove_all": "Remove all",
        "connected_apps.confirm_revoke_title": "Remove this connection?",
        "connected_apps.empty_message": "Apps you connect with your account appear here.",
        "connected_apps.empty_title": "No connected apps",
        "connected_apps.error_clear": "Could not remove all connections. Try again.",
        "connected_apps.error_message": "Failed",
        "connected_apps.error_retry": "Try again.",
        "connected_apps.error_revoke": "Could not remove the app. Try again.",
        "connected_apps.error_title": "Could not load",
        "connected_apps.notice_title": "Notice",
        "boil_program.title": "Boil program",
        "boil_program.loading": "Loading the boil program",
        "boil_program.error": "The boil program could not be loaded",
        "boil_program.denied": "You cannot view the boil program",
        "boil_program.empty": "No boil additions",
        "boil_program.retry": "Try again",
        "boil_program.boil_time": "Boil time",
        "boil_program.boil_volume": "Boil volume",
        "boil_program.total_bitterness": "Total bitterness",
        "boil_program.ingredient": "Ingredient",
        "boil_program.amount": "Amount",
        "boil_program.alpha": "Alpha",
        "boil_program.use": "Use",
        "boil_program.time": "Time",
        "boil_program.temperature": "Temperature",
        "boil_program.minute_unit": "min",
        "boil_program.volume_unit": "L",
        "boil_program.mass_unit": "g",
        "boil_program.bitterness_unit": "IBU",
        "boil_program.temperature_unit": "°C",
        "boil_program.unknown": "Unknown",
        "boil_program.no_value": "Not available",
        "boil_program.usage_boil": "Boil",
        "boil_program.usage_dry_hop": "Dry hop",
        "boil_program.usage_mash": "Mash",
        "boil_program.usage_first_wort": "First wort",
        "boil_program.usage_whirlpool": "Whirlpool",
        "paper_transfer.title": "Paper transfer",
        "paper_transfer.loading": "Loading steps",
        "paper_transfer.error": "The steps could not be loaded",
        "paper_transfer.denied": "You cannot view the batch steps",
        "paper_transfer.empty": "No steps",
        "paper_transfer.retry": "Try again",
        "paper_transfer.step": "Step",
        "paper_transfer.planned": "Planned",
        "paper_transfer.started": "Started",
        "paper_transfer.ended": "Ended",
        "paper_transfer.status": "Status",
        "paper_transfer.save": "Save",
        "paper_transfer.read_only": "Read only",
        "paper_transfer.action_error": "The step could not be saved",
        "paper_transfer.stale": "The record changed. Reload the steps.",
        "paper_transfer.invalid_range": "The end cannot be before the start",
        "paper_transfer.unknown_status": "Unknown",
        "paper_transfer.status_pending": "Pending",
        "paper_transfer.status_running": "Running",
        "paper_transfer.status_done": "Done",
        "paper_transfer.status_skipped": "Skipped",
        "mash_profiles.title": "Mash",
        "mash_profiles.profiles": "Mash profiles",
        "mash_profiles.new_profile": "New profile",
        "mash_profiles.loading": "Loading mash profiles",
        "mash_profiles.empty": "No mash profiles",
        "mash_profiles.error": "The mash request failed",
        "mash_profiles.retry": "Try again",
        "mash_profiles.load_more": "Load more",
        "mash_profiles.name": "Name",
        "mash_profiles.notes": "Notes",
        "mash_profiles.biab": "Brew in a bag",
        "mash_profiles.grain_temperature": "Grain temperature",
        "mash_profiles.sparge_temperature": "Sparge temperature",
        "mash_profiles.target_ph": "Target pH",
        "mash_profiles.steps": "Steps",
        "mash_profiles.add_step": "Add step",
        "mash_profiles.remove_step": "Remove step",
        "mash_profiles.move_step_up": "Move step up",
        "mash_profiles.move_step_down": "Move step down",
        "mash_profiles.step_name": "Step name",
        "mash_profiles.kind": "Kind",
        "mash_profiles.kind_infusion": "Infusion",
        "mash_profiles.kind_decoction": "Decoction",
        "mash_profiles.kind_temperature": "Temperature",
        "mash_profiles.temperature": "Temperature",
        "mash_profiles.duration": "Duration",
        "mash_profiles.ramp": "Ramp",
        "mash_profiles.infusion_volume": "Infusion volume",
        "mash_profiles.infusion_temperature": "Infusion temperature",
        "mash_profiles.save": "Save",
        "mash_profiles.saving": "Saving",
        "mash_profiles.delete": "Delete",
        "mash_profiles.deleting": "Deleting",
        "mash_profiles.edit": "Edit",
        "mash_profiles.cancel": "Cancel",
        "mash_profiles.read_only": "Read only",
        "batch_deviations.title": "Batch deviations",
        "batch_deviations.loading": "Loading planned and actual amounts",
        "batch_deviations.empty": "No deviations",
        "batch_deviations.error": "The amounts could not be loaded",
        "batch_deviations.denied": "You cannot view the amounts",
        "batch_deviations.retry": "Try again",
        "batch_deviations.previous": "Previous",
        "batch_deviations.next": "Next",
        "batch_deviations.ingredient": "Ingredient",
        "batch_deviations.planned": "Planned",
        "batch_deviations.actual": "Actual",
        "batch_deviations.deviation": "Deviation",
        "batch_deviations.notes": "Notes",
        "batch_deviations.unknown": "Unknown",
        "batch_deviations.amount_unit": "kg",
        "batch_deviations.unspecified_amount_unit": "units",
        "batch_deviations.percent_unit": "%",
        "lot_traceability.title": "Lot traceability",
        "lot_traceability.lot": "Lot",
        "lot_traceability.loading": "Loading lot links",
        "lot_traceability.empty": "No containers belong to this lot",
        "lot_traceability.error": "The lot links could not be loaded",
        "lot_traceability.denied": "You cannot view lot traceability",
        "lot_traceability.retry": "Try again",
        "lot_traceability.previous": "Previous",
        "lot_traceability.next": "Next",
        "lot_traceability.serial": "Serial no.",
        "lot_traceability.package_type": "Package type",
        "lot_traceability.status": "Status",
        "lot_traceability.volume": "Volume",
        "lot_traceability.filled_at": "Filled at",
        "lot_traceability.note": "Note",
        "lot_traceability.unknown": "Unknown",
        "lot_traceability.volume_unit": "L",
        "how_calculated.title": "How calculated",
        "how_calculated.version": "Version {number}",
        "how_calculated.loading": "Loading the server result",
        "how_calculated.unavailable": "No calculation result",
        "how_calculated.error": "The calculation result could not be loaded",
        "how_calculated.denied": "You cannot view the calculation result",
        "how_calculated.retry": "Try again",
        "how_calculated.batch_volume": "Batch volume",
        "how_calculated.boil_time": "Boil time",
        "how_calculated.efficiency": "Efficiency",
        "how_calculated.server_result": "Server result",
        "how_calculated.source": "Source",
        "how_calculated.engine_version": "Calculation engine version",
        "how_calculated.result_og": "OG",
        "how_calculated.result_fg": "FG",
        "how_calculated.result_abv": "ABV",
        "how_calculated.result_ibu": "IBU",
        "how_calculated.result_color": "Colour",
        "how_calculated.result_honey": "Honey content",
        "how_calculated.result_cells": "Estimated cells",
        "how_calculated.volume_unit": "L",
        "how_calculated.time_unit": "min",
        "how_calculated.percent_unit": "%",
        "alternative_recipe.title": "New alternative drink",
        "alternative_recipe.description": "Create a server-validated mead, cider or seltzer draft.",
        "alternative_recipe.name": "Name",
        "alternative_recipe.kind": "Kind",
        "alternative_recipe.kind_mead": "Mead",
        "alternative_recipe.kind_cider": "Cider",
        "alternative_recipe.kind_seltzer": "Seltzer",
        "alternative_recipe.batch_volume": "Batch volume (L)",
        "alternative_recipe.target_gravity": "Target original gravity",
        "alternative_recipe.efficiency": "Efficiency (%)",
        "alternative_recipe.create": "Create recipe",
        "alternative_recipe.creating": "Creating",
        "alternative_recipe.invalid_form": "Enter a valid name and amounts.",
        "alternative_recipe.denied": "You cannot create recipes.",
        "alternative_recipe.read_only": "This workspace is read only.",
        "alternative_recipe.error": "The recipe could not be created.",
        "alternative_recipe.created": "Recipe created.",
        "shared_device.title": "Shared device user",
        "shared_device.select_member": "Select a user",
        "shared_device.pin": "Six-digit PIN",
        "shared_device.unlock": "Unlock",
        "shared_device.unlocking": "Unlocking",
        "shared_device.loading": "Loading users",
        "shared_device.empty": "No users for this device",
        "shared_device.load_error": "The users could not be loaded",
        "shared_device.retry": "Try again",
        "shared_device.invalid_pin": "Enter a valid user and six-digit PIN.",
        "shared_device.locked": "Too many attempts. Try again later.",
        "shared_device.denied": "You cannot switch users on this device.",
        "shared_device.error": "The user could not be switched.",
        "invitation.title": "Invite user",
        "invitation.email": "Email",
        "invitation.role": "Role",
        "invitation.scope": "Scope",
        "invitation.workspace_scope": "Workspace",
        "invitation.send": "Send invitation",
        "invitation.sending": "Sending",
        "invitation.pending_title": "Pending invitations",
        "invitation.no_invitations": "No pending invitations",
        "invitation.invitation": "{role} until {expires}",
        "invitation.revoke": "Revoke",
        "invitation.revoking": "Revoking",
        "invitation.loading": "Loading invitations",
        "invitation.empty_roles": "No role is available",
        "invitation.load_error": "The invitations could not be loaded",
        "invitation.retry": "Try again",
        "invitation.invalid_email": "Enter a valid email and role.",
        "invitation.denied": "You cannot manage users.",
        "invitation.step_up": "Verify your identity again.",
        "invitation.error": "The request failed.",
        "invitation.sent": "Invitation sent.",
        "invitation.sent_no_mail": "Invitation created, but mail was not sent.",
        "invitation.revoked": "Invitation revoked.",
        "invitation.read_only": "This workspace is read only.",
    ]

    // MARK: Gravite formülleri (formuller/01 §1.1-§1.3)

    public static func sgToPlato(_ sg: Double) -> Double {
        135.997 * pow(sg, 3) - 630.272 * pow(sg, 2) + 1111.14 * sg - 616.868
    }

    public static func platoToSg(_ p: Double) -> Double {
        1 + p / (258.6 - (p / 258.6) * 227.1)
    }

    public static func sgToBrix(_ sg: Double) -> Double {
        ((182.4601 * sg - 775.6821) * sg + 1262.7794) * sg - 669.5622
    }

    /// Paydadaki 258.2 BeerSmith'te böyledir.
    public static func brixToSg(_ bx: Double) -> Double {
        1 + bx / (258.6 - (bx / 258.2) * 227.1)
    }

    // MARK: Dönüşüm

    /// Birimdeki değeri büyüklüğün SI birimine çevirir.
    public static func toSi(_ unit: KatalogUnit, _ value: Double) -> Double {
        let u = units[unit]!
        switch u.nonlinear {
        case "plato": return platoToSg(value)
        case "brix": return brixToSg(value)
        default: return (value + u.pre) * u.mul / u.div + u.post
        }
    }

    /// SI değerini birime çevirir.
    public static func fromSi(_ unit: KatalogUnit, _ si: Double) -> Double {
        let u = units[unit]!
        switch u.nonlinear {
        case "plato": return sgToPlato(si)
        case "brix": return sgToBrix(si)
        default: return (si - u.post) * u.div / u.mul - u.pre
        }
    }

    /// Aynı büyüklükteki iki birim arasında çevirir; farklı büyüklükte nil döner.
    public static func convert(from: KatalogUnit, to: KatalogUnit, _ value: Double) -> Double? {
        guard units[from]!.quantity == units[to]!.quantity else { return nil }
        return fromSi(to, toSi(from, value))
    }

    // MARK: Doğrulama

    public static func limits(_ key: KatalogField, mode: KatalogMode? = nil) -> KatalogLimits {
        let f = fields[key]!
        let m: (min: Double?, max: Double?)?
        switch mode {
        case .home: m = f.homeLimits
        case .brewery: m = f.breweryLimits
        case nil: m = nil
        }
        return KatalogLimits(min: m?.min ?? f.min, max: m?.max ?? f.max)
    }

    /// SI değerini alanın sınırlarına göre denetler; geçerliyse nil.
    public static func validate(_ key: KatalogField, _ value: Double, mode: KatalogMode? = nil) -> KatalogFieldError? {
        guard value.isFinite else { return .invalidNumber }
        let l = limits(key, mode: mode)
        return value < l.min || value > l.max ? .outOfRange : nil
    }

    private static func plain(_ x: Double) -> String {
        String(format: "%.6g", x)
    }

    /// Hata kodunun kullanıcı metni. displayUnit verilirse sınırlar o birimde yazılır.
    public static func errorMessage(
        _ locale: KatalogLocale, _ key: KatalogField, _ code: KatalogFieldError,
        mode: KatalogMode? = nil, displayUnit: KatalogUnit? = nil
    ) -> String {
        let (errors, labels, symbols): ([String: String], [String: String], [String: String])
        switch locale {
        case .tr: (errors, labels, symbols) = (trErrors, trFieldLabels, trUnitSymbols)
        case .en: (errors, labels, symbols) = (enErrors, enFieldLabels, enUnitSymbols)
        }
        let l = limits(key, mode: mode)
        let unit = displayUnit ?? fields[key]!.unit
        let lo = fromSi(unit, l.min)
        let hi = fromSi(unit, l.max)
        return (errors[code.rawValue] ?? code.rawValue)
            .replacingOccurrences(of: "{label}", with: labels[key.rawValue] ?? key.rawValue)
            .replacingOccurrences(of: "{min}", with: plain(Swift.min(lo, hi)))
            .replacingOccurrences(of: "{max}", with: plain(Swift.max(lo, hi)))
            .replacingOccurrences(of: "{unit}", with: symbols[unit.rawValue] ?? unit.rawValue)
    }
}
