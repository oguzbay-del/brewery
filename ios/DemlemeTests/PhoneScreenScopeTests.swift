@testable import Demleme
import Testing

struct PhoneScreenScopeTests {
    @Test func planModesMatchTheIPhoneScope() {
        #expect(PhoneScreenScope.mode(for: .e12) == .readOnly)
        #expect(PhoneScreenScope.mode(for: .e13) == .readOnly)
        #expect(PhoneScreenScope.mode(for: .e15) == .shortActions)
        #expect(PhoneScreenScope.mode(for: .e16) == .full)
        #expect(PhoneScreenScope.mode(for: .e17) == .readOnly)
        #expect(PhoneScreenScope.mode(for: .e19) == .shortActions)
        #expect(PhoneScreenScope.mode(for: .e20) == .readOnly)
        #expect(PhoneScreenScope.mode(for: .e22) == .shortActions)
        #expect(PhoneScreenScope.mode(for: .e24) == .full)
        #expect(PhoneScreenScope.mode(for: .e25) == .readOnly)
    }

    @Test func readOnlyScreensOfferNoWriteActions() {
        let action = PhoneCompactAction(
            id: "run",
            title: "Run",
            systemImage: nil,
            capability: .runTool
        )

        for screen in [.e12, .e13, .e17, .e20, .e25] as [PhoneScreenKey] {
            let presentation = PhoneCompactPresentation(
                screen: screen,
                title: "Detail",
                sections: [],
                actions: [action]
            )
            #expect(presentation.permittedActions.isEmpty)
        }
    }

    @Test func mixedScreensExposeOnlyPlanApprovedShortActions() {
        let tasting = PhoneCompactAction(
            id: "taste",
            title: "Taste",
            systemImage: nil,
            capability: .addTastingNote
        )
        let calibration = PhoneCompactAction(
            id: "calibration",
            title: "Calibration",
            systemImage: nil,
            capability: .acceptCalibration
        )
        let cip = PhoneCompactAction(
            id: "cip",
            title: "CIP",
            systemImage: nil,
            capability: .completeCIPStep
        )
        let presentation = PhoneCompactPresentation(
            screen: .e15,
            title: "Summary",
            sections: [],
            actions: [tasting, calibration, cip]
        )

        #expect(presentation.permittedActions == [tasting, calibration])
        #expect(PhoneScreenScope.allows(.completeTodayTask, for: .e19))
        #expect(!PhoneScreenScope.allows(.completeTodayTask, for: .e22))
        #expect(PhoneScreenScope.allows(.completeCIPStep, for: .e22))
    }

    @Test func managementAndIpadActionsStayOutOfPhoneScope() {
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e20))
        #expect(!PhoneScreenScope.allows(.recordPackaging, for: .e22))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e19))
    }

    @Test func toolsAreFullAndDoNotLeakOtherCapabilities() {
        #expect(PhoneScreenScope.mode(for: .e16) == .full)
        #expect(PhoneScreenScope.allows(.runTool, for: .e16))
        #expect(!PhoneScreenScope.allows(.completeCIPStep, for: .e16))
    }

    @Test func fieldScanKeepsExistingOwner() {
        #expect(PhoneScreenScope.mode(for: .e24) == .full)
        #expect(!PhoneScreenScope.hasAdapter(for: .e24))
        #expect(PhoneScreenScope.hasAdapter(for: .e12))
    }

    @Test func allCandidatesHaveAStableMode() {
        for screen in PhoneScreenKey.allCases {
            #expect(PhoneScreenScope.mode(for: screen) != .outOfScope)
        }
    }
}
