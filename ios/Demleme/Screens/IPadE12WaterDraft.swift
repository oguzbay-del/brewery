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
    /// The source water pH for the calculation. It is not saved.
    var ph = ""
    /// The version of the source profile that the fields come from, for `If-Match`.
    private(set) var version = 1
    /// The field texts of that version. A different text is a change of the user.
    private var baseline: [IPadE12Ion: String] = [:]
    private var baselinePh = ""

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

    /// Selects a source profile and shows its stored values.
    mutating func select(_ profile: IPadE12WaterProfile) {
        sourceID = profile.id
        version = profile.version
        baseline = Self.texts(profile)
        baselinePh = profile.phValue.map { Self.fieldText($0) } ?? ""
        ions = baseline
        ph = baselinePh
    }

    /// Moves the draft to a newer version of its source profile. The fields that the user
    /// changed stay; all other fields take the stored values. `saved` holds the ions that the
    /// server now has, so they are no longer changes.
    mutating func follow(_ profile: IPadE12WaterProfile, saved: [IPadE12ProfileValue] = []) {
        guard profile.id == sourceID else { return }
        for value in saved {
            guard let ion = IPadE12Ion(rawValue: value.id),
                  DailyInput.amount(ions[ion] ?? "") == value.value
            else { continue }
            baseline[ion] = ions[ion]
        }
        let changed = ions.filter { baseline[$0.key] != $0.value }
        let changedPh = ph == baselinePh ? nil : ph
        select(profile)
        ions.merge(changed) { _, typed in typed }
        ph = changedPh ?? ph
    }

    /// The ions that the user changed. Empty when there is no change. `nil` when a changed field
    /// is empty or not a number: the app does not remove a stored value.
    func changedIons(locale: Locale = .current) -> [IPadE12ProfileValue]? {
        var result: [IPadE12ProfileValue] = []
        for ion in IPadE12Ion.allCases where (ions[ion] ?? "") != (baseline[ion] ?? "") {
            guard let value = DailyInput.amount(ions[ion] ?? "", locale: locale), value >= 0 else {
                return nil
            }
            result.append(IPadE12ProfileValue(id: ion.rawValue, value: value))
        }
        return result
    }

    /// True when a calculation of `old` is not a calculation of this draft. The salt fields are
    /// not in this check: their binding reports an edit.
    func changesFigures(of old: IPadE12WaterDraft) -> Bool {
        sourceID != old.sourceID || targetID != old.targetID || mashWater != old.mashWater
            || sparge != old.sparge || excludesChalk != old.excludesChalk || ph != old.ph
            || ionValues() != old.ionValues()
    }

    private static func texts(_ profile: IPadE12WaterProfile) -> [IPadE12Ion: String] {
        var result: [IPadE12Ion: String] = [:]
        for value in profile.ions {
            if let ion = IPadE12Ion(rawValue: value.id) { result[ion] = fieldText(value.value) }
        }
        return result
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

    /// The selected source profile with the typed values. The six ions and the pH are necessary.
    private func sourceProfile(_ profiles: [IPadE12WaterProfile], locale: Locale) -> IPadE12WaterProfile? {
        guard var profile = profiles.first(where: { $0.id == sourceID }),
              let values = ionValues(locale: locale), values.count == IPadE12Ion.allCases.count,
              let typedPh = DailyInput.number(ph)
        else { return nil }
        profile.ions = values
        profile.phValue = typedPh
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

    /// A stored value in a field, without rounding.
    static func fieldText(_ value: Double, locale: Locale = .current) -> String {
        value.formatted(.number.grouping(.never).precision(.fractionLength(0 ... 6)).locale(locale))
    }

    /// A shown figure or salt amount, without a grouping separator, which the input check
    /// refuses.
    static func text(_ value: Double, locale: Locale = .current) -> String {
        value.formatted(.number.grouping(.never).precision(.fractionLength(0 ... 2)).locale(locale))
    }
}
