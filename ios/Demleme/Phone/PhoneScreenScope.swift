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
        switch screen {
        case .e12:
            PhoneScreenDefinition(
                screen: screen,
                conceptPanel: "pane-wa",
                mode: .readOnly,
                apiDependency: .documented(["water_profiles_list", "water_profiles_get"])
            )
        case .e13:
            PhoneScreenDefinition(
                screen: screen,
                conceptPanel: "pane-mm",
                mode: .readOnly,
                apiDependency: .documented(["mash_profiles_list", "mash_profiles_get"])
            )
        case .e15:
            PhoneScreenDefinition(
                screen: screen,
                conceptPanel: "pane-bs",
                mode: .shortActions,
                apiDependency: .partial(
                    operations: ["batch_summary"],
                    missing: ["tasting note write", "calibration acceptance"]
                )
            )
        case .e16:
            PhoneScreenDefinition(
                screen: screen,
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
        case .e17:
            PhoneScreenDefinition(
                screen: screen,
                conceptPanel: "pane-ing",
                mode: .readOnly,
                apiDependency: .documented(["ingredient_list", "ingredient_get"])
            )
        case .e19:
            PhoneScreenDefinition(
                screen: screen,
                conceptPanel: "pane-td",
                mode: .shortActions,
                apiDependency: .partial(
                    operations: ["batchstep_list", "batchstep_update"],
                    missing: ["Today aggregate read"]
                )
            )
        case .e20:
            PhoneScreenDefinition(
                screen: screen,
                conceptPanel: "pane-ap",
                mode: .readOnly,
                apiDependency: .missing("approval queue read")
            )
        case .e22:
            PhoneScreenDefinition(
                screen: screen,
                conceptPanel: "pane-cip",
                mode: .shortActions,
                apiDependency: .missing("CIP step and completion operations")
            )
        case .e24:
            PhoneScreenDefinition(
                screen: screen,
                conceptPanel: "pane-sh",
                mode: .full,
                apiDependency: .existingOwner("#391")
            )
        case .e25:
            PhoneScreenDefinition(
                screen: screen,
                conceptPanel: "pane-ym",
                mode: .readOnly,
                apiDependency: .missing("yeast generation read")
            )
        }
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
    static func hasAdapter(for screen: PhoneScreenKey) -> Bool {
        screen != .e24
    }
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
