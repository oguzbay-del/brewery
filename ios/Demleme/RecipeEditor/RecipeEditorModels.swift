import Foundation

/// The four ingredient sections of the recipe editor (E02 `pane-ed`). The raw values are the
/// `VersionInput` keys; the server owns every rule of a line.
enum RecipeLineSection: String, CaseIterable, Identifiable, Sendable {
    case fermentables
    case hops
    case yeasts
    case miscs

    var id: String { rawValue }

    /// Amount key of the line: `amount` for a misc, `amount_kg` for the other sections.
    var amountKey: String { self == .miscs ? "amount" : "amount_kg" }

    /// True when the line has `time_min` (hops and miscs).
    var hasTime: Bool { self == .hops || self == .miscs }

    /// True when the server needs an amount on each line (all sections but yeasts).
    var requiresAmount: Bool { self != .yeasts }

    /// `kind` filter of `ingredient_list` for the library picker.
    var ingredientKind: String {
        switch self {
        case .fermentables: "fermentable"
        case .hops: "hop"
        case .yeasts: "yeast"
        case .miscs: "misc"
        }
    }

    var titleKey: String { "recipe_reader.\(rawValue)" }
}

/// One ingredient line of a version.
///
/// `raw` keeps every field the server sent, so a save sends them back unchanged. The editor only
/// changes the name, the amount and the time; all other values stay as the server wrote them.
struct RecipeLine: Identifiable, Equatable, Sendable {
    /// Local identity. A server line uses its id; a new line uses a new UUID.
    let id: String
    /// The server line id, or `nil` for a line that is not saved yet.
    let serverID: String?
    var name: String
    var amount: Double?
    var timeMin: Double?
    var ingredientID: String?
    /// The line object as the server sent it (JSON), or an empty object for a new line.
    let raw: Data
    /// Share of a fermentable line in the grain bill, percent. `nil` when the server sends no share.
    var sharePct: Double? = nil

    /// A new line from the ingredient library. The server copies the other properties from it.
    static func new(name: String, ingredientID: String?, amount: Double?, timeMin: Double?) -> RecipeLine {
        RecipeLine(
            id: UUID().uuidString.lowercased(),
            serverID: nil,
            name: name,
            amount: amount,
            timeMin: timeMin,
            ingredientID: ingredientID,
            raw: Data("{}".utf8)
        )
    }

    /// The line object for `recipe_version_update`: the server fields with the edited values on top.
    func payload(for section: RecipeLineSection) -> [String: Any] {
        var object = (try? JSONSerialization.jsonObject(with: raw)) as? [String: Any] ?? [:]
        object["id"] = serverID ?? NSNull()
        object["name"] = name.isEmpty ? NSNull() : name
        object["ingredient_id"] = ingredientID ?? NSNull()
        if let amount {
            object[section.amountKey] = amount
        } else if section.requiresAmount {
            object[section.amountKey] = 0
        } else {
            object[section.amountKey] = NSNull()
        }
        if section.hasTime {
            object["time_min"] = timeMin ?? NSNull()
        }
        return object
    }
}

extension RecipeLine {
    /// Reads one server line. A line that is not an object gives `nil`.
    init?(object: [String: Any], section: RecipeLineSection) {
        guard let raw = try? JSONSerialization.data(withJSONObject: object, options: [.sortedKeys]) else {
            return nil
        }
        let serverID = object["id"] as? String
        self.init(
            id: serverID ?? UUID().uuidString.lowercased(),
            serverID: serverID,
            name: object["name"] as? String ?? "",
            amount: RecipeJSON.number(object[section.amountKey]),
            timeMin: section.hasTime ? RecipeJSON.number(object["time_min"]) : nil,
            ingredientID: object["ingredient_id"] as? String,
            raw: raw
        )
    }
}

/// One figure of the server calculation (`recipe_version_calculate` or `calc_summary`).
struct RecipeFigure: Identifiable, Equatable, Sendable {
    let id: String
    let labelKey: String
    let value: Double
    let fractionDigits: Int

    /// Display text only. The server calculated the value.
    func text(locale: KatalogLocale = .device) -> String {
        value.formatted(
            .number
                .precision(.fractionLength(fractionDigits))
                .locale(Locale(identifier: locale.rawValue))
        )
    }

    /// The figures the editor shows, in this order. Missing keys are skipped.
    static func list(from summary: [String: Any]) -> [RecipeFigure] {
        let shown = [
            RecipeFigure(id: "og_sg", labelKey: "recipe_reader.original_gravity", value: 0, fractionDigits: 3),
            RecipeFigure(id: "fg_sg", labelKey: "recipe_reader.final_gravity", value: 0, fractionDigits: 3),
            RecipeFigure(id: "ibu", labelKey: "recipe_reader.bitterness", value: 0, fractionDigits: 0),
            RecipeFigure(id: "color_srm", labelKey: "recipe_reader.color", value: 0, fractionDigits: 1),
            RecipeFigure(id: "abv_pct", labelKey: "recipe_reader.alcohol", value: 0, fractionDigits: 1),
        ]
        return shown.compactMap { figure in
            RecipeJSON.number(summary[figure.id]).map {
                RecipeFigure(id: figure.id, labelKey: figure.labelKey, value: $0, fractionDigits: figure.fractionDigits)
            }
        }
    }
}

