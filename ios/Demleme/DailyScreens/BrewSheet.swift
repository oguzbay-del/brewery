import Foundation

/// The texts and values of the paper brew sheet (E05, `pane-pp`). Every figure comes from the
/// server; the app only formats it.
struct BrewSheetContent: Equatable, Sendable {
    struct Fact: Equatable, Sendable {
        let label: String
        /// Nil draws an empty line that the brewer fills with a pen.
        let value: String?
    }

    /// One line of the table. A row without a number is an addition of the step above it.
    struct Row: Equatable, Sendable {
        let number: Int?
        let name: String
        let plan: String
    }

    let title: String
    let facts: [Fact]
    let rows: [Row]
    let measures: [String]
    let footer: [String]
    /// `gristora://paper/<batch-id>`, the text of the QR code.
    let link: String
}

/// The answers of `batch_get`, `batchstep_list`, `batch_summary` and `recipe_version_get`.
struct BrewSheetSource {
    let batch: [String: Any]
    let steps: [BrewDayStep]
    let summary: [String: Any]
    let version: [String: Any]
}

struct BrewSheetBuilder {
    let source: BrewSheetSource
    var locale: KatalogLocale = .device

    /// These stages come after brew day; the paper transfer keeps their numbers.
    private static let afterBrewDay = ["ferment", "package"]
    private static let boilUsages = ["first_wort", "boil", "whirlpool"]
    /// The server keeps the amount of these hop forms in liters.
    private static let hopExtracts = ["co2_extract", "isomerized_extract"]
    /// Text of a water addition agent. An agent that is not here shows its server name.
    private static let waterAgents = [
        "gypsum": "e12.salt.gypsum",
        "calcium_chloride": "e12.salt.calcium_chloride",
        "epsom_salt": "e12.salt.epsom",
        "table_salt": "e12.salt.table_salt",
        "baking_soda": "e12.salt.baking_soda",
        "chalk": "e12.salt.chalk",
        "magnesium_chloride": "e12.salt.magnesium_chloride",
        "slaked_lime": "e12.salt.pickling_lime",
        "lactic_acid": "brew_sheet.lactic_acid",
        "phosphoric_acid": "brew_sheet.phosphoric_acid",
    ]

    func content(batchID: String, preparedAt: Date) -> BrewSheetContent {
        let name = source.batch["name"] as? String ?? ""
        let code = source.batch["code"] as? String ?? ""
        return BrewSheetContent(
            title: "\(name) · \(code)",
            facts: facts,
            rows: rows,
            measures: measures,
            footer: footer(preparedAt: preparedAt),
            link: DeepLink.paper(batchID: batchID).url
        )
    }

    private func text(_ key: String, _ values: [String: String] = [:]) -> String {
        UiText.text("brew_sheet.\(key)", values, locale: locale)
    }

    private static func object(_ value: Any?) -> [String: Any] { value as? [String: Any] ?? [:] }

    private static func lines(_ value: Any?) -> [[String: Any]] { value as? [[String: Any]] ?? [] }

    private static func double(_ value: Any?) -> Double? { (value as? NSNumber)?.doubleValue }

    private static func number(_ value: Any?, digits: Int = 1) -> String? {
        double(value)?.formatted(.number.precision(.fractionLength(0...digits)))
    }

    private static func gravity(_ value: Any?) -> String? {
        double(value)?.formatted(.number.precision(.fractionLength(3)))
    }

    private static func measure(_ value: Any?, _ unit: String, digits: Int = 1) -> String? {
        number(value, digits: digits).map { "\($0) \(unit)" }
    }

    /// Display unit only: the API has kilograms or liters, the sheet shows grams or milliliters.
    private static func thousandth(_ value: Any?) -> NSNumber? {
        double(value).map { NSNumber(value: $0 * 1000) }
    }

    private static func joined(_ parts: [String?]) -> String {
        parts.compactMap(\.self).filter { !$0.isEmpty }.joined(separator: " · ")
    }

    private var calculated: [String: Any] { Self.object(source.version["calc_summary"]) }

    private var water: [String: Any] { Self.object(calculated["water"]) }

    private var volume: String? {
        let litres = Self.double(source.batch["target_volume_l"]) ?? Self.double(source.version["batch_volume_l"])
        return Self.number(litres.map { NSNumber(value: $0) })
    }

    private var facts: [BrewSheetContent.Fact] {
        let plan = Self.object(source.summary["plan"])
        let equipment = Self.object(source.version["equipment_snapshot"])["name"] as? String
        let day = (source.batch["planned_date"] as? String).flatMap(Self.day)
        let values: [(String, String?)] = [
            ("brew_date", day),
            ("equipment", equipment),
            ("target_volume", volume.map { "\($0) L" }),
            ("og", Self.gravity(plan["og_sg"])),
            ("ibu", Self.number(plan["ibu"], digits: 0)),
            ("operator", nil),
        ]
        return values.map { BrewSheetContent.Fact(label: text($0.0), value: $0.1) }
    }

