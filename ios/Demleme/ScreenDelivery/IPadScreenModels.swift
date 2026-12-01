import Foundation

enum ScreenDeliveryKey: String, CaseIterable, Sendable {
    case e21 = "E21"
    case e22 = "E22"
    case e23 = "E23"
    case e24 = "E24"
    case e25 = "E25"
    case e26 = "E26"
    case e27 = "E27"
    case e28 = "E28"
    case e29 = "E29"
    case e30 = "E30"

    var panelID: String {
        switch self {
        case .e21: "pane-qa"
        case .e22: "pane-cip"
        case .e23: "pane-kg"
        case .e24: "pane-sh"
        case .e25: "pane-ym"
        case .e26: "pane-rp"
        case .e27: "pane-fp"
        case .e28: "pane-ru"
        case .e29: "pane-eqw"
        case .e30: "pane-dv"
        }
    }

    var accessibilityIdentifier: String {
        "ipad.\(rawValue.lowercased()).\(panelID)"
    }
}

/// A tone that the screen maps to the existing token-based SwiftUI Kit.
enum ScreenDeliveryTone: String, CaseIterable, Sendable {
    case ok
    case warning
    case error
    case info
    case neutral

    var kitTone: GristoraTone {
        switch self {
        case .ok: .ok
        case .warning: .warning
        case .error: .error
        case .info: .info
        case .neutral: .neutral
        }
    }
}

/// Localized text is supplied by the integration owner. Screen code does not own catalog keys.
struct ScreenDeliveryText: Sendable, Equatable {
    let title: String
    let subtitle: String
    let emptyTitle: String
    let loadingTitle: String
    let errorTitle: String
    let retryTitle: String
    let saveTitle: String
}

/// A value from an API response and its optional status. Values are already formatted by the
/// caller so the client does not calculate or convert server-owned quantities.
struct ScreenDeliveryValue: Identifiable, Sendable, Equatable {
    let id: String
    let label: String
    let value: String

    init(id: String = UUID().uuidString, label: String, value: String) {
        self.id = id
        self.label = label
        self.value = value
    }
}

struct QualityMeasurement: Identifiable, Sendable, Equatable {
    let id: String
    let name: String
    let specification: String
    let result: String
    let status: String
    let tone: ScreenDeliveryTone
    let systemImage: String
}

struct QualityReleaseSummary: Sendable, Equatable {
    let checks: [ScreenDeliveryValue]
    let actionTitle: String
    let blockedMessage: String
    let canRelease: Bool
}

struct QualityScreenData: Sendable, Equatable {
    let text: ScreenDeliveryText
    let measurements: [QualityMeasurement]
    let release: QualityReleaseSummary
}

enum QualityScreenPolicy {
    static func isReleaseEnabled(_ summary: QualityReleaseSummary) -> Bool {
        summary.canRelease
    }
}

struct CipStep: Identifiable, Sendable, Equatable {
    let id: String
    let name: String
    let concentration: String
    let temperature: String
    let duration: String
    var completed: Bool
}

struct PackagingRecord: Identifiable, Sendable, Equatable {
    let id: String
    let format: String
    let count: String
    let volume: String
}

struct CipScreenState: Sendable, Equatable {
    private(set) var completedStepIDs: Set<String>

    init(steps: [CipStep]) {
        completedStepIDs = Set(steps.filter(\.completed).map(\.id))
    }

    mutating func setCompleted(_ completed: Bool, stepID: String) {
        if completed {
            completedStepIDs.insert(stepID)
        } else {
            completedStepIDs.remove(stepID)
        }
    }

    func isCompleted(_ stepID: String) -> Bool {
        completedStepIDs.contains(stepID)
    }

    func canComplete(steps: [CipStep]) -> Bool {
        !steps.isEmpty && steps.allSatisfy { completedStepIDs.contains($0.id) }
    }
}

struct CipScreenData: Sendable, Equatable {
    let text: ScreenDeliveryText
    let assetLabel: String
    let stepTitle: String
    let packagingTitle: String
    let completeTitle: String
    let steps: [CipStep]
    let packaging: [PackagingRecord]
    let details: [ScreenDeliveryValue]
}

struct KegListItem: Identifiable, Sendable, Equatable {
    let id: String
    let serial: String
    let packageType: String
    let status: String
    let statusTone: ScreenDeliveryTone
    let lot: String
    let lastScan: String
    let details: [ScreenDeliveryValue]
}

struct KegScreenState: Sendable, Equatable {
    var query = ""
    var statusFilter = ""

    func filtered(_ items: [KegListItem]) -> [KegListItem] {
        let normalizedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
            .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
        return items.filter { item in
            let hasStatus = statusFilter.isEmpty || item.status == statusFilter
            guard hasStatus else { return false }
            guard !normalizedQuery.isEmpty else { return true }
            return [item.serial, item.packageType, item.status, item.lot].contains {
                $0.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
                    .contains(normalizedQuery)
            }
        }
    }
}

struct KegScreenData: Sendable, Equatable {
    let text: ScreenDeliveryText
    let detailTitle: String
    let searchPrompt: String
    let allStatusesTitle: String
    let scanTitle: String
    let printTitle: String
    let items: [KegListItem]
}

struct YeastGeneration: Identifiable, Sendable, Equatable {
    let id: String
    let strain: String
    let generation: String
    let source: String
    let amount: String
    let viability: String
    let age: String
    let status: String
    let statusTone: ScreenDeliveryTone
    let details: [ScreenDeliveryValue]
}

