import Foundation

enum PhoneDeliveryScreen: String, CaseIterable, Hashable, Sendable {
    case e26 = "E26"
    case e27 = "E27"
    case e29 = "E29"
    case e30 = "E30"
    case e31 = "E31"
    case e32 = "E32"
    case e33 = "E33"
    case e34 = "E34"
    case e35 = "E35"
    case e36 = "E36"

    var panelID: String {
        switch self {
        case .e26: "pane-rp"
        case .e27: "pane-fp"
        case .e29: "pane-eqw"
        case .e30: "pane-dv"
        case .e31: "pane-rcv"
        case .e32: "pane-cal"
        case .e33: "pane-mead"
        case .e34: "pane-es"
        case .e35: "pane-sub"
        case .e36: "pane-se"
        }
    }

    var mode: PhoneDeliveryMode {
        switch self {
        case .e26, .e27, .e32, .e33:
            .readOnly
        case .e31:
            .shortAction
        case .e29, .e30, .e34, .e35, .e36:
            .full
        }
    }

    var readOperations: [String] {
        switch self {
        case .e26: []
        case .e27: ["fermentation_profiles_list"]
        case .e29: []
        case .e30: ["device_list"]
        case .e31: ["stock_lot_list"]
        case .e32: ["calendar_list"]
        case .e33: ["recipe_list", "recipe_get", "recipe_version_get"]
        case .e34: []
        case .e35: ["subscription_get"]
        case .e36: ["search"]
        }
    }

    var writeOperations: [String] {
        switch self {
        case .e29: ["equipment_wizard"]
        case .e30: ["device_create"]
        case .e31: ["stock_receive"]
        case .e26, .e27, .e32, .e33, .e34, .e35, .e36: []
        }
    }

    var accessibilityIdentifier: String {
        "phone.\(rawValue.lowercased()).\(panelID)"
    }
}

enum PhoneDeliveryMode: Sendable, Equatable {
    case full
    case readOnly
    case shortAction
}

enum PhoneDeliveryActionPolicy {
    static func permits(
        operation: String,
        for screen: PhoneDeliveryScreen
    ) -> Bool {
        screen.mode != .readOnly && screen.writeOperations.contains(operation)
    }
}

struct PhoneDeliveryRoute: Hashable, Sendable {
    let screen: PhoneDeliveryScreen

    var operationIDs: [String] {
        screen.readOperations + screen.writeOperations
    }
}

struct PhoneDeliveryRequest: Equatable, Sendable {
    var query = ""
    var from = ""
    var to = ""
    var kind: String?
}

struct PhoneDeliveryRow: Identifiable, Equatable, Sendable {
    let id: String
    let title: String
    let detail: String?
    let value: String?
}

struct PhoneDeliverySnapshot: Equatable, Sendable {
    let route: PhoneDeliveryRoute
    let rows: [PhoneDeliveryRow]

    var isEmpty: Bool { rows.isEmpty }
}

struct PhoneDeliveryField: Identifiable, Equatable, Sendable {
    let id: String
    let label: String
    let placeholder: String
    let operation: String
}

struct PhoneDeliveryText: Equatable, Sendable {
    let title: String
    let emptyTitle: String
    let emptyMessage: String
    let searchPlaceholder: String?
    let actionTitle: String?
    let errorTitle: String
    let retryTitle: String
}

enum PhoneDeliveryServiceError: Error, Equatable, Sendable {
    case missingCalendarRange
    case noReportContract
    case noWorkspace
    case unreadableResponse
    case unsupportedAction
    case unsupportedScreen
}
