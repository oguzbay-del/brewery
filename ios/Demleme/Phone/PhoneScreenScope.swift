import Foundation

enum PhoneScreenKey: String, CaseIterable, Sendable {
    case e12 = "E12"
    case e13 = "E13"
    case e15 = "E15"
    case e16 = "E16"
    case e17 = "E17"
    case e19 = "E19"
    case e20 = "E20"
    case e22 = "E22"
    case e24 = "E24"
    case e25 = "E25"
    case e38 = "E38"
}

enum PhoneScreenMode: Sendable, Equatable {
    case full
    case readOnly
    case shortActions
    case outOfScope
}

enum PhoneAPIDependency: Sendable, Equatable {
    case documented([String])
    case partial(operations: [String], missing: [String])
    case missing(String)
    case existingOwner(String)
}

enum PhoneActionCapability: Sendable, Equatable {
    case addTastingNote
    case acceptCalibration
    case runTool
    case completeTodayTask
    case completeCIPStep
    case approveRelease
    case recordPackaging
    case editToday
}

struct PhoneScreenDefinition: Sendable, Equatable {
    let screen: PhoneScreenKey
    let conceptPanel: String
    let mode: PhoneScreenMode
    let apiDependency: PhoneAPIDependency
}

enum PhoneScreenScope {
    static func definition(for screen: PhoneScreenKey) -> PhoneScreenDefinition {
        if let definition = firstGroupDefinition(for: screen) {
            return definition
        }
        if let definition = secondGroupDefinition(for: screen) {
            return definition
        }
        preconditionFailure("No screen definition for screen \(screen.rawValue)")
    }

    static func mode(for screen: PhoneScreenKey) -> PhoneScreenMode {
        definition(for: screen).mode
    }

    static func allows(_ action: PhoneActionCapability, for screen: PhoneScreenKey) -> Bool {
        switch screen {
        case .e15:
            action == .addTastingNote || action == .acceptCalibration
        case .e16:
            action == .runTool
        case .e19:
            action == .completeTodayTask
        case .e22:
            action == .completeCIPStep
        default:
            false
        }
    }

    /// E24 remains owned by issue #391. This adapter does not replace `ScanView` or
    /// `BatchScanView`, and those views stay the navigation owners for field scans.
    /// A screen that is out of the iPhone scope has no adapter.
    static func hasAdapter(for screen: PhoneScreenKey) -> Bool {
        screen != .e24 && mode(for: screen) != .outOfScope
    }

    /// The screen table is split into two groups. Two small switches keep the
    /// complexity of each lookup below the limit of the `cyclomatic_complexity`
    /// rule. Add a new key to one of the two groups.
    private static func firstGroupDefinition(for screen: PhoneScreenKey) -> PhoneScreenDefinition? {
        switch screen {
        case .e12:
            return PhoneScreenDefinitions.e12
        case .e13:
            return PhoneScreenDefinitions.e13
        case .e15:
            return PhoneScreenDefinitions.e15
        case .e16:
            return PhoneScreenDefinitions.e16
        case .e17:
            return PhoneScreenDefinitions.e17
        default:
            return nil
        }
    }

    /// The second group holds the keys of the first group plus `.e38`.
    private static func secondGroupDefinition(for screen: PhoneScreenKey) -> PhoneScreenDefinition? {
        switch screen {
        case .e19:
            return PhoneScreenDefinitions.e19
        case .e20:
            return PhoneScreenDefinitions.e20
        case .e22:
            return PhoneScreenDefinitions.e22
        case .e24:
            return PhoneScreenDefinitions.e24
        case .e25:
            return PhoneScreenDefinitions.e25
        case .e38:
            return PhoneScreenDefinitions.e38
        default:
            return nil
        }
    }
}

private enum PhoneScreenDefinitions {
    static let e12 = PhoneScreenDefinition(
        screen: .e12,
        conceptPanel: "pane-wa",
        mode: .readOnly,
        apiDependency: .documented(["water_profiles_list", "water_profiles_get"])
    )

    static let e13 = PhoneScreenDefinition(
        screen: .e13,
        conceptPanel: "pane-mm",
        mode: .readOnly,
        apiDependency: .documented(["mash_profiles_list", "mash_profiles_get"])
    )

    static let e15 = PhoneScreenDefinition(
        screen: .e15,
        conceptPanel: "pane-bs",
        mode: .shortActions,
        apiDependency: .partial(
            operations: ["batch_summary"],
            missing: ["tasting note write", "calibration acceptance"]
        )
    )

    static let e16 = PhoneScreenDefinition(
        screen: .e16,
        conceptPanel: "pane-tools",
        mode: .full,
        apiDependency: .documented([
            "tool_refractometer_unfermented",
            "tool_refractometer_fermenting",
            "tool_carbonation",
            "tool_dilution",
            "tool_gravity_convert"
        ])
    )

    static let e17 = PhoneScreenDefinition(
        screen: .e17,
        conceptPanel: "pane-ing",
        mode: .readOnly,
        apiDependency: .documented(["ingredient_list", "ingredient_get"])
    )

    static let e19 = PhoneScreenDefinition(
        screen: .e19,
        conceptPanel: "pane-td",
        mode: .shortActions,
        apiDependency: .partial(
            operations: ["batchstep_list", "batchstep_update"],
            missing: ["Today aggregate read"]
        )
    )

    static let e20 = PhoneScreenDefinition(
        screen: .e20,
        conceptPanel: "pane-ap",
        mode: .readOnly,
        apiDependency: .missing("approval queue read")
    )

    static let e22 = PhoneScreenDefinition(
        screen: .e22,
        conceptPanel: "pane-cip",
        mode: .shortActions,
        apiDependency: .missing("CIP step and completion operations")
    )

    static let e24 = PhoneScreenDefinition(
        screen: .e24,
        conceptPanel: "pane-sh",
        mode: .full,
        apiDependency: .existingOwner("#391")
    )

    static let e25 = PhoneScreenDefinition(
        screen: .e25,
        conceptPanel: "pane-ym",
        mode: .readOnly,
        apiDependency: .missing("yeast generation read")
    )

    /// Style guide comparison stays on iPad and web. The iPhone scope table lists it
    /// under "Yok (iPad ve web)", so this key has no iPhone screen and no iPhone API.
    static let e38 = PhoneScreenDefinition(
        screen: .e38,
        conceptPanel: "pane-sg",
        mode: .outOfScope,
        apiDependency: .existingOwner("iPad and web only (style_fit_get)")
    )
}

struct PhoneCompactField: Identifiable, Sendable, Equatable {
    let id: String
    let label: String
    let value: String
}

struct PhoneCompactSection: Identifiable, Sendable, Equatable {
    let id: String
    let title: String
    let fields: [PhoneCompactField]
}

struct PhoneCompactAction: Identifiable, Sendable, Equatable {
    let id: String
    let title: String
    let systemImage: String?
    let capability: PhoneActionCapability
}

struct PhoneCompactPresentation: Sendable, Equatable {
    let screen: PhoneScreenKey
    let title: String
    let sections: [PhoneCompactSection]
    let actions: [PhoneCompactAction]

    var permittedActions: [PhoneCompactAction] {
        actions.filter { PhoneScreenScope.allows($0.capability, for: screen) }
    }
}
