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

    @Test func e15BatchSummaryAllowsOnlyTastingNoteAndCalibration() {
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
            title: "Batch summary",
            sections: [],
            actions: [tasting, calibration, cip]
        )

        #expect(PhoneScreenScope.mode(for: .e15) == .shortActions)
        #expect(PhoneScreenScope.allows(.addTastingNote, for: .e15))
        #expect(PhoneScreenScope.allows(.acceptCalibration, for: .e15))
        #expect(!PhoneScreenScope.allows(.completeCIPStep, for: .e15))
        #expect(presentation.permittedActions == [tasting, calibration])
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

    @Test func cipCompletionIsLimitedToE22() {
        for screen in PhoneScreenKey.allCases {
            if screen == .e22 {
                #expect(PhoneScreenScope.allows(.completeCIPStep, for: screen))
            } else {
                #expect(!PhoneScreenScope.allows(.completeCIPStep, for: screen))
            }
        }
    }

    @Test func fieldScanKeepsExistingOwner() {
        #expect(PhoneScreenScope.mode(for: .e24) == .full)
        #expect(!PhoneScreenScope.hasAdapter(for: .e24))
        #expect(PhoneScreenScope.hasAdapter(for: .e12))
    }

    @Test func tankMovementStaysOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e39)

        #expect(definition.screen == .e39)
        #expect(definition.conceptPanel == "pane-mv")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e39) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e39))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e39))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e39))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e39))
    }

    @Test func sharedDeviceUserSwitchStaysOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e40)

        #expect(definition.screen == .e40)
        #expect(definition.conceptPanel == "pane-us")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e40) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e40))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e40))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e40))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e40))
    }

    @Test func userInvitationAndRolesStayOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e41)

        #expect(definition.screen == .e41)
        #expect(definition.conceptPanel == "pane-us")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e41) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e41))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e41))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e41))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e41))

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
    }

    @Test func qualityDeviationStaysOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e43)

        #expect(definition.screen == .e43)
        #expect(definition.conceptPanel == "pane-dvx")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e43) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e43))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e43))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e43))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e43))
    }

    @Test func auditLogStaysOutOfPhoneScope() {
        let definition = PhoneScreenScope.definition(for: .e42)

        #expect(definition.screen == .e42)
        #expect(definition.conceptPanel == "pane-au")
        #expect(definition.mode == .outOfScope)
        #expect(PhoneScreenScope.mode(for: .e42) == .outOfScope)
        #expect(definition.apiDependency == .documented([]))
        #expect(!PhoneScreenScope.hasAdapter(for: .e42))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e42))
        #expect(!PhoneScreenScope.allows(.runTool, for: .e42))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e42))
    }

    @Test func allCandidatesHaveAStableMode() {
        for screen in PhoneScreenKey.allCases {
            #expect(PhoneScreenScope.definition(for: screen).screen == screen)
        }
        let outOfScope = PhoneScreenKey.allCases.filter {
            PhoneScreenScope.mode(for: $0) == .outOfScope
        }
        #expect(outOfScope == [.e39, .e40, .e41, .e42, .e43])
    }

    @Test func yeastManagementIsReadOnlyOnPhone() {
        #expect(PhoneScreenScope.mode(for: .e25) == .readOnly)

        let harvest = PhoneCompactAction(
            id: "harvest",
            title: "Harvest",
            systemImage: nil,
            capability: .completeCIPStep
        )
        let presentation = PhoneCompactPresentation(
            screen: .e25,
            title: "Yeast",
            sections: [],
            actions: [harvest]
        )

        #expect(presentation.permittedActions.isEmpty)
        #expect(!PhoneScreenScope.allows(.completeCIPStep, for: .e25))
    }
}

