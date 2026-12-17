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
    case e44 = "E44"
    case e45 = "E45"
    case e51 = "E51"
    case e39 = "E39"
    case e40 = "E40"
    case e41 = "E41"
    case e42 = "E42"
    case e43 = "E43"
    case e46 = "E46"
    case e47 = "E47"
    case e48 = "E48"
    case e49 = "E49"
    case e50 = "E50"
    case e52 = "E52"
    case e53 = "E53"
    case e55 = "E55"
    case e56 = "E56"
    case e57 = "E57"
    case e58 = "E58"
    case e59 = "E59"
    case e61 = "E61"
    case e62 = "E62"
    case e63 = "E63"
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
    case startBatch
}

struct PhoneScreenDefinition: Sendable, Equatable {
    let screen: PhoneScreenKey
    let conceptPanel: String
    let mode: PhoneScreenMode
    let apiDependency: PhoneAPIDependency
}

enum PhoneScreenScope {
    static func definition(for screen: PhoneScreenKey) -> PhoneScreenDefinition {
        guard let definition = PhoneScreenDefinitions.byScreen[screen] else {
            preconditionFailure("Missing iPhone screen definition for \(screen.rawValue)")
        }
        return definition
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
        case .e49:
            false
        case .e46:
            action == .startBatch
        case .e62:
            false
        case .e63:
            false
        default:
            false
        }
    }

    /// E24 remains owned by issue #391. This adapter does not replace `ScanView` or
    /// `BatchScanView`, and those views stay the navigation owners for field scans.
    /// Out-of-scope keys have no iPhone screen and no adapter.
    static func hasAdapter(for screen: PhoneScreenKey) -> Bool {
        guard mode(for: screen) != .outOfScope else { return false }
        return screen != .e24
    }
}

private enum PhoneScreenDefinitions {
    /// Lookup table for every screen key. Keep it in step with `PhoneScreenKey`.
    static let byScreen: [PhoneScreenKey: PhoneScreenDefinition] = Dictionary(
        uniqueKeysWithValues: all.map { ($0.screen, $0) }
    )

    private static func d(
        _ screen: PhoneScreenKey,
        _ panel: String,
        _ mode: PhoneScreenMode,
        _ api: PhoneAPIDependency
    ) -> PhoneScreenDefinition {
        PhoneScreenDefinition(screen: screen, conceptPanel: panel, mode: mode, apiDependency: api)
    }

    private static let all: [PhoneScreenDefinition] = [
        d(.e12, "pane-wa", .readOnly, .documented(["water_profiles_list", "water_profiles_get"])),
        d(.e13, "pane-mm", .readOnly, .documented(["mash_profiles_list", "mash_profiles_get"])),
        d(.e15, "pane-bs", .shortActions, .partial(
            operations: ["batch_summary"], missing: ["tasting note write", "calibration acceptance"]
        )),
        d(.e16, "pane-tools", .full, .documented([
            "tool_refractometer_unfermented", "tool_refractometer_fermenting", "tool_carbonation",
            "tool_dilution", "tool_gravity_convert"
        ])),
        d(.e17, "pane-ing", .readOnly, .documented(["ingredient_list", "ingredient_get"])),
        d(.e19, "pane-td", .shortActions, .partial(
            operations: ["batchstep_list", "batchstep_update"], missing: ["Today aggregate read"]
        )),
        d(.e20, "pane-ap", .readOnly, .missing("approval queue read")),
        d(.e22, "pane-cip", .shortActions, .missing("CIP step and completion operations")),
        d(.e24, "pane-sh", .full, .existingOwner("#391")),
        d(.e25, "pane-ym", .readOnly, .missing("yeast generation read")),
        d(.e38, "pane-sg", .outOfScope, .existingOwner("iPad and web only (style_fit_get)")),
        d(.e44, "pane-lb", .outOfScope, .existingOwner("iPad and web")),
        d(.e45, "pane-tt", .outOfScope, .documented([])),
        d(.e51, "pane-hw", .readOnly, .documented(["recipe_version_calculation_explain"])),
        d(.e39, "pane-mv", .outOfScope, .documented([])),
        d(.e40, "pane-us", .outOfScope, .documented([])),
        d(.e41, "pane-us", .outOfScope, .documented([])),
        d(.e42, "pane-au", .outOfScope, .documented([])),
        d(.e43, "pane-dvx", .outOfScope, .documented([])),
        d(.e52, "pane-ci", .outOfScope, .missing("own ingredient")),
        d(.e53, "pane-wr", .outOfScope, .documented([])),
        d(.e55, "pane-op", .outOfScope, .missing("iPhone scope excluded; iPad and web only")),
        d(.e56, "pane-dz", .outOfScope, .documented([])),
        d(.e58, "pane-md", .outOfScope, .documented([])),
        d(.e59, "pane-kp", .outOfScope, .missing("iPhone scope excluded; iPad and web only")),
        d(.e46, "pane-pb", .shortActions, .documented(["batch_create"])),
        d(.e47, "pane-sc", .outOfScope, .documented([])),
        d(.e48, "pane-ac", .readOnly, .documented(["me_sessions_list", "me_session_revoke"])),
        d(.e49, "pane-tk", .readOnly, .documented(["vessels_get", "vessels_history", "batch_list"])),
        d(.e50, "pane-lt", .readOnly, .missing("lot traceability report")),
        d(.e57, "pane-nt", .shortActions, .documented(["notificationpreference_get", "notificationpreference_put"])),
        d(.e61, "pane-bk", .full, .documented(["notification_list", "notification_action"])),
        d(.e62, "pane-gi", .full, .documented([
            "auth_apple_login", "auth_google_login", "auth_email_start", "auth_email_verify",
            "me_identities_list", "me_identities_link", "me_identities_unlink",
            "me_passkeys_list", "me_passkeys_delete", "me_passkeys_registration_start",
            "me_passkeys_registration_finish"
        ])),
        d(.e63, "pane-yd", .full, .documented([
            "supportrequest_list", "supportrequest_get", "supportrequest_create",
            "supportrequest_resolve", "supportmessage_create", "supportgrant_create",
            "supportgrant_revoke", "supportaccess_list"
        ]))
    ]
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
