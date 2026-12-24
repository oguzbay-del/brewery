import Foundation

/// What a target adjustment changes (`AdjustTargetKind`: OG, IBU or colour).
typealias RecipeAdjustTarget = Components.Schemas.AdjustTargetKind

/// The answer of `recipe_version_adjust`. The server calculates every number; the app only
/// shows them and copies the proposed amounts into the draft.
struct RecipeAdjustment: Equatable, Sendable {
    /// `adjusted`, `unchanged`, `out_of_range`, `not_applicable` or `failed`.
    let status: String
    let reached: Bool
    let colorMinSRM: Double?
    let colorMaxSRM: Double?
    /// Proposed `amount_kg` of each line, in the order of the draft lines.
    let fermentableAmounts: [Double?]
    let hopAmounts: [Double?]
    let figures: [RecipeFigure]

    var canSave: Bool { status == "adjusted" }

    static func decode(_ data: Data) throws -> RecipeAdjustment {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let status = object["status"] as? String
        else {
            throw RecipeEditorServiceError.unreadableResponse
        }
        return RecipeAdjustment(
            status: status,
            reached: object["reached"] as? Bool ?? false,
            colorMinSRM: RecipeJSON.number(object["color_min_srm"]),
            colorMaxSRM: RecipeJSON.number(object["color_max_srm"]),
            fermentableAmounts: amounts(object["fermentables"]),
            hopAmounts: amounts(object["hops"]),
            figures: RecipeFigure.list(from: object["summary"] as? [String: Any] ?? [:])
        )
    }

    /// The draft lines with the proposed amount of the same position. All other values stay.
    func applied(to lines: [RecipeLineSection: [RecipeLine]]) -> [RecipeLineSection: [RecipeLine]] {
        var next = lines
        next[.fermentables] = Self.replacing(lines[.fermentables] ?? [], with: fermentableAmounts)
        next[.hops] = Self.replacing(lines[.hops] ?? [], with: hopAmounts)
        return next
    }

    private static func replacing(_ lines: [RecipeLine], with amounts: [Double?]) -> [RecipeLine] {
        lines.enumerated().map { index, line in
            var line = line
            if index < amounts.count, let amount = amounts[index] { line.amount = amount }
            return line
        }
    }

    private static func amounts(_ value: Any?) -> [Double?] {
        (value as? [[String: Any]] ?? []).map { RecipeJSON.number($0["amount_kg"]) }
    }
}