extension PhoneScreenScopeTests {
    @Test func quickBatchScreenIsShortActionsWithOneDocumentedOperation() {
        #expect(PhoneScreenScope.mode(for: .e46) == .shortActions)
        #expect(PhoneScreenScope.definition(for: .e46).conceptPanel == "pane-pb")
        #expect(
            PhoneScreenScope.definition(for: .e46).apiDependency ==
                .documented(["batch_create"])
        )
    }

    @Test func quickBatchAllowsOnlyBatchStart() {
        #expect(PhoneScreenScope.allows(.startBatch, for: .e46))
        #expect(!PhoneScreenScope.allows(.addTastingNote, for: .e46))
        #expect(!PhoneScreenScope.allows(.completeTodayTask, for: .e46))
        #expect(!PhoneScreenScope.allows(.approveRelease, for: .e46))
        #expect(!PhoneScreenScope.allows(.recordPackaging, for: .e46))
        #expect(!PhoneScreenScope.allows(.editToday, for: .e46))

        #expect(!PhoneScreenScope.allows(.startBatch, for: .e15))
        #expect(!PhoneScreenScope.allows(.startBatch, for: .e16))
        #expect(!PhoneScreenScope.allows(.startBatch, for: .e19))
        #expect(!PhoneScreenScope.allows(.startBatch, for: .e22))
    }

    @Test func quickBatchStartIsFilteredByTheScreenScope() {
        let start = PhoneCompactAction(
            id: "start",
            title: "Start batch",
            systemImage: nil,
            capability: .startBatch
        )

        let quickBatch = PhoneCompactPresentation(
            screen: .e46,
            title: "Quick batch",
            sections: [],
            actions: [start]
        )
        #expect(quickBatch.permittedActions == [start])

        let readOnly = PhoneCompactPresentation(
            screen: .e12,
            title: "Water",
            sections: [],
            actions: [start]
        )
        #expect(readOnly.permittedActions.isEmpty)
    }

    @Test func quickBatchHasAnAdapter() {
        #expect(PhoneScreenScope.hasAdapter(for: .e46))
    }

    @Test func quickBatchSubmitStatePreventsDoubleStart() {
        var state = PhoneQuickBatchSubmitState()

        #expect(state.canStart)
        #expect(!state.isSubmitting)

        let started = state.begin()
        #expect(started)
        #expect(state.isSubmitting)
        #expect(!state.canStart)
        let startedAgain = state.begin()
        #expect(!startedAgain)

        state.succeed()
        #expect(!state.isSubmitting)
        #expect(!state.hasFailed)
        #expect(state.canStart)
    }

    @Test func quickBatchSubmitStateRecordsFailure() {
        var state = PhoneQuickBatchSubmitState()
        let started = state.begin()
        #expect(started)

        state.fail()
        #expect(!state.isSubmitting)
        #expect(state.hasFailed)
        #expect(state.canStart)
    }

    @Test func quickBatchSelectionKeepsCurrentThenFallsBackToFirst() {
        let start = PhoneCompactAction(
            id: "start",
            title: "Start batch",
            systemImage: nil,
            capability: .startBatch
        )
        let presentation = PhoneQuickBatchPresentation(
            screen: .e46,
            title: "Quick batch",
            recipePickerLabel: "Recipe version",
            emptyMessage: "No recipe version is available.",
            submittingMessage: "Starting the batch.",
            errorMessage: "The batch did not start.",
            recipes: [
                PhoneQuickBatchRecipeOption(id: "rv-1", title: "Pale ale v3"),
                PhoneQuickBatchRecipeOption(id: "rv-2", title: "Wheat v1"),
            ],
            startAction: start
        )

        #expect(presentation.resolvedSelection(current: "rv-2") == "rv-2")
        #expect(presentation.resolvedSelection(current: "") == "rv-1")
        #expect(presentation.resolvedSelection(current: "missing") == "rv-1")

        let empty = PhoneQuickBatchPresentation(
            screen: .e46,
            title: "Quick batch",
            recipePickerLabel: "Recipe version",
            emptyMessage: "No recipe version is available.",
            submittingMessage: "Starting the batch.",
            errorMessage: "The batch did not start.",
            recipes: [],
            startAction: start
        )
        #expect(empty.resolvedSelection(current: "") == "")
        #expect(empty.resolvedSelection(current: "rv-1") == "")
    }
}