/// The server calculation of a version: the figures and the share of each fermentable line.
struct RecipeCalculation: Equatable, Sendable {
    /// The figures the editor shows, in this order. Missing keys are skipped.
    let figures: [RecipeFigure]
    /// Share of each fermentable line in the grain bill, by line id. A missing field gives no shares.
    let fermentableShares: [String: Double]

    init(figures: [RecipeFigure], fermentableShares: [String: Double]) {
        self.figures = figures
        self.fermentableShares = fermentableShares
    }

    /// Reads a calculation summary (`recipe_version_calculate` or the stored `calc_summary`).
    init(summary: [String: Any]) {
        self.figures = RecipeFigure.list(from: summary)
        self.fermentableShares = Self.shares(from: summary["fermentable_shares"])
    }

    /// Reads `fermentable_shares`: objects with `line_id` and `share_pct`.
    static func shares(from value: Any?) -> [String: Double] {
        guard let rows = value as? [[String: Any]] else { return [:] }
        var shares: [String: Double] = [:]
        for row in rows {
            guard let lineID = row["line_id"] as? String,
                  let share = RecipeJSON.number(row["share_pct"])
            else { continue }
            shares[lineID] = share
        }
        return shares
    }
}

/// One recipe version as the editor needs it.
struct RecipeVersionDocument: Equatable, Sendable {
    let id: String
    let recipeID: String
    let number: Int?
    let status: String
    let kind: String?
    let batchVolumeL: Double?
    let efficiencyPct: Double?
    /// `ETag` of the version. A write sends it as `If-Match`.
    let etag: String
    let lines: [RecipeLineSection: [RecipeLine]]
    /// `calc_summary` of a published version. A draft has none.
    let storedFigures: [RecipeFigure]
    /// Share of each fermentable line in the grain bill, by line id. Empty when the field is missing.
    var fermentableShares: [String: Double] = [:]
    /// `style_id` of the version, if a style is set.
    var styleID: String?

    var isDraft: Bool { status == "draft" }

    /// Reads `recipe_version_get`, `recipe_version_update` or `recipe_version_publish` JSON.
    static func decode(_ data: Data, etag: String?) throws -> RecipeVersionDocument {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let id = object["id"] as? String
        else {
            throw RecipeEditorServiceError.unreadableResponse
        }
        let calculation = RecipeCalculation(summary: object["calc_summary"] as? [String: Any] ?? [:])
        var lines: [RecipeLineSection: [RecipeLine]] = [:]
        for section in RecipeLineSection.allCases {
            let rows = object[section.rawValue] as? [[String: Any]] ?? []
            lines[section] = rows.compactMap { row in
                guard var line = RecipeLine(object: row, section: section) else { return nil }
                if section == .fermentables {
                    line.sharePct = calculation.fermentableShares[line.id]
                }
                return line
            }
        }
        let version = RecipeJSON.number(object["version"]).map { Int($0) }
        return RecipeVersionDocument(
            id: id,
            recipeID: object["recipe_id"] as? String ?? "",
            number: RecipeJSON.number(object["number"]).map { Int($0) },
            status: object["status"] as? String ?? "",
            kind: object["kind"] as? String,
            batchVolumeL: RecipeJSON.number(object["batch_volume_l"]),
            efficiencyPct: RecipeJSON.number(object["efficiency_pct"]),
            etag: etag ?? version.map { "\"\($0)\"" } ?? "*",
            lines: lines,
            storedFigures: calculation.figures,
            fermentableShares: calculation.fermentableShares,
            styleID: object["style_id"] as? String
        )
    }
}

/// The recipe record fields the editor needs (`recipe_get`).
struct RecipeHeader: Equatable, Sendable {
    let id: String
    let name: String
    let draftVersionID: String?
    let approvedVersionID: String?
    let isLocked: Bool

    static func decode(_ data: Data) throws -> RecipeHeader {
        guard let object = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let id = object["id"] as? String
        else {
            throw RecipeEditorServiceError.unreadableResponse
        }
        return RecipeHeader(
            id: id,
            name: object["name"] as? String ?? "",
            draftVersionID: object["draft_version_id"] as? String,
            approvedVersionID: object["approved_version_id"] as? String,
            isLocked: object["is_locked"] as? Bool ?? false
        )
    }
}

/// One library ingredient for the line picker (`ingredient_list`).
struct RecipeIngredientOption: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
}

/// Who may do what in the editor. The same rules as the server (`sunucu/crates/api/src/recipes.rs`);
/// the server still checks each request.
struct RecipeEditorAccess: Equatable, Sendable {
    let canEdit: Bool
    let canPublish: Bool
    /// `cost.view`: the cost line shows.
    var canViewCost = false

    static let none = RecipeEditorAccess(canEdit: false, canPublish: false)

    /// `recipe.edit` changes a draft. A publish needs `recipe.edit` in Home mode and
    /// `recipe.approve` in Business mode.
    static func from(_ context: WorkspaceContext?) -> RecipeEditorAccess {
        guard let context else { return .none }
        let publishPermission = context.mode == "business" ? "recipe.approve" : "recipe.edit"
        return RecipeEditorAccess(
            canEdit: context.permissions.contains("recipe.edit"),
            canPublish: context.permissions.contains(publishPermission),
            canViewCost: context.permissions.contains("cost.view")
        )
    }
}

enum RecipeJSON {
    /// A JSON number as `Double`. Booleans are not numbers here.
    static func number(_ value: Any?) -> Double? {
        guard let number = value as? NSNumber, CFGetTypeID(number) != CFBooleanGetTypeID() else { return nil }
        return number.doubleValue
    }
}
