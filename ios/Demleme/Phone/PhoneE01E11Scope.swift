import Foundation

enum PhoneE01E11Mode: Equatable, Sendable {
    case home
    case business
}

enum PhoneE01E11Scope: Equatable, Sendable {
    case full
    case readOnly
    case shortActions
    case personalSettings
    case unavailable
}

enum PhoneE01E11Action: String, CaseIterable, Hashable, Sendable {
    case acceptInvitation
    case changeAppearance
    case chooseModeAndRegion
    case completeStep
    case countStock
    case manageNotifications
    case receiveStock
    case recordMeasurement
    case runEquipmentWizard
    case scanDocument
    case search
    case signIn
    case startBatch
    case startRecipeWizard
    case toggleShoppingItem
}

enum PhoneE01E11Key: String, CaseIterable, Hashable, Identifiable, Sendable {
    case e01
    case e03
    case e04
    case e05
    case e06
    case e07
    case e08
    case e09
    case e10
    case e11

    var id: String { rawValue }
    var conceptPanelID: String { "pane-\(conceptPanelSuffix)" }

    var conceptPanelSuffix: String {
        switch self {
        case .e01: "wiz"
        case .e03: "tl"
        case .e04: "bd"
        case .e05: "pp"
        case .e06: "fe"
        case .e07: "inv"
        case .e08: "st"
        case .e09: "pr"
        case .e10: "ob"
        case .e11: "rl"
        }
    }

    func scope(in mode: PhoneE01E11Mode) -> PhoneE01E11Scope {
        switch self {
        case .e01:
            // E01 is Home mode only. Business mode returns unavailable.
            return mode == .home ? .full : .unavailable
        case .e03:
            // Boil program of a recipe. This screen shows data only on iPhone in both modes.
            // Recipe editing is iPad and web work.
            return .readOnly
        case .e06:
            // E06 shows fermentation data and measurements as read-only on iPhone.
            // Measurement entry is on E04. The scope does not change with the mode.
            return .readOnly
        case .e11:
            return .readOnly
        case .e04, .e07:
            return .shortActions
        // E05 shows the paper scan list and the two short actions. The value is the same (#1272).
        case .e05:
            return .shortActions
        case .e08:
            // Personal settings are the same in Ev mode and İşletme mode.
            // Workspace settings stay on iPad and web.
            return .personalSettings
        case .e09:
            // Production board: İşletme mode shows read-only data. Ev mode hides the board.
            return mode == .business ? .readOnly : .unavailable
        case .e10:
            return .full
        }
    }

    var allowedActions: Set<PhoneE01E11Action> {
        switch self {
        case .e01:
            // Home mode: recipe wizard and start batch.
            [.startRecipeWizard, .startBatch]
        case .e03:
            // Read-only. Do not add a mutation action for the boil program.
            []
        case .e06:
            // Read-only screen. Measurement entry is on E04.
            []
        case .e09:
            // Read-only screen. The server sends the data. Do not add a mutation action.
            []
        case .e04:
            // Brew day on iPhone (#1271): complete one step and record one
            // measurement. The user cannot plan a batch on iPhone.
            [.completeStep, .recordMeasurement]
        case .e05:
            [.scanDocument, .completeStep]
        case .e07:
            // Receive, count and toggle only. Stock lot editing stays on iPad and web.
            [.receiveStock, .countStock, .toggleShoppingItem]
        case .e08:
            // Notifications and appearance only. Workspace settings stay on iPad and web.
            [.changeAppearance, .manageNotifications]
        case .e10:
            [.signIn, .chooseModeAndRegion, .runEquipmentWizard, .acceptInvitation]
        case .e11:
            [.search]
        }
    }

    /// Exact generated OpenAPI operation IDs. #849 owns the shared service handoff.
    var apiOperations: [String] {
        switch self {
        case .e01:
            ["recipe_create", "equipment_list", "style_guide_list", "style_list", "batch_create"]
        case .e03:
            ["recipe_list", "recipe_get"]
        case .e04:
            // Brew day reads and updates in #1271. The list is the brew day
            // API dependency of E04; this task adds no new operation.
            [
                "batch_get",
                "batchstep_list",
                "batchstep_update",
                "measurement_create",
                "brewdaypackage_latest",
                "brewdaypackage_create",
            ]
        case .e05:
            [
                "scanned_document_list",
                "scanned_document_get",
                "scanned_document_create",
                "scanned_document_complete",
                "batchstep_update",
            ]
        case .e06:
            ["batch_list", "batch_get", "measurement_list"]
        case .e07:
            [
                "shopping_list",
                "shopping_update",
                "stock_receive",
                "stock_lot_list",
                "stock_lot_update",
                "stock_totals",
            ]
        case .e08:
            // The phone reads and updates the personal settings only. No new operation.
            ["settings_get", "settings_update"]
        case .e09:
            ["vessels_list", "batch_list", "batch_get"]
        case .e10:
            [
                "auth_apple_login",
                "auth_apple_callback",
                "auth_google_login",
                "auth_google_callback",
                "auth_email_start",
                "auth_email_verify",
                "auth_nonce_create",
                "me_session_get",
                "workspaces_create",
                "invitations_accept",
                "equipment_list",
                "equipment_wizard",
                "batch_create",
            ]
        case .e11:
            ["recipe_list", "batch_list"]
        }
    }
}
