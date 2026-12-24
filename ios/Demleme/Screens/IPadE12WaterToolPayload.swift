import Foundation
import OpenAPIRuntime

/// The request bodies and answers of the two water tools. The contract gives them as free
/// objects, so this file holds the server field names. No value is calculated here.
extension LiveIPadE12WaterMashService {
    static func calculateBody(_ request: IPadE12WaterCalcRequest) throws -> OpenAPIObjectContainer {
        var body = toolBody(request.source, mashWaterL: request.mashWaterL, spargeL: request.spargeL)
        let salts: [[String: any Sendable]] = request.salts.map { salt in
            ["salt": salt.id, "amount_g": salt.value, "usage": "mash"]
        }
        body["salts"] = salts
        return try OpenAPIObjectContainer(unvalidatedValue: body)
    }

    static func matchBody(_ request: IPadE12ProfileMatchRequest) throws -> OpenAPIObjectContainer {
        var body = toolBody(request.source, mashWaterL: request.mashWaterL, spargeL: request.spargeL)
        body["target"] = ionObject(request.target.ions)
        let excluded: [String] = request.excludesChalk ? [IPadE12Salt.chalk.rawValue] : []
        body["excluded"] = excluded
        body["combine_salts"] = false
        return try OpenAPIObjectContainer(unvalidatedValue: body)
    }

    /// The fields that both tools take. One source water: its amount is the mash water, and the
    /// server uses the amount only to mix more than one water.
    private static func toolBody(
        _ source: IPadE12WaterProfile,
        mashWaterL: Double,
        spargeL: Double
    ) -> [String: (any Sendable)?] {
        var water: [String: any Sendable] = ["amount_l": mashWaterL, "ions": ionObject(source.ions)]
        if let ph = source.phValue { water["ph"] = ph }
        let volumes: [String: any Sendable] = ["mash_water_l": mashWaterL, "sparge_l": spargeL]
        let waters: [[String: any Sendable]] = [water]
        return ["kind": "all_grain", "waters": waters, "volumes": volumes]
    }

    private static func ionObject(_ ions: [IPadE12ProfileValue]) -> [String: any Sendable] {
        var object: [String: any Sendable] = [:]
        for value in ions {
            if let ion = IPadE12Ion(rawValue: value.id) { object[ion.toolField] = value.value }
        }
        return object
    }

    static func patch(_ ions: [IPadE12ProfileValue]) -> Components.Schemas.WaterProfilePatch {
        let values = Dictionary(ions.map { ($0.id, $0.value) }, uniquingKeysWith: { _, last in last })
        func value(_ ion: IPadE12Ion) -> Double? { values[ion.rawValue] }
        return Components.Schemas.WaterProfilePatch(
            bicarbonate_mg_l: value(.bicarbonate),
            calcium_mg_l: value(.calcium),
            chloride_mg_l: value(.chloride),
            magnesium_mg_l: value(.magnesium),
            sodium_mg_l: value(.sodium),
            sulfate_mg_l: value(.sulfate)
        )
    }

    static func decodeCalculation(_ data: Data) throws -> IPadE12WaterCalcResult {
        let answer = try answerObject(data)
        let stats = answer["mash_stats"] as? [String: Any] ?? [:]
        let statKeys = ["residual_alkalinity_ppm", "sulfate_chloride_ratio", "alkalinity_ppm", "hardness_ppm"]
        return IPadE12WaterCalcResult(
            waterPh: (answer["water_ph"] as? NSNumber)?.doubleValue,
            mash: ionValues(answer["mash"]),
            stats: statKeys.compactMap { key in
                (stats[key] as? NSNumber).map { IPadE12ProfileValue(id: key, value: $0.doubleValue) }
            },
            warnings: answer["warnings"] as? [String] ?? []
        )
    }

    static func decodeMatch(_ data: Data) throws -> IPadE12ProfileMatchResult {
        let answer = try answerObject(data)
        return IPadE12ProfileMatchResult(
            mash: try saltValues(answer["mash"]),
            sparge: try saltValues(answer["sparge"]),
            bestFit: ionValues(answer["best_fit"])
        )
    }

    private static func answerObject(_ data: Data) throws -> [String: Any] {
        guard let answer = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw IPadE12WaterMashServiceError.unreadableResponse
        }
        return answer
    }

    private static func ionValues(_ value: Any?) -> [IPadE12ProfileValue] {
        guard let object = value as? [String: Any] else { return [] }
        return IPadE12Ion.allCases.compactMap { ion in
            (object[ion.toolField] as? NSNumber).map {
                IPadE12ProfileValue(id: ion.rawValue, value: $0.doubleValue)
            }
        }
    }

    /// A salt that the app does not know refuses the whole answer: without it, the shown
    /// amounts would be wrong.
    private static func saltValues(_ value: Any?) throws -> [IPadE12ProfileValue] {
        try (value as? [[String: Any]] ?? []).map { entry in
            guard let code = entry["salt"] as? String, IPadE12Salt(rawValue: code) != nil,
                  let grams = entry["amount_g"] as? NSNumber
            else { throw IPadE12WaterMashServiceError.unreadableResponse }
            return IPadE12ProfileValue(id: code, value: grams.doubleValue)
        }
    }
}
