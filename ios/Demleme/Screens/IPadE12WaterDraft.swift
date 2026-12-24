import Foundation

/// The typed inputs of the water tool. The texts stay as the user typed them, so a failed save
/// or calculation loses nothing.
struct IPadE12WaterDraft: Equatable, Sendable {
    var sourceID = ""
    var targetID = ""
    var mashWater = ""
    var sparge = ""
    var excludesChalk = true
    var ions: [IPadE12Ion: String] = [:]
    var salts: [IPadE12Salt: String] = [:]

    /// Takes the first source and target profile when the draft has none.
    mutating func seed(from profiles: [IPadE12WaterProfile]) {
        if !profiles.contains(where: { $0.id == sourceID }),
           let first = profiles.first(where: { $0.kind != "target" }) ?? profiles.first {
            select(first)
        }
        if !profiles.contains(where: { $0.id == targetID }) {
            targetID = profiles.first { $0.kind == "target" }?.id ?? ""
        }
    }

    /// Selects a source profile and shows its stored ions.
    mutating func select(_ profile: IPadE12WaterProfile) {
        sourceID = profile.id
        ions = [:]
        for value in profile.ions {
            if let ion = IPadE12Ion(rawValue: value.id) { ions[ion] = Self.text(value.value) }
        }
    }

    /// Puts the salt amounts of a match in the salt fields.
    mutating func apply(_ match: IPadE12ProfileMatchResult) {
        salts = [:]
        for value in match.mash {
            if let salt = IPadE12Salt(rawValue: value.id) { salts[salt] = Self.text(value.value) }
        }
    }

    /// The typed ions. `nil` when a filled field is not a number.
    func ionValues(locale: Locale = .current) -> [IPadE12ProfileValue]? {
        Self.values(IPadE12Ion.allCases.map { ($0.rawValue, ions[$0] ?? "") }, locale: locale)
    }

    func calculation(
        _ profiles: [IPadE12WaterProfile],
        locale: Locale = .current
    ) -> IPadE12WaterCalcRequest? {
        guard let source = sourceProfile(profiles, locale: locale), let volumes = typedVolumes(locale: locale),
              let amounts = Self.values(
                  IPadE12Salt.allCases.map { ($0.rawValue, salts[$0] ?? "") },
                  locale: locale
              )
        else { return nil }
        return IPadE12WaterCalcRequest(
            source: source,
            mashWaterL: volumes.mash,
            spargeL: volumes.sparge,
            salts: amounts.filter { $0.value > 0 }
        )
    }

    func matchRequest(
        _ profiles: [IPadE12WaterProfile],
        locale: Locale = .current
    ) -> IPadE12ProfileMatchRequest? {
        guard let source = sourceProfile(profiles, locale: locale), let volumes = typedVolumes(locale: locale),
              let target = profiles.first(where: { $0.id == targetID })
        else { return nil }
        return IPadE12ProfileMatchRequest(
            source: source,
            target: target,
            mashWaterL: volumes.mash,
            spargeL: volumes.sparge,
            excludesChalk: excludesChalk
        )
    }

    /// The selected source profile with the typed ions. All six ions are necessary.
    private func sourceProfile(_ profiles: [IPadE12WaterProfile], locale: Locale) -> IPadE12WaterProfile? {
        guard var profile = profiles.first(where: { $0.id == sourceID }),
              let values = ionValues(locale: locale), values.count == IPadE12Ion.allCases.count
        else { return nil }
        profile.ions = values
        return profile
    }

    /// The mash water must be above zero. An empty sparge field is zero.
    private func typedVolumes(locale: Locale) -> (mash: Double, sparge: Double)? {
        guard let mash = DailyInput.positiveNumber(mashWater, locale: locale) else { return nil }
        if sparge.trimmingCharacters(in: .whitespaces).isEmpty { return (mash, 0) }
        guard let spargeL = DailyInput.amount(sparge, locale: locale), spargeL >= 0 else { return nil }
        return (mash, spargeL)
    }

    /// Empty fields are left out. A filled field that is not a number of zero or more fails.
    private static func values(_ fields: [(String, String)], locale: Locale) -> [IPadE12ProfileValue]? {
        var result: [IPadE12ProfileValue] = []
        for (id, text) in fields where !text.trimmingCharacters(in: .whitespaces).isEmpty {
            guard let value = DailyInput.amount(text, locale: locale), value >= 0 else { return nil }
            result.append(IPadE12ProfileValue(id: id, value: value))
        }
        return result
    }

    /// A field text without a grouping separator, which the input check refuses.
    static func text(_ value: Double, locale: Locale = .current) -> String {
        value.formatted(.number.grouping(.never).precision(.fractionLength(0 ... 2)).locale(locale))
    }
}
