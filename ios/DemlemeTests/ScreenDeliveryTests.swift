@testable import Demleme
import Foundation
import Testing

struct ScreenDeliveryReferenceTests {
    @Test func allScreenKeysUseTheAuthorizedPanels() {
        #expect(ScreenDeliveryKey.allCases.map(\.rawValue) == [
            "E21", "E22", "E23", "E24", "E25", "E26", "E27", "E28", "E29", "E30",
        ])
        #expect(ScreenDeliveryKey.allCases.map(\.panelID) == [
            "pane-qa", "pane-cip", "pane-kg", "pane-sh", "pane-ym",
            "pane-rp", "pane-fp", "pane-ru", "pane-eqw", "pane-dv",
        ])
        #expect(ScreenDeliveryKey.e24.accessibilityIdentifier == "ipad.e24.pane-sh")
    }
}

struct QualityDeliveryTests {
    @Test func releaseRequiresServerDecision() {
        let blocked = QualityReleaseSummary(
            checks: [],
            actionTitle: "Release",
            blockedMessage: "Blocked",
            canRelease: false
        )
        let ready = QualityReleaseSummary(
            checks: [],
            actionTitle: "Release",
            blockedMessage: "",
            canRelease: true
        )

        #expect(!QualityScreenPolicy.isReleaseEnabled(blocked))
        #expect(QualityScreenPolicy.isReleaseEnabled(ready))
    }
}

struct CipDeliveryTests {
    @Test func completionWaitsForEveryStep() {
        let steps = [
            CipStep(
                id: "rinse",
                name: "Rinse",
                concentration: "0",
                temperature: "20",
                duration: "5",
                completed: true
            ),
            CipStep(
                id: "caustic",
                name: "Caustic",
                concentration: "2",
                temperature: "70",
                duration: "20",
                completed: false
            ),
        ]
        var state = CipScreenState(steps: steps)

        #expect(state.isCompleted("rinse"))
        #expect(!state.canComplete(steps: steps))
        state.setCompleted(true, stepID: "caustic")
        #expect(state.canComplete(steps: steps))
        state.setCompleted(false, stepID: "rinse")
        #expect(!state.canComplete(steps: steps))
    }

    @Test func emptyChecklistCannotComplete() {
        #expect(!CipScreenState(steps: []).canComplete(steps: []))
    }
}

struct KegDeliveryTests {
    private let items = [
        KegListItem(
            id: "one",
            serial: "K30-0147",
            packageType: "Keg 30 L",
            status: "Filled",
            statusTone: .info,
            lot: "LOT-10",
            lastScan: "09:12",
            details: []
        ),
        KegListItem(
            id: "two",
            serial: "K30-0098",
            packageType: "Keg 30 L",
            status: "Dirty",
            statusTone: .error,
            lot: "LOT-11",
            lastScan: "08:05",
            details: []
        ),
    ]

    @Test func filterMatchesSerialPackageStatusAndLot() {
        var state = KegScreenState()
        state.query = "k30-0098"
        #expect(state.filtered(items).map(\.id) == ["two"])
        state.query = "lot-10"
        #expect(state.filtered(items).map(\.id) == ["one"])
    }

    @Test func statusFilterCombinesWithQuery() {
        var state = KegScreenState(statusFilter: "Dirty")
        state.query = "Keg 30"
        #expect(state.filtered(items).map(\.id) == ["two"])
        state.statusFilter = "Filled"
        #expect(state.filtered(items).map(\.id) == ["one"])
    }
}

struct FermentationDeliveryTests {
    private let first = FermentationProfileStep(
        id: "primary",
        name: "Primary",
        temperature: "19",
        duration: "4",
        condition: "Time"
    )
    private let second = FermentationProfileStep(
        id: "rest",
        name: "Rest",
        temperature: "21",
        duration: "2",
        condition: "Gravity"
    )

    @Test func reorderKeepsStepIdentityAndValues() {
        var draft = FermentationProfileDraft(
            steps: [first, second],
            gravityTrigger: true,
            requiresConfirmation: false
        )

        draft.moveStep(from: IndexSet(integer: 0), to: 2)

        #expect(draft.steps.map(\.id) == ["rest", "primary"])
        #expect(draft.steps.last == first)
    }

    @Test func unknownUpdateDoesNotCreateAStep() {
        var draft = FermentationProfileDraft(
            steps: [first],
            gravityTrigger: false,
            requiresConfirmation: false
        )
        draft.update(second)
        #expect(draft.steps == [first])
    }
}

struct AlertRuleDeliveryTests {
    @Test func togglesPreserveRuleIDState() {
        let rules = [
            AlertRule(
                id: "gravity",
                title: "Gravity",
                detail: "",
                enabled: true,
                ifValues: [],
                thenValues: []
            ),
            AlertRule(
                id: "temperature",
                title: "Temperature",
                detail: "",
                enabled: false,
                ifValues: [],
                thenValues: []
            ),
        ]
        var state = AlertRuleScreenState(rules: rules)
        #expect(state.isEnabled("gravity"))
        #expect(!state.isEnabled("temperature"))

        state.setEnabled(false, ruleID: "gravity")
        state.setEnabled(true, ruleID: "temperature")

        #expect(!state.isEnabled("gravity"))
        #expect(state.isEnabled("temperature"))
    }
}

struct EquipmentWizardDeliveryTests {
    @Test func eachStepRequiresOnlyItsAuthorizedInput() {
        var draft = EquipmentWizardDraft.empty
        #expect(!draft.isComplete(at: 0))
        draft.systemType = "single"
        #expect(draft.isComplete(at: 0))

        #expect(!draft.isComplete(at: 1))
        draft.kettleVolume = "35"
        draft.targetVolume = "23"
        #expect(draft.isComplete(at: 1))

        #expect(!draft.isComplete(at: 2))
        draft.boilLoss = "3"
        draft.kettleLoss = "1.5"
        draft.efficiency = "72"
        #expect(draft.isComplete(at: 2))
        #expect(draft.isComplete(at: 3))
    }

    @Test func unknownStepIsNeverComplete() {
        #expect(!EquipmentWizardDraft.empty.isComplete(at: 4))
    }
}

struct DeviceDeliveryTests {
    private let items = [
        DeviceListItem(
            id: "tilt",
            name: "Tilt Red",
            connection: "Bluetooth",
            assignment: "Batch 12",
            lastReading: "4 min",
            battery: "80%",
            isAvailable: true,
            needsAttention: false,
            details: []
        ),
        DeviceListItem(
            id: "pill",
            name: "RAPT Pill",
            connection: "Wi-Fi",
            assignment: "Batch 11",
            lastReading: "15 min",
            battery: "62%",
            isAvailable: false,
            needsAttention: false,
            details: []
        ),
        DeviceListItem(
            id: "ispindel",
            name: "iSpindel",
            connection: "HTTP",
            assignment: "Batch 9",
            lastReading: "7 h",
            battery: "",
            isAvailable: false,
            needsAttention: true,
            details: []
        ),
    ]

    @Test func searchAndAvailabilityPreserveAttention() {
        var state = DeviceScreenState(availableOnly: true)
        #expect(state.filtered(items).map(\.id) == ["tilt"])

        state.availableOnly = false
        state.query = "7 h"
        #expect(state.filtered(items).map(\.id) == [])
        state.query = "RAPT"
        #expect(state.filtered(items).map(\.id) == ["pill"])
        #expect(items.last?.needsAttention == true)
    }
}