    /// A `YYYY-MM-DD` day, shown without a change of time zone.
    private static func day(_ value: String) -> String? {
        guard let date = ISO8601DateFormatter().date(from: "\(value)T00:00:00Z") else { return nil }
        var style = Date.FormatStyle(date: .abbreviated, time: .omitted)
        style.timeZone = .gmt
        return date.formatted(style)
    }

    private var rows: [BrewSheetContent.Row] {
        let steps = source.steps.sorted { $0.position < $1.position }
        let mashIDs = steps.filter { $0.kind == "mash_step" }.map(\.id)
        return steps
            .filter { !Self.afterBrewDay.contains($0.kind) }
            .flatMap { step -> [BrewSheetContent.Row] in
                let mashIndex = mashIDs.firstIndex(of: step.id)
                let row = BrewSheetContent.Row(
                    number: step.position + 1,
                    name: stepName(step),
                    plan: plan(step, mashIndex: mashIndex)
                )
                return [row] + below(step, mashIndex: mashIndex, mashCount: mashIDs.count)
            }
    }

    /// The names that the server writes get the interface language; other names stay.
    private func stepName(_ step: BrewDayStep) -> String {
        let serverNames = [
            "prepare": "Prepare equipment", "boil": "Boil",
            "cool": "Cool and transfer", "pitch": "Pitch yeast",
        ]
        if step.name == serverNames[step.kind] { return text("kind_\(step.kind)") }
        if step.kind == "mash_step",
           let match = step.name.wholeMatch(of: #/Mash step (\d+): (-?\d+(?:\.\d+)?) C/#) {
            let temperature = Self.number(Double(match.2).map { NSNumber(value: $0) }) ?? String(match.2)
            return text("kind_mash_step", ["number": String(match.1), "temperature": temperature])
        }
        return step.name
    }

    private func plan(_ step: BrewDayStep, mashIndex: Int?) -> String {
        switch step.kind {
        case "prepare":
            return Self.joined([
                Self.measure(water["mash_water_l"], "L"), Self.measure(water["strike_c"], "°C"),
            ])
        case "mash_step":
            let mash = Self.lines(Self.object(source.version["mash_snapshot"])["steps"])
            guard let mashIndex, mash.indices.contains(mashIndex) else { return "" }
            return minutes(mash[mashIndex]["time_min"]) ?? ""
        case "boil":
            return minutes(source.version["boil_time_min"]) ?? ""
        case "pitch":
            return Self.joined(Self.lines(source.version["yeasts"]).map { yeast in
                let packs = Self.number(yeast["packs"]).map { text("packs", ["value": $0]) }
                return Self.joined([yeast["name"] as? String, packs])
            })
        default:
            return ""
        }
    }

    private func minutes(_ value: Any?) -> String? {
        Self.number(value).map { text("minutes", ["value": $0]) }
    }

    private func below(_ step: BrewDayStep, mashIndex: Int?, mashCount: Int) -> [BrewSheetContent.Row] {
        if step.kind == "boil" { return waterRows("boil") + additions(Self.boilUsages) }
        // No mash step (an extract recipe): the additions go below the preparation.
        if step.kind == "prepare", mashCount == 0 { return stage("mash") + stage("sparge") }
        guard let mashIndex else { return [] }
        var result = mashIndex == 0 ? stage("mash") : []
        guard mashIndex == mashCount - 1 else { return result }
        if let sparge = Self.double(water["sparge_l"]), sparge > 0 {
            let plan = Self.measure(water["sparge_l"], "L") ?? ""
            result.append(.init(number: nil, name: text("sparge"), plan: plan))
        }
        return result + stage("sparge")
    }

    private func stage(_ name: String) -> [BrewSheetContent.Row] {
        waterRows(name) + additions([name])
    }

    /// The salts and acids of one stage: `mash`, `sparge` or `boil`.
    private func waterRows(_ stage: String) -> [BrewSheetContent.Row] {
        Self.lines(source.version["water_additions"])
            .filter { ($0["stage"] as? String ?? "mash") == stage }
            .map { line in
                let agent = line["agent"] as? String ?? ""
                let name = Self.waterAgents[agent].map { UiText.text($0, locale: locale) }
                return .init(
                    number: nil,
                    name: name ?? agent.replacingOccurrences(of: "_", with: " "),
                    plan: Self.joined([
                        // Salts are small: two decimals.
                        Self.measure(Self.thousandth(line["amount_kg"]), "g", digits: 2),
                        Self.measure(line["concentration_pct"], "%"),
                    ])
                )
            }
    }

