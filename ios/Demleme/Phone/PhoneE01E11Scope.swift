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
        case .e06:
            // E06 shows fermentation data and measurements as read-only on iPhone.
            // Measurement entry is on E04. The scope does not change with the mode.
            return .readOnly
        case .e03, .e11:
            return .readOnly
        case .e04, .e05, .e07:
            // E04 is brew day on iPhone (#1271). The scope is short field actions
            // in each mode. Batch planning is iPad and web work.
            return .shortActions
        case .e08:
            return .personalSettings
        case .e09:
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
        case .e06:
            // Read-only screen. Measurement entry is on E04.
            []
        case .e03, .e09:
            []
        case .e04:
            // Brew day on iPhone (#1271): complete one step and record one
            // measurement. The user cannot plan a batch on iPhone.
            [.completeStep, .recordMeasurement]
        case .e05:
            [.scanDocument, .completeStep]
        case .e07:
            [.receiveStock, .countStock, .toggleShoppingItem]
        case .e08:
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