struct YeastScreenData: Sendable, Equatable {
    let text: ScreenDeliveryText
    let generationTitle: String
    let harvestTitle: String
    let generations: [YeastGeneration]
}

struct ReportMetric: Identifiable, Sendable, Equatable {
    let id: String
    let title: String
    let value: String
    let unit: String
    let footnote: String
    let tone: ScreenDeliveryTone?
}

struct ReportAction: Identifiable, Sendable, Equatable {
    let id: String
    let title: String
    let detail: String
}

struct ReportScreenData: Sendable, Equatable {
    let text: ScreenDeliveryText
    let periodLabel: String
    let periods: [String]
    let metrics: [ReportMetric]
    let actions: [ReportAction]
}

struct FermentationProfileStep: Identifiable, Sendable, Equatable {
    let id: String
    var name: String
    var temperature: String
    var duration: String
    var condition: String
}

struct FermentationProfileDraft: Sendable, Equatable {
    private(set) var steps: [FermentationProfileStep]
    var gravityTrigger: Bool
    var requiresConfirmation: Bool

    init(
        steps: [FermentationProfileStep],
        gravityTrigger: Bool,
        requiresConfirmation: Bool
    ) {
        self.steps = steps
        self.gravityTrigger = gravityTrigger
        self.requiresConfirmation = requiresConfirmation
    }

    mutating func moveStep(from source: IndexSet, to destination: Int) {
        steps.move(fromOffsets: source, toOffset: destination)
    }

    mutating func update(_ step: FermentationProfileStep) {
        guard let index = steps.firstIndex(where: { $0.id == step.id }) else { return }
        steps[index] = step
    }
}

struct FermentationProfileScreenData: Sendable, Equatable {
    let text: ScreenDeliveryText
    let temperatureTitle: String
    let durationTitle: String
    let conditionTitle: String
    let triggerTitle: String
    let confirmTitle: String
    let draft: FermentationProfileDraft
}

struct AlertRule: Identifiable, Sendable, Equatable {
    let id: String
    let title: String
    let detail: String
    let enabled: Bool
    let ifValues: [ScreenDeliveryValue]
    let thenValues: [ScreenDeliveryValue]
}

struct AlertRuleScreenState: Sendable, Equatable {
    private(set) var enabledRuleIDs: Set<String>

    init(rules: [AlertRule]) {
        enabledRuleIDs = Set(rules.filter(\.enabled).map(\.id))
    }

    func isEnabled(_ ruleID: String) -> Bool {
        enabledRuleIDs.contains(ruleID)
    }

    mutating func setEnabled(_ enabled: Bool, ruleID: String) {
        if enabled {
            enabledRuleIDs.insert(ruleID)
        } else {
            enabledRuleIDs.remove(ruleID)
        }
    }
}

struct AlertRuleScreenData: Sendable, Equatable {
    let text: ScreenDeliveryText
    let ifTitle: String
    let thenTitle: String
    let rules: [AlertRule]
}

struct EquipmentWizardChoice: Identifiable, Sendable, Equatable {
    let id: String
    let title: String
    let detail: String
}

struct EquipmentWizardDraft: Sendable, Equatable {
    var systemType: String?
    var kettleVolume: String
    var targetVolume: String
    var boilLoss: String
    var kettleLoss: String
    var efficiency: String

    static let empty = EquipmentWizardDraft(
        systemType: nil,
        kettleVolume: "",
        targetVolume: "",
        boilLoss: "",
        kettleLoss: "",
        efficiency: ""
    )

    func isComplete(at step: Int) -> Bool {
        switch step {
        case 0: systemType != nil
        case 1: !kettleVolume.isEmpty && !targetVolume.isEmpty
        case 2: !boilLoss.isEmpty && !kettleLoss.isEmpty && !efficiency.isEmpty
        case 3: true
        default: false
        }
    }
}

struct EquipmentWizardScreenData: Sendable, Equatable {
    let text: ScreenDeliveryText
    let stepTitles: [String]
    let choices: [EquipmentWizardChoice]
    let volumeLabels: [String]
    let lossLabels: [String]
    let nextTitle: String
    let backTitle: String
    let finishTitle: String
    let readyTitle: String
    let readyMessage: String
}

struct DeviceListItem: Identifiable, Sendable, Equatable {
    let id: String
    let name: String
    let connection: String
    let assignment: String
    let lastReading: String
    let battery: String
    let isAvailable: Bool
    let needsAttention: Bool
    let details: [ScreenDeliveryValue]
}

struct DeviceScreenState: Sendable, Equatable {
    var query = ""
    var availableOnly = false

    func filtered(_ items: [DeviceListItem]) -> [DeviceListItem] {
        let normalizedQuery = query.trimmingCharacters(in: .whitespacesAndNewlines)
            .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
        return items.filter { item in
            guard !availableOnly || item.isAvailable else { return false }
            guard !normalizedQuery.isEmpty else { return true }
            return [item.name, item.connection, item.assignment].contains {
                $0.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: .current)
                    .contains(normalizedQuery)
            }
        }
    }
}

struct DeviceScreenData: Sendable, Equatable {
    let text: ScreenDeliveryText
    let detailTitle: String
    let searchPrompt: String
    let availableTitle: String
    let discoverTitle: String
    let pairTitle: String
    let devices: [DeviceListItem]
}
