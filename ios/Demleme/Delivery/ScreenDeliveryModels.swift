import Foundation

struct ScreenDeliveryField: Equatable, Sendable, Identifiable {
    let id: String
    let value: String
}

struct ScreenDeliveryRecord: Equatable, Sendable, Identifiable {
    let id: String
    let title: String
    var subtitle: String?
    var status: String?
    var fields: [ScreenDeliveryField]
}

struct ScreenDeliveryPage: Equatable, Sendable {
    let records: [ScreenDeliveryRecord]
    let nextCursor: String?
}

struct ScreenDeliveryLabels: Equatable, Sendable {
    let title: String
    let loading: String
    let empty: String
    let error: String
    let retry: String
    let loadMore: String
    let signIn: String
    let permissionDenied: String
    let selectItem: String
    let requestID: String
    let fieldNames: [String: String]
    let fallbackItem: String
}

enum ScreenDeliveryAccess: Equatable, Sendable {
    case allowed
    case signInRequired
    case denied
}

enum ScreenDeliveryLayout {
    static let minimumColumnWidth: CGFloat = 260

    static func columnCount(for width: CGFloat, spacing: CGFloat) -> Int {
        max(1, Int((width + spacing) / (minimumColumnWidth + spacing)))
    }
}

enum ScreenDeliveryPresentation: String, CaseIterable, Sendable {
    case water = "E12"
    case mash = "E13"
    case importMapping = "E14"
    case batchSummary = "E15"
    case tools = "E16"
    case ingredient = "E17"
    case comparison = "E18"
    case today = "E19"
    case approvals = "E20"

    var conceptPanel: String {
        switch self {
        case .water: "pane-wa"
        case .mash: "pane-mm"
        case .importMapping: "pane-im"
        case .batchSummary: "pane-bs"
        case .tools: "pane-tools"
        case .ingredient: "pane-ing"
        case .comparison: "pane-cmp"
        case .today: "pane-td"
        case .approvals: "pane-ap"
        }
    }

    var systemImage: String {
        switch self {
        case .water: "drop"
        case .mash: "flame"
        case .importMapping: "square.and.arrow.down"
        case .batchSummary: "list.bullet.clipboard"
        case .tools: "wrench.and.screwdriver"
        case .ingredient: "leaf"
        case .comparison: "arrow.left.arrow.right"
        case .today: "calendar"
        case .approvals: "checkmark.seal"
        }
    }

    var accessibilityPrefix: String { "screen_delivery.\(rawValue)" }
}

protocol ScreenDeliveryService: Sendable {
    func load(cursor: String?) async throws -> ScreenDeliveryPage
}