    /// Hops, then other additions: first wort first, then by time before the end of the boil.
    private func additions(_ usages: [String]) -> [BrewSheetContent.Row] {
        func ordered(_ key: String) -> [[String: Any]] {
            func order(_ line: [String: Any]) -> Int? { usages.firstIndex(of: line["usage"] as? String ?? "boil") }
            return Self.lines(source.version[key])
                .filter { order($0) != nil }
                .sorted { left, right in
                    let first = order(left) ?? 0
                    let second = order(right) ?? 0
                    if first != second { return first < second }
                    return Self.double(left["time_min"]) ?? 0 > Self.double(right["time_min"]) ?? 0
                }
        }
        return ordered("hops").map(hopRow) + ordered("miscs").map(miscRow)
    }

    private func hopRow(_ hop: [String: Any]) -> BrewSheetContent.Row {
        let isExtract = Self.hopExtracts.contains(hop["form"] as? String ?? "")
        let amount = Self.measure(Self.thousandth(hop["amount_kg"]), isExtract ? "mL" : "g")
        return .init(
            number: nil,
            name: hop["name"] as? String ?? text("addition"),
            plan: Self.joined([
                amount, Self.measure(hop["whirlpool_temp_c"], "°C"), minutes(hop["time_min"]),
            ])
        )
    }

    private func miscRow(_ misc: [String: Any]) -> BrewSheetContent.Row {
        let isLiquid = misc["is_liquid"] as? Bool ?? false
        let amount = isLiquid
            ? Self.measure(misc["amount"], "L") : Self.measure(Self.thousandth(misc["amount"]), "g")
        return .init(
            number: nil,
            name: misc["name"] as? String ?? text("addition"),
            plan: Self.joined([
                amount, minutes(misc["time_min"]),
            ])
        )
    }

    private var measures: [String] {
        let plan = Self.object(source.summary["plan"])
        let target = Self.object(source.version["water_snapshot"])["target_ph"]
        let preBoil = Self.measure(water["preboil_l"], "L") ?? Self.measure(source.version["boil_volume_l"], "L")
        let values: [(String, String?)] = [
            ("mash_ph", Self.number(target, digits: 2)),
            ("pre_boil_volume", preBoil),
            ("pre_boil_sg", Self.gravity(calculated["pre_boil_sg"])),
            ("measured_og", Self.gravity(plan["og_sg"])),
            ("fermentor_volume", volume.map { "\($0) L" }),
        ]
        return values.map { key, value in
            Self.joined([text(key), value.map { text("target", ["value": $0]) }])
        }
    }

    private func footer(preparedAt: Date) -> [String] {
        let number = Self.number(source.version["number"], digits: 0) ?? ""
        var result = ["\(text("version", ["number": number])) · \(text("blank_hint"))"]
        if let recipeVolume = Self.number(source.version["batch_volume_l"]), recipeVolume != volume {
            result.append(text("recipe_amounts", ["volume": recipeVolume]))
        }
        result.append(text("printed", ["date": PhoneLiveRead.dateTime(preparedAt)]))
        return result
    }
}

/// Reads the four answers of one brew sheet.
struct LiveBrewSheetService: Sendable {
    let api: APIClient
    let workspace: WorkspaceResolver

    func content(batchID: String, preparedAt: Date = Date()) async throws -> BrewSheetContent {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let batch = try await batch(batchID, workspaceID: workspaceID)
        guard let versionID = batch["recipe_version_id"] as? String else {
            throw PhoneLiveAdapterError.unreadableResponse
        }
        let steps = try await LivePaperTransferService(api: api, workspace: workspace).steps(batchID: batchID)
        let source = BrewSheetSource(
            batch: batch,
            steps: steps,
            summary: try await summary(batchID, workspaceID: workspaceID),
            version: try await version(versionID, workspaceID: workspaceID)
        )
        return BrewSheetBuilder(source: source).content(batchID: batchID, preparedAt: preparedAt)
    }

    private func batch(_ id: String, workspaceID: String) async throws -> [String: Any] {
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.batch_get(.init(path: .init(workspace_id: workspaceID, id: id)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try PhoneLiveRead.object(data)
    }

    private func summary(_ id: String, workspaceID: String) async throws -> [String: Any] {
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.batch_summary(.init(path: .init(workspace_id: workspaceID, id: id)))
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try PhoneLiveRead.object(data)
    }

    private func version(_ id: String, workspaceID: String) async throws -> [String: Any] {
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.recipe_version_get(
                .init(path: .init(workspace_id: workspaceID, id: id))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try PhoneLiveRead.object(data)
    }
}
