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
    case e64 = "E64"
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

    private static let all: [PhoneScreenDefinition] = [
        e12, e13, e15, e16, e17, e19, e20, e22, e24, e25, e38, e44, e45, e51, e39, e40, e41, e42, e43, e52, e53,
        e55, e56,
        e58, e59, e46, e47, e48, e49, e50, e57, e61, e62, e63, e64
    ]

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

    /// E15 batch summary. It owns the E54 calibration suggestion (`pane-cl`) accept
    /// action. The user confirms before the host calls `equipment_update`.
    static let e15 = PhoneScreenDefinition(
        screen: .e15,
        conceptPanel: "pane-bs",
        mode: .shortActions,
        apiDependency: .partial(
            operations: ["batch_summary", "batch_calibration_suggestion", "equipment_update"],
            missing: ["tasting note write"]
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
        ] + E16EngineTool.allCases.map(\.operationID))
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

    static let e44 = PhoneScreenDefinition(
        screen: .e44,
        conceptPanel: "pane-lb",
        mode: .outOfScope,
        apiDependency: .existingOwner("iPad and web")
    )

    /// E45 is out of iPhone scope. The plan lists the tank tour output for iPad and
    /// web only. This entry records the key. It declares no API dependency.
    static let e45 = PhoneScreenDefinition(
        screen: .e45,
        conceptPanel: "pane-tt",
        mode: .outOfScope,
        apiDependency: .documented([])
    )

    static let e51 = PhoneScreenDefinition(
        screen: .e51,
        conceptPanel: "pane-hw",
        mode: .readOnly,
        apiDependency: .documented(["recipe_version_calculation_explain"])
    )

    /// Tank transfer, split and merge stay on iPad and web.
    static let e39 = PhoneScreenDefinition(
        screen: .e39,
        conceptPanel: "pane-mv",
        mode: .outOfScope,
        apiDependency: .documented([])
    )

    /// Shared-device user switching stays on iPad and web.
    static let e40 = PhoneScreenDefinition(
        screen: .e40,
        conceptPanel: "pane-us",
        mode: .outOfScope,
        apiDependency: .documented([])
    )

    /// User invitation and roles stay on iPad and web.
    static let e41 = PhoneScreenDefinition(
        screen: .e41,
        conceptPanel: "pane-us",
        mode: .outOfScope,
        apiDependency: .documented([])
    )

    /// The plan lists the audit log for iPad and web only.
    static let e42 = PhoneScreenDefinition(
        screen: .e42,
        conceptPanel: "pane-au",
        mode: .outOfScope,
        apiDependency: .documented([])
    )

    /// Quality deviations stay on iPad and web.
    static let e43 = PhoneScreenDefinition(
        screen: .e43,
        conceptPanel: "pane-dvx",
        mode: .outOfScope,
        apiDependency: .documented([])
    )

    /// E52 (own ingredient) is an iPad and web screen. The iPhone shows no screen for it.
    static let e52 = PhoneScreenDefinition(
        screen: .e52,
        conceptPanel: "pane-ci",
        mode: .outOfScope,
        apiDependency: .missing("own ingredient")
    )

    /// E53 is the water report. The plan gives it to iPad and web only, so iPhone
    /// needs no server operation for this key.
    static let e53 = PhoneScreenDefinition(
        screen: .e53,
        conceptPanel: "pane-wr",
        mode: .outOfScope,
        apiDependency: .documented([])
    )

    /// E56 (Today layout edit) is not an iPhone screen. iPad and web own this work,
    /// so the iPhone needs no server operation for this key.
    static let e56 = PhoneScreenDefinition(
        screen: .e56,
        conceptPanel: "pane-dz",
        mode: .outOfScope,
        apiDependency: .documented([])
    )

    /// E58 is out of iPhone scope. The plan gives it to iPad and web only.
    /// No iPhone operation is required, so the documented set is empty.
    static let e58 = PhoneScreenDefinition(
        screen: .e58,
        conceptPanel: "pane-md",
        mode: .outOfScope,
        apiDependency: .documented([])
    )

    /// E59 (containers and equipment settings) is out of iPhone scope. The plan lists
    /// the work for iPad and web only, so there is no iPhone API dependency.
    static let e59 = PhoneScreenDefinition(
        screen: .e59,
        conceptPanel: "pane-kp",
        mode: .outOfScope,
        apiDependency: .missing("iPhone scope excluded; iPad and web only")
    )

    static let e46 = PhoneScreenDefinition(
        screen: .e46,
        conceptPanel: "pane-pb",
        mode: .shortActions,
        apiDependency: .documented(["batch_create"])
    )

    /// E47 (recipe scaling) is for iPad and web only. The plan lists it in the
    /// "Yok (iPad ve web)" row of the iPhone scope table, so it has no iPhone
    /// operations and no iPhone action.
    static let e47 = PhoneScreenDefinition(
        screen: .e47,
        conceptPanel: "pane-sc",
        mode: .outOfScope,
        apiDependency: .documented([])
    )

    /// E48 on iPhone: the session list with sign-out of a session, and account deletion (owner
    /// decision of 24.12.2026). Both are personal account actions, not workspace edits, so the
    /// mode stays `readOnly`.
    static let e48 = PhoneScreenDefinition(
        screen: .e48,
        conceptPanel: "pane-ac",
        mode: .readOnly,
        apiDependency: .documented([
            "me_sessions_list", "me_session_revoke", "account_deletion_get",
            "account_deletion_request", "account_deletion_cancel"
        ])
    )

    static let e49 = PhoneScreenDefinition(
        screen: .e49,
        conceptPanel: "pane-tk",
        mode: .readOnly,
        apiDependency: .documented(["vessels_get", "vessels_history", "batch_list"])
    )

    static let e50 = PhoneScreenDefinition(
        screen: .e50,
        conceptPanel: "pane-lt",
        mode: .readOnly,
        apiDependency: .missing("lot traceability report")
    )

    /// E55 is the operator view. The plan gives the operator view to the production
    /// screens on iPad and web only. The iPhone scope excludes this setting, so it
    /// needs no server operation and no iPhone screen.
    static let e55 = PhoneScreenDefinition(
        screen: .e55, conceptPanel: "pane-op",
        mode: .outOfScope,
        apiDependency: .missing("iPhone scope excluded; iPad and web only")
    )

    /// E57: personal notification settings. The contract has read and write for
    /// these preferences only; team-level rule settings stay on iPad and web.
    static let e57 = PhoneScreenDefinition(
        screen: .e57,
        conceptPanel: "pane-nt",
        mode: .shortActions,
        apiDependency: .documented([
            "notificationpreference_get",
            "notificationpreference_put"
        ])
    )

    /// E61: notification inbox. The compact adapter `PhoneNotificationsView` owns the
    /// list, the empty state and the item actions. The list read and the item action
    /// are the two server operations of this screen.
    static let e61 = PhoneScreenDefinition(
        screen: .e61,
        conceptPanel: "pane-bk",
        mode: .full,
        apiDependency: .documented(["notification_list", "notification_action"])
    )

    /// E62: sign-in and account linking. The app shows `SignInGateView` before a session and
    /// `AccountLinkingScreen` in the More list after it. This entry lists the server
    /// operations only.
    static let e62 = PhoneScreenDefinition(
        screen: .e62,
        conceptPanel: "pane-gi",
        mode: .full,
        apiDependency: .documented([
            "auth_apple_login",
            "auth_google_login",
            "auth_email_start",
            "auth_email_verify",
            "me_identities_list",
            "me_identities_link",
            "me_identities_unlink",
            "me_passkeys_list",
            "me_passkeys_delete",
            "me_passkeys_registration_start",
            "me_passkeys_registration_finish"
        ])
    )

    /// E63: help and support. The compact adapter `PhoneSupportView` owns the search
    /// field, the request list and the request error area. The shared support
    /// feature owns the request records and the support grants.
    static let e63 = PhoneScreenDefinition(
        screen: .e63,
        conceptPanel: "pane-yd",
        mode: .full,
        apiDependency: .documented([
            "supportrequest_list",
            "supportrequest_get",
            "supportrequest_create",
            "supportrequest_resolve",
            "supportmessage_create",
            "supportgrant_create",
            "supportgrant_revoke",
            "supportaccess_list"
        ])
    )
}

private extension PhoneScreenDefinitions {
    /// E38: the iPhone scope table of the plan lists the style guide under read only.
    /// The recipe reader opens `PhoneE38StyleGuideView` (#1980).
    static let e38 = PhoneScreenDefinition(
        screen: .e38,
        conceptPanel: "pane-sg",
        mode: .readOnly,
        apiDependency: .documented([
            "style_guide_list", "style_guide_get", "style_guide_styles", "style_fit_get"
        ])
    )

    /// E64: invitation acceptance. The compact adapter `PhoneInvitationView` owns the
    /// layout. The shared invitation feature owns the token flow. The shared device
    /// PIN flow stays on iPad and web.
    static let e64 = PhoneScreenDefinition(
        screen: .e64,
        conceptPanel: "pane-dk",
        mode: .full,
        apiDependency: .documented(["invitations_preview", "invitations_accept"])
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
