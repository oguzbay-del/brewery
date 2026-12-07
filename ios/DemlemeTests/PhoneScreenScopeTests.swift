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
        #expect(PhoneScreenScope.mode(for: .e41) == .outOfScope)
    }

    @Test func definitionsMatchTheScreenMatrixAndApiContract() {
        #expect(PhoneScreenScope.definition(for: .e12).conceptPanel == "pane-wa")
        #expect(PhoneScreenScope.definition(for: .e13).conceptPanel == "pane-mm")
        #expect(PhoneScreenScope.definition(for: .e15).conceptPanel == "pane-bs")
        #expect(PhoneScreenScope.definition(for: .e16).conceptPanel == "pane-tools")
        #expect(PhoneScreenScope.definition(for: .e17).conceptPanel == "pane-ing")
        #expect(PhoneScreenScope.definition(for: .e19).conceptPanel == "pane-td")
        #expect(PhoneScreenScope.definition(for: .e20).conceptPanel == "pane-ap")
        #expect(PhoneScreenScope.definition(for: .e22).conceptPanel == "pane-cip")
        #expect(PhoneScreenScope.definition(for: .e24).conceptPanel == "pane-sh")
        #expect(PhoneScreenScope.definition(for: .e25).conceptPanel == "pane-ym")
        #expect(PhoneScreenScope.definition(for: .e41).conceptPanel == "pane-us")

        #expect(
            PhoneScreenScope.definition(for: .e12).apiDependency ==
                .documented(["water_profiles_list", "water_profiles_get"])
        )
        #expect(
            PhoneScreenScope.definition(for: .e13).apiDependency ==
                .documented(["mash_profiles_list", "mash_profiles_get"])
        )
        #expect(
            PhoneScreenScope.definition(for: .e15).apiDependency ==
                .partial(
                    operations: ["batch_summary"],
                    missing: ["tasting note write", "calibration acceptance"]
                )
        )
        #expect(
            PhoneScreenScope.definition(for: .e19).apiDependency ==
                .partial(
                    operations: ["batchstep_list", "batchstep_update"],
                    missing: ["Today aggregate read"]
                )
        )
        #expect(
            PhoneScreenScope.definition(for: .e20).apiDependency ==
                .missing("approval queue read")
        )
        #expect(
            PhoneScreenScope.definition(for: .e22).apiDependency ==
                .missing("CIP step and completion operations")
        )
        #expect(
            PhoneScreenScope.definition(for: .e24).apiDependency ==
                .existingOwner("#391")
        )
        #expect(
            PhoneScreenScope.definition(for: .e25).apiDependency ==
                .missing("yeast generation read")
        )
        #expect(
            PhoneScreenScope.definition(for: .e41).apiDependency ==
                .missing("iPhone out of scope: user invitation and roles")
        )
    }

    @Test func toolsUseOnlyDocumentedServerOperations() {
        #expect(
            PhoneScreenScope.definition(for: .e16).apiDependency ==
                .documented([
                    "tool_refractometer_unfermented",
                    "tool_refractometer_fermenting",
                    "tool_carbonation",
                    "tool_dilution",
                    "tool_gravity_convert"
                ])
        )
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

    @Test func e41IsOutOfPhoneScope() {
        #expect(PhoneScreenScope.mode(for: .e41) == .outOfScope)
        #expect(PhoneScreenScope.definition(for: .e41).screen == .e41)
        #expect(!PhoneScreenScope.hasAdapter(for: .e41))

        let invite = PhoneCompactAction(
            id: "invite",
            title: "Invite",
            systemImage: nil,
            capability: .editToday
        )
        let presentation = PhoneCompactPresentation(
            screen: .e41,
            title: "User invitation and roles",
            sections: [],
            actions: [invite]
        )

        #expect(presentation.permittedActions.isEmpty)
        #expect(!PhoneScreenScope.allows(.editToday, for: .e41))
    }

    @Test func allCandidatesHaveAStableMode() {
        for screen in PhoneScreenKey.allCases {
            #expect(PhoneScreenScope.definition(for: screen).screen == screen)
            if screen == .e41 {
                #expect(PhoneScreenScope.mode(for: screen) == .outOfScope)
            } else {
                #expect(PhoneScreenScope.mode(for: screen) != .outOfScope)
            }
        }
    }
}
