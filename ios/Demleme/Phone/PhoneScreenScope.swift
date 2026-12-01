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

enum PhoneScreenScope {
    static func mode(for screen: PhoneScreenKey) -> PhoneScreenMode {
        switch screen {
        case .e12, .e13, .e17, .e20, .e25:
            .readOnly
        case .e15, .e19, .e22:
            .shortActions
        case .e16, .e24:
            .full
        }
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
