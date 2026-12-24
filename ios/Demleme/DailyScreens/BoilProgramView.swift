import SwiftUI

/// One hop addition as the server sent it. No value is calculated on the client.
struct BoilHop: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    /// `boil`, `first_wort`, `whirlpool`, `mash` or `dry_hop`.
    let usage: String
    let timeMin: Double?
    let amountKg: Double?
    let alphaPct: Double?
    let temperatureC: Double?
}

struct BoilProgram: Equatable, Sendable {
    let boilTimeMin: Double?
    let boilVolumeL: Double?
    let ibu: Double?
    let hops: [BoilHop]

    /// The order of the groups on the screen.
    static let usages = ["first_wort", "boil", "whirlpool", "mash", "dry_hop"]

    /// The additions of one use, the longest time first. This orders rows only.
    func hops(for usage: String) -> [BoilHop] {
        hops.filter { $0.usage == usage }.sorted { ($0.timeMin ?? 0) > ($1.timeMin ?? 0) }
    }

    static func decode(_ data: Data) throws -> BoilProgram {
        let object = try PhoneLiveRead.object(data)
        let summary = object["calc_summary"] as? [String: Any]
        let lines = object["hops"] as? [[String: Any]] ?? []
        return BoilProgram(
            boilTimeMin: number(object["boil_time_min"]),
            boilVolumeL: number(object["boil_volume_l"]),
            ibu: number(summary?["ibu"]),
            hops: lines.enumerated().map { hop($0.element, index: $0.offset) }
        )
    }

    private static func hop(_ line: [String: Any], index: Int) -> BoilHop {
        let id = line["id"] as? String ?? "hop-\(index)"
        let usage = line["usage"] as? String ?? "boil"
        return BoilHop(
            id: id,
            name: line["name"] as? String ?? line["ingredient_id"] as? String ?? id,
            usage: usages.contains(usage) ? usage : "boil",
            timeMin: number(line["time_min"]),
            amountKg: number(line["amount_kg"]),
            alphaPct: number(line["alpha_pct"]),
            temperatureC: number(line["whirlpool_temp_c"])
        )
    }

    private static func number(_ value: Any?) -> Double? {
        (value as? NSNumber)?.doubleValue
    }
}

/// Which recipe version the program shows.
enum BoilProgramSource: Equatable, Sendable {
    /// The draft of the recipe, or the approved version when there is no draft.
    case recipe(String)
    case version(String)
}

/// `recipe_get` and `recipe_version_get`. A recipe without a version gives no program.
struct LiveBoilProgramService: Sendable {
    let api: APIClient
    let workspace: WorkspaceResolver

    func program(_ source: BoilProgramSource) async throws -> BoilProgram {
        let workspaceID = try await PhoneLiveRead.workspaceID(workspace)
        let versionID: String?
        switch source {
        case let .version(id):
            versionID = id
        case let .recipe(recipeID):
            let data = try await PhoneLiveRead.capture {
                let output = try await api.client.recipe_get(
                    .init(path: .init(workspace_id: workspaceID, id: recipeID))
                )
                guard case .ok = output else { throw APIError.unexpected(status: 0) }
            }
            let header = try RecipeHeader.decode(data)
            versionID = header.draftVersionID ?? header.approvedVersionID
        }
        guard let versionID else {
            return BoilProgram(boilTimeMin: nil, boilVolumeL: nil, ibu: nil, hops: [])
        }
        let data = try await PhoneLiveRead.capture {
            let output = try await api.client.recipe_version_get(
                .init(path: .init(workspace_id: workspaceID, id: versionID))
            )
            guard case .ok = output else { throw APIError.unexpected(status: 0) }
        }
        return try BoilProgram.decode(data)
    }
}

/// E03 (`pane-tl`): the boil and whirlpool additions of a recipe. Read only; the recipe editor
/// changes them.
struct BoilProgramView: View {
    let service: LiveBoilProgramService
    let source: BoilProgramSource

    @State private var load: DailyLoad<BoilProgram> = .loading

    init(service: LiveBoilProgramService, source: BoilProgramSource) {
        self.service = service
        self.source = source
    }

    var body: some View {
        DailyLoadView(load: load, retry: { Task { await reload() } }, content: { list($0) })
            .navigationTitle(UiText.text("boil_program.title"))
            .task(id: source) { await reload() }
            .accessibilityIdentifier("e03.screen")
    }

    private func reload() async {
        load = .loading
        do {
            load = .ready(try await service.program(source))
        } catch is CancellationError {
            return
        } catch {
            load = .failure(error)
        }
    }

    private func list(_ program: BoilProgram) -> some View {
        List {
            Section {
                figure("boil_program.boil_time", program.boilTimeMin, unit: "min")
                figure("boil_program.boil_volume", program.boilVolumeL, unit: "l")
                figure("boil_program.total_bitterness", program.ibu, unit: nil)
            }
            if program.hops.isEmpty {
                Text(UiText.text("boil_program.empty"))
                    .foregroundStyle(DemlemeColor.label2)
            }
            ForEach(BoilProgram.usages, id: \.self) { usage in
                let hops = program.hops(for: usage)
                if !hops.isEmpty {
                    Section(UiText.text("boil_program.usage_\(usage)")) {
                        ForEach(hops) { row($0) }
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
    }

    private func figure(_ titleKey: String, _ value: Double?, unit: String?) -> some View {
        LabeledContent(UiText.text(titleKey)) {
            Text(Self.text(value, unit: unit))
        }
    }

    private func row(_ hop: BoilHop) -> some View {
        VStack(alignment: .leading, spacing: DemlemeMetric.space1) {
            HStack(alignment: .firstTextBaseline) {
                Text(hop.name)
                    .font(.headline)
                Spacer(minLength: DemlemeMetric.space2)
                Text(Self.text(hop.timeMin, unit: "min"))
                    .monospacedDigit()
            }
            Text(Self.detail(hop))
                .font(.subheadline)
                .foregroundStyle(DemlemeColor.label2)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("e03.hop.\(hop.id)")
    }

    static func text(_ value: Double?, unit: String?, locale: KatalogLocale = .device) -> String {
        guard let value else { return UiText.text("boil_program.no_value", locale: locale) }
        guard let unit else { return UiText.number(value, locale: locale) }
        return UiText.quantity(value, unitCode: unit, locale: locale)
    }

    static func detail(_ hop: BoilHop, locale: KatalogLocale = .device) -> String {
        var parts: [String] = []
        if let amount = hop.amountKg {
            parts.append(UiText.quantity(amount, unitCode: "kg", locale: locale))
        }
        if let alpha = hop.alphaPct {
            let label = UiText.text("boil_program.alpha", locale: locale)
            parts.append("\(label) \(UiText.number(alpha, locale: locale))%")
        }
        if let temperature = hop.temperatureC {
            parts.append(UiText.quantity(temperature, unitCode: "c", locale: locale))
        }
        return parts.joined(separator: " · ")
    }
}
