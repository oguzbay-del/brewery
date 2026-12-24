import SwiftUI

#if DEBUG
/// One screen with fixture data, for the screenshot UI tests. `GRISTORA_UITEST_SCREEN` selects
/// the screen and `GRISTORA_UITEST_STATE` the E61 state (`list`, `empty` or `error`).
enum UITestScreen: String, Sendable {
    case e02
    case e15
    case e16
    case e29
    case e61

    static var current: UITestScreen? {
        ProcessInfo.processInfo.environment["GRISTORA_UITEST_SCREEN"].flatMap(UITestScreen.init(rawValue:))
    }
}

struct UITestScreenHost: View {
    let screen: UITestScreen

    var body: some View {
        switch screen {
        case .e02:
            IPadE01E10View(initialScreen: .e02, service: IPadE01E10UITestFixtureService())
        case .e15:
            NavigationStack {
                IPadE15BatchSummaryView(service: UITestE15Service(), batchID: "fixture")
            }
        case .e16:
            NavigationStack { IPadE16ToolsView(service: UITestE16Service()) }
        case .e29:
            NavigationStack { IPadE29EquipmentWizardView(service: UITestE29Service()) }
        case .e61:
            NavigationStack {
                PhoneLiveNotificationsDestination(service: UITestE61Service.current)
            }
        }
    }
}

private struct UITestE15Service: IPadE15BatchSummaryService {
    func summary(batchID: String) async throws -> IPadE15BatchSummary {
        IPadE15BatchSummary(
            batchID: batchID,
            title: "Batch 24-07",
            metrics: [
                IPadE15Metric(id: "og_sg", planned: 1.055, actual: 1.057, difference: 0.002, unitCode: "sg"),
                IPadE15Metric(id: "volume_l", planned: 20, actual: 19.5, difference: -0.5, unitCode: "l"),
            ],
            steps: IPadE15Steps(done: 1, total: 7),
            stage: "fermenting",
            version: 1
        )
    }

    func saveActual(_: IPadE15ActualInput, batchID: String) async throws -> IPadE15BatchSummary {
        try await summary(batchID: batchID)
    }

    func transition(batchID: String, toStage _: String, version _: Int) async throws -> IPadE15BatchSummary {
        try await summary(batchID: batchID)
    }

    func deductStock(batchID _: String) async throws -> IPadE15Deduction {
        IPadE15Deduction(movements: [], skipped: [], warnings: [])
    }

    func saveTastingNote(_: String, batchID: String, version _: Int) async throws -> IPadE15BatchSummary {
        try await summary(batchID: batchID)
    }

    func stockModuleOn() async throws -> Bool { true }
}

/// The screenshot shows the input form, so no request is sent.
private struct UITestE16Service: IPadE16ToolsService {
    func run(_: IPadToolRequest) async throws -> IPadToolResult {
        throw IPadE16ToolsServiceError.noWorkspace
    }
}

private struct UITestE29Service: IPadE29EquipmentWizardService {
    private static let equipment = IPadE29EquipmentSummary(
        id: "fixture",
        name: "Brew house",
        batchVolumeL: 20,
        efficiencyPct: 72,
        boilVolumeL: 26,
        boilTimeMin: 60
    )

    func wizard(_: IPadE29EquipmentWizardRequest) async throws -> IPadE29EquipmentSummary {
        Self.equipment
    }

    func get(id _: String) async throws -> IPadE29EquipmentSummary {
        Self.equipment
    }
}

private struct UITestE61Service: PhoneNotificationsLoading {
    let state: String

    static var current: UITestE61Service {
        UITestE61Service(state: ProcessInfo.processInfo.environment["GRISTORA_UITEST_STATE"] ?? "list")
    }

    func items(history _: Bool) async throws -> [PhoneNotificationItem] {
        switch state {
        case "empty":
            return []
        case "error":
            throw PhoneLiveAdapterError.unreadableResponse
        default:
            return [
                PhoneNotificationItem(
                    id: "fixture-1",
                    title: "Fermentation temperature is high",
                    subtitle: "Batch 24-07",
                    systemImage: "exclamationmark.triangle.fill",
                    isUnread: true,
                    actions: [
                        PhoneNotificationAction(
                            id: "approve",
                            title: "Acknowledge",
                            systemImage: "checkmark",
                            role: .normal
                        ),
                    ]
                ),
            ]
        }
    }

    func perform(notificationID _: String, action _: String) async throws {}
}
#endif
